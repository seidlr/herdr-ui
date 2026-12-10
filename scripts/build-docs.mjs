#!/usr/bin/env node
/**
 * Agent-first static documentation builder for herdr-ui.
 * Pure Node ESM, zero external npm dependencies.
 *
 * Reads canonical repository docs, registry CLI metadata, UI module exports,
 * icons, and companion mod manifests, and emits a GitHub Pages-ready `_site/`
 * bundle containing:
 *   - llms.txt          (llmstxt.org concise agent entrypoint)
 *   - llms-full.txt     (single-fetch concatenated Markdown + component index)
 *   - catalog.json      (machine-readable catalog extracted dynamically from code)
 *   - SKILL.md          (Agent Skills definition, when skills/herdr-ui/SKILL.md exists)
 *   - README.md, RECIPE.md, ROADMAP.md, ARCHITECTURE.md, SCHEMA.md (+ docs/ mirrors)
 *   - index.html        (fast static landing page + interactive catalog explorer)
 *   - architecture.html, schema.html, recipes.html, roadmap.html
 *   - .nojekyll
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BARREL_MODULES,
  BASE_ICONS,
  REGISTRY,
  listRegistryIcons,
} from "../bin/herdr-ui.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, "..");
const OUT_DIR = path.join(ROOT_DIR, "_site");
const UI_DIR = path.join(ROOT_DIR, "mods", "herdr-ui", "ui");
const MAIN_MOD_DIR = path.join(ROOT_DIR, "mods", "herdr-ui");
const TOAST_MOD_DIR = path.join(ROOT_DIR, "mods", "herdr-ui-toast");
const ASSETS_SRC_DIR = path.join(ROOT_DIR, "docs", "assets");
const SKILL_SRC_REL = "skills/herdr-ui/SKILL.md";
const IMAGE_EXT_RE = /\.(gif|png|jpe?g|webp|ico)$/i;

const SITE_URL = (process.env.SITE_URL || "").trim().replace(/\/+$/, "");

const CANONICAL_DOCS = [
  {
    key: "readme",
    title: "README",
    src: "README.md",
    rawOut: "README.md",
    htmlOut: "index.html",
    summary: "Project overview, installation, CLI quickstart, and component catalog.",
  },
  {
    key: "recipes",
    title: "Recipes",
    src: "RECIPE.md",
    rawOut: "RECIPE.md",
    htmlOut: "recipes.html",
    summary: "Copy-paste native GPUI usage recipes for every component tier and CLI sync workflow.",
  },
  {
    key: "architecture",
    title: "Architecture",
    src: "docs/ARCHITECTURE.md",
    rawOut: "ARCHITECTURE.md",
    mirrorOut: "docs/ARCHITECTURE.md",
    htmlOut: "architecture.html",
    summary: "Herdr mod sandbox rules, theme() contract, responsive 340-900px layout, Widget API & workbench.ui.* state exposure, and toast transport.",
  },
  {
    key: "schema",
    title: "Artifact Schema",
    src: "docs/SCHEMA.md",
    rawOut: "SCHEMA.md",
    mirrorOut: "docs/SCHEMA.md",
    htmlOut: "schema.html",
    summary: "Allowlisted declarative Interactive Artifact & Dashboard JSON schema, validator contract, safe fallbacks, and cross-block link bus.",
  },
  {
    key: "roadmap",
    title: "Roadmap",
    src: "ROADMAP.md",
    rawOut: "ROADMAP.md",
    htmlOut: "roadmap.html",
    summary: "Cross-cutting infrastructure, P0 declarative artifacts, P1 widgets & shared chart engine, and P2 flow/graph upgrades.",
  },
];

const HERDR_CONSTRAINTS = [
  "Pure native GPUI (`gpui-kit` + `herdr`) — zero HTML, CSS, React, DOM, or webview.",
  "Zero runtime npm dependencies — pure ES modules runnable directly in Herdr and tested with `node --test`.",
  "No cross-mod `../` imports — install components into your mod's `ui/` directory via `herdr-ui init` / `herdr-ui add` (rewrites `mods/<mod>/ui/icons` automatically).",
  "Theme tokens only — read colors via `theme()` on every render so light and dark themes stay consistent.",
  "Responsive right-panel design — support 340–900 logical px widths cleanly without hardcoded viewport assumptions.",
  "Opt-in UI state exposure — use `scopeUI()` / `UIHost` to publish inspectable state under `workbench.ui.<scope>`.",
  "Multi-instance controller safety — pass distinct `id` options when mounting multiple instances of stateful controllers.",
  "Check-mode safety — guard side-effecting overlays and notifications with `checking()` so `herdr-app check` stays clean.",
];

// ---------------------------------------------------------------------------
// File Helpers
// ---------------------------------------------------------------------------

function readText(relPath) {
  const full = path.join(ROOT_DIR, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Required source file missing: ${relPath}`);
  }
  return fs.readFileSync(full, "utf8");
}

function readJson(relPath) {
  return JSON.parse(readText(relPath));
}

function writeOut(relPath, content) {
  const dest = path.join(OUT_DIR, relPath);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content, "utf8");
}

function resolveEndpointUrl(relPath) {
  const clean = relPath.replace(/^\.?\//, "");
  return SITE_URL ? `${SITE_URL}/${clean}` : `./${clean}`;
}

// ---------------------------------------------------------------------------
// Dynamic Code & Doc Extractors
// ---------------------------------------------------------------------------

function cleanJsDoc(rawComment) {
  if (!rawComment) return "";
  const lines = rawComment
    .replace(/^\/\*\*/, "")
    .replace(/\*\/$/, "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\*\s?/, "").trim())
    .filter((line) => line && !line.startsWith("@"));
  if (!lines.length) return "";
  return lines.join(" ").replace(/\s+/g, " ").trim();
}

function findPrecedingJsDoc(source, matchIndex) {
  const before = source.slice(0, matchIndex).trimEnd();
  if (!before.endsWith("*/")) return "";
  const start = before.lastIndexOf("/**");
  if (start === -1) return "";
  const end = before.indexOf("*/", start + 3);
  if (end !== before.length - 2) return "";
  return cleanJsDoc(before.slice(start));
}

function classifyExportKind(keyword, name, extendsClause, rhs) {
  if (keyword === "class") {
    if (extendsClause && /\bView\b/.test(extendsClause)) return "view";
    if (/Controller$|Center$|Host$|Bus$|Store$|^UIHost$/.test(name)) return "controller";
    return "class";
  }
  if (keyword === "function") return "function";
  if (keyword === "const" || keyword === "let") {
    if (rhs && /^[A-Za-z_$][A-Za-z0-9_$]*\s*;?$/.test(rhs.trim())) return "alias";
    return "const";
  }
  return keyword;
}

function parseNamedSpecifiers(block) {
  return block
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const asMatch = part.match(/^([A-Za-z_$][A-Za-z0-9_$]*)\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/);
      return {
        localName: asMatch ? asMatch[1] : part,
        exportName: asMatch ? asMatch[2] : part,
      };
    });
}

