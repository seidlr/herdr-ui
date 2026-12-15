// Native GPUI Renderer for the Single Shared Analytical Chart Engine.
// Pure native GPUI only: zero HTML/CSS/React, zero npm deps, zero JS timers.

import { View, div, PathBuilder, Background } from "gpui-kit";
import { Button as NativeButton, Popup, h_flex, v_flex } from "gpui-base";
import { settings, theme } from "herdr";
import { Badge, EmptyState, text } from "./core.js";
import { scopeUI } from "./lifecycle.js";
import {
  CHART_TYPES,
  CHART_PALETTE,
  computeNiceTicks,
  computeLinearScale,
  formatChartValue,
  resolveResponsiveLayout,
  normalizeChartType,
  normalizeChartConfig,
  computeBarGeometry,
  computeHeatmapGeometry,
  computeScatterGeometry,
  computeHistogramBins,
  computeWaterfallGeometry,
  computeTreemapGeometry,
  computeBoxPlotStats,
  computeBoxPlotGeometry,
  computeLineAreaGeometry,
  computeChartGeometry,
  hitChart,
  exportChartData,
  ChartController as BaseChartController,
} from "./charts-model.js";

export {
  CHART_TYPES,
  CHART_PALETTE,
  computeNiceTicks,
  computeLinearScale,
  formatChartValue,
  resolveResponsiveLayout,
  normalizeChartType,
  normalizeChartConfig,
  computeBarGeometry,
  computeHeatmapGeometry,
  computeScatterGeometry,
  computeHistogramBins,
  computeWaterfallGeometry,
  computeTreemapGeometry,
  computeBoxPlotStats,
  computeBoxPlotGeometry,
  computeLineAreaGeometry,
  computeChartGeometry,
  hitChart,
  exportChartData,
};

const pct = value => `${Math.max(0, Math.min(100, value * 100))}%`;
const rawPct = value => `${value * 100}%`;

function resolveColor(token, t, fallback = null) {
  if (typeof token === "string" && token.length > 0) {
    if (Object.prototype.hasOwnProperty.call(t, token) && t[token]) return t[token];
    if (token.startsWith("#")) return token;
  }
  return fallback ?? t.accent;
}

function truncateLabel(value, maxChars) {
  const str = String(value ?? "");
  if (str.length <= maxChars) return str;
  return `${str.slice(0, Math.max(1, maxChars - 1))}…`;
}

function drawStrokePath(container, points, color, width = 1.5, opacity = 1, closed = false) {
  if (!Array.isArray(points) || points.length < 2) return;
  const builder = PathBuilder.stroke(width).move_to(rawPct(points[0].x), rawPct(points[0].y));
  for (let i = 1; i < points.length; i++) {
    builder.line_to(rawPct(points[i].x), rawPct(points[i].y));
  }
  if (closed) builder.close();
  const paint = opacity < 1 ? Background.solid(color).opacity(opacity) : color;
  container.child(window.paint_path(builder.build(), paint).absolute().inset_0());
}

function drawFillPath(container, points, color, opacity = 0.14) {
  if (!Array.isArray(points) || points.length < 3) return;
  const builder = PathBuilder.fill().move_to(rawPct(points[0].x), rawPct(points[0].y));
  for (let i = 1; i < points.length; i++) {
    builder.line_to(rawPct(points[i].x), rawPct(points[i].y));
  }
  builder.close();
  container.child(
    window.paint_path(builder.build(), Background.solid(color).opacity(opacity)).absolute().inset_0(),
  );
}

function chartActionButton(id, label, onClick, t, { selected = false, color = null, muted = false } = {}) {
  return NativeButton.new(id)
    .h(24)
    .flex_none()
    .px(8)
    .rounded(5)
    .text_size(10.5)
    .font_medium()
    .bg(selected ? t.selected : t.raised)
    .border_1()
    .border_color(selected ? t.accent : t.border)
    .text_color(color ?? (selected ? t.foreground : t.muted))
    .selected(selected)
    .when(muted, el => el.opacity(0.45))
    .hover(s => s.bg(t.hover))
    .focus(s => s.border_1().border_color(t.accent))
    .accessibility_label(label)
    .on_click(onClick)
    .child(label);
}

