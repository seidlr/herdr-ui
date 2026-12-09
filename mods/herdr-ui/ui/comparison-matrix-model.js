// Pure-JS model for ComparisonMatrix (zero GPUI/Herdr imports; directly testable in node --test).
import { plainState } from "./ui-state-model.js";

export const COMPACT_MATRIX_BREAKPOINT = 440;
export const DEFAULT_DISAGREEMENT_SPREAD = 25;
export const DEFAULT_EVALUATOR_SPREAD = 20;
export const COMPARISON_CELL_TYPES = Object.freeze([
  "score",
  "badge",
  "check",
  "bool",
  "text",
  "verdict",
]);

const POSITIVE_TOKENS = new Set([
  "pass",
  "passed",
  "approve",
  "approved",
  "strong",
  "yes",
  "true",
  "high",
  "good",
  "best",
  "recommended",
  "success",
  "done",
]);

const NEUTRAL_TOKENS = new Set([
  "partial",
  "warn",
  "warning",
  "mixed",
  "conditional",
  "medium",
  "moderate",
  "neutral",
  "fair",
]);

const NEGATIVE_TOKENS = new Set([
  "fail",
  "failed",
  "reject",
  "rejected",
  "weak",
  "no",
  "false",
  "low",
  "poor",
  "block",
  "blocked",
  "error",
  "danger",
  "critical",
]);

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function roundTo(value, decimals = 1) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function cellKey(criterionId, optionId) {
  return `${String(criterionId)}::${String(optionId)}`;
}

/**
 * Resolve responsive layout mode for ComparisonMatrix.
 * Uses compact card/tabbed fallback at narrow right-panel widths (340-440px by default).
 */
export function resolveMatrixLayoutMode(width, compactBreakpoint = COMPACT_MATRIX_BREAKPOINT) {
  const bp =
    Number.isFinite(compactBreakpoint) && compactBreakpoint > 0
      ? compactBreakpoint
      : COMPACT_MATRIX_BREAKPOINT;
  if (!Number.isFinite(width)) return "compact";
  return width <= bp ? "compact" : "grid";
}

function normalizeKey(input) {
  const raw = typeof input === "string" ? input : input?.key;
  if (typeof raw !== "string") return "";
  switch (raw.toLowerCase()) {
    case "arrowdown":
    case "down":
      return "down";
    case "arrowup":
    case "up":
      return "up";
    case "arrowleft":
    case "left":
      return "left";
    case "arrowright":
    case "right":
      return "right";
    case "enter":
    case "return":
      return "enter";
    case " ":
    case "space":
    case "spacebar":
      return "space";
    case "escape":
    case "esc":
      return "escape";
    case "home":
      return "home";
    case "end":
      return "end";
    default:
      return raw.toLowerCase();
  }
}

export function normalizeOptions(options = []) {
  if (!Array.isArray(options)) return [];
  return options
    .filter(opt => opt && typeof opt === "object" && opt.id != null)
    .map(opt => ({
      id: String(opt.id),
      label: String(opt.label ?? opt.name ?? opt.title ?? opt.id),
      subtitle: opt.subtitle != null ? String(opt.subtitle) : "",
      badge: opt.badge ?? null,
      tone: opt.tone ?? null,
    }));
}

export function normalizeCriteria(criteria = []) {
  if (!Array.isArray(criteria)) return [];
  return criteria
    .filter(crit => crit && typeof crit === "object" && crit.id != null)
    .map(crit => {
      const weight = Number(crit.weight);
      const maxScore = Number(crit.maxScore ?? crit.max_score);
      return {
        id: String(crit.id),
        label: String(crit.label ?? crit.name ?? crit.title ?? crit.id),
        description: crit.description != null ? String(crit.description) : "",
        weight: Number.isFinite(weight) && weight > 0 ? weight : 1,
        maxScore: Number.isFinite(maxScore) && maxScore > 0 ? maxScore : 100,
        unit: crit.unit != null ? String(crit.unit) : "",
      };
    });
}

