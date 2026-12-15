import { View, div } from "gpui-kit";
import {
  Button as NativeButton,
  InputState,
  TextareaState,
  ScrollHandle,
  h_flex,
  v_flex,
} from "gpui-base";
import { settings, theme } from "herdr";
import { scopeUI } from "./lifecycle.js";
import {
  Alert,
  Badge,
  Button,
  Divider,
  Icon,
  Section,
  Spinner,
  text,
} from "./core.js";
import {
  FormField,
  SegmentedControl,
  SelectController,
  StyledCheckbox,
  StyledInput,
  StyledRadioGroup,
  StyledSwitch,
  StyledTextarea,
} from "./forms.js";
import {
  StructuredFormModel,
  coerceFieldValue,
} from "./structured-form-model.js";

export {
  FIELD_TYPES,
  StructuredFormModel,
  WORKFLOW_STATES,
  WORKFLOW_TRANSITIONS,
  canTransitionWorkflow,
  cloneValue,
  coerceFieldValue,
  computeDiff,
  deepEqual,
  defaultFieldValue,
  evaluateCondition,
  isValidIsoDate,
  normalizeField,
  normalizeFieldType,
  normalizeSchema,
  validateTypedField,
} from "./structured-form-model.js";

function releaseSafe(handle) {
  try { handle?.release?.(); } catch { /* ignore already-released handles */ }
}

function workflowBadgeMeta(state) {
  switch (state) {
    case "clean":
      return { label: "Clean", variant: "neutral" };
    case "dirty":
      return { label: "Unsaved changes", variant: "warning" };
    case "draft":
      return { label: "Draft", variant: "info" };
    case "review":
      return { label: "In review", variant: "working" };
    case "approved":
      return { label: "Approved", variant: "success" };
    case "submitted":
      return { label: "Submitted", variant: "done" };
    default:
      return { label: String(state || "Draft"), variant: "neutral" };
  }
}

