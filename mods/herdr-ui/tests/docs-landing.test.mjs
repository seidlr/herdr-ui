import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDocs, renderLandingTemplate, INSTALL_COMMAND } from "../../../scripts/build-docs.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const SITE = path.join(ROOT, "_site");

let built;
function site() {
  if (!built) {
    buildDocs();
    built = {
      html: fs.readFileSync(path.join(SITE, "index.html"), "utf8"),
      catalog: JSON.parse(fs.readFileSync(path.join(SITE, "catalog.json"), "utf8")),
    };
  }
  return built;
}

test("the landing page is the front page, filled with real values", () => {
  const { html, catalog } = site();
  assert.equal(INSTALL_COMMAND, "npx github:seidlr/herdr-ui install");
  assert.match(html, /<h1>Native components for Herdr mods<\/h1>/);
  assert.ok(html.includes(INSTALL_COMMAND), "install command");
  assert.ok(html.includes('href="https://github.com/seidlr/herdr-ui"'), "GitHub link");
  for (const name of ["Buttons &amp; Layout", "Forms &amp; Overlays", "Tables &amp; Charts", "Advanced Widgets", "Flows &amp; Artifacts", "Quick Start"]) {
    assert.ok(html.includes(`>${name}</button>`), `gallery section ${name}`);
  }
  assert.ok(html.includes("npx skills add seidlr/herdr-ui"), "agent skill command");
  for (const endpoint of ["llms.txt", "llms-full.txt", "catalog.json", "SKILL.md"]) {
    assert.ok(html.includes(`<a href="./${endpoint}">${endpoint}</a>`), `endpoint ${endpoint}`);
  }
  const packages = Object.values(catalog.registry).filter((r) => !r.preset && !r.aliasFor).length;
  assert.ok(html.includes(`<b>${catalog.barrelExports.length}</b> exports across <b>${packages}</b> packages, with <b>${catalog.icons.count}</b> icons`), "counts match catalog.json");
  assert.ok(html.includes(`${catalog.schema.allowlistedBlockCount} allowlisted block types`), "block count");
  assert.ok(html.includes(`v${catalog.package.version}`), "version");
  assert.equal(catalog.showcase.demoCommand, INSTALL_COMMAND);
  assert.doesNotMatch(html, /\{\{|\}\}/, "no placeholder left");
  assert.doesNotMatch(html, /QL_ABOUT|What this shows/, "no artifact-only markup");
  assert.doesNotMatch(html, /cat-tbody|catalog-data|icon-grid/, "old catalog explorer is gone");
});

test("every relative link, picture and in-page anchor on the landing page resolves", () => {
  const { html } = site();
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const missing = [];
  let checked = 0;
  for (const [, attr, value] of html.matchAll(/\s(href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|data:)/.test(value)) continue;
    checked += 1;
    if (value.startsWith("#")) {
      if (!ids.has(value.slice(1))) missing.push(`${attr}=${value}`);
      continue;
    }
    const rel = value.replace(/[?#].*$/, "");
    if (!fs.existsSync(path.join(SITE, rel))) missing.push(`${attr}=${value}`);
  }
  for (const [, target] of html.matchAll(/aria-controls="([^"]+)"/g)) {
    if (!ids.has(target)) missing.push(`aria-controls=${target}`);
  }
  assert.ok(checked > 20, `checked ${checked} links`);
  assert.deepEqual(missing, []);
});

test("an unknown template placeholder fails the build and names itself", () => {
  const values = { VERSION: "1.2.3" };
  assert.equal(renderLandingTemplate("<p>v{{VERSION}} {{VERSION}}</p>", values), "<p>v1.2.3 1.2.3</p>");
  assert.equal(renderLandingTemplate("<p>{{VERSION}}</p>", { VERSION: "<b>&" }), "<p>&lt;b&gt;&amp;</p>");
  assert.throws(() => renderLandingTemplate("<p>{{VERSION}} {{NOPE_1}}</p>", values), /NOPE_1/);
});
