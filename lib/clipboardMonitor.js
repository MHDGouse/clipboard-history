/**
 * clipboardMonitor.js — Polling-based clipboard watcher
 *
 * Polls St.Clipboard at a configurable interval, detects changes,
 * and notifies the callback with new content (text and images).
 */

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';

import { detectTextSubtype } from './textUtils.js';

const DATA_DIR = GLib.build_filenamev([GLib.get_user_data_dir(), 'clipboard-history']);
const IMAGES_DIR = GLib.build_filenamev([DATA_DIR, 'images']);

// MIME types to check for image content, in priority order
const IMAGE_MIMES = ['image/png', 'image/bmp', 'image/jpeg', 'image/tiff'];

export class ClipboardMonitor {
    /**
     * @param {object} opts
     * @param {number} opts.intervalMs - Poll interval in milliseconds
     * @param {function} opts.onNewText - Callback: (text: string) => void
     * @param {function} opts.onNewImage - Callback: (imagePath: string) => void
     * @param {function} opts.shouldCapture - Filter: () => boolean (return false to skip capture)
     * @param {boolean} opts.captureImages - Whether to capture images at all
     */
    constructor({ intervalMs = 500, onNewText = null, onNewImage = null, shouldCapture = null, captureImages = true }) {
        this._intervalMs = intervalMs;
        this._onNewText = onNewText;
        this._onNewImage = onNewImage;
        this._shouldCapture = shouldCapture;
        this._captureImages = captureImages;
        this._timerId = null;
        this._lastText = null;
        this._lastImageHash = null;     // Simple hash of last captured image bytes
        this._clipboard = St.Clipboard.get_default();
        this._isPolling = false;        // Guard against overlapping polls
    }

    start() {
        if (this._timerId !== null)
            return;

        // Read the current clipboard immediately so we don't re-capture
        // whatever is already on the clipboard at extension enable time
        this._readCurrentText((text) => {
            this._lastText = text;
        });

        // Also snapshot current image hash so we don't capture pre-existing images
        if (this._captureImages)
            this._snapshotImageHash();

        this._timerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            this._intervalMs,
            () => {
                this._poll();
                return GLib.SOURCE_CONTINUE;
            }
        );
    }

    stop() {
        if (this._timerId !== null) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
    }

    destroy() {
        this.stop();
        this._clipboard = null;
        this._onNewText = null;
        this._onNewImage = null;
        this._shouldCapture = null;
    }

    setInterval(ms) {
        this._intervalMs = ms;
        if (this._timerId !== null) {
            this.stop();
            this.start();
        }
    }

    setCaptureImages(enabled) {
        this._captureImages = enabled;
    }

    _poll() {
        // Guard against overlapping async polls
        if (this._isPolling)
            return;

        // Check the capture filter first
        if (this._shouldCapture && !this._shouldCapture())
            return;

        this._isPolling = true;

        // First check for text changes
        this._readCurrentText((text) => {
            if (text && text !== this._lastText) {
                this._lastText = text;
                // If new text detected, the clipboard is text — skip image check
                if (this._onNewText) {
                    const subtype = detectTextSubtype(text);
                    this._onNewText(text, subtype);
                }
                this._isPolling = false;
                return;
            }

            // If text hasn't changed, check for image content
            if (this._captureImages) {
                this._checkImageContent(() => {
                    this._isPolling = false;
                });
            } else {
                this._isPolling = false;
            }
        });
    }

    _readCurrentText(callback) {
        this._clipboard.get_text(St.ClipboardType.CLIPBOARD, (clipboard, text) => {
            callback(text);
        });
    }

    /**
     * Snapshot the current image hash on startup to avoid re-capturing
     * an image that's already on the clipboard.
     */
    _snapshotImageHash() {
        this._tryGetImageContent((bytes) => {
            if (bytes) {
                this._lastImageHash = this._hashBytes(bytes);
            }
        });
    }

    /**
     * Check if the clipboard contains new image content.
     * Tries each IMAGE_MIMES type in order.
     */
    _checkImageContent(done) {
        this._tryGetImageContent((bytes) => {
            if (!bytes) {
                done();
                return;
            }

            const hash = this._hashBytes(bytes);
            if (hash === this._lastImageHash) {
                done();
                return;
            }

            this._lastImageHash = hash;

            // Save the image to disk
            const imagePath = this._saveImageBytes(bytes);
            if (imagePath && this._onNewImage) {
                this._onNewImage(imagePath, hash);
            }
            done();
        });
    }

    /**
     * Try to get image content from the clipboard.
     * Iterates through supported MIME types.
     */
    _tryGetImageContent(callback) {
        this._tryMimeIndex(0, callback);
    }

    _tryMimeIndex(index, callback) {
        if (index >= IMAGE_MIMES.length) {
            callback(null);
            return;
        }

        const mimeType = IMAGE_MIMES[index];

        try {
            this._clipboard.get_content(
                St.ClipboardType.CLIPBOARD,
                mimeType,
                (clipboard, bytes) => {
                    if (bytes && bytes.get_size() > 0) {
                        callback(bytes);
                    } else {
                        // Try next MIME type
                        this._tryMimeIndex(index + 1, callback);
                    }
                }
            );
        } catch (e) {
            // get_content may not be available on all versions — fallback
            console.debug(`[Clipboard History] get_content not available for ${mimeType}: ${e.message}`);
            this._tryMimeIndex(index + 1, callback);
        }
    }

    /**
     * Save image bytes to the images cache directory.
     * @param {GLib.Bytes} bytes - The image data
     * @returns {string|null} Path to the saved file, or null on failure
     */
    _saveImageBytes(bytes) {
        try {
            // Ensure images directory exists
            const dir = Gio.File.new_for_path(IMAGES_DIR);
            if (!dir.query_exists(null))
                dir.make_directory_with_parents(null);

            const uuid = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
            const imagePath = GLib.build_filenamev([IMAGES_DIR, `${uuid}.png`]);
            const file = Gio.File.new_for_path(imagePath);

            const data = bytes.get_data();
            if (!data || data.length === 0)
                return null;

            file.replace_contents(
                data,
                null,   // etag
                false,  // make_backup
                Gio.FileCreateFlags.REPLACE_DESTINATION,
                null    // cancellable
            );

            return imagePath;
        } catch (e) {
            console.error(`[Clipboard History] Failed to save image: ${e.message}`);
            return null;
        }
    }

    /**
     * Compute a simple hash for byte comparison.
     * Uses a fast djb2-style hash on a sample of the data to avoid
     * hashing potentially large images in full on every poll.
     */
    _hashBytes(bytes) {
        const data = bytes.get_data();
        if (!data || data.length === 0)
            return '';

        const size = data.length;
        let hash = 5381;

        // Sample: first 256 bytes, last 256 bytes, and size
        const sampleSize = Math.min(256, size);
        for (let i = 0; i < sampleSize; i++)
            hash = ((hash << 5) + hash + data[i]) >>> 0;

        if (size > 256) {
            const offset = size - sampleSize;
            for (let i = 0; i < sampleSize; i++)
                hash = ((hash << 5) + hash + data[offset + i]) >>> 0;
        }

        return `${hash}-${size}`;
    }

}