function extractModuleMetadata(fileName) {
  const fullPath = path.join(UI_DIR, fileName);
  const source = fs.readFileSync(fullPath, "utf8");

  const hostImports = new Set();
  const localImports = new Set();
  const localImportBindings = new Map();
  const importRe = /^import\s+([\s\S]*?)\s+from\s+["']([^"']+)["'];?/gm;
  let m;
  while ((m = importRe.exec(source)) !== null) {
    const clause = m[1].trim();
    const spec = m[2];
    if (spec.startsWith(".")) {
      localImports.add(spec);
      const fromFile = spec.replace(/^\.\//, "");
      const namedMatch = clause.match(/\{([\s\S]*?)\}/);
      if (namedMatch) {
        for (const { localName, exportName } of parseNamedSpecifiers(namedMatch[1])) {
          localImportBindings.set(exportName, { file: fromFile, importedName: localName });
        }
      }
      const defMatch = clause.match(/^([A-Za-z_$][A-Za-z0-9_$]*)(?:\s*,|$)/);
      if (defMatch && defMatch[1] !== "type") {
        localImportBindings.set(defMatch[1], { file: fromFile, importedName: "default" });
      }
    } else {
      hostImports.add(spec);
    }
  }

  const exportsMap = new Map();
  const starReExports = [];
  const addExport = (entry) => {
    const existing = exportsMap.get(entry.name);
    if (!existing) {
      exportsMap.set(entry.name, entry);
      return;
    }
    if (existing.kind === "re-export" && entry.kind !== "re-export") {
      exportsMap.set(entry.name, {
        ...entry,
        isDefault: Boolean(entry.isDefault || existing.isDefault),
        isNamed: Boolean(entry.isNamed || existing.isNamed),
      });
      return;
    }
    if (entry.isDefault) existing.isDefault = true;
    if (entry.isNamed) existing.isNamed = true;
  };

  // export [default] class Name [extends Base]
  const classRe = /^export\s+(default\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)(?:\s+extends\s+([A-Za-z_$][A-Za-z0-9_$.]*))?/gm;
  while ((m = classRe.exec(source)) !== null) {
    const isDefault = Boolean(m[1]);
    const name = m[2];
    const ext = m[3] || "";
    addExport({
      name,
      kind: classifyExportKind("class", name, ext, ""),
      isDefault,
      isNamed: !isDefault,
      signature: ext ? `class ${name} extends ${ext}` : `class ${name}`,
      summary: findPrecedingJsDoc(source, m.index),
    });
  }

  // export [default] [async] function Name(...)
  const fnRe = /^export\s+(default\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(([^)]*)\)/gm;
  while ((m = fnRe.exec(source)) !== null) {
    const isDefault = Boolean(m[1]);
    const name = m[2];
    const params = m[3].replace(/\s+/g, " ").trim();
    const shortParams = params.length > 72 ? `${params.slice(0, 69)}...` : params;
    addExport({
      name,
      kind: "function",
      isDefault,
      isNamed: !isDefault,
      signature: `${name}(${shortParams})`,
      summary: findPrecedingJsDoc(source, m.index),
    });
  }

  // export const|let Name = ...
  const constRe = /^export\s+(const|let)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*([^\n]+)/gm;
  while ((m = constRe.exec(source)) !== null) {
    const keyword = m[1];
    const name = m[2];
    const rhs = m[3].trim();
    const kind = classifyExportKind(keyword, name, "", rhs);
    const isArrowFn = /^(\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*=>/.test(rhs);
    addExport({
      name,
      kind: isArrowFn ? "function" : kind,
      isDefault: false,
      isNamed: true,
      signature: kind === "alias" ? `${name} = ${rhs.replace(/;$/, "")}` : `${keyword} ${name}`,
      summary: findPrecedingJsDoc(source, m.index) || (kind === "alias" ? `Alias for ${rhs.replace(/;$/, "")}.` : ""),
    });
  }

  // export * from "./file.js"
  const starRe = /^export\s+\*\s+from\s+["']\.\/([^"']+)["'];?/gm;
  while ((m = starRe.exec(source)) !== null) {
    starReExports.push(m[1]);
  }

  // export { a, b as c } [from "./file.js"]
  const namedBlockRe = /^export\s*\{([\s\S]*?)\}(?:\s*from\s*["']([^"']+)["'])?\s*;?/gm;
  while ((m = namedBlockRe.exec(source)) !== null) {
    const fromSpec = m[2] || null;
    for (const { localName, exportName } of parseNamedSpecifiers(m[1])) {
      const boundImport = !fromSpec ? localImportBindings.get(localName) : null;
      const targetFile = fromSpec ? fromSpec.replace(/^\.\//, "") : boundImport?.file || null;
      const targetName = fromSpec ? localName : boundImport?.importedName || localName;
      addExport({
        name: exportName,
        kind: "re-export",
        isDefault: exportName === "default",
        isNamed: exportName !== "default",
        reExportedFrom: targetFile ? `./${targetFile}` : null,
        reExportSourceFile: targetFile,
        reExportSourceName: targetName,
        signature: targetFile ? `re-export from ./${targetFile}` : `export { ${exportName} }`,
        summary: "",
      });
    }
  }

  // export default Identifier;
  const defaultIdentRe = /^export\s+default\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*;/gm;
  while ((m = defaultIdentRe.exec(source)) !== null) {
    const name = m[1];
    const existing = exportsMap.get(name);
    if (existing) {
      existing.isDefault = true;
    } else {
      addExport({
        name,
        kind: "default",
        isDefault: true,
        isNamed: false,
        signature: `default ${name}`,
        summary: findPrecedingJsDoc(source, m.index),
      });
    }
  }

  return {
    file: fileName,
    hostImports: [...hostImports].sort(),
    localImports: [...localImports].sort(),
    starReExports,
    exports: [...exportsMap.values()],
  };
}

function parseBarrelIndex() {
  const source = fs.readFileSync(path.join(UI_DIR, "index.js"), "utf8");
  const entries = [];
  const stmtRe = /^export\s+(?:\*\s+from\s+["']\.\/([^"']+)["']|\{([\s\S]*?)\}\s*from\s+["']\.\/([^"']+)["'])\s*;?/gm;

  let m;
  while ((m = stmtRe.exec(source)) !== null) {
    if (m[1]) {
      entries.push({ type: "star", file: m[1] });
    } else if (m[2] && m[3]) {
      entries.push({
        type: "named",
        file: m[3],
        specifiers: parseNamedSpecifiers(m[2]),
      });
    }
  }
  return entries;
}

function extractChartTypes() {
  const full = path.join(UI_DIR, "charts-model.js");
  if (!fs.existsSync(full)) return [];
  const src = fs.readFileSync(full, "utf8");
  const match = src.match(/CHART_TYPES\s*=\s*(?:Object\.freeze\s*\(\s*)?\[([^\]]+)\]/);
  if (!match) return [];
  return [...match[1].matchAll(/["']([^"']+)["']/g)].map((m) => m[1]);
}

function extractSparklineTypes() {
  const full = path.join(UI_DIR, "sparkline-model.js");
  if (!fs.existsSync(full)) return [];
  const src = fs.readFileSync(full, "utf8");
  const match = src.match(/SPARKLINE_TYPES\s*=\s*\[([^\]]+)\]/);
  if (!match) return [];
  return [...match[1].matchAll(/["']([^"']+)["']/g)].map((m) => m[1]);
}

function extractUiStatePrefix() {
  const full = path.join(UI_DIR, "ui-state-model.js");
  if (!fs.existsSync(full)) return "workbench.ui.";
  const src = fs.readFileSync(full, "utf8");
  const match = src.match(/UI_STATE_PREFIX\s*=\s*["']([^"']+)["']/);
  return match ? match[1] : "workbench.ui.";
}

function extractCliMetadata(pkg) {
  const src = readText("bin/herdr-ui.mjs");
  const usageMatch = src.match(/Usage:\n([\s\S]*?)\n\nOptions:\n((?:\\`|[^`])*)/);
  const commandLines = usageMatch
    ? usageMatch[1]
        .replace(/\\`/g, "`")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
    : [];
  const optionLines = usageMatch
    ? usageMatch[2]
        .replace(/\\`/g, "`")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
    : [];

  const descriptions = {
    install: "Install and validate the native 6-tab gallery, companion toast renderer, and launcher, then open it on the right in Herdr Desktop.",
    open: "Reveal the installed native component gallery in Herdr Desktop and wait for a live render acknowledgement.",
    remove: "Restore original files/layout and remove the managed gallery (retaining consumer mods and skills).",
    list: "List all registry components, dependencies, and presets (supports --json).",
    init: "Initialize ui/ in a target Herdr mod with core primitives, icons, config.js, index.js, and manifest.json.",
    add: "Install one or more registry components (plus transitive deps and icons) into a target mod.",
    diff: "Compare installed ui/ files against the registry using SHA-256 hashes (clean, modified, outdated, missing).",
    update: "Update the installed gallery (no args) or refresh clean outdated component files in a target mod while preserving local edits.",
    "skill install": "Install the standalone herdr-ui Agent Skill into ~/.agents/skills (or claude/codex/cursor/gemini/all, global or project scope).",
    "skill print": "Print the bundled skills/herdr-ui/SKILL.md to stdout.",
    "skill path": "Print the resolved path to the bundled skills/herdr-ui/SKILL.md file.",
  };

  const commands = commandLines.map((line) => {
    const [rawUsage, inlineDesc = ""] = line.split(/\s{2,}/, 2);
    const usage = rawUsage.replace(/\s+/g, " ").trim();
    const parts = usage.split(" ");
    const name = parts[1] === "skill" && parts[2] ? `${parts[1]} ${parts[2]}` : parts[1] || "";
    const description =
      name === "update" && parts.length === 2
        ? "Update the installed gallery in Herdr Desktop while preserving local edits."
        : name === "update" && parts.length > 2
          ? "Refresh clean outdated component files in a target mod while preserving local edits."
          : descriptions[name] || inlineDesc.trim();
    return {
      name,
      usage,
      description,
    };
  });

  const options = optionLines.map((line) => {
    const m = line.match(/^(\S+(?:\s+<[^>]+>|,\s+-\S+)?)\s{2,}(.+)$/);
    return m
      ? { flag: m[1].trim(), description: m[2].trim() }
      : { flag: line, description: "" };
  });

  return {
    binary: Object.keys(pkg.bin || {})[0] || "herdr-ui",
    entrypoint: Object.values(pkg.bin || {})[0] || "./bin/herdr-ui.mjs",
    commands,
    options,
  };
}

function extractShowcaseAssets() {
  if (!fs.existsSync(ASSETS_SRC_DIR)) return null;
  const labels = {
    "showcase.gif": { label: "Animated Tour (6 tabs)", role: "animated-showcase" },
    "showcase.png": { label: "Primitives", role: "hero-screenshot" },
    "tab-forms.png": { label: "Forms & Overlays", role: "tab-screenshot" },
    "tab-data.png": { label: "Data & Charts", role: "tab-screenshot" },
    "tab-widgets.png": { label: "P1 Widgets", role: "tab-screenshot" },
    "tab-flow.png": { label: "Flow & Artifacts", role: "tab-screenshot" },
    "tab-quickstart.png": { label: "Quick Start", role: "tab-screenshot" },
  };
  const preferredOrder = Object.keys(labels);
  const files = fs
    .readdirSync(ASSETS_SRC_DIR)
    .filter((f) => IMAGE_EXT_RE.test(f))
    .sort((a, b) => {
      const ia = preferredOrder.indexOf(a);
      const ib = preferredOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  if (!files.length) return null;

  const assets = files.map((file) => {
    const relPath = `docs/assets/${file}`;
    const stat = fs.statSync(path.join(ASSETS_SRC_DIR, file));
    const ext = path.extname(file).slice(1).toLowerCase();
    const meta = labels[file] || { label: file.replace(/\.[^.]+$/, ""), role: "asset" };
    return {
      file,
      path: relPath,
      url: resolveEndpointUrl(relPath),
      mediaType: ext === "gif" ? "image/gif" : ext === "png" ? "image/png" : `image/${ext}`,
      bytes: stat.size,
      label: meta.label,
      role: meta.role,
    };
  });

  const gif = assets.find((a) => a.file === "showcase.gif") || null;
  const hero = assets.find((a) => a.file === "showcase.png") || null;
  return {
    demoCommand: "npx herdr-ui install",
    gif: gif ? gif.path : null,
    gifUrl: gif ? gif.url : null,
    hero: hero ? hero.path : null,
    heroUrl: hero ? hero.url : null,
    assets,
  };
}

function extractToastModMetadata() {
  const manifest = readJson("mods/herdr-ui-toast/mod.json");
  const icons = fs
    .readdirSync(TOAST_MOD_DIR)
    .filter((f) => f.endsWith(".svg"))
    .sort();
  const toastsSrc = fs.readFileSync(path.join(UI_DIR, "toasts.js"), "utf8");
  const modMatch = toastsSrc.match(/config\.mod\s*\?\?\s*["']([^"']+)["']/);
  const defaultModId = modMatch ? modMatch[1] : "herdr-ui-toast";
  return {
    id: defaultModId,
    path: "mods/herdr-ui-toast",
    manifest,
    icons,
    transports: ["createToastTransport", "createWorkbenchToastTransport", "ToastCenter"],
    summary:
      "Companion native GPUI notification renderer for timed notify() toasts and persistent (timeout: null) overlays.",
  };
}

function extractSchemaMetadata(schemaMarkdown) {
  const versionMatch = schemaMarkdown.match(/schema_version:\s*(\d+)/);
  const schemaVersion = versionMatch ? Number(versionMatch[1]) : 1;

  const blockTypes = [];
  const blockHeadingRe = /^###\s+\d+\.\d+\s+`([a-z0-9_]+)`\s*\n+([^\n]+)/gm;
  let m;
  while ((m = blockHeadingRe.exec(schemaMarkdown)) !== null) {
    blockTypes.push({
      type: m[1],
      summary: m[2].replace(/\s+/g, " ").trim(),
    });
  }

  return {
    schemaVersion,
    allowlistedBlockCount: blockTypes.length,
    blockTypes,
    specPath: "SCHEMA.md",
    htmlPath: "schema.html",
  };
}

function extractSkillMetadata(skillMarkdown) {
  if (!skillMarkdown) return null;
  const fmMatch = skillMarkdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  let name = "herdr-ui";
  let description = "";
  if (fmMatch) {
    const nameMatch = fmMatch[1].match(/^name:\s*(.+)$/m);
    const descMatch = fmMatch[1].match(/^description:\s*(.+)$/m);
    if (nameMatch) name = nameMatch[1].trim().replace(/^["']|["']$/g, "");
    if (descMatch) description = descMatch[1].trim().replace(/^["']|["']$/g, "");
  }
  return {
    name,
    description,
    sourcePath: SKILL_SRC_REL,
    path: "SKILL.md",
    url: resolveEndpointUrl("SKILL.md"),
    installCommands: [
      "npx skills add seidlr/herdr-ui",
      "npx herdr-ui skill install",
      "npx herdr-ui skill install --agent all --scope global",
    ],
  };
}

function buildCatalog(pkg, docsContent, skillMarkdown) {
  const uiFiles = fs
    .readdirSync(UI_DIR)
    .filter((f) => f.endsWith(".js") && f !== "index.js")
    .sort();

  const modulesByFile = new Map();
  for (const file of uiFiles) {
    modulesByFile.set(file, extractModuleMetadata(file));
  }

  // Resolve transitive `export *` and re-exported summaries/kinds from exact sibling files
  function resolveExportTarget(fileName, symbolName, visited = new Set()) {
    const key = `${fileName}:${symbolName}`;
    if (visited.has(key)) return null;
    visited.add(key);
    const mod = modulesByFile.get(fileName);
    if (!mod) return null;

    if (symbolName === "default") {
      const def = mod.exports.find((e) => e.isDefault);
      if (def) return { entry: def, sourceFile: fileName };
      return null;
    }

    const direct = mod.exports.find((e) => e.name === symbolName && e.isNamed);
    if (direct) {
      if (direct.kind === "re-export" && direct.reExportSourceFile) {
        const resolved = resolveExportTarget(
          direct.reExportSourceFile,
          direct.reExportSourceName || direct.name,
          visited
        );
        if (resolved) return resolved;
      }
      const sourceFile = direct.reExportedFrom
        ? direct.reExportedFrom.replace(/^\.\//, "")
        : fileName;
      return { entry: direct, sourceFile };
    }

    for (const starFile of mod.starReExports || []) {
      const resolved = resolveExportTarget(starFile, symbolName, visited);
      if (resolved) return resolved;
    }
    return null;
  }

  for (const mod of modulesByFile.values()) {
    // Expand any `export * from "./sibling.js"` inside a module
    const existingNames = new Set(mod.exports.map((e) => e.name));
    for (const starFile of mod.starReExports || []) {
      const targetMod = modulesByFile.get(starFile);
      if (!targetMod) continue;
      for (const exp of targetMod.exports) {
        if (!exp.isNamed || existingNames.has(exp.name)) continue;
        existingNames.add(exp.name);
        mod.exports.push({
          ...exp,
          isDefault: false,
          reExportedFrom: `./${starFile}`,
          reExportSourceFile: starFile,
          reExportSourceName: exp.name,
        });
      }
    }

    for (const exp of mod.exports) {
      if (exp.kind !== "re-export") continue;
      let resolved = null;
      if (exp.reExportSourceFile) {
        resolved = resolveExportTarget(exp.reExportSourceFile, exp.reExportSourceName || exp.name);
      }
      if (!resolved) {
        for (const candidate of modulesByFile.values()) {
          if (candidate.file === mod.file) continue;
          const match = candidate.exports.find((e) => e.name === exp.name && e.kind !== "re-export");
          if (match) {
            resolved = { entry: match, sourceFile: candidate.file };
            break;
          }
        }
      }
      if (resolved) {
        exp.kind = resolved.entry.kind;
        exp.signature = resolved.entry.signature;
        exp.summary = resolved.entry.summary;
        exp.reExportedFrom = `./${resolved.sourceFile}`;
      }
    }
  }

  const barrelEntries = parseBarrelIndex();
  const barrelFileSet = new Set(barrelEntries.map((b) => b.file));

  // Map each file to the non-preset REGISTRY components that install it
  const fileToRegistry = new Map();
  for (const [compName, entry] of Object.entries(REGISTRY)) {
    if (entry.preset) continue;
    for (const file of entry.files) {
      if (!fileToRegistry.has(file)) fileToRegistry.set(file, []);
      fileToRegistry.get(file).push(compName);
    }
  }

  // Flatten barrel exports in exact canonical order (including `as` aliases & multi-file re-exports)
  const barrelExportsMap = new Map();
  for (const b of barrelEntries) {
    const mod = modulesByFile.get(b.file);
    if (!mod) continue;
    if (b.type === "star") {
      for (const exp of mod.exports) {
        if (!exp.isNamed) continue;
        if (!barrelExportsMap.has(exp.name)) {
          const item = {
            name: exp.name,
            kind: exp.kind,
            module: b.file,
            registryComponents: fileToRegistry.get(b.file) || [],
            signature: exp.signature,
            summary: exp.summary,
          };
          if (exp.reExportedFrom && exp.reExportedFrom !== `./${b.file}`) {
            item.sourceModule = exp.reExportedFrom.replace(/^\.\//, "");
          }
          barrelExportsMap.set(exp.name, item);
        }
      }
    } else if (b.type === "named") {
      for (const { localName, exportName } of b.specifiers) {
        if (barrelExportsMap.has(exportName)) continue;
        const resolved = resolveExportTarget(b.file, localName);
        const match = resolved?.entry || null;
        const sourceFile = resolved?.sourceFile || b.file;
        const isAlias = localName !== exportName && localName !== "default";
        const item = {
          name: exportName,
          kind: match ? match.kind : localName === "default" ? "view" : "const",
          module: b.file,
          registryComponents: fileToRegistry.get(b.file) || fileToRegistry.get(sourceFile) || [],
          signature: match ? match.signature : `${exportName}`,
          summary:
            (match && match.summary) ||
            (isAlias ? `Aliased export of ${localName} from ${sourceFile}.` : ""),
        };
        if (isAlias) item.aliasOf = localName;
        if (sourceFile !== b.file) item.sourceModule = sourceFile;
        barrelExportsMap.set(exportName, item);
      }
    }
  }

  const barrelExports = [...barrelExportsMap.values()];
  const allIcons = listRegistryIcons(UI_DIR);

  // Build registry component cards dynamically from REGISTRY
  const registry = {};
  for (const [name, entry] of Object.entries(REGISTRY)) {
    const isAlias = Boolean(entry.preset && entry.files.length === 0 && entry.deps.length === 1);
    const aliasFor = isAlias ? entry.deps[0] : null;
    const effectiveFiles = isAlias && REGISTRY[aliasFor] ? REGISTRY[aliasFor].files : entry.files;
    const effectiveIconList = isAlias && REGISTRY[aliasFor] ? REGISTRY[aliasFor].icons : entry.icons;
    const resolvedIcons = effectiveIconList.includes("*")
      ? allIcons
      : effectiveIconList.filter((i) => allIcons.includes(i));
    const fileExports = barrelExports
      .filter((e) => effectiveFiles.includes(e.module) || (e.sourceModule && effectiveFiles.includes(e.sourceModule)))
      .map((e) => e.name);

    // Highlight primary exports if multiple registry components share a file (composites.js) or tier has many helpers
    const mentionedInDesc = fileExports.filter((sym) => {
      if (entry.description.includes(sym)) return true;
      const controllerMatch = entry.description.match(/([A-Z][A-Za-z0-9]+)Controller/g) || [];
      return controllerMatch.some((ctrl) => {
        const stem = ctrl.replace(/Controller$/, "");
        return sym === stem || sym === `${stem}Chart`;
      });
    });

    registry[name] = {
      name,
      description: entry.description,
      preset: Boolean(entry.preset),
      ...(aliasFor ? { aliasFor } : {}),
      deps: entry.deps,
      files: entry.files,
      iconCount: resolvedIcons.length,
      icons: resolvedIcons,
      primaryExports: mentionedInDesc.length ? mentionedInDesc : fileExports,
      exports: fileExports,
      installCommand: entry.preset
        ? `npx herdr-ui add <mod-name> ${name}`
        : name === "core"
          ? "npx herdr-ui init <mod-name>"
          : `npx herdr-ui add <mod-name> ${name}`,
    };
  }

  const modules = uiFiles.map((file) => {
    const mod = modulesByFile.get(file);
    return {
      file: mod.file,
      barrelExported: barrelFileSet.has(file),
      registryComponents: fileToRegistry.get(file) || [],
      hostImports: mod.hostImports,
      localImports: mod.localImports,
      exportCount: mod.exports.length,
      exports: mod.exports.map(({ reExportSourceFile, reExportSourceName, ...clean }) => clean),
    };
  });

  const mainModManifest = readJson("mods/herdr-ui/mod.json");
  const toastMod = extractToastModMetadata();
  const schema = extractSchemaMetadata(docsContent.schema);
  const skill = extractSkillMetadata(skillMarkdown);
  const showcase = extractShowcaseAssets();

  const endpoints = [
    {
      path: "llms.txt",
      url: resolveEndpointUrl("llms.txt"),
      mediaType: "text/markdown",
      role: "agent-entrypoint",
      title: "llms.txt (Concise Agent Index)",
    },
    {
      path: "llms-full.txt",
      url: resolveEndpointUrl("llms-full.txt"),
      mediaType: "text/markdown",
      role: "agent-bundle",
      title: "llms-full.txt (Single-Fetch Complete Docs)",
    },
    {
      path: "catalog.json",
      url: resolveEndpointUrl("catalog.json"),
      mediaType: "application/json",
      role: "machine-catalog",
      title: "catalog.json (Dynamic Code & Schema Catalog)",
    },
    ...(skill
      ? [
          {
            path: "SKILL.md",
            url: resolveEndpointUrl("SKILL.md"),
            mediaType: "text/markdown",
            role: "agent-skill",
            title: "SKILL.md (Installable Agent Skill)",
            summary: skill.description,
          },
        ]
      : []),
    ...(showcase?.gif
      ? [
          {
            path: showcase.gif,
            url: showcase.gifUrl,
            mediaType: "image/gif",
            role: "showcase-gif",
            title: "Live Native GPUI Showcase (Animated GIF)",
          },
        ]
      : []),
    ...(showcase?.hero
      ? [
          {
            path: showcase.hero,
            url: showcase.heroUrl,
            mediaType: "image/png",
            role: "showcase-hero",
            title: "Live Native GPUI Showcase (Hero PNG)",
          },
        ]
      : []),
    ...CANONICAL_DOCS.map((doc) => ({
      path: doc.rawOut,
      url: resolveEndpointUrl(doc.rawOut),
      htmlPath: doc.htmlOut,
      htmlUrl: resolveEndpointUrl(doc.htmlOut),
      mediaType: "text/markdown",
      role: "canonical-doc",
      title: doc.title,
      summary: doc.summary,
    })),
  ];

  return {
    schemaVersion: 1,
    package: {
      name: pkg.name,
      version: pkg.version,
      description: pkg.description,
      license: pkg.license,
      type: pkg.type,
      zeroRuntimeDependencies: true,
    },
    siteUrl: SITE_URL || null,
    constraints: HERDR_CONSTRAINTS,
    uiStatePrefix: extractUiStatePrefix(),
    sparklineTypes: extractSparklineTypes(),
    chartTypes: extractChartTypes(),
    cli: extractCliMetadata(pkg),
    registry,
    modules,
    barrelOrder: BARREL_MODULES.map((m) => m.file),
    barrelExports,
    icons: {
      count: allIcons.length,
      baseCount: BASE_ICONS.length,
      baseIcons: BASE_ICONS,
      all: allIcons,
    },
    mods: {
      "herdr-ui": {
        id: "herdr-ui",
        path: "mods/herdr-ui",
        manifest: mainModManifest,
        summary: "Standalone native GPUI component showcase and registry source mod.",
      },
      "herdr-ui-toast": toastMod,
    },
    skill,
    showcase,
    schema,
    endpoints,
  };
}

// ---------------------------------------------------------------------------
// llms.txt & llms-full.txt Generators
// ---------------------------------------------------------------------------

function buildLlmsTxt(catalog) {
  const lines = [
    `# ${catalog.package.name}`,
    "",
    `> ${catalog.package.description}. Pure native GPUI (\`gpui-kit\` + \`herdr\`), zero HTML/CSS/React/webview, zero runtime npm dependencies.`,
    "",
    "## Runtime Constraints (Read Before Writing Code)",
    ...catalog.constraints.map((c) => `- ${c}`),
    ...(catalog.skill
      ? [
          "",
          "## Install the Agent Skill",
          `- Universal Agent Skills CLI: \`npx skills add seidlr/herdr-ui\``,
          `- Built-in zero-dep installer: \`npx herdr-ui skill install\` (supports \`--agent agents|claude|codex|cursor|gemini|all\` and \`--scope global|project\`)`,
          `- Raw skill file: [SKILL.md](${resolveEndpointUrl("SKILL.md")})`,
        ]
      : []),
    "",
    "## Quick CLI Commands",
    ...catalog.cli.commands.map((cmd) => `- \`${cmd.usage}\` — ${cmd.description}`),
    "",
    "## Agent & Documentation Endpoints",
    ...(catalog.skill
      ? [
          `- [SKILL.md](${resolveEndpointUrl("SKILL.md")}): Standalone Agent Skill definition (installable via \`npx skills add seidlr/herdr-ui\` or \`npx herdr-ui skill install\`)`,
        ]
      : []),
    `- [llms-full.txt](${resolveEndpointUrl("llms-full.txt")}): Single-fetch concatenated bundle of all core docs + dynamically extracted component index`,
    `- [catalog.json](${resolveEndpointUrl("catalog.json")}): Machine-readable JSON catalog of registry packages, ${catalog.barrelExports.length} exports, ${catalog.icons.count} SVG icons, CLI commands, companion toast mod, and ${catalog.schema.allowlistedBlockCount} declarative schema block types`,
    ...CANONICAL_DOCS.map(
      (doc) => `- [${doc.title} (${doc.rawOut})](${resolveEndpointUrl(doc.rawOut)}): ${doc.summary}`
    ),
    "",
    "## Registry Components",
  ];

  for (const comp of Object.values(catalog.registry)) {
    const depNote = comp.aliasFor
      ? `[alias -> ${comp.aliasFor}]`
      : comp.preset
        ? "[preset]"
        : comp.deps.length
          ? `(deps: ${comp.deps.join(", ")})`
          : "(base)";
    const exportsNote =
      !comp.preset && comp.primaryExports.length
        ? ` Exports: \`${comp.primaryExports.slice(0, 12).join("`, `")}\`${comp.primaryExports.length > 12 ? ` (+${comp.primaryExports.length - 12} more)` : ""}.`
        : "";
    lines.push(`- \`${comp.name}\` ${depNote}: ${comp.description}.${exportsNote}`);
  }

  lines.push(
    "",
    "## Companion Mod",
    `- \`mods/herdr-ui-toast\`: ${catalog.mods["herdr-ui-toast"].summary} Transports: \`${catalog.mods["herdr-ui-toast"].transports.join("`, `")}\`.`,
    "",
    "## Declarative Artifact Schema",
    `- \`schema_version: ${catalog.schema.schemaVersion}\` (${catalog.schema.allowlistedBlockCount} allowlisted block types): \`${catalog.schema.blockTypes.map((b) => b.type).join("`, `")}\`.`,
    ""
  );

  return lines.join("\n");
}

function buildLlmsFullTxt(catalog, docsContent, toastReadme, skillMarkdown) {
  const sections = [];

  sections.push(
    [
      `# ${catalog.package.name} — Full Agent Documentation Bundle`,
      "",
      `> Version ${catalog.package.version} | License: ${catalog.package.license} | Zero runtime dependencies | Pure native GPUI (\`gpui-kit\` + \`herdr\`)`,
      "",
      "This single-fetch bundle concatenates the dynamically extracted component & CLI catalog with every canonical repository document.",
      "",
      "## Runtime Constraints",
      ...catalog.constraints.map((c) => `- ${c}`),
      ...(catalog.skill
        ? [
            "",
            "## Install the Agent Skill",
            "- `npx skills add seidlr/herdr-ui`",
            "- `npx herdr-ui skill install` (flags: `--agent agents|claude|codex|cursor|gemini|all`, `--scope global|project`, `--dir <path>`, `--dry-run`, `--force`)",
            `- Raw skill endpoint: \`${resolveEndpointUrl("SKILL.md")}\``,
          ]
        : []),
      "",
      "## Dynamically Extracted Component & Export Index",
      "",
      "### Registry Packages",
      "| Package | Deps | Files | Icons | Install |",
      "| --- | --- | --- | --- | --- |",
      ...Object.values(catalog.registry).map(
        (c) =>
          `| \`${c.name}\` | ${c.deps.length ? c.deps.map((d) => `\`${d}\``).join(", ") : "—"} | ${c.files.length ? c.files.map((f) => `\`${f}\``).join(", ") : c.aliasFor ? `alias (\`${c.aliasFor}\`)` : "preset"} | ${c.iconCount} | \`${c.installCommand}\` |`
      ),
      "",
      `### Barrel Exports (\`mods/herdr-ui/ui/index.js\` — ${catalog.barrelExports.length} symbols)`,
      "| Symbol | Kind | Module | Registry | Summary |",
      "| --- | --- | --- | --- | --- |",
      ...catalog.barrelExports.map(
        (e) =>
          `| \`${e.name}\`${e.aliasOf ? ` *(alias of \`${e.aliasOf}\`)*` : ""} | \`${e.kind}\` | \`${e.module}\` | ${e.registryComponents.map((r) => `\`${r}\``).join(", ") || "—"} | ${(e.summary || e.signature || "").replace(/\|/g, "\\|")} |`
      ),
      "",
      `### Analytical Chart Types (${catalog.chartTypes.length})`,
      catalog.chartTypes.map((t) => `\`${t}\``).join(", "),
      "",
      `### Sparkline Types (${catalog.sparklineTypes.length})`,
      catalog.sparklineTypes.map((t) => `\`${t}\``).join(", "),
      "",
      `### Bundled SVG Icons (${catalog.icons.count})`,
      catalog.icons.all.map((i) => `\`${i}\``).join(", "),
      "",
      `### Allowlisted Artifact Schema Block Types (${catalog.schema.allowlistedBlockCount})`,
      ...catalog.schema.blockTypes.map((b) => `- \`${b.type}\`: ${b.summary}`),
    ].join("\n")
  );

  if (skillMarkdown) {
    sections.push(
      [
        `<!-- source: ${SKILL_SRC_REL} -->`,
        "<!-- raw-endpoint: SKILL.md -->",
        skillMarkdown.trim(),
      ].join("\n\n")
    );
  }

  for (const doc of CANONICAL_DOCS) {
    sections.push(
      [
        `<!-- source: ${doc.src} -->`,
        `<!-- raw-endpoint: ${doc.rawOut} -->`,
        docsContent[doc.key].trim(),
      ].join("\n\n")
    );
  }

  if (toastReadme) {
    sections.push(
      [
        "<!-- source: mods/herdr-ui-toast/README.md -->",
        toastReadme.trim(),
      ].join("\n\n")
    );
  }

  return `${sections.join("\n\n---\n\n")}\n`;
}

// ---------------------------------------------------------------------------
// Zero-Dependency Markdown -> HTML Renderer
// ---------------------------------------------------------------------------

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/`+/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function rewriteDocLink(href) {
  const [rawPath, hash = ""] = href.split("#");
  const suffix = hash ? `#${hash}` : "";
  const normalized = rawPath.replace(/^\.\//, "");
  const map = {
    "README.md": "./index.html",
    "RECIPE.md": "./recipes.html",
    "ROADMAP.md": "./roadmap.html",
    "docs/ARCHITECTURE.md": "./architecture.html",
    "ARCHITECTURE.md": "./architecture.html",
    "docs/SCHEMA.md": "./schema.html",
    "SCHEMA.md": "./schema.html",
    "skills/herdr-ui/SKILL.md": "./SKILL.md",
    "SKILL.md": "./SKILL.md",
  };
  if (Object.prototype.hasOwnProperty.call(map, normalized)) {
    return `${map[normalized]}${suffix}`;
  }
  return href;
}

function renderInline(md) {
  // Protect inline code spans first
  const codeSpans = [];
  let text = md.replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  text = escapeHtml(text);

  // Images ![alt](url)
  text = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => {
    return `<img src="${escapeHtml(url)}" alt="${alt}" loading="lazy">`;
  });

  // Links [label](url)
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
    const cleanUrl = rewriteDocLink(url.replace(/&amp;/g, "&"));
    const external = /^https?:\/\//.test(cleanUrl);
    const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : "";
    return `<a href="${escapeHtml(cleanUrl)}"${attrs}>${label}</a>`;
  });

  // Autolinks <https://...>
  text = text.replace(/&lt;(https?:\/\/[^&\s]+)&gt;/g, (_, url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`;
  });

  // Strong / emphasis / strikethrough
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  text = text.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");

  // Restore inline code spans
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeSpans[Number(idx)]);
  return text;
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  const cells = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i++;
    } else if (trimmed[i] === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += trimmed[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function isTableSeparator(line) {
  if (!line || !line.includes("|")) return false;
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function renderMarkdown(markdown) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  const toc = [];
  const usedSlugs = new Map();
  let i = 0;

  function uniqueSlug(base) {
    const clean = base || "section";
    const count = usedSlugs.get(clean) || 0;
    usedSlugs.set(clean, count + 1);
    return count === 0 ? clean : `${clean}-${count}`;
  }

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^(`{3,}|~{3,})\s*([a-zA-Z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const lang = fenceMatch[2] || "";
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].startsWith(fence)) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const codeText = codeLines.join("\n");
      const langBadge = lang ? `<span class="code-lang">${escapeHtml(lang)}</span>` : "";
      out.push(
        `<div class="code-wrap"><div class="code-bar">${langBadge}<button class="copy-btn" type="button" data-copy>Copy</button></div><pre><code${lang ? ` class="lang-${escapeHtml(lang)}"` : ""}>${escapeHtml(codeText)}</code></pre></div>`
      );
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawTitle = headingMatch[2].trim();
      const plainTitle = rawTitle.replace(/`([^`]+)`/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
      const id = uniqueSlug(slugify(plainTitle));
      if (level === 2 || level === 3) {
        toc.push({ level, id, text: plainTitle });
      }
      out.push(
        `<h${level} id="${escapeHtml(id)}"><a class="anchor" href="#${escapeHtml(id)}" aria-hidden="true">#</a>${renderInline(rawTitle)}</h${level}>`
      );
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:[-*_]\s*){3,}$/.test(line)) {
      out.push("<hr>");
      i++;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      const inner = renderMarkdown(quoteLines.join("\n")).html;
      out.push(`<blockquote>${inner}</blockquote>`);
      continue;
    }

    // GFM Table
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map(
          (row) =>
            `<tr>${headers.map((_, idx) => `<td>${renderInline(row[idx] ?? "")}</td>`).join("")}</tr>`
        )
        .join("")}</tbody>`;
      out.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Unordered / Ordered List
    const listMatch = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (listMatch) {
      const isOrdered = /\d+\./.test(listMatch[2]);
      const tag = isOrdered ? "ol" : "ul";
      const items = [];
      while (i < lines.length) {
        const cur = lines[i];
        const m = cur.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
        if (m && (/\d+\./.test(m[2]) === isOrdered || m[1].length >= 2)) {
          items.push({ indent: m[1].length, text: m[3] });
          i++;
        } else if (cur.startsWith("  ") && cur.trim() && items.length > 0) {
          items[items.length - 1].text += ` ${cur.trim()}`;
          i++;
        } else {
          break;
        }
      }
      const liHtml = items
        .map((item) => {
          const cls = item.indent >= 2 ? ' class="nested-li"' : "";
          return `<li${cls}>${renderInline(item.text)}</li>`;
        })
        .join("");
      out.push(`<${tag}>${liHtml}</${tag}>`);
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,6}\s|`{3,}|~{3,}|\s*>\s?|\s*(?:[-*_]\s*){3,}$|\s*(?:[-*+]|\d+\.)\s+)/.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    out.push(`<p>${renderInline(paraLines.join(" "))}</p>`);
  }

  return { html: out.join("\n"), toc };
}

