import { div, svg } from "gpui-kit";
import {
  Button as BaseButton,
  Progress,
  ProgressTrack,
  ProgressIndicator,
  h_flex,
  v_flex,
} from "gpui-base";
import { theme } from "herdr";
import { iconPath } from "./config.js";

const copiedState = new Map();
let copySequence = 0;

function toneColor(variant, t) {
  switch (variant) {
    case "primary":
      return t.accent;
    case "info":
      return t.ansi4 ?? t.accent;
    case "success":
      return t.ansi2 ?? t.done;
    case "warning":
      return t.ansi3 ?? t.working;
    case "error":
    case "danger":
      return t.ansi1 ?? t.blocked;
    case "working":
      return t.working ?? t.ansi4;
    case "blocked":
      return t.blocked ?? t.ansi1;
    case "done":
      return t.done ?? t.ansi2;
    case "neutral":
      return t.muted;
    default:
      if (typeof variant === "string") {
        if (t[variant]) return t[variant];
        if (variant.startsWith("#")) return variant;
      }
      return t.muted;
  }
}

function buttonColors(variant, selected, t) {
  switch (variant) {
    case "primary":
      return {
        bg: t.solid,
        fg: t.solid_foreground,
        border: null,
        hoverBg: t.solid,
        hoverFg: t.solid_foreground,
        hoverOpacity: 0.88,
      };
    case "outline":
      return {
        bg: selected ? t.selected : t.background,
        fg: t.foreground,
        border: selected ? t.accent : t.input,
        hoverBg: t.hover,
        hoverFg: t.foreground,
        hoverOpacity: null,
      };
    case "ghost":
      return {
        bg: selected ? t.selected : null,
        fg: selected ? t.foreground : t.muted,
        border: null,
        hoverBg: t.hover,
        hoverFg: t.foreground,
        hoverOpacity: null,
      };
    case "danger":
      return {
        bg: t.ansi1,
        fg: t.accent_foreground,
        border: null,
        hoverBg: t.ansi1,
        hoverFg: t.accent_foreground,
        hoverOpacity: 0.88,
      };
    case "secondary":
    default:
      return {
        bg: selected ? t.selected : t.raised,
        fg: t.foreground,
        border: selected ? t.accent : t.border,
        hoverBg: t.hover,
        hoverFg: t.foreground,
        hoverOpacity: null,
      };
  }
}

function buttonMetrics(size) {
  switch (size) {
    case "sm":
      return { h: 26, px: 8, text: 11, icon: 12, gap: 5, rounded: 5, box: 24 };
    case "lg":
      return { h: 38, px: 14, text: 13, icon: 15, gap: 7, rounded: 7, box: 36 };
    case "md":
    default:
      return { h: 32, px: 11, text: 12, icon: 14, gap: 6, rounded: 6, box: 30 };
  }
}

function isElement(value) {
  return Boolean(value && typeof value === "object" && typeof value.child === "function");
}

function slug(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "item";
}

/** Styled text primitive defaulting to theme foreground. */
export const text = (value, color, size = 12) =>
  div()
    .text_size(size)
    .text_color(color ?? theme().foreground)
    .child(String(value ?? ""));

/** Tinted SVG icon loaded from the configured UI icon prefix. */
export function Icon(name, size = 14, color = null) {
  const t = theme();
  return svg(iconPath(name))
    .size(size)
    .flex_none()
    .text_color(color ?? t.foreground);
}

/** Native GPU-animated spinner (zero JS timers). */
export function Spinner({ size = 14, color = null } = {}) {
  const t = theme();
  return svg(iconPath("spinner"))
    .size(size)
    .flex_none()
    .text_color(color ?? t.accent)
    .spin(900);
}

