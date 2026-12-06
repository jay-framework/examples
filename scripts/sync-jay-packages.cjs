#!/usr/bin/env node

const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const SCRIPT_DIR = __dirname;
const ROOT_DIR = path.resolve(path.join(SCRIPT_DIR, ".."));
const SOURCE_REPO = path.resolve(args[0] || path.join(SCRIPT_DIR, "..", "..", "jay"));
const WIX_REPO = path.resolve(path.join(SCRIPT_DIR, "..", "..", "wix"));
const AIDITOR_REPO = path.resolve(path.join(SCRIPT_DIR, "..", "..", "aiditor"));
const PACKAGE_PREFIX = "@jay-framework";

const colors = {
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  reset: "\x1b[0m",
};

if (args.includes("--help") || args.includes("-h")) {
  console.log(`${colors.yellow}Jay Framework Package Sync Script${colors.reset}`);
  console.log("");
  console.log("Syncs built packages from the jay and wix source repos into each");
  console.log("example project's node_modules.");
  console.log("");
  console.log("Usage:");
  console.log("  node sync-jay-packages.cjs [source-repo-path]");
  console.log("");
  console.log("Arguments:");
  console.log("  source-repo-path  Path to the jay source repository");
  console.log(`                    Default: ${path.join(SCRIPT_DIR, "..", "..", "jay")}`);
  console.log("");
  console.log("Examples:");
  console.log("  node sync-jay-packages.cjs");
  console.log("  node sync-jay-packages.cjs /path/to/jay");
  process.exit(0);
}

const NAME_MAP = {
  "jay-stack-cli": "stack-cli",
  "jay-cli": "cli",
  "fullstack-component": "full-stack-component",
  "stack-route-scanner": "route-scanner",
  "gemini-agent-plugin": "gemini-agent",
  "webmcp-plugin": "webmcp",
};

function copyDirSync(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === "package.json") continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function findSource(packageName) {
  const actual = NAME_MAP[packageName] || packageName;
  const candidates = [
    path.join(SOURCE_REPO, "packages", "jay-stack", actual),
    path.join(SOURCE_REPO, "packages", "jay-stack-plugins", actual),
    path.join(SOURCE_REPO, "packages", "compiler", actual),
    path.join(SOURCE_REPO, "packages", "runtime", actual),
    path.join(SOURCE_REPO, "packages", "plugins", actual),
    path.join(SOURCE_REPO, "packages", actual),
    path.join(WIX_REPO, "packages", actual),
    path.join(AIDITOR_REPO, "packages", actual),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

// Fields to copy from the source package.json into the installed one. We can't
// copy the whole file because the source uses `workspace:*` dependency specifiers
// that only resolve inside the monorepo. But fields like `exports` and `files`
// change with new subpath entries (e.g. "./tools") and must be kept in sync,
// otherwise Node rejects the import with a "Missing specifier" error.
const PACKAGE_JSON_SYNC_FIELDS = ["exports", "files", "main", "module", "types", "typings", "bin"];

function syncPackageJsonFields(sourcePath, targetPath) {
  const sourcePackageJson = path.join(sourcePath, "package.json");
  const targetPackageJson = path.join(targetPath, "package.json");

  if (!fs.existsSync(sourcePackageJson) || !fs.existsSync(targetPackageJson)) {
    return;
  }

  const source = JSON.parse(fs.readFileSync(sourcePackageJson, "utf8"));
  const target = JSON.parse(fs.readFileSync(targetPackageJson, "utf8"));

  let changed = false;
  for (const field of PACKAGE_JSON_SYNC_FIELDS) {
    if (!(field in source)) continue;
    if (JSON.stringify(source[field]) !== JSON.stringify(target[field])) {
      target[field] = source[field];
      changed = true;
    }
  }

  if (changed) {
    fs.writeFileSync(targetPackageJson, JSON.stringify(target, null, 2) + "\n");
  }
}

function syncPackage(packageName, sourcePath, targetPath) {
  const sourceDistPath = path.join(sourcePath, "dist");
  const targetDistPath = path.join(targetPath, "dist");

  if (!fs.existsSync(sourceDistPath)) {
    console.log(`  ${colors.red}✗ ${packageName}: dist not found at ${sourceDistPath}${colors.reset}`);
    return false;
  }

  copyDirSync(sourceDistPath, targetDistPath);

  syncPackageJsonFields(sourcePath, targetPath);

  const pluginYaml = path.join(sourcePath, "plugin.yaml");
  if (fs.existsSync(pluginYaml)) {
    fs.copyFileSync(pluginYaml, path.join(targetPath, "plugin.yaml"));
  }

  for (const agentKitName of ["agent-kit-template", "agent-kit"]) {
    const agentKit = path.join(sourcePath, agentKitName);
    if (fs.existsSync(agentKit) && fs.statSync(agentKit).isDirectory()) {
      copyDirSync(agentKit, path.join(targetPath, agentKitName));
    }
  }

  return true;
}

function main() {
  if (!fs.existsSync(SOURCE_REPO)) {
    console.log(`${colors.red}Error: Source repo not found at ${SOURCE_REPO}${colors.reset}`);
    process.exit(1);
  }

  console.log(`${colors.yellow}Jay Framework Package Sync${colors.reset}`);
  console.log(`Source:  ${SOURCE_REPO}`);
  console.log(`Wix:     ${WIX_REPO}`);
  console.log(`Aiditor: ${AIDITOR_REPO}`);
  console.log("");

  const projects = fs.readdirSync(ROOT_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name !== "scripts")
    .filter((e) => fs.existsSync(path.join(ROOT_DIR, e.name, "package.json")))
    .map((e) => e.name);

  if (projects.length === 0) {
    console.log(`${colors.yellow}No example projects found${colors.reset}`);
    process.exit(0);
  }

  let totalSuccess = 0;
  let totalFail = 0;

  for (const project of projects) {
    const jayDir = path.join(ROOT_DIR, project, "node_modules", PACKAGE_PREFIX);
    if (!fs.existsSync(jayDir)) {
      console.log(`${colors.yellow}${project}: no ${PACKAGE_PREFIX} in node_modules (run npm install first)${colors.reset}`);
      continue;
    }

    const packages = fs.readdirSync(jayDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);

    console.log(`${colors.green}${project}${colors.reset} (${packages.length} packages)`);

    let success = 0;
    let fail = 0;

    for (const pkg of packages) {
      const sourcePath = findSource(pkg);
      if (!sourcePath) {
        console.log(`  ${colors.red}✗ ${pkg}: source not found${colors.reset}`);
        fail++;
        continue;
      }

      try {
        if (syncPackage(pkg, sourcePath, path.join(jayDir, pkg))) {
          console.log(`  ${colors.green}✓${colors.reset} ${pkg}`);
          success++;
        } else {
          fail++;
        }
      } catch (error) {
        console.log(`  ${colors.red}✗ ${pkg}: ${error.message}${colors.reset}`);
        fail++;
      }
    }

    totalSuccess += success;
    totalFail += fail;
    console.log("");
  }

  console.log(`${colors.green}Done: ${totalSuccess} synced${colors.reset}${totalFail > 0 ? `, ${colors.red}${totalFail} failed${colors.reset}` : ""}`);
}

main();
