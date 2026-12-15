import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  filterOptions,
  nextEnabledIndex,
  firstEnabledIndex,
  lastEnabledIndex,
  validateField,
  normalizeOption,
  isOptionDisabled,
} from "../ui/forms-model.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("filterOptions returns a shallow copy when query is empty or whitespace", () => {
  const options = [
    { value: "a", label: "Alpha" },
    { divider: true },
    { value: "b", label: "Beta" },
  ];
  const resEmpty = filterOptions(options, "");
  assert.deepEqual(resEmpty, options);
  assert.notEqual(resEmpty, options);
  assert.deepEqual(filterOptions(options, "   "), options);
  assert.deepEqual(filterOptions(options, null), options);
  assert.deepEqual(filterOptions(null, "a"), []);
});

test("filterOptions matches label, value, id, description, group, keywords, and omits dividers", () => {
  const options = [
    { value: "prod", label: "Production", description: "Live cluster", group: "Env", keywords: ["live", "k8s"] },
    { divider: true },
    { id: "stg", label: "Staging", description: "Pre-release", keywords: "qa sandbox" },
    { value: "dev", label: "Development", disabled: true },
    "Localhost",
  ];

  assert.deepEqual(filterOptions(options, "PROD").map(o => o.value), ["prod"]);
  assert.deepEqual(filterOptions(options, "k8s").map(o => o.value), ["prod"]);
  assert.deepEqual(filterOptions(options, "sandbox").map(o => o.id), ["stg"]);
  assert.deepEqual(filterOptions(options, "env").map(o => o.value), ["prod"]);
  assert.deepEqual(filterOptions(options, "pre-rel").map(o => o.id), ["stg"]);
  assert.deepEqual(filterOptions(options, "local"), ["Localhost"]);
  assert.deepEqual(filterOptions(options, "nonexistent"), []);
});

test("firstEnabledIndex and lastEnabledIndex skip disabled items and dividers", () => {
  const mixed = [
    { value: "a", label: "A", disabled: true },
    { divider: true },
    { value: "b", label: "B" },
    { value: "c", label: "C", disabled: true },
    { value: "d", label: "D" },
    { divider: true },
  ];
  assert.equal(firstEnabledIndex(mixed), 2);
  assert.equal(lastEnabledIndex(mixed), 4);

  const single = [{ divider: true }, { value: "only", label: "Only" }, { value: "x", disabled: true }];
  assert.equal(firstEnabledIndex(single), 1);
  assert.equal(lastEnabledIndex(single), 1);

  assert.equal(firstEnabledIndex([]), -1);
  assert.equal(lastEnabledIndex([]), -1);
  assert.equal(firstEnabledIndex([{ disabled: true }, { divider: true }]), -1);
  assert.equal(lastEnabledIndex([{ disabled: true }, { divider: true }]), -1);
});

test("nextEnabledIndex steps forward/backward with wrap-around and skips disabled/dividers", () => {
  const options = [
    { value: "0", label: "Zero" },
    { value: "1", label: "One", disabled: true },
    { divider: true },
    { value: "3", label: "Three" },
    { value: "4", label: "Four" },
    { value: "5", label: "Five", disabled: true },
  ];

  // Forward stepping and wrap-around
  assert.equal(nextEnabledIndex(options, 0, 1), 3);
  assert.equal(nextEnabledIndex(options, 3, 1), 4);
  assert.equal(nextEnabledIndex(options, 4, 1), 0);

  // Backward stepping and wrap-around
  assert.equal(nextEnabledIndex(options, 0, -1), 4);
  assert.equal(nextEnabledIndex(options, 4, -1), 3);
  assert.equal(nextEnabledIndex(options, 3, -1), 0);

  // Multi-step deltas
  assert.equal(nextEnabledIndex(options, 0, 2), 4);
  assert.equal(nextEnabledIndex(options, 0, -2), 3);

  // Out-of-bounds / initial (-1)
  assert.equal(nextEnabledIndex(options, -1, 1), 0);
  assert.equal(nextEnabledIndex(options, -1, -1), 4);
  assert.equal(nextEnabledIndex(options, 99, 1), 0);

  // Starting on a disabled or divider index
  assert.equal(nextEnabledIndex(options, 1, 1), 3);
  assert.equal(nextEnabledIndex(options, 1, -1), 0);
  assert.equal(nextEnabledIndex(options, 5, 1), 0);
  assert.equal(nextEnabledIndex(options, 5, -1), 4);

  // Delta 0 stays on enabled current or falls back to first enabled
  assert.equal(nextEnabledIndex(options, 3, 0), 3);
  assert.equal(nextEnabledIndex(options, 1, 0), 0);

  // Edge cases: empty, all disabled, single enabled
  assert.equal(nextEnabledIndex([], 0, 1), -1);
  assert.equal(nextEnabledIndex([{ disabled: true }, { divider: true }], 0, 1), -1);
  const single = [{ disabled: true }, { value: "ok", label: "OK" }];
  assert.equal(nextEnabledIndex(single, 1, 1), 1);
  assert.equal(nextEnabledIndex(single, 1, -1), 1);
});

