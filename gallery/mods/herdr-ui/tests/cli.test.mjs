import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const MOD_ROOT = path.resolve(TEST_DIR, "..");
const REPO_ROOT = path.resolve(MOD_ROOT, "..", "..", "..");
const CLI_PATH = path.join(REPO_ROOT, "bin", "herdr-ui.mjs");
const REGISTRY_UI_DIR = path.join(MOD_ROOT, "ui");

function runHerdrUi(args, options = {}) {
  return execFileSync(process.execPath, [CLI_PATH, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
}

function walkJsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJsFiles(full));
    else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) out.push(full);
  }
  return out;
}

test("herdr-ui list prints all registry components and presets from any cwd or symlink", () => {
  const out = runHerdrUi(["list"], { cwd: os.tmpdir() });
  for (const name of [
    "core",
    "data",
    "forms",
    "sparkline",
    "toasts",
    "table",
    "chart",
    "tabs",
    "command-palette",
    "tree-grid",
    "gantt",
    "timeline-gantt",
    "structured-form",
    "master-detail",
    "comparison",
    "comparison-matrix",
    "charts",
    "flow",
    "artifact",
    "all",
  ]) {
    assert.match(out, new RegExp(`\\b${name}\\b`), `list output should include ${name}`);
  }

  // Verify symlink invocation (as used by `npx herdr-ui` / `node_modules/.bin/herdr-ui`)
  const tmpBinDir = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-ui-bin-"));
  const symlinkPath = path.join(tmpBinDir, "herdr-ui");
  try {
    fs.symlinkSync(CLI_PATH, symlinkPath);
    const symOut = execFileSync(process.execPath, [symlinkPath, "list"], {
      cwd: os.tmpdir(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    assert.match(symOut, /\bcore\b/);
  } finally {
    fs.rmSync(tmpBinDir, { recursive: true, force: true });
  }
});

test("end-to-end init, add, manifest, config stamping, diff, update, and zero ../ imports", async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-ui-cli-test-"));
  const tmpHome = path.join(tmpRoot, "herdr-home");
  const modName = "demo-consumer";
  const modDir = path.join(tmpHome, "mods", modName);
  const uiDir = path.join(modDir, "ui");

  try {
    // 1. herdr-ui init demo-consumer (run from an unrelated working directory)
    const initOut = runHerdrUi(["init", modName, "--home", tmpHome], { cwd: os.tmpdir() });
    assert.match(initOut, /Initialized Herdr UI/);

    assert.ok(fs.existsSync(path.join(uiDir, "config.js")), "config.js created");
    assert.ok(fs.existsSync(path.join(uiDir, "ui-state-model.js")), "ui-state-model.js created");
    assert.ok(fs.existsSync(path.join(uiDir, "lifecycle.js")), "lifecycle.js created");
    assert.ok(fs.existsSync(path.join(uiDir, "core.js")), "core.js created");
    assert.ok(fs.existsSync(path.join(uiDir, "index.js")), "index.js created");
    assert.ok(fs.existsSync(path.join(uiDir, "manifest.json")), "manifest.json created");
    assert.ok(fs.existsSync(path.join(uiDir, "icons", "check.svg")), "base icons copied");

    // Verify stamped config.js runtime values
    const configMod = await import(`${pathToFileURL(path.join(uiDir, "config.js")).href}?t=${Date.now()}`);
    assert.equal(configMod.uiConfig().iconPrefix, `mods/${modName}/ui/icons`);
    assert.equal(configMod.uiConfig().modName, modName);
    assert.equal(configMod.iconPath("check"), `mods/${modName}/ui/icons/check.svg`);

    // Verify initial index.js exports ONLY installed modules
    const initIndex = fs.readFileSync(path.join(uiDir, "index.js"), "utf8");
    assert.match(initIndex, /\.\/config\.js/);
    assert.match(initIndex, /\.\/lifecycle\.js/);
    assert.match(initIndex, /\.\/core\.js/);
    assert.doesNotMatch(initIndex, /\.\/forms\.js/);
    assert.doesNotMatch(initIndex, /\.\/composites\.js/);
    assert.doesNotMatch(initIndex, /\.\/toasts\.js/);

    // Verify initial manifest.json
    const initManifest = JSON.parse(fs.readFileSync(path.join(uiDir, "manifest.json"), "utf8"));
    assert.equal(initManifest.modName, modName);
    assert.equal(initManifest.iconPrefix, `mods/${modName}/ui/icons`);
    assert.deepEqual(initManifest.components, ["core"]);
    assert.match(initManifest.files["core.js"].sha256, /^[a-f0-9]{64}$/);

    // 2. herdr-ui add demo-consumer forms table chart toasts
    const addOut = runHerdrUi(["add", modName, "forms", "table", "chart", "toasts", "--home", tmpHome]);
    assert.match(addOut, /Updated Herdr UI/);

    for (const expectedFile of [
      "forms-model.js",
      "forms.js",
      "sparkline-model.js",
      "sparkline.js",
      "model.js",
      "composites.js",
      "toasts.js",
    ]) {
      assert.ok(fs.existsSync(path.join(uiDir, expectedFile)), `${expectedFile} should be installed`);
    }

    const addedManifest = JSON.parse(fs.readFileSync(path.join(uiDir, "manifest.json"), "utf8"));
    for (const comp of ["core", "forms", "sparkline", "table", "chart", "toasts"]) {
      assert.ok(addedManifest.components.includes(comp), `manifest.components should include ${comp}`);
    }

    const addedIndex = fs.readFileSync(path.join(uiDir, "index.js"), "utf8");
    for (const modFile of [
      "./config.js",
      "./lifecycle.js",
      "./core.js",
      "./forms.js",
      "./sparkline.js",
      "./toasts.js",
      "./composites.js",
      "./model.js",
    ]) {
      assert.ok(addedIndex.includes(modFile), `regenerated index.js should export ${modFile}`);
    }

    // 3. Write minimal demo-consumer/main.js importing from ./ui/index.js
    const consumerMainPath = path.join(modDir, "main.js");
    fs.writeFileSync(
      consumerMainPath,
      [
        'import { View } from "gpui-kit";',
        'import { v_flex } from "gpui-base";',
        'import { UIHost, Card, Button, Badge, DataTableController, TimeSeriesController, ToastCenter } from "./ui/index.js";',
        "",
        "export default class DemoConsumer extends View {",
        "  init(_props, cx) {",
        "    this.ui = new UIHost();",
        "    this.toasts = new ToastCenter(\"demo-consumer\");",
        "    this.table = this.ui.use(new DataTableController(), { id: \"demo\", rows: [], columns: [] }, cx);",
        "    this.chart = this.ui.use(new TimeSeriesController(), { id: \"demo-chart\", data: [], series: [] }, cx);",
        "  }",
        "  render(cx) {",
        '    return v_flex().child(Card("c", { title: "Demo", extra: Badge("OK", { variant: "success" }) }).child(Button("b", { label: "Go" })).child(this.table.render(cx)).child(this.chart.render(cx)));',
        "  }",
        "  close() { this.ui.dispose(); }",
        "}",
        "",
      ].join("\n"),
      "utf8"
    );

    // 4. Verify ZERO ../ imports and ZERO hardcoded sibling-mod asset paths across entire demo-consumer
    const jsFiles = walkJsFiles(modDir);
    assert.ok(jsFiles.length >= 10, "expected consumer main.js + all installed ui modules");
    for (const file of jsFiles) {
      const src = fs.readFileSync(file, "utf8");
      assert.doesNotMatch(src, /from\s+["']\.\.\//, `${path.relative(modDir, file)} must not contain ../ imports`);
      assert.doesNotMatch(src, /import\s*\(\s*["']\.\.\//, `${path.relative(modDir, file)} must not dynamically import ../`);
      assert.doesNotMatch(src, /mods\/workbench-artifacts\//, `${path.relative(modDir, file)} must not hardcode workbench-artifacts paths`);
      assert.doesNotMatch(src, /mods\/workspace-chrome\//, `${path.relative(modDir, file)} must not hardcode workspace-chrome paths`);
      assert.doesNotMatch(src, /workbench-toast/, `${path.relative(modDir, file)} must not hardcode workbench-toast mod id`);
      // Also syntax-check every JS file with node --check
      execFileSync(process.execPath, ["--check", file], { stdio: ["ignore", "pipe", "pipe"] });
    }

    // 5. herdr-ui diff should be 100% clean right after add
    const cleanDiff = JSON.parse(runHerdrUi(["diff", modName, "--home", tmpHome, "--json"]));
    assert.equal(cleanDiff.summary.modified, 0);
    assert.equal(cleanDiff.summary.outdated, 0);
    assert.equal(cleanDiff.summary.missing, 0);
    assert.ok(cleanDiff.summary.clean > 0);

    // 6. Locally modify core.js and create an upstream registry copy with an updated toasts.js
    const corePath = path.join(uiDir, "core.js");
    const localEditMarker = "\n// local customization preserved across updates\n";
    fs.appendFileSync(corePath, localEditMarker, "utf8");

    const tmpRegistry = path.join(tmpRoot, "registry-ui");
    fs.cpSync(REGISTRY_UI_DIR, tmpRegistry, { recursive: true });
    const upstreamUpdateMarker = "\n// upstream registry v2 update\n";
    fs.appendFileSync(path.join(tmpRegistry, "toasts.js"), upstreamUpdateMarker, "utf8");

    // Diff should show core.js = modified, toasts.js = outdated
    const mixedDiff = JSON.parse(
      runHerdrUi(["diff", modName, "--home", tmpHome, "--registry", tmpRegistry, "--json"])
    );
    const statusByFile = Object.fromEntries(mixedDiff.entries.map((e) => [e.file, e.status]));
    assert.equal(statusByFile["core.js"], "modified");
    assert.equal(statusByFile["toasts.js"], "outdated");

    // 7. herdr-ui update should update clean outdated toasts.js while preserving modified core.js
    const updateRes = JSON.parse(
      runHerdrUi(["update", modName, "--home", tmpHome, "--registry", tmpRegistry, "--json"])
    );
    assert.ok(updateRes.updated.includes("toasts.js"), "clean outdated toasts.js should be updated");
    assert.ok(updateRes.skippedModified.includes("core.js"), "locally modified core.js should be preserved");
    assert.ok(fs.readFileSync(path.join(uiDir, "toasts.js"), "utf8").includes(upstreamUpdateMarker));
    assert.ok(fs.readFileSync(corePath, "utf8").includes(localEditMarker));

    // Re-running add without --force must also preserve locally modified core.js
    const addSkipRes = JSON.parse(
      runHerdrUi(["add", modName, "tabs", "--home", tmpHome, "--registry", tmpRegistry, "--json"])
    );
    assert.ok(addSkipRes.skippedModified.includes("core.js"));
    assert.ok(fs.readFileSync(corePath, "utf8").includes(localEditMarker));

    // 8. herdr-ui update --force overwrites locally modified core.js and returns to clean
    const forceRes = JSON.parse(
      runHerdrUi(["update", modName, "--home", tmpHome, "--registry", tmpRegistry, "--force", "--json"])
    );
    assert.ok(forceRes.updated.includes("core.js"));
    assert.ok(!fs.readFileSync(corePath, "utf8").includes(localEditMarker));

    const finalDiff = JSON.parse(
      runHerdrUi(["diff", modName, "--home", tmpHome, "--registry", tmpRegistry, "--json"])
    );
    assert.equal(finalDiff.summary.modified, 0);
    assert.equal(finalDiff.summary.outdated, 0);
    assert.equal(finalDiff.summary.missing, 0);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("herdr-ui skill path and skill print resolve bundled SKILL.md cleanly from any cwd", () => {
  const skillPath = runHerdrUi(["skill", "path"], { cwd: os.tmpdir() }).trim();
  assert.equal(skillPath, path.join(REPO_ROOT, "skills", "herdr-ui", "SKILL.md"));
  assert.ok(fs.existsSync(skillPath), "SKILL.md should exist");

  const skillPathJson = JSON.parse(runHerdrUi(["skill", "path", "--json"], { cwd: os.tmpdir() }));
  assert.equal(skillPathJson.path, skillPath);

  const printed = runHerdrUi(["skill", "print"], { cwd: os.tmpdir() });
  assert.match(printed, /^---\nname:\s*herdr-ui\n/);
  assert.match(printed, /description:/);
  const macHomePrefix = new RegExp(["", "Users", ""].join("/"));
  assert.doesNotMatch(printed, macHomePrefix, "SKILL.md must not contain personal home-directory paths");
});

test("herdr-ui skill install supports --dir, --dry-run, non-destructive skip, --force, and --scope project --agent all", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-ui-skill-test-"));
  const customBaseDir = path.join(tmpRoot, "custom-skills");
  const projectDir = path.join(tmpRoot, "sample-project");
  fs.mkdirSync(projectDir, { recursive: true });

  try {
    // 1. --dry-run plans install without touching disk
    const dryRes = JSON.parse(
      runHerdrUi(["skill", "install", "--dir", customBaseDir, "--dry-run", "--json"], { cwd: os.tmpdir() })
    );
    assert.equal(dryRes.dryRun, true);
    assert.equal(dryRes.planned.length, 1);
    assert.equal(dryRes.planned[0].dest, path.join(customBaseDir, "herdr-ui"));
    assert.equal(fs.existsSync(path.join(customBaseDir, "herdr-ui")), false, "dry-run must not write files");

    // 2. Real install into custom --dir
    const installRes = JSON.parse(
      runHerdrUi(["skill", "install", "--dir", customBaseDir, "--json"], { cwd: os.tmpdir() })
    );
    const destSkillFile = path.join(customBaseDir, "herdr-ui", "SKILL.md");
    assert.equal(installRes.installed.length, 1);
    assert.equal(installRes.installed[0].dest, path.join(customBaseDir, "herdr-ui"));
    assert.ok(fs.existsSync(destSkillFile), "SKILL.md should be installed");

    // 3. Re-running without --force must NOT overwrite existing directory
    const localMarker = "\n<!-- local user customization -->\n";
    fs.appendFileSync(destSkillFile, localMarker, "utf8");
    const skipRes = JSON.parse(
      runHerdrUi(["skill", "install", "--dir", customBaseDir, "--json"], { cwd: os.tmpdir() })
    );
    assert.equal(skipRes.installed.length, 0);
    assert.equal(skipRes.skipped.length, 1);
    assert.ok(fs.readFileSync(destSkillFile, "utf8").includes(localMarker), "existing skill must be preserved without --force");

    // 4. Re-running with --force overwrites existing directory
    const forceRes = JSON.parse(
      runHerdrUi(["skill", "install", "--dir", customBaseDir, "--force", "--json"], { cwd: os.tmpdir() })
    );
    assert.equal(forceRes.installed.length, 1);
    assert.equal(forceRes.installed[0].overwritten, true);
    assert.ok(!fs.readFileSync(destSkillFile, "utf8").includes(localMarker), "--force should overwrite skill");

    // 5. --scope project --agent all installs into all 5 standard project skill dirs
    const allRes = JSON.parse(
      runHerdrUi(["skill", "install", "--scope", "project", "--agent", "all", "--json"], { cwd: projectDir })
    );
    assert.equal(allRes.installed.length, 5);
    for (const rel of [
      ".agents/skills/herdr-ui/SKILL.md",
      ".claude/skills/herdr-ui/SKILL.md",
      ".codex/skills/herdr-ui/SKILL.md",
      ".cursor/skills/herdr-ui/SKILL.md",
      ".gemini/skills/herdr-ui/SKILL.md",
    ]) {
      assert.ok(fs.existsSync(path.join(projectDir, rel)), `Expected ${rel} to exist`);
    }

    // 6. --scope global defaults to ~/.agents/skills/herdr-ui (tested against fake HOME)
    const fakeHome = path.join(tmpRoot, "fake-home");
    fs.mkdirSync(fakeHome, { recursive: true });
    const globalRes = JSON.parse(
      runHerdrUi(["skill", "install", "--json"], {
        cwd: os.tmpdir(),
        env: { ...process.env, HOME: fakeHome },
      })
    );
    assert.equal(globalRes.installed.length, 1);
    assert.equal(globalRes.installed[0].dest, path.join(fakeHome, ".agents", "skills", "herdr-ui"));
    assert.ok(fs.existsSync(path.join(fakeHome, ".agents", "skills", "herdr-ui", "SKILL.md")));

    // 7. Invalid --agent / --scope rejected cleanly
    assert.throws(() => runHerdrUi(["skill", "install", "--agent", "bogus"], { cwd: projectDir }));
    assert.throws(() => runHerdrUi(["skill", "install", "--scope", "bogus"], { cwd: projectDir }));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("Phase 2 CLI tiers: artifact pulls transitive deps, aliases work, and all generates collision-free barrel", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-ui-p2-cli-test-"));
  const tmpHome = path.join(tmpRoot, "herdr-home");

  try {
    // 1. `add artifact` pulls all required transitive dependencies + icons with zero ../ imports
    const artMod = "artifact-consumer";
    const artRes = JSON.parse(
      runHerdrUi(["add", artMod, "artifact", "--home", tmpHome, "--json"], { cwd: os.tmpdir() })
    );
    const artUiDir = path.join(tmpHome, "mods", artMod, "ui");
    for (const comp of [
      "core",
      "data",
      "forms",
      "sparkline",
      "table",
      "chart",
      "tabs",
      "tree-grid",
      "structured-form",
      "master-detail",
      "comparison",
      "charts",
      "flow",
      "artifact",
    ]) {
      assert.ok(artRes.components.includes(comp), `artifact closure should include ${comp}`);
    }
    for (const file of [
      "data-model.js",
      "data.js",
      "tree-grid-model.js",
      "tree-grid.js",
      "structured-form-model.js",
      "structured-form.js",
      "master-detail-model.js",
      "master-detail.js",
      "comparison-matrix-model.js",
      "comparison-matrix.js",
      "charts-model.js",
      "charts.js",
      "flow-model.js",
      "flow.js",
      "artifact-model.js",
      "artifact.js",
      "index.js",
    ]) {
      assert.ok(fs.existsSync(path.join(artUiDir, file)), `Expected ${file} in artifact consumer`);
    }
    assert.ok(fs.existsSync(path.join(artUiDir, "icons", "branch.svg")), "flow branch.svg icon should be copied");

    // 2. Preset aliases `timeline-gantt` and `comparison-matrix` resolve cleanly
    const aliasMod = "alias-consumer";
    const aliasRes = JSON.parse(
      runHerdrUi(["add", aliasMod, "timeline-gantt", "comparison-matrix", "--home", tmpHome, "--json"], {
        cwd: os.tmpdir(),
      })
    );
    assert.ok(aliasRes.components.includes("gantt"), "timeline-gantt alias resolves to gantt");
    assert.ok(aliasRes.components.includes("comparison"), "comparison-matrix alias resolves to comparison");
    const aliasIndex = fs.readFileSync(path.join(tmpHome, "mods", aliasMod, "ui", "index.js"), "utf8");
    assert.match(aliasIndex, /computeBarGeometry as computeTimelineBarGeometry/);
    assert.match(aliasIndex, /ComparisonMatrixController/);

    // 3. `add all` installs every module + all 27 icons with zero ../ imports and valid JS syntax
    const allMod = "all-consumer";
    runHerdrUi(["add", allMod, "all", "--home", tmpHome], { cwd: os.tmpdir() });
    const allUiDir = path.join(tmpHome, "mods", allMod, "ui");
    const iconsCount = fs.readdirSync(path.join(allUiDir, "icons")).filter((f) => f.endsWith(".svg")).length;
    assert.equal(iconsCount, 27, "all preset should copy all 27 SVG icons");

    const allIndex = fs.readFileSync(path.join(allUiDir, "index.js"), "utf8");
    assert.match(allIndex, /computeBarGeometry as computeTimelineBarGeometry/);
    assert.match(allIndex, /clamp as flowClamp/);
    assert.match(allIndex, /ChartController as ChartModelController/);
    assert.match(allIndex, /ArtifactHost/);

    for (const file of walkJsFiles(allUiDir)) {
      const src = fs.readFileSync(file, "utf8");
      assert.doesNotMatch(src, /from\s+["']\.\.\//, `${path.relative(allUiDir, file)} must not import ../`);
      execFileSync(process.execPath, ["--check", file], { stdio: ["ignore", "pipe", "pipe"] });
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
