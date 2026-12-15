import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDocs, renderLandingTemplate, INSTALL_COMMAND, CLI_COMMAND } from "../../../../scripts/build-docs.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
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
  const commands = html.replace(/ \\\n\s+/g, " "); // join shell line continuations
  for (const cmd of ["open", "init my-mod", "add my-mod table charts", "remove"]) {
    assert.ok(commands.includes(`npx github:seidlr/herdr-ui ${cmd}`), `runnable command: ${cmd}`);
  }
  assert.doesNotMatch(html, /(^|[\s>])herdr-ui (open|init|add|remove)\b/m, "no bare herdr-ui command a visitor cannot run");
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

test("template values keep falsy numbers, refuse inherited names and are inserted literally", () => {
  // Rejects a truthiness check (`if (!values[name])`) that would refuse a count of 0.
  assert.equal(renderLandingTemplate("<b>{{N}}</b>", { N: 0 }), "<b>0</b>");
  // Rejects an `in` / prototype lookup that would render Object.prototype members.
  assert.throws(() => renderLandingTemplate("{{toString}}", {}), /toString/);
  assert.throws(() => renderLandingTemplate("{{constructor}}", {}), /constructor/);
  // Rejects a string replacement that would expand `$&` / `$1` patterns from the value.
  assert.equal(renderLandingTemplate("<p>{{V}}</p>", { V: "$& $1 $$" }), "<p>$&amp; $1 $$</p>");
  // Values land inside href="..." attributes, so quotes must be escaped too.
  assert.equal(renderLandingTemplate('<a href="{{U}}">', { U: `x" onclick='y` }), '<a href="x&quot; onclick=&#39;y">');
});

test("the carousel shows six distinct gallery captures, each linked to its own full-size image", () => {
  const { html } = site();
  const slides = [...html.matchAll(/<div class="slide[^"]*" role="tabpanel" id="([^"]+)" aria-labelledby="([^"]+)"[\s\S]*?<a class="shot" href="([^"]+)"[\s\S]*?<img src="([^"]+)"/g)];
  assert.equal(slides.length, 6, "six slides");
  const srcs = slides.map((m) => m[4]);
  assert.equal(new Set(srcs).size, 6, `distinct captures: ${srcs.join(", ")}`);
  for (const [, id, labelledBy, href, src] of slides) {
    assert.match(src, /^\.\/docs\/assets\/[\w-]+\.png$/, `${id} uses a gallery PNG`);
    assert.equal(href, src, `${id} opens its own full-size capture`);
    assert.ok(html.includes(`id="${labelledBy}" aria-controls="${id}"`), `${id} is controlled by tab ${labelledBy}`);
  }
  // Only the first slide is reachable before the script runs; the other five start inert.
  assert.equal((html.match(/role="tabpanel"[^>]*\binert>/g) || []).length, 5, "five inert slides");
});

test("every command on the page follows CLI_COMMAND, so the npm switch is one edit", () => {
  // Rejects an INSTALL_COMMAND kept as its own literal that drifts from CLI_COMMAND.
  assert.equal(INSTALL_COMMAND, `${CLI_COMMAND} install`);
  // Rejects a step or the "Safe to try" line that hardcodes the GitHub form instead of {{CLI}}:
  // render the shipped template as if npm were published and look for the old form.
  const template = fs.readFileSync(path.join(ROOT, "scripts/landing.template.html"), "utf8");
  const values = Object.fromEntries([...template.matchAll(/\{\{([A-Z0-9_]+)\}\}/g)].map(([, name]) => [name, `x-${name.toLowerCase()}`]));
  Object.assign(values, { CLI: "npx herdr-ui", INSTALL_CMD: "npx herdr-ui install" });
  const html = renderLandingTemplate(template, values);
  assert.doesNotMatch(html, /github:seidlr\/herdr-ui/, "no command pinned to the GitHub form");
  const blocks = [...html.matchAll(/<pre class="code">([\s\S]*?)<\/pre>/g)].map(([, body]) => body.replace(/<span class="c">[^<]*<\/span>\n?/g, ""));
  assert.equal(blocks.length, 3, "three step command blocks");
  // Rejects a trailing or misplaced line continuation: joined, every line is a whole runnable command.
  const lines = blocks.flatMap((b) => b.replace(/ \\\n\s+/g, " ").split("\n"));
  assert.ok(lines.every((line) => !line.endsWith("\\")), `no dangling continuation: ${JSON.stringify(lines)}`);
  assert.deepEqual(lines, ["npx herdr-ui install", "npx herdr-ui open", "npx herdr-ui init my-mod", "npx herdr-ui add my-mod table charts"]);
  assert.ok(html.includes("<code>npx herdr-ui remove</code>"), "Safe to try names the runnable remove command");
});

test("the agent prompt points at the published llms.txt with exactly one slash", () => {
  const { html } = site();
  const base = (process.env.SITE_URL || "").trim().replace(/\/+$/, "") || "https://seidlr.github.io/herdr-ui";
  assert.ok(html.includes(`read ${base}/llms.txt and use herdr-ui`), `prompt names ${base}/llms.txt`);
  assert.ok(html.includes("Install Herdr UI from https://github.com/seidlr/herdr-ui and"), "prompt names the repository without .git");
  assert.doesNotMatch(html, /herdr-ui\.git|git\+https/, "no raw package.json repository form leaks into links");
});
