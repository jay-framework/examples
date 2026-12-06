#!/usr/bin/env node

/**
 * Rewrites private registry URLs in example lock files to the public npm registry.
 * Installs go through Artifactory (npm.dev.wixpress.com), which proxies npmjs, so the
 * tarballs and integrity hashes are identical — only the host/path prefix differs.
 *
 * Usage:
 *   node fix-lockfiles.mjs           rewrite all example lock files
 *   node fix-lockfiles.mjs --check   fail if any lock file references a private registry
 *   node fix-lockfiles.mjs --check <dir>...   check only the given project dirs
 */

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const LOCK_FILES = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'];

const PRIVATE_PREFIX = /https?:\/\/npm\.dev\.wixpress\.com\/(?:api\/npm\/npm-repos\/)?/g;
const PUBLIC_PREFIX = 'https://registry.npmjs.org/';
const FORBIDDEN = /wixpress\.com/;

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';

function findProjectDirs() {
  return readdirSync(ROOT_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(resolve(ROOT_DIR, d.name, 'package.json')))
    .map((d) => resolve(ROOT_DIR, d.name));
}

function lockFilesIn(dir) {
  return LOCK_FILES.map((f) => resolve(dir, f)).filter((f) => existsSync(f));
}

function check(dirs) {
  let bad = 0;
  for (const file of dirs.flatMap(lockFilesIn)) {
    const lines = readFileSync(file, 'utf-8').split('\n');
    const hits = lines.filter((l) => FORBIDDEN.test(l));
    if (hits.length > 0) {
      bad++;
      console.log(`${RED}${BOLD}✗ ${basename(dirname(file))}/${basename(file)}: ${hits.length} private registry references${RESET}`);
      console.log(`  e.g. ${hits[0].trim()}`);
    }
  }
  if (bad > 0) {
    console.log(`\nRun ${BOLD}node ${resolve(__dirname, 'fix-lockfiles.mjs')}${RESET} to rewrite them to the public registry.`);
    return false;
  }
  console.log(`${GREEN}${BOLD}✓ No private registry references in lock files${RESET}`);
  return true;
}

function rewrite(dirs) {
  for (const file of dirs.flatMap(lockFilesIn)) {
    const content = readFileSync(file, 'utf-8');
    const count = (content.match(PRIVATE_PREFIX) || []).length;
    if (count === 0) continue;
    writeFileSync(file, content.replace(PRIVATE_PREFIX, PUBLIC_PREFIX));
    console.log(`Rewrote ${count} URLs in ${basename(dirname(file))}/${basename(file)}`);
  }
  return check(dirs);
}

const args = process.argv.slice(2);
const isCheck = args[0] === '--check';
const dirArgs = isCheck ? args.slice(1) : args;
const dirs = dirArgs.length > 0 ? dirArgs.map((d) => resolve(d)) : findProjectDirs();

process.exit((isCheck ? check(dirs) : rewrite(dirs)) ? 0 : 1);
