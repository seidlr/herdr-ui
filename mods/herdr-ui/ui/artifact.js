/**
 * Native GPUI Interactive Artifact / Dashboard Renderer (`schema_version: 1`).
 *
 * Pure native GPUI only: zero HTML/CSS/React, zero runtime npm dependencies,
 * zero JS timers, zero cross-mod `../` imports, `theme()` tokens only,
 * responsive across Herdr's 340–900+ logical px right-panel width envelope.
 *
 * Specification: docs/SCHEMA.md
 */

import * as gpuiKit from "gpui-kit";
import { View, div } from "gpui-kit";
import { Checkbox, h_flex, v_flex } from "gpui-base";
import { checking, settings, theme } from "herdr";
import {
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  Divider,
  EmptyState,
  Icon,
  KeyValue,
  ProgressBar,
  Skeleton,
  StatCard,
  text,
} from "./core.js";
import { UIHost, scopeUI } from "./lifecycle.js";
import { DataStateView, FreshnessBadge } from "./data.js";
import {
  DataTableController,
  TabStripController,
  TimeSeriesController,
} from "./composites.js";
import { SparklineController } from "./sparkline.js";
import { TreeGridController } from "./tree-grid.js";
import { StructuredFormController } from "./structured-form.js";
import { MasterDetailController } from "./master-detail.js";
import { ComparisonMatrixController } from "./comparison-matrix.js";
import { ChartController } from "./charts.js";
import { FlowGraphController } from "./flow.js";
import {
  ALLOWLISTED_ASYNC_STATUSES,
  ALLOWLISTED_BLOCK_TYPES,
  ALLOWLISTED_DASHBOARD_PRESETS,
  ALLOWLISTED_DOCUMENT_KINDS,
  ARTIFACT_SCHEMA_VERSION,
  ArtifactController,
  ArtifactValidationError,
  evaluateVisibleWhen,
  parseArtifact,
  parseMarkdownBlocks,
  parseMarkdownInline,
  resolveDashboardLayout,
  resolveMasterDetailMode,
  resolveMetricsColumns,
  resolveResponsiveTier,
  validateArtifact,
  validateArtifactDocument,
} from "./artifact-model.js";

export {
  ALLOWLISTED_ASYNC_STATUSES,
  ALLOWLISTED_BLOCK_TYPES,
  ALLOWLISTED_DASHBOARD_PRESETS,
  ALLOWLISTED_DOCUMENT_KINDS,
  ARTIFACT_SCHEMA_VERSION,
  ArtifactController,
  ArtifactValidationError,
  evaluateVisibleWhen,
  parseArtifact,
  parseMarkdownBlocks,
  parseMarkdownInline,
  resolveDashboardLayout,
  resolveMasterDetailMode,
  resolveMetricsColumns,
  resolveResponsiveTier,
  validateArtifact,
  validateArtifactDocument,
};

function chunkArray(items, size) {
  const safeSize = Math.max(1, size || 1);
  const rows = [];
  for (let i = 0; i < items.length; i += safeSize) {
    rows.push(items.slice(i, i + safeSize));
  }
  return rows;
}

function statusVariantForBadge(value) {
  const key = String(value ?? "").trim().toLowerCase();
  if (["success", "passed", "ok", "healthy", "active", "ready", "done", "approved"].includes(key)) {
    return "success";
  }
  if (["failed", "error", "down", "critical", "rejected", "blocked"].includes(key)) {
    return "error";
  }
  if (["warning", "degraded", "paused", "stale", "review"].includes(key)) {
    return "warning";
  }
  if (["running", "working", "in_progress"].includes(key)) {
    return "working";
  }
  if (["info", "queued", "scheduled", "draft"].includes(key)) {
    return "info";
  }
  return "neutral";
}

function renderInlineRuns(runs, t, size = 12, baseColor = null) {
  const fg = baseColor ?? t.foreground;
  if (!Array.isArray(runs) || runs.length === 0) {
    return text("", fg, size);
  }
  if (runs.length === 1 && runs[0].type === "text") {
    return text(runs[0].text, fg, size);
  }
  return h_flex()
    .w_full()
    .min_w(0)
    .flex_wrap()
    .items_center()
    .gap(2)
    .children(
      runs.map(run => {
        if (run.type === "bold") {
          return text(run.text, fg, size).font_semibold();
        }
        if (run.type === "italic") {
          return text(run.text, t.muted, size);
        }
        if (run.type === "code") {
          return div()
            .px(4)
            .py(1)
            .rounded(4)
            .bg(t.raised)
            .border_1()
            .border_color(t.border)
            .text_size(Math.max(10, size - 1))
            .font_family("Menlo")
            .text_color(t.accent)
            .child(run.text);
        }
        return text(run.text, fg, size);
      }),
    );
}

// ---------------------------------------------------------------------------
// Built-In & Delegated Block Renderers
// ---------------------------------------------------------------------------

