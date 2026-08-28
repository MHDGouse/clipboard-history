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
        this._screenLocked = false;
        this._settings = this.getSettings();

        this._historyStore = new HistoryStore({
            maxTextEntries: this._settings.get_int('max-text-entries'),
            maxImageEntries: this._settings.get_int('max-image-entries'),
            persistUnpinned: this._settings.get_boolean('persist-unpinned'),
        });

        this._clipboardMonitor = new ClipboardMonitor({
            intervalMs: this._settings.get_int('poll-interval-ms'),
            onNewText: (text, subtype) => this._onNewClipboardText(text, subtype),
            onNewImage: (imagePath, hash) => this._onNewClipboardImage(imagePath, hash),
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

        this._screenSaverProxy = null;
        this._screenSaverSignalId = null;
        Gio.DBusProxy.new_for_bus(
            Gio.BusType.SESSION, Gio.DBusProxyFlags.NONE, null,
            'org.gnome.ScreenSaver', '/org/gnome/ScreenSaver',
            'org.gnome.ScreenSaver', null,
            (source, result) => {
                try {
                    this._screenSaverProxy = Gio.DBusProxy.new_for_bus_finish(result);
                    this._screenSaverSignalId = this._screenSaverProxy.connect(
                        'g-signal', (proxy, senderName, signalName, params) => {
                            if (signalName === 'ActiveChanged')
                                this._screenLocked = params.get_child_value(0).get_boolean();
                        }
                    );
                } catch (e) {
                    console.error(`[Clipboard History] ScreenSaver DBus error: ${e.message}`);
                }
            }
        );

        this._loginManagerProxy = null;
        this._shutdownSignalId = null;
        Gio.DBusProxy.new_for_bus(
            Gio.BusType.SYSTEM, Gio.DBusProxyFlags.NONE, null,
            'org.freedesktop.login1', '/org/freedesktop/login1',
            'org.freedesktop.login1.Manager', null,
            (source, result) => {
                try {
                    this._loginManagerProxy = Gio.DBusProxy.new_for_bus_finish(result);
                    this._shutdownSignalId = this._loginManagerProxy.connect(
                        'g-signal', (proxy, senderName, signalName, params) => {
                            if (signalName === 'PrepareForShutdown') {
                                const active = params.get_child_value(0).get_boolean();
                                if (active && this._settings &&
                                    this._settings.get_boolean('clear-on-logout') &&
                                    this._historyStore)
                                    this._historyStore.clearAll();
                            }
                        }
                    );
                } catch (e) {
                    console.error(`[Clipboard History] Login1 DBus error: ${e.message}`);
                }
            }
        );
    }

    disable() {
        if (this._screenSaverProxy && this._screenSaverSignalId) {
            this._screenSaverProxy.disconnect(this._screenSaverSignalId);
            this._screenSaverSignalId = null;
            this._screenSaverProxy = null;
        }
        if (this._loginManagerProxy && this._shutdownSignalId) {
            this._loginManagerProxy.disconnect(this._shutdownSignalId);
            this._shutdownSignalId = null;
            this._loginManagerProxy = null;
        }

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

    _onNewClipboardText(text, subtype = 'text') {
        this._historyStore.addText(text, this._getFocusedAppWmClass(), subtype);
    }

    _onNewClipboardImage(imagePath, hash) {
        this._historyStore.addImage(imagePath, this._getFocusedAppWmClass(), hash);
    }

    _shouldCapture() {
        if (this._screenLocked)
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