function renderCartesianGridAndRefs(body, geom, t) {
  const horizontal = geom.orientation === "horizontal";
  const valueScale = geom.valueScale ?? geom.yScale;
  if (!valueScale) return;

  // Reference band behind grid
  if (geom.referenceBand) {
    const band = geom.referenceBand;
    const bandColor = resolveColor(band.color, t, t.accent);
    body.child(
      div()
        .absolute()
        .bg(bandColor)
        .opacity(0.08)
        .when(horizontal, el => el.left(pct(band.start)).top(0).bottom(0).w(pct(band.size)))
        .when(!horizontal, el => el.top(pct(band.start)).left(0).right(0).h(pct(band.size))),
    );
    if (band.label) {
      body.child(
        text(band.label, t.muted, 9.5)
          .absolute()
          .when(horizontal, el => el.left(pct(band.start)).top(4).ml(4))
          .when(!horizontal, el => el.left(6).top(pct(band.start)).mt(3)),
      );
    }
  }

  // Value axis gridlines
  for (const tickVal of valueScale.ticks ?? []) {
    const pos = horizontal ? valueScale.scale(tickVal) : valueScale.yPos(tickVal);
    body.child(
      div()
        .absolute()
        .bg(t.border)
        .opacity(0.55)
        .when(horizontal, el => el.left(pct(pos)).top(0).bottom(0).w(1))
        .when(!horizontal, el => el.top(pct(pos)).left(0).right(0).h(1)),
    );
  }

  // Vertical gridlines for scatter / histogram
  if (geom.xScale && (geom.type === "scatter" || geom.type === "histogram")) {
    for (const tickVal of geom.xScale.ticks ?? []) {
      const pos = geom.xScale.scale(tickVal);
      body.child(
        div().absolute().left(pct(pos)).top(0).bottom(0).w(1).bg(t.border).opacity(0.35),
      );
    }
  }

  // Zero baseline
  if (valueScale.min <= 0 && valueScale.max >= 0) {
    const zPos = horizontal ? valueScale.zero : valueScale.zeroY;
    body.child(
      div()
        .absolute()
        .bg(t.input)
        .when(horizontal, el => el.left(pct(zPos)).top(0).bottom(0).w(1))
        .when(!horizontal, el => el.top(pct(zPos)).left(0).right(0).h(1)),
    );
  }

  // Reference lines
  for (const ref of geom.referenceLines ?? []) {
    if (!ref.inBounds) continue;
    const refColor = resolveColor(ref.color, t, t.ansi3 ?? t.working);
    drawStrokePath(
      body,
      horizontal
        ? [{ x: ref.position, y: 0 }, { x: ref.position, y: 1 }]
        : [{ x: 0, y: ref.position }, { x: 1, y: ref.position }],
      refColor,
      1.5,
      0.9,
    );
    if (ref.label) {
      body.child(
        text(ref.label, refColor, 9.5)
          .font_medium()
          .absolute()
          .when(horizontal, el => el.left(pct(ref.position)).top(3).ml(4))
          .when(!horizontal, el => el.right(4).top(pct(ref.position)).mt(-13)),
      );
    }
  }
}