function inferToneFromToken(token) {
  const key = String(token ?? "").trim().toLowerCase();
  if (POSITIVE_TOKENS.has(key)) return "success";
  if (NEGATIVE_TOKENS.has(key)) return "error";
  if (NEUTRAL_TOKENS.has(key)) return "warning";
  return "neutral";
}

function inferPolarity(cell) {
  if (!cell) return null;
  if (cell.type === "check" || cell.type === "bool" || typeof cell.checked === "boolean") {
    return cell.checked ? 1 : -1;
  }
  if (typeof cell.value === "boolean") return cell.value ? 1 : -1;
  const tone = String(cell.tone ?? "").trim().toLowerCase();
  if (tone === "success" || tone === "done") return 1;
  if (tone === "error" || tone === "danger" || tone === "blocked") return -1;
  if (tone === "warning") return 0;

  const textToken = String(cell.verdict ?? cell.badge ?? cell.value ?? "")
    .trim()
    .toLowerCase();
  if (POSITIVE_TOKENS.has(textToken)) return 1;
  if (NEGATIVE_TOKENS.has(textToken)) return -1;
  if (NEUTRAL_TOKENS.has(textToken)) return 0;
  return null;
}

export function inferCellType(raw) {
  if (!raw || typeof raw !== "object") return "text";
  if (typeof raw.type === "string" && COMPARISON_CELL_TYPES.includes(raw.type)) {
    return raw.type;
  }
  if (typeof raw.checked === "boolean" || typeof raw.value === "boolean") return "check";
  if (raw.verdict != null) return "verdict";
  if (raw.badge != null) return "badge";
  if (Number.isFinite(raw.score) && (raw.value == null || typeof raw.value === "number")) {
    return "score";
  }
  if (raw.tone != null && raw.value != null && !Number.isFinite(raw.score)) return "badge";
  if (Number.isFinite(raw.score)) return "score";
  return "text";
}

function normalizeEvaluators(raw) {
  const list = raw?.evaluators ?? raw?.evaluatorScores ?? raw?.evaluator_scores ?? raw?.votes ?? null;
  if (!Array.isArray(list) || !list.length) return [];
  return list
    .map((entry, idx) => {
      if (typeof entry === "number" && Number.isFinite(entry)) {
        return { evaluator: `Evaluator ${idx + 1}`, score: entry, verdict: null, note: "" };
      }
      if (typeof entry === "string") {
        return { evaluator: `Evaluator ${idx + 1}`, score: null, verdict: entry, note: "" };
      }
      if (entry && typeof entry === "object") {
        return {
          evaluator: String(entry.evaluator ?? entry.name ?? entry.id ?? `Evaluator ${idx + 1}`),
          score: Number.isFinite(Number(entry.score)) && entry.score !== null && entry.score !== ""
            ? Number(entry.score)
            : null,
          verdict: entry.verdict != null ? String(entry.verdict) : null,
          note: entry.note != null ? String(entry.note) : "",
        };
      }
      return null;
    })
    .filter(Boolean);
}

