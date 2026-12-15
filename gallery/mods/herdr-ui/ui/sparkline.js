import { View, div, PathBuilder, Background } from "gpui-kit";
import { Button, Popup, h_flex, v_flex } from "gpui-base";
import { theme } from "herdr";
import { sparklineModel, hitSparkline, formatSparkValue } from "./sparkline-model.js";
import { text } from "./core.js";
import { scopeUI } from "./lifecycle.js";

const pct = value => `${value}%`;
const resolve = (value, t, fallback = t.accent) => t[value] ?? value ?? fallback;
const palette = ["ansi4", "ansi2", "ansi3", "ansi5", "ansi6", "ansi1"];

function line(body, points, color, width = 1) {
  if (!points.length) return;
  const p = PathBuilder.stroke(width).move_to(pct(points[0][0]), pct(points[0][1]));
  for (const [x, y] of points.slice(1)) p.line_to(pct(x), pct(y));
  body.child(window.paint_path(p.build(), color).absolute().inset_0());
}

function fill(body, points, color, opacity = 1) {
  const p = PathBuilder.fill().move_to(pct(points[0][0]), pct(points[0][1]));
  for (const [x, y] of points.slice(1)) p.line_to(pct(x), pct(y));
  p.close();
  body.child(window.paint_path(p.build(), Background.solid(color).opacity(opacity)).absolute().inset_0());
}

function rect(body, x, y, width, height, color, opacity = 1) {
  body.child(div().absolute().left(pct(x)).top(pct(y)).w(pct(Math.max(0, width))).h(pct(Math.max(0, height))).bg(color).opacity(opacity));
}

function marker(body, p, color, size = 5) {
  if (p) body.child(div().absolute().left(pct(p.x)).top(pct(p.y)).size(size).ml(-size / 2).mt(-size / 2).rounded(size / 2).bg(color));
}

/** Composable plain-JS sparkline controller; creates no native state or timers. */
export class SparklineController {
  constructor(options = {}) {
    this.hover = null;
    this.selected = null;
    this.options = {};
    this.configure(options);
  }

  init(options = {}) {
    this.configure(options);
  }

  configure(options = {}) {
    this.options = { ...this.options, ...options };
    this.options.id ??= "sparkline";
    this.model = sparklineModel(this.options.values, this.options);
    if (!this.model.known.some(p => p.index === this.hover)) this.hover = null;
    if (!this.model.known.some(p => p.index === this.selected)) this.selected = null;
  }

  blur() {
    this.hover = null;
  }

  snapshot() {
    const o = this.options, point = this.model.points[this.hover];
    return {
      id: o.id,
      type: this.model.type,
      label: o.label ?? "Recent history",
      domain: this.model.domain,
      sample_count: this.model.points.length,
      tooltip_enabled: o.tooltip !== false,
      inspected_index: this.hover,
      inspected_point: point ? {
        index: point.index,
        label: point.label,
        value: point.value,
        parts: point.parts ?? null,
        formatted: formatSparkValue(point.value, o),
      } : null,
      selected_index: this.selected,
      selected_value: this.selected == null ? null : this.model.points[this.selected]?.value ?? null,
    };
  }

  inspect(index, cx) {
    const next = this.model.known.some(p => p.index === index) ? index : null;
    if (next === this.hover) return;
    this.hover = next;
    this.options.onHover?.(this.snapshot().inspected_point);
    cx?.notify();
  }

  select(cx) {
    if (this.hover == null) return;
    this.selected = this.selected === this.hover ? null : this.hover;
    this.options.onSelect?.(this.selected == null ? null : this.snapshot().inspected_point);
    cx?.notify();
  }

  key(event, cx) {
    const indices = this.model.known.map(p => p.index), current = indices.indexOf(this.hover);
    if (["left", "up", "right", "down"].includes(event.key)) {
      const step = ["left", "up"].includes(event.key) ? -1 : 1;
      this.inspect(indices[Math.max(0, Math.min(indices.length - 1, current < 0 ? (step > 0 ? 0 : indices.length - 1) : current + step))], cx);
    } else if (event.key === "home") this.inspect(indices[0], cx);
    else if (event.key === "end") this.inspect(indices[indices.length - 1], cx);
    else if (event.key === "enter" || event.key === "space") this.select(cx);
    else if (event.key === "escape") { this.hover = null; this.selected = null; cx.notify(); }
    else if (event.key === "tab") { this.inspect(null, cx); return; }
    else return;
    cx.stop_propagation();
  }

