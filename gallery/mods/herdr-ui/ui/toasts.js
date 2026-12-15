import { checking, closeOverlay, notify, openOverlay, settings } from "herdr";

const LEVELS = new Set(["info", "success", "warning", "error"]);

/**
 * Herdr UI toast transport: uses `notify()` for auto-expiring toasts and
 * `openOverlay("herdr-ui-toast")` for persistent (`timeout: null`) toasts.
 * Guards `checking()` so `herdr-app check` never spawns overlays or notifications.
 */
export function createToastTransport(config = {}) {
  const mod = config.mod ?? "herdr-ui-toast";
  const width = config.width ?? 360;
  const height = config.height ?? 88;
  return {
    post(options) {
      if (typeof checking === "function" && checking()) return options.id;
      if (options.timeout !== null) {
        return notify({
          title: options.title,
          body: options.description,
          level: options.level,
          timeout: options.timeout,
          ...(options.icon ? { icon: options.icon } : {}),
          ...(options.action ? { action: options.action } : {}),
        });
      }
      let at;
      try {
        const size = window.viewport_size();
        const zoom = settings().zoom;
        at = {
          x: Math.max(8, size.width - (width + 16) * zoom),
          y: Math.max(8, size.height - (height + 16) * zoom),
        };
      } catch {}
      return openOverlay({
        mod,
        kind: "window",
        key: options.id,
        width,
        height,
        ...(at ? { at } : {}),
        props: {
          title: options.title,
          body: options.description,
          level: options.level,
          persistent: true,
          ...(options.icon ? { icon: options.icon } : {}),
          ...(options.action ? { action: options.action } : {}),
        },
      });
    },
    remove(id) {
      if (typeof checking === "function" && checking()) return true;
      closeOverlay(id);
      return true;
    },
  };
}

/** Backwards-compatible alias for `createToastTransport`. */
export const createWorkbenchToastTransport = createToastTransport;

/** Small scoped adapter over GPUI Window or Herdr UI toasts. Call from events/tasks, never render. */
export class ToastCenter {
  constructor(prefix = `herdr-ui-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, transport = null) {
    this.prefix = prefix;
    this.ids = new Set();
    this.keys = new Map();
    this.transport = transport ?? {
      post: options => window.push_toast(options),
      remove: id => window.remove_toast(id),
    };
  }

  static workbench(prefix, config = {}) {
    return new ToastCenter(prefix, createToastTransport(config));
  }

  show({ title, description = "", level = "info", timeout = 3500, key = level, icon = undefined, action = undefined } = {}) {
    if (typeof title !== "string" || !title.trim()) throw new Error("A toast needs a title");
    if (!LEVELS.has(level)) throw new Error("Unknown toast level");
    const id = `${this.prefix}-${key}`;
    const previous = this.keys.get(id);
    if (previous) this.dismiss(previous);
    const payload = { id, title, description, level, timeout };
    if (icon !== undefined) payload.icon = icon;
    if (action !== undefined) payload.action = action;
    const result = this.transport.post(payload);
    this.ids.add(result);
    this.keys.set(id, result);
    return result;
  }

  replace(id, { title, description = "", level = "success", timeout = 3500, icon = undefined, action = undefined } = {}) {
    if (!this.ids.has(id)) throw new Error("Cannot replace another component’s toast");
    if (typeof title !== "string" || !title.trim()) throw new Error("A toast needs a title");
    if (!LEVELS.has(level)) throw new Error("Unknown toast level");
    this.transport.remove(id);
    const payload = { id, title, description, level, timeout };
    if (icon !== undefined) payload.icon = icon;
    if (action !== undefined) payload.action = action;
    const result = this.transport.post(payload);
    this.ids.delete(id);
    this.ids.add(result);
    for (const [key, value] of this.keys) if (value === id) this.keys.set(key, result);
    return result;
  }

  dismiss(id) {
    if (!this.ids.has(id)) return false;
    this.ids.delete(id);
    for (const [key, value] of this.keys) if (value === id) this.keys.delete(key);
    return this.transport.remove(id);
  }

  clear() {
    let removed = 0;
    for (const id of [...this.ids]) if (this.transport.remove(id)) removed++;
    this.ids.clear();
    this.keys.clear();
    return removed;
  }

  close() {
    return this.clear();
  }
}

export default ToastCenter;