function normalizeSingleCell(criterionId, optionId, raw) {
  const obj = raw && typeof raw === "object" ? raw : { value: raw };
  const type = inferCellType(obj);
  const rawScore = obj.score !== undefined && obj.score !== null && obj.score !== ""
    ? Number(obj.score)
    : typeof obj.value === "number"
      ? obj.value
      : null;
  const score = rawScore !== null && Number.isFinite(rawScore) ? rawScore : null;
  const checked =
    typeof obj.checked === "boolean"
      ? obj.checked
      : typeof obj.value === "boolean"
        ? obj.value
        : null;
  const verdict = obj.verdict != null ? String(obj.verdict) : null;
  const badge = obj.badge != null ? String(obj.badge) : null;
  const evidence = obj.evidence != null ? String(obj.evidence) : "";
  const evaluators = normalizeEvaluators(obj);

  let displayValue = "";
  if (type === "check" || type === "bool") {
    displayValue = checked ? "Yes" : "No";
  } else if (type === "verdict") {
    displayValue = verdict ?? (obj.value != null ? String(obj.value) : "—");
  } else if (type === "badge") {
    displayValue = badge ?? (obj.value != null ? String(obj.value) : "—");
  } else if (type === "score") {
    displayValue =
      obj.value != null && typeof obj.value !== "number"
        ? String(obj.value)
        : score !== null
          ? String(score)
          : "—";
  } else {
    displayValue = obj.value != null ? String(obj.value) : score !== null ? String(score) : "—";
  }

  let tone = obj.tone ?? null;
  if (!tone) {
    if (type === "check" || type === "bool") tone = checked ? "success" : "error";
    else if (type === "verdict" || type === "badge") tone = inferToneFromToken(displayValue);
    else if (score !== null) {
      tone = score >= 75 ? "success" : score >= 50 ? "warning" : "error";
    } else {
      tone = "neutral";
    }
  }

  return {
    criterionId: String(criterionId),
    optionId: String(optionId),
    type,
    value: obj.value ?? null,
    displayValue,
    score,
    checked,
    verdict,
    badge,
    tone,
    evidence,
    disagreed: Boolean(obj.disagreed),
    evaluators,
  };
}

/**
 * Normalize cells from either SCHEMA.md array format or nested criterion->option map.
 */
export function normalizeCells(cells) {
  const map = new Map();
  if (Array.isArray(cells)) {
    for (const raw of cells) {
      if (!raw || typeof raw !== "object") continue;
      const cid = raw.criterionId ?? raw.criterion_id;
      const oid = raw.optionId ?? raw.option_id;
      if (cid == null || oid == null) continue;
      map.set(cellKey(cid, oid), normalizeSingleCell(cid, oid, raw));
    }
    return map;
  }
  if (cells && typeof cells === "object") {
    for (const [outerKey, outerVal] of Object.entries(cells)) {
      if (outerKey.includes("::")) {
        const [cid, oid] = outerKey.split("::");
        if (cid && oid) map.set(cellKey(cid, oid), normalizeSingleCell(cid, oid, outerVal));
      } else if (outerVal && typeof outerVal === "object") {
        for (const [oid, raw] of Object.entries(outerVal)) {
          map.set(cellKey(outerKey, oid), normalizeSingleCell(outerKey, oid, raw));
        }
      }
    }
  }
  return map;
}

/**
 * Extract numeric score for weighted scoring from a normalized cell.
 */
export function extractNumericScore(cell, maxScore = 100) {
  if (!cell) return null;
  if (Number.isFinite(cell.score)) return cell.score;
  if (typeof cell.value === "number" && Number.isFinite(cell.value)) return cell.value;
  if (typeof cell.checked === "boolean") return cell.checked ? maxScore : 0;
  if (cell.type === "verdict") {
    const polarity = inferPolarity(cell);
    if (polarity === 1) return maxScore;
    if (polarity === 0) return maxScore * 0.5;
    if (polarity === -1) return 0;
  }
  return null;
}

/**
 * Compute weighted totals across all options.
 * Supports `mode: "normalized"` (0-100 scale) and `mode: "raw"` (weighted sum).
 */