/** Styled button with semantic variants, sizes, icons, and loading state. */
export function Button(
  id,
  {
    label = "",
    variant = "secondary",
    size = "md",
    icon = null,
    iconRight = null,
    loading = false,
    disabled = false,
    selected = false,
    tooltip = "",
    onClick = () => {},
  } = {},
) {
  const t = theme();
  const c = buttonColors(variant, selected, t);
  const sz = buttonMetrics(size);
  const isDisabled = Boolean(disabled || loading);
  const hasLabel = label !== "" && label !== null && label !== undefined;

  const content = h_flex()
    .items_center()
    .justify_center()
    .gap(sz.gap)
    .when(Boolean(loading), el => el.child(Spinner({ size: sz.icon, color: c.fg })))
    .when(!loading && Boolean(icon), el => el.child(Icon(icon, sz.icon, c.fg)))
    .when(hasLabel, el =>
      el.child(
        div()
          .text_size(sz.text)
          .text_color(c.fg)
          .font_medium()
          .whitespace_nowrap()
          .child(String(label)),
      ),
    )
    .when(!loading && Boolean(iconRight), el => el.child(Icon(iconRight, sz.icon, c.fg)));

  return BaseButton.new(id)
    .h(sz.h)
    .px(sz.px)
    .flex_none()
    .rounded(sz.rounded)
    .flex()
    .items_center()
    .justify_center()
    .text_color(c.fg)
    .when(Boolean(c.bg), el => el.bg(c.bg))
    .when(Boolean(c.border), el => el.border_1().border_color(c.border))
    .disabled(isDisabled)
    .selected(Boolean(selected))
    .when(isDisabled, el => el.opacity(0.45))
    .when(!isDisabled, el =>
      el.cursor_pointer().hover(s => {
        if (c.hoverBg) s.bg(c.hoverBg);
        if (c.hoverFg) s.text_color(c.hoverFg);
        if (c.hoverOpacity !== null) s.opacity(c.hoverOpacity);
        return s;
      }),
    )
    .focus(s => s.border_1().border_color(t.accent))
    .when(Boolean(tooltip), el => el.tooltip(String(tooltip)))
    .accessibility_label(String(label || tooltip || id))
    .on_click((event, cx) => {
      if (!isDisabled) onClick?.(event, cx);
    })
    .child(content);
}

/** Square icon-only button with tooltip and accessible label. */
export function IconButton(
  id,
  {
    icon,
    label,
    variant = "ghost",
    size = "md",
    disabled = false,
    selected = false,
    onClick = () => {},
  } = {},
) {
  const t = theme();
  const c = buttonColors(variant, selected, t);
  const sz = buttonMetrics(size);
  const isDisabled = Boolean(disabled);
  const accessible = String(label || icon || id);

  return BaseButton.new(id)
    .size(sz.box)
    .flex_none()
    .rounded(sz.rounded)
    .flex()
    .items_center()
    .justify_center()
    .text_color(c.fg)
    .when(Boolean(c.bg), el => el.bg(c.bg))
    .when(Boolean(c.border), el => el.border_1().border_color(c.border))
    .disabled(isDisabled)
    .selected(Boolean(selected))
    .when(isDisabled, el => el.opacity(0.45))
    .when(!isDisabled, el =>
      el.cursor_pointer().hover(s => {
        if (c.hoverBg) s.bg(c.hoverBg);
        if (c.hoverFg) s.text_color(c.hoverFg);
        if (c.hoverOpacity !== null) s.opacity(c.hoverOpacity);
        return s;
      }),
    )
    .focus(s => s.border_1().border_color(t.accent))
    .when(Boolean(label), el => el.tooltip(String(label)))
    .accessibility_label(accessible)
    .on_click((event, cx) => {
      if (!isDisabled) onClick?.(event, cx);
    })
    .child(Icon(icon, sz.icon, c.fg));
}

