# Jay examples

Shared maintenance scripts for the Jay example projects. Each example is its own git repo
(listed in `repos.txt`) and is ignored by this one — commit and push inside the example as usual.

## Setup

```bash
git clone https://github.com/jay-framework/examples.git && cd examples
scripts/clone-all.sh        # clones missing examples + installs pre-push hooks
```

To add an example, append `<directory> <git-url>` to `repos.txt` and run `scripts/clone-all.sh`.

## Git across all examples

```bash
scripts/status-all.sh [--fetch]          # branch, ahead/behind, dirty — one line per repo
scripts/git-all.sh <git args...>         # e.g. pull --ff-only / checkout -b x / push -u origin HEAD
scripts/commit-all.sh "message"          # git add -A + commit in each repo with changes
```

## Other scripts

`install-all.sh`, `set-version.mjs`, `sync-jay-packages.cjs`, `validate-all.sh`, `agent-kit-all.sh`,
`deploy-all.sh`, `fix-lockfiles.mjs`, `install-hooks.sh` — run against every example directory.
