import { div } from "gpui-kit";
import {
  h_flex,
  v_flex,
  Button as NativeButton,
  Checkbox,
  Switch,
  RadioGroup,
  Radio,
  Input,
  InputState,
  Textarea,
  Popover,
  ScrollHandle,
} from "gpui-base";
import { theme } from "herdr";
import { scopeUI } from "./lifecycle.js";
import { text, Icon, Button, IconButton, Badge, Divider } from "./core.js";
import {
  filterOptions,
  nextEnabledIndex,
  firstEnabledIndex,
  lastEnabledIndex,
  validateField,
  normalizeOption,
  isOptionDisabled,
} from "./forms-model.js";

export {
  filterOptions,
  nextEnabledIndex,
  firstEnabledIndex,
  lastEnabledIndex,
  validateField,
};

const INPUT_SIZES = {
  sm: { h: 28, px: 8, text: 11.5, radius: 5 },
  md: { h: 34, px: 10, text: 12.5, radius: 6 },
  lg: { h: 40, px: 12, text: 13.5, radius: 7 },
};

const SEGMENT_SIZES = {
  sm: { h: 24, px: 8, text: 11, pad: 2, outer: 6, inner: 4, icon: 12 },
  md: { h: 28, px: 10, text: 12, pad: 3, outer: 7, inner: 5, icon: 13 },
  lg: { h: 34, px: 14, text: 13, pad: 3, outer: 8, inner: 6, icon: 14 },
};

function releaseSafe(handle) {
  try { handle?.release?.(); } catch { /* ignore already-released handles */ }
}

/**
 * Form field wrapper with label, optional required indicator, helper text, and error message.
 */
export function FormField({ label = "", required = false, helper = "", error = "", child } = {}) {
  const t = theme();
  const hasLabel = Boolean(label);
  const hasError = Boolean(error);
  const hasHelper = !hasError && Boolean(helper);

  return v_flex().w_full().min_w(0).gap(5)
    .when(hasLabel, el => el.child(
      h_flex().items_center().gap(4)
        .child(text(label, t.foreground, 12).font_medium())
        .when(Boolean(required), row => row.child(text("*", t.ansi1, 12).font_semibold())),
    ))
    .when(child != null, el => el.child(child))
    .when(hasError, el => el.child(text(error, t.ansi1, 11)))
    .when(hasHelper, el => el.child(text(helper, t.muted, 11)));
}

/**
 * Themed single-line text input wrapping a retained `InputState`.
 */
export function StyledInput(state, { error = false, size = "md" } = {}) {
  const t = theme();
  const s = INPUT_SIZES[size] ?? INPUT_SIZES.md;
  const borderColor = error ? t.ansi1 : t.input;
  return Input.new(state)
    .w_full().min_w(0).h(s.h).px(s.px).rounded(s.radius)
    .border_1().border_color(borderColor)
    .bg(t.background).text_color(t.foreground).text_size(s.text)
    .focus(el => el.border_color(error ? t.ansi1 : t.accent));
}

/**
 * Themed multi-line textarea wrapping a retained `TextareaState`.
 */
export function StyledTextarea(state, { error = false, height = 88 } = {}) {
  const t = theme();
  const borderColor = error ? t.ansi1 : t.input;
  return Textarea.new(state)
    .w_full().min_w(0).h(height).px(10).py(8).rounded(6)
    .border_1().border_color(borderColor)
    .bg(t.background).text_color(t.foreground).text_size(12.5)
    .focus(el => el.border_color(error ? t.ansi1 : t.accent));
}

/**
 * Themed native Checkbox with label, optional description, and disabled state.
 */
export function StyledCheckbox(id, { checked = false, label = "", description = "", disabled = false, onChange = () => {} } = {}) {
  const t = theme();
  const isChecked = Boolean(checked);
  const isDisabled = Boolean(disabled);
  const hasDesc = Boolean(description);

  const box = div()
    .size(16).flex_none().rounded(4).border_1()
    .when(hasDesc, el => el.mt(1))
    .border_color(isChecked ? t.accent : t.input)
    .bg(isChecked ? t.accent : t.background)
    .flex().items_center().justify_center()
    .when(isChecked, el => el.child(Icon("check", 11, t.accent_foreground)));

  return Checkbox.new(id)
    .checked(isChecked).disabled(isDisabled)
    .flex().when(hasDesc, el => el.items_start()).when(!hasDesc, el => el.items_center())
    .gap(9).min_h(26).px(4).py(3).rounded(6)
    .accessibility_label(label || String(id))
    .when(isDisabled, el => el.opacity(0.45))
    .when(!isDisabled, el => el.hover(s => s.bg(t.hover)))
    .focus(s => s.border_1().border_color(t.accent))
    .on_change((next, cx) => { if (!isDisabled) onChange(next, cx); })
    .child(box)
    .when(Boolean(label) || hasDesc, el => el.child(
      v_flex().min_w(0).flex_1().gap(2)
        .when(Boolean(label), col => col.child(text(label, t.foreground, 12.5).font_medium()))
        .when(hasDesc, col => col.child(text(description, t.muted, 11))),
    ));
}

/**
 * Themed native Switch with sliding indicator, label, and optional description.
 */