function renderMarks(body, geom, activeIndex, t) {
  const layout = geom.layout;

  if (geom.type === "bar" || geom.type === "histogram" || geom.type === "waterfall") {
    // Waterfall connectors behind bars
    if (geom.type === "waterfall") {
      for (const conn of geom.connectors ?? []) {
        drawStrokePath(
          body,
          [{ x: conn.x1, y: conn.y }, { x: conn.x2, y: conn.y }],
          t.dim,
          1,
          0.65,
        );
      }
    }

    for (const mark of geom.marks) {
      const isActive = mark.index === activeIndex;
      const color = resolveColor(mark.color, t);
      const opacity = activeIndex != null && !isActive ? 0.52 : 1;
      body.child(
        div()
          .id(mark.id)
          .absolute()
          .left(pct(mark.x))
          .top(pct(mark.y))
          .w(pct(Math.max(0.004, mark.w)))
          .h(pct(Math.max(0.004, mark.h)))
          .rounded(2)
          .bg(color)
          .opacity(opacity)
          .when(isActive, el => el.border_1().border_color(t.foreground)),
      );
    }
    return;
  }

  if (geom.type === "heatmap") {
    for (const mark of geom.marks) {
      const isActive = mark.index === activeIndex;
      const color = resolveColor(mark.color, t);
      const showValue = layout.showCellValues && mark.w >= 0.1 && mark.h >= 0.14;
      body.child(
        div()
          .id(mark.id)
          .absolute()
          .left(pct(mark.x))
          .top(pct(mark.y))
          .w(pct(mark.w))
          .h(pct(mark.h))
          .rounded(3)
          .border_1()
          .border_color(isActive ? t.foreground : t.background)
          .bg(color)
          .opacity(mark.opacity)
          .flex()
          .items_center()
          .justify_center()
          .when(showValue, el =>
            el.child(
              text(
                formatChartValue(mark.value, { format: "compact" }),
                mark.intensity > 0.55 ? t.solid_foreground : t.foreground,
                9.5,
              ).font_medium(),
            ),
          ),
      );
    }
    return;
  }

  if (geom.type === "scatter") {
    if (Array.isArray(geom.trendLine) && geom.trendLine.length === 2) {
      drawStrokePath(body, geom.trendLine, t.muted, 1.5, 0.7);
    }
    for (const mark of geom.marks) {
      const isActive = mark.index === activeIndex;
      const color = resolveColor(mark.color, t);
      const radius = mark.radius ?? 5;
      body.child(
        div()
          .id(mark.id)
          .absolute()
          .left(pct(mark.x))
          .top(pct(mark.y))
          .ml(-radius)
          .mt(-radius)
          .size(radius * 2)
          .rounded(radius)
          .bg(color)
          .opacity(activeIndex != null && !isActive ? 0.35 : 0.78)
          .when(isActive, el => el.border_2().border_color(t.foreground)),
      );
    }
    return;
  }

  if (geom.type === "treemap") {
    for (const mark of geom.marks) {
      const isActive = mark.index === activeIndex;
      const color = resolveColor(mark.color, t);
      const canShowTitle = mark.w >= 0.14 && mark.h >= 0.14;
      const canShowShare = mark.w >= 0.18 && mark.h >= 0.24;
      body.child(
        v_flex()
          .id(mark.id)
          .absolute()
          .left(pct(mark.x))
          .top(pct(mark.y))
          .w(pct(mark.w))
          .h(pct(mark.h))
          .p(5)
          .gap(2)
          .overflow_hidden()
          .rounded(4)
          .border_1()
          .border_color(isActive ? t.foreground : t.background)
          .bg(color)
          .opacity(activeIndex != null && !isActive ? 0.52 : 0.86)
          .when(canShowTitle, el =>
            el.child(
              text(
                truncateLabel(mark.label, layout.maxLabelChars),
                t.solid_foreground ?? t.foreground,
                layout.fontSize,
              )
                .font_semibold()
                .truncate(),
            ),
          )
          .when(canShowShare, el =>
            el.child(
              text(
                `${(mark.share * 100).toFixed(1)}%`,
                t.solid_foreground ?? t.foreground,
                9.5,
              ).truncate(),
            ),
          ),
      );
    }
    return;
  }

  if (geom.type === "boxplot") {
    const horizontal = geom.orientation === "horizontal";
    for (const mark of geom.marks) {
      const isActive = mark.index === activeIndex;
      const color = resolveColor(mark.color, t);
      const capHalf = (horizontal ? mark.h : mark.w) * 0.28;
      const dimOpacity = activeIndex != null && !isActive ? 0.48 : 1;

      if (horizontal) {
        // Whisker stem + caps
        drawStrokePath(
          body,
          [{ x: mark.whiskerLowPos, y: mark.center }, { x: mark.whiskerHighPos, y: mark.center }],
          color,
          1.5,
          dimOpacity,
        );
        drawStrokePath(
          body,
          [{ x: mark.whiskerLowPos, y: mark.center - capHalf }, { x: mark.whiskerLowPos, y: mark.center + capHalf }],
          color,
          1.5,
          dimOpacity,
        );
        drawStrokePath(
          body,
          [{ x: mark.whiskerHighPos, y: mark.center - capHalf }, { x: mark.whiskerHighPos, y: mark.center + capHalf }],
          color,
          1.5,
          dimOpacity,
        );
        // IQR box
        body.child(
          div()
            .id(mark.id)
            .absolute()
            .left(pct(mark.x))
            .top(pct(mark.y))
            .w(pct(Math.max(0.008, mark.w)))
            .h(pct(mark.h))
            .rounded(3)
            .bg(color)
            .opacity(isActive ? 0.42 : 0.26)
            .border_1()
            .border_color(isActive ? t.foreground : color),
        );
        // Median bar
        drawStrokePath(
          body,
          [{ x: mark.medianPos, y: mark.y }, { x: mark.medianPos, y: mark.y + mark.h }],
          isActive ? t.foreground : color,
          2,
          dimOpacity,
        );
      } else {
        // Vertical whisker stem + caps
        drawStrokePath(
          body,
          [{ x: mark.center, y: mark.whiskerLowPos }, { x: mark.center, y: mark.whiskerHighPos }],
          color,
          1.5,
          dimOpacity,
        );
        drawStrokePath(
          body,
          [{ x: mark.center - capHalf, y: mark.whiskerLowPos }, { x: mark.center + capHalf, y: mark.whiskerLowPos }],
          color,
          1.5,
          dimOpacity,
        );
        drawStrokePath(
          body,
          [{ x: mark.center - capHalf, y: mark.whiskerHighPos }, { x: mark.center + capHalf, y: mark.whiskerHighPos }],
          color,
          1.5,
          dimOpacity,
        );
        // IQR box
        body.child(
          div()
            .id(mark.id)
            .absolute()
            .left(pct(mark.x))
            .top(pct(mark.y))
            .w(pct(mark.w))
            .h(pct(Math.max(0.008, mark.h)))
            .rounded(3)
            .bg(color)
            .opacity(isActive ? 0.42 : 0.26)
            .border_1()
            .border_color(isActive ? t.foreground : color),
        );
        // Median bar
        drawStrokePath(
          body,
          [{ x: mark.x, y: mark.medianPos }, { x: mark.x + mark.w, y: mark.medianPos }],
          isActive ? t.foreground : color,
          2,
          dimOpacity,
        );
      }

      // Outliers
      const outlierColor = t.ansi1 ?? t.blocked ?? color;
      for (let oi = 0; oi < mark.outlierPositions.length; oi++) {
        const out = mark.outlierPositions[oi];
        body.child(
          div()
            .id(`${mark.id}-outlier-${oi}`)
            .absolute()
            .left(pct(out.x))
            .top(pct(out.y))
            .ml(-3)
            .mt(-3)
            .size(6)
            .rounded(3)
            .bg(outlierColor)
            .opacity(dimOpacity),
        );
      }
    }
    return;
  }

  if (geom.type === "line" || geom.type === "area") {
    for (const line of geom.lines ?? []) {
      const color = resolveColor(line.color, t);
      for (const segment of line.segments) {
        if (line.fill && segment.length > 1) {
          const polygon = [
            ...segment.map(p => ({ x: p.x, y: p.y })),
            ...segment.slice().reverse().map(p => ({ x: p.x, y: p.baselineY })),
          ];
          drawFillPath(body, polygon, color, 0.14);
        }
        if (segment.length > 1) {
          drawStrokePath(body, segment, color, 2, 1);
        } else if (segment.length === 1) {
          const pt = segment[0];
          body.child(
            div()
              .id(pt.id)
              .absolute()
              .left(pct(pt.x))
              .top(pct(pt.y))
              .ml(-3)
              .mt(-3)
              .size(6)
              .rounded(3)
              .bg(color),
          );
        }
      }
    }

    if (activeIndex != null && geom.marks[activeIndex]) {
      const active = geom.marks[activeIndex];
      const color = resolveColor(active.color, t);
      body.child(
        div().absolute().left(pct(active.x)).top(0).bottom(0).w(1).bg(t.dim).opacity(0.65),
      );
      body.child(
        div()
          .id(`${active.id}-active`)
          .absolute()
          .left(pct(active.x))
          .top(pct(active.y))
          .ml(-4.5)
          .mt(-4.5)
          .size(9)
          .rounded(4.5)
          .bg(t.background)
          .border_2()
          .border_color(color),
      );
    }
  }
}

