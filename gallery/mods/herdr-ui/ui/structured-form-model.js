/**
 * Pure-JS StructuredForm schema model, conditional visibility evaluator,
 * sync + async validation, workflow lifecycle state machine, dirty/diff tracker,
 * and deterministic JSON submission serializer.
 * Zero GPUI or Herdr host imports — runs directly in `node --test` and Herdr mods.
 */
import { normalizeOption, validateField } from "./forms-model.js";
import { plainState } from "./ui-state-model.js";

export const FIELD_TYPES = Object.freeze([
  "text",
  "textarea",
  "number",
  "boolean",
  "select",
  "multiselect",
  "radio",
  "date",
  "json",
]);

export const WORKFLOW_STATES = Object.freeze([
  "clean",
  "dirty",
  "draft",
  "review",
  "approved",
  "submitted",
]);

export const WORKFLOW_TRANSITIONS = Object.freeze({
  clean: ["dirty", "draft", "review", "approved", "submitted"],
  dirty: ["clean", "draft", "review", "approved", "submitted"],
  draft: ["dirty", "clean", "review", "approved", "submitted"],
  review: ["dirty", "draft", "approved", "submitted"],
  approved: ["dirty", "draft", "review", "submitted"],
  submitted: ["clean", "dirty", "draft"],
});

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Normalizes field type aliases (including docs/SCHEMA.md form field types)
 * onto the canonical StructuredForm type set while preserving UI control hints.
 */
export function normalizeFieldType(type) {
  const raw = String(type ?? "text").trim().toLowerCase();
  if (raw === "checkbox" || raw === "switch") return "boolean";
  if (raw === "combobox") return "select";
  if (raw === "segmented") return "radio";
  if (FIELD_TYPES.includes(raw)) return raw;
  return "text";
}

/**
 * Returns true if a workflow transition `from -> to` is permitted.
 */
export function canTransitionWorkflow(from, to) {
  if (!WORKFLOW_STATES.includes(to)) return false;
  if (from === to) return true;
  const allowed = WORKFLOW_TRANSITIONS[from];
  return Array.isArray(allowed) ? allowed.includes(to) : false;
}

/**
 * Deterministic deep equality for form values (primitives, arrays, plain objects).
 */
export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a == null || b == null) return a === b;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (typeof a === "object") {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (const k of ka) {
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!deepEqual(a[k], b[k])) return false;
    }
    return true;
  }
  return false;
}

/**
 * Deeply clones plain JSON-safe form values without mutating originals.
 */
export function cloneValue(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(cloneValue);
  if (typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value)) {
      out[key] = cloneValue(value[key]);
    }
    return out;
  }
  return value;
}

/**
 * Evaluates a `when` / `visible_when` rule against current form values.
 * Supports:
 * - Predicate function: `(values, context) => boolean`
 * - Declarative object: `{ field, equals?, notEquals?, not_equals?, in?, notIn?, truthy? }`
 * - Compound logical rules: `{ all: [...] }`, `{ any: [...] }`, `{ not: rule }`
 */
export function evaluateCondition(condition, values = {}, context = {}) {
  if (condition == null) return true;
  if (typeof condition === "boolean") return condition;
  if (typeof condition === "function") {
    return Boolean(condition(values, context));
  }
  if (typeof condition !== "object") return true;

  if (Array.isArray(condition.all)) {
    return condition.all.every(sub => evaluateCondition(sub, values, context));
  }
  if (Array.isArray(condition.any)) {
    return condition.any.some(sub => evaluateCondition(sub, values, context));
  }
  if (condition.not !== undefined) {
    return !evaluateCondition(condition.not, values, context);
  }

  const fieldId = condition.field;
  if (typeof fieldId !== "string" || !fieldId) return true;
  const val = values?.[fieldId];

  if (Object.prototype.hasOwnProperty.call(condition, "equals")) {
    if (!deepEqual(val, condition.equals)) return false;
  }
  if (Object.prototype.hasOwnProperty.call(condition, "notEquals")) {
    if (deepEqual(val, condition.notEquals)) return false;
  }
  if (Object.prototype.hasOwnProperty.call(condition, "not_equals")) {
    if (deepEqual(val, condition.not_equals)) return false;
  }
  if (Array.isArray(condition.in)) {
    const matched = Array.isArray(val)
      ? val.some(item => condition.in.some(allowed => deepEqual(item, allowed)))
      : condition.in.some(allowed => deepEqual(val, allowed));
    if (!matched) return false;
  }
  if (Array.isArray(condition.notIn)) {
    const matched = Array.isArray(val)
      ? val.some(item => condition.notIn.some(blocked => deepEqual(item, blocked)))
      : condition.notIn.some(blocked => deepEqual(val, blocked));
    if (matched) return false;
  }
  if (Object.prototype.hasOwnProperty.call(condition, "truthy")) {
    const isTruthy = Array.isArray(val)
      ? val.length > 0
      : (typeof val === "string" ? val.trim().length > 0 : Boolean(val));
    if (Boolean(condition.truthy) !== isTruthy) return false;
  }

  return true;
}

