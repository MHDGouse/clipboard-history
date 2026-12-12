# Clipboard History — GNOME Shell Extension

A feature-packed, high-performance clipboard history manager built natively for **GNOME Shell 46–50** (ESM / Wayland & X11).

**Windows-style `Win+V` clipboard history for Linux** — searchable, pinnable, and persistent across reboots.

> [!NOTE]
> This extension reads and stores clipboard data (text and images) **locally on your device only**. No data is shared with third parties. Zero telemetry, zero network requests.

![GNOME Shell](https://img.shields.io/badge/GNOME-46%20|%2047%20|%2048%20|%2049%20|%2050-blue?logo=gnome)
![Ubuntu](https://img.shields.io/badge/Ubuntu-24.04%20|%2024.10%20|%2025.04%20|%2026.04-E95420?logo=ubuntu&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)
![Wayland](https://img.shields.io/badge/Wayland-Native-orange)

---

## Features

- **Rich Clipboard History** — Captures **text**, **images**, **links**, and **colors** copied to your clipboard
- **Context-Aware Auto-Paste** — Selecting an item automatically pastes it (`Ctrl+V` for standard apps, `Ctrl+Shift+V` for terminals)
- **Dedicated Paste Buttons** — Per-item paste button for explicit pasting even when global auto-paste is off
- **Typed Entry Preview** — Automatically detects URLs (web icon) and hex/RGB/HSL colors (color swatch)
- **Configurable Hotkey** — Set your own keyboard shortcut in extension preferences
- **Live Search & Keyboard Navigation** — Filter items dynamically; full keyboard support (`Up`/`Down`, `Enter`, `Tab`, `Esc`)
- **Pinning Mechanism** — Pin important snippets to prevent them from being evicted by history limits
- **Image Previewing** — Clipboard images are displayed with aspect-ratio-preserved thumbnails
- **Privacy & Security Controls**:
  - **Memory-Only Mode** — Optional `persist-unpinned` setting to keep unpinned history in RAM only
  - **Lock Screen Pause** — Automatically pauses monitoring while the screen is locked
  - **Shutdown Wipe** — Cleans history upon session termination via `logind` integration
  - **Incognito Mode** — Pause clipboard monitoring on demand (top-bar icon changes to a lock)
  - **Application Exclusions** — Ignore clipboard copies from specified apps (e.g. password managers via `WM_CLASS`)
- **GNOME Top-Bar Panel Indicator** — Quick dropdown menu showing recent items, status toggles, and direct access to full history
- **Libadwaita Preferences Window** — Native settings GUI for adjusting limits, capture delay, and exclusions

---

## Quick Start

### Prerequisites

Use a **GNOME Shell 46–50** desktop session on Wayland or X11. These instructions assume Ubuntu 24.04 LTS or newer. On other distributions, use your package manager to install the equivalent dependencies.

Check your GNOME Shell version before installing:

```bash
gnome-shell --version
```

For a **first-time installation from GitHub** on Ubuntu, install the dependencies below. APT skips packages that are already up to date.

```bash
sudo apt update
sudo apt install git libglib2.0-bin gir1.2-adw-1 gir1.2-gtk-4.0
```

| Ubuntu package | What it provides |
| :--- | :--- |
| `gnome-shell` | The GNOME desktop shell and the `gnome-extensions` command, included on Ubuntu Desktop with GNOME |
| `git` | The command to clone the repository |
| `libglib2.0-bin` | `glib-compile-schemas` for building settings schemas from source |
| `gir1.2-adw-1` and `gir1.2-gtk-4.0` | Libadwaita and GTK 4 bindings for the preferences window |

If you download the [pre-built ZIP](#install-from-zip-bundle), you can skip Git and schema compilation. The ZIP includes the compiled settings schema.

---

### Install from GitHub (Recommended)

**Step 1:** Clone the repository:
```bash
git clone https://github.com/mhdgouse/clipboard-history.git
cd clipboard-history
```

**Step 2:** Run the install script as your normal user, without `sudo`:
```bash
./scripts/install.sh
```

**Step 3:** Restart GNOME Shell:
- **Wayland** (Ubuntu default): **Log out and log back in**
- **X11**: Press `Alt+F2` → type `r` → press `Enter`

**Step 4:** Enable the extension:
```bash
gnome-extensions enable clipboard-history@mhdgouse.github.io
```

**Step 5:** Verify that GNOME loaded the extension. Look for `State: ACTIVE` in the output.

```bash
gnome-extensions info clipboard-history@mhdgouse.github.io
```

---

### Manual Installation (without script)

```bash
# 1. Clone the repo
git clone https://github.com/mhdgouse/clipboard-history.git
cd clipboard-history

# 2. Compile the GSettings schemas
glib-compile-schemas schemas/

# 3. Copy files to the GNOME extensions directory
UUID="clipboard-history@mhdgouse.github.io"
DEST="$HOME/.local/share/gnome-shell/extensions/$UUID"
mkdir -p "$DEST"/{lib,ui,schemas}

cp metadata.json extension.js prefs.js stylesheet.css "$DEST/"
cp lib/*.js "$DEST/lib/"
cp ui/*.js "$DEST/ui/"
cp schemas/*.xml schemas/gschemas.compiled "$DEST/schemas/"

# 4. Restart GNOME Shell (log out/in on Wayland, or Alt+F2 → r on X11)

# 5. Enable the extension
gnome-extensions enable clipboard-history@mhdgouse.github.io
```

---

### Install from Zip Bundle

Open [GitHub Releases](https://github.com/mhdgouse/clipboard-history/releases) and download `clipboard-history@mhdgouse.github.io.zip` under **Assets** for the latest stable release. If that file is missing, use the [GitHub installation steps](#install-from-github-recommended). GitHub’s automatic **Source code (zip)** needs to be built first.

Run this command in the folder where you saved the extension ZIP:

```bash
gnome-extensions install clipboard-history@mhdgouse.github.io.zip --force
```

> [!NOTE]
> The `--force` flag overwrites any previously installed version of the extension.

After installing, **restart GNOME Shell** (log out and back in on Wayland), then enable:
```bash
gnome-extensions enable clipboard-history@mhdgouse.github.io
```

---

### Verify Installation

```bash
# Check if the extension is recognized
gnome-extensions list | grep clipboard-history

# Check extension status
gnome-extensions info clipboard-history@mhdgouse.github.io
```

---

### Updating Clipboard History

Local installations require a manual update. To receive release announcements, select **Watch → Custom → Releases** on the [GitHub repository](https://github.com/mhdgouse/clipboard-history).

**Git users** can get the latest changes on `main` before a release is published. Run these commands inside your original clone on the `main` branch. Pulling alone leaves the installed copy unchanged.

```bash
git pull --ff-only origin main && ./scripts/install.sh
```

**ZIP users** can [download and install the latest release](#install-from-zip-bundle). Use the newly downloaded file with `--force` to replace the installed copy. No uninstall is needed.

**After either update**, log out and back in on Wayland. On X11, press `Alt+F2`, type `r`, then press `Enter`. Enable the extension and check its status:

```bash
gnome-extensions enable clipboard-history@mhdgouse.github.io
gnome-extensions info clipboard-history@mhdgouse.github.io
```

---

### Setting Up the Keyboard Shortcut

No default keyboard shortcut is configured (per GNOME extension guidelines). After enabling, set one up:

**Method 1 — Extension Preferences GUI** (recommended):
```bash
gnome-extensions prefs clipboard-history@mhdgouse.github.io
```

In General → Behavior, enter a GTK shortcut such as `<Super><Shift>v` and click Apply. Clear the field and apply to remove the shortcut.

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
> Even without a hotkey, you can always access clipboard history by clicking the **clipboard icon** in the GNOME top bar.

---

## Usage Guide

### Hotkeys & Navigation

| Key | Action |
| :--- | :--- |
| **Panel icon** / **Custom hotkey** | Open/Close the clipboard popup |
| Start typing | Filter/search clipboard history |
| `↑` / `↓` | Navigate entries |
| `Enter` | Paste the highlighted item |
| `Tab` | Return focus to the search bar |
| `Esc` | Close the popup |

### Entry Actions

- **Click any item** — Sets it as the active clipboard and auto-pastes
- **Pin icon** — Protect an entry from eviction and bulk deletion
- **Delete icon** — Remove an individual entry
- **Paste icon** — Force-paste even when auto-paste is disabled
- **Clear All** — Purge all unpinned entries

### Opening Preferences

```bash
gnome-extensions prefs clipboard-history@mhdgouse.github.io
```

---

## GSettings Configuration

All settings are stored in `org.gnome.shell.extensions.clipboard-history`:

| Key | Type | Default | Description |
| :--- | :---: | :---: | :--- |
| `toggle-hotkey` | `as` | `[]` | Keyboard shortcut to toggle the clipboard popup |
| `max-text-entries` | `i` | `50` | Max text items in history (5–500). Pinned items exempt |
| `max-image-entries` | `i` | `15` | Max image items in history (1–100). Pinned items exempt |
| `poll-interval-ms` | `i` | `500` | Delay after a clipboard change in ms (100–5000) |
| `capture-images` | `b` | `true` | Enable/disable image clipboard capture |
| `auto-paste` | `b` | `true` | Auto-paste selected item into the focused window |
| `clear-on-logout` | `b` | `false` | Clear unpinned history on logout/shutdown |
| `persist-unpinned` | `b` | `true` | Save unpinned history to disk (false = memory only) |
| `incognito-mode` | `b` | `false` | Pause clipboard monitoring |
| `excluded-apps` | `as` | `[]` | WM_CLASS names to exclude (e.g. `["org.keepassxc.KeePassXC"]`) |

---

## Architecture

### Project Structure

```
clipboard-history/
├── metadata.json                # GNOME Shell extension metadata & UUID
├── extension.js                 # Main entry point & lifecycle (enable/disable)
├── prefs.js                     # Libadwaita preferences window
├── stylesheet.css               # St widget styling
├── lib/                         # Core business logic
│   ├── clipboardMonitor.js      # Selection change watcher
│   ├── imageIO.js               # Read images from memory or disk
│   ├── historyStore.js          # Data model & JSON persistence
│   ├── pasteService.js          # Paste simulation & terminal detection
│   └── textUtils.js             # Text subtype detection (link, color)
├── ui/                          # UI components
│   ├── historyPanel.js          # Full popup window (the "Win+V" panel)
│   └── panelIndicator.js        # Top-bar dropdown menu
├── schemas/                     # GSettings schema
│   └── org.gnome.shell.extensions.clipboard-history.gschema.xml
├── scripts/
│   └── install.sh               # Automated installation script
├── LICENSE                      # MIT License
└── README.md                    # This file
```

### Module Breakdown

| Module | File | Responsibility |
| :--- | :--- | :--- |
| **Main Entry** | `extension.js` | Orchestrates lifecycle (`enable()`/`disable()`), keybindings, GSettings listeners, top chrome UI |
| **Clipboard Monitor** | `lib/clipboardMonitor.js` | Checks capture permissions on clipboard changes and reads text or image bytes after the configured delay |
| **History Store** | `lib/historyStore.js` | In-memory entry ordering, deduplication, pin management, limit enforcement, JSON persistence |
| **Paste Service** | `lib/pasteService.js` | Terminal WM_CLASS detection, Clutter virtual keyboard paste simulation, clipboard content setting |
| **Text Utils** | `lib/textUtils.js` | Text subtype detection (URLs, hex/RGB/HSL colors) |
| **History Panel** | `ui/historyPanel.js` | Overlay popup with search, keyboard nav, thumbnails, and auto-paste orchestration |
| **Panel Indicator** | `ui/panelIndicator.js` | Top bar status icon with PopupMenu: recent items, incognito toggle, shortcuts |
| **Preferences** | `prefs.js` | GTK4/Adw preferences window for limits, capture delay, toggles, and excluded apps |

### Extension UUID & Naming Convention

This extension follows the [official GNOME Shell extension naming guidelines](https://gjs.guide/extensions/overview/anatomy.html):

- **UUID**: `clipboard-history@mhdgouse.github.io`
- **Format**: `extension-name@author-domain` (email-like pattern for global uniqueness)
- **Allowed characters**: `a-z`, `A-Z`, `0-9`, `.`, `@`, `_`, `-`
- **Restriction**: UUID must **not** end with `gnome.org` (reserved for the GNOME Project)

The UUID must match **exactly** between:
1. The `"uuid"` field in `metadata.json`
2. The extension's installation directory name under `~/.local/share/gnome-shell/extensions/`

---

## Data Storage & File Locations

All clipboard data is stored locally within your home directory:

```
~/.local/share/clipboard-history/
├── history.json     # Entry metadata, text contents, timestamps, and pin status
└── images/          # Persisted images (.png, .jpeg, .bmp, .tiff)
```

> [!NOTE]
> All data remains strictly local on your machine. The extension performs zero telemetry, tracking, or network requests.

---

## Uninstalling

```bash
# Step 1: Disable the extension
gnome-extensions disable clipboard-history@mhdgouse.github.io

# Step 2: Uninstall (removes from ~/.local/share/gnome-shell/extensions/)
gnome-extensions uninstall clipboard-history@mhdgouse.github.io

# Step 3 (optional): Remove saved clipboard data
rm -rf ~/.local/share/clipboard-history/
```

> [!TIP]
> Verify removal:
> ```bash
> gnome-extensions list | grep clipboard-history
> ```
> If no output is returned, the extension has been fully removed.

---

## Troubleshooting

### Extension not appearing after installation
- On **Wayland** (Ubuntu default): You must **log out and log back in**
- On **X11**: Press `Alt+F2` → `r` → `Enter` to restart GNOME Shell

### Extension shows as "ERROR" in GNOME Extensions app
Check the GNOME Shell log for errors:
```bash
journalctl -f -o cat /usr/bin/gnome-shell | grep -i clipboard
```

### Schema compilation fails
Make sure `glib-compile-schemas` is installed:
```bash
sudo apt install libglib2.0-bin
```

### Testing in a nested GNOME Shell session (safe)
```bash
dbus-run-session -- gnome-shell --nested --wayland
```

---

## Contributing

Contributions are welcome! Here's how:

1. **Fork** the repository on GitHub
2. **Clone** your fork:
   ```bash
   git clone https://github.com/YOUR_USERNAME/clipboard-history.git
   cd clipboard-history
   ```
3. **Create a feature branch**:
   ```bash
   git checkout -b feature/my-improvement
   ```
4. **Make your changes** and test with the install script:
   ```bash
   ./scripts/install.sh
   # Log out and back in to test on Wayland
   ```
5. **Commit** and **push**:
   ```bash
   git add .
   git commit -m "Add: description of your change"
   git push origin feature/my-improvement
   ```
6. Open a **Pull Request** on GitHub

### Publishing a release (maintainers)

Push the tested changes to `main` so Git users can update. For ZIP users, build a fresh bundle from the same clean commit. Run these commands from the repository root with `zip` and `unzip` installed:

```bash
(
  set -e
  out=$(mktemp -d)
  bundle="$out/clipboard-history@mhdgouse.github.io.zip"
  glib-compile-schemas --strict schemas/
  zip "$bundle" metadata.json extension.js prefs.js stylesheet.css \
    lib/*.js ui/*.js schemas/*.gschema.xml schemas/gschemas.compiled
  unzip -t "$bundle"
  echo "Release asset saved to $bundle"
)
```

On [GitHub Releases](https://github.com/mhdgouse/clipboard-history/releases), draft a new release, create a unique version tag for that commit, add release notes, attach the printed ZIP file, and publish. The repository ignores ZIP files, so pushing changes alone does not distribute a new bundle.

### Development Tips

- Test changes quickly using a nested GNOME Shell session:
  ```bash
  dbus-run-session -- gnome-shell --nested --wayland
  ```
- Watch extension logs in real time:
  ```bash
  journalctl -f -o cat /usr/bin/gnome-shell
  ```
- Recompile schemas after modifying the `.gschema.xml` file:
  ```bash
  glib-compile-schemas schemas/
  ```

---

## License

Distributed under the **MIT License**. See [LICENSE](LICENSE) for details.


### Local tests

Run `bash tests/run.sh` with GJS, Node.js and GLib installed. The tests use a temporary data directory and simulated clipboard events. They do not access the desktop clipboard.
