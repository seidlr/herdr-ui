import { View, div } from "gpui-kit";
import {
  Button as NativeButton,
  ScrollHandle,
  h_flex,
  v_flex,
} from "gpui-base";
import { settings, theme } from "herdr";
import { scopeUI } from "./lifecycle.js";
import { Badge, Button, EmptyState, Icon, Spinner, text } from "./core.js";
import {
  TIMELINE_STATUSES,
  TimelineGanttModel,
  formatTimelineDuration,
  formatTimelineTick,
  getTimelineStatusMeta,
} from "./timeline-gantt-model.js";

export {
  TIMELINE_STATUSES,
  TimelineGanttModel,
  computeBarGeometry,
  computeMilestoneGeometry,
  computeTimeBounds,
  computeTimeTicks,
  formatTimelineDuration,
  formatTimelineTick,
  getTimelineStatusMeta,
  normalizeMilestone,
  normalizeTimelineItem,
  normalizeTimelineKey,
  panWindow,
  toEpochMs,
  zoomWindow,
} from "./timeline-gantt-model.js";

const pct = value => `${value}%`;

function releaseSafe(handle) {
  try { handle?.release?.(); } catch { /* ignore already-released handles */ }
}

function resolveStatusColor(status, t) {
  const meta = getTimelineStatusMeta(status);
  return t[meta.themeToken] ?? t[meta.fallbackToken] ?? t.accent;
}

/**
 * Multi-instance-safe native GPUI Gantt / Execution Timeline controller.
 * Renders parallel tracks/lanes, horizontal time bars with clipping awareness,
 * point-in-time milestone markers, zoom/pan/fitAll controls, keyboard & hover inspection,
 * and responsive compact lane layout at 340–420px.
 */
export class TimelineGanttController {
  init(props = {}, cx) {
    this.id = props?.id ?? "timeline-gantt";
    this.title = props?.title ?? "";
    this.subtitle = props?.subtitle ?? "";
    this.showStatusFilters = props?.showStatusFilters !== false;
    this.showInspector = props?.showInspector !== false;
    this.maxHeight = props?.maxHeight ?? 380;
    this.emptyTitle = props?.emptyTitle ?? "No timeline entries";
    this.emptyBody = props?.emptyBody ?? "Add parallel tasks or milestones to inspect execution over time.";
    this.onSelect = props?.onSelect ?? null;
    this.onHover = props?.onHover ?? null;
    this.expose = Boolean(props?.expose);
    this.scope = props?.scope ?? null;

    this.model = new TimelineGanttModel({
      id: this.id,
      tracks: props?.tracks ?? props?.lanes ?? [],
      items: props?.items ?? [],
      milestones: props?.milestones ?? [],
      window: props?.window ?? null,
      statusFilter: props?.statusFilter ?? "all",
      selectedId: props?.selectedId ?? null,
      compactBreakpoint: props?.compactBreakpoint ?? 420,
      containerWidth: props?.width ?? 640,
      minSpan: props?.minSpan ?? 100,
    });

    this.focusHandle = cx?.focus_handle?.() ?? null;
    this.scrollHandle = ScrollHandle.new();
    return this;
  }

  update(props) {
    if (!props) return;
    if (props.tracks !== undefined || props.lanes !== undefined || props.items !== undefined || props.milestones !== undefined) {
      this.model.setData({
        tracks: props.tracks ?? props.lanes,
        items: props.items,
        milestones: props.milestones,
      });
    }
    if (props.title !== undefined) this.title = props.title;
    if (props.subtitle !== undefined) this.subtitle = props.subtitle;
    if (props.statusFilter !== undefined) this.model.setStatusFilter(props.statusFilter);
    if (props.window !== undefined && Array.isArray(props.window)) {
      this.model.setWindow(props.window[0], props.window[1]);
    }
  }

  zoomIn(cx = null, factor = 0.65) {
    this.model.zoomIn(factor);
    cx?.notify?.();
  }

  zoomOut(cx = null, factor = 1 / 0.65) {
    this.model.zoomOut(factor);
    cx?.notify?.();
  }

  pan(deltaFraction, cx = null) {
    this.model.pan(deltaFraction);
    cx?.notify?.();
  }