/**
 * Default empty value for a normalized field descriptor.
 */
export function defaultFieldValue(field) {
  if (field.defaultValue !== undefined) return cloneValue(field.defaultValue);
  if (field.value !== undefined) return cloneValue(field.value);
  switch (field.type) {
    case "boolean":
      return false;
    case "multiselect":
      return [];
    case "select":
    case "radio":
      return null;
    case "number":
      return "";
    case "json":
      return "";
    case "date":
    case "textarea":
    case "text":
    default:
      return "";
  }
}

/**
 * Normalizes a field descriptor while keeping raw control hints (`switch`, `segmented`, etc.).
 */
export function normalizeField(raw, index = 0) {
  const rawType = String(raw?.type ?? "text").trim().toLowerCase();
  const type = normalizeFieldType(rawType);
  const id = String(raw?.id ?? raw?.name ?? `field_${index}`);
  const options = Array.isArray(raw?.options) ? raw.options.map(normalizeOption) : [];
  const rules = raw?.rules ? { ...raw.rules } : {};
  if (raw?.required !== undefined && rules.required === undefined) {
    rules.required = raw.required;
  }
  if (raw?.min !== undefined && rules.min === undefined) rules.min = raw.min;
  if (raw?.max !== undefined && rules.max === undefined) rules.max = raw.max;
  if (raw?.minLength !== undefined && rules.minLength === undefined) rules.minLength = raw.minLength;
  if (raw?.maxLength !== undefined && rules.maxLength === undefined) rules.maxLength = raw.maxLength;
  if (raw?.pattern !== undefined && rules.pattern === undefined) rules.pattern = raw.pattern;
  if (raw?.oneOf !== undefined && rules.oneOf === undefined) rules.oneOf = raw.oneOf;
  if (typeof raw?.validate === "function" && rules.validate === undefined) {
    rules.validate = raw.validate;
  }

  return {
    ...raw,
    id,
    type,
    rawType,
    control: raw?.control ?? (rawType === "switch" ? "switch" : rawType === "segmented" ? "segmented" : null),
    label: String(raw?.label ?? id),
    description: raw?.description ?? "",
    helper: raw?.helper ?? raw?.description ?? "",
    placeholder: raw?.placeholder ?? "",
    options,
    rules,
    when: raw?.when ?? raw?.visible_when ?? null,
    asyncValidate: typeof raw?.asyncValidate === "function" ? raw.asyncValidate : null,
    disabled: Boolean(raw?.disabled),
    readOnly: Boolean(raw?.readOnly),
    secret: Boolean(raw?.secret),
    half: Boolean(raw?.half),
  };
}

/**
 * Normalizes a schema object (accepts either `{ sections: [...] }` or flat `{ fields: [...] }`).
 */
