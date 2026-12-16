#!/usr/bin/env node

/**
 * Checks the create-jay starter catalog (starters.json, plugin-apps.json, thumbnails/).
 *
 * create-jay (manage.wix.com/create-jay) installs the Wix apps a starter lists, then hands its
 * git URL to the Jay dashboard, which clones the default branch. An example can change without
 * create-jay knowing, so this checks, against each example's live default branch, that every
 * Wix app its @jay-framework/wix-* plugins need is listed in the starter's `apps`.
 *
 * Usage:
 *   node validate-starters.mjs           fetch each starter's package.json from GitHub
 *   node validate-starters.mjs --local   read package.json from the local checkouts in repos.txt
 *                                        (to check an example change before pushing it)
 *
 * Prints one line per problem and exits 1 if there are any. Node >= 20, no dependencies.
 */

import { readFileSync, existsSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { resolve, dirname, isAbsolute, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const LOCAL = process.argv.includes('--local');

const ID_RE = /^[a-z0-9-]{1,40}$/;
const REPO_URL_RE = /^https:\/\/github\.com\/[^/]+\/[^/]+?(\.git)?$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WIX_PLUGIN_RE = /^@jay-framework\/(wix-.+)$/;
const MAX_APPS = 5;
const MAX_THUMBNAIL_BYTES = 150 * 1024;
const NETWORK_TIMEOUT_MS = 30_000;

const STARTER_KEYS = new Set(['id', 'title', 'description', 'thumbnail', 'repoUrl', 'ref', 'apps']);
const APP_KEYS = new Set(['appDefId', 'name']);

const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';

const problems = [];
const problem = (msg) => problems.push(msg);

function readJson(file) {
  try {
    return JSON.parse(readFileSync(resolve(ROOT_DIR, file), 'utf8'));
  } catch (e) {
    problem(`${file}: cannot read: ${e.message}`);
    return undefined;
  }
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
const isTodo = (v) => typeof v === 'string' && /^TODO/i.test(v);

/** "owner/repo" (lower case) for a GitHub https or git@ URL, or undefined. */
function ownerRepo(url) {
  const m = /github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url.trim());
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : undefined;
}

/** Checks a list of `{ appDefId, name }`; returns the entries that are well formed. */
function checkApps(apps, where, { max } = {}) {
  if (!Array.isArray(apps)) {
    problem(`${where}: apps must be an array`);
    return [];
  }
  if (max !== undefined && apps.length > max) {
    problem(`${where}: apps has ${apps.length} entries, at most ${max} allowed`);
  }
  const good = [];
  const seen = new Set();
  apps.forEach((app, i) => {
    const at = `${where}: apps[${i}]`;
    if (!isPlainObject(app)) return problem(`${at}: must be an object { appDefId, name }`);
    for (const k of Object.keys(app)) if (!APP_KEYS.has(k)) problem(`${at}: unknown field "${k}"`);
    if (!isNonEmptyString(app.name)) problem(`${at}: name must be a non-empty string`);
    const label = isNonEmptyString(app.name) ? app.name : `apps[${i}]`;
    if (isTodo(app.appDefId)) {
      problem(`${where}: ${label} appDefId is "${app.appDefId}", not yet confirmed; set the real appDefId`);
    } else if (typeof app.appDefId !== 'string' || !UUID_RE.test(app.appDefId)) {
      return problem(`${at}: appDefId ${JSON.stringify(app.appDefId)} is not a UUID`);
    }
    const key = String(app.appDefId).toLowerCase();
    if (seen.has(key)) problem(`${where}: ${label} is listed twice`);
    seen.add(key);
    if (isNonEmptyString(app.name)) good.push(app);
  });
  return good;
}

// ── plugin-apps.json ───────────────────────────────────────────────────────

function checkPluginApps(doc) {
  /** @type {Map<string, {appDefId: string, name: string}[]>} */
  const table = new Map();
  if (!isPlainObject(doc) || !isPlainObject(doc.apps)) {
    problem('plugin-apps.json: must be { "apps": { "<wix-plugin>": [ { appDefId, name } ] } }');
    return table;
  }
  for (const k of Object.keys(doc)) if (k !== 'apps') problem(`plugin-apps.json: unknown field "${k}"`);
  for (const [plugin, apps] of Object.entries(doc.apps)) {
    if (!/^wix-.+$/.test(plugin)) {
      problem(`plugin-apps.json: key "${plugin}" must be a plugin name like wix-stores (no @jay-framework/)`);
    }
    table.set(plugin, checkApps(apps, `plugin-apps.json: ${plugin}`));
  }
  return table;
}

// ── starters.json (static checks) ──────────────────────────────────────────

function checkStarters(doc) {
  if (!isPlainObject(doc)) {
    problem('starters.json: must be an object { schemaVersion, starters }');
    return [];
  }
  for (const k of Object.keys(doc)) {
    if (k !== 'schemaVersion' && k !== 'starters') problem(`starters.json: unknown field "${k}"`);
  }
  if (doc.schemaVersion !== 1) {
    problem(`starters.json: schemaVersion must be 1, got ${JSON.stringify(doc.schemaVersion)}`);
  }
  if (!Array.isArray(doc.starters) || doc.starters.length === 0) {
    problem('starters.json: starters must be a non-empty array');
    return [];
  }

  const ids = new Set();
  const valid = [];
  doc.starters.forEach((s, i) => {
    if (!isPlainObject(s)) return problem(`starters.json: starters[${i}] must be an object`);
    const where = typeof s.id === 'string' && s.id ? s.id : `starters[${i}]`;
    for (const k of Object.keys(s)) if (!STARTER_KEYS.has(k)) problem(`${where}: unknown field "${k}"`);

    if (typeof s.id !== 'string' || !ID_RE.test(s.id)) {
      problem(`${where}: id ${JSON.stringify(s.id)} must match ${ID_RE}`);
    } else if (ids.has(s.id)) {
      problem(`${where}: id is used by more than one starter`);
    }
    ids.add(s.id);

    if (typeof s.title !== 'string' || s.title.trim().length === 0 || s.title.length > 60) {
      problem(`${where}: title must be 1–60 characters`);
    }
    if (!isNonEmptyString(s.description) || s.description.length > 160) {
      problem(`${where}: description must be 1–160 characters (has ${s.description?.length ?? 0})`);
    }
    if (typeof s.repoUrl !== 'string' || !REPO_URL_RE.test(s.repoUrl)) {
      problem(`${where}: repoUrl ${JSON.stringify(s.repoUrl)} must be https://github.com/<owner>/<repo>[.git]`);
    }
    if (s.ref !== undefined && (!isNonEmptyString(s.ref) || /[\s~^:?*[\\]|\.\.|^-/.test(s.ref))) {
      problem(`${where}: ref ${JSON.stringify(s.ref)} is not a valid branch or tag name`);
    }
    checkThumbnail(s.thumbnail, where);
    const apps = checkApps(s.apps, where, { max: MAX_APPS });

    // Network checks need a usable repoUrl and id; other problems do not block them.
    if (typeof s.repoUrl === 'string' && REPO_URL_RE.test(s.repoUrl)) valid.push({ ...s, where, apps });
  });
  return valid;
}

function checkThumbnail(path, where) {
  if (!isNonEmptyString(path)) return problem(`${where}: thumbnail must be a path in this repo`);
  const abs = resolve(ROOT_DIR, path);
  const rel = relative(ROOT_DIR, abs);
  if (isAbsolute(path) || rel.startsWith('..') || rel.split(sep)[0] === '') {
    return problem(`${where}: thumbnail ${path} must be a relative path inside this repo`);
  }
  if (!existsSync(abs) || !statSync(abs).isFile()) {
    return problem(`${where}: thumbnail ${path} does not exist`);
  }
  const size = statSync(abs).size;
  if (size > MAX_THUMBNAIL_BYTES) {
    problem(`${where}: thumbnail ${path} is ${Math.ceil(size / 1024)} KB, at most 150 KB allowed`);
  }
  const head = Buffer.alloc(12);
  const fd = openSync(abs, 'r');
  readSync(fd, head, 0, 12, 0);
  closeSync(fd);
  const isPng = head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isWebp = head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP';
  if (!isPng && !isJpeg && !isWebp) problem(`${where}: thumbnail ${path} is not a PNG, JPEG or WebP image`);
}

// ── repos.txt ──────────────────────────────────────────────────────────────

function readRepos() {
  /** @type {Map<string, string>} owner/repo → local directory */
  const repos = new Map();
  let text;
  try {
    text = readFileSync(resolve(ROOT_DIR, 'repos.txt'), 'utf8');
  } catch (e) {
    problem(`repos.txt: cannot read: ${e.message}`);
    return repos;
  }
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const [dir, url] = trimmed.split(/\s+/);
    const key = url && ownerRepo(url);
    if (key) repos.set(key, dir);
  }
  return repos;
}

// ── remote checks ──────────────────────────────────────────────────────────

/** Runs `git ls-remote --symref` with no credentials or user config, so it proves anonymous access. */
async function lsRemote(url) {
  const { stdout } = await execFileAsync('git', ['-c', 'credential.helper=', 'ls-remote', '--symref', url], {
    timeout: NETWORK_TIMEOUT_MS,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_ASKPASS: 'echo',
      SSH_ASKPASS: 'echo',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
    },
    maxBuffer: 16 * 1024 * 1024,
  });
  const refs = new Set();
  let defaultBranch;
  for (const line of stdout.split('\n')) {
    const sym = /^ref: refs\/heads\/(\S+)\tHEAD$/.exec(line);
    if (sym) defaultBranch = sym[1];
    const ref = /^[0-9a-f]{40,64}\t(\S+)$/.exec(line);
    if (ref) refs.add(ref[1]);
  }
  return { refs, defaultBranch };
}

async function fetchPackageJson(owner, repo, gitRef) {
  const url = `https://raw.githubusercontent.com/${owner}/${repo}/${gitRef}/package.json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`GET ${url}: HTTP ${res.status}`);
  return { pkg: JSON.parse(await res.text()), source: url };
}

async function checkStarterRemote(s, repos, table, problem) {
  const key = ownerRepo(s.repoUrl);
  if (!repos.has(key)) {
    problem(`${s.where}: repoUrl ${s.repoUrl} is not in repos.txt`);
  }

  let gitRef;
  try {
    const { refs, defaultBranch } = await lsRemote(s.repoUrl);
    if (s.ref !== undefined) {
      if (refs.has(`refs/heads/${s.ref}`)) gitRef = `refs/heads/${s.ref}`;
      else if (refs.has(`refs/tags/${s.ref}`)) gitRef = `refs/tags/${s.ref}`;
      else return problem(`${s.where}: ref "${s.ref}" is not a branch or tag of ${s.repoUrl}`);
    } else if (defaultBranch) {
      gitRef = `refs/heads/${defaultBranch}`;
    } else {
      return problem(`${s.where}: cannot tell the default branch of ${s.repoUrl}`);
    }
  } catch (e) {
    const detail = (e.stderr || e.message || '').trim().split('\n').pop();
    return problem(`${s.where}: git ls-remote ${s.repoUrl} failed anonymously: ${detail}`);
  }

  let pkg;
  try {
    if (LOCAL) {
      const dir = repos.get(key);
      const file = dir && resolve(ROOT_DIR, dir, 'package.json');
      if (!file || !existsSync(file)) {
        return problem(`${s.where}: --local: no checkout at ${dir ?? '(not in repos.txt)'}; run scripts/clone-all.sh`);
      }
      pkg = JSON.parse(readFileSync(file, 'utf8'));
    } else {
      const [owner, repo] = key.split('/');
      ({ pkg } = await fetchPackageJson(owner, repo, gitRef));
    }
  } catch (e) {
    return problem(`${s.where}: cannot read package.json: ${e.message}`);
  }

  const listed = new Set(s.apps.map((a) => String(a.appDefId).toLowerCase()));
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).sort();
  for (const dep of deps) {
    const plugin = WIX_PLUGIN_RE.exec(dep)?.[1];
    if (!plugin) continue;
    if (!table.has(plugin)) {
      problem(`${s.where}: unknown plugin ${plugin}: add it to plugin-apps.json`);
      continue;
    }
    for (const app of table.get(plugin)) {
      if (!listed.has(String(app.appDefId).toLowerCase())) {
        problem(`${s.where}: uses ${plugin}, which needs ${app.name}; add it to apps`);
      }
    }
  }
}

function checkAppsAreKnown(starters, table) {
  const known = new Set();
  for (const apps of table.values()) for (const a of apps) known.add(String(a.appDefId).toLowerCase());
  for (const s of starters) {
    for (const app of s.apps) {
      if (!known.has(String(app.appDefId).toLowerCase())) {
        problem(
          `${s.where}: app ${app.name} (${app.appDefId}) is not needed by any plugin in plugin-apps.json; check the appDefId`,
        );
      }
    }
  }
}

// ── main ───────────────────────────────────────────────────────────────────

const table = checkPluginApps(readJson('plugin-apps.json'));
const startersDoc = readJson('starters.json');
const starters = startersDoc === undefined ? [] : checkStarters(startersDoc);
checkAppsAreKnown(starters, table);
const repos = readRepos();
const remote = await Promise.all(
  starters.map(async (s) => {
    const found = [];
    await checkStarterRemote(s, repos, table, (msg) => found.push(msg));
    return found;
  }),
);
problems.push(...remote.flat());

if (problems.length > 0) {
  for (const p of problems) console.log(`${RED}✗${RESET} ${p}`);
  console.log(`\n${RED}${BOLD}${problems.length} problem(s) in the starter catalog${RESET}`);
  process.exit(1);
}
console.log(`${GREEN}${BOLD}✓ ${starters.length} starters OK${RESET}`);
