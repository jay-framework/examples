#!/usr/bin/env bash
# One line per repo: branch, ahead/behind upstream, and uncommitted changes. Pass --fetch to refresh remotes first.
set -euo pipefail
source "$(dirname "$0")/repos.sh"

fetch=false
[ "${1:-}" = "--fetch" ] && fetch=true

show() {
  local name="$1" path="$2" branch counts ahead behind changes sync
  $fetch && git -C "$path" fetch --quiet
  branch="$(git -C "$path" rev-parse --abbrev-ref HEAD)"
  if counts="$(git -C "$path" rev-list --left-right --count 'HEAD...@{upstream}' 2>/dev/null)"; then
    read -r ahead behind <<< "$counts"
    sync=""
    [ "$ahead" -gt 0 ] && sync+="${YELLOW}↑$ahead${RESET} "
    [ "$behind" -gt 0 ] && sync+="${YELLOW}↓$behind${RESET} "
    [ -z "$sync" ] && sync="${GREEN}in sync${RESET}"
  else
    sync="${DIM}no upstream${RESET}"
  fi
  changes="$(git -C "$path" status --porcelain | wc -l | tr -d ' ')"
  if [ "$changes" -gt 0 ]; then
    changes="${RED}$changes changed${RESET}"
  else
    changes="${GREEN}clean${RESET}"
  fi
  printf "%-20s %-40s " "$name" "$branch"
  echo -e "$sync  $changes"
}
for_each_repo show
