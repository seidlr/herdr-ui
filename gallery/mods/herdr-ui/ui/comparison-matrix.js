import { View, div } from "gpui-kit";
import {
  Button as NativeButton,
  ScrollHandle,
  h_flex,
  v_flex,
} from "gpui-base";
import { settings, theme } from "herdr";
import {
  Badge,
  Button,
  EmptyState,
  Icon,
  Kbd,
  ProgressBar,
  text,
} from "./core.js";
import { scopeUI } from "./lifecycle.js";
import {
  COMPACT_MATRIX_BREAKPOINT,
  ComparisonMatrixModel,
  computeTotals,
  detectDisagreements,
  resolveMatrixLayoutMode,
} from "./comparison-matrix-model.js";

export {
  ComparisonMatrixModel,
  computeTotals,
  detectDisagreements,
  resolveMatrixLayoutMode,
};

function toneColor(tone, t) {
  switch (tone) {
    case "primary":
      return t.accent;
    case "info":
      return t.ansi4 ?? t.accent;
    case "success":
    case "done":
      return t.ansi2 ?? t.done ?? t.foreground;
    case "warning":
    case "working":
      return t.ansi3 ?? t.working ?? t.foreground;
    case "error":
    case "danger":
    case "blocked":
      return t.ansi1 ?? t.blocked ?? t.foreground;
    default:
      return t.muted;
  }
}

function togglePill(id, label, selected, onClick, t, { icon = null, accentTone = null } = {}) {
  const tone = accentTone ? toneColor(accentTone, t) : selected ? t.foreground : t.muted;
  return NativeButton.new(id)
    .h(26)
    .flex_none()
    .px(8)
    .rounded(5)
    .border_1()
    .border_color(selected ? t.accent : t.border)
    .bg(selected ? t.selected : t.background)
    .text_color(tone)
    .selected(selected)
    .cursor_pointer()
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .focus(s => s.border_1().border_color(t.accent))
    .accessibility_label(label)
    .on_click(onClick)
    .child(
      h_flex()
        .items_center()
        .gap(5)
        .when(Boolean(icon), el => el.child(Icon(icon, 12, tone)))
        .child(text(label, tone, 11).font_medium().whitespace_nowrap()),
    );
}

function formatTotalLabel(entry, mode) {
  if (!entry || entry.scoredCount === 0) return "—";
  return mode === "raw" ? `${entry.rawScore} pts` : `${entry.normalizedScore}/100`;
}

function formatDisagreementReason(reason) {
  switch (reason) {
    case "score_spread":
      return "Wide score spread";
    case "evaluator_divergence":
      return "Evaluator split";
    case "polarity_conflict":
      return "Conflicting outcomes";
    case "explicit":
      return "Flagged disagreement";
    default:
      return String(reason);
  }
}

/**
 * Stateful GPUI controller for `ComparisonMatrix`.
 * Renders a weighted alternatives-vs-criteria matrix with automatic disagreement highlighting,
 * expandable evidence drawers, recommended-option callout, keyboard inspection, and a compact
 * tabbed card fallback for narrow right-panel widths (340-440 logical px).
 */
export class ComparisonMatrixController {
  init(props = {}, cx) {
    this.id = String(props.id ?? "comparison-matrix");
    this.title = props.title ?? "";
    this.subtitle = props.subtitle ?? "";
    this.showHeader = props.showHeader !== false;
    this.showTotals = props.showTotals !== false;
    this.showRecommendation = props.showRecommendation !== false;
    this.showControls = props.showControls !== false;
    this.criterionColWidth = props.criterionColWidth ?? 160;
    this.optionColWidth = props.optionColWidth ?? 148;
    this.expose = Boolean(props.expose);
    this.scope = props.scope ?? null;

    this.model = new ComparisonMatrixModel({
      ...props,
      id: this.id,
      compactBreakpoint: props.compactBreakpoint ?? COMPACT_MATRIX_BREAKPOINT,
    });

    this.gridFocus = cx.focus_handle();
    this.scrollX = ScrollHandle.new();
    this.scrollY = ScrollHandle.new();
  }

