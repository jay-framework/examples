#!/usr/bin/env node

import { readFileSync, writeFileSync, readdirSync, statSync } from 'fs';
import path from 'path';

const version = process.argv[2];

if (!version) {
    console.log('Usage: node scripts/set-version.mjs <version>');
    console.log('Example: node scripts/set-version.mjs 0.25.0');
    process.exit(1);
}

if (!/^\d+\.\d+\.\d+/.test(version)) {
    console.error(`Invalid version: ${version}`);
    process.exit(1);
}

const root = path.resolve(import.meta.dirname, '..');
const target = `^${version}`;

// Each example project is a top-level directory with its own package.json.
const packageJsonPaths = readdirSync(root)
    .map((entry) => path.join(root, entry))
    .filter((dir) => {
        try {
            return statSync(dir).isDirectory();
        } catch {
            return false;
        }
    })
    .map((dir) => path.join(dir, 'package.json'));

let updatedFiles = 0;

for (const filePath of packageJsonPaths) {
    let content;
    try {
        content = readFileSync(filePath, 'utf-8');
    } catch {
        continue;
    }

    const pkg = JSON.parse(content);
    let changed = false;

    for (const depField of ['dependencies', 'devDependencies', 'peerDependencies']) {
        const deps = pkg[depField];
        if (!deps) continue;
        for (const [name, value] of Object.entries(deps)) {
            if (!name.startsWith('@jay-framework/')) continue;
            if (value.startsWith('workspace:')) continue;
            if (value !== target) {
                deps[name] = target;
                changed = true;
            }
        }
    }

    if (changed) {
        writeFileSync(filePath, JSON.stringify(pkg, null, 2) + '\n');
        console.log(`  updated ${path.relative(root, filePath)}`);
        updatedFiles++;
    }
}

console.log(`\nSet @jay-framework version to ${target} across ${updatedFiles} file(s).`);
console.log(`Run 'npm install' in each project to fetch packages.`);