export function computeTotals(options = [], criteria = [], cellsInput = [], { mode = "normalized" } = {}) {
  const opts = normalizeOptions(options);
  const crits = normalizeCriteria(criteria);
  const cellsMap = cellsInput instanceof Map ? cellsInput : normalizeCells(cellsInput);
  const resolvedMode = mode === "raw" ? "raw" : "normalized";

  const entries = opts.map((opt, index) => {
    let rawWeightedSum = 0;
    let maxPossibleRaw = 0;
    let normalizedWeightedSum = 0;
    let totalWeight = 0;
    let scoredCount = 0;

    for (const crit of crits) {
      const cell = cellsMap.get(cellKey(crit.id, opt.id));
      const numeric = extractNumericScore(cell, crit.maxScore);
      if (numeric === null) continue;

      scoredCount += 1;
      totalWeight += crit.weight;
      rawWeightedSum += numeric * crit.weight;
      maxPossibleRaw += crit.maxScore * crit.weight;
      normalizedWeightedSum += (numeric / crit.maxScore) * 100 * crit.weight;
    }

    const normalizedScore = totalWeight > 0 ? roundTo(normalizedWeightedSum / totalWeight, 1) : 0;
    const rawScore = roundTo(rawWeightedSum, 2);
    const maxRaw = roundTo(maxPossibleRaw, 2);
    const score = resolvedMode === "raw" ? rawScore : normalizedScore;

    return {
      optionId: opt.id,
      label: opt.label,
      index,
      score,
      normalizedScore,
      rawScore,
      maxPossibleRaw: maxRaw,
      totalWeight: roundTo(totalWeight, 2),
      scoredCount,
      totalCriteria: crits.length,
      rank: 1,
    };
  });

  const ranked = entries
    .slice()
    .sort((a, b) => {
      if (b.scoredCount === 0 && a.scoredCount > 0) return -1;
      if (a.scoredCount === 0 && b.scoredCount > 0) return 1;
      return b.score - a.score || b.normalizedScore - a.normalizedScore || a.index - b.index;
    });

  let currentRank = 1;
  ranked.forEach((entry, idx) => {
    if (idx > 0 && entry.score < ranked[idx - 1].score) {
      currentRank = idx + 1;
    }
    entry.rank = currentRank;
  });

  const byOption = Object.fromEntries(ranked.map(entry => [entry.optionId, entry]));
  const leader = ranked.length > 0 && ranked[0].scoredCount > 0 ? ranked[0] : null;

  return {
    mode: resolvedMode,
    byOption,
    ranked,
    leader,
  };
}

/**
 * Automatically detect disagreements per criterion:
 * - explicit cell `disagreed: true`
 * - evaluator divergence within a cell (`evaluators` score spread or verdict mismatch)
 * - sharp score divergence across alternatives (`max - min >= spreadThreshold`)
 * - semantic polarity conflict (positive vs. negative outcomes across alternatives)
 */
export function detectDisagreements(
  options = [],
  criteria = [],
  cellsInput = [],
  {
    spreadThreshold = DEFAULT_DISAGREEMENT_SPREAD,
    evaluatorSpreadThreshold = DEFAULT_EVALUATOR_SPREAD,
  } = {},
) {
  const opts = normalizeOptions(options);
  const crits = normalizeCriteria(criteria);
  const cellsMap = cellsInput instanceof Map ? cellsInput : normalizeCells(cellsInput);

  const byCriterion = {};
  const disagreedCriterionIds = [];

  for (const crit of crits) {
    const reasons = new Set();
    const cellDisagreements = [];
    const scores = [];
    const polarities = new Set();

    const scaledSpread = (spreadThreshold / 100) * crit.maxScore;
    const scaledEvalSpread = (evaluatorSpreadThreshold / 100) * crit.maxScore;

    for (const opt of opts) {
      const cell = cellsMap.get(cellKey(crit.id, opt.id));
      if (!cell) continue;

      if (cell.disagreed) {
        reasons.add("explicit");
        cellDisagreements.push(opt.id);
      }

      if (cell.evaluators.length >= 2) {
        const evalScores = cell.evaluators.map(e => e.score).filter(Number.isFinite);
        const evalVerdicts = new Set(
          cell.evaluators
            .map(e => (e.verdict ? e.verdict.trim().toLowerCase() : null))
            .filter(Boolean),
        );
        const evalSpread =
          evalScores.length >= 2 ? Math.max(...evalScores) - Math.min(...evalScores) : 0;
        if (evalSpread >= scaledEvalSpread || evalVerdicts.size >= 2) {
          reasons.add("evaluator_divergence");
          if (!cellDisagreements.includes(opt.id)) cellDisagreements.push(opt.id);
        }
      }

      const num = extractNumericScore(cell, crit.maxScore);
      if (num !== null) scores.push(num);

      const polarity = inferPolarity(cell);
      if (polarity !== null) polarities.add(polarity);
    }

    const minScore = scores.length ? Math.min(...scores) : null;
    const maxScore = scores.length ? Math.max(...scores) : null;
    const spread = scores.length >= 2 ? roundTo(maxScore - minScore, 2) : 0;

    if (scores.length >= 2 && spread >= scaledSpread) {
      reasons.add("score_spread");
    }
    if (polarities.has(1) && polarities.has(-1)) {
      reasons.add("polarity_conflict");
    }

    const disagreed = reasons.size > 0;
    if (disagreed) disagreedCriterionIds.push(crit.id);

    byCriterion[crit.id] = {
      criterionId: crit.id,
      disagreed,
      reasons: [...reasons],
      spread,
      minScore,
      maxScore,
      cellDisagreements,
    };
  }

  return {
    disagreedCriterionIds,
    byCriterion,
    count: disagreedCriterionIds.length,
  };
}

