#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"

GREEN="\033[32m"
RED="\033[31m"
YELLOW="\033[33m"
CYAN="\033[36m"
BOLD="\033[1m"
DIM="\033[2m"
RESET="\033[0m"

banner() {
  local width=60
  echo ""
  echo -e "${CYAN}${BOLD}$(printf '═%.0s' $(seq 1 $width))${RESET}"
  echo -e "${CYAN}${BOLD}  $1${RESET}"
  echo -e "${CYAN}${BOLD}$(printf '═%.0s' $(seq 1 $width))${RESET}"
  echo ""
}

stage() {
  echo -e "${YELLOW}${BOLD}▸ $1${RESET}"
  echo -e "${DIM}$(printf '─%.0s' $(seq 1 50))${RESET}"
}

success() {
  echo -e "${GREEN}${BOLD}✓ $1${RESET}"
  echo ""
}

fail() {
  echo -e "${RED}${BOLD}✗ $1${RESET}"
  echo ""
}

projects=()
for dir in "$ROOT_DIR"/*/; do
  if [ -f "$dir/package.json" ]; then
    projects+=("$dir")
  fi
done

if [ ${#projects[@]} -eq 0 ]; then
  echo -e "${RED}No example projects found${RESET}"
  exit 1
fi

echo -e "${BOLD}Validating ${#projects[@]} projects${RESET}"

failed_projects=()
starters_failed=0

banner "starter catalog"
stage "starters (create-jay)"
if node "$SCRIPT_DIR/validate-starters.mjs"; then
  success "starters"
else
  fail "starter catalog has problems (starters.json / plugin-apps.json / thumbnails)"
  starters_failed=1
fi

for project_dir in "${projects[@]}"; do
  project_name="$(basename "$project_dir")"

  banner "$project_name"

  stage "validate"
  if (cd "$project_dir" && npm run validate 2>&1); then
    success "validate"
  else
    fail "validate failed for $project_name"
    failed_projects+=("$project_name")
    continue
  fi

  stage "lock file registry"
  if node "$SCRIPT_DIR/fix-lockfiles.mjs" --check "$project_dir"; then
    success "lock file registry"
  else
    fail "private registry references in lock file for $project_name"
    failed_projects+=("$project_name")
  fi
done

echo ""
echo -e "${CYAN}${BOLD}$(printf '═%.0s' $(seq 1 60))${RESET}"
if [ $starters_failed -ne 0 ]; then
  echo -e "${RED}${BOLD}  Starter catalog failed validation${RESET}"
fi
if [ ${#failed_projects[@]} -eq 0 ]; then
  echo -e "${GREEN}${BOLD}  All ${#projects[@]} projects passed validation${RESET}"
else
  echo -e "${RED}${BOLD}  ${#failed_projects[@]} of ${#projects[@]} projects failed: ${failed_projects[*]}${RESET}"
fi
echo -e "${CYAN}${BOLD}$(printf '═%.0s' $(seq 1 60))${RESET}"
echo ""

[ ${#failed_projects[@]} -eq 0 ] && [ $starters_failed -eq 0 ]