// ---------------------------------------------------------------------------
// Shared HTML Shell & Styles
// ---------------------------------------------------------------------------

const SHARED_CSS = `:root {
  color-scheme: light dark;
  --bg: #ffffff;
  --bg-subtle: #f6f8fa;
  --bg-elevated: #ffffff;
  --fg: #111827;
  --fg-muted: #4b5563;
  --fg-faint: #6b7280;
  --border: #e5e7eb;
  --border-strong: #d1d5db;
  --accent: #2563eb;
  --accent-soft: #eff6ff;
  --accent-fg: #1d4ed8;
  --code-bg: #f3f4f6;
  --ok-bg: #ecfdf5;
  --ok-fg: #047857;
  --warn-bg: #fffbeb;
  --warn-fg: #b45309;
  --radius: 10px;
  --radius-sm: 6px;
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Helvetica, Arial, sans-serif;
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0b0e14;
    --bg-subtle: #111622;
    --bg-elevated: #141a26;
    --fg: #e5e7eb;
    --fg-muted: #9ca3af;
    --fg-faint: #6b7280;
    --border: #232b3b;
    --border-strong: #323d52;
    --accent: #60a5fa;
    --accent-soft: rgba(96, 165, 250, 0.14);
    --accent-fg: #93c5fd;
    --code-bg: #161c2a;
    --ok-bg: rgba(16, 185, 129, 0.14);
    --ok-fg: #6ee7b7;
    --warn-bg: rgba(245, 158, 11, 0.14);
    --warn-fg: #fcd34d;
  }
}

* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--fg);
  font-family: var(--sans);
  font-size: 15px;
  line-height: 1.62;
  -webkit-font-smoothing: antialiased;
}

a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }

code, pre { font-family: var(--mono); }
code {
  background: var(--code-bg);
  padding: 0.14em 0.38em;
  border-radius: 4px;
  font-size: 0.88em;
}
pre {
  margin: 0;
  padding: 14px 16px;
  overflow-x: auto;
  font-size: 13px;
  line-height: 1.5;
  background: var(--code-bg);
}
pre code { background: transparent; padding: 0; font-size: inherit; }

.container {
  max-width: 1120px;
  margin: 0 auto;
  padding: 0 20px;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  background: color-mix(in srgb, var(--bg) 90%, transparent);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--border);
}
.topbar-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 56px;
  padding: 8px 0;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  color: var(--fg);
  font-size: 16px;
}
.brand:hover { text-decoration: none; }
.version-pill {
  font-family: var(--mono);
  font-size: 11px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-fg);
}

.nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.nav a {
  color: var(--fg-muted);
  padding: 5px 10px;
  border-radius: var(--radius-sm);
  font-size: 13.5px;
  font-weight: 500;
}
.nav a:hover, .nav a.active {
  color: var(--fg);
  background: var(--bg-subtle);
  text-decoration: none;
}

.machine-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.pill-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: var(--mono);
  font-size: 12px;
  padding: 4px 9px;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--fg);
  background: var(--bg-elevated);
}
.pill-link:hover {
  border-color: var(--accent);
  color: var(--accent);
  text-decoration: none;
}

.hero {
  padding: 40px 0 28px;
  border-bottom: 1px solid var(--border);
}
.hero h1 {
  margin: 0 0 10px;
  font-size: clamp(28px, 4vw, 40px);
  letter-spacing: -0.025em;
  line-height: 1.15;
}
.hero .lead {
  margin: 0 0 20px;
  max-width: 72ch;
  color: var(--fg-muted);
  font-size: 16.5px;
}
.stat-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 16px;
}
.stat-chip {
  font-size: 12.5px;
  padding: 5px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--bg-subtle);
  color: var(--fg-muted);
}
.stat-chip strong { color: var(--fg); }

.section { padding: 28px 0; border-bottom: 1px solid var(--border); }
.section:last-of-type { border-bottom: none; }
.section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.section-head h2 { margin: 0; font-size: 21px; letter-spacing: -0.015em; }
.section-head p { margin: 0; color: var(--fg-muted); font-size: 14px; }

.grid-2 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(310px, 1fr));
  gap: 16px;
}
.grid-3 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 14px;
}

.card {
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 16px;
}
.card h3 { margin: 0 0 6px; font-size: 16px; }
.card p { margin: 0 0 10px; color: var(--fg-muted); font-size: 13.5px; }
.card p:last-child { margin-bottom: 0; }

.agent-card {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
  background: linear-gradient(180deg, var(--accent-soft), var(--bg-elevated) 55%);
}

.code-wrap {
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  overflow: hidden;
  margin: 12px 0;
  background: var(--code-bg);
}
.code-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-bottom: 1px solid var(--border);
  background: var(--bg-subtle);
  font-size: 12px;
  color: var(--fg-muted);
}
.code-lang { font-family: var(--mono); text-transform: lowercase; }

.copy-btn {
  appearance: none;
  border: 1px solid var(--border);
  background: var(--bg-elevated);
  color: var(--fg);
  border-radius: 5px;
  padding: 3px 9px;
  font-size: 12px;
  font-family: var(--sans);
  cursor: pointer;
}
.copy-btn:hover { border-color: var(--accent); color: var(--accent); }
.copy-btn.copied { border-color: var(--ok-fg); color: var(--ok-fg); background: var(--ok-bg); }

.controls {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}
.search-input, .filter-select {
  padding: 8px 11px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  color: var(--fg);
  font-size: 14px;
}
.search-input { flex: 1 1 240px; }

.badge {
  display: inline-block;
  font-family: var(--mono);
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid var(--border);
  background: var(--bg-subtle);
  color: var(--fg-muted);
}
.badge-view, .badge-controller { background: var(--accent-soft); color: var(--accent-fg); border-color: transparent; }
.badge-function { background: var(--ok-bg); color: var(--ok-fg); border-color: transparent; }
.badge-const, .badge-alias { background: var(--warn-bg); color: var(--warn-fg); border-color: transparent; }

.table-wrap {
  width: 100%;
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  margin: 12px 0;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}
th, td {
  text-align: left;
  padding: 9px 12px;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}
thead th {
  background: var(--bg-subtle);
  font-weight: 600;
  color: var(--fg);
  white-space: nowrap;
}
tbody tr:last-child td { border-bottom: none; }

.icon-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.icon-chip {
  font-family: var(--mono);
  font-size: 12px;
  padding: 4px 8px;
  border-radius: 5px;
  border: 1px solid var(--border);
  background: var(--bg-subtle);
}

.showcase-stage {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  overflow: hidden;
  background: var(--bg-subtle);
}
.showcase-stage img {
  display: block;
  width: 100%;
  height: auto;
}
.showcase-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-top: 1px solid var(--border);
  background: var(--bg-elevated);
  font-size: 13px;
  color: var(--fg-muted);
}
.showcase-thumbs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
  gap: 10px;
  margin-top: 12px;
}
.showcase-thumb {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  color: var(--fg);
  font-size: 12px;
  text-decoration: none;
  cursor: pointer;
}
.showcase-thumb:hover, .showcase-thumb.active {
  border-color: var(--accent);
  text-decoration: none;
}
.showcase-thumb img {
  width: 100%;
  aspect-ratio: 16 / 12;
  object-fit: cover;
  border-radius: 4px;
  border: 1px solid var(--border);
  display: block;
}
.showcase-thumb span {
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.demo-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  margin-bottom: 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
}

.constraints-list {
  margin: 0;
  padding-left: 20px;
  display: grid;
  gap: 6px;
  font-size: 14px;
}

.doc-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 28px;
  padding: 28px 0 48px;
}
@media (min-width: 960px) {
  .doc-layout { grid-template-columns: 220px minmax(0, 1fr); align-items: start; }
}
.toc {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 14px;
  background: var(--bg-subtle);
  font-size: 13px;
}
@media (min-width: 960px) {
  .toc { position: sticky; top: 76px; max-height: calc(100vh - 96px); overflow-y: auto; }
}
.toc-title {
  font-weight: 700;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--fg-faint);
  margin-bottom: 8px;
}
.toc ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
.toc li.toc-h3 { padding-left: 12px; font-size: 12.5px; }
.toc a { color: var(--fg-muted); }
.toc a:hover { color: var(--accent); }

.raw-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  margin-bottom: 20px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
  font-size: 13px;
}

.prose h1 { margin-top: 0; font-size: 30px; letter-spacing: -0.02em; }
.prose h2 { margin-top: 32px; padding-bottom: 6px; border-bottom: 1px solid var(--border); font-size: 21px; }
.prose h3 { margin-top: 22px; font-size: 17px; }
.prose h4 { margin-top: 18px; font-size: 15px; }
.prose .anchor {
  color: var(--fg-faint);
  margin-right: 6px;
  font-weight: 400;
  opacity: 0.45;
  text-decoration: none;
}
.prose h1:hover .anchor, .prose h2:hover .anchor, .prose h3:hover .anchor { opacity: 1; }
.prose blockquote {
  margin: 14px 0;
  padding: 8px 14px;
  border-left: 3px solid var(--accent);
  background: var(--bg-subtle);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}
.prose hr { border: none; border-top: 1px solid var(--border); margin: 24px 0; }
.prose ul, .prose ol { padding-left: 22px; }
.prose li { margin: 4px 0; }
.prose li.nested-li { margin-left: 18px; }

footer {
  border-top: 1px solid var(--border);
  padding: 24px 0 36px;
  color: var(--fg-muted);
  font-size: 13px;
}
.footer-inner {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px;
}`;

