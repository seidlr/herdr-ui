import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { GALLERY_SECTIONS, GALLERY_EXAMPLES, searchExamples } from "../gallery-catalog.js";
import { resolveClosure } from "../../../../bin/herdr-ui.mjs";

test("gallery search finds component names, aliases and multi-word intent", () => {
  assert.ok(searchExamples("TABLE").some(example => example.id === "table"));
  assert.ok(searchExamples("dropdown picker").some(example => example.id === "select"));
  assert.ok(searchExamples("dag").some(example => example.id === "flow"));
  assert.deepEqual(searchExamples("no-component-by-this-name"), []);
  assert.equal(searchExamples("  ").length, GALLERY_EXAMPLES.length);
});

test("each category has copyable examples and valid add commands; snippets have valid module syntax", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-gallery-snippets-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(new Set(GALLERY_EXAMPLES.map(example => example.id)).size, GALLERY_EXAMPLES.length);
  for (const section of GALLERY_SECTIONS) assert.ok(GALLERY_EXAMPLES.some(example => example.section === section.id));
  for (const example of GALLERY_EXAMPLES) {
    assert.ok(resolveClosure([example.tier]).includes(example.tier));
    assert.equal(example.command, `npx herdr-ui add my-mod ${example.tier}`);
    const file = path.join(dir, example.id + ".mjs");
    fs.writeFileSync(file, example.code);
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
    assert.ok(GALLERY_SECTIONS.some(section => section.id === example.section));
  }
});