  fitAll(cx = null) {
    this.model.fitAll();
    cx?.notify?.();
  }

  nextItem(cx = null) {
    const entry = this.model.nextItem();
    this.onHover?.(entry, cx);
    cx?.notify?.();
    return entry;
  }

  prevItem(cx = null) {
    const entry = this.model.prevItem();
    this.onHover?.(entry, cx);
    cx?.notify?.();
    return entry;
  }

  selectItem(id, cx = null) {
    const entry = this.model.selectItem(id);
    this.onSelect?.(entry, cx);
    cx?.notify?.();
    return entry;
  }

  handleKey(key, cx = null) {
    const result = this.model.handleKey(key);
    if (!result.handled) return result;
    if (result.action === "select_item") this.onSelect?.(result.entry, cx);
    else if (["next_item", "prev_item", "first_item", "last_item"].includes(result.action)) {
      this.onHover?.(result.entry, cx);
    } else if (result.action === "clear") {
      this.onHover?.(null, cx);
      this.onSelect?.(null, cx);
    }
    cx?.notify?.();
    return result;
  }

  snapshot() {
    return this.model.snapshot();
  }

  _renderGridLines(ticks, t) {
    return ticks.map((tick, index) =>
      div()
        .id(`${this.id}-grid-${index}`)
        .absolute()
        .top(0)
        .bottom(0)
        .left(pct(tick.pct))
        .w(1)
        .bg(t.border)
        .opacity(0.45),
    );
  }

  _renderMilestoneMarker(ms, t) {
    if (!ms.geometry.visible) return null;
    const tone = resolveStatusColor(ms.status, t);
    const active = this.model.selectedId === ms.id || this.model.hoveredId === ms.id;
    const tip = `${ms.label} · ${ms.statusMeta.label}`;

    return NativeButton.new(`${this.id}-ms-${ms.id}`)
      .absolute()
      .left(pct(ms.geometry.leftPct))
      .top(4)
      .ml(-8)
      .size(16)
      .rounded(8)
      .flex()
      .items_center()
      .justify_center()
      .bg(active ? t.accent : t.background)
      .border_2()
      .border_color(active ? t.accent : tone)
      .cursor_pointer()
      .tooltip(tip)
      .accessibility_label(`Milestone: ${tip}`)
      .on_hover((hovered, innerCx) => {
        if (hovered && this.model.hoveredId !== ms.id) {
          this.model.setHover(ms.id);
          this.onHover?.(ms, innerCx);
          innerCx.notify();
        } else if (!hovered && this.model.hoveredId === ms.id) {
          this.model.setHover(null);
          innerCx.notify();
        }
      })
      .on_click((_e, innerCx) => {
        this.focusHandle?.focus?.();
        this.selectItem(ms.id, innerCx);
      })
      .child(
        div()
          .size(6)
          .rounded(1)
          .bg(active ? t.accent_foreground : tone),
      );
  }

  _renderBar(bar, compact, t) {
    const g = bar.geometry;
    if (!g.visible) return null;
    const tone = resolveStatusColor(bar.status, t);
    const isSelected = this.model.selectedId === bar.id;
    const isHovered = this.model.hoveredId === bar.id;
    const durationText = formatTimelineDuration(g.durationMs);
    const tip = `${bar.label} (${bar.statusMeta.label}) · ${durationText}`;
    const showInlineLabel = g.widthPct >= (compact ? 18 : 12);

    return NativeButton.new(`${this.id}-bar-${bar.id}`)
      .absolute()
      .left(pct(g.leftPct))
      .w(pct(g.widthPct))
      .top(compact ? 4 : 6)
      .h(compact ? 22 : 24)
      .px(5)
      .rounded(g.clippedLeft || g.clippedRight ? 2 : 5)
      .bg(tone)
      .opacity(isSelected || isHovered ? 1 : 0.86)
      .border_1()
      .border_color(isSelected ? t.foreground : (isHovered ? t.accent : tone))
      .flex()
      .items_center()
      .gap(4)
      .overflow_hidden()
      .cursor_pointer()
      .tooltip(tip)
      .accessibility_label(tip)
      .on_hover((hovered, innerCx) => {
        if (hovered && this.model.hoveredId !== bar.id) {
          this.model.setHover(bar.id);
          this.onHover?.(bar, innerCx);
          innerCx.notify();
        } else if (!hovered && this.model.hoveredId === bar.id) {
          this.model.setHover(null);
          innerCx.notify();
        }
      })
      .on_click((_e, innerCx) => {
        this.focusHandle?.focus?.();
        this.selectItem(bar.id, innerCx);
      })
      .when(g.clippedLeft, el => el.child(text("‹", t.accent_foreground, 10).flex_none()))
      .when(g.widthPct >= (compact ? 14 : 9), el =>
        el.child(
          bar.status === "running"
            ? Spinner({ size: 10, color: t.accent_foreground })
            : Icon(bar.statusMeta.icon, 10, t.accent_foreground),
        ),
      )
      .when(showInlineLabel, el =>
        el.child(
          text(bar.label, t.accent_foreground, compact ? 10 : 10.5)
            .font_medium()
            .truncate()
            .flex_1(),
        ),
      )
      .when(g.clippedRight, el => el.child(text("›", t.accent_foreground, 10).flex_none()));
  }