/**
 * Resolve recommended option from explicit recommendedId or auto-derived top weighted score.
 */
export function resolveRecommendation({
  options = [],
  totals = null,
  recommendedId = null,
  recommendedRationale = "",
  summary = "",
} = {}) {
  const opts = normalizeOptions(options);
  if (!opts.length) return null;

  const explicitRationale = String(recommendedRationale || summary || "").trim();

  if (recommendedId != null && recommendedId !== "") {
    const match = opts.find(o => o.id === String(recommendedId));
    if (match) {
      const stats = totals?.byOption?.[match.id] ?? null;
      return {
        optionId: match.id,
        label: match.label,
        subtitle: match.subtitle,
        source: "explicit",
        score: stats?.score ?? null,
        normalizedScore: stats?.normalizedScore ?? null,
        rawScore: stats?.rawScore ?? null,
        margin: null,
        rationale:
          explicitRationale ||
          (stats && stats.scoredCount > 0
            ? `Explicitly recommended (${stats.normalizedScore}/100 weighted score).`
            : "Explicitly recommended option."),
      };
    }
  }

  const leader = totals?.leader ?? null;
  if (!leader) return null;
  const opt = opts.find(o => o.id === leader.optionId);
  if (!opt) return null;

  const runnerUp = totals.ranked.length > 1 ? totals.ranked[1] : null;
  const margin =
    runnerUp && runnerUp.scoredCount > 0 ? roundTo(leader.score - runnerUp.score, 1) : null;
  const scoreUnit = totals.mode === "raw" ? "weighted pts" : "/100";
  const autoRationale =
    explicitRationale ||
    (margin === null
      ? `Top weighted score (${leader.score}${scoreUnit}).`
      : margin === 0
        ? `Tied for highest weighted score (${leader.score}${scoreUnit}) with ${runnerUp.label}.`
        : `Highest weighted score (${leader.score}${scoreUnit}, +${margin} ahead of ${runnerUp.label}).`);

  return {
    optionId: opt.id,
    label: opt.label,
    subtitle: opt.subtitle,
    source: "auto",
    score: leader.score,
    normalizedScore: leader.normalizedScore,
    rawScore: leader.rawScore,
    margin,
    rationale: autoRationale,
  };
}

/**
 * Pure-JS stateful model for ComparisonMatrix.
 */