  update(props = {}) {
    if (!props) return;
    if (props.title !== undefined) this.title = props.title;
    if (props.subtitle !== undefined) this.subtitle = props.subtitle;
    if (
      props.options !== undefined ||
      props.criteria !== undefined ||
      props.cells !== undefined ||
      props.recommendedId !== undefined ||
      props.recommended_option_id !== undefined ||
      props.recommendedRationale !== undefined ||
      props.summary !== undefined
    ) {
      this.model.setData({
        options: props.options,
        criteria: props.criteria,
        cells: props.cells,
        recommendedId: props.recommendedId ?? props.recommended_option_id,
        recommendedRationale: props.recommendedRationale ?? props.rationale,
        summary: props.summary,
      });
    }
    if (props.scoreMode !== undefined || props.score_mode !== undefined) {
      this.model.setScoreMode(props.scoreMode ?? props.score_mode);
    }
    if (props.onlyDisagreements !== undefined || props.only_disagreements !== undefined) {
      this.model.setOnlyDisagreements(props.onlyDisagreements ?? props.only_disagreements);
    }
    if (props.highlightDisagreements !== undefined || props.highlight_disagreements !== undefined) {
      this.model.setHighlightDisagreements(
        props.highlightDisagreements ?? props.highlight_disagreements,
      );
    }
    if (props.width !== undefined) this.model.setWidth(props.width);
    if (props.activeOptionId !== undefined) this.model.setActiveOption(props.activeOptionId);
  }

  computeTotals(mode) {
    return this.model.computeTotals(mode);
  }

  detectDisagreements() {
    return this.model.detectDisagreements();
  }

  toggleEvidence(criterionId, optionId, cx = null) {
    const expanded = this.model.toggleEvidence(criterionId, optionId);
    cx?.notify();
    return expanded;
  }

  setOnlyDisagreements(flag, cx = null) {
    const changed = this.model.setOnlyDisagreements(flag);
    if (changed) cx?.notify();
    return changed;
  }

  toggleOnlyDisagreements(cx = null) {
    this.model.toggleOnlyDisagreements();
    cx?.notify();
  }

  setScoreMode(mode, cx = null) {
    const changed = this.model.setScoreMode(mode);
    if (changed) cx?.notify();
    return changed;
  }

  setActiveOption(optionId, cx = null) {
    const changed = this.model.setActiveOption(optionId);
    if (changed) cx?.notify();
    return changed;
  }

  setWidth(width, cx = null) {
    const changed = this.model.setWidth(width);
    if (changed) cx?.notify();
    return changed;
  }

  handleKey(event, cx = null) {
    const res = this.model.handleKey(event);
    if (res.handled) {
      cx?.stop_propagation?.();
      cx?.notify?.();
    }
    return res;
  }

  snapshot() {
    return this.model.snapshot();
  }

  renderCellValue(cell, criterion, t) {
    if (!cell) {
      return text("—", t.dim, 11.5);
    }

    const tone = toneColor(cell.tone, t);

    if (cell.type === "check" || cell.type === "bool") {
      const ok = Boolean(cell.checked);
      return h_flex()
        .items_center()
        .gap(5)
        .child(Icon(ok ? "check" : "close", 13, ok ? t.ansi2 : t.ansi1))
        .child(text(ok ? "Yes" : "No", ok ? t.ansi2 : t.ansi1, 11.5).font_medium());
    }

    if (cell.type === "verdict" || cell.type === "badge") {
      return h_flex()
        .items_center()
        .flex_wrap()
        .gap(5)
        .child(Badge(cell.displayValue, { variant: cell.tone || "neutral", dot: true }))
        .when(cell.score !== null, el =>
          el.child(text(`${cell.score}${criterion.unit}`, t.muted, 10.5).font_medium()),
        );
    }

    if (cell.type === "score" && cell.score !== null) {
      const pct = Math.max(0, Math.min(100, (cell.score / criterion.maxScore) * 100));
      return v_flex()
        .w_full()
        .min_w(0)
        .gap(4)
        .child(
          h_flex()
            .w_full()
            .min_w(0)
            .items_center()
            .justify_between()
            .gap(4)
            .child(
              text(`${cell.score}${criterion.unit}`, tone, 12)
                .font_semibold()
                .whitespace_nowrap(),
            )
            .when(cell.displayValue !== String(cell.score), row =>
              row.child(text(cell.displayValue, t.muted, 10.5).truncate()),
            ),
        )
        .child(
          div()
            .w_full()
            .h(4)
            .rounded(2)
            .bg(t.raised)
            .overflow_hidden()
            .child(div().h_full().w(`${Math.round(pct)}%`).rounded(2).bg(tone)),
        );
    }

    return v_flex()
      .w_full()
      .min_w(0)
      .gap(2)
      .child(text(cell.displayValue, t.foreground, 11.5))
      .when(cell.score !== null, el =>
        el.child(text(`Score: ${cell.score}${criterion.unit}`, t.muted, 10.5)),
      );
  }