  render(cx) {
    const o = this.options, m = this.model, t = theme();
    const color = resolve(o.color, t), negative = resolve(o.negativeColor, t, t.ansi1);
    const active = this.hover ?? this.selected, height = o.height ?? 34;
    const body = div().relative().size_full();
    const seriesColor = index => resolve(o.colors?.[index] ?? palette[index % palette.length], t);

    if (o.normalRange?.length === 2 && ["line", "area"].includes(m.type)) {
      const top = 100 - m.position(o.normalRange[1]), bottom = 100 - m.position(o.normalRange[0]);
      rect(body, 0, top, 100, Math.max(0, bottom - top), t.muted, .12);
    }
    if (["line", "area"].includes(m.type)) {
      for (const segment of m.segments) {
        if (m.type === "area" && segment.length > 1) {
          fill(body, [[segment[0].x, m.zero], ...segment.map(p => [p.x, p.y]), [segment[segment.length - 1].x, m.zero]], color, .12);
        }
        if (segment.length > 1) line(body, segment.map(p => [p.x, p.y]), color, 1.75);
        else marker(body, segment[0], color, 4);
      }
      if (o.showMinMax) { marker(body, m.min, negative, 4); marker(body, m.max, resolve(o.positiveColor, t, t.ansi2), 4); }
      if (o.showLast !== false) marker(body, m.last, color, 4);
      if (active != null) {
        const p = m.points[active];
        line(body, [[p.x, 0], [p.x, 100]], t.dim);
        marker(body, p, color, 7);
      }
    } else if (["bar", "column", "winLoss", "stackedColumn"].includes(m.type)) {
      const width = 100 / Math.max(1, m.points.length), gap = width * .12;
      for (const p of m.known) {
        const opacity = active == null || p.index === active ? 1 : .45;
        const x = p.index * width + gap, size = width - gap * 2;
        if (m.type === "stackedColumn") {
          let pos = 0, neg = 0;
          for (const [index, value] of (p.parts ?? [p.value]).entries()) {
            if (!Number.isFinite(value)) continue;
            const start = value >= 0 ? pos : neg, end = start + value;
            const a = 100 - m.position(start), b = 100 - m.position(end);
            rect(body, x, Math.min(a, b), size, Math.abs(a - b), seriesColor(index), opacity);
            if (value >= 0) pos = end; else neg = end;
          }
        } else if (m.type === "bar") {
          const zero = 100 - m.zero, end = m.position(p.value);
          rect(body, Math.min(zero, end), x, Math.abs(end - zero), size, p.value < 0 ? negative : color, opacity);
        } else {
          const tone = m.type === "winLoss"
            ? (p.value > 0 ? resolve(o.positiveColor, t, t.ansi2) : p.value < 0 ? negative : t.dim)
            : p.value < 0 ? negative : color;
          rect(body, x, p.value === 0 ? m.zero - 2 : Math.min(m.zero, p.y), size, p.value === 0 ? 4 : Math.abs(p.y - m.zero), tone, opacity);
        }
      }
      if (m.type === "bar") line(body, [[100 - m.zero, 0], [100 - m.zero, 100]], t.dim);
      else line(body, [[0, m.zero], [100, m.zero]], t.dim);
    } else if (m.type === "bullet") {
      for (const p of m.known.filter(p => p.index >= 2).sort((a, b) => b.value - a.value)) {
        rect(body, 0, 16, p.x, 68, t.muted, .12 + p.index * .04);
      }
      const actual = m.points[0], target = m.points[1];
      if (actual?.value != null) rect(body, 0, 35, actual.x, 30, color);
      if (target?.value != null) line(body, [[target.x, 8], [target.x, 92]], negative, 2);
      if (active != null) line(body, [[m.points[active].x, 0], [m.points[active].x, 100]], t.foreground);
    } else if (["pie", "donut"].includes(m.type)) {
      for (const p of m.known) {
        const steps = Math.max(2, Math.ceil(p.fraction * 64)), arc = [];
        for (let i = 0; i <= steps; i++) {
          const a = p.start + (p.end - p.start) * i / steps;
          arc.push([50 + Math.cos(a) * 48, 50 + Math.sin(a) * 48]);
        }
        if (m.type === "donut") {
          for (let i = steps; i >= 0; i--) {
            const a = p.start + (p.end - p.start) * i / steps;
            arc.push([50 + Math.cos(a) * 25, 50 + Math.sin(a) * 25]);
          }
        } else arc.push([50, 50]);
        fill(body, arc, seriesColor(p.index), active == null || p.index === active ? 1 : .4);
      }
    } else if (m.type === "boxPlot" && m.box) {
      const b = m.box, pos = m.position;
      line(body, [[pos(b.low), 50], [pos(b.high), 50]], color);
      rect(body, pos(b.q1), 20, pos(b.q3) - pos(b.q1), 60, color, .25);
      for (const value of [b.low, b.median, b.high]) line(body, [[pos(value), 12], [pos(value), 88]], color, 1.5);
      for (const value of b.outliers) marker(body, { x: pos(value), y: 50 }, negative, 4);
      if (active != null) marker(body, { x: m.points[active].x, y: 50 }, t.foreground, 6);
    }

    if (!m.known.length) {
      line(body, [[0, 50], [100, 50]], t.dim);
      body.child(text("No data", t.dim, 10).absolute().top(0).left(0));
    }

    body.id(`${o.id}-plot`)
      .on_mouse_move((event, cx) => this.inspect(hitSparkline(m, event.local_position.x / Math.max(1, event.bounds.width), event.local_position.y / Math.max(1, event.bounds.height)), cx))
      .on_hover((over, cx) => { if (!over) this.inspect(null, cx); });

    const canvas = div().relative().h(height).w_full().p(4).child(body);
    const trigger = Button.new(`${o.id}-inspect`).h(height)
      .when(["pie", "donut"].includes(m.type), el => el.w(height))
      .when(!["pie", "donut"].includes(m.type), el => el.w_full())
      .rounded(4).focus(s => s.bg(t.selected))
      .accessibility_label(`${o.label ?? "Recent history"}; ${m.type}; ${m.last ? "latest " + formatSparkValue(m.last.value, o) : "no data"}. Arrow keys inspect; Enter pins; Escape clears.`)
      .on_key_down((e, cx) => this.key(e, cx))
      .on_click((_e, cx) => { cx.stop_propagation(); this.select(cx); })
      .child(canvas);

    const point = m.points[this.hover];
    const root = div().id(o.id).w_full().h(height)
      .on_mouse_down_out((_e, cx) => { if (this.hover != null) this.inspect(null, cx); })
      .child(Popup.new(`${o.id}-tooltip`, trigger).anchor("bottom_left").when(Boolean(point) && o.tooltip !== false, el => el.content(
        v_flex().w(212).p(10).gap(6).rounded(7).border_1().border_color(t.input).bg(t.popover).text_color(t.foreground).role("tooltip")
          .child(text(o.label ?? "Recent history", t.muted, 11).truncate())
          .child(h_flex().gap(12).justify_between()
            .child(text(point.label, t.foreground, 12))
            .child(text(formatSparkValue(point.value, o), t.foreground, 12).font_semibold()))
          .when(point.fraction != null, el => el.child(text(`${(point.fraction * 100).toFixed(1)}% of total`, t.muted, 11)))
          .when(Boolean(point.parts), el => el.children((point.parts ?? []).map((value, index) => h_flex().gap(6).items_center()
            .child(div().size(5).rounded(3).bg(seriesColor(index)))
            .child(text(`${o.seriesNames?.[index] ?? "Series " + (index + 1)}: ${formatSparkValue(value, o)}`, t.muted, 11)))))
          .child(text(this.selected === this.hover ? "Pinned · click to unpin" : "Click to pin · arrows to inspect", t.dim, 10))
      )));

    scopeUI(`sparkline.${o.id}`, { mounted: true, ...this.snapshot() }, { expose: o.expose, scope: o.scope });
    return root;
  }

  close() {
    this.blur();
    if (this.options?.id) {
      scopeUI(`sparkline.${this.options.id}`, { mounted: false }, { expose: this.options.expose, scope: this.options.scope });
    }
  }
}

export default class Sparkline extends View {
  init(props) { this.controller = new SparklineController(props); }
  update(props) { this.controller.configure(props); }
  render(cx) { return this.controller.render(cx); }
  close() { this.controller?.close(); }
}
