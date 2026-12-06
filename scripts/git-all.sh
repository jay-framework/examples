#!/usr/bin/env bash
# Runs a git command in every example repo, e.g.:
#   scripts/git-all.sh pull --ff-only
#   scripts/git-all.sh checkout -b my-feature
#   scripts/git-all.sh push -u origin HEAD
# Continues past failures and exits non-zero if any repo failed.
set -euo pipefail
source "$(dirname "$0")/repos.sh"

if [ $# -eq 0 ]; then
  echo "usage: $0 <git args...>" >&2
  exit 2
fi

failed=()
run() {
  local name="$1" path="$2"
  header "$name"
  git -C "$path" "${GIT_ARGS[@]}" || failed+=("$name")
  echo ""
}
GIT_ARGS=("$@")
for_each_repo run

if [ ${#failed[@]} -gt 0 ]; then
  echo -e "${RED}${BOLD}✗ failed in: ${failed[*]}${RESET}"
  exit 1
fi
