import { checking, shared, setShared } from "herdr";
import { uiConfig } from "./config.js";
import { nextSnapshot, UI_STATE_PREFIX } from "./ui-state-model.js";

/**
 * Lifecycle coordinator for retained GPUI handles, states, entities, and controllers.
 * Call `host.use(controller, props, cx)` or `host.track(handle)` during `init()`,
 * then call `host.dispose()` once inside `View.close()`.
 */
export class UIHost {
  constructor() {
    this._tracked = [];
  }

  /** Track a retained handle/state/entity/controller for automatic disposal. */
  track(handle) {
    if (handle != null && !this._tracked.includes(handle)) {
      this._tracked.push(handle);
    }
    return handle;
  }

  /** Initialize a controller with `(props, cx)`, track it, and return it. */
  use(controller, props, cx) {
    if (controller == null) return controller;
    controller.init?.(props, cx);
    return this.track(controller);
  }

  /** Dispose every tracked controller/handle in reverse order and clear the list. */
  dispose() {
    const items = this._tracked.splice(0).reverse();
    for (const item of items) {
      try {
        if (typeof item?.close === "function") {
          item.close();
        } else if (typeof item?.release === "function") {
          item.release();
        }
      } catch {
        // Continue releasing remaining handles even if one fails.
      }
    }
  }

  /** Alias so nested UIHost instances can be tracked by an outer UIHost. */
  close() {
    this.dispose();
  }
}

/**
 * Opt-in scoped UI state publisher backed by Herdr's shared state store.
 * Publishes under `workbench.ui.<resolvedScope>` only when `options.expose` is truthy
 * and `herdr-app check` is not active.
 */
export function scopeUI(scope, state, options = {}) {
  if (checking() || !options?.expose) return null;
  const resolvedScope = options.scope || `${uiConfig().modName}.${scope}`;
  const key = UI_STATE_PREFIX + resolvedScope;
  const previous = shared(key);
  const value = state?.mounted === false ? { ...previous?.state, ...state } : state;
  const snapshot = nextSnapshot(previous, resolvedScope, value);
  if (snapshot) setShared(key, snapshot);
  return snapshot;
}