  _renderLane(lane, ticks, compact, t) {
    const trackArea = div()
      .id(`${this.id}-track-${lane.id}`)
      .relative()
      .flex_1()
      .min_w(0)
      .h(compact ? 30 : 36)
      .bg(t.surface)
      .rounded(compact ? 5 : 0)
      .overflow_hidden()
      .children(this._renderGridLines(ticks, t))
      .children(lane.bars.map(bar => this._renderBar(bar, compact, t)).filter(Boolean))
      .children(lane.milestones.map(ms => this._renderMilestoneMarker(ms, t)).filter(Boolean));

    if (compact) {
      return v_flex()
        .id(`${this.id}-lane-${lane.id}`)
        .w_full()
        .min_w(0)
        .px(10)
        .py(7)
        .gap(4)
        .border_b(1)
        .border_color(t.border)
        .child(
          h_flex()
            .w_full()
            .min_w(0)
            .items_center()
            .justify_between()
            .gap(6)
            .child(text(lane.label, t.foreground, 11.5).font_medium().truncate())
            .child(text(`${lane.bars.length + lane.milestones.length}`, t.dim, 10.5).flex_none()),
        )
        .child(trackArea);
    }

    return h_flex()
      .id(`${this.id}-lane-${lane.id}`)
      .w_full()
      .min_w(0)
      .items_stretch()
      .border_b(1)
      .border_color(t.border)
      .child(
        v_flex()
          .w(136)
          .flex_none()
          .px(10)
          .py(6)
          .justify_center()
          .gap(1)
          .bg(t.background)
          .border_r(1)
          .border_color(t.border)
          .child(text(lane.label, t.foreground, 11.5).font_medium().truncate().tooltip(lane.label))
          .when(Boolean(lane.subtitle), el =>
            el.child(text(lane.subtitle, t.dim, 10).truncate()),
          ),
      )
      .child(trackArea);
  }

  _renderInspector(entry, bounds, t) {
    if (!entry) {
      return h_flex()
        .id(`${this.id}-inspector-empty`)
        .w_full()
        .min_w(0)
        .px(12)
        .py(8)
        .items_center()
        .justify_between()
        .gap(8)
        .bg(t.surface)
        .border_t(1)
        .border_color(t.border)
        .child(text("Hover or focus timeline and press ←/→ to inspect items.", t.dim, 11).truncate())
        .child(text("+/- zoom · 0 fit", t.dim, 10.5).flex_none());
    }

    const span = bounds.span || 1;
    const startLabel = formatTimelineTick(entry.start, span, bounds.min);
    const endLabel = formatTimelineTick(entry.end, span, bounds.min);
    const timing = entry.kind === "milestone"
      ? `Milestone @ ${startLabel}`
      : `${startLabel} → ${endLabel} (${formatTimelineDuration(entry.end - entry.start)})`;

    return h_flex()
      .id(`${this.id}-inspector`)
      .w_full()
      .min_w(0)
      .flex_wrap()
      .px(12)
      .py(8)
      .items_center()
      .justify_between()
      .gap(8)
      .bg(t.surface)
      .border_t(1)
      .border_color(t.border)
      .child(
        h_flex()
          .min_w(0)
          .items_center()
          .gap(7)
          .child(
            Badge(entry.statusMeta.label, {
              variant: entry.statusMeta.badgeVariant,
              dot: true,
              spinning: entry.status === "running",
            }),
          )
          .child(text(entry.label, t.foreground, 12).font_semibold().truncate())
          .when(Boolean(entry.laneId), el => el.child(text(`· ${entry.laneId}`, t.muted, 11).truncate())),
      )
      .child(text(timing, t.muted, 11).font_medium().flex_none());
  }

