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
        this._load();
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
    addText(text, sourceApp = '', subtype = 'text') {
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

    /**
     * Add a new image entry.
     * @param {string} imagePath - Path to the cached PNG file
     * @param {string} [sourceApp] - WM_CLASS of the source application
     * @param {string} [imageHash] - Hash for deduplication
     * @returns {object|null} The created entry, or null if deduplicated
     */
    addImage(imagePath, sourceApp = '', imageHash = '') {
        // Dedupe: if the most recent entry is the same image, skip
        if (imageHash && this._entries.length > 0 &&
            this._entries[0].type === 'image' &&
            this._entries[0].imageHash === imageHash) {
            return null;
        }

        // Dedupe against any entry in history — move to top
        if (imageHash) {
            const existingIndex = this._entries.findIndex(
                e => e.type === 'image' && e.imageHash === imageHash
            );
            if (existingIndex > 0) {
                const [existing] = this._entries.splice(existingIndex, 1);
                existing.timestamp = Math.floor(Date.now() / 1000);
                existing.sourceApp = sourceApp || existing.sourceApp;
                this._entries.unshift(existing);
                // Delete the newly saved duplicate file
                try {
                    const file = Gio.File.new_for_path(imagePath);
                    if (file.query_exists(null))
                        file.delete(null);
                } catch (e) {
                    // Best effort
                }
                this._save();
                this._notify();
                return existing;
            }
        }

        const entry = {
            id: this._generateId(),
            type: 'image',
            content: null,
            imagePath: imagePath,
            imageHash: imageHash,
            sourceApp: sourceApp,
            timestamp: Math.floor(Date.now() / 1000),
            pinned: false,
        };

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
    }

    /** Update persist-unpinned setting */
    setPersistUnpinned(persistUnpinned) {
        this._persistUnpinned = persistUnpinned;
        this._save();
    }

    destroy() {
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

    _save() {
        try {
            const entriesToSave = this._persistUnpinned
                ? this._entries
                : this._entries.filter(e => e.pinned);
            const json = JSON.stringify(entriesToSave, null, 2);
            const file = Gio.File.new_for_path(HISTORY_FILE);
            file.replace_contents(
                json,
                null,   // etag
                false,  // make_backup
                Gio.FileCreateFlags.REPLACE_DESTINATION,
                null    // cancellable
            );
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
                    if (entry.type === 'image' && entry.imagePath) {
                        // Check if the cached image still exists
                        const imgFile = Gio.File.new_for_path(entry.imagePath);
                        if (!imgFile.query_exists(null))
                            return false;
                    }
                    if (entry.type === 'text') {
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