export function StyledSwitch(id, { checked = false, label = "", description = "", disabled = false, onChange = () => {} } = {}) {
  const t = theme();
  const isChecked = Boolean(checked);
  const isDisabled = Boolean(disabled);
  const hasDesc = Boolean(description);

  const track = div()
    .w(34).h(20).flex_none().rounded(10).p(3)
    .when(hasDesc, el => el.mt(1))
    .bg(isChecked ? t.accent : t.dim)
    .child(
      div().size(14).rounded(7)
        .bg(isChecked ? t.accent_foreground : t.background)
        .ml(isChecked ? 14 : 0)
        .transition("left", 120),
    );

  return Switch.new(id)
    .checked(isChecked).disabled(isDisabled)
    .flex().when(hasDesc, el => el.items_start()).when(!hasDesc, el => el.items_center())
    .gap(10).min_h(28).px(4).py(3).rounded(6)
    .accessibility_label(label || String(id))
    .when(isDisabled, el => el.opacity(0.45))
    .when(!isDisabled, el => el.hover(s => s.bg(t.hover)))
    .focus(s => s.border_1().border_color(t.accent))
    .on_change((next, cx) => { if (!isDisabled) onChange(next, cx); })
    .child(track)
    .when(Boolean(label) || hasDesc, el => el.child(
      v_flex().min_w(0).flex_1().gap(2)
        .when(Boolean(label), col => col.child(text(label, t.foreground, 12.5).font_medium()))
        .when(hasDesc, col => col.child(text(description, t.muted, 11))),
    ));
}

/**
 * Themed native RadioGroup supporting vertical or horizontal layout and per-option descriptions.
 */
export function StyledRadioGroup(id, { value, options = [], axis = "vertical", onChange = () => {} } = {}) {
  const t = theme();
  const horizontal = axis === "horizontal";
  const items = (options ?? []).map(normalizeOption);

  return RadioGroup.new(id)
    .flex()
    .when(horizontal, el => el.flex_row().flex_wrap().gap(10))
    .when(!horizontal, el => el.flex_col().gap(6))
    .axis(horizontal ? "horizontal" : "vertical")
    .accessibility_label(String(id))
    .children(items.map((opt, index) => {
      const selected = opt.value === value;
      const isDisabled = Boolean(opt.disabled);
      const hasDesc = Boolean(opt.description);
      const dot = div()
        .size(16).flex_none().rounded(8).border_1()
        .when(hasDesc, el => el.mt(1))
        .border_color(selected ? t.accent : t.input)
        .bg(t.background)
        .flex().items_center().justify_center()
        .when(selected, el => el.child(div().size(8).rounded(4).bg(t.accent)));

      return Radio.new(`${id}-radio-${index}`)
        .checked(selected).disabled(isDisabled).set_position(index + 1, items.length)
        .flex().when(hasDesc, el => el.items_start()).when(!hasDesc, el => el.items_center())
        .gap(8).min_h(26).px(5).py(3).rounded(6)
        .accessibility_label(opt.label)
        .when(isDisabled, el => el.opacity(0.45))
        .when(!isDisabled, el => el.hover(s => s.bg(t.hover)))
        .focus(s => s.border_1().border_color(t.accent))
        .on_change((_checked, cx) => { if (!isDisabled) onChange(opt.value, cx); })
        .child(dot)
        .child(
          v_flex().min_w(0).gap(1)
            .child(text(opt.label, t.foreground, 12.5).font_medium())
            .when(hasDesc, col => col.child(text(opt.description, t.muted, 11))),
        );
    }));
}

/**
 * Compact pill-style segmented control (single choice).
 */
export function SegmentedControl(id, { value, options = [], size = "md", onChange = () => {} } = {}) {
  const t = theme();
  const s = SEGMENT_SIZES[size] ?? SEGMENT_SIZES.md;
  const items = (options ?? []).map(normalizeOption);

  return h_flex()
    .id(id)
    .role("radio_group")
    .accessibility_label(String(id))
    .items_center().gap(2).p(s.pad).rounded(s.outer)
    .bg(t.raised).border_1().border_color(t.border)
    .children(items.map((opt, index) => {
      const selected = opt.value === value;
      const isDisabled = Boolean(opt.disabled);
      return NativeButton.new(`${id}-seg-${index}`)
        .h(s.h).px(s.px).rounded(s.inner).text_size(s.text).font_medium()
        .selected(selected).disabled(isDisabled).set_position(index + 1, items.length)
        .flex().items_center().justify_center().gap(5)
        .border_1().border_color(selected ? t.border : t.raised)
        .bg(selected ? t.selected : t.raised)
        .text_color(selected ? t.foreground : t.muted)
        .when(isDisabled, el => el.opacity(0.4))
        .when(!isDisabled, el => el.hover(st => st.bg(selected ? t.selected : t.hover).text_color(t.foreground)))
        .focus(st => st.border_color(t.accent))
        .accessibility_label(opt.label)
        .on_click((_e, cx) => { if (!isDisabled && opt.value !== value) onChange(opt.value, cx); })
        .when(Boolean(opt.icon), el => el.child(Icon(opt.icon, s.icon, selected ? t.foreground : t.muted)))
        .when(Boolean(opt.label), el => el.child(opt.label));
    }));
}

/**
 * Keyboard-accessible anchored Select controller backed by native `Popover`
 * and retained `FocusHandle`s. Constructs option elements only while open.
 */