  render(cx) {
    const t = theme();
    const view = this.model.layout();
    const snap = this.snapshot();
    const compact = view.compact;

    scopeUI(
      `timeline_gantt.${this.id}`,
      { mounted: true, ...snap },
      { expose: this.expose, scope: this.scope },
    );

    const statusKeys = ["all", ...Object.keys(TIMELINE_STATUSES)];
    const isZoomed = view.zoomLevel > 1.01;

    const axisRow = h_flex()
      .id(`${this.id}-axis`)
      .w_full()
      .min_w(0)
      .h(26)
      .items_center()
      .bg(t.raised)
      .border_b(1)
      .border_color(t.border)
      .when(!compact, el =>
        el.child(
          div()
            .w(136)
            .flex_none()
            .px(10)
            .border_r(1)
            .border_color(t.border)
            .child(text("Track", t.muted, 10.5).font_medium()),
        ),
      )
      .child(
        div()
          .relative()
          .flex_1()
          .min_w(0)
          .h_full()
          .when(compact, el => el.mx(10))
          .children(
            view.ticks.map((tick, idx) => {
              const isLast = idx === view.ticks.length - 1;
              return div()
                .id(`${this.id}-tick-${idx}`)
                .absolute()
                .top(5)
                .when(!isLast, el => el.left(pct(tick.pct)))
                .when(isLast, el => el.right(0))
                .child(text(tick.label, t.dim, 10).whitespace_nowrap());
            }),
          ),
      );

    return v_flex()
      .id(this.id)
      .w_full()
      .min_w(0)
      .rounded(10)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .overflow_hidden()
      .on_size_change(({ width }, innerCx) => {
        const logical = width / settings().zoom;
        if (Math.abs((this.model.containerWidth ?? 0) - logical) > 1) {
          this.model.setWidth(logical);
          innerCx.notify();
        }
      })
      .child(
        v_flex()
          .w_full()
          .min_w(0)
          .p(12)
          .gap(8)
          .border_b(1)
          .border_color(t.border)
          .child(
            h_flex()
              .w_full()
              .min_w(0)
              .flex_wrap()
              .items_center()
              .justify_between()
              .gap(8)
              .child(
                v_flex()
                  .flex_1()
                  .min_w(120)
                  .gap(2)
                  .when(Boolean(this.title), el => el.child(text(this.title, t.foreground, 13.5).font_semibold().truncate()))
                  .when(Boolean(this.subtitle), el => el.child(text(this.subtitle, t.muted, 11))),
              )
              .child(
                h_flex()
                  .flex_wrap()
                  .items_center()
                  .gap(4)
                  .child(Badge(`${view.zoomLevel}x`, { variant: isZoomed ? "info" : "neutral" }))
                  .child(
                    Button(`${this.id}-pan-left`, {
                      label: "‹",
                      variant: "outline",
                      size: "sm",
                      disabled: !isZoomed,
                      tooltip: "Pan earlier",
                      onClick: (_e, innerCx) => this.pan(-0.25, innerCx),
                    }),
                  )
                  .child(
                    Button(`${this.id}-zoom-in`, {
                      label: "+",
                      variant: "outline",
                      size: "sm",
                      tooltip: "Zoom in",
                      onClick: (_e, innerCx) => this.zoomIn(innerCx),
                    }),
                  )
                  .child(
                    Button(`${this.id}-zoom-out`, {
                      label: "−",
                      variant: "outline",
                      size: "sm",
                      disabled: !isZoomed,
                      tooltip: "Zoom out",
                      onClick: (_e, innerCx) => this.zoomOut(innerCx),
                    }),
                  )
                  .child(
                    Button(`${this.id}-fit`, {
                      label: "Fit",
                      variant: "outline",
                      size: "sm",
                      disabled: !isZoomed,
                      tooltip: "Fit entire timeline",
                      onClick: (_e, innerCx) => this.fitAll(innerCx),
                    }),
                  )
                  .child(
                    Button(`${this.id}-pan-right`, {
                      label: "›",
                      variant: "outline",
                      size: "sm",
                      disabled: !isZoomed,
                      tooltip: "Pan later",
                      onClick: (_e, innerCx) => this.pan(0.25, innerCx),
                    }),
                  ),
              ),
          )
          .when(this.showStatusFilters, box =>
            box.child(
              h_flex()
                .w_full()
                .flex_wrap()
                .gap(4)
                .children(
                  statusKeys.map(key => {
                    const active = this.model.statusFilter === key;
                    const label = key === "all" ? "All" : TIMELINE_STATUSES[key].label;
                    return Button(`${this.id}-filter-${key}`, {
                      label,
                      variant: active ? "secondary" : "ghost",
                      size: "sm",
                      selected: active,
                      onClick: (_e, innerCx) => {
                        this.model.setStatusFilter(key);
                        innerCx.notify();
                      },
                    });
                  }),
                ),
            ),
          ),
      )
      .child(axisRow)
      .when(view.globalMilestones.length > 0, el =>
        el.child(
          h_flex()
            .id(`${this.id}-milestones-row`)
            .w_full()
            .min_w(0)
            .h(26)
            .items_center()
            .bg(t.surface)
            .border_b(1)
            .border_color(t.border)
            .when(!compact, row =>
              row.child(
                div()
                  .w(136)
                  .flex_none()
                  .px(10)
                  .border_r(1)
                  .border_color(t.border)
                  .child(text("Milestones", t.muted, 10.5).font_medium()),
              ),
            )
            .child(
              div()
                .relative()
                .flex_1()
                .min_w(0)
                .h_full()
                .when(compact, box => box.mx(10))
                .children(this._renderGridLines(view.ticks, t))
                .children(view.globalMilestones.map(ms => this._renderMilestoneMarker(ms, t)).filter(Boolean)),
            ),
        ),
      )
      .child(
        v_flex()
          .id(`${this.id}-lanes`)
          .w_full()
          .min_w(0)
          .max_h(this.maxHeight)
          .overflow_y_scrollbar()
          .track_scroll(this.scrollHandle)
          .when(Boolean(this.focusHandle), el => el.track_focus(this.focusHandle))
          .tab_index(0)
          .focus(s => s.border_1().border_color(t.accent))
          .role("region")
          .accessibility_label(`${this.title || this.id}: ${view.lanes.length} tracks, ${view.entries.length} entries. Use arrow keys to inspect items, plus or minus to zoom.`)
          .on_key_down((event, innerCx) => {
            const res = this.handleKey(event.key, innerCx);
            if (res.handled) innerCx.stop_propagation();
          })
          .when(view.lanes.length > 0, el =>
            el.children(view.lanes.map(lane => this._renderLane(lane, view.ticks, compact, t))),
          )
          .when(view.lanes.length === 0, el =>
            el.child(
              div().p(12).child(
                EmptyState(`${this.id}-empty`, {
                  icon: "clock",
                  title: this.emptyTitle,
                  description: this.emptyBody,
                }),
              ),
            ),
          ),
      )
      .when(this.showInspector, el => el.child(this._renderInspector(view.inspectedEntry, view.bounds, t)));
  }

  close() {
    scopeUI(`timeline_gantt.${this.id}`, { mounted: false }, { expose: this.expose, scope: this.scope });
    releaseSafe(this.focusHandle);
    releaseSafe(this.scrollHandle);
    this.focusHandle = null;
    this.scrollHandle = null;
  }
}

export class TimelineGantt extends View {
  init(props, cx) {
    this.controller = new TimelineGanttController();
    this.controller.init(props, cx);
  }

  update(props) {
    this.controller.update(props);
  }

  render(cx) {
    return this.controller.render(cx);
  }

  close() {
    this.controller?.close();
  }
}

export default TimelineGantt;