test("validateField handles required, optional empty values, length, range, pattern, oneOf, and custom rules", () => {
  // No rules
  assert.deepEqual(validateField("", null), { valid: true, error: "", errors: [] });

  // Required checks
  assert.equal(validateField("", { required: true }).valid, false);
  assert.equal(validateField("   ", { required: "Name is required" }).error, "Name is required");
  assert.equal(validateField(null, { required: true }).valid, false);
  assert.equal(validateField([], { required: true }).valid, false);
  assert.equal(validateField(false, { required: true }).valid, false);
  assert.equal(validateField(0, { required: true }).valid, true);
  assert.equal(validateField("ok", { required: true }).valid, true);
  assert.equal(validateField(true, { required: true }).valid, true);

  // Optional empty value skips secondary checks
  assert.equal(validateField("", { minLength: 5, pattern: /^[a-z]+$/ }).valid, true);

  // minLength / maxLength
  assert.equal(validateField("ab", { minLength: 3 }).valid, false);
  assert.equal(validateField("ab", { minLength: { value: 3, message: "Too short" } }).error, "Too short");
  assert.equal(validateField("abcd", { minLength: 3, maxLength: 5 }).valid, true);
  assert.equal(validateField("abcdef", { maxLength: 5 }).valid, false);

  // min / max
  assert.equal(validateField(5, { min: 10 }).valid, false);
  assert.equal(validateField("12", { min: 10, max: 20 }).valid, true);
  assert.equal(validateField(25, { max: { value: 20, message: "Max 20" } }).error, "Max 20");
  assert.equal(validateField("not-a-num", { min: 0 }).valid, false);

  // pattern & oneOf
  assert.equal(validateField("abc-123", { pattern: /^[a-z]+-\d+$/ }).valid, true);
  assert.equal(validateField("ABC", { pattern: { value: /^[a-z]+$/, message: "Lowercase only" } }).error, "Lowercase only");
  assert.equal(validateField("stg", { oneOf: ["dev", "stg", "prod"] }).valid, true);
  assert.equal(validateField("qa", { oneOf: ["dev", "stg", "prod"] }).valid, false);

  // custom / validate & arrays of rules
  assert.equal(validateField("admin", { validate: v => (v === "admin" ? "Reserved name" : null) }).error, "Reserved name");
  assert.equal(validateField("user", v => (v.length >= 3 ? true : "Short")).valid, true);
  assert.equal(validateField("x", [v => (v.length >= 3 ? null : "Short"), v => (v === "ok" ? null : "Not ok")]).errors.length, 2);

  // Multiple failing rules in one object
  const multi = validateField("A", { minLength: 3, pattern: /^\d+$/ });
  assert.equal(multi.valid, false);
  assert.equal(multi.errors.length, 2);
  assert.equal(multi.error, multi.errors[0]);
});

test("normalizeOption and isOptionDisabled handle strings, id/value objects, and dividers", () => {
  assert.deepEqual(normalizeOption("Fast"), { value: "Fast", label: "Fast" });
  assert.deepEqual(normalizeOption({ id: "k", label: "Key" }), { id: "k", value: "k", label: "Key" });
  assert.equal(isOptionDisabled({ divider: true }), true);
  assert.equal(isOptionDisabled({ value: "x", disabled: true }), true);
  assert.equal(isOptionDisabled({ value: "x" }), false);
});

test("forms.js declares all required named exports and stays inside mod import sandbox", () => {
  const formsSrc = fs.readFileSync(path.join(__dirname, "../ui/forms.js"), "utf8");
  const requiredExports = [
    "FormField",
    "StyledInput",
    "StyledTextarea",
    "StyledCheckbox",
    "StyledSwitch",
    "StyledRadioGroup",
    "SegmentedControl",
    "SelectController",
    "ComboboxController",
    "DropdownMenuController",
    "FilterBarController",
    "openConfirmDialog",
    "openDrawer",
  ];
  for (const name of requiredExports) {
    assert.match(
      formsSrc,
      new RegExp(`export\\s+(?:function|class|const)\\s+${name}\\b`),
      `Expected named export ${name} in ui/forms.js`,
    );
  }
  assert.doesNotMatch(formsSrc, /from\s+["']\.\.\//, "ui/forms.js must not import outside mod directory");
});
