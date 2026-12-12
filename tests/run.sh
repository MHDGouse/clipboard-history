#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT
export XDG_DATA_HOME="$test_dir" CLIPBOARD_TEST_DIR="$test_dir"
gjs -m tests/history.js
glib-compile-schemas --strict --dry-run schemas
bash -n scripts/install.sh
for file in *.js lib/*.js ui/*.js; do
    node --input-type=module --check < "$file"
done
node tests/clipboard.mjs
