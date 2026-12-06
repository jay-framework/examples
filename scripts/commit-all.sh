#!/usr/bin/env bash
# Stages all changes and commits with the same message in every example repo that has changes.
#   scripts/commit-all.sh "Bump jay to 0.26.9"
set -euo pipefail
source "$(dirname "$0")/repos.sh"

if [ $# -ne 1 ]; then
  echo "usage: $0 <message>" >&2
  exit 2
fi
MESSAGE="$1"

failed=()
commit() {
  local name="$1" path="$2"
  if [ -z "$(git -C "$path" status --porcelain)" ]; then
    echo -e "${DIM}✓ $name — nothing to commit${RESET}"
    return
  fi
  header "$name"
  git -C "$path" add -A && git -C "$path" commit -m "$MESSAGE" || failed+=("$name")
  echo ""
}
for_each_repo commit

if [ ${#failed[@]} -gt 0 ]; then
  echo -e "${RED}${BOLD}✗ failed in: ${failed[*]}${RESET}"
  exit 1
fi