export class ComparisonMatrixModel {
  constructor(options = {}) {
    this.id = String(options.id ?? "comparison-matrix");
    this.title = options.title ?? "";
    this.subtitle = options.subtitle ?? "";
    this.options = normalizeOptions(options.options ?? []);
    this.criteria = normalizeCriteria(options.criteria ?? []);
    this.cells = normalizeCells(options.cells ?? []);

    this.scoreMode = options.scoreMode === "raw" || options.score_mode === "raw" ? "raw" : "normalized";
    this.recommendedId = options.recommendedId ?? options.recommended_option_id ?? null;
    this.recommendedRationale = options.recommendedRationale ?? options.rationale ?? options.summary ?? "";
    this.highlightDisagreements =
      options.highlightDisagreements ?? options.highlight_disagreements ?? true;
    this.onlyDisagreements = Boolean(options.onlyDisagreements ?? options.only_disagreements);
    this.disagreementThreshold = Number.isFinite(options.disagreementThreshold)
      ? options.disagreementThreshold
      : DEFAULT_DISAGREEMENT_SPREAD;
    this.evaluatorSpreadThreshold = Number.isFinite(options.evaluatorSpreadThreshold)
      ? options.evaluatorSpreadThreshold
      : DEFAULT_EVALUATOR_SPREAD;

    this.width = Number.isFinite(options.width) ? options.width : 640;
    this.compactBreakpoint = Number.isFinite(options.compactBreakpoint)
      ? options.compactBreakpoint
      : COMPACT_MATRIX_BREAKPOINT;

    this.expandedEvidence = new Set();
    this.focusedCell = null; // { criterionIndex, optionIndex, criterionId, optionId }
    this.activeOptionId =
      options.activeOptionId && this.options.some(o => o.id === String(options.activeOptionId))
        ? String(options.activeOptionId)
        : this.options[0]?.id ?? null;

    this.onSelectCell = typeof options.onSelectCell === "function" ? options.onSelectCell : null;
    this.onToggleEvidence =
      typeof options.onToggleEvidence === "function" ? options.onToggleEvidence : null;
  }

  setData({ options, criteria, cells, recommendedId, recommendedRationale, summary } = {}) {
    if (options !== undefined) this.options = normalizeOptions(options);
    if (criteria !== undefined) this.criteria = normalizeCriteria(criteria);
    if (cells !== undefined) this.cells = normalizeCells(cells);
    if (recommendedId !== undefined) this.recommendedId = recommendedId;
    if (recommendedRationale !== undefined) this.recommendedRationale = recommendedRationale;
    else if (summary !== undefined) this.recommendedRationale = summary;

    if (!this.options.some(o => o.id === this.activeOptionId)) {
      this.activeOptionId = this.options[0]?.id ?? null;
    }
    this._pruneExpandedAndFocus();
  }

  getCell(criterionId, optionId) {
    return this.cells.get(cellKey(criterionId, optionId)) ?? null;
  }

  computeTotals(mode = this.scoreMode) {
    return computeTotals(this.options, this.criteria, this.cells, { mode });
  }

  detectDisagreements() {
    return detectDisagreements(this.options, this.criteria, this.cells, {
      spreadThreshold: this.disagreementThreshold,
      evaluatorSpreadThreshold: this.evaluatorSpreadThreshold,
    });
  }

  getRecommendation() {
    const totals = this.computeTotals();
    return resolveRecommendation({
      options: this.options,
      totals,
      recommendedId: this.recommendedId,
      recommendedRationale: this.recommendedRationale,
    });
  }

  getVisibleCriteria() {
    if (!this.onlyDisagreements) return this.criteria.slice();
    const { disagreedCriterionIds } = this.detectDisagreements();
    const flagged = new Set(disagreedCriterionIds);
    return this.criteria.filter(c => flagged.has(c.id));
  }

  setOnlyDisagreements(flag) {
    const next = Boolean(flag);
    if (next === this.onlyDisagreements) return false;
    this.onlyDisagreements = next;
    this._pruneExpandedAndFocus();
    return true;
  }

  toggleOnlyDisagreements() {
    return this.setOnlyDisagreements(!this.onlyDisagreements);
  }

  setHighlightDisagreements(flag) {
    this.highlightDisagreements = Boolean(flag);
  }

  setScoreMode(mode) {
    const next = mode === "raw" ? "raw" : "normalized";
    if (next === this.scoreMode) return false;
    this.scoreMode = next;
    return true;
  }

  setWidth(width) {
    if (!Number.isFinite(width) || width <= 0) return false;
    if (Math.abs(this.width - width) <= 0.5) return false;
    this.width = width;
    return true;
  }