const COPY_SCRIPT = `<script>
document.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-copy]");
  if (!btn) return;
  const targetText = btn.getAttribute("data-copy-text")
    || btn.closest(".code-wrap")?.querySelector("pre code")?.textContent
    || "";
  if (!targetText) return;
  const finish = () => {
    const orig = btn.textContent;
    btn.textContent = "Copied";
    btn.classList.add("copied");
    setTimeout(() => { btn.textContent = orig; btn.classList.remove("copied"); }, 1400);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(targetText).then(finish).catch(() => {});
  } else {
    const ta = document.createElement("textarea");
    ta.value = targetText;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); finish(); } catch {}
    ta.remove();
  }
});
</script>`;

function renderHeader(pkg, activeKey, hasSkill = false) {
  const navItems = [
    { key: "readme", label: "Overview", href: "./index.html" },
    { key: "recipes", label: "Recipes", href: "./recipes.html" },
    { key: "architecture", label: "Architecture", href: "./architecture.html" },
    { key: "schema", label: "Schema", href: "./schema.html" },
    { key: "roadmap", label: "Roadmap", href: "./roadmap.html" },
  ];
  return `<header class="topbar">
  <div class="container topbar-inner">
    <a class="brand" href="./index.html">
      <span>${escapeHtml(pkg.name)}</span>
      <span class="version-pill">v${escapeHtml(pkg.version)}</span>
    </a>
    <nav class="nav" aria-label="Primary">
      ${navItems
        .map(
          (item) =>
            `<a href="${item.href}"${item.key === activeKey ? ' class="active"' : ""}>${escapeHtml(item.label)}</a>`
        )
        .join("")}
    </nav>
    <div class="machine-links" aria-label="Agent endpoints">
      <a class="pill-link" href="./llms.txt">llms.txt</a>
      <a class="pill-link" href="./llms-full.txt">llms-full.txt</a>
      <a class="pill-link" href="./catalog.json">catalog.json</a>
      ${hasSkill ? '<a class="pill-link" href="./SKILL.md">SKILL.md</a>' : ""}
    </div>
  </div>
</header>`;
}