function renderMarkdownBlock(block, host, _cx) {
  const t = theme();
  const ast = parseMarkdownBlocks(block.content);
  const body = v_flex()
    .w_full()
    .min_w(0)
    .gap(8)
    .children(
      ast.map((node, index) => {
        if (node.type === "heading") {
          const sizes = { 1: 16, 2: 14.5, 3: 13, 4: 12 };
          return text(node.text, t.foreground, sizes[node.level] ?? 13).font_semibold();
        }
        if (node.type === "hr") {
          return Divider();
        }
        if (node.type === "code") {
          return CodeBlock(`${host.id}-${block.id}-code-${index}`, {
            code: node.code,
            language: node.language || "text",
            copyable: true,
          });
        }
        if (node.type === "blockquote") {
          return h_flex()
            .w_full()
            .min_w(0)
            .items_stretch()
            .gap(10)
            .p(8)
            .rounded(6)
            .bg(t.surface)
            .border_1()
            .border_color(t.border)
            .child(div().w(3).self_stretch().flex_none().rounded(2).bg(t.accent))
            .child(div().flex_1().min_w(0).child(renderInlineRuns(node.runs, t, 12, t.muted)));
        }
        if (node.type === "list") {
          return v_flex()
            .w_full()
            .min_w(0)
            .gap(4)
            .pl(4)
            .children(
              node.items.map((item, idx) =>
                h_flex()
                  .w_full()
                  .min_w(0)
                  .items_start()
                  .gap(6)
                  .child(
                    text(node.ordered ? `${idx + 1}.` : "•", t.accent, 12)
                      .font_semibold()
                      .flex_none(),
                  )
                  .child(div().flex_1().min_w(0).child(renderInlineRuns(item.runs, t, 12))),
              ),
            );
        }
        return renderInlineRuns(node.runs, t, 12);
      }),
    );

  if (block.title || block.subtitle) {
    return Card(`${host.id}-${block.id}`, {
      title: block.title ?? "",
      subtitle: block.subtitle ?? "",
      body,
    });
  }
  return Card(`${host.id}-${block.id}`, { variant: "surface", body });
}

function renderImageBlock(block, host, _cx) {
  const t = theme();
  const maxHeight = Number.isFinite(block.max_height) ? block.max_height : 320;
  const nativeImg =
    typeof gpuiKit.img === "function"
      ? gpuiKit.img
      : typeof gpuiKit.image === "function"
        ? gpuiKit.image
        : null;

  let mediaEl = null;
  if (nativeImg) {
    try {
      let el = nativeImg(block.src);
      if (typeof el?.w_full === "function") el = el.w_full();
      if (typeof el?.max_h === "function") el = el.max_h(maxHeight);
      if (typeof el?.rounded === "function") el = el.rounded(8);
      if (typeof el?.accessibility_label === "function") el = el.accessibility_label(block.alt);
      mediaEl = el;
    } catch {
      mediaEl = null;
    }
  }

  if (!mediaEl) {
    mediaEl = v_flex()
      .w_full()
      .min_w(0)
      .p(16)
      .gap(6)
      .items_center()
      .justify_center()
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.surface)
      .child(Icon("layers", 20, t.muted))
      .child(text(block.alt || "Local asset", t.foreground, 12).font_medium().text_center())
      .child(text(block.src, t.dim, 10.5).font_family("Menlo").truncate());
  }

  const body = v_flex()
    .w_full()
    .min_w(0)
    .gap(8)
    .child(mediaEl)
    .when(Boolean(block.caption), el => el.child(text(block.caption, t.muted, 11)));

  return Card(`${host.id}-${block.id}`, {
    title: block.title ?? "",
    subtitle: block.subtitle ?? "",
    body,
  });
}

function renderMetricsBlock(block, host, cx) {
  const cols = resolveMetricsColumns(block.columns ?? 2, host.width);
  const rows = chunkArray(block.items ?? [], cols);

  const grid = v_flex()
    .w_full()
    .min_w(0)
    .gap(10)
    .children(
      rows.map((rowItems, rowIdx) =>
        h_flex()
          .id(`${host.id}-${block.id}-row-${rowIdx}`)
          .w_full()
          .min_w(0)
          .gap(10)
          .items_stretch()
          .children(
            rowItems.map(item => {
              let chartEl = null;
              if (item.sparkline) {
                const sparkKey = `metrics-spark:${block.id}:${item.id}`;
                const spark = host.ensureChild(sparkKey, () => new SparklineController({}), null, cx);
                spark.configure({
                  ...item.sparkline,
                  id: `${host.id}-${block.id}-spark-${item.id}`,
                  height: item.sparkline.height ?? 32,
                  expose: false,
                });
                chartEl = spark.render(cx);
              }

              return div()
                .flex_1()
                .min_w(0)
                .child(
                  StatCard(`${host.id}-${block.id}-kpi-${item.id}`, {
                    title: item.title,
                    value: String(item.value ?? "—"),
                    comparison: item.comparison ?? "",
                    description: item.description ?? "",
                    tone: item.tone ?? null,
                    badge: item.badge ?? null,
                    chart: chartEl,
                    stats: item.stats ?? [],
                  }),
                );
            }),
          ),
      ),
    );

  if (block.title || block.subtitle) {
    return Card(`${host.id}-${block.id}`, {
      title: block.title ?? "",
      subtitle: block.subtitle ?? "",
      body: grid,
    });
  }
  return grid;
}

function renderTableBlock(block, host, cx) {
  const rows = host.controller.getFilteredRows(block.id);
  const key = `table:${block.id}`;
  const table = host.ensureChild(
    key,
    () => new DataTableController(),
    {
      id: `${host.id}-${block.id}`,
      title: block.title ?? "",
      subtitle: block.subtitle ?? "",
      rows,
      columns: block.columns ?? [],
      searchKeys: block.search_keys ?? [],
      statusFilters: block.status_filters ?? null,
      statusKey: block.status_key ?? "status",
      groupBy: block.group_by ?? null,
      pageSize: block.page_size ?? 8,
      selectable: block.selectable !== false,
      expandable: block.expandable !== false,
      exportable: Boolean(block.exportable),
      onSelectChange: (selectedIds, innerCx) => {
        host.controller.selectBlockItems(block.id, selectedIds);
        innerCx?.notify?.();
      },
      onRowClick: (row, innerCx) => {
        if (row?.id != null) {
          host.controller.selectBlockItems(block.id, [row.id]);
          innerCx?.notify?.();
        }
      },
      expose: false,
    },
    cx,
  );

  table.update({
    rows,
    title: block.title ?? "",
    subtitle: block.subtitle ?? "",
    pageSize: block.page_size ?? 8,
  });

  return div().w_full().min_w(0).min_h(220).child(table.render(cx));
}