  renderEvidenceDrawer(cell, criterion, option, t) {
    if (!cell || (!cell.evidence && cell.evaluators.length === 0)) return null;
    const keyId = `${this.id}-evidence-${criterion.id}-${option.id}`;
    return v_flex()
      .id(keyId)
      .w_full()
      .min_w(0)
      .p(9)
      .gap(6)
      .rounded(7)
      .border_1()
      .border_color(t.border)
      .bg(t.surface)
      .child(
        h_flex()
          .w_full()
          .min_w(0)
          .items_center()
          .justify_between()
          .gap(6)
          .child(
            h_flex()
              .items_center()
              .gap(5)
              .min_w(0)
              .child(Icon("inspect", 12, t.accent))
              .child(
                text(`${option.label} · ${criterion.label}`, t.foreground, 11)
                  .font_semibold()
                  .truncate(),
              ),
          )
          .child(
            NativeButton.new(`${keyId}-close`)
              .size(20)
              .rounded(4)
              .flex()
              .items_center()
              .justify_center()
              .cursor_pointer()
              .hover(s => s.bg(t.hover))
              .accessibility_label("Close evidence")
              .on_click((_e, clickCx) => this.toggleEvidence(criterion.id, option.id, clickCx))
              .child(Icon("close", 11, t.muted)),
          ),
      )
      .when(Boolean(cell.evidence), el => el.child(text(cell.evidence, t.muted, 11.5)))
      .when(cell.evaluators.length > 0, el =>
        el.child(
          h_flex()
            .flex_wrap()
            .gap(6)
            .pt(2)
            .children(
              cell.evaluators.map((ev, idx) =>
                h_flex()
                  .id(`${keyId}-eval-${idx}`)
                  .items_center()
                  .gap(5)
                  .px(7)
                  .py(3)
                  .rounded(5)
                  .bg(t.raised)
                  .border_1()
                  .border_color(t.border)
                  .child(text(ev.evaluator, t.muted, 10.5).font_medium())
                  .when(ev.score !== null, r =>
                    r.child(text(String(ev.score), t.foreground, 10.5).font_semibold()),
                  )
                  .when(Boolean(ev.verdict), r =>
                    r.child(text(ev.verdict, t.foreground, 10.5)),
                  ),
              ),
            ),
        ),
      );
  }