export class SelectController {
  init(props, cx) {
    this.id = props?.id ?? "select";
    this.options = (props?.options ?? []).map(normalizeOption);
    this.value = props?.value ?? null;
    this.placeholder = props?.placeholder ?? "Select…";
    this.onChange = props?.onChange ?? (() => {});
    this.expose = Boolean(props?.expose);
    this.scope = props?.scope ?? null;
    this.width = props?.width ?? 230;
    this.anchor = props?.anchor ?? "bottom_left";
    this.disabled = Boolean(props?.disabled);
    this.label = props?.label ?? "";

    this.open = false;
    this.highlight = this._initialHighlight();
    this.triggerFocus = cx?.focus_handle?.() ?? null;
    this.listFocus = cx?.focus_handle?.() ?? null;
    this.listScroll = ScrollHandle.new();
    return this;
  }

  _initialHighlight() {
    const idx = this.options.findIndex(o => !isOptionDisabled(o) && o.value === this.value);
    return idx >= 0 ? idx : firstEnabledIndex(this.options);
  }

  setOptions(options) {
    this.options = (options ?? []).map(normalizeOption);
    if (this.highlight < 0 || this.highlight >= this.options.length || isOptionDisabled(this.options[this.highlight])) {
      this.highlight = this._initialHighlight();
    }
  }

  setValue(v) {
    this.value = v;
    const idx = this.options.findIndex(o => !isOptionDisabled(o) && o.value === v);
    if (idx >= 0) this.highlight = idx;
  }

  _openMenu(cx, initialIndex = null) {
    if (this.disabled) return;
    this.open = true;
    this.highlight = initialIndex != null && initialIndex >= 0 ? initialIndex : this._initialHighlight();
    this.listFocus?.focus();
    cx?.notify?.();
  }

  _closeMenu(cx, restoreFocus = true) {
    this.open = false;
    if (restoreFocus) this.triggerFocus?.focus();
    cx?.notify?.();
  }

  _choose(opt, cx) {
    if (!opt || isOptionDisabled(opt)) return;
    this.value = opt.value;
    this.open = false;
    this.triggerFocus?.focus();
    this.onChange(opt.value, cx, opt);
    cx?.notify?.();
  }

  render(cx) {
    const t = theme();
    const selectedOpt = this.options.find(o => !o.divider && o.value === this.value) ?? null;

    scopeUI(this.id, {
      open: this.open,
      value: this.value,
      label: selectedOpt?.label ?? null,
      highlight: this.highlight,
      optionCount: this.options.length,
    }, { expose: this.expose, scope: this.scope });

    const trigger = NativeButton.new(`${this.id}-trigger`)
      .w_full().min_w(120).min_h(34).px(10).py(6).rounded(6)
      .border_1().border_color(this.open ? t.accent : t.input)
      .bg(t.background).text_color(selectedOpt ? t.foreground : t.dim)
      .disabled(this.disabled)
      .when(this.disabled, el => el.opacity(0.45))
      .when(!this.disabled, el => el.hover(s => s.bg(t.hover)))
      .focus(s => s.border_color(t.accent))
      .when(Boolean(this.triggerFocus), el => el.track_focus(this.triggerFocus))
      .accessibility_label(this.label || selectedOpt?.label || this.placeholder)
      .on_key_down((event, cx) => {
        if (this.disabled) return;
        if (event.key === "down" || event.key === "enter" || event.key === "space") {
          this._openMenu(cx);
        } else if (event.key === "up") {
          this._openMenu(cx, lastEnabledIndex(this.options));
        } else if (event.key === "home") {
          this._openMenu(cx, firstEnabledIndex(this.options));
        } else if (event.key === "end") {
          this._openMenu(cx, lastEnabledIndex(this.options));
        } else {
          return;
        }
        cx.stop_propagation();
      })
      .on_click(() => {})
      .child(
        h_flex().w_full().min_w(0).items_center().justify_between().gap(8)
          .child(
            h_flex().min_w(0).flex_1().items_center().gap(6)
              .when(Boolean(selectedOpt?.icon), el => el.child(Icon(selectedOpt.icon, 13, t.muted)))
              .child(text(selectedOpt ? selectedOpt.label : this.placeholder, selectedOpt ? t.foreground : t.dim, 12.5).truncate()),
          )
          .child(Icon("chevron-down", 12, t.dim)),
      );

    // Construct menu items ONLY when open.
    const menuContent = this.open
      ? v_flex()
          .id(`${this.id}-menu`)
          .w(this.width).max_h(260).p(5).gap(2).rounded(8)
          .border_1().border_color(t.border).bg(t.popover)
          .overflow_y_scrollbar().track_scroll(this.listScroll)
          .role("list_box").accessibility_label(this.label || this.placeholder)
          .when(Boolean(this.listFocus), el => el.track_focus(this.listFocus))
          .on_key_down((event, cx) => {
            if (event.key === "down") {
              this.highlight = nextEnabledIndex(this.options, this.highlight, 1);
            } else if (event.key === "up") {
              this.highlight = nextEnabledIndex(this.options, this.highlight, -1);
            } else if (event.key === "home") {
              this.highlight = firstEnabledIndex(this.options);
            } else if (event.key === "end") {
              this.highlight = lastEnabledIndex(this.options);
            } else if (event.key === "enter" || event.key === "space") {
              this._choose(this.options[this.highlight], cx);
              cx.stop_propagation();
              return;
            } else if (event.key === "escape") {
              this._closeMenu(cx, true);
              cx.stop_propagation();
              return;
            } else {
              return;
            }
            cx.stop_propagation();
            cx.notify();
          })
          .children(this.options.map((opt, index) => {
            if (opt.divider) {
              return div().id(`${this.id}-div-${index}`).py(3).child(Divider());
            }
            const isSelected = opt.value === this.value;
            const isHighlighted = index === this.highlight;
            const isDisabled = Boolean(opt.disabled);
            return div()
              .id(`${this.id}-opt-${index}`)
              .w_full().min_h(30).px(8).py(5).rounded(5)
              .flex().items_center().gap(8)
              .role("list_box_option").aria_selected(isSelected)
              .when(isHighlighted && !isDisabled, el => el.aria_active_descendant())
              .bg(isHighlighted && !isDisabled ? t.selected : t.popover)
              .when(isDisabled, el => el.opacity(0.4))
              .when(!isDisabled, el => el.cursor_pointer().hover(s => s.bg(t.hover)))
              .accessibility_label(opt.label)
              .on_mouse_move((_e, cx) => {
                if (!isDisabled && this.highlight !== index) {
                  this.highlight = index;
                  cx.notify();
                }
              })
              .on_click((_e, cx) => this._choose(opt, cx))
              .when(Boolean(opt.icon), el => el.child(Icon(opt.icon, 13, isSelected ? t.accent : t.muted)))
              .child(
                v_flex().min_w(0).flex_1().gap(1)
                  .child(text(opt.label, t.foreground, 12).font_medium())
                  .when(Boolean(opt.description), col => col.child(text(opt.description, t.muted, 10.5))),
              )
              .when(isSelected, el => el.child(Icon("check", 12, t.accent)));
          }))
          .when(this.options.length === 0, el => el.child(
            div().px(8).py(10).child(text("No options available", t.dim, 11.5)),
          ))
      : div();

    return Popover.new(`${this.id}-popover`)
      .open(this.open)
      .anchor(this.anchor)
      .on_open_change((next, cx) => {
        if (next && !this.disabled) {
          this._openMenu(cx);
        } else {
          this._closeMenu(cx, false);
        }
      })
      .trigger(trigger)
      .content(menuContent);
  }

