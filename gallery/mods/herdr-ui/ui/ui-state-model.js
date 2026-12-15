// JSON-only, deterministic snapshots. History records changed paths, not old input values.
export const UI_STATE_PREFIX = "workbench.ui.";

export function plainState(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (["string", "boolean"].includes(typeof value)) return value;
  if (Array.isArray(value)) return value.map(plainState);
  if (value instanceof Set) return [...value].map(plainState);
  if (value instanceof Map) return plainState(Object.fromEntries(value));
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== "object") return null;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .filter(key => value[key] !== undefined && typeof value[key] !== "function")
      .map(key => [key, plainState(value[key])]),
  );
}

function changedPaths(before, after, path = "") {
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  if (
    !before ||
    !after ||
    typeof before !== "object" ||
    typeof after !== "object" ||
    Array.isArray(before) ||
    Array.isArray(after)
  ) {
    return [path || "$"];
  }
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .sort()
    .flatMap(key => changedPaths(before[key], after[key], path ? `${path}.${key}` : key));
}

export function nextSnapshot(previous, scope, value, now = Date.now()) {
  const state = plainState(value);
  if (previous?.schema_version === 1 && JSON.stringify(previous.state) === JSON.stringify(state)) {
    return null;
  }
  const revision = (Number.isSafeInteger(previous?.revision) ? previous.revision : 0) + 1;
  const paths = changedPaths(previous?.state, state);
  const event = {
    revision,
    at: now,
    changed_paths: paths.slice(0, 64),
    truncated: paths.length > 64,
  };
  return {
    schema_version: 1,
    scope,
    revision,
    updated_at: now,
    state,
    changes: [...(Array.isArray(previous?.changes) ? previous.changes : []).slice(-23), event],
  };
}
