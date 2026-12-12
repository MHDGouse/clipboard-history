/**
 * prefs.js — Preferences window for Clipboard History extension
 *
 * Opens via GNOME Extensions app or:
 *   gnome-extensions prefs clipboard-history@mhdgouse.github.io
 *
 * Uses Adw (libadwaita) widgets for native GNOME look & feel.
 */

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk?version=4.0';
import Gio from 'gi://Gio';
import { ExtensionPreferences, gettext as _ } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class ClipboardHistoryPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        // ═══════════════════════════════════════════════════════
        //  General page
        // ═══════════════════════════════════════════════════════

        const generalPage = new Adw.PreferencesPage({
            title: _('General'),
            icon_name: 'preferences-system-symbolic',
        });
        window.add(generalPage);

        // ── History Settings ──
        const historyGroup = new Adw.PreferencesGroup({
            title: _('History'),
            description: _('Configure clipboard history limits'),
        });
        generalPage.add(historyGroup);

        // Max text entries
        const maxTextRow = new Adw.SpinRow({
            title: _('Maximum text entries'),
            subtitle: _('Pinned items are not counted'),
            adjustment: new Gtk.Adjustment({
                lower: 5,
                upper: 500,
                step_increment: 5,
                page_increment: 25,
                value: settings.get_int('max-text-entries'),
            }),
        });
        settings.bind('max-text-entries', maxTextRow, 'value',
            Gio.SettingsBindFlags.DEFAULT);
        historyGroup.add(maxTextRow);

        // Max image entries
        const maxImageRow = new Adw.SpinRow({
            title: _('Maximum image entries'),
            subtitle: _('Pinned images are exempt from this limit'),
            adjustment: new Gtk.Adjustment({
                lower: 1,
                upper: 100,
                step_increment: 1,
                page_increment: 10,
                value: settings.get_int('max-image-entries'),
            }),
        });
        settings.bind('max-image-entries', maxImageRow, 'value',
            Gio.SettingsBindFlags.DEFAULT);
        historyGroup.add(maxImageRow);

        // ── Behavior Settings ──
        const behaviorGroup = new Adw.PreferencesGroup({
            title: _('Behavior'),
            description: _('Configure extension behavior'),
        });
        generalPage.add(behaviorGroup);

        // Capture images toggle
        const captureImagesRow = new Adw.SwitchRow({
            title: _('Capture images'),
            subtitle: _('Store image content from the clipboard'),
        });
        settings.bind('capture-images', captureImagesRow, 'active',
            Gio.SettingsBindFlags.DEFAULT);
        behaviorGroup.add(captureImagesRow);

        // Auto-paste toggle
        const autoPasteRow = new Adw.SwitchRow({
            title: _('Auto-paste on selection'),
            subtitle: _('Automatically insert selected item into active window (simulates Ctrl+V)'),
        });
        settings.bind('auto-paste', autoPasteRow, 'active',
            Gio.SettingsBindFlags.DEFAULT);
        behaviorGroup.add(autoPasteRow);

        // Clear on logout toggle
        const clearOnLogoutRow = new Adw.SwitchRow({
            title: _('Clear history on logout'),
            subtitle: _('Remove all non-pinned entries when session ends'),
        });
        settings.bind('clear-on-logout', clearOnLogoutRow, 'active',
            Gio.SettingsBindFlags.DEFAULT);
        behaviorGroup.add(clearOnLogoutRow);

        // Poll interval
        const pollRow = new Adw.SpinRow({
            title: _('Capture delay (ms)'),
            subtitle: _('Delay after a clipboard change before reading the content'),
            adjustment: new Gtk.Adjustment({
                lower: 100,
                upper: 5000,
                step_increment: 100,
                page_increment: 500,
                value: settings.get_int('poll-interval-ms'),
            }),
        });
        settings.bind('poll-interval-ms', pollRow, 'value',
            Gio.SettingsBindFlags.DEFAULT);
        behaviorGroup.add(pollRow);

        // ═══════════════════════════════════════════════════════
        //  Privacy page
        // ═══════════════════════════════════════════════════════

        const privacyPage = new Adw.PreferencesPage({
            title: _('Privacy'),
            icon_name: 'security-high-symbolic',
        });
        window.add(privacyPage);

        // ── Privacy Controls ──
        const privacyGroup = new Adw.PreferencesGroup({
            title: _('Privacy Controls'),
            description: _('Control what gets captured'),
        });
        privacyPage.add(privacyGroup);

        // Incognito mode
        const incognitoRow = new Adw.SwitchRow({
            title: _('Incognito mode'),
            subtitle: _('When active, no new clipboard entries are captured'),
        });
        settings.bind('incognito-mode', incognitoRow, 'active',
            Gio.SettingsBindFlags.DEFAULT);
        privacyGroup.add(incognitoRow);

        // Persist unpinned entries
        const persistUnpinnedRow = new Adw.SwitchRow({
            title: _('Persist unpinned entries'),
            subtitle: _('Save unpinned history to disk. If disabled, unpinned history lives in memory only'),
        });
        settings.bind('persist-unpinned', persistUnpinnedRow, 'active',
            Gio.SettingsBindFlags.DEFAULT);
        privacyGroup.add(persistUnpinnedRow);

        // ── Excluded Apps ──
        const excludedGroup = new Adw.PreferencesGroup({
            title: _('Excluded Applications'),
            description: _('Clipboard copies from these apps will be ignored. Use the WM_CLASS name (e.g. "firefox", "org.keepassxc.KeePassXC")'),
        });
        privacyPage.add(excludedGroup);

        // Current excluded apps
        this._buildExcludedAppsList(excludedGroup, settings);

        // ═══════════════════════════════════════════════════════
        //  About page
        // ═══════════════════════════════════════════════════════

        const aboutPage = new Adw.PreferencesPage({
            title: _('About'),
            icon_name: 'help-about-symbolic',
        });
        window.add(aboutPage);

        const aboutGroup = new Adw.PreferencesGroup({
            title: _('Clipboard History'),
            description: _('Windows-style clipboard history for GNOME'),
        });
        aboutPage.add(aboutGroup);

        const hotkeyRow = new Adw.EntryRow({
            title: _('Keyboard shortcut (e.g. <Super><Shift>v)'),
            text: settings.get_strv('toggle-hotkey')[0] ?? '',
            show_apply_button: true,
            use_markup: false,
        });
        hotkeyRow.connect('apply', () => {
            const text = hotkeyRow.text.trim();
            const [ok, key, mods] = Gtk.accelerator_parse(text);
            if (text && (!ok || !mods || !Gtk.accelerator_valid(key, mods))) {
                hotkeyRow.add_css_class('error');
                return;
            }
            hotkeyRow.remove_css_class('error');
            settings.set_strv('toggle-hotkey', text ? [Gtk.accelerator_name(key, mods)] : []);
        });
        behaviorGroup.add(hotkeyRow);

        const dataRow = new Adw.ActionRow({
            title: _('Data location'),
            subtitle: _('~/.local/share/clipboard-history/'),
        });
        dataRow.add_suffix(new Gtk.Image({
            icon_name: 'folder-symbolic',
        }));
        aboutGroup.add(dataRow);
    }

    _buildExcludedAppsList(group, settings) {
        const excludedApps = settings.get_strv('excluded-apps');

        // Add an entry + button to add new apps
        const addRow = new Adw.ActionRow({
            title: _('Add excluded app'),
        });

        const entry = new Gtk.Entry({
            placeholder_text: 'WM_CLASS (e.g. firefox)',
            hexpand: true,
            valign: Gtk.Align.CENTER,
        });
        addRow.add_suffix(entry);

        const addBtn = new Gtk.Button({
            icon_name: 'list-add-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        addBtn.connect('clicked', () => {
            const text = entry.get_text().trim();
            if (text) {
                const current = settings.get_strv('excluded-apps');
                if (!current.includes(text)) {
                    current.push(text);
                    settings.set_strv('excluded-apps', current);
                    entry.set_text('');
                    // Rebuild list (simple approach for small lists)
                    this._rebuildExcludedRows(group, settings);
                }
            }
        });
        addRow.add_suffix(addBtn);
        group.add(addRow);

        // Show current excluded apps
        this._rebuildExcludedRows(group, settings);
    }

    _rebuildExcludedRows(group, settings) {
        // Remove old dynamic rows (keep the first row which is the "add" row)
        // We tag dynamic rows with a custom property
        const children = [];
        let child = group.get_first_child();
        while (child) {
            const next = child.get_next_sibling();
            if (child._isDynamicExcludedRow)
                group.remove(child);
            child = next;
        }

        const excludedApps = settings.get_strv('excluded-apps');
        for (const app of excludedApps) {
            const row = new Adw.ActionRow({
                title: app,
                icon_name: 'application-x-executable-symbolic',
            });
            row._isDynamicExcludedRow = true;

            const removeBtn = new Gtk.Button({
                icon_name: 'list-remove-symbolic',
                valign: Gtk.Align.CENTER,
                css_classes: ['flat', 'error'],
            });
            removeBtn.connect('clicked', () => {
                const current = settings.get_strv('excluded-apps');
                const idx = current.indexOf(app);
                if (idx !== -1) {
                    current.splice(idx, 1);
                    settings.set_strv('excluded-apps', current);
                    this._rebuildExcludedRows(group, settings);
                }
            });
            row.add_suffix(removeBtn);
            group.add(row);
        }
    }
}