  close() {
    releaseSafe(this.triggerFocus);
    releaseSafe(this.listFocus);
    releaseSafe(this.listScroll);
    this.triggerFocus = null;
    this.listFocus = null;
    this.listScroll = null;
  }
}

/**
 * Searchable Combobox controller with retained `InputState` and keyboard nav.
 * Constructs option elements only while open.
 */
export class ComboboxController {
  init(props, cx) {
    this.id = props?.id ?? "combobox";
    this.options = (props?.options ?? []).map(normalizeOption);
    this.value = props?.value ?? null;
    this.placeholder = props?.placeholder ?? "Select option…";
    this.searchPlaceholder = props?.searchPlaceholder ?? "Search…";
    this.emptyText = props?.emptyText ?? "No matching options";
    this.onChange = props?.onChange ?? (() => {});
    this.expose = Boolean(props?.expose);
    this.scope = props?.scope ?? null;
    this.width = props?.width ?? 260;
    this.anchor = props?.anchor ?? "bottom_left";
    this.disabled = Boolean(props?.disabled);
    this.label = props?.label ?? "";

    this.open = false;
    this.highlight = firstEnabledIndex(this.options);
    this.triggerFocus = cx?.focus_handle?.() ?? null;
    this.listFocus = cx?.focus_handle?.() ?? null;
    this.listScroll = ScrollHandle.new();
    this.searchState = InputState.new({ placeholder: this.searchPlaceholder, value: "" });
    this.searchState.on("change", (_e, cx) => {
      const filtered = this._filtered();
      this.highlight = firstEnabledIndex(filtered);
      cx.notify();
    });
    this.searchState.on("submit", (_e, cx) => {
      const filtered = this._filtered();
      this._choose(filtered[this.highlight], cx);
    });
    return this;
  }

  _query() {
    return this.searchState?.value?.() ?? "";
  }

  _filtered() {
    return filterOptions(this.options, this._query());
  }

  setOptions(options) {
    this.options = (options ?? []).map(normalizeOption);
    const filtered = this._filtered();
    if (this.highlight < 0 || this.highlight >= filtered.length || isOptionDisabled(filtered[this.highlight])) {
      this.highlight = firstEnabledIndex(filtered);
    }
  }

  setValue(v) {
    this.value = v;
  }

  _openMenu(cx) {
    if (this.disabled) return;
    this.open = true;
    this.searchState?.set_value("");
    const filtered = this._filtered();
    const selIdx = filtered.findIndex(o => !isOptionDisabled(o) && o.value === this.value);
    this.highlight = selIdx >= 0 ? selIdx : firstEnabledIndex(filtered);
    this.searchState?.focus();
    cx?.notify?.();
  }

  _closeMenu(cx, restoreFocus = true) {
    this.open = false;
    if (restoreFocus) this.triggerFocus?.focus();
    cx?.notify?.();
  }

  _choose(opt, cx) {
    if (!opt || isOptionDisabled(opt)) return;
    this.value = opt.value;
    this.open = false;
    this.searchState?.set_value("");
    this.triggerFocus?.focus();
    this.onChange(opt.value, cx, opt);
    cx?.notify?.();
  }

