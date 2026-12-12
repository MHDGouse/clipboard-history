/**
 * extension.js — Main entry point for Clipboard History extension
 *
 * Wires together all components: clipboard monitor, history store,
 * panel indicator, history popup, and the global keybinding.
 *
 * GNOME Shell 46 / ESM format.
 */

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import Gio from 'gi://Gio';

import { ClipboardMonitor } from './lib/clipboardMonitor.js';
import { HistoryStore } from './lib/historyStore.js';
import { ClipboardIndicator } from './ui/panelIndicator.js';
import { HistoryPanel } from './ui/historyPanel.js';

const KEYBINDING_NAME = 'toggle-hotkey';

export default class ClipboardHistoryExtension extends Extension {
    enable() {
        this._settings = this.getSettings();

        this._historyStore = new HistoryStore({
            maxTextEntries: this._settings.get_int('max-text-entries'),
            maxImageEntries: this._settings.get_int('max-image-entries'),
            persistUnpinned: this._settings.get_boolean('persist-unpinned'),
        });

        this._clipboardMonitor = new ClipboardMonitor({
            intervalMs: this._settings.get_int('poll-interval-ms'),
            onNewText: (text, source) => this._historyStore.addText(text, source),
            onNewImage: (bytes, source, mime) => this._historyStore.addImage(bytes, source, mime),
            shouldCapture: () => this._shouldCapture(),
            captureImages: this._settings.get_boolean('capture-images'),
        });
        this._clipboardMonitor.start();

        this._historyPanel = new HistoryPanel(this._historyStore, this._settings);
        Main.layoutManager.addTopChrome(this._historyPanel);

        this._indicator = new ClipboardIndicator(
            this._settings,
            this._historyStore,
            () => this._togglePanel()
        );
        Main.panel.addToStatusArea('clipboard-history', this._indicator);

        Main.wm.addKeybinding(
            KEYBINDING_NAME,
            this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
            () => this._togglePanel()
        );

        this._settingsChangedIds = [];
        this._settingsChangedIds.push(
            this._settings.connect('changed::max-text-entries', () => {
                this._historyStore.setLimits(
                    this._settings.get_int('max-text-entries'),
                    this._settings.get_int('max-image-entries')
                );
            })
        );
        this._settingsChangedIds.push(
            this._settings.connect('changed::max-image-entries', () => {
                this._historyStore.setLimits(
                    this._settings.get_int('max-text-entries'),
                    this._settings.get_int('max-image-entries')
                );
            })
        );
        this._settingsChangedIds.push(
            this._settings.connect('changed::poll-interval-ms', () => {
                this._clipboardMonitor.setInterval(
                    this._settings.get_int('poll-interval-ms')
                );
            })
        );
        this._settingsChangedIds.push(
            this._settings.connect('changed::capture-images', () => {
                this._clipboardMonitor.setCaptureImages(
                    this._settings.get_boolean('capture-images')
                );
            })
        );
        this._settingsChangedIds.push(
            this._settings.connect('changed::persist-unpinned', () => {
                this._historyStore.setPersistUnpinned(
                    this._settings.get_boolean('persist-unpinned')
                );
            })
        );

        for (const key of ['incognito-mode', 'excluded-apps']) {
            this._settingsChangedIds.push(this._settings.connect(
                `changed::${key}`, () => this._clipboardMonitor.invalidate()));
        }
        this._sessionSignal = Main.sessionMode.connect('updated', () =>
            this._clipboardMonitor.invalidate());

        const endSession = () => {
            this._clipboardMonitor.invalidate();
            if (this._settings.get_boolean('clear-on-logout'))
                this._historyStore.clearAll();
            this._historyStore.flush();
        };
        this._shellShutdown = global.connect('shutdown', endSession);
        this._shutdownSignalId = Gio.DBus.system.signal_subscribe(
            'org.freedesktop.login1', 'org.freedesktop.login1.Manager',
            'PrepareForShutdown', '/org/freedesktop/login1', null,
            Gio.DBusSignalFlags.NONE, (_bus, _sender, _path, _iface, _signal, params) => {
                if (params.get_child_value(0).get_boolean())
                    endSession();
            });
    }

    disable() {
        Main.sessionMode.disconnect(this._sessionSignal);
        global.disconnect(this._shellShutdown);
        Gio.DBus.system.signal_unsubscribe(this._shutdownSignalId);

        Main.wm.removeKeybinding(KEYBINDING_NAME);

        if (this._settingsChangedIds) {
            for (const id of this._settingsChangedIds)
                this._settings.disconnect(id);
            this._settingsChangedIds = null;
        }

        if (this._clipboardMonitor) {
            this._clipboardMonitor.destroy();
            this._clipboardMonitor = null;
        }

        if (this._historyPanel) {
            Main.layoutManager.removeChrome(this._historyPanel);
            this._historyPanel.destroy();
            this._historyPanel = null;
        }

        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }

        if (this._historyStore) {
            this._historyStore.destroy();
            this._historyStore = null;
        }

        this._settings = null;
    }

    _togglePanel() {
        if (this._historyPanel)
            this._historyPanel.toggle();
    }

    _shouldCapture() {
        if (Main.sessionMode.isLocked)
            return false;

        if (this._settings.get_boolean('incognito-mode'))
            return false;

        const excludedApps = this._settings.get_strv('excluded-apps');
        if (excludedApps.length > 0) {
            const wmClass = this._getFocusedAppWmClass();
            if (wmClass && excludedApps.some(app =>
                app.toLowerCase() === wmClass.toLowerCase()
            ))
                return false;
        }

        return true;
    }

    _getFocusedAppWmClass() {
        const focusedWindow = global.display.get_focus_window();
        if (focusedWindow)
            return focusedWindow.get_wm_class() || '';
        return '';
    }
}