  renderRecommendationBanner(recommendation, t) {
    if (!this.showRecommendation || !recommendation) return null;
    const isExplicit = recommendation.source === "explicit";
    const scoreText =
      recommendation.score != null
        ? this.model.scoreMode === "raw"
          ? `${recommendation.rawScore} pts`
          : `${recommendation.normalizedScore}/100`
        : null;

    return h_flex()
      .id(`${this.id}-recommendation`)
      .w_full()
      .min_w(0)
      .items_stretch()
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.surface)
      .overflow_hidden()
      .child(div().w(3).self_stretch().flex_none().bg(t.ansi2 ?? t.accent))
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .items_start()
          .justify_between()
          .flex_wrap()
          .gap(8)
          .p(10)
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .items_start()
              .gap(8)
              .child(div().pt(1).flex_none().child(Icon("check", 15, t.ansi2 ?? t.accent)))
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(2)
                  .child(
                    h_flex()
                      .flex_wrap()
                      .items_center()
                      .gap(6)
                      .child(text(recommendation.label, t.foreground, 13).font_semibold())
                      .child(
                        Badge(isExplicit ? "Recommended" : "Top Weighted", {
                          variant: "success",
                          dot: true,
                        }),
                      ),
                  )
                  .child(text(recommendation.rationale, t.muted, 11.5)),
              ),
          )
          .when(Boolean(scoreText), el =>
            el.child(
              div()
                .flex_none()
                .px(8)
                .py(4)
                .rounded(6)
                .bg(t.raised)
                .border_1()
                .border_color(t.border)
                .child(text(scoreText, t.ansi2 ?? t.accent, 12).font_semibold()),
            ),
          ),
      );
  }

  renderCompactFallback(cx, t, visibleCriteria, totals, disagreements, recommendation) {
    const activeOption =
      this.model.options.find(o => o.id === this.model.activeOptionId) ?? this.model.options[0];
    if (!activeOption) {
      return EmptyState(`${this.id}-empty-options`, {
        icon: "layers",
        title: "No alternatives to compare",
        description: "Provide at least two options to build a comparison matrix.",
      });
    }

    const activeTotal = totals.byOption[activeOption.id];
    const isRecommended = recommendation?.optionId === activeOption.id;

    return v_flex()
      .id(`${this.id}-compact`)
      .w_full()
      .min_w(0)
      .gap(10)
      .track_focus(this.gridFocus)
      .tab_index(0)
      .focus(s => s.border_1().border_color(t.accent))
      .on_key_down((event, keyCx) => this.handleKey(event, keyCx))
      .child(
        h_flex()
          .id(`${this.id}-compact-tabs`)
          .w_full()
          .min_w(0)
          .flex_wrap()
          .gap(5)
          .role("tab_list")
          .accessibility_label("Comparison options")
          .children(
            this.model.options.map(opt => {
              const selected = opt.id === activeOption.id;
              const entry = totals.byOption[opt.id];
              const optRec = recommendation?.optionId === opt.id;
              const scoreLabel = formatTotalLabel(entry, this.model.scoreMode);
              return NativeButton.new(`${this.id}-opt-tab-${opt.id}`)
                .px(9)
                .py(5)
                .rounded(6)
                .border_1()
                .border_color(selected ? t.accent : t.border)
                .bg(selected ? t.selected : t.raised)
                .selected(selected)
                .cursor_pointer()
                .hover(s => s.bg(selected ? t.selected : t.hover))
                .focus(s => s.border_1().border_color(t.accent))
                .accessibility_label(`${opt.label}, score ${scoreLabel}`)
                .on_click((_e, clickCx) => this.setActiveOption(opt.id, clickCx))
                .child(
                  h_flex()
                    .items_center()
                    .gap(5)
                    .when(optRec, r => r.child(Icon("check", 11, t.ansi2 ?? t.accent)))
                    .child(text(opt.label, selected ? t.foreground : t.muted, 11.5).font_medium())
                    .child(text(scoreLabel, selected ? t.accent : t.dim, 10.5).font_semibold()),
                );
            }),
          ),
      )
      .when(this.showTotals && Boolean(activeTotal) && activeTotal.scoredCount > 0, el =>
        el.child(
          v_flex()
            .w_full()
            .min_w(0)
            .p(10)
            .gap(6)
            .rounded(8)
            .bg(t.surface)
            .border_1()
            .border_color(isRecommended ? t.ansi2 ?? t.accent : t.border)
            .child(
              h_flex()
                .w_full()
                .min_w(0)
                .items_center()
                .justify_between()
                .gap(6)
                .child(
                  v_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(1)
                    .child(text(activeOption.label, t.foreground, 12.5).font_semibold().truncate())
                    .when(Boolean(activeOption.subtitle), col =>
                      col.child(text(activeOption.subtitle, t.muted, 10.5).truncate()),
                    ),
                )
                .child(Badge(`#${activeTotal.rank}`, { variant: isRecommended ? "success" : "neutral" })),
            )
            .child(
              ProgressBar(`${this.id}-compact-total-${activeOption.id}`, {
                value: activeTotal.normalizedScore,
                max: 100,
                label:
                  this.model.scoreMode === "raw"
                    ? `Weighted: ${activeTotal.rawScore} / ${activeTotal.maxPossibleRaw}`
                    : "Normalized weighted score",
                showPercent: true,
                variant: isRecommended ? "success" : "primary",
              }),
            ),
        ),
      )
      .when(visibleCriteria.length === 0, el =>
        el.child(
          EmptyState(`${this.id}-compact-empty`, {
            icon: "filter",
            title: this.model.onlyDisagreements ? "No disagreements detected" : "No criteria defined",
            description: this.model.onlyDisagreements
              ? "All alternatives align within the disagreement threshold."
              : "Add evaluation criteria to compare alternatives.",
            action: this.model.onlyDisagreements
              ? Button(`${this.id}-compact-show-all`, {
                  label: "Show all criteria",
                  variant: "outline",
                  size: "sm",
                  onClick: (_e, clickCx) => this.setOnlyDisagreements(false, clickCx),
                })
              : null,
          }),
        ),
      )
      .when(visibleCriteria.length > 0, el =>
        el.child(
          v_flex()
            .w_full()
            .min_w(0)
            .gap(8)
            .children(
              visibleCriteria.map(crit => {
                const cell = this.model.getCell(crit.id, activeOption.id);
                const diag = disagreements.byCriterion[crit.id];
                const flagged = Boolean(this.model.highlightDisagreements && diag?.disagreed);
                const hasEv = Boolean(cell && (cell.evidence || cell.evaluators.length > 0));
                const evOpen = this.model.isEvidenceExpanded(crit.id, activeOption.id);
                const isFocused =
                  this.model.focusedCell?.criterionId === crit.id &&
                  this.model.focusedCell?.optionId === activeOption.id;

                return v_flex()
                  .id(`${this.id}-card-${crit.id}-${activeOption.id}`)
                  .w_full()
                  .min_w(0)
                  .rounded(8)
                  .border_1()
                  .border_color(isFocused ? t.accent : flagged ? t.ansi3 ?? t.working : t.border)
                  .bg(t.background)
                  .p(10)
                  .gap(7)
                  .child(
                    h_flex()
                      .w_full()
                      .min_w(0)
                      .items_center()
                      .justify_between()
                      .gap(6)
                      .child(
                        h_flex()
                          .flex_1()
                          .min_w(0)
                          .items_center()
                          .gap(6)
                          .child(text(crit.label, t.foreground, 12).font_semibold().truncate())
                          .child(Badge(`w${crit.weight}`, { variant: "neutral" })),
                      )
                      .when(flagged, row =>
                        row.child(Badge("Diverges", { variant: "warning", dot: true })),
                      ),
                  )
                  .child(
                    NativeButton.new(`${this.id}-compact-cell-${crit.id}-${activeOption.id}`)
                      .w_full()
                      .min_w(0)
                      .p(6)
                      .rounded(6)
                      .bg(isFocused ? t.selected : t.surface)
                      .cursor_pointer()
                      .hover(s => s.bg(t.hover))
                      .on_click((_e, clickCx) => {
                        this.model.focusCell(crit.id, activeOption.id);
                        if (hasEv) this.model.toggleEvidence(crit.id, activeOption.id);
                        clickCx.notify();
                      })
                      .child(
                        h_flex()
                          .w_full()
                          .min_w(0)
                          .items_center()
                          .justify_between()
                          .gap(8)
                          .child(div().flex_1().min_w(0).child(this.renderCellValue(cell, crit, t)))
                          .when(hasEv, row =>
                            row.child(
                              h_flex()
                                .flex_none()
                                .items_center()
                                .gap(3)
                                .child(Icon(evOpen ? "chevron-down" : "inspect", 12, t.accent))
                                .child(text(evOpen ? "Hide" : "Evidence", t.accent, 10.5)),
                            ),
                          ),
                      ),
                  )
                  .when(flagged && diag.spread > 0, card =>
                    card.child(
                      text(
                        `${diag.reasons.map(formatDisagreementReason).join(" · ")} (range ${diag.minScore}–${diag.maxScore})`,
                        t.ansi3 ?? t.muted,
                        10.5,
                      ),
                    ),
                  )
                  .when(evOpen, card => card.child(this.renderEvidenceDrawer(cell, crit, activeOption, t)));
              }),
            ),
        ),
      );
  }

  renderGrid(cx, t, visibleCriteria, totals, disagreements, recommendation) {
    const options = this.model.options;
    if (!options.length) {
      return EmptyState(`${this.id}-grid-empty-options`, {
        icon: "layers",
        title: "No alternatives to compare",
        description: "Provide at least two options to build a comparison matrix.",
      });
    }

    const totalWidth = this.criterionColWidth + options.length * this.optionColWidth;

    const headerRow = h_flex()
      .id(`${this.id}-grid-head`)
      .w_full()
      .min_w(totalWidth)
      .items_stretch()
      .bg(t.raised)
      .border_b(1)
      .border_color(t.border)
      .child(
        v_flex()
          .w(this.criterionColWidth)
          .flex_none()
          .px(10)
          .py(8)
          .justify_center()
          .child(text("Criterion", t.muted, 11).font_semibold()),
      )
      .children(
        options.map(opt => {
          const isRec = recommendation?.optionId === opt.id;
          const entry = totals.byOption[opt.id];
          return v_flex()
            .id(`${this.id}-col-${opt.id}`)
            .w(this.optionColWidth)
            .flex_1()
            .min_w(this.optionColWidth)
            .px(10)
            .py(8)
            .gap(3)
            .border_l(1)
            .border_color(t.border)
            .when(isRec, col => col.bg(t.selected))
            .child(
              h_flex()
                .w_full()
                .min_w(0)
                .items_center()
                .justify_between()
                .gap(4)
                .child(
                  text(opt.label, t.foreground, 12)
                    .font_semibold()
                    .truncate()
                    .tooltip(opt.label),
                )
                .when(isRec, r => r.child(Icon("check", 12, t.ansi2 ?? t.accent))),
            )
            .when(Boolean(opt.subtitle), col =>
              col.child(text(opt.subtitle, t.muted, 10.5).truncate().tooltip(opt.subtitle)),
            )
            .when(this.showTotals && entry && entry.scoredCount > 0, col =>
              col.child(
                h_flex()
                  .items_center()
                  .gap(5)
                  .pt(2)
                  .child(
                    Badge(formatTotalLabel(entry, this.model.scoreMode), {
                      variant: isRec ? "success" : "info",
                    }),
                  )
                  .child(text(`#${entry.rank}`, t.dim, 10.5).font_medium()),
              ),
            );
        }),
      );

    const totalsRow =
      this.showTotals && totals.ranked.some(r => r.scoredCount > 0)
        ? h_flex()
            .id(`${this.id}-grid-totals`)
            .w_full()
            .min_w(totalWidth)
            .items_center()
            .bg(t.surface)
            .border_b(1)
            .border_color(t.border)
            .child(
              v_flex()
                .w(this.criterionColWidth)
                .flex_none()
                .px(10)
                .py(7)
                .child(
                  text(
                    this.model.scoreMode === "raw" ? "Weighted Total" : "Weighted Score",
                    t.foreground,
                    11,
                  ).font_semibold(),
                ),
            )
            .children(
              options.map(opt => {
                const entry = totals.byOption[opt.id];
                const isRec = recommendation?.optionId === opt.id;
                const fillPct = entry ? Math.max(0, Math.min(100, entry.normalizedScore)) : 0;
                return v_flex()
                  .w(this.optionColWidth)
                  .flex_1()
                  .min_w(this.optionColWidth)
                  .px(10)
                  .py(7)
                  .gap(4)
                  .border_l(1)
                  .border_color(t.border)
                  .child(
                    div()
                      .w_full()
                      .h(5)
                      .rounded(3)
                      .bg(t.raised)
                      .overflow_hidden()
                      .child(
                        div()
                          .h_full()
                          .w(`${Math.round(fillPct)}%`)
                          .rounded(3)
                          .bg(isRec ? t.ansi2 ?? t.accent : t.ansi4 ?? t.accent),
                      ),
                  );
              }),
            )
        : null;

    const rows = visibleCriteria.map(crit => {
      const diag = disagreements.byCriterion[crit.id];
      const flagged = Boolean(this.model.highlightDisagreements && diag?.disagreed);

      const expandedDrawers = options
        .map(opt => {
          if (!this.model.isEvidenceExpanded(crit.id, opt.id)) return null;
          const cell = this.model.getCell(crit.id, opt.id);
          return this.renderEvidenceDrawer(cell, crit, opt, t);
        })
        .filter(Boolean);

      return v_flex()
        .id(`${this.id}-row-${crit.id}`)
        .w_full()
        .min_w(totalWidth)
        .border_b(1)
        .border_color(t.border)
        .child(
          h_flex()
            .w_full()
            .items_stretch()
            .when(flagged, row => row.bg(t.surface))
            .child(
              h_flex()
                .w(this.criterionColWidth)
                .flex_none()
                .items_stretch()
                .when(flagged, el => el.child(div().w(3).self_stretch().flex_none().bg(t.ansi3 ?? t.working)))
                .child(
                  v_flex()
                    .flex_1()
                    .min_w(0)
                    .px(flagged ? 7 : 10)
                    .py(9)
                    .gap(3)
                    .child(
                      h_flex()
                        .w_full()
                        .min_w(0)
                        .items_center()
                        .justify_between()
                        .gap(4)
                        .child(
                          text(crit.label, t.foreground, 12)
                            .font_medium()
                            .truncate()
                            .tooltip(crit.description || crit.label),
                        )
                        .child(text(`w${crit.weight}`, t.dim, 10).flex_none()),
                    )
                    .when(flagged, col =>
                      col.child(
                        h_flex()
                          .items_center()
                          .gap(4)
                          .tooltip(diag.reasons.map(formatDisagreementReason).join(" · "))
                          .child(Icon("alert", 11, t.ansi3 ?? t.working))
                          .child(
                            text(
                              diag.spread > 0 ? `Diverges (Δ${diag.spread})` : "Diverges",
                              t.ansi3 ?? t.working,
                              10,
                            ).font_medium(),
                          ),
                      ),
                    ),
                ),
            )
            .children(
              options.map(opt => {
                const cell = this.model.getCell(crit.id, opt.id);
                const hasEv = Boolean(cell && (cell.evidence || cell.evaluators.length > 0));
                const evOpen = this.model.isEvidenceExpanded(crit.id, opt.id);
                const isFocused =
                  this.model.focusedCell?.criterionId === crit.id &&
                  this.model.focusedCell?.optionId === opt.id;
                const isCellDisagreed = Boolean(
                  flagged && diag?.cellDisagreements?.includes(opt.id),
                );

                return NativeButton.new(`${this.id}-cell-${crit.id}-${opt.id}`)
                  .w(this.optionColWidth)
                  .flex_1()
                  .min_w(this.optionColWidth)
                  .px(10)
                  .py(8)
                  .border_l(1)
                  .border_color(isFocused ? t.accent : t.border)
                  .bg(isFocused ? t.selected : isCellDisagreed ? t.raised : t.background)
                  .cursor_pointer()
                  .hover(s => s.bg(isFocused ? t.selected : t.hover))
                  .focus(s => s.border_1().border_color(t.accent))
                  .accessibility_label(
                    `${opt.label}, ${crit.label}: ${cell?.displayValue ?? "empty"}${hasEv ? ", has evidence" : ""}`,
                  )
                  .on_click((_e, clickCx) => {
                    this.model.focusCell(crit.id, opt.id);
                    if (hasEv) this.model.toggleEvidence(crit.id, opt.id);
                    clickCx.notify();
                  })
                  .child(
                    v_flex()
                      .w_full()
                      .min_w(0)
                      .gap(4)
                      .child(this.renderCellValue(cell, crit, t))
                      .when(hasEv, col =>
                        col.child(
                          h_flex()
                            .items_center()
                            .gap(3)
                            .child(Icon(evOpen ? "chevron-down" : "inspect", 10.5, t.accent))
                            .child(
                              text(evOpen ? "Hide evidence" : "Evidence", t.accent, 10).font_medium(),
                            ),
                        ),
                      ),
                  );
              }),
            ),
        )
        .when(expandedDrawers.length > 0, row =>
          row.child(
            v_flex()
              .w_full()
              .p(8)
              .gap(6)
              .bg(t.background)
              .children(expandedDrawers),
          ),
        );
    });

    return v_flex()
      .id(`${this.id}-grid-scroll-x`)
      .w_full()
      .min_w(0)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .overflow_x_scrollbar()
      .track_focus(this.gridFocus)
      .tab_index(0)
      .role("grid")
      .accessibility_label(this.title || "Comparison matrix")
      .focus(s => s.border_1().border_color(t.accent))
      .on_key_down((event, keyCx) => this.handleKey(event, keyCx))
      .child(
        v_flex()
          .w_full()
          .min_w(totalWidth)
          .child(headerRow)
          .when(Boolean(totalsRow), el => el.child(totalsRow))
          .when(rows.length === 0, el =>
            el.child(
              EmptyState(`${this.id}-grid-empty`, {
                icon: "filter",
                title: this.model.onlyDisagreements ? "No disagreements found" : "No criteria defined",
                description: this.model.onlyDisagreements
                  ? "Every criterion is aligned within the configured spread threshold."
                  : "Add criteria rows to populate the comparison matrix.",
                action: this.model.onlyDisagreements
                  ? Button(`${this.id}-grid-show-all`, {
                      label: "Show all criteria",
                      variant: "outline",
                      size: "sm",
                      onClick: (_e, clickCx) => this.setOnlyDisagreements(false, clickCx),
                    })
                  : null,
              }),
            ),
          )
          .when(rows.length > 0, el => el.children(rows)),
      );
  }

  render(cx) {
    const t = theme();
    const layoutMode = this.model.getLayoutMode();
    const totals = this.model.computeTotals();
    const disagreements = this.model.detectDisagreements();
    const recommendation = this.model.getRecommendation();
    const visibleCriteria = this.model.getVisibleCriteria();
    const hasEvidence = this.model.hasAnyEvidence();
    const expandedCount = this.model.expandedEvidence.size;

    scopeUI(
      `comparison.${this.id}`,
      { mounted: true, ...this.model.snapshot() },
      { expose: this.expose, scope: this.scope },
    );

    const recommendationBanner = this.renderRecommendationBanner(recommendation, t);

    return v_flex()
      .id(this.id)
      .w_full()
      .min_w(0)
      .p(12)
      .gap(10)
      .rounded(10)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .text_color(t.foreground)
      .overflow_hidden()
      .on_size_change(({ width }, sizeCx) => {
        const zoom = settings().zoom || 1;
        const logical = width / zoom;
        if (this.model.setWidth(logical)) {
          sizeCx.notify();
        }
      })
      .when(this.showHeader && (Boolean(this.title) || Boolean(this.subtitle)), el =>
        el.child(
          h_flex()
            .w_full()
            .min_w(0)
            .items_start()
            .justify_between()
            .gap(8)
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .gap(2)
                .when(Boolean(this.title), h =>
                  h.child(text(this.title, t.foreground, 14).font_semibold().truncate()),
                )
                .when(Boolean(this.subtitle), h =>
                  h.child(text(this.subtitle, t.muted, 11.5).truncate()),
                ),
            )
            .child(
              Badge(
                `${this.model.options.length} options · ${visibleCriteria.length}/${this.model.criteria.length}`,
                { variant: "neutral" },
              ),
            ),
        ),
      )
      .when(this.showControls, el =>
        el.child(
          h_flex()
            .id(`${this.id}-controls`)
            .w_full()
            .min_w(0)
            .flex_wrap()
            .items_center()
            .justify_between()
            .gap(6)
            .child(
              h_flex()
                .flex_wrap()
                .items_center()
                .gap(5)
                .child(
                  togglePill(
                    `${this.id}-filter-disagreements`,
                    `Disagreements only (${disagreements.count})`,
                    this.model.onlyDisagreements,
                    (_e, clickCx) => this.toggleOnlyDisagreements(clickCx),
                    t,
                    {
                      icon: "alert",
                      accentTone: disagreements.count > 0 ? "warning" : null,
                    },
                  ),
                )
                .when(hasEvidence, row =>
                  row.child(
                    togglePill(
                      `${this.id}-toggle-all-evidence`,
                      expandedCount > 0 ? "Collapse evidence" : "Expand evidence",
                      expandedCount > 0,
                      (_e, clickCx) => {
                        if (expandedCount > 0) this.model.collapseAllEvidence();
                        else this.model.expandAllEvidence();
                        clickCx.notify();
                      },
                      t,
                      { icon: "inspect" },
                    ),
                  ),
                ),
            )
            .child(
              h_flex()
                .items_center()
                .gap(4)
                .child(
                  togglePill(
                    `${this.id}-score-normalized`,
                    "0–100",
                    this.model.scoreMode === "normalized",
                    (_e, clickCx) => this.setScoreMode("normalized", clickCx),
                    t,
                  ),
                )
                .child(
                  togglePill(
                    `${this.id}-score-raw`,
                    "Weighted",
                    this.model.scoreMode === "raw",
                    (_e, clickCx) => this.setScoreMode("raw", clickCx),
                    t,
                  ),
                ),
            ),
        ),
      )
      .when(Boolean(recommendationBanner), el => el.child(recommendationBanner))
      .child(
        layoutMode === "compact"
          ? this.renderCompactFallback(cx, t, visibleCriteria, totals, disagreements, recommendation)
          : this.renderGrid(cx, t, visibleCriteria, totals, disagreements, recommendation),
      )
      .child(
        h_flex()
          .w_full()
          .min_w(0)
          .flex_wrap()
          .items_center()
          .justify_between()
          .gap(6)
          .child(
            h_flex()
              .items_center()
              .gap(5)
              .child(Kbd("←↑↓→"))
              .child(text("inspect", t.dim, 10.5))
              .child(Kbd("Enter"))
              .child(text("evidence", t.dim, 10.5))
              .child(Kbd("Esc"))
              .child(text("close", t.dim, 10.5)),
          )
          .child(
            text(
              layoutMode === "compact" ? "Compact view" : "Matrix view",
              t.dim,
              10.5,
            ),
          ),
      );
  }

  close() {
    this.gridFocus?.release();
    this.scrollX?.release();
    this.scrollY?.release();
    scopeUI(
      `comparison.${this.id}`,
      { mounted: false },
      { expose: this.expose, scope: this.scope },
    );
  }
}

export class ComparisonMatrix extends View {
  init(props, cx) {
    this.controller = new ComparisonMatrixController();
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