  render(cx) {
    const t = theme();
    const selectedOpt = this.options.find(o => !o.divider && o.value === this.value) ?? null;
    const query = this._query();
    const filtered = this.open ? this._filtered() : [];

    scopeUI(this.id, {
      open: this.open,
      value: this.value,
      label: selectedOpt?.label ?? null,
      query,
      matchCount: this.open ? filtered.length : this.options.length,
      highlight: this.highlight,
    }, { expose: this.expose, scope: this.scope });

    const trigger = NativeButton.new(`${this.id}-trigger`)
      .w_full().min_w(140).min_h(34).px(10).py(6).rounded(6)
      .border_1().border_color(this.open ? t.accent : t.input)
      .bg(t.background).text_color(selectedOpt ? t.foreground : t.dim)
      .disabled(this.disabled)
      .when(this.disabled, el => el.opacity(0.45))
      .when(!this.disabled, el => el.hover(s => s.bg(t.hover)))
      .focus(s => s.border_color(t.accent))
      .when(Boolean(this.triggerFocus), el => el.track_focus(this.triggerFocus))
      .accessibility_label(this.label || selectedOpt?.label || this.placeholder)
      .on_key_down((event, cx) => {
        if (this.disabled) return;
        if (event.key === "down" || event.key === "up" || event.key === "enter" || event.key === "space") {
          this._openMenu(cx);
          cx.stop_propagation();
        }
      })
      .on_click(() => {})
      .child(
        h_flex().w_full().min_w(0).items_center().justify_between().gap(8)
          .child(
            h_flex().min_w(0).flex_1().items_center().gap(6)
              .when(Boolean(selectedOpt?.icon), el => el.child(Icon(selectedOpt.icon, 13, t.muted)))
              .child(text(selectedOpt ? selectedOpt.label : this.placeholder, selectedOpt ? t.foreground : t.dim, 12.5).truncate()),
          )
          .child(Icon("chevron-down", 12, t.dim)),
      );

    // Construct search surface and options ONLY when open.
    const menuContent = this.open
      ? v_flex()
          .id(`${this.id}-surface`)
          .w(this.width).p(8).gap(6).rounded(8)
          .border_1().border_color(t.border).bg(t.popover)
          .when(Boolean(this.listFocus), el => el.track_focus(this.listFocus))
          .on_key_down((event, cx) => {
            const list = this._filtered();
            if (event.key === "down") {
              this.highlight = nextEnabledIndex(list, this.highlight, 1);
            } else if (event.key === "up") {
              this.highlight = nextEnabledIndex(list, this.highlight, -1);
            } else if (event.key === "enter") {
              this._choose(list[this.highlight], cx);
              cx.stop_propagation();
              return;
            } else if (event.key === "escape") {
              this._closeMenu(cx, true);
              cx.stop_propagation();
              return;
            } else {
              return;
            }
            cx.stop_propagation();
            cx.notify();
          })
          .child(
            h_flex().items_center().gap(6)
              .child(Icon("search", 13, t.dim))
              .child(
                Input.new(this.searchState)
                  .h(30).flex_1().min_w(0).px(8).rounded(5)
                  .border_1().border_color(t.input)
                  .bg(t.background).text_color(t.foreground).text_size(12),
              )
              .when(query.length > 0, row => row.child(
                IconButton(`${this.id}-clear-search`, {
                  icon: "close",
                  label: "Clear search",
                  variant: "ghost",
                  size: "sm",
                  onClick: (_e, cx) => {
                    this.searchState?.set_value("");
                    this.highlight = firstEnabledIndex(this._filtered());
                    this.searchState?.focus();
                    cx.notify();
                  },
                }),
              )),
          )
          .child(
            v_flex()
              .id(`${this.id}-list`)
              .max_h(220).gap(2).overflow_y_scrollbar().track_scroll(this.listScroll)
              .role("list_box").accessibility_label(`${filtered.length} matching options`)
              .children(filtered.map((opt, index) => {
                if (opt.divider) {
                  return div().id(`${this.id}-div-${index}`).py(3).child(Divider());
                }
                const isSelected = opt.value === this.value;
                const isHighlighted = index === this.highlight;
                const isDisabled = Boolean(opt.disabled);
                return div()
                  .id(`${this.id}-opt-${index}`)
                  .w_full().min_h(30).px(8).py(5).rounded(5)
                  .flex().items_center().gap(8)
                  .role("list_box_option").aria_selected(isSelected)
                  .when(isHighlighted && !isDisabled, el => el.aria_active_descendant())
                  .bg(isHighlighted && !isDisabled ? t.selected : t.popover)
                  .when(isDisabled, el => el.opacity(0.4))
                  .when(!isDisabled, el => el.cursor_pointer().hover(s => s.bg(t.hover)))
                  .accessibility_label(opt.label)
                  .on_mouse_move((_e, cx) => {
                    if (!isDisabled && this.highlight !== index) {
                      this.highlight = index;
                      cx.notify();
                    }
                  })
                  .on_click((_e, cx) => this._choose(opt, cx))
                  .when(Boolean(opt.icon), el => el.child(Icon(opt.icon, 13, isSelected ? t.accent : t.muted)))
                  .child(
                    v_flex().min_w(0).flex_1().gap(1)
                      .child(text(opt.label, t.foreground, 12).font_medium())
                      .when(Boolean(opt.description), col => col.child(text(opt.description, t.muted, 10.5))),
                  )
                  .when(isSelected, el => el.child(Icon("check", 12, t.accent)));
              }))
              .when(filtered.length === 0, el => el.child(
                div().px(8).py(12).child(text(this.emptyText, t.dim, 11.5)),
              )),
          )
      : div();

    return Popover.new(`${this.id}-popover`)
      .open(this.open)
      .anchor(this.anchor)
      .on_open_change((next, cx) => {
        if (next && !this.disabled) {
          this._openMenu(cx);
        } else {
          this._closeMenu(cx, false);
        }
      })
      .trigger(trigger)
      .content(menuContent);
  }

