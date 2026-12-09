/**
 * Pure form, option-filtering, keyboard-navigation, and validation helpers.
 * Zero host or GPUI imports so they run directly in Node tests and Herdr mods.
 */

export function isOptionDisabled(option) {
  return option == null || Boolean(option.disabled) || Boolean(option.divider);
}

/**
 * Normalizes a string, number, or option object into a uniform descriptor
 * while preserving any custom properties on the original object.
 */
export function normalizeOption(option) {
  if (option == null) return { value: "", label: "", disabled: true };
  if (typeof option === "string" || typeof option === "number") {
    const str = String(option);
    return { value: option, label: str };
  }
  if (option.divider) return { ...option, divider: true };
  const value = option.value !== undefined ? option.value : (option.id !== undefined ? option.id : option.label ?? "");
  const label = option.label !== undefined ? String(option.label) : String(value ?? "");
  return { ...option, value, label };
}

/**
 * Filters an option list by case-insensitive substring match against label,
 * value/id, description, group, and keywords.
 */
export function filterOptions(options, query) {
  if (!Array.isArray(options) || options.length === 0) return [];
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return options.slice();
  return options.filter(option => {
    if (option == null) return false;
    if (typeof option === "object" && option.divider) return false;
    if (typeof option === "string" || typeof option === "number") {
      return String(option).toLowerCase().includes(q);
    }
    const fields = [
      option.label,
      option.value,
      option.id,
      option.description,
      option.group,
    ];
    if (Array.isArray(option.keywords)) {
      for (const kw of option.keywords) fields.push(kw);
    } else if (typeof option.keywords === "string") {
      fields.push(option.keywords);
    }
    return fields.some(field => field != null && String(field).toLowerCase().includes(q));
  });
}

/**
 * Returns the index of the first enabled (non-disabled, non-divider) option,
 * or -1 if none are enabled.
 */
export function firstEnabledIndex(options) {
  if (!Array.isArray(options) || options.length === 0) return -1;
  for (let i = 0; i < options.length; i++) {
    if (!isOptionDisabled(options[i])) return i;
  }
  return -1;
}

/**
 * Returns the index of the last enabled (non-disabled, non-divider) option,
 * or -1 if none are enabled.
 */
export function lastEnabledIndex(options) {
  if (!Array.isArray(options) || options.length === 0) return -1;
  for (let i = options.length - 1; i >= 0; i--) {
    if (!isOptionDisabled(options[i])) return i;
  }
  return -1;
}

/**
 * Advances from `current` by `delta` across enabled options with wrap-around.
 * Skips disabled and divider entries. Returns -1 if no options are enabled.
 */
export function nextEnabledIndex(options, current, delta = 1) {
  if (!Array.isArray(options) || options.length === 0) return -1;
  const enabled = [];
  for (let i = 0; i < options.length; i++) {
    if (!isOptionDisabled(options[i])) enabled.push(i);
  }
  if (enabled.length === 0) return -1;

  const numDelta = Number.isFinite(delta) ? Math.trunc(delta) : 1;
  if (numDelta === 0) {
    return enabled.includes(current) ? current : enabled[0];
  }

  const dir = numDelta > 0 ? 1 : -1;
  const steps = Math.abs(numDelta);
  const len = enabled.length;

  const validCurrent = typeof current === "number" && Number.isFinite(current) && current >= 0 && current < options.length;
  if (!validCurrent) {
    const offset = (steps - 1) % len;
    return dir > 0 ? enabled[offset] : enabled[len - 1 - offset];
  }

  const pos = enabled.indexOf(current);
  if (pos !== -1) {
    const nextPos = (((pos + dir * steps) % len) + len) % len;
    return enabled[nextPos];
  }

  // `current` is in range but points to a disabled/divider item:
  // move 1 step onto the nearest enabled item in `dir`, then apply remaining steps.
  let anchorPos;
  if (dir > 0) {
    anchorPos = enabled.findIndex(i => i > current);
    if (anchorPos === -1) anchorPos = 0;
  } else {
    anchorPos = -1;
    for (let i = len - 1; i >= 0; i--) {
      if (enabled[i] < current) { anchorPos = i; break; }
    }
    if (anchorPos === -1) anchorPos = len - 1;
  }
  const finalPos = (((anchorPos + dir * (steps - 1)) % len) + len) % len;
  return enabled[finalPos];
}

