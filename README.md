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

## Starters (create-jay)

`manage.wix.com/create-jay` offers these examples as starters for a new site. It installs the Wix apps
a starter needs, then hands the starter's git URL to the Jay dashboard, which clones its default branch.

- `starters.json`: the catalog: id, title, description, thumbnail, https `repoUrl`, optional `ref`, and
  the Wix `apps` to install (up to 5).
- `plugin-apps.json`: which Wix apps each `@jay-framework/wix-*` plugin needs.
- `thumbnails/<id>.png`: about 640×400, at most 150 KB.
- `scripts/validate-starters.mjs`: checks the schema, `repos.txt`, anonymous `git ls-remote`, thumbnails,
  and that each starter lists every app its plugins need (from the `package.json` on its default branch;
  `--local` reads the local checkouts instead). `validate-all.sh` runs it first.

create-jay ships a checked snapshot of this catalog. **After changing `starters.json` or
`plugin-apps.json`**, run `npm run sync-starters` in `jay-create/` of wix-private/jay-dev-machine and
release it. **Example code changes need nothing**: create-jay clones the default branch, so they go live
on the next push. If one adds a `wix-*` plugin, run `node scripts/validate-starters.mjs` to check its apps.
