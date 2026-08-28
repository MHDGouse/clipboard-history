/**
 * pasteService.js — Shared paste simulation & terminal detection
 *
 * Provides a single source of truth for:
 *   - Terminal WM_CLASS identification
 *   - Clutter virtual keyboard paste simulation (Ctrl+V / Ctrl+Shift+V)
 *   - Clipboard content setting (text & image)
 *
 * Used by both historyPanel.js and panelIndicator.js to avoid
 * code duplication and ensure consistent behavior.
 */

import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

/**
 * Known terminal emulator WM_CLASS values.
 * Used to determine whether to send Ctrl+Shift+V (terminal paste)
 * instead of Ctrl+V (standard paste).
 */
export const TERMINAL_WM_CLASSES = [
    'gnome-terminal-server', 'gnome-terminal', 'org.gnome.Console', 'kgx',
    'ptyxis', 'prompt', 'kitty', 'alacritty', 'wezterm', 'foot',
    'tilix', 'terminator', 'xterm', 'konsole', 'urxvt',
    'xfce4-terminal', 'guake', 'tilda', 'dev.zed.Zed', 'console',
];

/**
 * Check if a WM_CLASS string belongs to a terminal emulator.
 * @param {string} wmClass - The WM_CLASS of the focused window
 * @returns {boolean}
 */
export function isTerminalApp(wmClass) {
    if (!wmClass) return false;
    const lower = wmClass.toLowerCase();
    return TERMINAL_WM_CLASSES.some(term => lower.includes(term.toLowerCase()));
}

/**
 * Get the WM_CLASS of the currently focused window.
 * @returns {string} WM_CLASS string, or empty string on failure
 */
export function getActiveWmClass() {
    try {
        const focusedWindow = global.display.get_focus_window();
        if (focusedWindow)
            return focusedWindow.get_wm_class() || '';
    } catch (e) {
        // Silently fail — WM_CLASS is optional metadata
    }
    return '';
}

/**
 * Detect if the currently focused window is a terminal emulator.
 * @returns {boolean}
 */
export function isFocusedWindowTerminal() {
    return isTerminalApp(getActiveWmClass());
}

/**
 * Simulate a paste keystroke via Clutter's virtual keyboard device.
 *
 * Sends Ctrl+V for standard apps, or Ctrl+Shift+V for terminal emulators.
 * Uses monotonic microsecond timestamps with 1ms spacing between events
 * to ensure correct key ordering.
 *
 * @param {boolean} isTerminal - If true, simulates Ctrl+Shift+V
 */
export function simulatePaste(isTerminal = false) {
    try {
        const seat = Clutter.get_default_backend().get_default_seat();
        const virtualDevice = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        let t = GLib.get_monotonic_time();

        // Press Ctrl
        virtualDevice.notify_keyval(t, Clutter.KEY_Control_L, Clutter.KeyState.PRESSED);
        t += 1000;

        if (isTerminal) {
            // Press Shift for terminal apps
            virtualDevice.notify_keyval(t, Clutter.KEY_Shift_L, Clutter.KeyState.PRESSED);
            t += 1000;
            // For terminal auto-paste with Shift held, notify uppercase V
            virtualDevice.notify_keyval(t, Clutter.KEY_V, Clutter.KeyState.PRESSED);
            t += 1000;
            virtualDevice.notify_keyval(t, Clutter.KEY_V, Clutter.KeyState.RELEASED);
            t += 1000;
            virtualDevice.notify_keyval(t, Clutter.KEY_Shift_L, Clutter.KeyState.RELEASED);
            t += 1000;
        } else {
            virtualDevice.notify_keyval(t, Clutter.KEY_v, Clutter.KeyState.PRESSED);
            t += 1000;
            virtualDevice.notify_keyval(t, Clutter.KEY_v, Clutter.KeyState.RELEASED);
            t += 1000;
        }

        // Release Ctrl
        virtualDevice.notify_keyval(t, Clutter.KEY_Control_L, Clutter.KeyState.RELEASED);
    } catch (e) {
        console.error(`[Clipboard History] Auto-paste failed: ${e.message}`);
    }
}

/**
 * Set the system clipboard to a text string.
 * @param {string} text - The text to place on the clipboard
 */
export function setClipboardText(text) {
    const clipboard = St.Clipboard.get_default();
    clipboard.set_text(St.ClipboardType.CLIPBOARD, text);
}

/**
 * Set the system clipboard to an image from a cached file.
 * Reads the PNG bytes and sets them on the clipboard.
 * @param {string} imagePath - Absolute path to the PNG file
 */
export function setClipboardImage(imagePath) {
    try {
        const file = Gio.File.new_for_path(imagePath);
        if (!file.query_exists(null)) {
            console.error(`[Clipboard History] Image file not found: ${imagePath}`);
            return;
        }

        const [success, contents] = file.load_contents(null);
        if (!success)
            return;

        const clipboard = St.Clipboard.get_default();
        clipboard.set_content(
            St.ClipboardType.CLIPBOARD,
            'image/png',
            GLib.Bytes.new(contents)
        );
    } catch (e) {
        console.error(`[Clipboard History] Failed to set clipboard image: ${e.message}`);
    }
}

/**
 * Set the clipboard content from a history entry (text or image).
 * @param {object} entry - A history store entry object
 */
export function setClipboardFromEntry(entry) {
    if (entry.type === 'text') {
        setClipboardText(entry.content);
    } else if (entry.type === 'image' && entry.imagePath) {
        setClipboardImage(entry.imagePath);
    }
}
