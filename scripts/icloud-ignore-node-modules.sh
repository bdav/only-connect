#!/bin/sh
# The repo lives in iCloud Drive, but each machine installs its own
# dependencies: keep every node_modules folder out of iCloud sync. A
# .nosync symlink doesn't work, as pnpm replaces it. macOS only; elsewhere,
# such as CI, there's nothing to sync.
[ "$(uname)" = Darwin ] || exit 0
cd "$(dirname "$0")/.." || exit 1
for dir in node_modules apps/*/node_modules packages/*/node_modules; do
  [ -d "$dir" ] && xattr -w 'com.apple.fileprovider.ignore#P' 1 "$dir"
done
exit 0