function renderTreeGridBlock(block, host, cx) {
  const nodes = host.controller.getBlockDataset(block.id);
  const key = `tree_grid:${block.id}`;
  const tree = host.ensureChild(
    key,
    () => new TreeGridController(),
    {
      id: `${host.id}-${block.id}`,
      title: block.title ?? "",
      subtitle: block.subtitle ?? "",
      columns: block.columns ?? [],
      nodes,
      selectable: block.selectable !== false,
      searchable: block.searchable !== false,
      width: host.width,
      onSelect: (selectedIds, _activeNode, innerCx) => {
        const list = Array.isArray(selectedIds) ? selectedIds : selectedIds ? [selectedIds] : [];
        host.controller.selectBlockItems(block.id, list);
        innerCx?.notify?.();
      },
      expose: false,
    },
    cx,
  );

  tree.update({
    nodes,
    title: block.title ?? "",
    subtitle: block.subtitle ?? "",
  });

  return tree.render(cx);
}

function renderChartBlock(block, host, cx) {
  if (block.kind === "sparkline") {
    const key = `chart-spark:${block.id}`;
    const spark = host.ensureChild(key, () => new SparklineController({}), null, cx);
    spark.configure({
      id: `${host.id}-${block.id}`,
      type: block.chart_type ?? "line",
      values: block.values ?? [],
      labels: block.labels,
      height: block.height ?? 44,
      unit: block.unit ?? "",
      valueFormat: block.value_format,
      decimals: block.decimals,
      colors: block.colors,
      expose: false,
    });
    return Card(`${host.id}-${block.id}`, {
      title: block.title ?? "",
      subtitle: block.subtitle ?? "",
      body: spark.render(cx),
    });
  }

  if (block.kind === "time_series") {
    const data = host.controller.getFilteredRows(block.id);
    const key = `chart-ts:${block.id}`;
    const ts = host.ensureChild(
      key,
      () => new TimeSeriesController(),
      {
        id: `${host.id}-${block.id}`,
        title: block.title ?? "",
        subtitle: block.subtitle ?? "",
        data,
        series: block.series ?? [],
        domain: block.domain ?? null,
        unit: block.unit ?? "",
        ranges: block.ranges ?? [5, 15, 60],
        defaultRange: block.default_range ?? 15,
        defaultMode: block.default_mode ?? "area",
        expose: false,
      },
      cx,
    );
    ts.update({ data, title: block.title ?? "", subtitle: block.subtitle ?? "" });
    return ts.render(cx);
  }

  // Unified analytical Plot (`kind === "plot"`)
  const data = host.controller.getFilteredRows(block.id);
  const key = `chart-plot:${block.id}`;
  const chart = host.ensureChild(
    key,
    () => new ChartController(),
    {
      id: `${host.id}-${block.id}`,
      type: block.chart_type ?? "bar",
      chart_type: block.chart_type ?? "bar",
      title: block.title ?? "",
      subtitle: block.subtitle ?? "",
      data,
      series: block.series ?? [],
      x_key: block.x_key,
      y_key: block.y_key,
      value_key: block.value_key,
      size_key: block.size_key,
      domain: block.domain,
      x_domain: block.x_domain,
      reference_lines: block.reference_lines,
      reference_band: block.reference_band,
      height: block.height ?? 240,
      unit: block.unit ?? "",
      value_format: block.value_format ?? "number",
      decimals: block.decimals,
      colors: block.colors,
      exportable: Boolean(block.exportable),
      width: host.width,
      onSelect: (mark, innerCx) => {
        if (mark) {
          host.controller.emitBlockEvent(block.id, "inspect_point", {
            id: mark.id ?? mark.label ?? mark.index,
            index: mark.index,
            label: mark.label,
            value: mark.value,
          });
          innerCx?.notify?.();
        }
      },
      expose: false,
    },
    cx,
  );

  chart.update({
    data,
    title: block.title ?? "",
    subtitle: block.subtitle ?? "",
    width: host.width,
  });

  return chart.render(cx);
}

function renderComparisonBlock(block, host, cx) {
  const key = `comparison:${block.id}`;
  const matrix = host.ensureChild(
    key,
    () => new ComparisonMatrixController(),
    {
      id: `${host.id}-${block.id}`,
      title: block.title ?? "",
      subtitle: block.subtitle ?? "",
      options: block.options ?? [],
      criteria: block.criteria ?? [],
      cells: block.cells ?? [],
      recommended_option_id: block.recommended_option_id,
      highlight_disagreements: Boolean(block.highlight_disagreements),
      summary: block.summary ?? "",
      expose: false,
    },
    cx,
  );

  matrix.update({
    title: block.title ?? "",
    subtitle: block.subtitle ?? "",
    options: block.options ?? [],
    criteria: block.criteria ?? [],
    cells: block.cells ?? [],
    recommended_option_id: block.recommended_option_id,
    highlight_disagreements: Boolean(block.highlight_disagreements),
    summary: block.summary ?? "",
  });

  return matrix.render(cx);
}