function toInputString(field, value) {
  if (value === null || value === undefined) return "";
  if (field.type === "json" && typeof value === "object") {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

/**
 * Multi-instance-safe native GPUI StructuredForm controller built on `ui/forms.js` & `ui/core.js`.
 * Supports schema-driven typed fields (`text`, `textarea`, `number`, `boolean`, `select`,
 * `multiselect`, `radio`, `date`, `json`), conditional sections/fields, sync & async validation,
 * workflow states (`clean`, `dirty`, `draft`, `review`, `approved`, `submitted`), field-level
 * dirty/diff tracking, `toSubmissionJson()`, responsive 340–900px layout, and opt-in `scopeUI`.
 */
export class StructuredFormController {
  init(props = {}, cx) {
    this.id = props?.id ?? props?.schema?.id ?? "structured-form";
    this.title = props?.title ?? props?.schema?.title ?? "";
    this.subtitle = props?.subtitle ?? props?.schema?.subtitle ?? "";
    this.submitLabel = props?.submitLabel ?? props?.submit_label ?? "Submit";
    this.showWorkflowBar = props?.showWorkflowBar !== false;
    this.showWorkflowActions = props?.showWorkflowActions !== false;
    this.showDiffSummary = Boolean(props?.showDiffSummary);
    this.maxHeight = props?.maxHeight ?? null;
    this.onChange = props?.onChange ?? null;
    this.onValidate = props?.onValidate ?? null;
    this.onSubmit = props?.onSubmit ?? null;
    this.onStateChange = props?.onStateChange ?? null;
    this.expose = Boolean(props?.expose);
    this.scope = props?.scope ?? null;

    this.model = new StructuredFormModel({
      id: this.id,
      schema: props?.schema ?? { id: this.id, fields: props?.fields ?? [], sections: props?.sections ?? [] },
      initialValues: props?.initialValues ?? props?.values ?? null,
      workflowState: props?.workflowState ?? props?.mode ?? "clean",
      readOnly: Boolean(props?.readOnly || props?.mode === "readonly"),
      context: props?.context ?? {},
    });

    this.containerWidth = Number.isFinite(props?.width) ? props.width : 560;
    this.focusHandle = cx?.focus_handle?.() ?? null;
    this.scrollHandle = ScrollHandle.new();
    this.inputStates = new Map();
    this.textareaStates = new Map();
    this.selectControllers = new Map();

    this._initFieldControls(cx);
    return this;
  }

  _releaseFieldControls() {
    for (const state of this.inputStates.values()) releaseSafe(state);
    for (const state of this.textareaStates.values()) releaseSafe(state);
    for (const ctrl of this.selectControllers.values()) {
      try { ctrl?.close?.(); } catch { /* ignore */ }
    }
    this.inputStates.clear();
    this.textareaStates.clear();
    this.selectControllers.clear();
  }

  _initFieldControls(cx) {
    this._releaseFieldControls();
    for (const field of this.model.schema.fields) {
      const initialStr = toInputString(field, this.model.getValue(field.id));
      if (field.type === "text" || field.type === "number" || field.type === "date") {
        const placeholder = field.placeholder || (field.type === "date" ? "YYYY-MM-DD" : "");
        const state = InputState.new({ placeholder, value: initialStr });
        state.on("change", (_event, innerCx) => {
          this.model.setValue(field.id, state.value());
          this.onChange?.(field.id, this.model.getValue(field.id), this.model.values, innerCx);
          innerCx.notify();
        });
        this.inputStates.set(field.id, state);
      } else if (field.type === "textarea" || field.type === "json") {
        const placeholder = field.placeholder || (field.type === "json" ? '{\n  "key": "value"\n}' : "");
        const state = TextareaState.new({
          placeholder,
          value: initialStr,
          rows: field.rows ?? (field.type === "json" ? 5 : 3),
        });
        state.on("change", (_event, innerCx) => {
          this.model.setValue(field.id, state.value());
          this.onChange?.(field.id, this.model.getValue(field.id), this.model.values, innerCx);
          innerCx.notify();
        });
        this.textareaStates.set(field.id, state);
      } else if (field.type === "select") {
        const ctrl = new SelectController();
        ctrl.init({
          id: `${this.id}-select-${field.id}`,
          label: field.label,
          options: field.options,
          value: this.model.getValue(field.id),
          placeholder: field.placeholder || "Select…",
          disabled: this.model.readOnly || field.disabled || field.readOnly,
          width: field.popoverWidth ?? 240,
          onChange: (val, innerCx) => {
            this.model.setValue(field.id, val);
            this.onChange?.(field.id, val, this.model.values, innerCx);
            innerCx.notify();
          },
        }, cx);
        this.selectControllers.set(field.id, ctrl);
      }
    }
  }

  _syncControlsFromModel() {
    for (const field of this.model.schema.fields) {
      const val = this.model.getValue(field.id);
      if (this.inputStates.has(field.id)) {
        const nextStr = toInputString(field, val);
        const st = this.inputStates.get(field.id);
        if (st.value() !== nextStr) st.set_value(nextStr);
      } else if (this.textareaStates.has(field.id)) {
        const nextStr = toInputString(field, val);
        const st = this.textareaStates.get(field.id);
        if (st.value() !== nextStr) st.set_value(nextStr);
      } else if (this.selectControllers.has(field.id)) {
        this.selectControllers.get(field.id).setValue(val);
      }
    }
  }

  update(props) {
    if (!props) return;
    if (props.title !== undefined) this.title = props.title;
    if (props.subtitle !== undefined) this.subtitle = props.subtitle;
    if (props.submitLabel !== undefined) this.submitLabel = props.submitLabel;
    if (props.values !== undefined) {
      this.model.setValues(props.values);
      this._syncControlsFromModel();
    }
    if (props.workflowState !== undefined) {
      this.model.setWorkflowState(props.workflowState, { force: true });
    }
  }

  setValue(fieldId, value, cx = null) {
    const ok = this.model.setValue(fieldId, value);
    if (ok) {
      this._syncControlsFromModel();
      this.onChange?.(fieldId, this.model.getValue(fieldId), this.model.values, cx);
      cx?.notify?.();
    }
    return ok;
  }

  validate(cx = null) {
    const res = this.model.validate();
    this.onValidate?.(res, cx);
    cx?.notify?.();
    return res;
  }

  async validateAsync(cx = null) {
    const res = await this.model.validateAsync();
    this.onValidate?.(res, cx);
    try { cx?.notify?.(); } catch { /* view closed */ }
    return res;
  }

  saveDraft(cx = null) {
    const payload = this.model.saveDraft();
    this.onStateChange?.("draft", payload, cx);
    cx?.notify?.();
    return payload;
  }

  requestReview(cx = null) {
    const res = this.model.requestReview();
    if (res.ok) this.onStateChange?.("review", res.payload, cx);
    cx?.notify?.();
    return res;
  }

  approve(cx = null) {
    const res = this.model.approve();
    if (res.ok) this.onStateChange?.("approved", res.payload, cx);
    cx?.notify?.();
    return res;
  }

  submit(cx = null) {
    const hasAsync =
      Boolean(this.model.schema.asyncValidate) ||
      this.model.getVisibleFields().some(f => Boolean(f.asyncValidate));

    if (hasAsync && cx?.spawn) {
      this.model.validating = true;
      cx.notify();
      cx.spawn(async asyncCx => {
        const res = await this.model.submitAsync();
        if (res.ok) {
          this.onStateChange?.("submitted", res.payload, asyncCx);
          this.onSubmit?.(res.payload, asyncCx);
        }
        try { asyncCx.notify(); } catch { /* view closed */ }
      });
      return { ok: false, pending: true };
    }

    const res = this.model.submit();
    if (res.ok) {
      this.onStateChange?.("submitted", res.payload, cx);
      this.onSubmit?.(res.payload, cx);
    }
    cx?.notify?.();
    return res;
  }

  reset(cx = null) {
    this.model.reset();
    this._syncControlsFromModel();
    this.onStateChange?.("clean", this.model.toSubmissionJson(), cx);
    cx?.notify?.();
  }

  toSubmissionJson(options) {
    return this.model.toSubmissionJson(options);
  }

  handleKey(key, cx = null) {
    const res = this.model.handleKey(key);
    if (res.handled) cx?.notify?.();
    return res;
  }

  snapshot() {
    return this.model.snapshot();
  }

  _renderFieldControl(field, compact, t, cx) {
    const val = this.model.getValue(field.id);
    const err = this.model.getFieldError(field.id);
    const hasError = Boolean(err);
    const disabled = this.model.readOnly || field.disabled || field.readOnly;

    if (field.type === "text" || field.type === "number" || field.type === "date") {
      const state = this.inputStates.get(field.id);
      if (!state) return text(String(val ?? ""), t.foreground, 12);
      return StyledInput(state, { error: hasError, size: compact ? "sm" : "md" });
    }

    if (field.type === "textarea") {
      const state = this.textareaStates.get(field.id);
      if (!state) return text(String(val ?? ""), t.foreground, 12);
      return StyledTextarea(state, { error: hasError, height: field.height ?? 84 });
    }

    if (field.type === "json") {
      const state = this.textareaStates.get(field.id);
      const coerced = coerceFieldValue(field, val);
      const isNonEmpty = String(val ?? "").trim().length > 0;
      const validJson = isNonEmpty && !coerced.parseError;

      return v_flex()
        .w_full()
        .min_w(0)
        .gap(5)
        .child(
          state
            ? StyledTextarea(state, { error: hasError || Boolean(coerced.parseError), height: field.height ?? 108 })
            : text(String(val ?? ""), t.foreground, 11.5),
        )
        .child(
          h_flex()
            .w_full()
            .items_center()
            .justify_between()
            .gap(6)
            .child(
              Badge(
                !isNonEmpty ? "Empty JSON" : (validJson ? "Valid JSON" : "Invalid JSON"),
                { variant: !isNonEmpty ? "neutral" : (validJson ? "success" : "error"), dot: true },
              ),
            )
            .when(validJson && !disabled, row =>
              row.child(
                Button(`${this.id}-fmt-${field.id}`, {
                  label: "Format JSON",
                  variant: "ghost",
                  size: "sm",
                  onClick: (_e, innerCx) => {
                    const pretty = JSON.stringify(coerced.value, null, 2);
                    this.setValue(field.id, pretty, innerCx);
                  },
                }),
              ),
            ),
        );
    }

    if (field.type === "boolean") {
      const useSwitch = field.control === "switch" || field.rawType === "switch";
      if (useSwitch) {
        return StyledSwitch(`${this.id}-field-${field.id}`, {
          checked: Boolean(val),
          label: field.checkboxLabel ?? field.label,
          description: field.description,
          disabled,
          onChange: (next, innerCx) => this.setValue(field.id, Boolean(next), innerCx),
        });
      }
      return StyledCheckbox(`${this.id}-field-${field.id}`, {
        checked: Boolean(val),
        label: field.checkboxLabel ?? field.label,
        description: field.description,
        disabled,
        onChange: (next, innerCx) => this.setValue(field.id, Boolean(next), innerCx),
      });
    }

    if (field.type === "select") {
      const ctrl = this.selectControllers.get(field.id);
      if (!ctrl) return text(String(val ?? "—"), t.foreground, 12);
      ctrl.disabled = disabled;
      ctrl.setValue(val);
      return ctrl.render(cx);
    }

    if (field.type === "radio") {
      if (field.control === "segmented" && !compact) {
        return SegmentedControl(`${this.id}-field-${field.id}`, {
          value: val,
          options: field.options,
          size: "md",
          onChange: (next, innerCx) => {
            if (!disabled) this.setValue(field.id, next, innerCx);
          },
        });
      }
      return StyledRadioGroup(`${this.id}-field-${field.id}`, {
        value: val,
        options: field.options.map(opt => (disabled ? { ...opt, disabled: true } : opt)),
        axis: compact ? "vertical" : (field.axis ?? "vertical"),
        onChange: (next, innerCx) => {
          if (!disabled) this.setValue(field.id, next, innerCx);
        },
      });
    }

    if (field.type === "multiselect") {
      const selectedList = Array.isArray(val) ? val : [];
      return h_flex()
        .id(`${this.id}-multi-${field.id}`)
        .w_full()
        .min_w(0)
        .flex_wrap()
        .gap(6)
        .children(
          field.options.map((opt, idx) => {
            const on = selectedList.includes(opt.value);
            const optDisabled = disabled || Boolean(opt.disabled);
            return NativeButton.new(`${this.id}-multi-${field.id}-${idx}`)
              .h(28)
              .px(9)
              .rounded(6)
              .flex()
              .items_center()
              .gap(5)
              .border_1()
              .border_color(on ? t.accent : t.border)
              .bg(on ? t.selected : t.raised)
              .text_color(on ? t.foreground : t.muted)
              .disabled(optDisabled)
              .selected(on)
              .when(optDisabled, el => el.opacity(0.45))
              .when(!optDisabled, el => el.cursor_pointer().hover(s => s.bg(on ? t.selected : t.hover)))
              .focus(s => s.border_color(t.accent))
              .accessibility_label(`${opt.label}${on ? ", selected" : ""}`)
              .on_click((_e, innerCx) => {
                if (optDisabled) return;
                this.model.toggleMultiSelectOption(field.id, opt.value);
                this.onChange?.(field.id, this.model.getValue(field.id), this.model.values, innerCx);
                innerCx.notify();
              })
              .when(on, el => el.child(Icon("check", 11, t.accent)))
              .child(text(opt.label, on ? t.foreground : t.muted, 11.5).font_medium().whitespace_nowrap());
          }),
        );
    }

    return text(String(val ?? "—"), t.foreground, 12);
  }

  _renderField(field, compact, t, cx) {
    const error = this.model.getFieldError(field.id);
    const isDirty = this.model.isFieldDirty(field.id);
    const isBoolean = field.type === "boolean";
    const required = Boolean(field.rules?.required);
    const helper = field.type === "date" && !field.helper
      ? "Format: YYYY-MM-DD"
      : field.helper;

    const control = this._renderFieldControl(field, compact, t, cx);

    // Boolean fields already display their own inline label inside StyledCheckbox / StyledSwitch
    const labelText = isBoolean
      ? ""
      : `${field.label}${isDirty ? " •" : ""}`;

    return div()
      .id(`${this.id}-wrap-${field.id}`)
      .w_full()
      .min_w(0)
      .child(
        FormField({
          label: labelText,
          required: !isBoolean && required,
          helper: isBoolean ? "" : helper,
          error,
          child: control,
        }),
      );
  }

  _renderSection(section, compact, t, cx) {
    const canTwoCol = !compact && this.containerWidth >= 520 && section.columns === 2;
    const rows = [];

    if (canTwoCol) {
      for (let i = 0; i < section.fields.length; i += 2) {
        const left = section.fields[i];
        const right = section.fields[i + 1];
        if (!right || left.type === "textarea" || left.type === "json") {
          rows.push(this._renderField(left, compact, t, cx));
          if (right) rows.push(this._renderField(right, compact, t, cx));
        } else {
          rows.push(
            h_flex()
              .w_full()
              .min_w(0)
              .items_start()
              .gap(12)
              .child(div().flex_1().min_w(0).child(this._renderField(left, compact, t, cx)))
              .child(div().flex_1().min_w(0).child(this._renderField(right, compact, t, cx))),
          );
        }
      }
    } else {
      for (const field of section.fields) {
        rows.push(this._renderField(field, compact, t, cx));
      }
    }

    if (section.title) {
      return Section(`${this.id}-sec-${section.id}`, {
        title: section.title,
        subtitle: section.description,
      }).children(rows);
    }

    return v_flex()
      .id(`${this.id}-sec-${section.id}`)
      .w_full()
      .min_w(0)
      .gap(12)
      .children(rows);
  }

  render(cx) {
    const t = theme();
    const compact = this.containerWidth <= 420;
    const visibleSections = this.model.getVisibleSections();
    const errors = this.model.getAllErrors();
    const errorCount = Object.keys(errors).length;
    const dirtyFields = this.model.dirtyFields();
    const wfBadge = workflowBadgeMeta(this.model.workflowState);
    const snap = this.snapshot();

    scopeUI(
      `structured_form.${this.id}`,
      { mounted: true, ...snap },
      { expose: this.expose, scope: this.scope },
    );

    const bodyContent = v_flex()
      .id(`${this.id}-fields`)
      .w_full()
      .min_w(0)
      .p(compact ? 10 : 14)
      .gap(14)
      .when(errorCount > 0, el =>
        el.child(
          Alert(`${this.id}-errors`, {
            variant: "error",
            title: `${errorCount} validation ${errorCount === 1 ? "issue" : "issues"}`,
            description: errors._form || "Review the highlighted fields before continuing.",
          }),
        ),
      )
      .children(
        visibleSections
          .filter(sec => sec.fields.length > 0)
          .map(sec => this._renderSection(sec, compact, t, cx)),
      )
      .when(this.showDiffSummary && dirtyFields.length > 0, el =>
        el.child(
          v_flex()
            .id(`${this.id}-diff`)
            .w_full()
            .min_w(0)
            .p(10)
            .gap(4)
            .rounded(6)
            .bg(t.surface)
            .border_1()
            .border_color(t.border)
            .child(text(`Modified fields (${dirtyFields.length})`, t.muted, 11).font_medium())
            .child(text(dirtyFields.join(", "), t.dim, 11)),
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
      .when(Boolean(this.focusHandle), el => el.track_focus(this.focusHandle))
      .on_key_down((event, innerCx) => {
        const res = this.handleKey(event.key, innerCx);
        if (res.handled) innerCx.stop_propagation();
      })
      .on_size_change(({ width }, innerCx) => {
        const logical = width / settings().zoom;
        if (Math.abs((this.containerWidth ?? 0) - logical) > 1) {
          this.containerWidth = logical;
          innerCx.notify();
        }
      })
      .when(Boolean(this.title) || Boolean(this.subtitle) || this.showWorkflowBar, el =>
        el.child(
          h_flex()
            .w_full()
            .min_w(0)
            .flex_wrap()
            .items_center()
            .justify_between()
            .gap(8)
            .px(compact ? 10 : 14)
            .py(11)
            .bg(t.surface)
            .border_b(1)
            .border_color(t.border)
            .child(
              v_flex()
                .flex_1()
                .min_w(120)
                .gap(2)
                .when(Boolean(this.title), h => h.child(text(this.title, t.foreground, 13.5).font_semibold().truncate()))
                .when(Boolean(this.subtitle), h => h.child(text(this.subtitle, t.muted, 11))),
            )
            .when(this.showWorkflowBar, row =>
              row.child(
                h_flex()
                  .flex_wrap()
                  .items_center()
                  .gap(6)
                  .when(this.model.validating, b => b.child(Spinner({ size: 12, color: t.accent })))
                  .child(Badge(wfBadge.label, { variant: wfBadge.variant, dot: true }))
                  .when(dirtyFields.length > 0, b =>
                    b.child(Badge(`${dirtyFields.length} edited`, { variant: "neutral" })),
                  ),
              ),
            ),
        ),
      )
      .child(
        this.maxHeight
          ? v_flex()
              .id(`${this.id}-scroll`)
              .w_full()
              .min_w(0)
              .max_h(this.maxHeight)
              .overflow_y_scrollbar()
              .track_scroll(this.scrollHandle)
              .child(bodyContent)
          : bodyContent,
      )
      .when(!this.model.readOnly, el =>
        el
          .child(Divider())
          .child(
            h_flex()
              .id(`${this.id}-actions`)
              .w_full()
              .min_w(0)
              .flex_wrap()
              .items_center()
              .justify_between()
              .gap(8)
              .px(compact ? 10 : 14)
              .py(10)
              .bg(t.surface)
              .child(
                h_flex()
                  .flex_wrap()
                  .items_center()
                  .gap(6)
                  .when(dirtyFields.length > 0, bar =>
                    bar.child(
                      Button(`${this.id}-reset`, {
                        label: "Reset",
                        variant: "ghost",
                        size: "sm",
                        onClick: (_e, innerCx) => this.reset(innerCx),
                      }),
                    ),
                  )
                  .when(this.showWorkflowActions, bar =>
                    bar.child(
                      Button(`${this.id}-draft`, {
                        label: "Save draft",
                        variant: "outline",
                        size: "sm",
                        disabled: this.model.validating,
                        onClick: (_e, innerCx) => this.saveDraft(innerCx),
                      }),
                    ),
                  )
                  .when(this.showWorkflowActions && this.model.workflowState === "review", bar =>
                    bar.child(
                      Button(`${this.id}-approve`, {
                        label: "Approve",
                        variant: "secondary",
                        size: "sm",
                        disabled: this.model.validating,
                        onClick: (_e, innerCx) => this.approve(innerCx),
                      }),
                    ),
                  )
                  .when(
                    this.showWorkflowActions &&
                      ["clean", "dirty", "draft"].includes(this.model.workflowState),
                    bar =>
                      bar.child(
                        Button(`${this.id}-review`, {
                          label: "Request review",
                          variant: "outline",
                          size: "sm",
                          disabled: this.model.validating,
                          onClick: (_e, innerCx) => this.requestReview(innerCx),
                        }),
                      ),
                  ),
              )
              .child(
                Button(`${this.id}-submit`, {
                  label: this.submitLabel,
                  variant: "primary",
                  size: compact ? "sm" : "md",
                  loading: this.model.validating,
                  disabled: this.model.validating,
                  onClick: (_e, innerCx) => this.submit(innerCx),
                }),
              ),
          ),
      );
  }

  close() {
    scopeUI(
      `structured_form.${this.id}`,
      { mounted: false },
      { expose: this.expose, scope: this.scope },
    );
    this._releaseFieldControls();
    releaseSafe(this.focusHandle);
    releaseSafe(this.scrollHandle);
    this.focusHandle = null;
    this.scrollHandle = null;
  }
}

export class StructuredForm extends View {
  init(props, cx) {
    this.controller = new StructuredFormController();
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

export default StructuredForm;