export function normalizeSchema(schema = {}) {
  const raw = schema && typeof schema === "object" ? schema : {};
  const sectionsInput = Array.isArray(raw.sections) && raw.sections.length > 0
    ? raw.sections
    : [{ id: "default", title: "", description: "", fields: Array.isArray(raw.fields) ? raw.fields : [] }];

  let fieldCounter = 0;
  const sections = sectionsInput.map((sec, sIndex) => ({
    ...sec,
    id: String(sec?.id ?? `section_${sIndex}`),
    title: String(sec?.title ?? ""),
    description: String(sec?.description ?? ""),
    when: sec?.when ?? sec?.visible_when ?? null,
    columns: sec?.columns === 2 ? 2 : 1,
    fields: (Array.isArray(sec?.fields) ? sec.fields : []).map(f => normalizeField(f, fieldCounter++)),
  }));

  const fields = sections.flatMap(sec => sec.fields);
  return {
    ...raw,
    id: String(raw.id ?? "structured-form"),
    title: String(raw.title ?? ""),
    subtitle: String(raw.subtitle ?? ""),
    sections,
    fields,
    asyncValidate: typeof raw.asyncValidate === "function" ? raw.asyncValidate : null,
  };
}

/**
 * Validates calendar date strings in `YYYY-MM-DD` format.
 */