function isEmptyValue(value) {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "boolean") return value === false;
  return false;
}

function unwrapRule(rule) {
  if (rule !== null && typeof rule === "object" && !(rule instanceof RegExp) && !Array.isArray(rule) && "value" in rule) {
    return { value: rule.value, message: rule.message };
  }
  return { value: rule, message: null };
}

/**
 * Validates a single field value against a declarative rule object or validator
 * function(s). Returns `{ valid: boolean, error: string, errors: string[] }`.
 */
export function validateField(value, rules) {
  const errors = [];
  if (!rules) return { valid: true, error: "", errors };

  if (typeof rules === "function") {
    const res = rules(value);
    if (typeof res === "string" && res.length > 0) errors.push(res);
    else if (res === false) errors.push("Invalid value.");
    return { valid: errors.length === 0, error: errors[0] ?? "", errors };
  }

  if (Array.isArray(rules)) {
    for (const rule of rules) {
      const result = validateField(value, rule);
      for (const msg of result.errors) errors.push(msg);
    }
    return { valid: errors.length === 0, error: errors[0] ?? "", errors };
  }

  const empty = isEmptyValue(value);

  if (rules.required) {
    if (empty) {
      const msg = typeof rules.required === "string" ? rules.required : "This field is required.";
      errors.push(msg);
      // Short-circuit secondary format/length checks when a required value is missing.
      return { valid: false, error: errors[0], errors };
    }
  }

  // Skip optional format/length/range checks when the value is empty.
  if (empty) {
    if (typeof rules.validate === "function" || typeof rules.custom === "function") {
      const fn = rules.validate ?? rules.custom;
      const res = fn(value);
      if (typeof res === "string" && res.length > 0) errors.push(res);
      else if (res === false) errors.push("Invalid value.");
    }
    return { valid: errors.length === 0, error: errors[0] ?? "", errors };
  }

  if (rules.minLength !== undefined && rules.minLength !== null) {
    const { value: minLen, message } = unwrapRule(rules.minLength);
    const len = Array.isArray(value) ? value.length : String(value).length;
    if (len < minLen) errors.push(message || `Must be at least ${minLen} characters.`);
  }

  if (rules.maxLength !== undefined && rules.maxLength !== null) {
    const { value: maxLen, message } = unwrapRule(rules.maxLength);
    const len = Array.isArray(value) ? value.length : String(value).length;
    if (len > maxLen) errors.push(message || `Must be at most ${maxLen} characters.`);
  }

  if (rules.min !== undefined && rules.min !== null) {
    const { value: minVal, message } = unwrapRule(rules.min);
    const num = Number(value);
    if (!Number.isFinite(num) || num < minVal) errors.push(message || `Must be at least ${minVal}.`);
  }

  if (rules.max !== undefined && rules.max !== null) {
    const { value: maxVal, message } = unwrapRule(rules.max);
    const num = Number(value);
    if (!Number.isFinite(num) || num > maxVal) errors.push(message || `Must be at most ${maxVal}.`);
  }

  if (rules.pattern !== undefined && rules.pattern !== null) {
    const { value: pat, message } = unwrapRule(rules.pattern);
    const regex = pat instanceof RegExp ? pat : new RegExp(String(pat));
    if (!regex.test(String(value))) errors.push(message || "Invalid format.");
  }

  if (rules.oneOf !== undefined && rules.oneOf !== null) {
    const { value: allowed, message } = unwrapRule(rules.oneOf);
    if (Array.isArray(allowed) && !allowed.includes(value)) {
      errors.push(message || "Invalid selection.");
    }
  }

  const customFn = rules.validate ?? rules.custom;
  if (typeof customFn === "function") {
    const res = customFn(value);
    if (typeof res === "string" && res.length > 0) errors.push(res);
    else if (res === false) errors.push("Invalid value.");
  }

  return { valid: errors.length === 0, error: errors[0] ?? "", errors };
}