function renderFooter(pkg) {
  return `<footer>
  <div class="container footer-inner">
    <div><strong>${escapeHtml(pkg.name)}</strong> v${escapeHtml(pkg.version)} · Pure native GPUI · Zero runtime dependencies · ${escapeHtml(pkg.license)} License</div>
    <div class="machine-links">
      <a href="./README.md">README.md</a>
      <a href="./RECIPE.md">RECIPE.md</a>
      <a href="./ARCHITECTURE.md">ARCHITECTURE.md</a>
      <a href="./SCHEMA.md">SCHEMA.md</a>
      <a href="./ROADMAP.md">ROADMAP.md</a>
    </div>
  </div>
</footer>`;
}

function renderHtmlPage({ title, description, activeKey, pkg, alternateMd, hasSkill = false, body, extraScripts = "" }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="alternate" type="text/markdown" title="Agent entry point (llms.txt)" href="./llms.txt">
  <link rel="alternate" type="text/markdown" title="Full docs bundle (llms-full.txt)" href="./llms-full.txt">
  ${hasSkill ? '<link rel="alternate" type="text/markdown" title="Agent Skill (SKILL.md)" href="./SKILL.md">' : ""}
  ${alternateMd ? `<link rel="alternate" type="text/markdown" title="Raw Markdown" href="./${escapeHtml(alternateMd)}">` : ""}
  <link rel="alternate" type="application/json" title="Machine-readable catalog" href="./catalog.json">
  <style>${SHARED_CSS}</style>
</head>
<body>
${renderHeader(pkg, activeKey, hasSkill)}
${body}
${renderFooter(pkg)}
${COPY_SCRIPT}
${extraScripts}
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Page Builders
// ---------------------------------------------------------------------------

function buildIndexHtml(catalog) {
  const llmsUrl = resolveEndpointUrl("llms.txt");
  const llmsFullUrl = resolveEndpointUrl("llms-full.txt");
  const catalogUrl = resolveEndpointUrl("catalog.json");

  const agentPrompt = [
    `Read ${llmsUrl} (and ${catalogUrl} for exact exports/icons, ${resolveEndpointUrl("SKILL.md")} for the Agent Skill, or ${llmsFullUrl} for the full bundle).`,
    "Follow all Herdr GPUI constraints: pure gpui-kit + herdr (zero HTML/CSS/React/webview), zero runtime npm deps, theme() tokens only, no cross-mod ../ imports, opt-in scopeUI()/UIHost under workbench.ui.<scope>, unique controller ids, and checking() guards.",
    "Install required components into the target mod via `npx herdr-ui init <mod-name>` and `npx herdr-ui add <mod-name> <components...>`.",
  ].join("\n");

  const skillInstallSnippet = [
    "# Universal Agent Skills CLI (Claude Code, Codex, Antigravity, Cursor, OpenCode)",
    "npx skills add seidlr/herdr-ui",
    "",
    "# Or built-in zero-dep installer (targets ~/.agents/skills/herdr-ui by default)",
    "npx herdr-ui skill install",
    "",
    "# Optional: target specific agents or project scope",
    "npx herdr-ui skill install --agent all --scope global",
  ].join("\n");

  const cliSnippet = [
    "# Install, validate, and open the live 6-tab native GPUI gallery in Herdr Desktop",
    "npx herdr-ui install",
    "npx herdr-ui open",
    "",
    "# Inspect available registry components",
    "npx herdr-ui list",
    "",
    "# Initialize core primitives, icons, config.js, and manifest.json in your mod",
    "npx herdr-ui init my-mod",
    "",
    "# Add forms, interactive tables, charts, flow graphs, or declarative artifacts",
    "npx herdr-ui add my-mod forms table charts flow artifact toasts",
    "",
    "# Check local drift & safely update upstream components",
    "npx herdr-ui diff my-mod",
    "npx herdr-ui update my-mod",
  ].join("\n");

  const registryEntries = Object.values(catalog.registry);
  const nonPresetNames = registryEntries.filter((r) => !r.preset).map((r) => r.name);
  const kinds = [...new Set(catalog.barrelExports.map((e) => e.kind))].sort();

  const staticCatalogRows = catalog.barrelExports
    .map((exp) => {
      const regBadges = exp.registryComponents
        .map((r) => `<span class="badge">${escapeHtml(r)}</span>`)
        .join(" ");
      return `<tr>
  <td><code>${escapeHtml(exp.name)}</code>${exp.aliasOf ? ` <span class="badge badge-alias">alias of ${escapeHtml(exp.aliasOf)}</span>` : ""}</td>
  <td><span class="badge badge-${escapeHtml(exp.kind)}">${escapeHtml(exp.kind)}</span></td>
  <td><code>${escapeHtml(exp.module)}</code></td>
  <td>${regBadges || "—"}</td>
  <td>${escapeHtml(exp.summary || exp.signature || "")}</td>
</tr>`;
    })
    .join("\n");

  const embeddedCatalogJson = JSON.stringify({
    barrelExports: catalog.barrelExports,
    registry: catalog.registry,
  }).replace(/</g, "\\u003c");

  const catalogScript = `<script id="catalog-data" type="application/json">${embeddedCatalogJson}</script>
<script>
(() => {
  const searchEl = document.getElementById("cat-search");
  const regEl = document.getElementById("cat-registry");
  const kindEl = document.getElementById("cat-kind");
  const tbody = document.getElementById("cat-tbody");
  const countEl = document.getElementById("cat-count");
  if (!searchEl || !regEl || !kindEl || !tbody) return;

  let exportsList = [];
  try {
    exportsList = JSON.parse(document.getElementById("catalog-data").textContent).barrelExports || [];
  } catch {}

  const esc = (s) => String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function render() {
    const q = searchEl.value.trim().toLowerCase();
    const reg = regEl.value;
    const kind = kindEl.value;
    const filtered = exportsList.filter((item) => {
      if (reg !== "all" && !(item.registryComponents || []).includes(reg)) return false;
      if (kind !== "all" && item.kind !== kind) return false;
      if (!q) return true;
      const hay = [item.name, item.aliasOf, item.kind, item.module, item.sourceModule, item.summary, item.signature, ...(item.registryComponents || [])]
        .join(" ").toLowerCase();
      return hay.includes(q);
    });

    countEl.textContent = filtered.length + " of " + exportsList.length + " exports";
    tbody.innerHTML = filtered.length
      ? filtered.map((item) => {
          const regs = (item.registryComponents || []).map((r) => '<span class="badge">' + esc(r) + '</span>').join(" ");
          const aliasBadge = item.aliasOf ? ' <span class="badge badge-alias">alias of ' + esc(item.aliasOf) + '</span>' : "";
          return '<tr>'
            + '<td><code>' + esc(item.name) + '</code>' + aliasBadge + '</td>'
            + '<td><span class="badge badge-' + esc(item.kind) + '">' + esc(item.kind) + '</span></td>'
            + '<td><code>' + esc(item.module) + '</code></td>'
            + '<td>' + (regs || "—") + '</td>'
            + '<td>' + esc(item.summary || item.signature || "") + '</td>'
            + '</tr>';
        }).join("")
      : '<tr><td colspan="5">No matching exports found.</td></tr>';
  }

  searchEl.addEventListener("input", render);
  regEl.addEventListener("change", render);
  kindEl.addEventListener("change", render);

  // Interactive showcase thumbnail preview switcher
  const stageImg = document.getElementById("showcase-stage-img");
  const stageLabel = document.getElementById("showcase-stage-label");
  const stageLink = document.getElementById("showcase-stage-link");
  document.addEventListener("click", (event) => {
    const thumb = event.target.closest("[data-showcase-src]");
    if (!thumb || !stageImg) return;
    event.preventDefault();
    const src = thumb.getAttribute("data-showcase-src");
    const label = thumb.getAttribute("data-showcase-label") || "";
    stageImg.src = src;
    stageImg.alt = "Herdr UI native GPUI showcase — " + label;
    if (stageLabel) stageLabel.textContent = label;
    if (stageLink) stageLink.href = src;
    document.querySelectorAll("[data-showcase-src].active").forEach((el) => el.classList.remove("active"));
    thumb.classList.add("active");
  });

  // Hydrate from live ./catalog.json when served over HTTP(S)
  if (location.protocol === "http:" || location.protocol === "https:") {
    fetch("./catalog.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.barrelExports)) {
          exportsList = data.barrelExports;
          render();
        }
      })
      .catch(() => {});
  }
})();
</script>`;

  const showcaseSection = catalog.showcase
    ? (() => {
        const primary = catalog.showcase.assets[0];
        return `
  <section class="section" id="showcase">
    <div class="section-head">
      <h2>Live Native GPUI Showcase</h2>
      <p>Captured directly from Herdr Desktop — zero HTML, CSS, React, or webview.</p>
    </div>
    <div class="demo-bar">
      <div><strong>Try it live in Herdr Desktop:</strong> <code>${escapeHtml(catalog.showcase.demoCommand)}</code></div>
      <button class="copy-btn" type="button" data-copy data-copy-text="${escapeHtml(catalog.showcase.demoCommand)}">Copy</button>
    </div>
    <div class="showcase-stage">
      <img id="showcase-stage-img" src="./${escapeHtml(primary.path)}" alt="Herdr UI native GPUI showcase — ${escapeHtml(primary.label)}">
      <div class="showcase-bar">
        <span id="showcase-stage-label">${escapeHtml(primary.label)}</span>
        <a id="showcase-stage-link" class="pill-link" href="./${escapeHtml(primary.path)}" target="_blank" rel="noopener noreferrer">Open full size</a>
      </div>
    </div>
    <div class="showcase-thumbs" aria-label="Showcase tab captures">
      ${catalog.showcase.assets
        .map(
          (asset, idx) => `<a class="showcase-thumb${idx === 0 ? " active" : ""}" href="./${escapeHtml(asset.path)}" data-showcase-src="./${escapeHtml(asset.path)}" data-showcase-label="${escapeHtml(asset.label)}">
        <img src="./${escapeHtml(asset.path)}" alt="${escapeHtml(asset.label)}" loading="lazy">
        <span>${escapeHtml(asset.label)}</span>
      </a>`
        )
        .join("\n      ")}
    </div>
  </section>`;
      })()
    : "";

  const body = `<main class="container">
  <section class="hero">
    <h1>${escapeHtml(catalog.package.name)}</h1>
    <p class="lead">${escapeHtml(catalog.package.description)}. Pure native GPUI (<code>gpui-kit</code> + <code>herdr</code>) with zero HTML/CSS/React/webview and zero runtime npm dependencies.</p>
    <div class="machine-links">
      <a class="pill-link" href="./llms.txt">llms.txt</a>
      <a class="pill-link" href="./llms-full.txt">llms-full.txt</a>
      <a class="pill-link" href="./catalog.json">catalog.json</a>
      ${catalog.skill ? '<a class="pill-link" href="./SKILL.md">SKILL.md</a>' : ""}
      <a class="pill-link" href="./README.md">README.md</a>
      <a class="pill-link" href="./RECIPE.md">RECIPE.md</a>
      <a class="pill-link" href="./ARCHITECTURE.md">ARCHITECTURE.md</a>
      <a class="pill-link" href="./SCHEMA.md">SCHEMA.md</a>
      <a class="pill-link" href="./ROADMAP.md">ROADMAP.md</a>
    </div>
    <div class="stat-strip">
      <span class="stat-chip"><strong>${catalog.barrelExports.length}</strong> barrel exports</span>
      <span class="stat-chip"><strong>${nonPresetNames.length}</strong> registry tiers</span>
      <span class="stat-chip"><strong>${catalog.chartTypes.length}</strong> analytical chart types</span>
      <span class="stat-chip"><strong>${catalog.sparklineTypes.length}</strong> sparkline types</span>
      <span class="stat-chip"><strong>${catalog.icons.count}</strong> Lucide-style SVG icons</span>
      <span class="stat-chip"><strong>${catalog.schema.allowlistedBlockCount}</strong> declarative artifact blocks</span>
      <span class="stat-chip"><strong>0</strong> runtime npm deps</span>
    </div>
  </section>
${showcaseSection}

  <section class="section" id="agent-bootstrap">
    <div class="section-head">
      <h2>Agent-First Bootstrap &amp; Skill Install</h2>
      <p>Install the standalone Agent Skill in one command, or fetch machine-readable endpoints synced directly from code.</p>
    </div>
    ${
      catalog.skill
        ? `<div class="card agent-card" style="margin-bottom:16px;">
      <h3>Install the Agent Skill (one command)</h3>
      <p>Works with Claude Code, Codex, Antigravity, Cursor, OpenCode, and any Agent Skills-compatible client. Zero Python or external runtime required.</p>
      <div class="code-wrap">
        <div class="code-bar">
          <span class="code-lang">bash</span>
          <button class="copy-btn" type="button" data-copy>Copy</button>
        </div>
        <pre><code>${escapeHtml(skillInstallSnippet)}</code></pre>
      </div>
      <div class="machine-links">
        <a class="pill-link" href="./SKILL.md">View raw SKILL.md</a>
        <a class="pill-link" href="./llms.txt">Read llms.txt</a>
        <a class="pill-link" href="./llms-full.txt">Fetch llms-full.txt</a>
        <a class="pill-link" href="./catalog.json">Inspect catalog.json</a>
      </div>
    </div>`
        : ""
    }
    <div class="grid-2">
      <div class="card agent-card">
        <h3>One-Shot Agent Prompt Snippet</h3>
        <p>Paste into any coding agent so it ingests exact exports, constraints, and CLI commands without guessing.</p>
        <div class="code-wrap">
          <div class="code-bar">
            <span class="code-lang">prompt</span>
            <button class="copy-btn" type="button" data-copy>Copy</button>
          </div>
          <pre><code>${escapeHtml(agentPrompt)}</code></pre>
        </div>
        <div class="machine-links">
          <a class="pill-link" href="./llms.txt">Read llms.txt</a>
          <a class="pill-link" href="./llms-full.txt">Fetch llms-full.txt</a>
          <a class="pill-link" href="./catalog.json">Inspect catalog.json</a>
          ${catalog.skill ? '<a class="pill-link" href="./SKILL.md">Raw SKILL.md</a>' : ""}
        </div>
      </div>

      <div class="card">
        <h3>CLI Quickstart</h3>
        <p>Copy components into your Herdr mod with automatic <code>mods/&lt;mod&gt;/ui/icons</code> path rewriting and SHA-256 drift tracking.</p>
        <div class="code-wrap">
          <div class="code-bar">
            <span class="code-lang">bash</span>
            <button class="copy-btn" type="button" data-copy>Copy</button>
          </div>
          <pre><code>${escapeHtml(cliSnippet)}</code></pre>
        </div>
      </div>
    </div>
  </section>

  <section class="section" id="constraints">
    <div class="section-head">
      <h2>Herdr GPUI Runtime Constraints</h2>
      <p>Non-negotiable invariants enforced across every component and recipe.</p>
    </div>
    <div class="card">
      <ul class="constraints-list">
        ${catalog.constraints.map((c) => `<li>${renderInline(c)}</li>`).join("\n        ")}
      </ul>
    </div>
  </section>

  <section class="section" id="registry">
    <div class="section-head">
      <h2>Registry Packages</h2>
      <p>Extracted directly from <code>bin/herdr-ui.mjs</code>.</p>
    </div>
    <div class="grid-3">
      ${registryEntries
        .map(
          (entry) => `<div class="card">
        <h3><code>${escapeHtml(entry.name)}</code> ${entry.aliasFor ? `<span class="badge badge-alias">alias → ${escapeHtml(entry.aliasFor)}</span>` : entry.preset ? '<span class="badge badge-view">preset</span>' : ""}</h3>
        <p>${escapeHtml(entry.description)}</p>
        <p style="font-size:12px;">
          ${entry.deps.length ? `Deps: ${entry.deps.map((d) => `<code>${escapeHtml(d)}</code>`).join(", ")} · ` : ""}
          ${entry.files.length ? `${entry.files.length} files · ` : ""}${entry.iconCount} icons
        </p>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;">
          <code style="font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(entry.installCommand)}</code>
          <button class="copy-btn" type="button" data-copy data-copy-text="${escapeHtml(entry.installCommand)}">Copy</button>
        </div>
      </div>`
        )
        .join("\n      ")}
    </div>
  </section>

  <section class="section" id="catalog">
    <div class="section-head">
      <h2>Component &amp; Export Catalog</h2>
      <p id="cat-count">${catalog.barrelExports.length} of ${catalog.barrelExports.length} exports</p>
    </div>
    <div class="controls">
      <input id="cat-search" class="search-input" type="search" placeholder="Filter exports by name, module, or description..." aria-label="Search component catalog">
      <select id="cat-registry" class="filter-select" aria-label="Filter by registry package">
        <option value="all">All packages</option>
        ${nonPresetNames.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("")}
      </select>
      <select id="cat-kind" class="filter-select" aria-label="Filter by export kind">
        <option value="all">All kinds</option>
        ${kinds.map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join("")}
      </select>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Export</th>
            <th>Kind</th>
            <th>Module</th>
            <th>Package</th>
            <th>Description</th>
          </tr>
        </thead>
        <tbody id="cat-tbody">
          ${staticCatalogRows}
        </tbody>
      </table>
    </div>
  </section>

  <section class="section" id="companion-and-schema">
    <div class="section-head">
      <h2>Companion Mod, Icons &amp; Declarative Schema</h2>
      <p>Everything else bundled in the repository and indexed in <code>catalog.json</code>.</p>
    </div>
    <div class="grid-2">
      <div class="card">
        <h3>Companion Mod: <code>${escapeHtml(catalog.mods["herdr-ui-toast"].id)}</code></h3>
        <p>${escapeHtml(catalog.mods["herdr-ui-toast"].summary)}</p>
        <p>Transports: ${catalog.mods["herdr-ui-toast"].transports.map((t) => `<code>${escapeHtml(t)}</code>`).join(", ")}</p>
        <p>Status SVGs: ${catalog.mods["herdr-ui-toast"].icons.map((i) => `<code>${escapeHtml(i)}</code>`).join(" ")}</p>
      </div>
      <div class="card">
        <h3>Artifact Schema (<code>schema_version: ${catalog.schema.schemaVersion}</code>)</h3>
        <p>${catalog.schema.allowlistedBlockCount} allowlisted declarative block types (zero arbitrary scripts). <a href="./schema.html">Read full spec</a> · <a href="./SCHEMA.md">Raw Markdown</a></p>
        <div class="icon-grid">
          ${catalog.schema.blockTypes
            .map((b) => `<span class="icon-chip" title="${escapeHtml(b.summary)}">${escapeHtml(b.type)}</span>`)
            .join("")}
        </div>
      </div>
    </div>
    <div class="card" style="margin-top:16px;">
      <h3>Bundled SVG Icons (${catalog.icons.count})</h3>
      <p>Copied automatically into <code>mods/&lt;your-mod&gt;/ui/icons/</code> by the CLI.</p>
      <div class="icon-grid">
        ${catalog.icons.all.map((icon) => `<span class="icon-chip">${escapeHtml(icon)}</span>`).join("")}
      </div>
    </div>
  </section>

  <section class="section" id="docs">
    <div class="section-head">
      <h2>Documentation</h2>
      <p>Every guide is available as clean HTML and as raw Markdown at a top-level URL.</p>
    </div>
    <div class="grid-2">
      ${CANONICAL_DOCS.filter((d) => d.key !== "readme")
        .map(
          (doc) => `<div class="card">
        <h3><a href="./${escapeHtml(doc.htmlOut)}">${escapeHtml(doc.title)}</a></h3>
        <p>${escapeHtml(doc.summary)}</p>
        <div class="machine-links">
          <a class="pill-link" href="./${escapeHtml(doc.htmlOut)}">Read HTML</a>
          <a class="pill-link" href="./${escapeHtml(doc.rawOut)}">Raw ${escapeHtml(doc.rawOut)}</a>
        </div>
      </div>`
        )
        .join("\n      ")}
    </div>
  </section>
</main>`;

  return renderHtmlPage({
    title: `${catalog.package.name} — Native GPUI Component Library for Herdr`,
    description: catalog.package.description,
    activeKey: "readme",
    pkg: catalog.package,
    alternateMd: "README.md",
    hasSkill: Boolean(catalog.skill),
    body,
    extraScripts: catalogScript,
  });
}

function buildDocPageHtml(doc, markdown, pkg, hasSkill = false) {
  const { html, toc } = renderMarkdown(markdown);
  const tocHtml = toc.length
    ? `<aside class="toc" aria-label="On this page">
  <div class="toc-title">On This Page</div>
  <ul>
    ${toc
      .map(
        (item) =>
          `<li class="toc-h${item.level}"><a href="#${escapeHtml(item.id)}">${escapeHtml(item.text)}</a></li>`
      )
      .join("\n    ")}
  </ul>
</aside>`
    : `<aside class="toc"><div class="toc-title">Document</div><p style="margin:0;color:var(--fg-muted);">Canonical reference</p></aside>`;

  const body = `<main class="container doc-layout">
  ${tocHtml}
  <article class="prose">
    <div class="raw-banner">
      <span>Canonical source: <code>${escapeHtml(doc.src)}</code></span>
      <div class="machine-links">
        <a class="pill-link" href="./${escapeHtml(doc.rawOut)}">View raw Markdown (${escapeHtml(doc.rawOut)})</a>
        <a class="pill-link" href="./llms.txt">llms.txt</a>
        <a class="pill-link" href="./catalog.json">catalog.json</a>
      </div>
    </div>
    ${html}
  </article>
</main>`;

  return renderHtmlPage({
    title: `${doc.title} — ${pkg.name}`,
    description: doc.summary,
    activeKey: doc.key,
    pkg,
    alternateMd: doc.rawOut,
    hasSkill,
    body,
  });
}

// ---------------------------------------------------------------------------
// Hygiene Verification (prevent leaking personal paths into _site/)
// ---------------------------------------------------------------------------

function verifyNoPersonalPaths(dir) {
  const forbiddenPrefix = ["", "Us" + "ers", ""].join("/");
  const offenders = [];

  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        if (IMAGE_EXT_RE.test(entry.name)) continue;
        const text = fs.readFileSync(full, "utf8");
        if (text.includes(forbiddenPrefix)) {
          offenders.push(path.relative(OUT_DIR, full));
        }
      }
    }
  }

  walk(dir);
  if (offenders.length) {
    throw new Error(`Personal home path detected in generated docs: ${offenders.join(", ")}`);
  }
}

