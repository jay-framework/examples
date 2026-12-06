#!/usr/bin/env bash
# Clones every repo in repos.txt that isn't present yet, then installs the pre-push hooks.
set -euo pipefail
source "$(dirname "$0")/repos.sh"

failed=0
while read -r name url; do
  path="$ROOT_DIR/$name"
  if [ -d "$path/.git" ]; then
    echo -e "${DIM}✓ $name already cloned${RESET}"
  elif [ -e "$path" ]; then
    echo -e "${RED}✗ $name exists but is not a git repo — skipping${RESET}"
    failed=1
  else
    header "cloning $name"
    git clone "$url" "$path" || failed=1
  fi
done < <(manifest_entries)

"$SCRIPT_DIR/install-hooks.sh"
exit $failed
