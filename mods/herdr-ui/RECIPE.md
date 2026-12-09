# Herdr UI Adoption Recipe

Drop native DaisyUI/shadcn-style GPUI components into any Herdr mod in 3 steps — no cross-mod `../` imports, no broken icon paths when cloning mods, and safe upstream updates.

---

## Step 1: Initialize `ui/` in your mod

```bash
# From npm / npx (or `node bin/herdr-ui.mjs` in a local clone)
npx herdr-ui init my-mod
```

This creates `mods/my-mod/ui/` with:
- `config.js` stamped with `iconPrefix: "mods/my-mod/ui/icons"` and `modName: "my-mod"` (automatically rewritten by Herdr's `mod.clone`).
- `lifecycle.js` (`UIHost`, `scopeUI`), `ui-state-model.js`, `core.js`, and base SVG icons.
- `manifest.json` (SHA-256 hashes of installed files) and `index.js` (auto-generated barrel exporting only installed modules).

---

## Step 2: Add components

Pick only what your mod uses (or pass `all`):

```bash
npx herdr-ui list
npx herdr-ui add my-mod data forms table chart charts tree-grid gantt structured-form master-detail comparison flow artifact tabs toasts
```

Dependencies (e.g., `table` -> `core` + `sparkline`, `artifact` -> all interactive block renderers) are resolved automatically, icons are copied into `mods/my-mod/ui/icons/`, and `mods/my-mod/ui/index.js` is regenerated with collision-free named exports.

To also install the standalone Agent Skill for coding agents:

```bash
npx herdr-ui skill install
```

---

## Step 3: Build & Verify

Import exclusively from `./ui/index.js`, track controllers in `UIHost`, and dispose in `close()`:

```js
import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import {
  UIHost,
  Card,
  Button,
  Badge,
  SelectController,
  openConfirmDialog,
  ToastCenter,
  createToastTransport,
} from "./ui/index.js";

export default class MyMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    this.toasts = new ToastCenter("my-mod", createToastTransport());
    this.env = this.ui.use(
      new SelectController(),
      {
        id: "env",
        value: "staging",
        options: [
          { value: "dev", label: "Development" },
          { value: "staging", label: "Staging" },
          { value: "prod", label: "Production" },
        ],
        onChange: () => cx.notify(),
      },
      cx
    );
  }

  render(cx) {
    return v_flex()
      .size_full()
      .p(16)
      .gap(12)
      .child(
        Card("deploy-card", {
          title: "Release Controls",
          extra: Badge("Ready", { variant: "success", dot: true }),
        })
          .child(this.env.render(cx))
          .child(
            Button("deploy-btn", {
              label: "Deploy",
              variant: "primary",
              onClick: () =>
                openConfirmDialog({
                  title: "Confirm deploy",
                  description: `Deploy to ${this.env.value}?`,
                  confirmLabel: "Deploy now",
                  onConfirm: () =>
                    this.toasts.show({
                      title: "Deploy started",
                      description: `Target: ${this.env.value}`,
                      level: "success",
                    }),
                }),
            })
          )
      );
  }

  close() {
    this.ui.dispose();
  }
}
```

Check your mod with Herdr before opening it:

```bash
herdr-app check ~/.config/herdr-app/mods/my-mod
```

---

## Maintaining & Updating

You own the copied files in `mods/my-mod/ui/` and can customize them freely.

```bash
# Inspect clean / modified / outdated files against the registry
npx herdr-ui diff my-mod

# Pull upstream registry fixes for clean files while preserving your local edits
npx herdr-ui update my-mod

# Overwrite local edits too
npx herdr-ui update my-mod --force
```