  close() {
    releaseSafe(this.searchState);
    releaseSafe(this.triggerFocus);
    releaseSafe(this.listFocus);
    releaseSafe(this.listScroll);
    this.searchState = null;
    this.triggerFocus = null;
    this.listFocus = null;
    this.listScroll = null;
  }
}

/**
 * Standalone anchored DropdownMenu controller supporting icons, shortcuts,
 * destructive items, disabled items, dividers, and full keyboard navigation.
 */
export class DropdownMenuController {
  init(props, cx) {
    this.id = props?.id ?? "dropdown";
    this.label = props?.label ?? "";
    this.icon = props?.icon ?? null;
    this.items = (props?.items ?? []).map(item => (item?.divider ? { divider: true } : normalizeOption(item)));
    this.onSelect = props?.onSelect ?? (() => {});
    this.variant = props?.variant ?? "secondary";
    this.size = props?.size ?? "md";
    this.anchor = props?.anchor ?? "bottom_left";
    this.width = props?.width ?? 220;
    this.disabled = Boolean(props?.disabled);
    this.expose = Boolean(props?.expose);
    this.scope = props?.scope ?? null;

    this.open = false;
    this.highlight = firstEnabledIndex(this.items);
    this.triggerFocus = cx?.focus_handle?.() ?? null;
    this.menuFocus = cx?.focus_handle?.() ?? null;
    return this;
  }

  setItems(items) {
    this.items = (items ?? []).map(item => (item?.divider ? { divider: true } : normalizeOption(item)));
    if (this.highlight < 0 || this.highlight >= this.items.length || isOptionDisabled(this.items[this.highlight])) {
      this.highlight = firstEnabledIndex(this.items);
    }
  }

  _openMenu(cx, initialIndex = null) {
    if (this.disabled) return;
    this.open = true;
    this.highlight = initialIndex != null && initialIndex >= 0 ? initialIndex : firstEnabledIndex(this.items);
    this.menuFocus?.focus();
    cx?.notify?.();
  }

  _closeMenu(cx, restoreFocus = true) {
    this.open = false;
    if (restoreFocus) this.triggerFocus?.focus();
    cx?.notify?.();
  }

  _activate(item, cx) {
    if (!item || isOptionDisabled(item)) return;
    this.open = false;
    this.triggerFocus?.focus();
    const key = item.id !== undefined ? item.id : item.value;
    item.onSelect?.(item, cx);
    this.onSelect(key, cx, item);
    cx?.notify?.();
  }

  render(cx) {
    const t = theme();
    scopeUI(this.id, {
      open: this.open,
      highlight: this.highlight,
      itemCount: this.items.length,
    }, { expose: this.expose, scope: this.scope });

    const triggerBase = (!this.label && this.icon)
      ? IconButton(`${this.id}-trigger`, {
          icon: this.icon,
          label: String(this.id),
          variant: this.variant,
          size: this.size,
          disabled: this.disabled,
          selected: this.open,
          onClick: () => {},
        })
      : Button(`${this.id}-trigger`, {
          label: this.label || "Menu",
          icon: this.icon,
          iconRight: "chevron-down",
          variant: this.variant,
          size: this.size,
          disabled: this.disabled,
          selected: this.open,
          onClick: () => {},
        });

    const trigger = triggerBase
      .when(Boolean(this.triggerFocus), el => el.track_focus(this.triggerFocus))
      .on_key_down((event, cx) => {
        if (this.disabled) return;
        if (event.key === "down" || event.key === "enter" || event.key === "space") {
          this._openMenu(cx, firstEnabledIndex(this.items));
        } else if (event.key === "up") {
          this._openMenu(cx, lastEnabledIndex(this.items));
        } else {
          return;
        }
        cx.stop_propagation();
      });

    // Construct menu items ONLY when open.
    const menuContent = this.open
      ? v_flex()
          .id(`${this.id}-menu`)
          .w(this.width).p(5).gap(2).rounded(8)
          .border_1().border_color(t.border).bg(t.popover)
          .role("menu").accessibility_label(this.label || String(this.id))
          .when(Boolean(this.menuFocus), el => el.track_focus(this.menuFocus))
          .on_key_down((event, cx) => {
            if (event.key === "down") {
              this.highlight = nextEnabledIndex(this.items, this.highlight, 1);
            } else if (event.key === "up") {
              this.highlight = nextEnabledIndex(this.items, this.highlight, -1);
            } else if (event.key === "home") {
              this.highlight = firstEnabledIndex(this.items);
            } else if (event.key === "end") {
              this.highlight = lastEnabledIndex(this.items);
            } else if (event.key === "enter" || event.key === "space") {
              this._activate(this.items[this.highlight], cx);
              cx.stop_propagation();
              return;
            } else if (event.key === "escape") {
              this._closeMenu(cx, true);
              cx.stop_propagation();
              return;
            } else {
              return;
            }
            cx.stop_propagation();
            cx.notify();
          })
          .children(this.items.map((item, index) => {
            if (item.divider) {
              return div().id(`${this.id}-div-${index}`).py(3).child(Divider());
            }
            const isDisabled = Boolean(item.disabled);
            const isHighlighted = index === this.highlight && !isDisabled;
            const fg = item.destructive ? t.ansi1 : t.foreground;
            const iconColor = item.destructive ? t.ansi1 : t.muted;

            return NativeButton.new(`${this.id}-item-${index}`)
              .w_full().min_h(30).px(8).py(5).rounded(5)
              .role("menu_item").disabled(isDisabled)
              .bg(isHighlighted ? t.selected : t.popover)
              .text_color(fg)
              .when(isDisabled, el => el.opacity(0.4))
              .when(!isDisabled, el => el.hover(s => s.bg(t.hover)))
              .focus(s => s.bg(t.selected))
              .accessibility_label(item.label)
              .on_mouse_move((_e, cx) => {
                if (!isDisabled && this.highlight !== index) {
                  this.highlight = index;
                  cx.notify();
                }
              })
              .on_click((_e, cx) => this._activate(item, cx))
              .child(
                h_flex().w_full().min_w(0).items_center().gap(8)
                  .when(Boolean(item.icon), el => el.child(Icon(item.icon, 13, iconColor)))
                  .child(text(item.label, fg, 12).flex_1().text_left().truncate())
                  .when(Boolean(item.shortcut), el => el.child(text(item.shortcut, t.dim, 10.5))),
              );
          }))
      : div();

    return Popover.new(`${this.id}-popover`)
      .open(this.open)
      .anchor(this.anchor)
      .on_open_change((next, cx) => {
        if (next && !this.disabled) {
          this._openMenu(cx);
        } else {
          this._closeMenu(cx, false);
        }
      })
      .trigger(trigger)
      .content(menuContent);
  }