function renderFlowBlock(block, host, cx) {
  const key = `flow:${block.id}`;
  const state = host.controller.getBlockState(block.id);
  const flow = host.ensureChild(
    key,
    () => new FlowGraphController(),
    {
      id: `${host.id}-${block.id}`,
      title: block.title ?? "",
      mode: block.mode ?? "readonly",
      readOnly: (block.mode ?? "readonly") === "readonly",
      layout: block.layout ?? "layered",
      nodes: block.nodes ?? [],
      edges: block.edges ?? [],
      groups: block.groups ?? [],
      highlight_path: block.highlight_path ?? [],
      height: block.height ?? 320,
      show_minimap: Boolean(block.show_minimap),
      onSelect: (selectedIds, innerCx) => {
        const list = Array.isArray(selectedIds) ? selectedIds : selectedIds ? [selectedIds] : [];
        host.controller.selectBlockItems(block.id, list);
        innerCx?.notify?.();
      },
      expose: false,
    },
    cx,
  );

  // Sync incoming cross-block link selection onto the flow controller model
  if (state?.selected_node_ids && typeof flow.model?.selectNodes === "function") {
    const current = flow.model.selectedNodeIds ? [...flow.model.selectedNodeIds] : [];
    const desired = state.selected_node_ids;
    if (JSON.stringify(current) !== JSON.stringify(desired) && desired.length > 0) {
      flow.model.selectNodes(desired);
    }
  }

  return flow.render(cx);
}

function renderChecklistBlock(block, host, _cx) {
  const t = theme();
  const state = host.controller.getBlockState(block.id);
  const checkedSet = new Set(state?.checked_ids ?? []);
  const items = block.items ?? [];
  const total = items.length;
  const doneCount = items.filter(it => checkedSet.has(it.id)).length;
  const editable = block.editable !== false;

  const listEl = v_flex()
    .w_full()
    .min_w(0)
    .gap(8)
    .child(
      ProgressBar(`${host.id}-${block.id}-progress`, {
        value: doneCount,
        max: Math.max(1, total),
        label: `${doneCount} of ${total} completed`,
        showPercent: true,
        variant: doneCount === total && total > 0 ? "success" : "primary",
      }),
    )
    .children(
      items.map(item => {
        const isChecked = checkedSet.has(item.id);
        const isDisabled = !editable || Boolean(item.disabled);
        return h_flex()
          .id(`${host.id}-${block.id}-item-${item.id}`)
          .w_full()
          .min_w(0)
          .items_start()
          .gap(10)
          .px(10)
          .py(8)
          .rounded(7)
          .border_1()
          .border_color(t.border)
          .bg(isChecked ? t.surface : t.background)
          .when(isDisabled, el => el.opacity(0.65))
          .child(
            Checkbox.new(`${host.id}-${block.id}-chk-${item.id}`)
              .checked(isChecked)
              .disabled(isDisabled)
              .size(20)
              .flex()
              .items_center()
              .justify_center()
              .accessibility_label(item.label)
              .on_change((nextChecked, innerCx) => {
                if (isDisabled) return;
                host.controller.toggleChecklistItem(block.id, item.id, nextChecked);
                innerCx?.notify?.();
              })
              .child(
                div()
                  .size(14)
                  .rounded(3)
                  .border_1()
                  .border_color(isChecked ? t.accent : t.input)
                  .bg(isChecked ? t.accent : t.background)
                  .flex()
                  .items_center()
                  .justify_center()
                  .text_size(10)
                  .text_color(t.accent_foreground)
                  .child(isChecked ? "✓" : ""),
              ),
          )
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(3)
              .child(
                text(item.label, isChecked ? t.muted : t.foreground, 12.5).font_medium(),
              )
              .when(Boolean(item.description), el =>
                el.child(text(item.description, t.muted, 11)),
              )
              .when(Boolean(item.owner || item.due || item.status), el =>
                el.child(
                  h_flex()
                    .flex_wrap()
                    .items_center()
                    .gap(5)
                    .pt(2)
                    .when(Boolean(item.status), row =>
                      row.child(
                        Badge(String(item.status), {
                          variant: statusVariantForBadge(item.status),
                          dot: true,
                        }),
                      ),
                    )
                    .when(Boolean(item.owner), row =>
                      row.child(Badge(`@${item.owner}`, { variant: "neutral" })),
                    )
                    .when(Boolean(item.due), row =>
                      row.child(text(`Due ${item.due}`, t.dim, 10.5)),
                    ),
                ),
              ),
          );
      }),
    );

  return Card(`${host.id}-${block.id}`, {
    title: block.title ?? "Checklist",
    subtitle: block.subtitle ?? "",
    extra: Badge(editable ? "Interactive" : "Read-only", {
      variant: editable ? "info" : "neutral",
    }),
    body: listEl,
  });
}

function renderFormBlock(block, host, cx) {
  const state = host.controller.getBlockState(block.id);
  const key = `form:${block.id}`;
  const form = host.ensureChild(
    key,
    () => new StructuredFormController(),
    {
      id: `${host.id}-${block.id}`,
      title: block.title ?? "",
      subtitle: block.subtitle ?? block.description ?? "",
      fields: block.fields ?? [],
      values: state?.values ?? {},
      mode: state?.mode ?? block.mode ?? "draft",
      submit_label: block.submit_label ?? "Submit",
      width: host.width,
      onChange: (fieldId, value, _allValues, innerCx) => {
        host.controller.setFormValues(block.id, { [fieldId]: value });
        innerCx?.notify?.();
      },
      onSubmit: (_payload, innerCx) => {
        host.controller.submitForm(block.id);
        innerCx?.notify?.();
      },
      expose: false,
    },
    cx,
  );

  if (state) {
    form.update({
      values: state.values,
      workflowState: state.mode,
      title: block.title ?? "",
      subtitle: block.subtitle ?? block.description ?? "",
    });
  }

  return form.render(cx);
}