/** Semantic status badge / tag / removable chip. */
export function Badge(
  labelText,
  { variant = "neutral", dot = false, spinning = false, onRemove = null, id = null } = {},
) {
  const t = theme();
  const tone = toneColor(variant, t);
  const textColor = variant === "neutral" ? t.foreground : tone;
  const removeId = id ? `${id}-remove` : `badge-remove-${slug(labelText)}`;

  return h_flex()
    .flex_none()
    .items_center()
    .gap(5)
    .px(7)
    .py(2)
    .rounded(999)
    .bg(t.raised)
    .border_1()
    .border_color(t.border)
    .when(Boolean(id), el => el.id(id))
    .when(Boolean(spinning), el => el.child(Spinner({ size: 11, color: tone })))
    .when(!spinning && Boolean(dot), el =>
      el.child(div().size(6).rounded(3).flex_none().bg(tone)),
    )
    .child(text(labelText, textColor, 11).font_medium().whitespace_nowrap())
    .when(typeof onRemove === "function", el =>
      el.child(
        BaseButton.new(removeId)
          .size(16)
          .flex_none()
          .rounded(8)
          .flex()
          .items_center()
          .justify_center()
          .cursor_pointer()
          .hover(s => s.bg(t.hover))
          .focus(s => s.border_1().border_color(t.accent))
          .accessibility_label(`Remove ${labelText}`)
          .on_mouse_down("left", (_event, cx) => cx.stop_propagation())
          .on_click(onRemove)
          .child(Icon("close", 10, t.muted)),
      ),
    );
}

export const Tag = Badge;
export const StatusPill = Badge;

/** Themed card container; chain `.child(...)` directly on the returned element. */
export function Card(
  id,
  {
    title = "",
    subtitle = "",
    extra = null,
    footer = null,
    padded = true,
    variant = "default",
    body = null,
  } = {},
) {
  const t = theme();
  const hasHeader = Boolean(title || subtitle || extra);

  let card = v_flex()
    .w_full()
    .min_w(0)
    .rounded(10)
    .when(Boolean(id), el => el.id(id));

  if (variant === "elevated" || variant === "raised") {
    card = card.bg(t.popover).border_1().border_color(t.border).shadow_sm();
  } else if (variant === "surface" || variant === "muted" || variant === "subtle") {
    card = card.bg(t.surface).border_1().border_color(t.border);
  } else if (variant === "ghost" || variant === "flat") {
    card = card.bg(t.surface);
  } else {
    card = card.bg(t.background).border_1().border_color(t.border);
  }

  if (padded) {
    card = card.p(14).gap(12);
  }

  if (hasHeader) {
    const header = h_flex()
      .w_full()
      .min_w(0)
      .items_start()
      .justify_between()
      .gap(10)
      .when(!padded, el => el.px(14).py(12).border_b(1).border_color(t.border))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .when(Boolean(title), el => el.child(text(title, t.foreground, 13.5).font_semibold().truncate()))
          .when(Boolean(subtitle), el => el.child(text(subtitle, t.muted, 11.5))),
      )
      .when(Boolean(extra), el => el.child(div().flex_none().child(extra)));
    card = card.child(header);
  }

  if (body) {
    card = card.child(body);
  }

  if (footer) {
    card = card.child(
      div()
        .w_full()
        .min_w(0)
        .border_t(1)
        .border_color(t.border)
        .when(padded, el => el.pt(10))
        .when(!padded, el => el.px(14).py(10))
        .child(footer),
    );
  }

  return card;
}

/** Titled section container with divider header; chain `.child(...)` onto the returned element. */
export function Section(id, { title, subtitle = "", extra = null } = {}) {
  const t = theme();
  return v_flex()
    .w_full()
    .min_w(0)
    .gap(10)
    .when(Boolean(id), el => el.id(id))
    .child(
      h_flex()
        .w_full()
        .min_w(0)
        .items_center()
        .justify_between()
        .gap(10)
        .pb(7)
        .border_b(1)
        .border_color(t.border)
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(2)
            .when(Boolean(title), el => el.child(text(title, t.foreground, 14).font_semibold().truncate()))
            .when(Boolean(subtitle), el => el.child(text(subtitle, t.muted, 11.5))),
        )
        .when(Boolean(extra), el => el.child(div().flex_none().child(extra))),
    );
}

