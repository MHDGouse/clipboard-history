/**
 * panelIndicator.js — Top-bar clipboard icon + quick dropdown menu
 *
 * Shows a clipboard icon in the GNOME top bar with a dropdown
 * for quick access to recent items, incognito toggle, and clear.
 */

import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import St from 'gi://St';
import GLib from 'gi://GLib';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {
    isFocusedWindowTerminal,
    simulatePaste,
    setClipboardFromEntry,
} from '../lib/pasteService.js';

const MAX_QUICK_ITEMS = 5;
const TRUNCATE_LENGTH = 60;

export const ClipboardIndicator = GObject.registerClass(
class ClipboardIndicator extends PanelMenu.Button {
    _init(settings, historyStore, onShowAll) {
        super._init(0.0, 'Clipboard History Indicator');

        this._settings = settings;
        this._historyStore = historyStore;
        this._onShowAll = onShowAll;
        this._pasteSourceId = null;

        this._icon = new St.Icon({
            icon_name: 'edit-paste-symbolic',
            style_class: 'system-status-icon clipboard-indicator-icon',
        });
        this.add_child(this._icon);

        this._buildMenu();

        this._storeListener = () => this._updateQuickItems();
        this._historyStore.addListener(this._storeListener);

        this._incognitoChangedId = this._settings.connect(
            'changed::incognito-mode',
            () => this._updateIncognitoState()
        );

        this._updateIncognitoState();
    }

    _buildMenu() {
        this._quickSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._quickSection);
        this._updateQuickItems();

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const showAllItem = new PopupMenu.PopupMenuItem('Show All');
        showAllItem.connect('activate', () => {
            this.menu.close();
            if (this._onShowAll)
                this._onShowAll();
        });
        this.menu.addMenuItem(showAllItem);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._incognitoItem = new PopupMenu.PopupSwitchMenuItem('Incognito Mode', false);
        this._incognitoItem.connect('toggled', (_item, state) => {
            this._settings.set_boolean('incognito-mode', state);
        });
        this.menu.addMenuItem(this._incognitoItem);

        const clearItem = new PopupMenu.PopupMenuItem('Clear History');
        clearItem.connect('activate', () => {
            this._historyStore.clearAll();
        });
        this.menu.addMenuItem(clearItem);
    }

    _updateQuickItems() {
        this._quickSection.removeAll();

        const entries = this._historyStore.getAll();

        if (entries.length === 0) {
            const emptyItem = new PopupMenu.PopupMenuItem('No clipboard history');
            emptyItem.setSensitive(false);
            this._quickSection.addMenuItem(emptyItem);
            return;
        }

        const quickEntries = entries.slice(0, MAX_QUICK_ITEMS);
        for (const entry of quickEntries) {
            let label;
            if (entry.type === 'text') {
                label = this._truncateText(entry.content);
            } else if (entry.type === 'image') {
                label = 'Image';
            } else {
                label = '(unknown)';
            }

            const item = new PopupMenu.PopupMenuItem(label);

            if (entry.pinned) {
                item.insert_child_at_index(new St.Icon({
                    icon_name: 'view-pin-symbolic',
                    icon_size: 14,
                    style_class: 'popup-menu-icon',
                }), 1);
            }

            if (entry.type === 'image') {
                item.insert_child_at_index(new St.Icon({
                    icon_name: 'image-x-generic-symbolic',
                    icon_size: 14,
                    style_class: 'popup-menu-icon',
                }), 1);
            }

            item.connect('activate', () => {
                this._selectEntry(entry);
            });

            this._quickSection.addMenuItem(item);
        }

        if (entries.length > MAX_QUICK_ITEMS) {
            const moreItem = new PopupMenu.PopupMenuItem(
                `${entries.length - MAX_QUICK_ITEMS} more items...`
            );
            moreItem.setSensitive(false);
            this._quickSection.addMenuItem(moreItem);
        }
    }

    async _selectEntry(entry) {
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

        const autoPaste = !this._settings || this._settings.get_boolean('auto-paste');
        this.menu.close();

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

    _updateIncognitoState() {
        const incognito = this._settings.get_boolean('incognito-mode');
        this._incognitoItem.setToggleState(incognito);

        if (incognito) {
            this._icon.icon_name = 'changes-prevent-symbolic';
            this._icon.add_style_class_name('clipboard-incognito');
        } else {
            this._icon.icon_name = 'edit-paste-symbolic';
            this._icon.remove_style_class_name('clipboard-incognito');
        }
    }

    _truncateText(text) {
        let clean = text.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
        if (clean.length > TRUNCATE_LENGTH)
            clean = clean.substring(0, TRUNCATE_LENGTH) + '…';
        return clean;
    }

    destroy() {
        this._restore?.cancel();
        if (this._pasteSourceId) {
            GLib.Source.remove(this._pasteSourceId);
            this._pasteSourceId = null;
        }

        if (this._storeListener) {
            this._historyStore.removeListener(this._storeListener);
            this._storeListener = null;
        }

        if (this._incognitoChangedId) {
            this._settings.disconnect(this._incognitoChangedId);
            this._incognitoChangedId = null;
        }

        super.destroy();
    }
});
