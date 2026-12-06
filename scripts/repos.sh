# Shared helpers for the *-all git scripts. Source it, don't run it.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"
MANIFEST="$ROOT_DIR/repos.txt"

GREEN="\033[32m"
RED="\033[31m"
YELLOW="\033[33m"
CYAN="\033[36m"
BOLD="\033[1m"
DIM="\033[2m"
RESET="\033[0m"

# Prints "<dir> <url>" for each manifest entry, skipping comments and blank lines.
manifest_entries() {
  grep -vE '^[[:space:]]*(#|$)' "$MANIFEST"
}

# Calls "$@" <name> <path> for each cloned repo in the manifest; warns about missing ones.
for_each_repo() {
  local name url path
  while read -r name url; do
    path="$ROOT_DIR/$name"
    if [ ! -d "$path/.git" ]; then
      echo -e "${YELLOW}⚠ $name not cloned — run scripts/clone-all.sh${RESET}" >&2
      continue
    fi
    "$@" "$name" "$path"
  done < <(manifest_entries)
}

header() {
  echo -e "${CYAN}${BOLD}▸ $1${RESET}"
}