function renderTabsBlock(block, host, cx) {
  const state = host.controller.getBlockState(block.id);
  const tabs = block.tabs ?? [];
  const activeTabId = state?.active_tab ?? block.default_tab ?? tabs[0]?.id ?? null;
  const activeTab = tabs.find(tb => tb.id === activeTabId) ?? tabs[0] ?? null;

  const key = `tabs:${block.id}`;
  const strip = host.ensureChild(
    key,
    () => new TabStripController(),
    {
      id: `${host.id}-${block.id}-strip`,
      variant: block.variant ?? "pill",
      value: activeTabId,
      accessibilityLabel: block.title || "Artifact tabs",
      items: tabs.map(tb => ({
        id: tb.id,
        label: tb.label,
        icon: tb.icon ?? null,
        badge: tb.badge ?? null,
        disabled: Boolean(tb.disabled),
      })),
      onChange: (tabId, innerCx) => {
        host.controller.setActiveTab(block.id, tabId);
        innerCx?.notify?.();
      },
      expose: false,
    },
    cx,
  );

  if (strip.value !== activeTabId && activeTabId != null) {
    strip.setValue(activeTabId);
  }

  const content = v_flex()
    .w_full()
    .min_w(0)
    .gap(12)
    .child(strip.render(cx))
    .when(Boolean(activeTab?.blocks?.length), el =>
      el.children(activeTab.blocks.map(child => host.renderBlock(child, cx))),
    );

  if (block.title || block.subtitle) {
    return Card(`${host.id}-${block.id}`, {
      title: block.title ?? "",
      subtitle: block.subtitle ?? "",
      body: content,
    });
  }
  return v_flex().id(`${host.id}-${block.id}`).w_full().min_w(0).child(content);
}

function renderDetailProjection(block, host, cx) {
  const t = theme();
  const record = host.controller.getMasterDetailRecord(block.id);
  if (!record) {
    return EmptyState(`${host.id}-${block.id}-empty`, {
      icon: "inspect",
      title: "Nothing selected",
      description: block.empty_message ?? "Select an item to inspect details.",
    });
  }

  const kvItems = (record.fields ?? []).map(f => ({
    label: f.label,
    value: f.value != null ? String(f.value) : "—",
    mono: f.mono,
    tone: f.tone,
  }));

  const body = v_flex()
    .w_full()
    .min_w(0)
    .gap(10)
    .when(kvItems.length > 0, el => el.child(KeyValue(kvItems, { compact: host.width < 480 })))
    .when(Array.isArray(block.detail?.blocks) && block.detail.blocks.length > 0, el =>
      el.children(block.detail.blocks.map(child => host.renderBlock(child, cx))),
    );

  return Card(`${host.id}-${block.id}-detail`, {
    title: String(record.title ?? record.id),
    subtitle: String(record.subtitle ?? ""),
    extra: record.status
      ? Badge(String(record.status), { variant: statusVariantForBadge(record.status), dot: true })
      : null,
    body,
  });
}

function renderMasterDetailBlock(block, host, cx) {
  // Bound to a sibling master block via `master_block_id`: render synchronized inspector
  if (!block.master && block.master_block_id) {
    return renderDetailProjection(block, host, cx);
  }

  // Inline master block: use MasterDetailController with custom renderMaster / renderDetail
  const key = `master_detail:${block.id}`;
  const state = host.controller.getBlockState(block.id);
  const masterData = block.master ? host.controller.getBlockDataset(block.master.id) : [];

  const md = host.ensureChild(
    key,
    () => new MasterDetailController(),
    {
      id: `${host.id}-${block.id}`,
      title: block.title ?? "",
      subtitle: block.subtitle ?? "",
      records: Array.isArray(masterData) ? masterData : [],
      split_ratio: block.split_ratio ?? 0.5,
      empty_message: block.empty_message ?? "Select an item to inspect details.",
      selectedId: state?.selected_id ?? null,
      detailFields: block.detail?.fields ?? [],
      titleKey: block.detail?.title_field ?? "name",
      subtitleKey: block.detail?.subtitle_field ?? "subtitle",
      statusKey: block.detail?.status_field ?? "status",
      renderMaster: block.master ? (_ctx, innerCx) => host.renderBlock(block.master, innerCx) : null,
      renderDetail: (_rec, innerCx) => renderDetailProjection(block, host, innerCx),
      onSelect: (_record, recId, innerCx) => {
        host.controller.selectMasterDetail(block.id, recId);
        innerCx?.notify?.();
      },
      expose: false,
    },
    cx,
  );

  if (typeof md.update === "function") {
    md.update({
      records: Array.isArray(masterData) ? masterData : [],
      selectedId: state?.selected_id ?? null,
    });
  }

  return md.render(cx);
}

