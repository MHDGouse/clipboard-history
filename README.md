# Clipboard History GNOME Shell Extension

A feature-packed, high-performance, Windows 11 style (`Win+V`) clipboard history manager built natively for **GNOME Shell 46+** (ESM / Wayland & X11).

![GNOME Shell](https://img.shields.io/badge/GNOME-46%2B-blue?logo=gnome)
![License](https://img.shields.io/badge/License-MIT-green)
![Wayland Supported](https://img.shields.io/badge/Wayland-Native-orange)

---

## 🌟 Features

- 📋 **Rich Clipboard History**: Captures **text**, **images**, **links**, and **colors** copied to your clipboard.
- ⚡ **Context-Aware Auto-Paste**: Selecting an item automatically pastes it into your focused application (`Ctrl+V` for standard GTK/Electron apps, `Ctrl+Shift+V` for terminal emulators).
- 🔘 **Dedicated Paste Buttons**: Per-item paste button allows explicit pasting even when global auto-paste is disabled.
- 🎨 **Typed Entry Preview**: Automatically detects URLs (web icon) and hex/RGB colors (color icon + inline color swatch).
- ⌨️ **Global Hotkey Access**: Toggle the popup window instantly from anywhere using `Super + Shift + V`.
- 🔍 **Live Search & Keyboard Navigation**: Filter items dynamically as you type. Full keyboard support (`Up`/`Down`, `Enter`, `Tab`, `Esc`).
- 📌 **Pinning Mechanism**: Pin important code snippets or text to prevent them from being evicted when history limits are reached or when clearing history.
- 🖼️ **Image Previewing**: Cached clipboard images are displayed with aspect-ratio-preserved inline thumbnails.
- 🛡️ **Privacy & Security Controls**:
  - **Memory-Only Persistence**: Optional `persist-unpinned` setting to keep unpinned history in RAM only.
  - **Lock Screen Pause**: Automatically pauses monitoring while the screen is locked to avoid background data collection.
  - **Shutdown Wipe**: Integrates with `logind` to clean history upon session termination when `clear-on-logout` is active.
  - **Incognito Mode**: Pause clipboard monitoring on demand (top-bar indicator changes to a lock icon).
  - **Application Exclusions**: Ignore clipboard copies originating from specified applications (e.g. password managers or sensitive apps via `WM_CLASS`).
  - **Password Manager Hints**: Filters out sensitive clipboard data containing `x-kde-passwordManagerHint`.
- 🔔 **GNOME Top-Bar Panel Indicator**: Quick dropdown menu showing recent clipboard items, status toggles, and direct access to full history.
- ⚙️ **Libadwaita Preferences Window**: Native, beautiful settings GUI for adjusting entry limits, polling intervals, and application exclusions.

---

## 🏗️ Architecture & Component Overview

The extension is modularly built using modern GNOME Shell ESM (`import ... from 'gi://...'`):

```
                       ┌─────────────────────────┐
                       │      extension.js       │
                       │   (Lifecycle Manager)   │
                       └────────────┬────────────┘
                                    │
    ┌───────────────────┬───────────┼───────────┬───────────────────┐
    ▼                   ▼           ▼           ▼                   ▼
┌──────────────┐ ┌─────────────┐ ┌──────┐ ┌──────────────┐ ┌─────────────────┐
│  Clipboard   │ │  History    │ │Paste │ │ Panel        │ │ HistoryPanel    │
│  Monitor     │ │  Store      │ │Service│ │ Indicator    │ │ (Popup Window)  │
│  (lib/)      │ │  (lib/)     │ │(lib/)│ │ (ui/)        │ │ (ui/)           │
└──────┬───────┘ └──────┬──────┘ └──┬───┘ └──────────────┘ └────────┬────────┘
       │                │           │                                │
       ▼                ▼           └──────────┬─────────────────────┘
┌──────────────┐ ┌─────────────┐               ▼
│ St.Clipboard │ │history.json │        ┌─────────────────┐
│ (Polling)    │ │/images/*.png│        │ Clutter Virtual │
└──────────────┘ └─────────────┘        │ Keyboard Device │
                                        └─────────────────┘
```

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
│   └── privacyFilter.js      # Privacy filtering utilities
├── ui/                       # UI components
│   ├── historyPanel.js       # Full popup window (Win+V)
│   └── panelIndicator.js     # Top-bar dropdown menu
├── schemas/                  # GSettings XML & compiled schemas
│   ├── org.gnome.shell.extensions.clipboard-history.gschema.xml
│   └── gschemas.compiled
├── scripts/                  # Tooling & deployment
│   └── install.sh            # Automated installation script
├── LICENSE                   # MIT License
└── README.md                 # This file
```

### Module Breakdown

| Module | File | Responsibility |
| :--- | :--- | :--- |
| **Main Entry Point** | `extension.js` | Orchestrates lifecycle (`enable()` / `disable()`), binds keybindings, listens for GSettings changes, and registers top chrome UI elements. |
| **Clipboard Monitor** | `lib/clipboardMonitor.js` | Periodically polls `St.Clipboard` at configurable intervals (default 500ms). Performs fast djb2 sampling byte hashes for image deduplication and saves PNG images to disk. |
| **History Store** | `lib/historyStore.js` | Handles in-memory entry ordering, deduplication (moves duplicate copies to top of history), pin management, entry cleanup, and JSON persistence. |
| **Paste Service** | `lib/pasteService.js` | Shared module providing terminal WM_CLASS detection, Clutter virtual keyboard paste simulation (`Ctrl+V` / `Ctrl+Shift+V`), and clipboard content setting (text & image). |
| **Privacy Filter** | `lib/privacyFilter.js` | Encapsulates logic for evaluating `incognito-mode`, comparing focused window `WM_CLASS` against `excluded-apps`, and checking for password hints. |
| **History Panel UI** | `ui/historyPanel.js` | Full-screen overlay popup styled with St widgets. Handles live search input, keyboard navigation, thumbnail rendering (`GdkPixbuf` → `Clutter.Image`), and auto-paste orchestration. |
| **Panel Indicator** | `ui/panelIndicator.js` | Adds a status icon (`edit-paste-symbolic`) to the top bar with a `PopupMenu` showing the 5 most recent items, incognito toggle switch, and shortcut options. |
| **Preferences GUI** | `prefs.js` | Preferences GTK4/Adw window implementation allowing users to modify limits, polling rates, toggles, and excluded applications. |
| **Stylesheet** | `stylesheet.css` | Custom St styling definitions including dark glassmorphism effects, focus states, badge colors, and hover transitions. |
| **Schema** | `schemas/...gschema.xml` | Compilation-ready GSettings XML declaring configuration keys, data types, and default values. |

---

## ⚙️ GSettings Configuration

The extension stores all user settings in `org.gnome.shell.extensions.clipboard-history`:

| Key Name | Type | Default | Description |
| :--- | :---: | :---: | :--- |
| `toggle-hotkey` | `as` | `['<Super><Shift>v']` | Global keybinding shortcut to toggle the clipboard popup window. |
| `max-text-entries` | `i` | `50` | Maximum number of text items retained in history (range: 5–500). Pinned items are exempt. |
| `max-image-entries` | `i` | `15` | Maximum number of image items retained in history (range: 1–100). Pinned items are exempt. |
| `poll-interval-ms` | `i` | `500` | Polling frequency in milliseconds for checking clipboard changes (range: 100–5000ms). |
| `capture-images` | `b` | `true` | Enables or disables image capture from the clipboard. |
| `auto-paste` | `b` | `true` | Automatically synthesizes `Ctrl+V` keypresses on target window when selecting an entry (`Ctrl+Shift+V` for terminals). |
| `clear-on-logout` | `b` | `false` | When enabled, automatically clears unpinned history when logging out or shutting down. |
| `persist-unpinned` | `b` | `true` | When true, unpinned history items are saved to disk. When false, unpinned entries live in memory only. |
| `incognito-mode` | `b` | `false` | Pauses clipboard monitoring when true. |
| `excluded-apps` | `as` | `[]` | List of `WM_CLASS` strings (e.g., `["firefox", "org.keepassxc.KeePassXC"]`) to exclude. |

---

## 🚀 Installation & Deployment

### Prerequisites

- **GNOME Shell**: Version 46 or newer
- **Dependencies**: `glib-compile-schemas`, `gnome-extensions` CLI tool

### Quick Install (Automated Script)

Run the included installation script:

```bash
chmod +x scripts/install.sh
./scripts/install.sh
```

The script performs the following tasks:
1. Compiles GSettings schemas via `glib-compile-schemas schemas/`.
2. Copies all extension source files (including `lib/` and `ui/` directories) into `~/.local/share/gnome-shell/extensions/clipboard-history@mhdgouse/`.
3. Enables the extension using `gnome-extensions enable clipboard-history@mhdgouse`.

### Manual Installation

1. Create target extension directories:
   ```bash
   mkdir -p ~/.local/share/gnome-shell/extensions/clipboard-history@mhdgouse/{lib,ui,schemas}
   ```

2. Compile schema:
   ```bash
   glib-compile-schemas schemas/
   ```

3. Copy extension assets:
   ```bash
   cp metadata.json extension.js prefs.js stylesheet.css ~/.local/share/gnome-shell/extensions/clipboard-history@mhdgouse/
   cp lib/*.js ~/.local/share/gnome-shell/extensions/clipboard-history@mhdgouse/lib/
   cp ui/*.js ~/.local/share/gnome-shell/extensions/clipboard-history@mhdgouse/ui/
   cp schemas/* ~/.local/share/gnome-shell/extensions/clipboard-history@mhdgouse/schemas/
   ```

4. Enable extension:
   ```bash
   gnome-extensions enable clipboard-history@mhdgouse
   ```

> [!IMPORTANT]
> **Wayland Note**: On Wayland sessions, GNOME Shell extensions require logging out and logging back in (or restarting your user session) after installation to be fully loaded into GNOME Shell runtime.
> Alternatively, test in a nested GNOME Shell session:
> ```bash
> dbus-run-session -- gnome-shell --nested --wayland
> ```

---

## 🖥️ Usage Guide

### Hotkeys & Navigation

- **Open/Close Popup**: Press `Super + Shift + V` or click the panel icon.
- **Search**: Start typing immediately when the popup is open to filter history items.
- **Navigate List**: Use `Up` and `Down` arrow keys to highlight entries.
- **Paste Highlighted Item**: Press `Enter` / `Return`.
- **Return Focus to Search**: Press `Tab`.
- **Dismiss Window**: Press `Esc` or click anywhere outside the popup.

### Entry Actions

- **Paste**: Click any item row to set it as the active clipboard and auto-paste into your application.
- **Pin / Unpin**: Click the pin icon (`📌`) on an entry to protect it from eviction and bulk deletion.
- **Delete Entry**: Click the bin icon (`🗑️`) on an entry to delete it and remove any cached image file.
- **Clear All**: Click the **Clear All** button in the footer to purge all unpinned entries.

### Opening Preferences

Access settings through GNOME Extensions or via CLI:
```bash
gnome-extensions prefs clipboard-history@mhdgouse
```

---

## 💾 Data Persistence & File Structure

All clipboard data is stored locally within your home directory under standard XDG user data paths:

```
~/.local/share/clipboard-history/
├── history.json     # JSON array containing metadata, text contents, timestamps, and pins
└── images/          # Directory storing cached clipboard image files (.png)
```

> [!NOTE]
> All history remains strictly local on your machine. The extension performs zero telemetry, tracking, or network requests.

---

## 📄 License

Distributed under the MIT License. See [LICENSE](LICENSE) for details.
