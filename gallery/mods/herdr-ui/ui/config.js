const DEFAULT_CONFIG = Object.freeze({
  iconPrefix: "mods/herdr-ui/ui/icons",
  modName: "herdr-ui",
});

let currentConfig = { ...DEFAULT_CONFIG };

/** Update runtime UI configuration (icon asset prefix and mod namespace). */
export function configureUI(overrides = {}) {
  if (overrides && typeof overrides === "object") {
    if (typeof overrides.iconPrefix === "string" && overrides.iconPrefix.trim()) {
      currentConfig.iconPrefix = overrides.iconPrefix.trim().replace(/\/+$/, "");
    }
    if (typeof overrides.modName === "string" && overrides.modName.trim()) {
      currentConfig.modName = overrides.modName.trim();
    }
  }
  return uiConfig();
}

/** Read a copy of the active UI configuration. */
export function uiConfig() {
  return {
    iconPrefix: currentConfig.iconPrefix,
    modName: currentConfig.modName,
  };
}

/** Resolve an icon name to its Herdr asset path under the configured prefix. */
export function iconPath(name) {
  const raw = String(name ?? "").trim();
  if (raw.includes("/") && raw.endsWith(".svg")) return raw;
  const clean = raw.replace(/^\/+/, "").replace(/\.svg$/, "");
  return `${currentConfig.iconPrefix}/${clean}.svg`;
}