function renderAxes(axesContainer, geom, plotHeight, bottomMargin, leftMargin, t) {
  const layout = geom.layout;
  const horizontal = geom.orientation === "horizontal";
  const totalHeight = plotHeight + bottomMargin;

  if (geom.type === "treemap") return;

  if (geom.type === "heatmap") {
    const xStep = Math.max(1, Math.ceil(geom.xLabels.length / layout.maxXTicks));
    geom.xLabels.forEach((label, i) => {
      if (i % xStep !== 0 && i !== geom.xLabels.length - 1) return;
      const frac = (i + 0.5) / Math.max(1, geom.xLabels.length);
      axesContainer.child(
        text(truncateLabel(label, layout.maxLabelChars), t.dim, layout.fontSize)
          .absolute()
          .left(pct(frac))
          .bottom(0)
          .ml(-26)
          .w(52)
          .text_center()
          .truncate(),
      );
    });
    const yStep = Math.max(1, Math.ceil(geom.yLabels.length / layout.maxYTicks));
    geom.yLabels.forEach((label, i) => {
      if (i % yStep !== 0 && i !== geom.yLabels.length - 1) return;
      const topFrac = ((i + 0.5) / Math.max(1, geom.yLabels.length)) * (plotHeight / totalHeight);
      axesContainer.child(
        text(truncateLabel(label, layout.maxLabelChars), t.dim, layout.fontSize)
          .absolute()
          .left(-leftMargin)
          .w(Math.max(24, leftMargin - 6))
          .text_right()
          .top(pct(topFrac))
          .mt(-6)
          .truncate(),
      );
    });
    return;
  }

  // Value axis ticks
  const valueScale = geom.valueScale ?? geom.yScale;
  if (valueScale) {
    const ticks = valueScale.ticks ?? [];
    for (const tickVal of ticks) {
      const label = formatChartValue(tickVal, { format: "compact" });
      if (horizontal) {
        const pos = valueScale.scale(tickVal);
        axesContainer.child(
          text(label, t.dim, layout.fontSize)
            .absolute()
            .left(pct(pos))
            .bottom(0)
            .ml(-22)
            .w(44)
            .text_center(),
        );
      } else {
        const topFrac = valueScale.yPos(tickVal) * (plotHeight / totalHeight);
        axesContainer.child(
          text(label, t.dim, layout.fontSize)
            .absolute()
            .left(-leftMargin)
            .w(Math.max(24, leftMargin - 6))
            .text_right()
            .top(pct(topFrac))
            .mt(-6),
        );
      }
    }
  }

  // Category or numeric X-axis ticks
  if (geom.xScale && (geom.type === "scatter" || geom.type === "histogram" || geom.numericX)) {
    const ticks = geom.xScale.ticks ?? [];
    const step = Math.max(1, Math.ceil(ticks.length / layout.maxXTicks));
    ticks.forEach((tickVal, i) => {
      if (i % step !== 0 && i !== ticks.length - 1) return;
      const pos = geom.xScale.scale(tickVal);
      const label = formatChartValue(tickVal, { format: "compact" });
      axesContainer.child(
        text(label, t.dim, layout.fontSize)
          .absolute()
          .left(pct(pos))
          .bottom(0)
          .ml(-22)
          .w(44)
          .text_center(),
      );
    });
  } else if (Array.isArray(geom.categories) && geom.categories.length > 0) {
    const cats = geom.categories;
    const maxLabels = horizontal ? layout.maxYTicks + 2 : layout.maxXTicks;
    const step = Math.max(1, Math.ceil(cats.length / maxLabels));
    cats.forEach((cat, i) => {
      if (i % step !== 0 && i !== cats.length - 1) return;
      const frac =
        geom.type === "line" || geom.type === "area"
          ? cats.length <= 1
            ? 0.5
            : i / (cats.length - 1)
          : (i + 0.5) / cats.length;
      const short = truncateLabel(cat, layout.maxLabelChars);
      if (horizontal) {
        const topFrac = frac * (plotHeight / totalHeight);
        axesContainer.child(
          text(short, t.dim, layout.fontSize)
            .absolute()
            .left(-leftMargin)
            .w(Math.max(28, leftMargin - 6))
            .text_right()
            .top(pct(topFrac))
            .mt(-6)
            .truncate(),
        );
      } else {
        axesContainer.child(
          text(short, t.dim, layout.fontSize)
            .absolute()
            .left(pct(frac))
            .bottom(0)
            .ml(-26)
            .w(52)
            .text_center()
            .truncate(),
        );
      }
    });
  }
}