/** Horizontal or vertical divider line, with optional centered text label. */
export function Divider({ vertical = false, label = "" } = {}) {
  const t = theme();
  if (vertical) {
    return div().w(1).self_stretch().min_h(12).flex_none().bg(t.border);
  }
  if (label) {
    return h_flex()
      .w_full()
      .items_center()
      .gap(10)
      .child(div().flex_1().h(1).bg(t.border))
      .child(text(label, t.dim, 10.5).font_medium().whitespace_nowrap())
      .child(div().flex_1().h(1).bg(t.border));
  }
  return div().w_full().h(1).flex_none().bg(t.border);
}

/** Inline semantic alert / callout banner with optional action and dismiss button. */
export function Alert(
  id,
  { variant = "info", title = "", description = "", action = null, onDismiss = null } = {},
) {
  const t = theme();
  const tone = toneColor(variant, t);
  const iconName = variant === "success" ? "check" : "alert";

  return h_flex()
    .w_full()
    .min_w(0)
    .items_stretch()
    .rounded(8)
    .border_1()
    .border_color(t.border)
    .bg(t.surface)
    .overflow_hidden()
    .role("alert")
    .when(Boolean(id), el => el.id(id))
    .child(div().w(3).self_stretch().flex_none().bg(tone))
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .items_start()
        .gap(10)
        .p(12)
        .child(div().pt(1).flex_none().child(Icon(iconName, 15, tone)))
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(3)
            .when(Boolean(title), el => el.child(text(title, t.foreground, 12.5).font_semibold()))
            .when(Boolean(description), el => el.child(text(description, t.muted, 11.5)))
            .when(Boolean(action), el => el.child(div().pt(4).child(action))),
        )
        .when(typeof onDismiss === "function", el =>
          el.child(
            IconButton(`${id ?? "alert"}-dismiss`, {
              icon: "close",
              label: "Dismiss",
              variant: "ghost",
              size: "sm",
              onClick: onDismiss,
            }),
          ),
        ),
    );
}

/** Centered empty-state panel with icon, message, and primary/secondary actions. */
export function EmptyState(
  id,
  { icon = "layers", title, description = "", action = null, secondaryAction = null } = {},
) {
  const t = theme();
  const hasActions = Boolean(action || secondaryAction);

  return v_flex()
    .w_full()
    .min_w(0)
    .items_center()
    .justify_center()
    .px(20)
    .py(28)
    .gap(10)
    .rounded(10)
    .border_1()
    .border_color(t.border)
    .bg(t.surface)
    .when(Boolean(id), el => el.id(id))
    .child(
      div()
        .size(40)
        .rounded(20)
        .bg(t.raised)
        .border_1()
        .border_color(t.border)
        .flex()
        .items_center()
        .justify_center()
        .child(Icon(icon, 18, t.muted)),
    )
    .child(text(title ?? "Nothing here yet", t.foreground, 14).font_semibold().text_center())
    .when(Boolean(description), el =>
      el.child(text(description, t.muted, 12).max_w(360).text_center()),
    )
    .when(hasActions, el =>
      el.child(
        h_flex()
          .items_center()
          .justify_center()
          .flex_wrap()
          .gap(8)
          .pt(4)
          .when(Boolean(action), row => row.child(action))
          .when(Boolean(secondaryAction), row => row.child(secondaryAction)),
      ),
    );
}

/** Native pulsing skeleton placeholder (zero JS timers). */
export function Skeleton({ width = null, height = 14, rounded = 6 } = {}) {
  const t = theme();
  return div()
    .h(height)
    .rounded(rounded)
    .bg(t.raised)
    .when(width !== null && width !== undefined, el => el.w(width))
    .when(width === null || width === undefined, el => el.w_full())
    .loop("opacity", { from: 0.35, to: 0.85, period: 1200 });
}