  getLayoutMode() {
    return resolveMatrixLayoutMode(this.width, this.compactBreakpoint);
  }

  setActiveOption(optionId) {
    const match = this.options.find(o => o.id === String(optionId));
    if (!match) return false;
    this.activeOptionId = match.id;
    return true;
  }

  hasAnyEvidence() {
    for (const cell of this.cells.values()) {
      if (cell.evidence || cell.evaluators.length > 0) return true;
    }
    return false;
  }

  isEvidenceExpanded(criterionId, optionId) {
    return this.expandedEvidence.has(cellKey(criterionId, optionId));
  }

  toggleEvidence(criterionId, optionId) {
    const key = cellKey(criterionId, optionId);
    const cell = this.cells.get(key) ?? null;
    if (!cell || (!cell.evidence && cell.evaluators.length === 0)) {
      return false;
    }
    const willExpand = !this.expandedEvidence.has(key);
    if (willExpand) this.expandedEvidence.add(key);
    else this.expandedEvidence.delete(key);
    this.onToggleEvidence?.({ criterionId: String(criterionId), optionId: String(optionId), expanded: willExpand, cell });
    return willExpand;
  }

  expandAllEvidence() {
    for (const crit of this.getVisibleCriteria()) {
      for (const opt of this.options) {
        const cell = this.getCell(crit.id, opt.id);
        if (cell && (cell.evidence || cell.evaluators.length > 0)) {
          this.expandedEvidence.add(cellKey(crit.id, opt.id));
        }
      }
    }
  }

  collapseAllEvidence() {
    this.expandedEvidence.clear();
  }

  focusCell(criterionId, optionId) {
    const visible = this.getVisibleCriteria();
    const criterionIndex = visible.findIndex(c => c.id === String(criterionId));
    const optionIndex = this.options.findIndex(o => o.id === String(optionId));
    if (criterionIndex < 0 || optionIndex < 0) return null;
    this.focusedCell = {
      criterionIndex,
      optionIndex,
      criterionId: visible[criterionIndex].id,
      optionId: this.options[optionIndex].id,
    };
    this.activeOptionId = this.options[optionIndex].id;
    const cell = this.getCell(this.focusedCell.criterionId, this.focusedCell.optionId);
    this.onSelectCell?.({ ...this.focusedCell, cell });
    return { ...this.focusedCell, cell };
  }

  getFocusedCell() {
    if (!this.focusedCell) return null;
    const cell = this.getCell(this.focusedCell.criterionId, this.focusedCell.optionId);
    return { ...this.focusedCell, cell };
  }