function renderDashboardBlock(block, host, cx) {
  const layout = resolveDashboardLayout(block, host.width);

  const grid = v_flex()
    .id(`${host.id}-${block.id}`)
    .w_full()
    .min_w(0)
    .gap(layout.gap)
    .children(
      layout.rows.map((rowSlots, rowIdx) => {
        if (rowSlots.length === 1) {
          return div()
            .id(`${host.id}-${block.id}-row-${rowIdx}`)
            .w_full()
            .min_w(0)
            .child(host.renderBlock(rowSlots[0].block, cx));
        }
        return h_flex()
          .id(`${host.id}-${block.id}-row-${rowIdx}`)
          .w_full()
          .min_w(0)
          .items_start()
          .gap(layout.gap)
          .children(
            rowSlots.map(slot =>
              div()
                .flex_1()
                .min_w(0)
                .child(host.renderBlock(slot.block, cx)),
            ),
          );
      }),
    );

  if (block.title || block.subtitle) {
    return Card(`${host.id}-${block.id}-card`, {
      title: block.title ?? "",
      subtitle: block.subtitle ?? "",
      body: grid,
    });
  }
  return grid;
}

/**
 * Safe themed fallback card for unrecognized future block types (docs/SCHEMA.md Section 5).
 * Never throws, never executes content, preserves payload in collapsible read-only CodeBlock.
 */
export function renderUnknownBlockFallback(block, host, _cx) {
  const t = theme();
  const rawKey = block.id ?? "unknown";
  const isExpanded = host.expandedFallbacks.has(rawKey);
  const blockType = block.original_type ?? block.type ?? "unknown";
  const payloadJson = JSON.stringify(block.raw ?? block, null, 2);

  const body = v_flex()
    .w_full()
    .min_w(0)
    .gap(10)
    .child(
      Alert(`${host.id}-${rawKey}-unsupported`, {
        variant: "warning",
        title: `Unsupported block type "${blockType}" (id: ${rawKey})`,
        description:
          block.fallback_text ||
          "This artifact contains a block type not supported by this version of herdr-ui. Its raw JSON payload is preserved safely below.",
      }),
    )
    .child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(8)
        .child(text("Sanitized JSON payload", t.muted, 11.5).font_medium())
        .child(
          Button(`${host.id}-${rawKey}-toggle-json`, {
            label: isExpanded ? "Hide JSON" : "Inspect JSON",
            variant: "outline",
            size: "sm",
            icon: isExpanded ? "chevron-down" : "chevron-right",
            onClick: (_e, innerCx) => {
              if (host.expandedFallbacks.has(rawKey)) host.expandedFallbacks.delete(rawKey);
              else host.expandedFallbacks.add(rawKey);
              innerCx?.notify?.();
            },
          }),
        ),
    )
    .when(isExpanded, el =>
      el.child(
        CodeBlock(`${host.id}-${rawKey}-payload`, {
          code: payloadJson,
          language: "json",
          copyable: true,
        }),
      ),
    );

  return Card(`${host.id}-${rawKey}`, {
    title: block.title || `Unsupported Block (${blockType})`,
    subtitle: block.subtitle ?? "",
    variant: "surface",
    body,
  });
}

/**
 * Extensible registry mapping all 13 allowlisted block types to native GPUI renderers.
 * Callers can override or extend via `props.renderers` on `ArtifactHost` / `ArtifactView`.
 */
export const DEFAULT_BLOCK_RENDERERS = Object.freeze({
  markdown: renderMarkdownBlock,
  image: renderImageBlock,
  metrics: renderMetricsBlock,
  table: renderTableBlock,
  tree_grid: renderTreeGridBlock,
  chart: renderChartBlock,
  comparison: renderComparisonBlock,
  flow: renderFlowBlock,
  checklist: renderChecklistBlock,
  form: renderFormBlock,
  tabs: renderTabsBlock,
  master_detail: renderMasterDetailBlock,
  dashboard: renderDashboardBlock,
});

// ---------------------------------------------------------------------------
// Composable GPUI Controller (`ArtifactHost`) & View Wrapper (`ArtifactView`)
// ---------------------------------------------------------------------------

/** Thrown by `ensureChild` while a child controller is being created outside render. */
class PendingChildError extends Error {
  constructor(key) {
    super(`Artifact child "${key}" is being created`);
    this.name = "PendingChildError";
  }
}

function renderPendingBlock(block, host) {
  return Card(`${host.id}-${block.id}-pending`, {
    title: block.title ?? "",
    subtitle: block.subtitle ?? "",
    body: v_flex().w_full().min_w(0).gap(8).child(Skeleton({ height: 14 })).child(Skeleton({ width: 220, height: 14 })),
  });
}

/**
 * Multi-instance-safe native GPUI Artifact controller.
 * Wraps `ArtifactController` with `UIHost` child lifecycle management, zoom-safe
 * responsive width tracking (340–900+ logical px), `DataStateView` async wrappers,
 * dismissible cross-block link filter badges, extensible `DEFAULT_BLOCK_RENDERERS`,
 * and opt-in `scopeUI` publishing under `workbench.ui.<mod>.artifact.<id>`.
 */
export class ArtifactHost {
  init(props = {}, cx) {
    this.ui = new UIHost();
    this.childControllers = new Map();
    this.expandedFallbacks = new Set();
    this.width = Number.isFinite(props?.width) ? props.width : 420;
    this.expose = Boolean(props?.expose);
    this.scope = props?.scope ?? null;
    this.showHeader = props?.showHeader !== false;
    this.onRetry = typeof props?.onRetry === "function" ? props.onRetry : null;
    this.onStateChange = typeof props?.onStateChange === "function" ? props.onStateChange : null;
    this.renderers = {
      ...DEFAULT_BLOCK_RENDERERS,
      ...(props?.renderers && typeof props.renderers === "object" ? props.renderers : {}),
    };

    this.controller =
      props?.controller instanceof ArtifactController
        ? props.controller
        : new ArtifactController({
            id: props?.id,
            document: props?.document,
            strict: props?.strict,
            allowUnknownBlocks: props?.allowUnknownBlocks,
            allowRemoteImageUrls: props?.allowRemoteImageUrls,
            context: props?.context,
            dataSources: props?.dataSources,
            onStateChange: (snap, reason) => this.onStateChange?.(snap, reason),
          });

    this.id = props?.id ?? this.controller.id ?? "artifact";
    return this;
  }

