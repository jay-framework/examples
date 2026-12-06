#!/usr/bin/env bash
# Installs a pre-push hook in every example repo that blocks pushing commits whose
# lock files reference a private registry. Hooks are local (.git/hooks), not committed.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"

for dir in "$ROOT_DIR"/*/; do
  [ -d "$dir/.git" ] || continue
  hook="$dir/.git/hooks/pre-push"
  cat > "$hook" <<'EOF'
#!/usr/bin/env bash
# Installed by examples/scripts/install-hooks.sh
# Blocks the push if a pushed commit's lock file references a private registry.
# Fix with: node <examples>/scripts/fix-lockfiles.mjs
zero=0000000000000000000000000000000000000000
status=0
while read -r local_ref local_sha remote_ref remote_sha; do
  [ "$local_sha" = "$zero" ] && continue
  for f in package-lock.json yarn.lock pnpm-lock.yaml; do
    if git show "$local_sha:$f" 2>/dev/null | grep -q 'wixpress\.com'; then
      echo "✗ pre-push: $f in $local_ref ($local_sha) references a private registry (wixpress.com)" >&2
      status=1
    fi
  done
done
[ $status -eq 0 ] || echo "  Run scripts/fix-lockfiles.mjs, commit, and push again." >&2
exit $status
EOF
  chmod +x "$hook"
  echo "Installed pre-push hook in $(basename "$dir")"
done