  /**
   * Keyboard cell inspection:
   * - Arrows move between criteria (rows) and options (columns)
   * - Home / End jump to first / last option column
   * - Enter / Space toggles evidence on the focused cell
   * - Escape collapses focused evidence, or clears focus
   */
  handleKey(eventOrKey) {
    const key = normalizeKey(eventOrKey);
    const visible = this.getVisibleCriteria();
    if (!key || !visible.length || !this.options.length) {
      return { handled: false, focused: this.getFocusedCell(), evidenceExpanded: false };
    }

    if (key === "escape") {
      if (this.focusedCell && this.isEvidenceExpanded(this.focusedCell.criterionId, this.focusedCell.optionId)) {
        this.expandedEvidence.delete(cellKey(this.focusedCell.criterionId, this.focusedCell.optionId));
        return { handled: true, action: "collapse_evidence", focused: this.getFocusedCell(), evidenceExpanded: false };
      }
      if (this.focusedCell) {
        this.focusedCell = null;
        return { handled: true, action: "clear_focus", focused: null, evidenceExpanded: false };
      }
      return { handled: false, focused: null, evidenceExpanded: false };
    }

    const activeOptIdx = Math.max(
      0,
      this.options.findIndex(o => o.id === this.activeOptionId),
    );
    const curRow = this.focusedCell ? clamp(this.focusedCell.criterionIndex, 0, visible.length - 1) : 0;
    const curCol = this.focusedCell ? clamp(this.focusedCell.optionIndex, 0, this.options.length - 1) : activeOptIdx;

    if (key === "enter" || key === "space") {
      const target = this.focusedCell ?? this.focusCell(visible[curRow].id, this.options[curCol].id);
      const expanded = this.toggleEvidence(target.criterionId, target.optionId);
      return {
        handled: true,
        action: "toggle_evidence",
        focused: this.getFocusedCell(),
        evidenceExpanded: expanded,
      };
    }

    let nextRow = curRow;
    let nextCol = curCol;

    if (key === "down") nextRow = this.focusedCell ? clamp(curRow + 1, 0, visible.length - 1) : 0;
    else if (key === "up") nextRow = this.focusedCell ? clamp(curRow - 1, 0, visible.length - 1) : 0;
    else if (key === "right") nextCol = this.focusedCell ? clamp(curCol + 1, 0, this.options.length - 1) : clamp(activeOptIdx + 1, 0, this.options.length - 1);
    else if (key === "left") nextCol = this.focusedCell ? clamp(curCol - 1, 0, this.options.length - 1) : clamp(activeOptIdx - 1, 0, this.options.length - 1);
    else if (key === "home") nextCol = 0;
    else if (key === "end") nextCol = this.options.length - 1;
    else return { handled: false, focused: this.getFocusedCell(), evidenceExpanded: false };

    const focused = this.focusCell(visible[nextRow].id, this.options[nextCol].id);
    return {
      handled: true,
      action: key,
      focused,
      evidenceExpanded: focused ? this.isEvidenceExpanded(focused.criterionId, focused.optionId) : false,
    };
  }

  _pruneExpandedAndFocus() {
    const validCritIds = new Set(this.getVisibleCriteria().map(c => c.id));
    const validOptIds = new Set(this.options.map(o => o.id));
    for (const key of [...this.expandedEvidence]) {
      const [cid, oid] = key.split("::");
      if (!validCritIds.has(cid) || !validOptIds.has(oid)) {
        this.expandedEvidence.delete(key);
      }
    }
    if (this.focusedCell) {
      if (!validCritIds.has(this.focusedCell.criterionId) || !validOptIds.has(this.focusedCell.optionId)) {
        this.focusedCell = null;
      } else {
        const visible = this.getVisibleCriteria();
        this.focusedCell.criterionIndex = visible.findIndex(c => c.id === this.focusedCell.criterionId);
        this.focusedCell.optionIndex = this.options.findIndex(o => o.id === this.focusedCell.optionId);
      }
    }
  }

  /**
   * Deterministic JSON-safe snapshot for opt-in `scopeUI` exposure and testing.
   */
  snapshot() {
    const totals = this.computeTotals();
    const disagreements = this.detectDisagreements();
    const recommendation = this.getRecommendation();
    const visible = this.getVisibleCriteria();

    return plainState({
      id: this.id,
      layout_mode: this.getLayoutMode(),
      width: Math.round(this.width),
      score_mode: this.scoreMode,
      highlight_disagreements: this.highlightDisagreements,
      only_disagreements: this.onlyDisagreements,
      option_count: this.options.length,
      criterion_count: this.criteria.length,
      visible_criterion_count: visible.length,
      disagreement_count: disagreements.count,
      disagreed_criterion_ids: disagreements.disagreedCriterionIds,
      recommended_option_id: recommendation?.optionId ?? null,
      recommended_source: recommendation?.source ?? null,
      active_option_id: this.activeOptionId,
      focused_cell: this.focusedCell
        ? { criterion_id: this.focusedCell.criterionId, option_id: this.focusedCell.optionId }
        : null,
      expanded_evidence_keys: [...this.expandedEvidence].sort(),
      totals: totals.ranked.map(item => ({
        option_id: item.optionId,
        score: item.score,
        normalized_score: item.normalizedScore,
        raw_score: item.rawScore,
        rank: item.rank,
      })),
    });
  }
}
