# Herdr UI Toast

A notification card for Herdr that shows what happened at a glance: a colored level label (Success, Info, Warning, Error), a bold title, one line of detail, a status icon and a close button, all in your theme's colors. Any mod can post one, and a layout can make it the renderer for every notification.

![Herdr UI Toast](preview.png)

## What you see

One card per notification, left to right inside a rounded rectangle (9 px corners, 14 px horizontal and 12 px vertical padding, 12 px gaps, `popover` fill, a 1 px border in the level's color):

- **Status icon:** a 30 px rounded square (7 px corners, `raised` fill) holding an 18 px Lucide-style icon in the level color: `success.svg` (check circle), `info.svg`, `warning.svg` (triangle) or `error.svg` (x circle). A custom `icon` image replaces it.
- **Text:** the level name in 11 px semibold level color, then the title in 13 px semibold `foreground` on the same line; under it the body in 12 px `muted`. Title and body truncate to one line each and show the full text as a tooltip.
- **Close button:** a 24 px square on the right with a 13 px `close.svg` in `muted`, turning `foreground` on a `hover` fill.

Level colors come from the theme: Info `ansi4` (blue), Success `ansi2` (green), Warning `ansi3` (amber), Error `ansi1` (red), so they follow light and dark themes. The level label is a second cue besides color.

A login notification whose body reads `<machine> needs login; run hc machine login <machine>` instead shows "<machine> needs a login" and a small **Copy login command** button (20 px high, 11 px text) that copies `hc machine login <machine>` and then reads "Copied".

## How it behaves

- **Dismiss:** the close button or Escape closes the card (`closeOverlay(props().overlay)`).
- **Action:** when the notification carries an `action: { name, args }`, the whole card shows a pointer and a `hover` fill; clicking it runs that command and closes the card.
- **Accessibility:** errors and warnings have the `alert` role, info and success `status`; the label reads "Level: title. body"; the close button is labelled ("Dismiss error notification") and the copy button has the command as its tooltip.
- **Size:** fills the overlay it is opened in; with `fitHeight: true` it keeps at least 70 px and its own height.
- It never opens anything by itself and does not touch Herdr's shipped `toast` mod.

## Built from

- `mods/herdr-ui-toast/`: `main.js` (one `View`, about 30 lines), `mod.json` (`{ "place": "none" }`), and five SVGs: `info.svg`, `success.svg`, `warning.svg`, `error.svg`, `close.svg` (Lucide, ISC licence).
- Imports: `gpui-kit` (`View`, `div`, `svg`, `image`), `gpui-base` (`Button`, `h_flex`, `v_flex`), `herdr` (`props`, `closeOverlay`, `run`, `theme`).
- Props: `{ level, title, body, icon, action: { name, args }, fitHeight, overlay }`; an unknown `level` falls back to `info`.
- Two ways to use it:
  - As the renderer for every notification: set the layout root's `"toast": "herdr-ui-toast"`. Herdr's own messages and every `notify()` then use this card.
  - From a mod: `openOverlay({ mod: "herdr-ui-toast", kind: "window", width: 360, height: 88, props: { level: "success", title: "Saved", body: "3 files written." } })`. The Herdr UI component library's `createToastTransport()` / `ToastCenter` does this for persistent (`timeout: null`) toasts and sends timed ones through `notify()`.
- No network, no `exec`, no files outside its own folder.

## Watch out

- Icon paths are home-relative (`mods/herdr-ui-toast/<level>.svg`). If you install it under another folder name, change those two `svg(...)` paths too.
- Title and body are single lines; long text is cut with an ellipsis and only readable in the tooltip.
- Opened as a `window` overlay without `width`/`height`, it sizes to its content; give it a size (360×88 is the transport default).
- `at` positions for windows are in unzoomed window px while `width`/`height` scale with zoom; multiply offsets by `settings().zoom` when stacking several cards.

## Done when

- `herdr-app check mods/herdr-ui-toast` passes.
- With the layout root's `"toast": "herdr-ui-toast"`, a `notify({ title: "Saved", body: "3 files written.", level: "success" })` shows a green-bordered card with "Success", the title, the body and a check icon.
- Each of the four levels shows its own label, icon and border color in light and dark themes.
- Escape and the close button both close the card; a card with an `action` runs that command when clicked and closes.
- A body of `devbox needs login; run hc machine login devbox` shows "devbox needs a login" and a button that copies `hc machine login devbox`.
