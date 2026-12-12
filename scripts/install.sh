#!/bin/bash
# ═══════════════════════════════════════════════════════════
#  install.sh — Deploy Clipboard History extension to GNOME
# ═══════════════════════════════════════════════════════════

set -euo pipefail

UUID="clipboard-history@mhdgouse.github.io"
# Resolve the project root (parent of scripts/)
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SRC_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
DEST_DIR="$HOME/.local/share/gnome-shell/extensions/$UUID"

echo "╔══════════════════════════════════════════════════╗"
echo "║  Clipboard History — GNOME Shell Extension       ║"
echo "╚══════════════════════════════════════════════════╝"
echo ""

# Step 1: Compile GSettings schemas
echo "→ Compiling GSettings schemas..."
glib-compile-schemas "$SRC_DIR/schemas/"
echo "  ✓ schemas compiled"

# Step 2: Clean previous installation and create destination directories
echo "→ Installing to $DEST_DIR..."
rm -rf "$DEST_DIR"
mkdir -p "$DEST_DIR/lib"
mkdir -p "$DEST_DIR/ui"
mkdir -p "$DEST_DIR/schemas"

# Step 3: Copy root-level extension files (required by GNOME Shell at root)
cp "$SRC_DIR/metadata.json"        "$DEST_DIR/"
cp "$SRC_DIR/extension.js"         "$DEST_DIR/"
cp "$SRC_DIR/prefs.js"             "$DEST_DIR/"
cp "$SRC_DIR/stylesheet.css"       "$DEST_DIR/"

# Step 4: Copy core logic modules
cp "$SRC_DIR/lib/clipboardMonitor.js"  "$DEST_DIR/lib/"
cp "$SRC_DIR/lib/historyStore.js"      "$DEST_DIR/lib/"
cp "$SRC_DIR/lib/pasteService.js"      "$DEST_DIR/lib/"
cp "$SRC_DIR/lib/textUtils.js"         "$DEST_DIR/lib/"
cp "$SRC_DIR/lib/imageIO.js"           "$DEST_DIR/lib/"

# Step 5: Copy UI components
cp "$SRC_DIR/ui/historyPanel.js"       "$DEST_DIR/ui/"
cp "$SRC_DIR/ui/panelIndicator.js"     "$DEST_DIR/ui/"

# Step 6: Copy schemas
cp "$SRC_DIR/schemas/"*.xml            "$DEST_DIR/schemas/"
cp "$SRC_DIR/schemas/gschemas.compiled" "$DEST_DIR/schemas/"
echo "  ✓ files copied"

# Step 7: Enable the extension
echo "→ Enabling extension..."
gnome-extensions enable "$UUID" 2>/dev/null || true
echo "  ✓ extension enabled (if GNOME Shell is running)"

echo ""
echo "════════════════════════════════════════════════════"
echo "  Installation complete!"
echo ""
echo "  ⚠  On Wayland, you must LOG OUT and LOG BACK IN"
echo "     for changes to take effect."
echo ""
echo "  Or test in a nested session:"
echo "    dbus-run-session -- gnome-shell --nested --wayland"
echo ""
echo "  Once active:"
echo "    • Configure a hotkey in extension preferences"
echo "    • Panel icon → quick access dropdown"
echo "    • gnome-extensions prefs $UUID → settings"
echo "════════════════════════════════════════════════════"