  close() {
    releaseSafe(this.triggerFocus);
    releaseSafe(this.menuFocus);
    this.triggerFocus = null;
    this.menuFocus = null;
  }
}

/**
 * Search + filter chips + optional sort dropdown + Clear toolbar controller.
 */
export class FilterBarController {
  init(props, cx) {
    this.id = props?.id ?? "filter-bar";
    this.placeholder = props?.placeholder ?? "Filter…";
    this.filters = (props?.filters ?? []).map(normalizeOption);
    this.defaultFilter = props?.activeFilter !== undefined
      ? props.activeFilter
      : (this.filters.some(f => f.value === "all") ? "all" : null);
    this.activeFilter = this.defaultFilter;
    this.sortOptions = (props?.sortOptions ?? []).map(normalizeOption);
    this.defaultSort = props?.sortValue !== undefined
      ? props.sortValue
      : (this.sortOptions[0]?.value ?? null);
    this.sortValue = this.defaultSort;
    this.onChange = props?.onChange ?? (() => {});
    this.expose = Boolean(props?.expose);
    this.scope = props?.scope ?? null;

    this.searchState = InputState.new({ placeholder: this.placeholder, value: props?.query ?? "" });
    this.searchState.on("change", (_e, cx) => {
      this.onChange(this.state(), cx);
      cx.notify();
    });

    this.sortSelect = null;
    if (this.sortOptions.length > 0) {
      this.sortSelect = new SelectController();
      this.sortSelect.init({
        id: `${this.id}-sort`,
        options: this.sortOptions,
        value: this.sortValue,
        placeholder: "Sort…",
        width: 180,
        anchor: "bottom_right",
        onChange: (val, cx) => {
          this.sortValue = val;
          this.onChange(this.state(), cx);
          cx.notify();
        },
      }, cx);
    }
    return this;
  }

  state() {
    const query = this.searchState?.value?.() ?? "";
    return {
      query,
      filter: this.activeFilter,
      activeFilter: this.activeFilter,
      sort: this.sortValue,
      sortValue: this.sortValue,
    };
  }

  clear(cx) {
    this.searchState?.set_value("");
    this.activeFilter = this.defaultFilter;
    this.sortValue = this.defaultSort;
    this.sortSelect?.setValue(this.sortValue);
    this.onChange(this.state(), cx);
    cx?.notify?.();
  }

  _hasActiveFilters() {
    const query = (this.searchState?.value?.() ?? "").trim();
    const filterChanged = this.activeFilter !== this.defaultFilter;
    const sortChanged = this.sortOptions.length > 0 && this.sortValue !== this.defaultSort;
    return query.length > 0 || filterChanged || sortChanged;
  }

