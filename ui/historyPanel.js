/**
 * historyPanel.js — Full-screen clipboard history popup (the "Win+V window")
 *
 * A searchable, scrollable popup panel showing all clipboard entries
 * with pin, delete, and selection actions. Positioned at center-right
 * of the screen, styled to match the GNOME Shell theme.
 */

import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import {readImage} from '../lib/imageIO.js';
import GdkPixbuf from 'gi://GdkPixbuf';
import Cogl from 'gi://Cogl';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {
    isFocusedWindowTerminal,
    simulatePaste,
    setClipboardFromEntry,
} from '../lib/pasteService.js';

const PANEL_WIDTH = 420;
const PANEL_MAX_HEIGHT = 520;
const ENTRY_PREVIEW_LENGTH = 120;
const IMAGE_THUMB_WIDTH = 80;
const IMAGE_THUMB_HEIGHT = 60;

export const HistoryPanel = GObject.registerClass(
class HistoryPanel extends St.BoxLayout {
    _init(historyStore, settings = null) {
        super._init({
            style_class: 'clipboard-history-panel',
            vertical: true,
            reactive: true,
            can_focus: true,
            track_hover: true,
            width: PANEL_WIDTH,
        });

        this._historyStore = historyStore;
        this._settings = settings;
        this._isOpen = false;
        this._focusedIndex = -1;
        this._entryRows = [];
        this._filterText = '';
        this._focusSourceId = null;
        this._pasteSourceId = null;

        // ── Header ──
        this._buildHeader();

        // ── Search entry ──
        this._buildSearchEntry();

        // ── Scrollable entry list ──
        this._buildEntryList();

        // ── Footer ──
        this._buildFooter();

        // ── Keyboard handling ──
        this.connect('key-press-event', this._onKeyPress.bind(this));

        // ── History change listener ──
        this._storeListener = () => {
            if (this._isOpen)
                this._refreshEntries();
        };
        this._historyStore.addListener(this._storeListener);

        // Register before the panel so only presses outside it hit this layer.
        // A stage listener alone can miss events routed to Wayland clients.
        this._backdrop = new St.Widget({reactive: true, visible: false});
        this._backdrop.add_constraint(new Clutter.BindConstraint({
            source: global.stage,
            coordinate: Clutter.BindCoordinate.SIZE,
        }));
        this._backdrop.connect('button-press-event', () => {
            this.close();
            return Clutter.EVENT_STOP;
        });
        this._backdrop.connect('touch-event', (_actor, event) => {
            if (event.type() === Clutter.EventType.TOUCH_BEGIN)
                this.close();
            return Clutter.EVENT_STOP;
        });
        Main.layoutManager.addTopChrome(this._backdrop);

        // Start hidden
        this.hide();
    }

    // ═══════════════════════════════════════════════════════════
    //  Public API
    // ═══════════════════════════════════════════════════════════

    toggle() {
        if (this._isOpen)
            this.close();
        else
            this.open();
    }

    open() {
        if (this._isOpen)
            return;

        this._isOpen = true;
        this._filterText = '';
        this._searchEntry.set_text('');
        this._focusedIndex = -1;
        this._refreshEntries();
        this._positionPanel();
        this._backdrop.show();
        this.show();
        this.ease({
            opacity: 255,
            duration: 200,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });

        this._focusSourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
            this.grab_key_focus();
            this._focusSourceId = null;
            return GLib.SOURCE_REMOVE;
        });
    }

    close() {
        if (!this._isOpen)
            return;

        this._isOpen = false;
        this._stopListening();
        this.ease({
            opacity: 0,
            duration: 150,
            mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onComplete: () => this.hide(),
        });
    }

    get isOpen() {
        return this._isOpen;
    }

    // ═══════════════════════════════════════════════════════════
    //  Build UI
    // ═══════════════════════════════════════════════════════════

    _iconButton(style, icon, label) {
        return new St.Button({
            style_class: `clipboard-icon-btn ${style}`,
            accessible_name: label,
            y_align: Clutter.ActorAlign.CENTER,
            track_hover: true,
            child: new St.Icon({icon_name: icon, icon_size: 16}),
        });
    }

    _buildHeader() {
        const header = new St.BoxLayout({
            style_class: 'clipboard-panel-header',
            x_expand: true,
        });

        const title = new St.Label({
            text: 'Clipboard History',
            style_class: 'clipboard-panel-title',
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        header.add_child(title);

        const closeBtn = this._iconButton(
            'clipboard-panel-close-btn',
            'window-close-symbolic', 'Close');
        closeBtn.connect('clicked', () => this.close());
        header.add_child(closeBtn);

        this.add_child(header);
    }

    _buildSearchEntry() {
        this._searchEntry = new St.Entry({
            style_class: 'clipboard-search-entry',
            hint_text: 'Search clipboard history…',
            can_focus: true,
            x_expand: true,
        });

        this._searchEntry.get_clutter_text().connect('text-changed', () => {
            this._filterText = this._searchEntry.get_text();
            this._refreshEntries();
        });

        // Prevent keyboard events from bubbling past the search entry
        this._searchEntry.get_clutter_text().connect('key-press-event', (actor, event) => {
            const symbol = event.get_key_symbol();
            // Let arrow down move focus to the list
            if (symbol === Clutter.KEY_Down) {
                this._focusEntry(0);
                return Clutter.EVENT_STOP;
            }
            // Let Escape close the panel
            if (symbol === Clutter.KEY_Escape) {
                this.close();
                return Clutter.EVENT_STOP;
            }
            // Let all other keys be handled normally (typing in search)
            return Clutter.EVENT_PROPAGATE;
        });

        this.add_child(this._searchEntry);
    }

    _buildEntryList() {
        this._scrollView = new St.ScrollView({
            style_class: 'clipboard-scroll-view',
            overlay_scrollbars: false,
            x_expand: true,
            y_expand: true,
        });
        this._scrollView.set_policy(St.PolicyType.NEVER, St.PolicyType.AUTOMATIC);

        this._listBox = new St.BoxLayout({
            style_class: 'clipboard-list-box',
            vertical: true,
            x_expand: true,
        });

        this._scrollView.set_child(this._listBox);
        this.add_child(this._scrollView);
    }

    _buildFooter() {
        const footer = new St.BoxLayout({
            style_class: 'clipboard-panel-footer',
            x_expand: true,
        });

        this._countLabel = new St.Label({
            text: '0 items',
            style_class: 'clipboard-panel-count',
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        footer.add_child(this._countLabel);

        const clearBtn = new St.Button({
            style_class: 'clipboard-clear-btn',
            child: new St.Label({
                text: 'Clear All',
                style_class: 'clipboard-clear-btn-label',
            }),
        });
        clearBtn.connect('clicked', () => {
            this._historyStore.clearAll();
        });
        footer.add_child(clearBtn);

        this.add_child(footer);
    }

    // ═══════════════════════════════════════════════════════════
    //  Entry rendering
    // ═══════════════════════════════════════════════════════════

    _refreshEntries() {
        // Remove all existing rows
        this._listBox.destroy_all_children();
        this._entryRows = [];

        const entries = this._historyStore.search(this._filterText);
        this._countLabel.set_text(`${entries.length} item${entries.length !== 1 ? 's' : ''}`);

        if (entries.length === 0) {
            const emptyLabel = new St.Label({
                text: this._filterText ? 'No matching entries' : 'Clipboard history is empty',
                style_class: 'clipboard-empty-label',
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._listBox.add_child(emptyLabel);
            return;
        }

        for (let i = 0; i < entries.length; i++) {
            const row = this._createEntryRow(entries[i], i);
            this._listBox.add_child(row);
            this._entryRows.push(row);
        }
    }

    _createEntryRow(entry, index) {
        const row = new St.BoxLayout({
            style_class: 'clipboard-entry-row',
            reactive: true,
            can_focus: true,
            track_hover: true,
            x_expand: true,
        });
        row._entry = entry;
        row._index = index;

        // ── Type icon ──
        let iconName = 'edit-copy-symbolic';
        if (entry.type === 'image') {
            iconName = 'image-x-generic-symbolic';
        } else if (entry.subtype === 'link') {
            iconName = 'web-browser-symbolic';
        } else if (entry.subtype === 'color') {
            iconName = 'color-select-symbolic';
        }

        const typeIcon = new St.Icon({
            icon_name: iconName,
            style_class: 'clipboard-entry-type-icon',
            icon_size: 16,
        });
        row.add_child(typeIcon);

        // ── Content area ──
        const contentBox = new St.BoxLayout({
            vertical: true,
            x_expand: true,
            style_class: 'clipboard-entry-content-box',
        });

        // Preview: text or image thumbnail
        if (entry.type === 'text') {
            if (entry.subtype === 'color') {
                const colorBox = new St.BoxLayout({
                    vertical: false,
                    style_class: 'clipboard-entry-color-box',
                    x_expand: true,
                });

                const colorSwatch = new St.Widget({
                    style_class: 'clipboard-entry-color-swatch',
                    style: `background-color: ${entry.content.trim()};`,
                    width: 14,
                    height: 14,
                    y_align: Clutter.ActorAlign.CENTER,
                });
                colorBox.add_child(colorSwatch);

                const previewLabel = new St.Label({
                    text: this._truncatePreview(entry.content),
                    style_class: 'clipboard-entry-preview',
                    x_expand: true,
                });
                previewLabel.clutter_text.set_line_wrap(true);
                previewLabel.clutter_text.set_ellipsize(3);
                previewLabel.clutter_text.set_max_length(ENTRY_PREVIEW_LENGTH);
                colorBox.add_child(previewLabel);

                contentBox.add_child(colorBox);
            } else {
                const previewText = this._truncatePreview(entry.content);
                const previewLabel = new St.Label({
                    text: previewText,
                    style_class: 'clipboard-entry-preview',
                    x_expand: true,
                });
                previewLabel.clutter_text.set_line_wrap(true);
                previewLabel.clutter_text.set_ellipsize(3); // Pango.EllipsizeMode.END
                previewLabel.clutter_text.set_max_length(ENTRY_PREVIEW_LENGTH);
                contentBox.add_child(previewLabel);
            }
        } else if (entry.type === 'image') {
            contentBox.add_child(this._createImageThumbnail(entry));
        }

        // Timestamp
        const timeLabel = new St.Label({
            text: this._formatTimestamp(entry.timestamp),
            style_class: 'clipboard-entry-time',
        });
        contentBox.add_child(timeLabel);

        row.add_child(contentBox);

        // ── Explicit Paste button ──
        const pasteBtn = this._iconButton(
            'clipboard-paste-btn',
            'edit-paste-symbolic', 'Paste');
        pasteBtn.connect('clicked', () => {
            this._selectEntry(entry, true);
        });
        row.add_child(pasteBtn);

        // ── Pin button ──
        const pinBtn = this._iconButton(
            entry.pinned ? 'clipboard-pin-btn clipboard-pin-active' : 'clipboard-pin-btn',
            'view-pin-symbolic', entry.pinned ? 'Unpin' : 'Pin');
        pinBtn.connect('clicked', () => {
            this._historyStore.togglePin(entry.id);
        });
        row.add_child(pinBtn);

        // ── Delete button ──
        const deleteBtn = this._iconButton(
            'clipboard-delete-btn',
            'edit-delete-symbolic', 'Delete');
        deleteBtn.connect('clicked', () => {
            this._historyStore.removeEntry(entry.id);
        });
        row.add_child(deleteBtn);

        // ── Click row to copy/select ──
        row.connect('button-press-event', (actor, event) => {
            const source = global.stage.get_event_actor(event);
            if (source === pasteBtn || pasteBtn.contains(source) ||
                source === pinBtn || pinBtn.contains(source) ||
                source === deleteBtn || deleteBtn.contains(source)) {
                return Clutter.EVENT_PROPAGATE;
            }
            this._selectEntry(entry, false);
            return Clutter.EVENT_STOP;
        });

        // ── Hover effects ──
        row.connect('notify::hover', () => {
            if (row.hover)
                row.add_style_class_name('clipboard-entry-hover');
            else
                row.remove_style_class_name('clipboard-entry-hover');
        });

        return row;
    }

    _createImageThumbnail(entry) {
        const widget = new St.Widget({
            style_class: 'clipboard-entry-thumbnail',
            width: IMAGE_THUMB_WIDTH,
            height: IMAGE_THUMB_HEIGHT,
            x_align: Clutter.ActorAlign.START,
            content_gravity: Clutter.ContentGravity.RESIZE_ASPECT,
        });
        const cancel = new Gio.Cancellable();
        widget.connect('destroy', () => cancel.cancel());
        this._loadThumbnail(entry, widget, cancel);
        return widget;
    }

    async _loadThumbnail(entry, widget, cancel) {
        let stream;
        try {
            stream = await readImage(entry, cancel, true);
            let pixbuf = await new Promise((resolve, reject) => {
                GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream,
                    IMAGE_THUMB_WIDTH, IMAGE_THUMB_HEIGHT, true, cancel, (_, result) => {
                        try {
                            resolve(GdkPixbuf.Pixbuf.new_from_stream_finish(result));
                        } catch (error) {
                            reject(error);
                        }
                    });
            });
            if (cancel.is_cancelled())
                return;
            if (!pixbuf.get_has_alpha())
                pixbuf = pixbuf.add_alpha(false, 0, 0, 0);

            const thumbWidth = pixbuf.get_width();
            const thumbHeight = pixbuf.get_height();
            const pixelFormat = Cogl.PixelFormat.RGBA_8888;
            const rowstride = pixbuf.get_rowstride();

            // Clutter.Image was removed in newer GNOME Shell (48+/50); prefer St.ImageContent
            let image;
            if (St.ImageContent) {
                image = St.ImageContent.new_with_preferred_size(thumbWidth, thumbHeight);
                const pixelBytes = pixbuf.read_pixel_bytes();
                if (image.set_bytes.length === 6) {
                    const backend = global.stage?.context?.get_backend?.() ??
                        Clutter.get_default_backend();
                    image.set_bytes(
                        backend.get_cogl_context(),
                        pixelBytes,
                        pixelFormat,
                        thumbWidth,
                        thumbHeight,
                        rowstride
                    );
                } else {
                    image.set_bytes(
                        pixelBytes,
                        pixelFormat,
                        thumbWidth,
                        thumbHeight,
                        rowstride
                    );
                }
            } else {
                image = new Clutter.Image();
                image.set_data(
                    pixbuf.get_pixels(),
                    pixelFormat,
                    thumbWidth,
                    thumbHeight,
                    rowstride
                );
            }

            widget.set_size(thumbWidth, thumbHeight);
            widget.content = image;
        } catch (e) {
            if (!cancel.is_cancelled()) {
                widget.add_child(new St.Icon({icon_name: 'image-missing-symbolic'}));
                console.error(`[Clipboard History] Failed to create thumbnail: ${e.message}`);
            }
        } finally {
            stream?.close(null);
        }
    }

    // ═══════════════════════════════════════════════════════════
    //  Actions
    // ═══════════════════════════════════════════════════════════

    async _selectEntry(entry, forcePaste = false) {
        this._restore?.cancel();
        const restore = new Gio.Cancellable();
        this._restore = restore;
        if (this._pasteSourceId) {
            GLib.Source.remove(this._pasteSourceId);
            this._pasteSourceId = null;
        }
        const target = global.display.get_focus_window();
        if (!await setClipboardFromEntry(entry, restore) || restore.is_cancelled())
            return;

        const autoPaste = forcePaste || (!this._settings || this._settings.get_boolean('auto-paste'));
        this.close();

        if (autoPaste) {
            const isTerminal = isFocusedWindowTerminal();

            this._pasteSourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
                if (target && target === global.display.get_focus_window())
                    simulatePaste(isTerminal);
                this._pasteSourceId = null;
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    // ═══════════════════════════════════════════════════════════
    //  Keyboard navigation
    // ═══════════════════════════════════════════════════════════

    _onKeyPress(actor, event) {
        const symbol = event.get_key_symbol();

        switch (symbol) {
        case Clutter.KEY_Escape:
            this.close();
            return Clutter.EVENT_STOP;

        case Clutter.KEY_Down:
            this._moveFocus(1);
            return Clutter.EVENT_STOP;

        case Clutter.KEY_Up:
            this._moveFocus(-1);
            return Clutter.EVENT_STOP;

        case Clutter.KEY_Return:
        case Clutter.KEY_KP_Enter:
            if (this._focusedIndex >= 0 && this._focusedIndex < this._entryRows.length) {
                const row = this._entryRows[this._focusedIndex];
                this._selectEntry(row._entry);
            }
            return Clutter.EVENT_STOP;

        case Clutter.KEY_Tab:
            // Focus the search entry
            this._searchEntry.grab_key_focus();
            this._unfocusAllEntries();
            return Clutter.EVENT_STOP;

        default:
            // If it's a printable character, redirect to search entry
            if (event.get_key_unicode() && !this._searchEntry.has_key_focus()) {
                this._searchEntry.grab_key_focus();
                // Let the key propagate to the search entry
            }
            return Clutter.EVENT_PROPAGATE;
        }
    }

    _moveFocus(direction) {
        if (this._entryRows.length === 0)
            return;

        this._unfocusAllEntries();

        this._focusedIndex += direction;
        if (this._focusedIndex < 0)
            this._focusedIndex = 0;
        if (this._focusedIndex >= this._entryRows.length)
            this._focusedIndex = this._entryRows.length - 1;

        this._focusEntry(this._focusedIndex);
    }

    _focusEntry(index) {
        if (index < 0 || index >= this._entryRows.length)
            return;

        this._unfocusAllEntries();
        this._focusedIndex = index;
        const row = this._entryRows[index];
        row.add_style_class_name('clipboard-entry-focused');
        row.grab_key_focus();

        // Scroll into view safely
        try {
            const vbar = this._scrollView.get_vscroll_bar ? this._scrollView.get_vscroll_bar() : this._scrollView.vscroll;
            const scrollAdj = vbar ? (vbar.get_adjustment ? vbar.get_adjustment() : vbar.adjustment) : null;
            if (scrollAdj) {
                const rowAlloc = row.get_allocation_box();
                const scrollValue = scrollAdj.get_value();
                const pageSize = scrollAdj.get_page_size();

                if (rowAlloc.y1 < scrollValue) {
                    scrollAdj.set_value(rowAlloc.y1);
                } else if (rowAlloc.y2 > scrollValue + pageSize) {
                    scrollAdj.set_value(rowAlloc.y2 - pageSize);
                }
            }
        } catch (e) {
            // Best-effort auto-scroll
        }
    }

    _unfocusAllEntries() {
        for (const row of this._entryRows)
            row.remove_style_class_name('clipboard-entry-focused');
    }

    // ═══════════════════════════════════════════════════════════
    //  Utilities
    // ═══════════════════════════════════════════════════════════

    _positionPanel() {
        // Position at center-right of the primary monitor
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor)
            return;

        const x = Math.round(monitor.x + (monitor.width - PANEL_WIDTH) / 2);
        const y = Math.round(monitor.y + (monitor.height - PANEL_MAX_HEIGHT) / 2 + 30);
        this.set_position(x, y);
    }

    _truncatePreview(text) {
        let clean = text.replace(/\r\n/g, '\n');
        // Show up to 2 lines
        const lines = clean.split('\n');
        if (lines.length > 2)
            clean = lines.slice(0, 2).join('\n') + ' …';
        if (clean.length > ENTRY_PREVIEW_LENGTH)
            clean = clean.substring(0, ENTRY_PREVIEW_LENGTH) + '…';
        return clean;
    }

    _formatTimestamp(ts) {
        const now = Math.floor(Date.now() / 1000);
        const diff = now - ts;

        if (diff < 10)
            return 'just now';
        if (diff < 60)
            return `${diff}s ago`;
        if (diff < 3600)
            return `${Math.floor(diff / 60)}m ago`;
        if (diff < 86400)
            return `${Math.floor(diff / 3600)}h ago`;
        if (diff < 172800)
            return 'yesterday';
        return `${Math.floor(diff / 86400)}d ago`;
    }

    _stopListening() {
        this._backdrop.hide();
        if (this._focusSourceId) {
            GLib.Source.remove(this._focusSourceId);
            this._focusSourceId = null;
        }
    }

    destroy() {
        this._restore?.cancel();
        this._stopListening();
        Main.layoutManager.removeChrome(this._backdrop);
        this._backdrop.destroy();
        if (this._pasteSourceId) {
            GLib.Source.remove(this._pasteSourceId);
            this._pasteSourceId = null;
        }
        if (this._storeListener) {
            this._historyStore.removeListener(this._storeListener);
            this._storeListener = null;
        }
        super.destroy();
    }
});
