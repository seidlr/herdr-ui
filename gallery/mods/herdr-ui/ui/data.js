// Native GPUI data-state, freshness badge, and notification inbox components.
// Uses only verified GPUI/Herdr/core/data-model imports, theme() tokens, and responsive 340-900px layouts.

import { View, div } from "gpui-kit";
import { Button as BaseButton, h_flex, v_flex } from "gpui-base";
import { settings, theme } from "herdr";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Icon,
  IconButton,
  Skeleton,
  Spinner,
  text,
} from "./core.js";
import {
  NOTIFICATION_LEVELS,
  NotificationInboxController,
  computeFreshness,
  formatAge,
  normalizeDataState,
} from "./data-model.js";

function resolveStateSource(options = {}) {
  const ctrlSnap =
    options.controller && typeof options.controller.snapshot === "function"
      ? options.controller.snapshot(options.now)
      : null;

  const source = options.source ?? ctrlSnap?.source ?? "live";
  const isSample = Boolean(options.isSample ?? ctrlSnap?.isSample ?? source === "sample");
  const updatedAt = options.updatedAt !== undefined ? options.updatedAt : (ctrlSnap?.updatedAt ?? null);
  const staleAfterMs =
    options.staleAfterMs !== undefined ? options.staleAfterMs : (ctrlSnap?.staleAfterMs ?? 60_000);
  const freshness =
    options.freshness ??
    computeFreshness({
      updatedAt,
      staleAfterMs,
      now: options.now ?? Date.now(),
      source,
      isSample,
    });
  const inferredDefault =
    freshness.updatedAt != null ? (freshness.isStale ? "stale" : "ready") : "warming-up";
  const status = normalizeDataState(
    options.status ?? ctrlSnap?.status ?? inferredDefault,
    inferredDefault,
  );

  return {
    status,
    source: freshness.source,
    isSample: freshness.isSample,
    updatedAt: freshness.updatedAt,
    staleAfterMs: freshness.staleAfterMs,
    freshness,
    message: options.message ?? ctrlSnap?.message ?? "",
    error: options.error ?? ctrlSnap?.error ?? null,
    retryCount: options.retryCount ?? ctrlSnap?.retryCount ?? 0,
    sampleCount: options.sampleCount ?? ctrlSnap?.sampleCount ?? 0,
    samplesNeeded: options.samplesNeeded ?? ctrlSnap?.samplesNeeded ?? 1,
    refreshing: Boolean(options.refreshing ?? ctrlSnap?.refreshing ?? false),
  };
}

function levelTone(level, t) {
  switch (level) {
    case "error":
      return t.ansi1 ?? t.blocked;
    case "warning":
      return t.ansi3 ?? t.working;
    case "success":
      return t.ansi2 ?? t.done;
    case "info":
    default:
      return t.ansi4 ?? t.accent;
  }
}

function levelIcon(level) {
  return level === "success" ? "check" : "alert";
}