  render(cx) {
    const t = theme();
    const cur = this.state();
    const hasActive = this._hasActiveFilters();

    scopeUI(this.id, cur, { expose: this.expose, scope: this.scope });

    const searchBox = h_flex()
      .id(`${this.id}-search-wrap`)
      .flex_1().min_w(160).h(32).px(8).gap(6).items_center().rounded(6)
      .border_1().border_color(t.input).bg(t.background)
      .child(Icon("search", 13, t.dim))
      .child(
        Input.new(this.searchState)
          .flex_1().min_w(0).h(28).text_size(12).text_color(t.foreground),
      )
      .when(cur.query.length > 0, row => row.child(
        IconButton(`${this.id}-search-clear`, {
          icon: "close",
          label: "Clear search",
          variant: "ghost",
          size: "sm",
          onClick: (_e, cx) => {
            this.searchState?.set_value("");
            this.onChange(this.state(), cx);
            cx.notify();
          },
        }),
      ));

    const chips = this.filters.length > 0
      ? h_flex().id(`${this.id}-chips`).flex_wrap().items_center().gap(4)
          .children(this.filters.map((opt, index) => {
            const active = this.activeFilter === opt.value;
            const isDisabled = Boolean(opt.disabled);
            return NativeButton.new(`${this.id}-chip-${index}`)
              .h(28).px(9).rounded(6).text_size(11.5).font_medium()
              .selected(active).disabled(isDisabled)
              .flex().items_center().gap(5)
              .border_1().border_color(active ? t.accent : t.border)
              .bg(active ? t.selected : t.raised)
              .text_color(active ? t.foreground : t.muted)
              .when(isDisabled, el => el.opacity(0.4))
              .when(!isDisabled, el => el.hover(s => s.bg(active ? t.selected : t.hover).text_color(t.foreground)))
              .focus(s => s.border_color(t.accent))
              .accessibility_label(opt.label)
              .on_click((_e, cx) => {
                if (isDisabled) return;
                this.activeFilter = (active && opt.value !== this.defaultFilter) ? this.defaultFilter : opt.value;
                this.onChange(this.state(), cx);
                cx.notify();
              })
              .child(opt.label)
              .when(opt.count !== undefined && opt.count !== null, el => el.child(
                Badge(String(opt.count), { variant: active ? "info" : "neutral" }),
              ));
          }))
      : null;

    return h_flex()
      .id(this.id)
      .w_full().min_w(0).flex_wrap().items_center().gap(8)
      .child(searchBox)
      .when(Boolean(chips), el => el.child(chips))
      .when(Boolean(this.sortSelect), el => el.child(div().w(165).flex_none().child(this.sortSelect.render(cx))))
      .when(hasActive, el => el.child(
        Button(`${this.id}-clear`, {
          label: "Clear",
          icon: "close",
          variant: "ghost",
          size: "sm",
          onClick: (_e, cx) => this.clear(cx),
        }),
      ));
  }

  close() {
    releaseSafe(this.searchState);
    this.searchState = null;
    this.sortSelect?.close?.();
    this.sortSelect = null;
  }
}

/**
 * Opens a themed native confirmation dialog via `window.open_dialog(...)`.
 */
export function openConfirmDialog({
  title,
  description = "",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "primary",
  onConfirm = () => {},
  onCancel = () => {},
} = {}) {
  const confirmVariant = variant === "danger" ? "danger" : "primary";
  return window.open_dialog(() => {
    const t = theme();
    return v_flex()
      .id("herdr-confirm-dialog")
      .w(360).max_w(440).p(18).gap(12).rounded(10)
      .bg(t.popover).border_1().border_color(t.border).text_color(t.foreground)
      .role("alert_dialog").accessibility_label(title || "Confirm")
      .child(
        h_flex().items_center().gap(8)
          .when(confirmVariant === "danger", row => row.child(Icon("alert", 16, t.ansi1)))
          .child(text(title || "Confirm action", t.foreground, 15).font_semibold()),
      )
      .when(Boolean(description), el => el.child(text(description, t.muted, 12.5)))
      .child(
        h_flex().justify_end().gap(8).pt(6)
          .child(Button("confirm-dialog-cancel", {
            label: cancelLabel,
            variant: "secondary",
            size: "md",
            onClick: (_e, cx) => {
              window.close_dialog();
              onCancel(cx);
            },
          }))
          .child(Button("confirm-dialog-confirm", {
            label: confirmLabel,
            variant: confirmVariant,
            size: "md",
            onClick: (_e, cx) => {
              window.close_dialog();
              onConfirm(cx);
            },
          })),
      );
  }, { escape_dismissable: true, backdrop_dismissable: true });
}

/**
 * Opens a themed native edge drawer via `window.open_sheet_at(side, ...)`.
 */
export function openDrawer({
  title,
  description = "",
  side = "right",
  width = 360,
  height = 280,
  renderContent,
  onClose = () => {},
} = {}) {
  const placement = ["top", "bottom", "left", "right"].includes(side) ? side : "right";
  const horizontalEdge = placement === "top" || placement === "bottom";

  const closeDrawer = cx => {
    const closed = window.close_sheet();
    onClose(cx);
    return closed;
  };

  window.open_sheet_at(placement, () => {
    const t = theme();
    const content = typeof renderContent === "function" ? renderContent(closeDrawer, t) : null;
    const body = v_flex()
      .id("herdr-drawer-body")
      .flex_1().min_h(0).overflow_y_scrollbar().p(16).gap(12);

    if (Array.isArray(content)) {
      body.children(content.filter(item => item != null));
    } else if (content != null) {
      body.child(content);
    }

    return v_flex()
      .id("herdr-drawer")
      .when(horizontalEdge, el => el.w_full().h(height))
      .when(!horizontalEdge, el => el.w(width).h_full())
      .bg(t.popover).border_1().border_color(t.border).text_color(t.foreground)
      .role("dialog").accessibility_label(title || "Drawer")
      .child(
        h_flex().flex_none().items_start().justify_between().gap(10)
          .px(16).py(14).border_b(1).border_color(t.border)
          .child(
            v_flex().min_w(0).flex_1().gap(3)
              .when(Boolean(title), col => col.child(text(title, t.foreground, 15).font_semibold()))
              .when(Boolean(description), col => col.child(text(description, t.muted, 11.5))),
          )
          .child(IconButton("drawer-close", {
            icon: "close",
            label: "Close drawer",
            variant: "ghost",
            size: "sm",
            onClick: (_e, cx) => closeDrawer(cx),
          })),
      )
      .child(body);
  });

  return closeDrawer;
}