/** Accessible progress bar with optional label, percentage readout, and smooth native width transition. */
export function ProgressBar(
  id,
  { value = 0, max = 100, label = "", showPercent = false, variant = "primary" } = {},
) {
  const t = theme();
  const safeMax = Number.isFinite(max) && max > 0 ? max : 100;
  const pct = Math.max(0, Math.min(100, ((Number(value) || 0) / safeMax) * 100));
  const pctRounded = Math.round(pct);
  const fill = toneColor(variant, t);

  return v_flex()
    .w_full()
    .min_w(0)
    .gap(6)
    .when(Boolean(label) || Boolean(showPercent), el =>
      el.child(
        h_flex()
          .w_full()
          .items_center()
          .justify_between()
          .gap(8)
          .child(text(label || "", t.muted, 11.5).font_medium().truncate())
          .when(Boolean(showPercent), row =>
            row.child(text(`${pctRounded}%`, t.foreground, 11.5).font_medium().flex_none()),
          ),
      ),
    )
    .child(
      Progress.new(id)
        .w_full()
        .value(pct)
        .accessibility_label(label || `Progress ${pctRounded}%`)
        .child(
          ProgressTrack.new()
            .w_full()
            .h(8)
            .rounded(4)
            .bg(t.raised)
            .overflow_hidden()
            .child(
              ProgressIndicator.new()
                .h_full()
                .w(`${pct}%`)
                .rounded(4)
                .bg(fill)
                .transition("width", 220),
            ),
        ),
    );
}

/** KPI / Stat card with optional badge, comparison delta, sparkline/chart slot, and footer stats. */
export function StatCard(
  id,
  {
    title,
    value,
    comparison = "",
    description = "",
    tone = null,
    badge = null,
    chart = null,
    stats = [],
  } = {},
) {
  const t = theme();
  const accent = tone ? toneColor(tone, t) : null;
  const badgeEl =
    badge == null
      ? null
      : typeof badge === "string"
        ? Badge(badge, { variant: tone ?? "neutral" })
        : badge;

  return v_flex()
    .w_full()
    .min_w(0)
    .p(14)
    .gap(10)
    .rounded(10)
    .border_1()
    .border_color(t.border)
    .bg(t.background)
    .when(Boolean(id), el => el.id(id))
    .child(
      h_flex()
        .w_full()
        .min_w(0)
        .items_center()
        .justify_between()
        .gap(8)
        .child(text(title ?? "", t.muted, 12).font_medium().truncate())
        .when(Boolean(badgeEl), el => el.child(badgeEl)),
    )
    .child(
      h_flex()
        .w_full()
        .min_w(0)
        .items_end()
        .justify_between()
        .gap(10)
        .child(text(value ?? "—", accent ?? t.foreground, 26).font_semibold())
        .when(Boolean(comparison), el =>
          el.child(text(comparison, accent ?? t.muted, 11).font_medium().flex_none()),
        ),
    )
    .when(Boolean(description), el => el.child(text(description, t.muted, 11.5)))
    .when(Boolean(chart), el => el.child(chart))
    .when(Array.isArray(stats) && stats.length > 0, el =>
      el.child(
        h_flex()
          .w_full()
          .min_w(0)
          .border_t(1)
          .border_color(t.border)
          .pt(10)
          .gap(12)
          .children(
            stats.map(item =>
              v_flex()
                .flex_1()
                .min_w(0)
                .gap(3)
                .child(text(item.label ?? "", t.dim, 10.5).truncate())
                .child(text(item.value ?? "", t.foreground, 12.5).font_medium().truncate()),
            ),
          ),
      ),
    );
}

