# Herdr UI Toast (`herdr-ui-toast`)

Native GPUI notification renderer for `herdr-ui` mods. Install into `~/.config/herdr-app/mods/herdr-ui-toast` (or `$HERDR_APP_HOME/mods/herdr-ui-toast`) and optionally select it via your Herdr layout's root `toast` field.

Info uses theme `ansi4` (blue), success `ansi2` (green), warning `ansi3` (amber), and error `ansi1` (red). Colors follow the active light/dark theme, with level labels and Lucide-style status icons as a secondary cue. The shipped Herdr toast mod stays intact.

Both timed `notify()` toasts and persistent (`timeout: null`) overlays opened by `createToastTransport()` / `createWorkbenchToastTransport()` use this view (`mod: "herdr-ui-toast"` by default). Supports command actions, custom images, login-command copy, keyboard (`Escape`) dismissal, and an explicit close button. Status icon paths follow the Lucide icon set used by Herdr (ISC license, https://lucide.dev/license).
