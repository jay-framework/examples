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

echo -e "${BOLD}Found ${#projects[@]} projects to deploy${RESET}"

failed_projects=()

for project_dir in "${projects[@]}"; do
  project_name="$(basename "$project_dir")"

  banner "$project_name"

  stage "clean"
  if (cd "$project_dir" && npm run clean 2>&1); then
    success "clean"
  else
    fail "clean failed — skipping $project_name"
    failed_projects+=("$project_name")
    continue
  fi

  stage "build:production"
  if (cd "$project_dir" && npm run build:production 2>&1); then
    success "build:production"
  else
    fail "build:production failed — skipping $project_name"
    failed_projects+=("$project_name")
    continue
  fi

  stage "deploy"
  if (cd "$project_dir" && npm run deploy 2>&1); then
    success "deploy"
  else
    fail "deploy failed for $project_name"
    failed_projects+=("$project_name")
    continue
  fi
done

echo ""
echo -e "${CYAN}${BOLD}$(printf '═%.0s' $(seq 1 60))${RESET}"
if [ ${#failed_projects[@]} -eq 0 ]; then
  echo -e "${GREEN}${BOLD}  All ${#projects[@]} projects deployed successfully${RESET}"
else
  echo -e "${RED}${BOLD}  ${#failed_projects[@]} of ${#projects[@]} projects failed: ${failed_projects[*]}${RESET}"
fi
echo -e "${CYAN}${BOLD}$(printf '═%.0s' $(seq 1 60))${RESET}"
echo ""

[ ${#failed_projects[@]} -eq 0 ]