function levelLabel(level) {
  const s = String(level ?? "info");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Compact freshness & source indicator badge displaying source (Live / Snapshot / Sample),
 * relative age, and stale/sample cues. Pairs color with text and dot/spinner cues.
 */
export function FreshnessBadge(id = "freshness", options = {}) {
  const resolved = resolveStateSource(options);
  const { freshness, status, refreshing } = resolved;
  const compact = Boolean(options.compact);

  let variant = "success";
  if (freshness.isSample) {
    variant = "warning";
  } else if (status === "error") {
    variant = "error";
  } else if (status === "stale" || freshness.isStale) {
    variant = "warning";
  } else if (status === "warming-up" || status === "loading") {
    variant = "info";
  } else if (freshness.source === "snapshot") {
    variant = "info";
  }

  let label;
  if (freshness.isSample) {
    label = compact ? "Sample" : freshness.updatedAt != null ? `Sample · ${freshness.ageLabel}` : "Sample data";
  } else if (status === "stale" || freshness.isStale) {
    label = compact
      ? `Stale · ${freshness.ageLabel}`
      : `${freshness.sourceLabel} · Stale (${freshness.ageLabel})`;
  } else if (status === "warming-up") {
    label = compact ? "Warming up" : `${freshness.sourceLabel} · Warming up`;
  } else if (status === "loading") {
    label = compact ? "Loading" : `${freshness.sourceLabel} · Loading`;
  } else if (freshness.updatedAt != null) {
    label = compact ? `${freshness.sourceLabel} · ${freshness.ageLabel}` : freshness.label;
  } else {
    label = freshness.sourceLabel;
  }

  return Badge(label, {
    id,
    variant,
    dot: !refreshing && status !== "loading" && status !== "warming-up",
    spinning: Boolean(refreshing || status === "loading" || status === "warming-up"),
  });
}

/**
 * Async state container rendering `loading`, `warming-up`, `empty`, `error`, `stale`, and `ready`
 * states with honest live-first defaults, freshness/source badge, and retry/refresh actions.
 * Preserves rendered content in `stale` state instead of blanking the panel.
 * Content may be a native element or a factory, evaluated only when displayed.
 */
export function DataStateView(id = "data-state", options = {}) {
  const t = theme();
  const resolved = resolveStateSource(options);
  const {
    status,
    freshness,
    message,
    error,
    retryCount,
    sampleCount,
    samplesNeeded,
    refreshing,
  } = resolved;

  const compact = Boolean(options.compact);
  const showFreshness = options.showFreshness !== false;
  const content = options.content ?? options.children ?? null;
  const onRefresh = options.onRefresh ?? options.onRetry ?? null;
  const onRetry = options.onRetry ?? options.onRefresh ?? null;
  const onUseSample = options.onUseSample ?? null;
  const badge = showFreshness
    ? FreshnessBadge(`${id}-freshness`, {
        freshness,
        status,
        refreshing,
        compact,
      })
    : null;

  if (status === "loading") {
    const rows = Math.max(2, Math.min(6, Number(options.skeletonRows) || 3));
    return v_flex()
      .id(id)
      .w_full()
      .min_w(0)
      .p(compact ? 12 : 16)
      .gap(10)
      .rounded(10)
      .border_1()
      .border_color(t.border)
      .bg(t.surface)
      .child(
        h_flex()
          .w_full()
          .min_w(0)
          .flex_wrap()
          .items_center()
          .justify_between()
          .gap(8)
          .child(
            h_flex()
              .items_center()
              .gap(8)
              .min_w(0)
              .child(Spinner({ size: 14, color: t.accent }))
              .child(
                text(options.loadingTitle ?? "Loading data…", t.foreground, 12.5)
                  .font_medium()
                  .truncate(),
              ),
          )
          .when(Boolean(badge), el => el.child(badge)),
      )
      .when(Boolean(message), el => el.child(text(message, t.muted, 11.5)))
      .child(
        v_flex()
          .w_full()
          .min_w(0)
          .gap(8)
          .children(
            Array.from({ length: rows }, (_, i) =>
              Skeleton({
                height: i === 0 ? 16 : 12,
                width: i === rows - 1 ? 180 : null,
                rounded: 5,
              }),
            ),
          ),
      );
  }

  if (status === "warming-up") {
    const progressCopy =
      message ||
      (samplesNeeded > 1
        ? `Collecting live observations (${Math.min(sampleCount, samplesNeeded)}/${samplesNeeded}). Real metrics appear automatically once samples arrive.`
        : "Connected to live source. Waiting for the first observation.");

    return v_flex()
      .id(id)
      .w_full()
      .min_w(0)
      .p(compact ? 14 : 18)
      .gap(10)
      .rounded(10)
      .border_1()
      .border_color(t.border)
      .bg(t.surface)
      .child(
        h_flex()
          .w_full()
          .min_w(0)
          .flex_wrap()
          .items_center()
          .justify_between()
          .gap(8)
          .child(
            h_flex()
              .items_center()
              .gap(8)
              .min_w(0)
              .child(Icon("activity", 15, t.ansi4 ?? t.accent))
              .child(
                text(options.warmingTitle ?? "Warming up live feed", t.foreground, 13)
                  .font_semibold()
                  .truncate(),
              ),
          )
          .when(Boolean(badge), el => el.child(badge)),
      )
      .child(text(progressCopy, t.muted, 11.5))
      .when(Boolean(onRefresh || onUseSample), el =>
        el.child(
          h_flex()
            .flex_wrap()
            .items_center()
            .gap(8)
            .pt(2)
            .when(typeof onRefresh === "function", row =>
              row.child(
                Button(`${id}-refresh`, {
                  label: options.refreshLabel ?? "Check now",
                  variant: "secondary",
                  size: "sm",
                  loading: refreshing,
                  onClick: onRefresh,
                }),
              ),
            )
            .when(typeof onUseSample === "function", row =>
              row.child(
                Button(`${id}-use-sample`, {
                  label: options.sampleLabel ?? "Load sample data",
                  variant: "ghost",
                  size: "sm",
                  onClick: onUseSample,
                }),
              ),
            ),
        ),
      );
  }

  if (status === "error") {
    const detail =
      error || message || "Unable to load data from the source. Check connectivity and try again.";
    const retrySuffix = retryCount > 1 ? ` (Attempt ${retryCount})` : "";
    return v_flex()
      .id(id)
      .w_full()
      .min_w(0)
      .gap(8)
      .child(
        Alert(`${id}-error-alert`, {
          variant: "error",
          title: `${options.errorTitle ?? "Failed to load data"}${retrySuffix}`,
          description: detail,
          action:
            typeof onRetry === "function"
              ? h_flex()
                  .flex_wrap()
                  .items_center()
                  .gap(8)
                  .child(
                    Button(`${id}-retry`, {
                      label: options.retryLabel ?? "Retry",
                      variant: "secondary",
                      size: "sm",
                      loading: refreshing,
                      onClick: onRetry,
                    }),
                  )
                  .when(Boolean(badge), row => row.child(badge))
              : badge,
        }),
      );
  }

  if (status === "empty") {
    const primaryAction =
      options.emptyAction ??
      (typeof onRefresh === "function"
        ? Button(`${id}-refresh`, {
            label: options.refreshLabel ?? "Refresh",
            variant: "secondary",
            size: "sm",
            loading: refreshing,
            onClick: onRefresh,
          })
        : null);
    const secondaryAction =
      options.secondaryAction ??
      (typeof onUseSample === "function"
        ? Button(`${id}-use-sample`, {
            label: options.sampleLabel ?? "Load sample data",
            variant: "ghost",
            size: "sm",
            onClick: onUseSample,
          })
        : null);

    return v_flex()
      .id(id)
      .w_full()
      .min_w(0)
      .gap(8)
      .child(
        EmptyState(`${id}-empty`, {
          icon: options.emptyIcon ?? "layers",
          title: options.emptyTitle ?? "No data available",
          description: options.emptyDescription ?? message ?? "There are no items to display yet.",
          action: primaryAction,
          secondaryAction,
        }),
      );
  }

  const attachContent = (container, rawContent) => {
    const resolvedContent = typeof rawContent === "function" ? rawContent(resolved) : rawContent;
    if (resolvedContent == null || resolvedContent === false) return container;
    if (Array.isArray(resolvedContent)) {
      const items = resolvedContent.filter(item => item != null && item !== false);
      return items.length ? container.children(items) : container;
    }
    return container.child(resolvedContent);
  };

  if (status === "stale") {
    const staleDesc =
      error
        ? `Showing cached data (${freshness.ageLabel}). Last refresh failed: ${error}`
        : message || `Showing last known data (${freshness.ageLabel}).`;

    return attachContent(
      v_flex()
        .id(id)
        .w_full()
        .min_w(0)
        .gap(8)
        .child(
          Alert(`${id}-stale-banner`, {
            variant: "warning",
            title: options.staleTitle ?? "Stale data",
            description: staleDesc,
            action: h_flex()
              .flex_wrap()
              .items_center()
              .gap(8)
              .when(Boolean(badge), row => row.child(badge))
              .when(typeof onRefresh === "function", row =>
                row.child(
                  Button(`${id}-refresh`, {
                    label: options.refreshLabel ?? "Refresh",
                    variant: "secondary",
                    size: "sm",
                    loading: refreshing,
                    onClick: onRefresh,
                  }),
                ),
              ),
          }),
        ),
      content,
    );
  }

  // "ready" state
  return attachContent(
    v_flex()
      .id(id)
      .w_full()
      .min_w(0)
      .gap(8)
      .when(Boolean(options.showReadyHeader && (badge || onRefresh || options.title)), el =>
        el.child(
          h_flex()
            .w_full()
            .min_w(0)
            .flex_wrap()
            .items_center()
            .justify_between()
            .gap(8)
            .when(Boolean(options.title), row =>
              row.child(text(options.title, t.foreground, 12.5).font_semibold().truncate()),
            )
            .child(
              h_flex()
                .flex_wrap()
                .items_center()
                .gap(6)
                .when(Boolean(badge), row => row.child(badge))
                .when(typeof onRefresh === "function", row =>
                  row.child(
                    Button(`${id}-refresh`, {
                      label: options.refreshLabel ?? "Refresh",
                      variant: "ghost",
                      size: "sm",
                      loading: refreshing,
                      onClick: onRefresh,
                    }),
                  ),
                ),
            ),
        ),
      ),
    content,
  );
}

/** Alias matching architecture & roadmap naming (`AsyncStateContainer`). */
export const AsyncStateContainer = DataStateView;

function inboxFilterButton(id, label, count, selected, onClick, t) {
  const display = count != null ? `${label} (${count})` : label;
  return BaseButton.new(id)
    .h(26)
    .px(8)
    .flex_none()
    .rounded(6)
    .flex()
    .items_center()
    .justify_center()
    .text_size(11)
    .font_medium()
    .bg(selected ? t.selected : t.background)
    .text_color(selected ? t.foreground : t.muted)
    .border_1()
    .border_color(selected ? t.accent : t.border)
    .selected(selected)
    .cursor_pointer()
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .focus(s => s.border_1().border_color(t.accent))
    .accessibility_label(display)
    .on_click(onClick)
    .child(display);
}

/**
 * Compact responsive (340-900px) notification & attention inbox panel with unread badge,
 * severity filters, mark-all-read, item mark-read, and per-item dismiss.
 */
export function NotificationInbox(
  id = "notifications",
  {
    controller = null,
    items = null,
    title = "Notifications",
    activeLevel = "all",
    unreadOnly = false,
    compact = false,
    maxHeight = 360,
    now = Date.now(),
    onFilterLevel = null,
    onToggleUnread = null,
    onMarkRead = null,
    onMarkAllRead = null,
    onDismiss = null,
    onClear = null,
    onAction = null,
  } = {},
) {
  const t = theme();
  const hasController = Boolean(controller && typeof controller.filter === "function");

  const counts = hasController
    ? controller.countsByLevel()
    : (() => {
        const list = Array.isArray(items) ? items : [];
        const c = { all: list.length, unread: 0, info: 0, success: 0, warning: 0, error: 0 };
        for (const item of list) {
          if (!item.read) c.unread += 1;
          if (Object.hasOwn(c, item.level)) c[item.level] += 1;
        }
        return c;
      })();

  const visibleItems = hasController
    ? controller.filter({ level: activeLevel, unreadOnly })
    : (Array.isArray(items) ? items : []).filter(item => {
        if (activeLevel && activeLevel !== "all" && item.level !== activeLevel) return false;
        if (unreadOnly && item.read) return false;
        return true;
      });

  const handleMarkRead = (itemId, cx) => {
    if (hasController) controller.markRead(itemId);
    onMarkRead?.(itemId, cx);
    cx?.notify?.();
  };

  const handleMarkAllRead = (_ev, cx) => {
    if (hasController) controller.markAllRead({ level: activeLevel === "all" ? null : activeLevel });
    onMarkAllRead?.(cx);
    cx?.notify?.();
  };

  const handleDismiss = (itemId, cx) => {
    if (hasController) controller.dismiss(itemId);
    onDismiss?.(itemId, cx);
    cx?.notify?.();
  };

  const handleClear = (_ev, cx) => {
    if (hasController) controller.clear({ level: activeLevel === "all" ? null : activeLevel });
    onClear?.(cx);
    cx?.notify?.();
  };

  const filterLevels = ["all", ...NOTIFICATION_LEVELS];
  const pad = compact ? 10 : 12;

  return v_flex()
    .id(id)
    .w_full()
    .min_w(0)
    .rounded(10)
    .border_1()
    .border_color(t.border)
    .bg(t.background)
    .overflow_hidden()
    .child(
      // Header bar
      h_flex()
        .id(`${id}-header`)
        .w_full()
        .min_w(0)
        .flex_wrap()
        .items_center()
        .justify_between()
        .gap(8)
        .px(pad)
        .py(10)
        .border_b(1)
        .border_color(t.border)
        .bg(t.surface)
        .child(
          h_flex()
            .items_center()
            .gap(8)
            .min_w(0)
            .child(text(title, t.foreground, 13).font_semibold().truncate())
            .child(
              Badge(counts.unread > 0 ? `${counts.unread} unread` : "All read", {
                id: `${id}-unread-badge`,
                variant: counts.unread > 0 ? "info" : "neutral",
                dot: counts.unread > 0,
              }),
            ),
        )
        .child(
          h_flex()
            .flex_wrap()
            .items_center()
            .gap(6)
            .child(
              Button(`${id}-mark-all-read`, {
                label: compact ? "Read all" : "Mark all read",
                variant: "ghost",
                size: "sm",
                disabled: counts.unread === 0,
                onClick: handleMarkAllRead,
              }),
            )
            .when(counts.all > 0 && Boolean(hasController || onClear), row =>
              row.child(
                Button(`${id}-clear`, {
                  label: "Clear",
                  variant: "ghost",
                  size: "sm",
                  onClick: handleClear,
                }),
              ),
            ),
        ),
    )
    .child(
      // Severity filter bar
      h_flex()
        .id(`${id}-filters`)
        .w_full()
        .min_w(0)
        .flex_wrap()
        .items_center()
        .gap(5)
        .px(pad)
        .py(8)
        .border_b(1)
        .border_color(t.border)
        .children(
          filterLevels.map(lvl =>
            inboxFilterButton(
              `${id}-filter-${lvl}`,
              lvl === "all" ? "All" : levelLabel(lvl),
              counts[lvl],
              activeLevel === lvl,
              (_ev, cx) => {
                onFilterLevel?.(lvl, cx);
                cx?.notify?.();
              },
              t,
            ),
          ),
        )
        .when(typeof onToggleUnread === "function", row =>
          row.child(
            inboxFilterButton(
              `${id}-filter-unread`,
              "Unread",
              counts.unread,
              Boolean(unreadOnly),
              (_ev, cx) => {
                onToggleUnread?.(!unreadOnly, cx);
                cx?.notify?.();
              },
              t,
            ),
          ),
        ),
    )
    .child(
      // Notification list body
      v_flex()
        .id(`${id}-list`)
        .w_full()
        .min_w(0)
        .max_h(maxHeight)
        .overflow_y_scrollbar()
        .when(visibleItems.length === 0, el =>
          el.child(
            div()
              .p(pad)
              .child(
                EmptyState(`${id}-empty`, {
                  icon: "check",
                  title: unreadOnly ? "No unread notifications" : "No notifications",
                  description:
                    activeLevel !== "all"
                      ? `No ${activeLevel} notifications in history.`
                      : "Warnings, errors, and status notices appear here.",
                }),
              ),
          ),
        )
        .when(visibleItems.length > 0, el =>
          el.children(
            visibleItems.map((item, idx) => {
              const tone = levelTone(item.level, t);
              const age = item.createdAt != null ? formatAge(Math.max(0, now - item.createdAt)) : "";
              return h_flex()
                .id(`${id}-item-${item.id}`)
                .w_full()
                .min_w(0)
                .items_start()
                .gap(8)
                .px(pad)
                .py(9)
                .bg(item.read ? t.background : t.surface)
                .when(idx > 0, row => row.border_t(1).border_color(t.border))
                .hover(s => s.bg(t.hover))
                .child(
                  div()
                    .pt(2)
                    .flex_none()
                    .child(Icon(levelIcon(item.level), 14, tone)),
                )
                .child(
                  v_flex()
                    .flex_1()
                    .min_w(0)
                    .gap(3)
                    .child(
                      h_flex()
                        .w_full()
                        .min_w(0)
                        .items_center()
                        .gap(6)
                        .when(!item.read, row =>
                          row.child(div().size(6).rounded(3).flex_none().bg(t.accent)),
                        )
                        .child(
                          BaseButton.new(`${id}-read-${item.id}`)
                            .flex_1()
                            .min_w(0)
                            .text_left()
                            .cursor_pointer()
                            .accessibility_label(`${item.title}${item.read ? "" : "; unread"}`)
                            .on_click((_ev, cx) => handleMarkRead(item.id, cx))
                            .child(
                              text(item.title, item.read ? t.muted : t.foreground, 12)
                                .when(!item.read, el => el.font_semibold())
                                .truncate(),
                            ),
                        ),
                    )
                    .when(Boolean(item.description), col =>
                      col.child(text(item.description, t.muted, 11.5)),
                    )
                    .child(
                      h_flex()
                        .flex_wrap()
                        .items_center()
                        .gap(6)
                        .child(Badge(levelLabel(item.level), { variant: item.level }))
                        .when(Boolean(item.source), row =>
                          row.child(text(item.source, t.dim, 10.5).truncate()),
                        )
                        .when(Boolean(age), row =>
                          row.child(
                            h_flex()
                              .items_center()
                              .gap(3)
                              .child(Icon("clock", 10, t.dim))
                              .child(text(age, t.dim, 10.5)),
                          ),
                        )
                        .when(Boolean(item.action && onAction), row =>
                          row.child(
                            Button(`${id}-action-${item.id}`, {
                              label: item.action.label ?? "Open",
                              variant: "outline",
                              size: "sm",
                              onClick: (_ev, cx) => onAction?.(item, cx),
                            }),
                          ),
                        ),
                    ),
                )
                .child(
                  IconButton(`${id}-dismiss-${item.id}`, {
                    icon: "close",
                    label: `Dismiss ${item.title}`,
                    variant: "ghost",
                    size: "sm",
                    onClick: (_ev, cx) => handleDismiss(item.id, cx),
                  }),
                );
            }),
          ),
        ),
    );
}

/** Stateful GPUI View wrapper for NotificationInbox with zoom-safe responsive width tracking. */
export class NotificationInboxView extends View {
  init(props = {}) {
    this.id = props.id ?? "notifications";
    this.title = props.title ?? "Notifications";
    this.controller = props.controller ?? new NotificationInboxController({ id: this.id });
    this.ownsController = !props.controller;
    this.activeLevel = props.activeLevel ?? "all";
    this.unreadOnly = Boolean(props.unreadOnly);
    this.maxHeight = props.maxHeight ?? 360;
    this.onAction = props.onAction ?? null;
    this.width = null;
  }

  update(props = {}) {
    if (props.title !== undefined) this.title = props.title;
    if (props.maxHeight !== undefined) this.maxHeight = props.maxHeight;
    if (props.activeLevel !== undefined) this.activeLevel = props.activeLevel;
    if (props.unreadOnly !== undefined) this.unreadOnly = Boolean(props.unreadOnly);
    if (props.onAction !== undefined) this.onAction = props.onAction;
  }

  render() {
    const compact = this.width !== null && this.width <= 420;
    return div()
      .w_full()
      .min_w(0)
      .on_size_change(({ width }, cx) => {
        const logical = width / (settings()?.zoom || 1);
        if (Math.abs((this.width ?? 0) - logical) > 0.5) {
          this.width = logical;
          cx.notify();
        }
      })
      .child(
        NotificationInbox(this.id, {
          controller: this.controller,
          title: this.title,
          activeLevel: this.activeLevel,
          unreadOnly: this.unreadOnly,
          compact,
          maxHeight: this.maxHeight,
          onFilterLevel: level => {
            this.activeLevel = level;
          },
          onToggleUnread: next => {
            this.unreadOnly = Boolean(next);
          },
          onAction: this.onAction,
        }),
      );
  }

  close() {
    if (this.ownsController) this.controller?.close();
  }
}