/** Bordered key/value description list supporting plain values or GPUI elements. */
export function KeyValue(items = [], { compact = false } = {}) {
  const t = theme();
  const px = compact ? 10 : 12;
  const py = compact ? 6 : 9;
  const labelSize = compact ? 11 : 12;
  const valueSize = compact ? 11.5 : 12;

  return v_flex()
    .w_full()
    .min_w(0)
    .rounded(8)
    .border_1()
    .border_color(t.border)
    .bg(t.background)
    .overflow_hidden()
    .children(
      items.map((raw, index) => {
        const entry = Array.isArray(raw) ? { label: raw[0], value: raw[1] } : raw ?? {};
        const keyLabel = entry.label ?? entry.key ?? "";
        const val = entry.value;
        const valColor = entry.tone ? toneColor(entry.tone, t) : t.foreground;

        return h_flex()
          .w_full()
          .min_w(0)
          .items_center()
          .justify_between()
          .gap(12)
          .px(px)
          .py(py)
          .when(index > 0, el => el.border_t(1).border_color(t.border))
          .child(text(keyLabel, t.muted, labelSize).flex_none())
          .child(
            isElement(val)
              ? div().flex_none().child(val)
              : text(val ?? "—", valColor, valueSize)
                  .font_medium()
                  .text_right()
                  .truncate()
                  .when(Boolean(entry.mono), el => el.font_family("Menlo")),
          );
      }),
    );
}

/** Clipboard copy button with native `cx.sleep` reset feedback (zero JS timers). */
export function CopyButton(
  id,
  { text: copyText = "", label = "Copy", copiedLabel = "Copied", onCopied = null } = {},
) {
  const isCopied = copiedState.has(id);

  return Button(id, {
    label: isCopied ? copiedLabel : label,
    variant: isCopied ? "secondary" : "outline",
    size: "sm",
    icon: isCopied ? "check" : "layers",
    tooltip: isCopied ? copiedLabel : "Copy to clipboard",
    onClick: (_event, cx) => {
      const payload = String(copyText ?? "");
      cx.write_to_clipboard(payload);
      const token = ++copySequence;
      copiedState.set(id, token);
      onCopied?.(payload, cx);
      cx.notify();
      cx.spawn(async asyncCx => {
        await asyncCx.sleep(1600);
        if (copiedState.get(id) === token) {
          copiedState.delete(id);
          try {
            asyncCx.notify();
          } catch {
            // View was closed or reloaded before reset completed.
          }
        }
      });
    },
  });
}

/** Monospace code snippet box with language header and optional one-click CopyButton. */
export function CodeBlock(id, { code = "", language = "", copyable = true } = {}) {
  const t = theme();
  const lines = String(code ?? "").split("\n");
  const showHeader = Boolean(language || copyable);

  return v_flex()
    .w_full()
    .min_w(0)
    .rounded(8)
    .border_1()
    .border_color(t.border)
    .bg(t.surface)
    .overflow_hidden()
    .when(Boolean(id), el => el.id(id))
    .when(showHeader, el =>
      el.child(
        h_flex()
          .w_full()
          .items_center()
          .justify_between()
          .gap(8)
          .px(10)
          .py(6)
          .bg(t.raised)
          .border_b(1)
          .border_color(t.border)
          .child(text(language || "code", t.dim, 10.5).font_medium())
          .when(Boolean(copyable), row =>
            row.child(CopyButton(`${id ?? "code"}-copy`, { text: code })),
          ),
      ),
    )
    .child(
      v_flex()
        .w_full()
        .min_w(0)
        .px(12)
        .py(10)
        .gap(2)
        .overflow_x_scroll()
        .bg(t.background)
        .children(
          lines.map(line =>
            div()
              .text_size(11.5)
              .font_family("Menlo")
              .text_color(t.foreground)
              .whitespace_nowrap()
              .child(line.length ? line : " "),
          ),
        ),
    );
}

/** Keyboard shortcut keycap badge (accepts a string or an array of key strings). */
export function Kbd(keys) {
  const t = theme();
  const cap = value =>
    div()
      .flex_none()
      .px(5)
      .py(2)
      .rounded(4)
      .bg(t.raised)
      .border_1()
      .border_color(t.border)
      .border_b(2)
      .text_size(10.5)
      .font_medium()
      .font_family("Menlo")
      .text_color(t.foreground)
      .whitespace_nowrap()
      .child(String(value ?? ""));

  if (Array.isArray(keys)) {
    return h_flex().flex_none().items_center().gap(3).children(keys.map(cap));
  }
  return cap(keys);
}