  ensureChild(key, factory, initProps, cx) {
    if (this.childControllers.has(key)) {
      return this.childControllers.get(key);
    }
    const needsInit = initProps !== null && typeof factory === "function";
    // Herdr refuses cx.focus_handle() during render, and most block controllers
    // create focus handles in init(). Children first needed while rendering are
    // therefore created in a task, which may make them; the block shows a
    // placeholder for that one frame.
    if (needsInit && this._rendering && typeof cx?.spawn === "function") {
      if (!checking()) this._spawnChild(key, factory, initProps, cx);
      throw new PendingChildError(key);
    }
    return this._createChild(key, factory, initProps, cx);
  }

  _createChild(key, factory, initProps, cx) {
    const instance = factory();
    if (initProps !== null && typeof instance?.init === "function") {
      this.ui.use(instance, initProps, cx);
    } else {
      this.ui.track(instance);
    }
    this.childControllers.set(key, instance);
    return instance;
  }

  _spawnChild(key, factory, initProps, cx) {
    this.pendingChildren ??= new Set();
    if (this.pendingChildren.has(key)) return;
    this.pendingChildren.add(key);
    const generation = this.generation ?? 0;
    cx.spawn(async taskCx => {
      // The task body starts synchronously inside render; yield before creating.
      await taskCx.sleep(0);
      this.pendingChildren?.delete(key);
      if ((this.generation ?? 0) !== generation || this.childControllers.has(key)) return;
      this._createChild(key, factory, initProps, taskCx);
      taskCx?.notify?.();
    });
  }

  _disposeChildren() {
    this.generation = (this.generation ?? 0) + 1;
    this.pendingChildren?.clear();
    this.ui.dispose();
    this.ui = new UIHost();
    this.childControllers.clear();
  }

  setDocument(doc, cx = null) {
    this._disposeChildren();
    const res = this.controller.loadDocument(doc, { id: this.id });
    cx?.notify?.();
    return res;
  }

  update(props = {}, cx = null) {
    if (!props) return;
    if (props.width !== undefined && Number.isFinite(props.width)) {
      this.width = props.width;
    }
    if (props.expose !== undefined) this.expose = Boolean(props.expose);
    if (props.scope !== undefined) this.scope = props.scope;
    if (props.renderers && typeof props.renderers === "object") {
      this.renderers = { ...DEFAULT_BLOCK_RENDERERS, ...props.renderers };
    }
    if (props.document !== undefined) {
      this.setDocument(props.document, cx);
    }
  }

  read() {
    return this.controller.read();
  }

  snapshot() {
    return this.controller.snapshot();
  }

  dispatchAction(request, cx = null) {
    const prevDocId = this.controller.document?.id;
    const reply = this.controller.dispatchAction(request);
    if (request?.action === "document.set" && reply.ok && this.controller.document?.id !== prevDocId) {
      this._disposeChildren();
    }
    cx?.notify?.();
    return reply;
  }

  renderBlock(block, cx) {
    if (!block) return div();

    const activeLinks = this.controller.getActiveLinksForBlock(block.id);
    const asyncState = this.controller.getBlockAsyncState(block.id);
    const compact = this.width < 480;

    let rendered;
    try {
      if (block.kind === "unknown_block_fallback") {
        rendered = renderUnknownBlockFallback(block, this, cx);
      } else {
        const renderer = this.renderers[block.type];
        rendered =
          typeof renderer === "function"
            ? renderer(block, this, cx)
            : renderUnknownBlockFallback(block, this, cx);
      }
    } catch (err) {
      if (err instanceof PendingChildError) {
        return renderPendingBlock(block, this);
      }
      rendered = Alert(`${this.id}-${block.id}-render-error`, {
        variant: "error",
        title: `Failed to render block "${block.id}" (${block.type})`,
        description: String(err?.message ?? err),
      });
    }

    // Wrap non-ready async states using DataStateView (preserves content when stale)
    if (asyncState && asyncState.status !== "ready") {
      rendered = DataStateView(`${this.id}-${block.id}-state`, {
        status: asyncState.status,
        source: asyncState.source,
        updatedAt: asyncState.updated_at,
        message: asyncState.message,
        samplesNeeded: asyncState.samples_needed,
        compact,
        content: rendered,
        onRetry: this.onRetry ? innerCx => this.onRetry(block.id, innerCx) : null,
      });
    }

    // Show dismissible active cross-block filter/highlight badges above the block
    if (activeLinks.length === 0) {
      return rendered;
    }

    return v_flex()
      .w_full()
      .min_w(0)
      .gap(6)
      .child(
        h_flex()
          .id(`${this.id}-${block.id}-links`)
          .w_full()
          .min_w(0)
          .flex_wrap()
          .items_center()
          .gap(6)
          .children(
            activeLinks.map(link =>
              Badge(`${link.action}: ${String(link.value ?? "")}`, {
                id: `${this.id}-${block.id}-link-${link.link_id}`,
                variant: "info",
                dot: true,
                onRemove: (_e, innerCx) => {
                  this.controller.clearLinks(link.link_id);
                  innerCx?.notify?.();
                },
              }),
            ),
          )
          .when(activeLinks.length > 1, row =>
            row.child(
              Button(`${this.id}-${block.id}-clear-links`, {
                label: "Clear filters",
                variant: "ghost",
                size: "sm",
                onClick: (_e, innerCx) => {
                  this.controller.clearLinks();
                  innerCx?.notify?.();
                },
              }),
            ),
          ),
      )
      .child(rendered);
  }