/**
 * Render any ChartController instance (from charts-model.js or charts.js) into a native GPUI element.
 */
export function renderAnalyticalChart(controller, cx) {
  const t = theme();
  const cfg = controller.config;
  const geom = controller.computeGeometry();
  const layout = geom.layout;
  const id = controller.id;
  const activeIndex = controller.activeIndex;
  const tooltip = controller.getTooltipData(activeIndex);
  const horizontal = geom.orientation === "horizontal";

  const plotHeight =
    layout.tier === "compact" ? Math.min(cfg.height, 220) : cfg.height;
  const leftMargin =
    geom.type === "treemap"
      ? 0
      : horizontal || geom.type === "heatmap"
        ? layout.horizontalLeftMargin
        : layout.leftMargin;
  const bottomMargin = geom.type === "treemap" ? 0 : layout.bottomMargin;

  // Build plot body
  const body = div().id(`${id}-body`).absolute().inset_0().overflow_hidden();

  if (!geom.isEmpty) {
    if (geom.type !== "heatmap" && geom.type !== "treemap") {
      renderCartesianGridAndRefs(body, geom, t);
    }
    renderMarks(body, geom, activeIndex, t);
  } else {
    const allHidden = (geom.allSeries?.length ?? 0) > 0 && (geom.series?.length ?? 0) === 0;
    body.child(
      v_flex()
        .absolute()
        .inset_0()
        .items_center()
        .justify_center()
        .p(12)
        .child(
          EmptyState(`${id}-empty`, {
            icon: "layers",
            title: allHidden ? "All series hidden" : "No chart data",
            description: allHidden
              ? "Toggle a legend item below to restore visible series."
              : "Provide valid data records to render this visualization.",
            action: allHidden
              ? chartActionButton(
                  `${id}-show-all`,
                  "Show all series",
                  (_e, actionCx) => {
                    controller.showAllSeries();
                    actionCx?.notify?.();
                  },
                  t,
                  { selected: true },
                )
              : null,
          }),
        ),
    );
  }

  // Interactive pointer hit-testing surface
  const surface = div()
    .id(`${id}-surface`)
    .relative()
    .w_full()
    .h(plotHeight)
    .child(body)
    .on_size_change(({ width, height }) => {
      const zoom = settings().zoom || 1;
      controller.plotWidth = width / zoom;
      controller.plotHeight = height / zoom;
    })
    .on_mouse_move((event, moveCx) => {
      if (geom.isEmpty || !event?.bounds || event.bounds.width <= 0 || event.bounds.height <= 0) return;
      const fx = event.local_position.x / event.bounds.width;
      const fy = event.local_position.y / event.bounds.height;
      const zoom = settings().zoom || 1;
      const next = controller.hitTest(fx, fy, event.bounds.width / zoom, event.bounds.height / zoom);
      if (next !== controller.hoveredIndex) {
        controller.hoverMark(next);
        moveCx?.notify?.();
      }
    })
    .on_hover((over, hoverCx) => {
      if (!over && controller.hoveredIndex != null) {
        controller.blur();
        hoverCx?.notify?.();
      }
    });

  // Keyboard-focusable trigger wrapping the plot surface
  const trigger = NativeButton.new(`${id}-inspect`)
    .w_full()
    .h(plotHeight)
    .rounded(4)
    .when(Boolean(controller.focus), el => el.track_focus(controller.focus))
    .focus(s => s.border_1().border_color(t.accent))
    .accessibility_label(
      `${cfg.title || id}, ${geom.type} chart with ${geom.marks.length} marks. Arrow keys inspect; Enter pins; Escape clears.`,
    )
    .on_key_down((event, keyCx) => {
      if (typeof controller.key === "function") {
        controller.key(event, keyCx);
      } else if (controller.handleKey(event?.key)) {
        keyCx?.stop_propagation?.();
        keyCx?.notify?.();
      }
    })
    .on_click((_event, clickCx) => {
      controller.focus?.focus?.();
      if (controller.activeIndex != null) {
        controller.toggleSelectMark(controller.activeIndex);
      } else if (geom.marks.length > 0) {
        controller.selectMark(0);
      }
      clickCx?.stop_propagation?.();
      clickCx?.notify?.();
    })
    .child(surface);

  const popup = Popup.new(`${id}-tooltip`, trigger).anchor("bottom_left");
  if (tooltip) {
    popup.content(
      v_flex()
        .id(`${id}-tooltip-card`)
        .w(layout.tooltipWidth)
        .p(10)
        .gap(5)
        .rounded(8)
        .border_1()
        .border_color(t.input)
        .bg(t.popover)
        .role("tooltip")
        .child(text(tooltip.title, t.foreground, 12).font_semibold().truncate())
        .children(
          tooltip.rows.map((row, idx) =>
            h_flex()
              .id(`${id}-tooltip-row-${idx}`)
              .w_full()
              .min_w(0)
              .items_center()
              .justify_between()
              .gap(8)
              .child(text(row.label, resolveColor(row.color, t, t.muted), 11).truncate())
              .child(text(row.value, t.foreground, 11.5).font_semibold().flex_none()),
          ),
        )
        .child(text(tooltip.footer, t.dim, 9.5)),
    );
  }

  const plotSlot = div().relative().w_full().h(plotHeight).child(popup);
  const axesContainer = div()
    .id(`${id}-axes`)
    .relative()
    .flex_1()
    .min_w(0)
    .h(plotHeight + bottomMargin)
    .ml(leftMargin)
    .mr(layout.rightMargin)
    .child(plotSlot);

  if (!geom.isEmpty) {
    renderAxes(axesContainer, geom, plotHeight, bottomMargin, leftMargin, t);
  }

  // Header metadata badge (trend R² for scatter, sample stats for histogram, total for waterfall/treemap)
  let summaryBadge = null;
  if (geom.type === "scatter" && geom.stats?.rSquared != null) {
    summaryBadge = Badge(`R² ${geom.stats.rSquared.toFixed(2)}`, { variant: "info", id: `${id}-stat-badge` });
  } else if (geom.type === "histogram" && geom.totalSamples > 0) {
    summaryBadge = Badge(`n=${geom.totalSamples} · ${geom.binCount} bins`, { variant: "neutral", id: `${id}-stat-badge` });
  } else if (geom.type === "waterfall" && !geom.isEmpty) {
    summaryBadge = Badge(`Net ${formatChartValue(geom.finalTotal, cfg)}`, {
      variant: geom.finalTotal >= 0 ? "success" : "error",
      id: `${id}-stat-badge`,
    });
  } else if (geom.type === "treemap" && geom.total > 0) {
    summaryBadge = Badge(`Total ${formatChartValue(geom.total, cfg)}`, { variant: "neutral", id: `${id}-stat-badge` });
  }

  // Export buttons (zero-timer feedback via cx.spawn + cx.sleep)
  const triggerExport = (format, exportCx) => {
    const payload = controller.exportChartData(format);
    exportCx?.write_to_clipboard?.(payload);
    const token = (controller._exportSeq = (controller._exportSeq ?? 0) + 1);
    controller.exportNotice = `${format.toUpperCase()} copied`;
    exportCx?.notify?.();
    if (typeof exportCx?.spawn === "function") {
      exportCx.spawn(async asyncCx => {
        await asyncCx.sleep(1500);
        if (controller._exportSeq === token) {
          controller.exportNotice = "";
          try {
            asyncCx.notify();
          } catch {
            // View closed before reset.
          }
        }
      });
    }
  };

  // Legend row
  let legendEl = null;
  if (cfg.showLegend && !geom.isEmpty) {
    if (geom.type === "heatmap") {
      const rampColor = resolveColor(geom.allSeries?.[0]?.color, t);
      legendEl = h_flex()
        .id(`${id}-legend`)
        .w_full()
        .items_center()
        .gap(6)
        .flex_wrap()
        .child(text(formatChartValue(geom.min, cfg), t.dim, 10))
        .children(
          [0.14, 0.34, 0.54, 0.74, 0.96].map((op, i) =>
            div().id(`${id}-ramp-${i}`).w(layout.compactLegend ? 16 : 22).h(8).rounded(2).bg(rampColor).opacity(op),
          ),
        )
        .child(text(formatChartValue(geom.max, cfg), t.dim, 10));
    } else if (geom.type === "waterfall") {
      legendEl = h_flex()
        .id(`${id}-legend`)
        .w_full()
        .flex_wrap()
        .gap(6)
        .children(
          geom.allSeries.map(item =>
            Badge(item.name, {
              id: `${id}-legend-${item.id}`,
              variant: item.color,
              dot: true,
            }),
          ),
        );
    } else if ((geom.allSeries?.length ?? 0) > 1 || geom.type === "treemap") {
      legendEl = h_flex()
        .id(`${id}-legend`)
        .w_full()
        .flex_wrap()
        .gap(5)
        .children(
          (geom.allSeries ?? []).map(series => {
            const visible = controller.isSeriesVisible(series.id);
            const labelText = layout.compactLegend
              ? `${visible ? "●" : "○"} ${truncateLabel(series.name, 10)}`
              : `${visible ? "●" : "○"} ${series.name}`;
            return chartActionButton(
              `${id}-legend-${series.id}`,
              labelText,
              (_event, toggleCx) => {
                controller.toggleSeries(series.id);
                toggleCx?.notify?.();
              },
              t,
              { selected: visible, color: resolveColor(series.color, t), muted: !visible },
            );
          }),
        );
    }
  }

  // Inline inspector footer (guarantees readability even at 340px)
  const activeMark = controller.getActiveMark();
  const inspectorText = activeMark
    ? `${activeMark.label}: ${activeMark.formattedValue}${controller.selectedIndex === activeMark.index ? " (Pinned)" : ""}`
    : layout.tier === "compact"
      ? "Tap or ←/→ to inspect"
      : "Hover or ←/→ to inspect · Click/Enter pins · Esc clears";

  // Opt-in scopeUI publishing
  scopeUI(
    `chart.${id}`,
    { mounted: true, ...controller.snapshot() },
    { expose: controller.expose, scope: controller.scope },
  );

  return v_flex()
    .id(id)
    .w_full()
    .min_w(0)
    .p(layout.padding)
    .gap(layout.tier === "compact" ? 8 : 11)
    .rounded(10)
    .border_1()
    .border_color(t.border)
    .bg(t.background)
    .text_color(t.foreground)
    .on_size_change(({ width }, sizeCx) => {
      const logical = width / (settings().zoom || 1);
      if (controller.setWidth(logical)) {
        sizeCx?.notify?.();
      }
    })
    .when(Boolean(cfg.title || cfg.subtitle || summaryBadge || cfg.exportable), el =>
      el.child(
        h_flex()
          .id(`${id}-header`)
          .w_full()
          .min_w(0)
          .flex_wrap()
          .items_start()
          .justify_between()
          .gap(8)
          .child(
            v_flex()
              .flex_1()
              .min_w(120)
              .gap(2)
              .when(Boolean(cfg.title), h => h.child(text(cfg.title, t.foreground, 14).font_semibold().truncate()))
              .when(Boolean(cfg.subtitle), h => h.child(text(cfg.subtitle, t.muted, 11).truncate())),
          )
          .child(
            h_flex()
              .flex_none()
              .flex_wrap()
              .items_center()
              .gap(5)
              .when(Boolean(summaryBadge), row => row.child(summaryBadge))
              .when(Boolean(controller.exportNotice), row =>
                row.child(Badge(controller.exportNotice, { variant: "success", id: `${id}-export-notice` })),
              )
              .when(Boolean(cfg.exportable) && !geom.isEmpty, row =>
                row
                  .child(
                    chartActionButton(
                      `${id}-export-csv`,
                      "CSV",
                      (_e, exportCx) => triggerExport("csv", exportCx),
                      t,
                    ),
                  )
                  .child(
                    chartActionButton(
                      `${id}-export-json`,
                      "JSON",
                      (_e, exportCx) => triggerExport("json", exportCx),
                      t,
                    ),
                  ),
              ),
          ),
      ),
    )
    .child(h_flex().w_full().min_w(0).child(axesContainer))
    .when(Boolean(legendEl), el => el.child(legendEl))
    .child(
      h_flex()
        .id(`${id}-footer`)
        .w_full()
        .min_w(0)
        .items_center()
        .justify_between()
        .gap(8)
        .child(text(inspectorText, activeMark ? t.foreground : t.dim, 10.5).truncate())
        .when(controller.selectedIndex != null, row =>
          row.child(
            chartActionButton(
              `${id}-clear-selection`,
              "Clear",
              (_e, clearCx) => {
                controller.clearSelection();
                clearCx?.notify?.();
              },
              t,
            ),
          ),
        ),
    );
}