export function isValidIsoDate(str) {
  if (typeof str !== "string" || !ISO_DATE_RE.test(str.trim())) return false;
  const [y, m, d] = str.trim().split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

/**
 * Coerces a raw field value into its canonical submission representation
 * and reports any type-level parse error.
 */
export function coerceFieldValue(field, rawValue) {
  const type = field?.type ?? "text";

  if (type === "boolean") {
    return { value: Boolean(rawValue), parseError: "" };
  }

  if (type === "multiselect") {
    const arr = Array.isArray(rawValue) ? rawValue.slice() : (rawValue == null || rawValue === "" ? [] : [rawValue]);
    return { value: arr, parseError: "" };
  }

  if (type === "number") {
    if (rawValue === "" || rawValue === null || rawValue === undefined) {
      return { value: null, parseError: "" };
    }
    if (typeof rawValue === "number") {
      return Number.isFinite(rawValue)
        ? { value: rawValue, parseError: "" }
        : { value: rawValue, parseError: "Must be a valid number." };
    }
    const trimmed = String(rawValue).trim();
    if (!trimmed) return { value: null, parseError: "" };
    const num = Number(trimmed);
    if (!Number.isFinite(num)) {
      return { value: rawValue, parseError: "Must be a valid number." };
    }
    return { value: num, parseError: "" };
  }

  if (type === "date") {
    if (rawValue === "" || rawValue === null || rawValue === undefined) {
      return { value: "", parseError: "" };
    }
    const trimmed = String(rawValue).trim();
    if (!isValidIsoDate(trimmed)) {
      return { value: trimmed, parseError: "Must be a valid date (YYYY-MM-DD)." };
    }
    return { value: trimmed, parseError: "" };
  }

  if (type === "json") {
    if (rawValue === "" || rawValue === null || rawValue === undefined) {
      return { value: null, parseError: "" };
    }
    if (typeof rawValue === "object") {
      return { value: cloneValue(rawValue), parseError: "" };
    }
    const textVal = String(rawValue).trim();
    if (!textVal) return { value: null, parseError: "" };
    try {
      return { value: JSON.parse(textVal), parseError: "" };
    } catch {
      return { value: rawValue, parseError: "Must be valid JSON." };
    }
  }

  return { value: rawValue, parseError: "" };
}

/**
 * Runs synchronous type validation + `validateField` rules on a single field.
 */
export function validateTypedField(field, rawValue, allValues = {}) {
  const errors = [];
  const rules = field?.rules ?? {};
  const coerced = coerceFieldValue(field, rawValue);

  if (coerced.parseError) {
    errors.push(coerced.parseError);
  }

  // Handle multiselect-specific checks cleanly before/alongside validateField
  if (field.type === "multiselect") {
    const arr = Array.isArray(coerced.value) ? coerced.value : [];
    if (rules.required && arr.length === 0) {
      const msg = typeof rules.required === "string" ? rules.required : "Select at least one option.";
      errors.push(msg);
      return { valid: false, error: errors[0], errors };
    }
    if (rules.minLength != null && arr.length > 0) {
      const minLen = typeof rules.minLength === "object" ? rules.minLength.value : rules.minLength;
      const msg = typeof rules.minLength === "object" && rules.minLength.message
        ? rules.minLength.message
        : `Select at least ${minLen} option(s).`;
      if (arr.length < minLen) errors.push(msg);
    }
    if (rules.maxLength != null && arr.length > 0) {
      const maxLen = typeof rules.maxLength === "object" ? rules.maxLength.value : rules.maxLength;
      const msg = typeof rules.maxLength === "object" && rules.maxLength.message
        ? rules.maxLength.message
        : `Select at most ${maxLen} option(s).`;
      if (arr.length > maxLen) errors.push(msg);
    }
    if (Array.isArray(rules.oneOf) && arr.length > 0) {
      const invalid = arr.some(v => !rules.oneOf.includes(v));
      if (invalid) errors.push("Contains an unsupported selection.");
    }
    const customFn = rules.validate ?? rules.custom;
    if (typeof customFn === "function") {
      const res = customFn(arr, allValues, field);
      if (typeof res === "string" && res.length > 0) errors.push(res);
      else if (res === false) errors.push("Invalid selection.");
    }
    return { valid: errors.length === 0, error: errors[0] ?? "", errors };
  }

  // Delegate standard declarative rules to forms-model `validateField`,
  // passing allValues to custom sync validator when present.
  if (!coerced.parseError) {
    const checkValue = field.type === "number" || field.type === "json" ? coerced.value : rawValue;
    const delegatedRules = { ...rules };
    const customFn = delegatedRules.validate ?? delegatedRules.custom;
    if (typeof customFn === "function") {
      delete delegatedRules.custom;
      delegatedRules.validate = v => customFn(v, allValues, field);
    }
    const res = validateField(checkValue, delegatedRules);
    for (const msg of res.errors) errors.push(msg);
  }

  return { valid: errors.length === 0, error: errors[0] ?? "", errors };
}

/**
 * Computes field-level dirty tracking and diff map from initial vs current values.
 */
export function computeDiff(initialValues = {}, currentValues = {}, fields = []) {
  const dirtyFields = [];
  const diff = {};
  const ids = fields.length > 0
    ? fields.map(f => f.id)
    : [...new Set([...Object.keys(initialValues), ...Object.keys(currentValues)])];

  for (const id of ids) {
    const before = initialValues[id];
    const after = currentValues[id];
    if (!deepEqual(before, after)) {
      dirtyFields.push(id);
      diff[id] = {
        before: cloneValue(before),
        after: cloneValue(after),
      };
    }
  }
  return { dirtyFields, diff };
}

/**
 * Pure-JS StructuredForm model backing `StructuredFormController` and Node tests.
 */
export class StructuredFormModel {
  constructor(options = {}) {
    this.id = options.id ?? options.schema?.id ?? "structured-form";
    this.schema = normalizeSchema(options.schema ?? { fields: options.fields ?? [], sections: options.sections ?? [] });
    this.readOnly = Boolean(options.readOnly || options.mode === "readonly");
    this.context = options.context ?? {};

    this.initialValues = {};
    this.values = {};
    for (const field of this.schema.fields) {
      const provided = options.initialValues && Object.prototype.hasOwnProperty.call(options.initialValues, field.id)
        ? options.initialValues[field.id]
        : (options.values && Object.prototype.hasOwnProperty.call(options.values, field.id)
          ? options.values[field.id]
          : defaultFieldValue(field));
      this.initialValues[field.id] = cloneValue(provided);
      this.values[field.id] = cloneValue(provided);
    }

    const initialState = options.workflowState ?? options.mode ?? "clean";
    this.workflowState = WORKFLOW_STATES.includes(initialState) ? initialState : "clean";
    this.errors = {};
    this.asyncErrors = {};
    this.touched = new Set();
    this.validating = false;
    this.submittedAt = null;
    this._asyncValidationSeq = 0;

    const vis = this.getVisibleFields();
    this.focusedFieldId = options.focusedFieldId ?? vis[0]?.id ?? null;
  }

  getField(fieldId) {
    return this.schema.fields.find(f => f.id === fieldId) ?? null;
  }

  isSectionVisible(sectionOrId) {
    const sec = typeof sectionOrId === "string"
      ? this.schema.sections.find(s => s.id === sectionOrId)
      : sectionOrId;
    if (!sec) return false;
    return evaluateCondition(sec.when, this.values, this.context);
  }

  isFieldVisible(fieldId) {
    for (const sec of this.schema.sections) {
      const field = sec.fields.find(f => f.id === fieldId);
      if (field) {
        if (!evaluateCondition(sec.when, this.values, this.context)) return false;
        return evaluateCondition(field.when, this.values, this.context);
      }
    }
    return false;
  }

  getVisibleSections() {
    const visible = [];
    for (const sec of this.schema.sections) {
      if (!evaluateCondition(sec.when, this.values, this.context)) continue;
      const fields = sec.fields.filter(f => evaluateCondition(f.when, this.values, this.context));
      visible.push({ ...sec, fields });
    }
    return visible;
  }

  getVisibleFields() {
    return this.getVisibleSections().flatMap(sec => sec.fields);
  }

  getValue(fieldId) {
    return this.values[fieldId];
  }

  setValue(fieldId, value, { validate = false } = {}) {
    const field = this.getField(fieldId);
    if (!field || this.readOnly || field.readOnly || field.disabled) return false;
    this.values[fieldId] = cloneValue(value);
    this.touched.add(fieldId);
    delete this.asyncErrors[fieldId];

    // Keep workflow state synchronized with clean/dirty semantics when editing
    const dirty = this.isDirty();
    if (this.workflowState === "clean" && dirty) {
      this.workflowState = "dirty";
    } else if (this.workflowState === "dirty" && !dirty) {
      this.workflowState = "clean";
    } else if (["approved", "submitted"].includes(this.workflowState) && dirty) {
      this.workflowState = "dirty";
    }

    if (validate) {
      this.validateFieldById(fieldId);
    } else if (this.errors[fieldId]) {
      this.validateFieldById(fieldId);
    }
    return true;
  }

  setValues(patch = {}, options = {}) {
    let changed = false;
    for (const [key, val] of Object.entries(patch ?? {})) {
      if (this.setValue(key, val, options)) changed = true;
    }
    return changed;
  }

  toggleMultiSelectOption(fieldId, optionValue) {
    const field = this.getField(fieldId);
    if (!field || field.type !== "multiselect") return false;
    const current = Array.isArray(this.values[fieldId]) ? this.values[fieldId].slice() : [];
    const idx = current.findIndex(v => deepEqual(v, optionValue));
    if (idx >= 0) current.splice(idx, 1);
    else current.push(optionValue);
    return this.setValue(fieldId, current);
  }

  touchField(fieldId) {
    this.touched.add(fieldId);
  }

  isFieldDirty(fieldId) {
    return !deepEqual(this.initialValues[fieldId], this.values[fieldId]);
  }

  dirtyFields() {
    return computeDiff(this.initialValues, this.values, this.schema.fields).dirtyFields;
  }

  isDirty() {
    return this.dirtyFields().length > 0;
  }

  diff() {
    return computeDiff(this.initialValues, this.values, this.schema.fields).diff;
  }

  getFieldError(fieldId) {
    return this.errors[fieldId] || this.asyncErrors[fieldId] || "";
  }

  getAllErrors() {
    const merged = {};
    const visibleIds = new Set(this.getVisibleFields().map(f => f.id));
    for (const id of visibleIds) {
      const msg = this.getFieldError(id);
      if (msg) merged[id] = msg;
    }
    if (this.asyncErrors._form) merged._form = this.asyncErrors._form;
    return merged;
  }

  validateFieldById(fieldId) {
    const field = this.getField(fieldId);
    if (!field || !this.isFieldVisible(fieldId)) {
      delete this.errors[fieldId];
      return { valid: true, error: "", errors: [] };
    }
    const res = validateTypedField(field, this.values[fieldId], this.values);
    if (res.valid) delete this.errors[fieldId];
    else this.errors[fieldId] = res.error;
    return res;
  }

  /**
   * Synchronous validation across all currently visible fields.
   */
  validate() {
    const visibleFields = this.getVisibleFields();
    const visibleIds = new Set(visibleFields.map(f => f.id));

    // Drop stale errors on fields hidden by conditional rules
    for (const key of Object.keys(this.errors)) {
      if (!visibleIds.has(key)) delete this.errors[key];
    }

    const fieldErrors = {};
    for (const field of visibleFields) {
      const res = validateTypedField(field, this.values[field.id], this.values);
      if (!res.valid) {
        this.errors[field.id] = res.error;
        fieldErrors[field.id] = res.error;
      } else {
        delete this.errors[field.id];
      }
    }

    const valid = Object.keys(fieldErrors).length === 0;
    return { valid, errors: fieldErrors };
  }

  /**
   * Runs sync validation first, then awaits per-field and schema-level async validators.
   * Uses a monotonic sequence token so superseded async checks are discarded cleanly.
   */
  async validateAsync() {
    const seq = ++this._asyncValidationSeq;
    const syncRes = this.validate();
    this.asyncErrors = {};

    const visibleFields = this.getVisibleFields();
    const asyncTasks = [];

    for (const field of visibleFields) {
      if (!field.asyncValidate || syncRes.errors[field.id]) continue;
      const valueSnapshot = cloneValue(this.values[field.id]);
      const allSnapshot = cloneValue(this.values);
      asyncTasks.push(
        Promise.resolve()
          .then(() => field.asyncValidate(valueSnapshot, allSnapshot, field))
          .then(result => ({ fieldId: field.id, result }))
          .catch(err => ({ fieldId: field.id, result: err?.message || "Async validation failed." })),
      );
    }

    if (this.schema.asyncValidate) {
      const allSnapshot = cloneValue(this.values);
      asyncTasks.push(
        Promise.resolve()
          .then(() => this.schema.asyncValidate(allSnapshot))
          .then(result => ({ fieldId: "_schema", result }))
          .catch(err => ({ fieldId: "_schema", result: err?.message || "Form validation failed." })),
      );
    }

    if (asyncTasks.length === 0) {
      return { valid: syncRes.valid, errors: this.getAllErrors(), stale: false };
    }

    this.validating = true;
    try {
      const settled = await Promise.all(asyncTasks);
      if (seq !== this._asyncValidationSeq) {
        return { valid: false, errors: this.getAllErrors(), stale: true };
      }

      for (const entry of settled) {
        if (entry.fieldId === "_schema") {
          const r = entry.result;
          if (typeof r === "string" && r.length > 0) {
            this.asyncErrors._form = r;
          } else if (r && typeof r === "object") {
            for (const [k, msg] of Object.entries(r)) {
              if (typeof msg === "string" && msg.length > 0) this.asyncErrors[k] = msg;
            }
          }
        } else {
          const r = entry.result;
          if (typeof r === "string" && r.length > 0) {
            this.asyncErrors[entry.fieldId] = r;
          } else if (r === false) {
            this.asyncErrors[entry.fieldId] = "Validation failed.";
          }
        }
      }

      const merged = this.getAllErrors();
      return {
        valid: Object.keys(merged).length === 0,
        errors: merged,
        stale: false,
      };
    } finally {
      if (seq === this._asyncValidationSeq) {
        this.validating = false;
      }
    }
  }

  setWorkflowState(nextState, { force = false } = {}) {
    if (!WORKFLOW_STATES.includes(nextState)) return false;
    if (!force && !canTransitionWorkflow(this.workflowState, nextState)) return false;
    this.workflowState = nextState;
    return true;
  }

  saveDraft() {
    this.workflowState = "draft";
    return this.toSubmissionJson();
  }

  requestReview() {
    const res = this.validate();
    if (!res.valid) return { ok: false, errors: res.errors, workflowState: this.workflowState };
    this.workflowState = "review";
    return { ok: true, errors: {}, workflowState: this.workflowState, payload: this.toSubmissionJson() };
  }

  approve() {
    const res = this.validate();
    if (!res.valid) return { ok: false, errors: res.errors, workflowState: this.workflowState };
    this.workflowState = "approved";
    return { ok: true, errors: {}, workflowState: this.workflowState, payload: this.toSubmissionJson() };
  }

  submit(now = Date.now()) {
    const res = this.validate();
    if (!res.valid) {
      return { ok: false, errors: res.errors, workflowState: this.workflowState, payload: null };
    }
    this.workflowState = "submitted";
    this.submittedAt = new Date(now).toISOString();
    return {
      ok: true,
      errors: {},
      workflowState: this.workflowState,
      payload: this.toSubmissionJson(),
    };
  }

  async submitAsync(now = Date.now()) {
    const res = await this.validateAsync();
    if (res.stale || !res.valid) {
      return {
        ok: false,
        stale: Boolean(res.stale),
        errors: res.errors,
        workflowState: this.workflowState,
        payload: null,
      };
    }
    this.workflowState = "submitted";
    this.submittedAt = new Date(now).toISOString();
    return {
      ok: true,
      stale: false,
      errors: {},
      workflowState: this.workflowState,
      payload: this.toSubmissionJson(),
    };
  }

  reset() {
    this._asyncValidationSeq++;
    this.validating = false;
    for (const field of this.schema.fields) {
      this.values[field.id] = cloneValue(this.initialValues[field.id]);
    }
    this.errors = {};
    this.asyncErrors = {};
    this.touched.clear();
    this.workflowState = "clean";
    this.submittedAt = null;
    return this;
  }

  /**
   * Produces a clean, deterministic submission payload containing coerced typed values
   * for visible fields (or all fields when `includeHidden: true`), dirty metadata, and diff.
   */
  toSubmissionJson({ includeHidden = false } = {}) {
    const fields = includeHidden ? this.schema.fields : this.getVisibleFields();
    const typedValues = {};
    for (const field of fields) {
      const coerced = coerceFieldValue(field, this.values[field.id]);
      typedValues[field.id] = coerced.value;
    }
    const { dirtyFields, diff } = computeDiff(this.initialValues, this.values, fields);
    const errors = this.getAllErrors();

    return plainState({
      form_id: this.id,
      schema_id: this.schema.id,
      workflow_state: this.workflowState,
      valid: Object.keys(errors).length === 0,
      values: typedValues,
      dirty: dirtyFields.length > 0,
      dirty_fields: dirtyFields,
      diff,
      errors,
      submitted_at: this.submittedAt,
    });
  }

  focusNextField() {
    const vis = this.getVisibleFields().filter(f => !f.disabled);
    if (!vis.length) return null;
    const idx = vis.findIndex(f => f.id === this.focusedFieldId);
    const next = vis[(idx + 1) % vis.length];
    this.focusedFieldId = next.id;
    return next.id;
  }

  focusPrevField() {
    const vis = this.getVisibleFields().filter(f => !f.disabled);
    if (!vis.length) return null;
    const idx = vis.findIndex(f => f.id === this.focusedFieldId);
    const prev = idx <= 0 ? vis[vis.length - 1] : vis[idx - 1];
    this.focusedFieldId = prev.id;
    return prev.id;
  }

  setFocusedField(fieldId) {
    this.focusedFieldId = fieldId ?? null;
    return this.focusedFieldId;
  }

  handleKey(key) {
    const k = String(key ?? "");
    if (k === "ArrowDown" || k === "down") {
      return { handled: true, action: "focus_next", focusedFieldId: this.focusNextField() };
    }
    if (k === "ArrowUp" || k === "up") {
      return { handled: true, action: "focus_prev", focusedFieldId: this.focusPrevField() };
    }
    return { handled: false, action: null, focusedFieldId: this.focusedFieldId };
  }

  snapshot() {
    const visibleFields = this.getVisibleFields();
    const safeValues = {};
    for (const field of visibleFields) {
      if (field.secret) {
        const raw = this.values[field.id];
        safeValues[field.id] = { masked: true, length: String(raw ?? "").length };
      } else {
        safeValues[field.id] = this.values[field.id];
      }
    }
    const { dirtyFields } = computeDiff(this.initialValues, this.values, visibleFields);
    const errors = this.getAllErrors();

    return plainState({
      id: this.id,
      schema_id: this.schema.id,
      workflow_state: this.workflowState,
      read_only: this.readOnly,
      validating: this.validating,
      valid: Object.keys(errors).length === 0,
      dirty: dirtyFields.length > 0,
      dirty_fields: dirtyFields,
      visible_field_ids: visibleFields.map(f => f.id),
      focused_field_id: this.focusedFieldId,
      error_count: Object.keys(errors).length,
      errors,
      values: safeValues,
      submitted_at: this.submittedAt,
    });
  }
}