  _renderHeader(doc, t) {
    const compact = this.width < 480;
    const activeCount = this.controller.activeLinks.size;

    return h_flex()
      .id(`${this.id}-header`)
      .w_full()
      .min_w(0)
      .flex_wrap()
      .items_start()
      .justify_between()
      .gap(8)
      .pb(10)
      .border_b(1)
      .border_color(t.border)
      .child(
        v_flex()
          .flex_1()
          .min_w(160)
          .gap(3)
          .child(
            text(doc.title, t.foreground, compact ? 15 : 16.5)
              .font_semibold()
              .truncate(),
          )
          .when(Boolean(doc.subtitle), el =>
            el.child(text(doc.subtitle, t.muted, 11.5)),
          )
          .when(Boolean(doc.author?.name || doc.source?.label), el =>
            el.child(
              h_flex()
                .flex_wrap()
                .items_center()
                .gap(6)
                .pt(2)
                .when(Boolean(doc.author?.name), row =>
                  row.child(text(`By ${doc.author.name}`, t.dim, 10.5)),
                )
                .when(Boolean(doc.source?.label), row =>
                  row.child(text(doc.source.label, t.dim, 10.5)),
                ),
            ),
          ),
      )
      .child(
        h_flex()
          .flex_none()
          .flex_wrap()
          .items_center()
          .gap(6)
          .child(Badge(doc.kind ?? "report", { variant: "neutral" }))
          .when(Boolean(doc.source), row =>
            row.child(
              FreshnessBadge(`${this.id}-source`, {
                source: doc.source.mode,
                updatedAt: doc.source.updated_at ?? doc.updated_at ?? null,
                staleAfterMs: doc.source.stale_after_ms,
                compact,
              }),
            ),
          )
          .when(activeCount > 0, row =>
            row.child(
              Button(`${this.id}-clear-all-links`, {
                label: `Clear ${activeCount} filter${activeCount > 1 ? "s" : ""}`,
                variant: "outline",
                size: "sm",
                icon: "filter",
                onClick: (_e, innerCx) => {
                  this.controller.clearLinks();
                  innerCx?.notify?.();
                },
              }),
            ),
          ),
      );
  }

  render(cx) {
    this._rendering = true;
    try {
      return this._renderDocument(cx);
    } finally {
      this._rendering = false;
    }
  }

  _renderDocument(cx) {
    const t = theme();
    const snap = this.controller.snapshot();
    scopeUI(`artifact.${this.id}`, snap, { expose: this.expose, scope: this.scope });

    const root = v_flex()
      .id(this.id)
      .w_full()
      .min_w(0)
      .gap(this.controller.document?.layout?.gap ?? 12)
      .on_size_change(({ width }, innerCx) => {
        const zoom = settings()?.zoom || 1;
        const logical = width / zoom;
        if (Number.isFinite(logical) && Math.abs((this.width ?? 0) - logical) > 0.5) {
          this.width = logical;
          innerCx?.notify?.();
        }
      });

    if (!this.controller.validation.ok || !this.controller.document) {
      const errs = this.controller.validation.errors ?? [];
      const summary = errs
        .slice(0, 5)
        .map(e => `[${e.code}] ${e.path}: ${e.message}`)
        .join("\n");
      return root.child(
        Alert(`${this.id}-invalid`, {
          variant: "error",
          title: `Invalid Artifact Document (${errs.length} error${errs.length === 1 ? "" : "s"})`,
          description: summary || "No valid artifact document loaded.",
        }),
      );
    }

    const doc = this.controller.document;
    const warnings = this.controller.validation.warnings ?? [];
    const rootIsDashboard = doc.layout?.preset === "dashboard";

    return root
      .when(this.showHeader, el => el.child(this._renderHeader(doc, t)))
      .when(warnings.length > 0, el =>
        el.child(
          Alert(`${this.id}-warnings`, {
            variant: "warning",
            title: `${warnings.length} compatibility notice${warnings.length === 1 ? "" : "s"}`,
            description: warnings.map(w => `${w.path}: ${w.message}`).join(" · "),
          }),
        ),
      )
      .when(rootIsDashboard, el =>
        el.child(
          renderDashboardBlock(
            {
              id: `${doc.id}-root-grid`,
              type: "dashboard",
              preset: "grid",
              gap: doc.layout?.gap ?? 12,
              blocks: doc.blocks,
            },
            this,
            cx,
          ),
        ),
      )
      .when(!rootIsDashboard, el =>
        el.children(doc.blocks.map(block => this.renderBlock(block, cx))),
      );
  }

  close() {
    this._disposeChildren();
    this.controller?.close();
    scopeUI(`artifact.${this.id}`, { mounted: false }, { expose: this.expose, scope: this.scope });
  }
}

/**
 * Standalone GPUI View wrapper around `ArtifactHost`.
 */
export class ArtifactView extends View {
  init(props, cx) {
    this.host = new ArtifactHost();
    this.host.init(props, cx);
  }

  update(props, cx) {
    this.host?.update(props, cx);
  }

  render(cx) {
    return this.host.render(cx);
  }

  close() {
    this.host?.close();
  }
}

export default ArtifactView;
