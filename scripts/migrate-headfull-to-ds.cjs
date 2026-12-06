#!/usr/bin/env node
// One-shot migration: convert headfull component imports/usages in a project's
// pages to the design-system model (headless import + template= + <jay:name> region).
// Usage: node migrate-headfull-to-ds.cjs <project-dir>
const fs = require("fs");
const path = require("path");

const projectDir = process.argv[2];
if (!projectDir) {
  console.error("usage: migrate-headfull-to-ds.cjs <project-dir>");
  process.exit(1);
}
const pagesDir = path.join(projectDir, "src", "pages");

// Map `names="X"` (old usage tag) -> contract name (new region tag), discovered
// from each component's .jay-contract so the <jay:X> tag matches the contract.
function contractNameFor(srcPath, fileDir) {
  // srcPath like ../../components/site-header/site-header  -> contract file alongside
  const abs = path.resolve(fileDir, srcPath + ".jay-contract");
  if (!fs.existsSync(abs)) return null;
  const m = fs.readFileSync(abs, "utf8").match(/^name:\s*(\S+)/m);
  return m ? m[1] : null;
}

function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else if (e.name.endsWith(".jay-html")) acc.push(p);
  }
  return acc;
}

const importRe =
  /<script\s+type="application\/jay-headfull"([^>]*?)><\/script>/g;
const attrRe = (name) => new RegExp(`\\s${name}="([^"]*)"`);

let changed = 0;
for (const file of walk(pagesDir)) {
  let src = fs.readFileSync(file, "utf8");
  const fileDir = path.dirname(file);
  const renames = []; // [{ oldTag, newTag }]
  let out = src.replace(importRe, (full, attrs) => {
    const contractAttr = attrs.match(attrRe("contract"));
    if (!contractAttr) return full; // leave non-contract headfull alone
    const srcAttr = attrs.match(attrRe("src"));
    const namesAttr = attrs.match(attrRe("names"));
    const srcVal = srcAttr ? srcAttr[1] : null;
    const newTag = srcVal ? contractNameFor(srcVal, fileDir) : null;
    if (namesAttr && newTag) renames.push({ oldTag: namesAttr[1], newTag });
    // rebuild attrs: headless, keep src+contract, drop names, add template
    let rebuilt = ` type="application/jay-headless"`;
    if (srcVal) rebuilt += ` src="${srcVal}"`;
    rebuilt += ` contract="${contractAttr[1]}"`;
    if (srcVal) rebuilt += ` template="${srcVal}.jay-html"`;
    return `<script${rebuilt}></script>`;
  });

  // Rewrite usages: <jay:OldTag ... /> or <jay:OldTag>...</jay:OldTag>
  for (const { oldTag, newTag } of renames) {
    const selfClose = new RegExp(`<jay:${oldTag}(\\s[^>/]*)?/>`, "g");
    out = out.replace(selfClose, (_m, mid) =>
      `<jay:${newTag}${mid || ""}></jay:${newTag}>`
    );
    const openTag = new RegExp(`<jay:${oldTag}(\\s[^>]*)?>`, "g");
    out = out.replace(openTag, (_m, mid) => `<jay:${newTag}${mid || ""}>`);
    const closeTag = new RegExp(`</jay:${oldTag}>`, "g");
    out = out.replace(closeTag, `</jay:${newTag}>`);
  }

  if (out !== src) {
    fs.writeFileSync(file, out);
    changed++;
    console.log("updated", path.relative(projectDir, file));
  }
}
console.log(`done: ${changed} file(s) changed`);
