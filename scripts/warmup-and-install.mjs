#!/usr/bin/env node

/**
 * Installs all example projects with Artifactory warmup.
 * For each project: warms known URLs, runs `npm install`, and on failure
 * extracts the failing URL, adds it to check-urls.mjs, warms again, and retries.
 */

import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const CHECK_URLS_PATH = resolve(__dirname, 'check-urls.mjs');
const MAX_RETRIES = 200;

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const CYAN = '\x1b[36m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';

function banner(text) {
  const line = '═'.repeat(60);
  console.log(`\n${CYAN}${BOLD}${line}${RESET}`);
  console.log(`${CYAN}${BOLD}  ${text}${RESET}`);
  console.log(`${CYAN}${BOLD}${line}${RESET}\n`);
}

function extractFailingUrl(output) {
  const match = output.match(/(https:\/\/npm\.dev\.wixpress\.com\/\S+)/);
  return match ? match[1] : null;
}

function addUrlToScript(url) {
  const content = readFileSync(CHECK_URLS_PATH, 'utf-8');
  if (content.includes(url)) return false;

  const updated = content.replace("const URLS = [", `const URLS = [\n  '${url}',`);
  writeFileSync(CHECK_URLS_PATH, updated);
  return true;
}

function warmAllUrls() {
  try {
    execSync(`node ${CHECK_URLS_PATH}`, { encoding: 'utf-8', stdio: 'inherit', timeout: 120_000 });
  } catch {
    console.log('⚠️  Some warmups failed — continuing anyway');
  }
}

function findProjects() {
  return readdirSync(ROOT_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(resolve(ROOT_DIR, d.name, 'package.json')))
    .map((d) => ({ name: d.name, dir: resolve(ROOT_DIR, d.name) }));
}

function installProject(project) {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    if (attempt === 1) {
      console.log('Warming known URLs before install...');
      warmAllUrls();
    }

    console.log(`\n--- ${project.name}: attempt ${attempt} ---`);
    let output;
    try {
      output = execSync('npm install', {
        cwd: project.dir,
        encoding: 'utf-8',
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 300_000,
      });
      console.log(`${GREEN}${BOLD}✓ ${project.name} installed${RESET}\n`);
      return true;
    } catch (err) {
      output = (err.stdout || '') + (err.stderr || '');
    }

    const url = extractFailingUrl(output);
    if (!url) {
      console.log(`${RED}${BOLD}✗ ${project.name} install failed, no package URL found in output:${RESET}`);
      console.log(output.slice(-500));
      return false;
    }

    console.log(`Missing package: ${url}`);
    const isNew = addUrlToScript(url);
    if (isNew) {
      console.log(`Added to check-urls.mjs`);
    }

    console.log('Warming all known URLs...');
    warmAllUrls();
  }

  console.log(`${RED}${BOLD}✗ ${project.name} failed after ${MAX_RETRIES} attempts${RESET}`);
  return false;
}

async function main() {
  const projects = findProjects();
  if (projects.length === 0) {
    console.log(`${RED}No example projects found${RESET}`);
    process.exit(1);
  }

  console.log(`${BOLD}Found ${projects.length} projects to install${RESET}`);

  const failed = [];
  for (const project of projects) {
    banner(project.name);
    if (!installProject(project)) {
      failed.push(project.name);
    }
  }

  console.log();
  console.log('Rewriting private registry URLs in lock files...');
  try {
    execSync(`node ${resolve(__dirname, 'fix-lockfiles.mjs')}`, { encoding: 'utf-8', stdio: 'inherit' });
  } catch {
    failed.push('lock files');
  }

  console.log();
  const line = '═'.repeat(60);
  console.log(`${CYAN}${BOLD}${line}${RESET}`);
  if (failed.length === 0) {
    console.log(`${GREEN}${BOLD}  All ${projects.length} projects installed successfully${RESET}`);
  } else {
    console.log(`${RED}${BOLD}  ${failed.length} of ${projects.length} projects failed: ${failed.join(', ')}${RESET}`);
  }
  console.log(`${CYAN}${BOLD}${line}${RESET}`);
  console.log();

  process.exit(failed.length > 0 ? 1 : 0);
}

main();
