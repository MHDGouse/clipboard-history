# Clipboard History GNOME Shell Extension

A feature-packed, high-performance clipboard history manager built natively for **GNOME Shell 46+** (ESM / Wayland & X11).

This extension reads and stores clipboard data (text and images) locally on your device. No data is shared with third parties.

![GNOME Shell](https://img.shields.io/badge/GNOME-46%2B-blue?logo=gnome)
![License](https://img.shields.io/badge/License-MIT-green)
![Wayland Supported](https://img.shields.io/badge/Wayland-Native-orange)

---

## Features

- **Rich Clipboard History**: Captures **text**, **images**, **links**, and **colors** copied to your clipboard.
- **Context-Aware Auto-Paste**: Selecting an item automatically pastes it into your focused application (`Ctrl+V` for standard apps, `Ctrl+Shift+V` for terminal emulators).
- **Dedicated Paste Buttons**: Per-item paste button allows explicit pasting even when global auto-paste is disabled.
- **Typed Entry Preview**: Automatically detects URLs (web icon) and hex/RGB/HSL colors (color icon + inline color swatch).
- **Configurable Hotkey**: Set your own keyboard shortcut in extension preferences to toggle the popup.
- **Live Search & Keyboard Navigation**: Filter items dynamically as you type. Full keyboard support (`Up`/`Down`, `Enter`, `Tab`, `Esc`).
- **Pinning Mechanism**: Pin important code snippets or text to prevent them from being evicted when history limits are reached.
- **Image Previewing**: Cached clipboard images are displayed with aspect-ratio-preserved inline thumbnails.
- **Privacy & Security Controls**:
  - **Memory-Only Persistence**: Optional `persist-unpinned` setting to keep unpinned history in RAM only.
  - **Lock Screen Pause**: Automatically pauses monitoring while the screen is locked.
  - **Shutdown Wipe**: Integrates with `logind` to clean history upon session termination when `clear-on-logout` is active.
  - **Incognito Mode**: Pause clipboard monitoring on demand (top-bar indicator changes to a lock icon).
  - **Application Exclusions**: Ignore clipboard copies from specified applications (e.g. password managers via `WM_CLASS`).
- **GNOME Top-Bar Panel Indicator**: Quick dropdown menu showing recent clipboard items, status toggles, and direct access to full history.
- **Libadwaita Preferences Window**: Native settings GUI for adjusting entry limits, polling intervals, and application exclusions.

---

## Architecture

The extension is modularly built using modern GNOME Shell ESM (`import ... from 'gi://...'`):

### Project Structure

```
clipboard/
├── metadata.json             # GNOME Shell extension metadata
├── extension.js              # Main entry point & lifecycle
├── prefs.js                  # Libadwaita preferences window
├── stylesheet.css            # St widget styling
├── lib/                      # Core business logic
│   ├── clipboardMonitor.js   # Polling & clipboard capture
│   ├── historyStore.js       # Data model & JSON persistence
│   ├── pasteService.js       # Shared paste simulation & terminal detection
│   └── textUtils.js          # Text subtype detection (link, color)
├── ui/                       # UI components
│   ├── historyPanel.js       # Full popup window
│   └── panelIndicator.js     # Top-bar dropdown menu
├── schemas/                  # GSettings XML & compiled schemas
│   └── org.gnome.shell.extensions.clipboard-history.gschema.xml
├── scripts/                  # Tooling & deployment
│   └── install.sh            # Automated installation script
├── LICENSE                   # MIT License
└── README.md                 # This file
```

### Module Breakdown

| Module | File | Responsibility |
| :--- | :--- | :--- |
| **Main Entry Point** | `extension.js` | Orchestrates lifecycle (`enable()` / `disable()`), binds keybindings, listens for GSettings changes, and registers top chrome UI elements. |
| **Clipboard Monitor** | `lib/clipboardMonitor.js` | Periodically polls `St.Clipboard` at configurable intervals. Performs fast djb2 sampling byte hashes for image deduplication and saves PNG images to disk. |
| **History Store** | `lib/historyStore.js` | Handles in-memory entry ordering, deduplication, pin management, entry cleanup, and JSON persistence. |
| **Paste Service** | `lib/pasteService.js` | Shared module providing terminal WM_CLASS detection, Clutter virtual keyboard paste simulation, and clipboard content setting (text & image). |
| **Text Utils** | `lib/textUtils.js` | Shared text subtype detection (links, hex/RGB/HSL colors) used by both the clipboard monitor and history store. |
| **History Panel UI** | `ui/historyPanel.js` | Overlay popup styled with St widgets. Handles live search, keyboard navigation, thumbnail rendering, and auto-paste orchestration. |
| **Panel Indicator** | `ui/panelIndicator.js` | Adds a status icon to the top bar with a `PopupMenu` showing recent items, incognito toggle, and shortcut options. |
| **Preferences GUI** | `prefs.js` | Preferences GTK4/Adw window for modifying limits, polling rates, toggles, and excluded applications. |

---

## GSettings Configuration

The extension stores all user settings in `org.gnome.shell.extensions.clipboard-history`:

| Key Name | Type | Default | Description |
| :--- | :---: | :---: | :--- |
| `toggle-hotkey` | `as` | `[]` | Global keybinding shortcut to toggle the clipboard popup. Configure in extension preferences. |
| `max-text-entries` | `i` | `50` | Maximum number of text items retained in history (range: 5–500). Pinned items are exempt. |
| `max-image-entries` | `i` | `15` | Maximum number of image items retained in history (range: 1–100). Pinned items are exempt. |
| `poll-interval-ms` | `i` | `500` | Polling frequency in milliseconds for checking clipboard changes (range: 100–5000ms). |
| `capture-images` | `b` | `true` | Enables or disables image capture from the clipboard. |
| `auto-paste` | `b` | `true` | Automatically synthesizes paste keypresses on target window when selecting an entry. |
| `clear-on-logout` | `b` | `false` | When enabled, automatically clears unpinned history when logging out or shutting down. |
| `persist-unpinned` | `b` | `true` | When true, unpinned history items are saved to disk. When false, unpinned entries live in memory only. |
| `incognito-mode` | `b` | `false` | Pauses clipboard monitoring when true. |
| `excluded-apps` | `as` | `[]` | List of `WM_CLASS` strings (e.g., `["firefox", "org.keepassxc.KeePassXC"]`) to exclude. |

---

## Installation & Deployment

### Prerequisites

- **GNOME Shell**: Version 46 or newer
- **Dependencies**: `glib-compile-schemas`, `gnome-extensions` CLI tool

### Quick Install (Automated Script)

Run the included installation script:

```bash
chmod +x scripts/install.sh
./scripts/install.sh
```

### Manual Installation

1. Compile schema:
   ```bash
   glib-compile-schemas schemas/
   ```

2. Create target extension directory and copy files:
   ```bash
   UUID="clipboard-history@mhdgouse.github.io"
   DEST="$HOME/.local/share/gnome-shell/extensions/$UUID"
   mkdir -p "$DEST"/{lib,ui,schemas}
   cp metadata.json extension.js prefs.js stylesheet.css "$DEST/"
   cp lib/*.js "$DEST/lib/"
   cp ui/*.js "$DEST/ui/"
   cp schemas/* "$DEST/schemas/"
   ```

3. Enable extension:
   ```bash
   gnome-extensions enable clipboard-history@mhdgouse.github.io
   ```

> [!IMPORTANT]
> **Wayland Note**: On Wayland sessions, you must log out and log back in after installation for the extension to load.
> Alternatively, test in a nested GNOME Shell session:
> ```bash
> dbus-run-session -- gnome-shell --nested --wayland
> ```

### Setting Up the Keyboard Shortcut

No default keyboard shortcut is configured (per GNOME extension guidelines). After installing and enabling the extension, set one up using **any** of these methods:

**Method 1 — Extension Preferences GUI** (recommended):
```bash
gnome-extensions prefs clipboard-history@mhdgouse.github.io
```
Navigate to the settings and configure your preferred hotkey.

**Method 2 — dconf CLI** (set `Super+Shift+V` as the shortcut):
```bash
dconf write /org/gnome/shell/extensions/clipboard-history/toggle-hotkey "['<Super><Shift>v']"
```

**Method 3 — gsettings CLI**:
```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/clipboard-history@mhdgouse.github.io/schemas \
  set org.gnome.shell.extensions.clipboard-history toggle-hotkey "['<Super><Shift>v']"
```

> [!TIP]
> Even without a hotkey, you can always access clipboard history by clicking the **clipboard icon** in the top bar.

---

## Usage Guide

### Hotkeys & Navigation

- **Open/Close Popup**: Click the panel icon, or set a custom hotkey in extension preferences.
- **Search**: Start typing immediately when the popup is open to filter history items.
- **Navigate List**: Use `Up` and `Down` arrow keys to highlight entries.
- **Paste Highlighted Item**: Press `Enter` / `Return`.
- **Return Focus to Search**: Press `Tab`.
- **Dismiss Window**: Press `Esc` or click anywhere outside the popup.

### Entry Actions

- **Paste**: Click any item row to set it as the active clipboard and auto-paste.
- **Pin / Unpin**: Click the pin icon on an entry to protect it from eviction and bulk deletion.
- **Delete Entry**: Click the delete icon on an entry to remove it.
- **Clear All**: Click the **Clear All** button in the footer to purge all unpinned entries.

### Opening Preferences

Access settings through GNOME Extensions or via CLI:
```bash
gnome-extensions prefs clipboard-history@mhdgouse.github.io
```

---

## Data Persistence & File Structure

All clipboard data is stored locally within your home directory under standard XDG user data paths:

```
~/.local/share/clipboard-history/
├── history.json     # JSON array containing metadata, text contents, timestamps, and pins
└── images/          # Directory storing cached clipboard image files (.png)
```

> [!NOTE]
> All history remains strictly local on your machine. The extension performs zero telemetry, tracking, or network requests.

---

## License

Distributed under the MIT License. See [LICENSE](LICENSE) for details.
