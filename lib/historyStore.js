/**
 * historyStore.js — In-memory clipboard history with JSON persistence
 *
 * Maintains an ordered array of clipboard entries, persists to disk,
 * and enforces configurable size limits (pinned items exempt).
 */

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import { detectTextSubtype } from './textUtils.js';

const DATA_DIR = GLib.build_filenamev([GLib.get_user_data_dir(), 'clipboard-history']);
const HISTORY_FILE = GLib.build_filenamev([DATA_DIR, 'history.json']);
export const IMAGES_DIR = GLib.build_filenamev([DATA_DIR, 'images']);



export class HistoryStore {
    /**
     * @param {object} opts
     * @param {number} opts.maxTextEntries - Max unpinned text entries
     * @param {number} opts.maxImageEntries - Max unpinned image entries
     */
    constructor({ maxTextEntries = 50, maxImageEntries = 15, persistUnpinned = true } = {}) {
        this._maxTextEntries = maxTextEntries;
        this._maxImageEntries = maxImageEntries;
        this._persistUnpinned = persistUnpinned;
        this._entries = [];
        this._listeners = [];

        this._ensureDirectories();
        this._writes = new Map();
        this._load();
        if (this._entries.length) {
            this.setLimits(maxTextEntries, maxImageEntries);
            if (!this._persistUnpinned)
                this._writeIndex();
        }
    }

    /** Get all entries (newest first) */
    getAll() {
        return [...this._entries];
    }

    /** Search entries by substring match (case-insensitive) */
    search(query) {
        if (!query || query.trim() === '')
            return this.getAll();

        const lower = query.toLowerCase();
        return this._entries.filter(entry => {
            if (entry.type === 'text')
                return entry.content.toLowerCase().includes(lower);
            return false; // images don't have searchable text content
        });
    }

    /** Get entry by ID */
    getById(id) {
        return this._entries.find(e => e.id === id) || null;
    }

    /**
     * Add a new text entry. Dedupes against the most recent entry.
     * @param {string} text - The clipboard text
     * @param {string} [sourceApp] - WM_CLASS of the source application
     * @returns {object|null} The created entry, or null if deduplicated
     */
    addText(text, sourceApp = '') {
        if (!text || text.trim() === '')
            return null;

        // Dedupe: if the most recent entry has the exact same content, skip
        if (this._entries.length > 0 && this._entries[0].type === 'text' &&
            this._entries[0].content === text)
            return null;

        // Also dedupe against any entry in history — move it to the top instead
        const existingIndex = this._entries.findIndex(
            e => e.type === 'text' && e.content === text
        );
        if (existingIndex > 0) {
            const [existing] = this._entries.splice(existingIndex, 1);
            existing.timestamp = Math.floor(Date.now() / 1000);
            existing.sourceApp = sourceApp || existing.sourceApp;
            existing.subtype = detectTextSubtype(text);
            this._entries.unshift(existing);
            this._save();
            this._notify();
            return existing;
        }

        const entry = {
            id: this._generateId(),
            type: 'text',
            subtype: detectTextSubtype(text),
            content: text,
            imagePath: null,
            sourceApp: sourceApp,
            timestamp: Math.floor(Date.now() / 1000),
            pinned: false,
        };

        this._entries.unshift(entry);
        this._enforceLimit('text');
        this._save();
        this._notify();
        return entry;
    }

    addImage(bytes, sourceApp, mime) {
        const imageHash = GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA256, bytes);
        const index = this._entries.findIndex(e => e.imageHash === imageHash);
        if (index === 0)
            return null;