// ---------------------------------------------------------------------------
// Main Build
// ---------------------------------------------------------------------------

export function buildDocs() {
  const pkg = readJson("package.json");
  const docsContent = {};
  for (const doc of CANONICAL_DOCS) {
    docsContent[doc.key] = readText(doc.src);
  }

  const toastReadmePath = path.join(TOAST_MOD_DIR, "README.md");
  const toastReadme = fs.existsSync(toastReadmePath) ? fs.readFileSync(toastReadmePath, "utf8") : "";
  const skillFullPath = path.join(ROOT_DIR, SKILL_SRC_REL);
  const skillMarkdown = fs.existsSync(skillFullPath) ? fs.readFileSync(skillFullPath, "utf8") : "";

  const catalog = buildCatalog(pkg, docsContent, skillMarkdown);

  // Clean & recreate _site/
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1. .nojekyll
  writeOut(".nojekyll", "");

  // 2. Raw canonical Markdown files (+ docs/ & skills/ mirrors so internal relative links work)
  for (const doc of CANONICAL_DOCS) {
    const normalized = `${docsContent[doc.key].trimEnd()}\n`;
    writeOut(doc.rawOut, normalized);
    if (doc.mirrorOut) {
      writeOut(doc.mirrorOut, normalized);
    }
  }
  if (skillMarkdown) {
    const normalizedSkill = `${skillMarkdown.trimEnd()}\n`;
    writeOut("SKILL.md", normalizedSkill);
    writeOut(SKILL_SRC_REL, normalizedSkill);
  }
  if (catalog.showcase?.assets?.length) {
    const destAssetsDir = path.join(OUT_DIR, "docs", "assets");
    fs.mkdirSync(destAssetsDir, { recursive: true });
    for (const asset of catalog.showcase.assets) {
      fs.copyFileSync(path.join(ASSETS_SRC_DIR, asset.file), path.join(destAssetsDir, asset.file));
    }
  }
  const rootPreviewPath = path.join(ROOT_DIR, "preview.png");
  if (fs.existsSync(rootPreviewPath)) {
    fs.copyFileSync(rootPreviewPath, path.join(OUT_DIR, "preview.png"));
  }
  const licensePath = path.join(ROOT_DIR, "LICENSE");
  if (fs.existsSync(licensePath)) {
    fs.copyFileSync(licensePath, path.join(OUT_DIR, "LICENSE"));
  }

  // 3. Machine-readable agent endpoints
  writeOut("catalog.json", `${JSON.stringify(catalog, null, 2)}\n`);
  writeOut("llms.txt", buildLlmsTxt(catalog));
  writeOut("llms-full.txt", buildLlmsFullTxt(catalog, docsContent, toastReadme, skillMarkdown));

  // 4. Static HTML pages
  writeOut("index.html", buildIndexHtml(catalog));
  for (const doc of CANONICAL_DOCS) {
    if (doc.key === "readme") continue;
    writeOut(doc.htmlOut, buildDocPageHtml(doc, docsContent[doc.key], pkg, Boolean(catalog.skill)));
  }

  // 5. Safety check: zero personal home paths in output
  verifyNoPersonalPaths(OUT_DIR);

  const emitted = [];
  function collect(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) collect(full);
      else emitted.push(path.relative(OUT_DIR, full));
    }
  }
  collect(OUT_DIR);
  emitted.sort();

  return {
    outDir: OUT_DIR,
    files: emitted,
    exportCount: catalog.barrelExports.length,
    iconCount: catalog.icons.count,
    blockTypeCount: catalog.schema.allowlistedBlockCount,
  };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const result = buildDocs();
  console.log(
    `Built agent-first docs in ${path.relative(ROOT_DIR, result.outDir)}/ (${result.files.length} files, ${result.exportCount} exports, ${result.iconCount} icons, ${result.blockTypeCount} schema blocks)`
  );
  for (const file of result.files) {
    console.log(`  - ${file}`);
  }
}