/**
 * Native GPUI-capable ChartController extending the pure-JS ChartController.
 * Supports UIHost lifecycle (`init(props, cx)` / `close()`), `render(cx)`,
 * keyboard event handling (`key(event, cx)`), and opt-in `scopeUI` publishing.
 */
export class ChartController extends BaseChartController {
  constructor(config = null) {
    super(config);
    this.focus = null;
    this.exportNotice = "";
    this._exportSeq = 0;
  }

  init(config = {}, cx = null) {
    super.init(config);
    if (cx && typeof cx.focus_handle === "function" && !this.focus) {
      this.focus = cx.focus_handle();
    }
    return this;
  }

  key(event, cx) {
    if (!this.handleKey(event?.key)) return false;
    cx?.stop_propagation?.();
    cx?.notify?.();
    return true;
  }

  render(cx) {
    return renderAnalyticalChart(this, cx);
  }

  close() {
    super.close();
    scopeUI(
      `chart.${this.id}`,
      { mounted: false },
      { expose: this.expose, scope: this.scope },
    );
    this.focus?.release?.();
    this.focus = null;
  }
}

/**
 * Standalone GPUI View wrapper around the unified ChartController.
 */
export class AnalyticalChart extends View {
  init(props, cx) {
    this.controller = new ChartController();
    this.controller.init(props, cx);
  }

  update(props) {
    this.controller?.update(props);
  }

  render(cx) {
    return this.controller.render(cx);
  }

  close() {
    this.controller?.close();
  }
}

export default AnalyticalChart;