        const entry = index > 0 ? this._entries.splice(index, 1)[0] : {
            id: this._generateId(), type: 'image', pinned: false,
            imageHash, mime, imagePath: null,
        };
        entry.timestamp = Math.floor(Date.now() / 1000);
        entry.sourceApp = sourceApp;
        entry.bytes = bytes;
        this._entries.unshift(entry);
        this._enforceLimit('image');
        this._save();
        this._notify();
        return entry;
    }

    /** Remove an entry by ID */
    removeEntry(id) {
        const index = this._entries.findIndex(e => e.id === id);
        if (index === -1)
            return false;

        const entry = this._entries[index];

        // Delete cached image file if it's an image entry
        if (entry.type === 'image' && entry.imagePath) {
            try {
                const file = Gio.File.new_for_path(entry.imagePath);
                if (file.query_exists(null))
                    file.delete(null);
            } catch (e) {
                console.error(`[Clipboard History] Failed to delete image: ${e.message}`);
            }
        }

        this._entries.splice(index, 1);
        this._save();
        this._notify();
        return true;
    }

    /** Toggle the pinned state of an entry */
    togglePin(id) {
        const entry = this._entries.find(e => e.id === id);
        if (!entry)
            return false;

        entry.pinned = !entry.pinned;
        this._enforceLimit(entry.type);
        this._save();
        this._notify();
        return entry.pinned;
    }

    /** Clear all non-pinned entries */
    clearAll() {
        // Collect image paths for deletion
        const imagesToDelete = this._entries
            .filter(e => !e.pinned && e.type === 'image' && e.imagePath)
            .map(e => e.imagePath);

        // Keep only pinned entries
        this._entries = this._entries.filter(e => e.pinned);

        // Delete cached image files
        for (const path of imagesToDelete) {
            try {
                const file = Gio.File.new_for_path(path);
                if (file.query_exists(null))
                    file.delete(null);
            } catch (e) {
                console.error(`[Clipboard History] Failed to delete image: ${e.message}`);
            }
        }

        this._save();
        this._notify();
    }

    /** Get the count of entries */
    get length() {
        return this._entries.length;
    }

    /** Register a change listener */
    addListener(callback) {
        this._listeners.push(callback);
    }

    /** Remove a change listener */
    removeListener(callback) {
        const idx = this._listeners.indexOf(callback);
        if (idx !== -1)
            this._listeners.splice(idx, 1);
    }

    /** Update limits (called when settings change) */
    setLimits(maxText, maxImage) {
        this._maxTextEntries = maxText;
        this._maxImageEntries = maxImage;
        this._enforceLimit('text');
        this._enforceLimit('image');
        this._save();
        this._notify();
    }

    /** Update persist-unpinned setting */
    setPersistUnpinned(persistUnpinned) {
        this._persistUnpinned = persistUnpinned;
        this._save();
        if (!persistUnpinned)
            this._writeIndex();
    }

    destroy() {
        this.flush();
        this._listeners = [];
        // Note: Do NOT clear this._entries here.
        // Data is already persisted on disk via _save().
        // Clearing entries would be redundant and could cause
        // data loss if disable() is called during lock-screen.
    }

    // ─── Private ────────────────────────────────────────────────

    _generateId() {
        // Simple unique ID: timestamp + random suffix
        return `${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    }

    _notify() {
        for (const cb of this._listeners) {
            try {
                cb();
            } catch (e) {
                console.error(`[Clipboard History] Listener error: ${e.message}`);
            }
        }
    }

    _enforceLimit(type) {
        const max = type === 'text' ? this._maxTextEntries : this._maxImageEntries;
        let count = 0;
        const toRemove = [];

        // Count unpinned entries of this type from newest to oldest
        for (let i = 0; i < this._entries.length; i++) {
            const entry = this._entries[i];
            if (entry.type === type && !entry.pinned) {
                count++;
                if (count > max)
                    toRemove.push(i);
            }
        }

        // Remove excess entries (from end to preserve indices)
        for (let i = toRemove.length - 1; i >= 0; i--) {
            const entry = this._entries[toRemove[i]];
            if (entry.type === 'image' && entry.imagePath) {
                try {
                    const file = Gio.File.new_for_path(entry.imagePath);
                    if (file.query_exists(null))
                        file.delete(null);
                } catch (e) {
                    // Best effort
                }
            }
            this._entries.splice(toRemove[i], 1);
        }
    }

    _ensureDirectories() {
        try {
            const dataDir = Gio.File.new_for_path(DATA_DIR);
            if (!dataDir.query_exists(null))
                dataDir.make_directory_with_parents(null);

            const imagesDir = Gio.File.new_for_path(IMAGES_DIR);
            if (!imagesDir.query_exists(null))
                imagesDir.make_directory_with_parents(null);
        } catch (e) {
            console.error(`[Clipboard History] Failed to create data directories: ${e.message}`);
        }
    }

    _imagePath(entry) {
        const extension = ['image/png', 'image/jpeg', 'image/bmp', 'image/tiff'].includes(entry.mime)
            ? entry.mime.slice(6) : 'bin';
        return GLib.build_filenamev([IMAGES_DIR, `${GLib.uuid_string_random()}.${extension}`]);
    }

    _writeImage(entry) {
        if (this._writes.has(entry))
            return;
        const path = this._imagePath(entry);
        const file = Gio.File.new_for_path(path);
        this._writes.set(entry, file);
        file.replace_contents_bytes_async(entry.bytes, null, false,
            Gio.FileCreateFlags.PRIVATE, null, (source, result) => {
                const current = this._writes.get(entry) === file;
                if (current)
                    this._writes.delete(entry);
                try {
                    source.replace_contents_finish(result);
                    if (!current || !this._entries.includes(entry) ||
                        (!entry.pinned && !this._persistUnpinned)) {
                        source.delete(null);
                        return;
                    }
                    entry.imagePath = path;
                    delete entry.bytes;
                    this._queueSave();
                } catch (error) {
                    console.error(`[Clipboard History] Cache write failed: ${error.message}`);
                }
            });
    }

    _save() {
        for (const entry of this._entries) {
            if (entry.type !== 'image')
                continue;
            if (!this._persistUnpinned && !entry.pinned) {
                if (entry.imagePath) {
                    const file = Gio.File.new_for_path(entry.imagePath);
                    try {
                        entry.bytes ??= file.load_bytes(null)[0];
                        // Legacy cache files used .png for every image format.
                        entry.mime ??= Gio.content_type_guess(null, entry.bytes.get_data())[0];
                        file.delete(null);
                        entry.imagePath = null;
                    } catch (e) {
                        console.error(`[Clipboard History] Cache removal failed: ${e.message}`);
                    }
                }
            } else if (!entry.imagePath && entry.bytes) {
                this._writeImage(entry);
            }
            if (entry.imagePath)
                delete entry.bytes;
        }

        this._queueSave();
    }

    _queueSave() {
        // Coalesce bursts of edits. Flush synchronously before teardown.
        this._dirty = true;
        if (!this._idle) {
            this._idle = GLib.idle_add(GLib.PRIORITY_LOW, () => {
                this._idle = 0;
                this._writeIndex();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    flush() {
        // Shell may exit before pending callbacks run. Give the final snapshot
        // independent paths so late callbacks can only remove their own files.
        for (const entry of this._writes.keys()) {
            if (!this._entries.includes(entry) || (!entry.pinned && !this._persistUnpinned))
                continue;
            const path = this._imagePath(entry);
            try {
                Gio.File.new_for_path(path).replace_contents(entry.bytes.get_data(),
                    null, false, Gio.FileCreateFlags.PRIVATE, null);
                entry.imagePath = path;
                delete entry.bytes;
                this._dirty = true;
            } catch (error) {
                console.error(`[Clipboard History] Cache flush failed: ${error.message}`);
            }
        }
        this._writes.clear();
        this._writeIndex();
    }

    _writeIndex() {
        if (this._idle) {
            GLib.Source.remove(this._idle);
            this._idle = 0;
        }
        if (!this._dirty)
            return;
        try {
            const saved = this._entries.filter(e =>
                (this._persistUnpinned || e.pinned) && (e.type !== 'image' || e.imagePath));
            Gio.File.new_for_path(HISTORY_FILE).replace_contents(JSON.stringify(saved),
                null, false, Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null);
            this._dirty = false;
        } catch (e) {
            console.error(`[Clipboard History] Failed to save history: ${e.message}`);
        }
    }

    _load() {
        try {
            const file = Gio.File.new_for_path(HISTORY_FILE);
            if (!file.query_exists(null)) {
                this._entries = [];
                return;
            }

            const [success, contents] = file.load_contents(null);
            if (success) {
                const decoder = new TextDecoder('utf-8');
                const json = decoder.decode(contents);
                this._entries = JSON.parse(json);

                // Validate and process loaded entries
                this._entries = this._entries.filter(entry => {
                    if (!entry.id || !entry.type || !entry.timestamp)
                        return false;
                    if (entry.type === 'image') {
                        if (!entry.imagePath || GLib.path_get_dirname(entry.imagePath) !== IMAGES_DIR)
                            return false;
                        // Check if the cached image still exists
                        const imgFile = Gio.File.new_for_path(entry.imagePath);
                        if (!imgFile.query_exists(null))
                            return false;
                    }
                    if (entry.type === 'text') {
                        if (typeof entry.content !== 'string')
                            return false;
                        entry.subtype = detectTextSubtype(entry.content);
                    }
                    return true;
                });
            }
        } catch (e) {
            console.error(`[Clipboard History] Failed to load history (starting fresh): ${e.message}`);
            this._entries = [];
        }
    }
}
