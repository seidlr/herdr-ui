// Single barrel re-exporting the Herdr UI component library (Phase 1 + Phase 2).
// Uses explicit named re-exports where modules share helper names (e.g., `clamp`,
// `computeBarGeometry`, `ChartController`) so there are zero ESM export collisions.

export * from "./config.js";
export * from "./ui-state-model.js";
export * from "./lifecycle.js";
export * from "./core.js";
export * from "./data-model.js";
export * from "./data.js";
export { isOptionDisabled, normalizeOption } from "./forms-model.js";
export * from "./forms.js";
export * from "./sparkline-model.js";
export * from "./sparkline.js";
export { default as Sparkline } from "./sparkline.js";
export * from "./toasts.js";
export * from "./model.js";
export * from "./composites.js";
export * from "./tree-grid.js";
export {
  TimelineGanttController,
  TimelineGantt,
  TIMELINE_STATUSES,
  TimelineGanttModel,
  computeBarGeometry as computeTimelineBarGeometry,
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
} from "./timeline-gantt.js";
export * from "./structured-form.js";
export {
  DEFAULT_SPLIT_BREAKPOINT,
  DEFAULT_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
  MAX_SPLIT_RATIO,
  DETAIL_FIELD_TYPES,
  normalizeKey,
  getFieldValue,
  normalizeDetailFields,
  projectDetail,
  filterSortMasterRecords,
} from "./master-detail-model.js";
export {
  MasterDetailController,
  MasterDetail,
  MasterDetailModel,
  resolveLayoutMode,
  resolveSplitLayout,
} from "./master-detail.js";
export {
  COMPACT_MATRIX_BREAKPOINT,
  DEFAULT_DISAGREEMENT_SPREAD,
  DEFAULT_EVALUATOR_SPREAD,
  COMPARISON_CELL_TYPES,
  cellKey,
  normalizeOptions,
  normalizeCriteria,
  inferCellType,
  normalizeCells,
  extractNumericScore,
  resolveRecommendation,
} from "./comparison-matrix-model.js";
export {
  ComparisonMatrixController,
  ComparisonMatrix,
  ComparisonMatrixModel,
  computeTotals,
  detectDisagreements,
  resolveMatrixLayoutMode,
} from "./comparison-matrix.js";
export { ChartController as ChartModelController } from "./charts-model.js";
export {
  renderAnalyticalChart,
  ChartController,
  AnalyticalChart,
  CHART_TYPES,
  CHART_PALETTE,
  resolveResponsiveLayout,
  computeNiceTicks,
  computeLinearScale,
  formatChartValue,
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
} from "./charts.js";
export {
  LAYOUT_DIRECTIONS,
  LAYOUT_MODES,
  HIGHLIGHT_MODES,
  GROUP_PADDING,
  COLLAPSED_GROUP_SIZE,
  FLOW_LIMITS,
} from "./flow-model.js";
export {
  FlowGraphController,
  FlowGraph,
  FLOW_SCHEMA_VERSION,
  NODE,
  NODE_TYPES,
  NODE_STATUSES,
  FlowController,
  clamp as flowClamp,
  clone,
  nodeWidth,
  nodeHeight,
  nodeRect,
  screenPoint,
  worldPoint,
  zoomAt,
  graphBounds,
  fitGraph,
  port,
  flowTarget,
  edgeCurve,
  curvePoint,
  hitEdge,
  connectionError,
  moveNode,
  moveNodes,
  removeSelection,
  restoreFlow,
  validateGraphJson,
  computeAutoLayout,
  computeVisibleGraph,
  computeDependencies,
  computeCriticalPath,
  searchGraphNodes,
  sampleFlow,
} from "./flow.js";
export {
  ALLOWLISTED_SOURCE_MODES,
  ALLOWLISTED_TONES,
  ALLOWLISTED_LINK_EVENTS,
  ALLOWLISTED_LINK_ACTIONS,
  ALLOWLISTED_SPARKLINE_TYPES,
  ALLOWLISTED_PLOT_CHART_TYPES,
  ALLOWLISTED_FORM_FIELD_TYPES,
  ALLOWLISTED_FORM_MODES,
  ALLOWLISTED_FLOW_NODE_TYPES,
  ALLOWLISTED_FLOW_NODE_STATUSES,
  RESERVED_KEYS,
} from "./artifact-model.js";
export {
  renderUnknownBlockFallback,
  DEFAULT_BLOCK_RENDERERS,
  ArtifactHost,
  ArtifactView,
  ARTIFACT_SCHEMA_VERSION,
  ALLOWLISTED_BLOCK_TYPES,
  ALLOWLISTED_DOCUMENT_KINDS,
  ALLOWLISTED_ASYNC_STATUSES,
  ALLOWLISTED_DASHBOARD_PRESETS,
  ArtifactValidationError,
  validateArtifact,
  validateArtifactDocument,
  parseArtifact,
  resolveResponsiveTier,
  resolveMetricsColumns,
  resolveMasterDetailMode,
  resolveDashboardLayout,
  parseMarkdownInline,
  parseMarkdownBlocks,
  evaluateVisibleWhen,
  ArtifactController,
} from "./artifact.js";