/** Horizontal breadcrumb trail with clickable ancestor items. */
export function Breadcrumb(id, items = []) {
  const t = theme();
  const children = [];

  items.forEach((raw, index) => {
    const item = typeof raw === "string" ? { label: raw } : raw ?? {};
    const itemLabel = String(item.label ?? "");
    const isLast = index === items.length - 1;

    if (index > 0) {
      children.push(Icon("chevron-right", 12, t.dim));
    }

    if (typeof item.onClick === "function" && !isLast) {
      children.push(
        BaseButton.new(`${id}-item-${item.id ?? index}`)
          .h(24)
          .px(6)
          .rounded(5)
          .flex()
          .items_center()
          .cursor_pointer()
          .hover(s => s.bg(t.hover))
          .focus(s => s.border_1().border_color(t.accent))
          .accessibility_label(itemLabel)
          .on_click(item.onClick)
          .child(
            h_flex()
              .items_center()
              .gap(4)
              .when(Boolean(item.icon), el => el.child(Icon(item.icon, 12, t.muted)))
              .child(text(itemLabel, t.muted, 11.5).font_medium().whitespace_nowrap()),
          ),
      );
    } else {
      children.push(
        h_flex()
          .items_center()
          .gap(4)
          .px(4)
          .py(2)
          .when(Boolean(item.icon), el =>
            el.child(Icon(item.icon, 12, isLast ? t.foreground : t.muted)),
          )
          .child(
            text(itemLabel, isLast ? t.foreground : t.muted, 11.5)
              .whitespace_nowrap()
              .when(isLast, el => el.font_semibold()),
          ),
      );
    }
  });

  return h_flex()
    .flex_wrap()
    .items_center()
    .gap(4)
    .role("navigation")
    .accessibility_label("Breadcrumb")
    .when(Boolean(id), el => el.id(id))
    .children(children);
}

/** Multi-step progress indicator showing completed, active, and upcoming steps. */
export function Steps(id, items = [], { current = 0 } = {}) {
  const t = theme();

  return h_flex()
    .w_full()
    .min_w(0)
    .items_start()
    .gap(8)
    .when(Boolean(id), el => el.id(id))
    .children(
      items.map((raw, index) => {
        const item = typeof raw === "string" ? { title: raw } : raw ?? {};
        const stepTitle = item.title ?? item.label ?? `Step ${index + 1}`;
        const stepDesc = item.description ?? "";
        const status =
          item.status ??
          (index < current ? "done" : index === current ? "current" : "pending");
        const isDone = status === "done" || status === "complete";
        const isCurrent = status === "current";
        const isError = status === "error";

        const circle = div()
          .size(22)
          .flex_none()
          .rounded(11)
          .flex()
          .items_center()
          .justify_center()
          .when(isDone, el => el.bg(t.ansi2).child(Icon("check", 12, t.accent_foreground)))
          .when(isError, el => el.bg(t.ansi1).child(Icon("close", 12, t.accent_foreground)))
          .when(isCurrent, el =>
            el.bg(t.accent).child(text(String(index + 1), t.accent_foreground, 11).font_semibold()),
          )
          .when(!isDone && !isError && !isCurrent, el =>
            el
              .bg(t.raised)
              .border_1()
              .border_color(t.border)
              .child(text(String(index + 1), t.muted, 11).font_medium()),
          );

        return v_flex()
          .flex_1()
          .min_w(0)
          .gap(6)
          .child(
            h_flex()
              .w_full()
              .items_center()
              .gap(6)
              .child(circle)
              .when(index < items.length - 1, el =>
                el.child(div().flex_1().h(2).rounded(1).bg(isDone ? t.ansi2 : t.border)),
              ),
          )
          .child(
            v_flex()
              .gap(2)
              .pr(6)
              .child(
                text(stepTitle, isDone || isCurrent ? t.foreground : t.muted, 12)
                  .truncate()
                  .when(isCurrent, el => el.font_semibold())
                  .when(!isCurrent, el => el.font_medium()),
              )
              .when(Boolean(stepDesc), el => el.child(text(stepDesc, t.dim, 10.5))),
          );
      }),
    );
}
