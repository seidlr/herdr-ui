import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Where each bundled mod lives in this repository. Each top-level folder is one
 * herdr.dev/mods listing (its RECIPE.md, preview.png and mods/); the installed
 * name under ~/.config/herdr-app/mods/ is still the folder's last segment.
 */
export const MOD_SOURCES = {
  gallery: "gallery/mods/herdr-ui",
  launcher: "gallery/mods/herdr-ui-launcher",
  toast: "toast/mods/herdr-ui-toast",
};
const STATE = ".herdr-ui/gallery.json";
export const SECTIONS = ["primitives", "forms", "data", "widgets", "flow", "quickstart"];
const hash = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const read = file => fs.existsSync(file) ? fs.readFileSync(file) : null;
const json = file => JSON.parse(fs.readFileSync(file, "utf8"));
const encoded = value => Buffer.from(JSON.stringify(value, null, 2) + "\n");

export function findNode(tree, id) {
  if (tree?.id === id) return tree;
  for (const child of tree?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function safePath(home, relative) {
  const target = path.resolve(home, relative);
  if (!target.startsWith(path.resolve(home) + path.sep)) throw new Error(`Path outside Herdr home: ${relative}`);
  for (let current = target; current !== path.resolve(home); current = path.dirname(current)) {
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw new Error(`Refusing a symlink: ${current}`);
  }
  return target;
}

function atomic(file, bytes, mode = 0o644) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + ".herdr-ui-" + crypto.randomUUID();
  try {
    fs.writeFileSync(temp, bytes, { mode });
    fs.renameSync(temp, file);
  } finally { fs.rmSync(temp, { force: true }); }
}

function sourceFiles(directory, prefix = "") {
  const result = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || ["tests", "node_modules", "__pycache__"].includes(entry.name)) continue;
    const relative = path.join(prefix, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Unexpected bundled symlink: ${relative}`);
    if (entry.isDirectory()) result.push(...sourceFiles(path.join(directory, entry.name), relative));
    else if (/\.(js|svg)$/.test(entry.name) || entry.name === "mod.json") result.push(relative);
  }
  return result;
}

function availableName(home, directory, base) {
  let name = base;
  for (let i = 2; fs.existsSync(path.join(home, directory, directory === "layouts" ? name + ".json" : name)); i++) name = `${base}-${i}`;
  return name;
}

function loadState(home) {
  const file = safePath(home, STATE);
  if (!fs.existsSync(file)) return null;
  const state = json(file);
  if (state.version !== 1 || !state.names || !state.files || typeof state.files !== "object") throw new Error("Invalid gallery install receipt; preserve it before repairing the installation.");
  for (const name of Object.values(state.names)) if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error("Invalid mod name in gallery receipt.");
  for (const relative of Object.keys(state.files)) safePath(home, relative);
  state.createdDirectories ??= Object.values(state.names).map(name => `mods/${name}`).filter(directory => {
    const records = Object.entries(state.files).filter(([relative]) => relative.startsWith(directory + "/"));
    return records.length > 0 && records.every(([, meta]) => meta.original === null);
  });
  if (state.createdDirectories.some(directory => !Object.values(state.names).some(name => directory === `mods/${name}`))) throw new Error("Invalid owned mod directory in gallery receipt.");
  if (state.integration && (!/^[^/\\\0]+$/.test(state.integration.layout) || [".", ".."].includes(state.integration.layout))) throw new Error("Invalid layout name in gallery receipt.");
  return state;
}

export function appRuntime(home, executable) {
  const candidates = executable ? [executable] : [process.env.HERDR_APP_BIN, "herdr-app", path.join(os.homedir(), ".local/bin/herdr-app"), "/Applications/Herdr.app/Contents/MacOS/Herdr"].filter(Boolean);
  for (const candidate of candidates) {
    const env = { ...process.env, HERDR_APP_HOME: home };
    const version = spawnSync(candidate, ["--version"], { env, encoding: "utf8", timeout: 5000 });
    if (version.error?.code === "ENOENT") continue;
    if (version.status !== 0) throw new Error(`Could not run ${candidate}: ${version.stderr || version.error?.message || "version check failed"}`);
    const match = version.stdout.match(/\b(\d+)\.(\d+)\.(\d+)\b/);
    if (!match || (Number(match[1]) === 0 && Number(match[2]) === 1 && Number(match[3]) < 20) || (Number(match[1]) === 0 && Number(match[2]) === 0)) throw new Error("Herdr 0.1.20 or newer is required. Update Herdr, then rerun install.");
    const call = (args, optional = false) => {
      const result = spawnSync(candidate, args, { env, encoding: "utf8", stdio: args.length ? "pipe" : "ignore", timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
      if (result.status !== 0) {
        if (optional) return null;
        throw new Error(`${args.join(" ")}: ${(result.stderr || result.stdout || result.error?.message || "Herdr command failed").trim()}`);
      }
      return result.stdout ?? "";
    };
    return { version: match[0], call, status() { const output = call(["status"], true); return output ? JSON.parse(output) : null; } };
  }
  throw new Error("Herdr was not found. Install Herdr from https://herdr.dev, then run herdr-ui install. Use --app /path/to/herdr-app for a custom installation.");
}

function transact(home, state, writes, { force = false } = {}) {
  const changes = [];
  for (const [relative, bytes] of writes) {
    const file = safePath(home, relative);
    const current = read(file);
    const owned = state.files[relative];
    if (owned && (current === null ? null : hash(current)) !== owned.sha256 && !force) throw new Error(`Local edits preserved: ${file}. Review them before updating; --force saves a backup and replaces them.`);
    if (current && !owned) throw new Error(`Refusing to overwrite an unmanaged file: ${file}`);
    if ((current !== null && bytes !== null && current.equals(bytes)) || (current === null && bytes === null)) continue;
    changes.push({ relative, bytes, current, mode: current ? fs.statSync(file).mode & 0o777 : 0o644 });
  }
  if (!changes.length) return null;
  const id = new Date().toISOString().replace(/[:.]/g, "-") + "-" + crypto.randomUUID().slice(0, 8);
  const backup = safePath(home, `.herdr-ui/backups/${id}.json`);
  atomic(backup, encoded(changes.map(({ relative, current, mode }) => ({ relative, mode, data: current?.toString("base64") ?? null }))), 0o600);
  const previous = structuredClone(state.files);
  try {
    for (const { relative, bytes, current, mode } of changes) {
      state.files[relative] = { ...state.files[relative] ?? { original: current?.toString("base64") ?? null, mode }, sha256: bytes === null ? null : hash(bytes) };
      const file = safePath(home, relative);
      if (bytes === null) fs.rmSync(file, { force: true });
      else atomic(file, bytes);
    }
    state.lastBackup = backup;
    atomic(safePath(home, STATE), encoded(state), 0o600);
  } catch (error) {
    for (const { relative, current, mode } of [...changes].reverse()) {
      const file = safePath(home, relative);
      if (current === null) fs.rmSync(file, { force: true }); else atomic(file, current, mode);
    }
    state.files = previous;
    throw error;
  }
  return backup;
}

function adoptLegacy(home, state) {
  const receipt = path.join(home, ".herdr-ui-install/receipt.json");
  if (!fs.existsSync(receipt)) return;
  for (const item of json(receipt).files ?? []) {
    const relative = path.relative(home, item.path);
    if (!relative.startsWith(`mods/${state.names.gallery}/`) && !relative.startsWith(`mods/${state.names.toast}/`)) continue;
    const file = safePath(home, relative), bytes = read(file);
    if (bytes && hash(bytes) === item.sha256) state.files[relative] = { original: bytes.toString("base64"), mode: fs.statSync(file).mode & 0o777, sha256: item.sha256 };
  }
}

function bundledWrites(home, state, root) {
  const writes = new Map();
  for (const key of ["gallery", "toast", "launcher"]) {
    const sourceDir = path.join(root, MOD_SOURCES[key]);
    for (const relative of sourceFiles(sourceDir)) {
      let bytes = fs.readFileSync(path.join(sourceDir, relative));
      if (/\.(js|json)$/.test(relative)) {
        let source = bytes.toString();
        for (const [kind, original] of [["launcher", "herdr-ui-launcher"], ["toast", "herdr-ui-toast"], ["gallery", "herdr-ui"]]) {
          source = source.replaceAll(`mods/${original}/`, `mods/${state.names[kind]}/`).replaceAll(`"${original}"`, JSON.stringify(state.names[kind]));
        }
        bytes = Buffer.from(source);
      }
      writes.set(`mods/${state.names[key]}/${relative}`, bytes);
    }
  }
  writes.set(`mods/${state.names.launcher}/config.js`, Buffer.from(`export default ${JSON.stringify({ ...state.integration, gallery: state.names.gallery })};\n`));
  return writes;
}

export function validateGallery(runtime, writes, names) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-ui-check-"));
  try {
    for (const [relative, bytes] of writes) if (relative.startsWith("mods/") && bytes) atomic(path.join(temp, relative), bytes);
    const folder = path.join(temp, "mods", names.gallery);
    fs.renameSync(path.join(folder, "main.js"), path.join(folder, "showcase-check.js"));
    for (const section of SECTIONS) {
      fs.writeFileSync(path.join(folder, "main.js"), `import Gallery from "./showcase-check.js";\nexport default class GalleryCheck extends Gallery { init(p, cx) { super.init({...p, tab:${JSON.stringify(section)}, compact:true}, cx); } }\n`);
      runtime.call(["check", folder]);
    }
    runtime.call(["check", path.join(temp, "mods", names.toast)]);
    runtime.call(["check", path.join(temp, "mods", names.launcher)]);
    return [...SECTIONS, "toasts", "launcher"];
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}

export function planLayout(tree, names, layoutName, previous = null) {
  const result = structuredClone(tree);
  const panel = findNode(result, "panel"), stack = findNode(result, "panel-body");
  if (panel?.type === "column" && stack?.type === "stack") {
    let child = stack.children.find(child => child.content?.mod === names.gallery);
    const galleryId = child?.id ?? uniqueId(result, "herdr-ui-gallery");
    if (!child) { child = { id: galleryId, type: "block", content: { mod: names.gallery, props: { compact: true } } }; stack.children.push(child); }
    const oldActive = previous?.previousChild ?? (stack.active !== galleryId ? stack.active : stack.children.find(item => item.id !== galleryId)?.id);
    const headerId = uniqueId(result, "herdr-ui-navigation");
    const workbench = findNode(result, "tabs")?.content?.mod === "workbench-tabs";
    if (!workbench && !panel.children.some(child => child.content?.mod === names.launcher)) panel.children.unshift({ id: headerId, type: "block", size: { px: 36 }, content: { mod: names.launcher, props: { navigation: true } } });
    stack.active = galleryId;
    panel.hidden = false;
    return { tree: result, integration: { layout: layoutName, panelId: panel.id, stackId: stack.id, galleryId, previousChild: oldActive ?? null } };
  }
  const panelId = uniqueId(result, "herdr-ui-panel"), stackId = uniqueId(result, "herdr-ui-body"), galleryId = uniqueId(result, "herdr-ui-gallery");
  const right = { id: panelId, type: "column", size: { px: 520 }, min: 340, max: 1200, children: [
    { id: uniqueId(result, "herdr-ui-navigation"), type: "block", size: { px: 36 }, content: { mod: names.launcher, props: { navigation: true } } },
    { id: stackId, type: "stack", active: galleryId, children: [{ id: galleryId, type: "block", content: { mod: names.gallery, props: { compact: true } } }] },
  ] };
  const wrapped = { ...result, id: uniqueId(result, "herdr-ui-workspace"), type: "row", divider: { width: 1, color: "border" }, children: [{ ...result, size: { weight: 1 } }, right] };
  return { tree: wrapped, integration: { layout: layoutName, panelId, stackId, galleryId, previousChild: null } };
}

function uniqueId(tree, base) { let name = base; for (let i = 2; findNode(tree, name); i++) name = `${base}-${i}`; return name; }

function saveState(home, state) { atomic(safePath(home, STATE), encoded(state), 0o600); }

function activate(home, state, runtime) {
  const status = runtime.status();
  if (!status) return { ready: false, message: "Installed and validated. Open Herdr, then run herdr-ui open." };
  if (!state.integration) {
    let layoutName = status.layout;
    const originalLayout = status.layout;
    if (["main", "terminals", "win98"].includes(layoutName)) {
      layoutName = availableName(home, "layouts", "herdr-ui");
      runtime.call(["do", "layout.clone", JSON.stringify({ name: originalLayout, as: layoutName })]);
    }
    const relative = `layouts/${layoutName}.json`;
    const file = safePath(home, relative);
    if (!fs.existsSync(file)) throw new Error("The current layout file is unavailable; keep the installation and retry herdr-ui open after choosing a local layout.");
    const bytes = read(file);
    const planned = planLayout(JSON.parse(bytes), state.names, layoutName);
    state.integration = { ...planned.integration, originalLayout, ownedLayout: layoutName !== originalLayout };
    state.files[relative] = { original: state.integration.ownedLayout ? null : bytes.toString("base64"), mode: 0o644, sha256: hash(bytes) };
    const writes = new Map([[relative, encoded(planned.tree)], [`mods/${state.names.launcher}/config.js`, Buffer.from(`export default ${JSON.stringify({ ...state.integration, gallery: state.names.gallery })};\n`)]]);
    transact(home, state, writes);
  }
  const integration = state.integration;
  if (runtime.status()?.layout !== integration.layout) runtime.call(["do", "layout.switch", JSON.stringify({ name: integration.layout })]);
  let selected = false;
  for (let i = 0; i < 30; i++) {
    if (runtime.call(["do", "layout.select", JSON.stringify({ stack: integration.stackId, child: integration.galleryId })], true) !== null) { selected = true; break; }
    pause(100);
  }
  if (!selected) return { ready: false, message: "Installed, but Herdr has not loaded the gallery layout. Retry herdr-ui open." };
  runtime.call(["do", "layout.show", JSON.stringify({ id: integration.panelId })]);
  runtime.call([]); // Opening the gallery explicitly reveals its Herdr window.
  const blockers = runtime.status()?.overlays ?? [];
  if (blockers.length) return { ready: false, message: `Gallery installed and selected. Close Herdr's open dialog (${blockers.join(", ")}), then run herdr-ui open.` };
  const request = crypto.randomUUID();
  for (let i = 0; i < 50; i++) {
    if (i % 10 === 0) runtime.call(["do", `${state.names.gallery}.gallery-ready:${request}`], true);
    const sharedFile = path.join(home, "shared.json");
    if (fs.existsSync(sharedFile)) {
      const snapshot = json(sharedFile)[`workbench.ui.gallery.${state.names.gallery}`]?.state;
      const current = runtime.status();
      if (snapshot?.request === request && snapshot.mounted && snapshot.layout === integration.layout && !current?.errors?.length && !current?.overlays?.length) return { ready: true, message: "Ready to explore: Herdr UI is open in the right-hand panel." };
    }
    pause(100);
  }
  return { ready: false, message: "Installed and selected; gallery rendering has not been acknowledged. Inspect Herdr, then retry herdr-ui open." };
}

export function installGallery({ homeDir, app, force = false, noOpen = false, dryRun = false, root = ROOT, runtime: providedRuntime } = {}) {
  const home = path.resolve(homeDir), runtime = providedRuntime ?? appRuntime(home, app);
  let state = loadState(home);
  const fresh = !state;
  if (!state) {
    state = { version: 1, names: { gallery: "herdr-ui", toast: "herdr-ui-toast", launcher: "herdr-ui-launcher" }, files: {}, integration: null };
    adoptLegacy(home, state);
    for (const [key, base] of Object.entries(state.names)) {
      const folder = `mods/${base}/`;
      if (fs.existsSync(path.join(home, "mods", base)) && !Object.keys(state.files).some(relative => relative.startsWith(folder))) state.names[key] = availableName(home, "mods", base);
    }
    state.createdDirectories = Object.values(state.names).filter(name => !fs.existsSync(path.join(home, "mods", name))).map(name => `mods/${name}`);
  }
  const writes = bundledWrites(home, state, root);
  // Preserve locally edited managed files before spending time on native checks.
  for (const [relative, meta] of Object.entries(state.files)) {
    if (!relative.startsWith("mods/")) continue;
    const current = read(safePath(home, relative));
    if ((current === null ? null : hash(current)) !== meta.sha256 && !force) throw new Error(`Local edits preserved: ${relative}. Review changes or use --force with a backup.`);
    if (!writes.has(relative)) writes.set(relative, null);
  }
  if (dryRun) return { status: "planned", ready: false, names: state.names, fileCount: writes.size, homeDir: home, message: `Gallery ${fresh ? "installation" : "update"} planned: ${writes.size} files in ${home}` };
  const checks = validateGallery(runtime, writes, state.names);
  state.validated = checks;
  state.packageVersion = json(path.join(root, "package.json")).version;
  const backup = transact(home, state, writes, { force });
  saveState(home, state);
  let opened = { ready: false, message: "Installed and validated. Run herdr-ui open when ready to explore." };
  if (!noOpen) opened = activate(home, state, runtime);
  return { status: fresh ? "installed" : "updated", ...opened, names: state.names, checks, layout: state.integration?.layout ?? null, homeDir: home, backup, commands: ["herdr-ui open", "herdr-ui update", "herdr-ui remove"] };
}

export function openGallery({ homeDir, app, dryRun = false, runtime: providedRuntime } = {}) {
  const home = path.resolve(homeDir), state = loadState(home);
  if (!state) throw new Error("No managed gallery installation found. Run herdr-ui install first.");
  if (dryRun) return { status: "planned", ready: false, layout: state.integration?.layout ?? null, message: "Would reveal the installed gallery; no files or UI were changed." };
  const runtime = providedRuntime ?? appRuntime(home, app);
  return { status: "installed", ...activate(home, state, runtime), names: state.names, layout: state.integration?.layout ?? null };
}

export function removeGallery({ homeDir, app, dryRun = false, runtime: providedRuntime } = {}) {
  const home = path.resolve(homeDir), state = loadState(home);
  if (!state) throw new Error("No managed gallery installation found; no files were removed.");
  for (const [relative, meta] of Object.entries(state.files)) {
    const bytes = read(safePath(home, relative));
    if ((bytes === null ? null : hash(bytes)) !== meta.sha256) throw new Error(`Local edits preserved: ${relative}. Restore/review this file before removing the gallery.`);
  }
  if (dryRun) {
    const fileCount = Object.keys(state.files).length;
    return { status: "planned", ready: false, fileCount, homeDir: home, message: `Gallery removal planned: ${fileCount} files in ${home}` };
  }
  const runtime = providedRuntime ?? appRuntime(home, app), status = runtime.status();
  if (status && state.integration?.ownedLayout && status.layout === state.integration.layout) runtime.call(["do", "layout.switch", JSON.stringify({ name: state.integration.originalLayout })]);
  const writes = new Map(Object.entries(state.files).map(([relative, meta]) => [relative, meta.original === null ? null : Buffer.from(meta.original, "base64")]));
  const backup = transact(home, state, writes);
  fs.rmSync(safePath(home, STATE));
  const prune = folder => {
    if (!fs.existsSync(folder) || fs.lstatSync(folder).isSymbolicLink()) return;
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) prune(file);
      else if (entry.isFile() && ["gpui-kit.d.ts", "herdr.d.ts", "jsconfig.json"].includes(entry.name)) fs.rmSync(file);
    }
    if (!fs.readdirSync(folder).length) fs.rmdirSync(folder);
  };
  for (const relative of state.createdDirectories ?? []) prune(safePath(home, relative));
  return { status: "removed", ready: false, message: "Gallery removed; pre-existing files and layout restored. Consumer mods and agent skills were kept.", backup };
}
