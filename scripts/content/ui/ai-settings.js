// Settings › AI suggestions › Confidence thresholds: the Default threshold
// (`#lm-threshold`, saved as `lazymod_ai_threshold`) and one field per AI tag
// group (shared/ai-thresholds.js), saved as `lazymod_ai_group_thresholds`.
// An empty group field uses Default; its placeholder shows that value. New
// values apply to the next analysis as soon as they are valid, and are saved
// when the field is left (an invalid value is put back).
// The analysis is in ../ai-analysis.js; its results appear as the AI group in
// the tagger palette (palette-panel.js) and the Focus Mode palette.
import { AI_THRESHOLD_RANGE, LOG_PREFIX, STORAGE_KEYS } from "../../shared/constants.js";
import { loadData } from "../../shared/storage.js";
import {
  AI_TAG_GROUPS,
  describeThresholds,
  isValidThreshold,
  normalizeDefaultThreshold,
  normalizeGroupThresholds,
  resolveThresholds,
} from "../../shared/ai-thresholds.js";
import { initAiAnalysis, setThresholds } from "../ai-analysis.js";
import { el } from "./dom.js";
import { $ } from "./shell.js";
import { setConfigStatus } from "./status.js";

const format = (value) => value.toFixed(2);

function applyRange(input) {
  input.min = format(AI_THRESHOLD_RANGE.min);
  input.max = format(AI_THRESHOLD_RANGE.max);
  input.step = "0.01";
}

/** The field's value as a threshold, null for an empty optional field, or undefined when invalid. */
function readThreshold(input, optional) {
  if (input.value.trim() === "") return optional ? null : undefined;
  const value = Math.round(Number(input.value) * 100) / 100;
  return input.validity.valid && isValidThreshold(value) ? value : undefined;
}

function groupRow(group) {
  const id = `lm-threshold-${group.id}`;
  const input = el("input", {
    className: "lazymod-input lazymod-threshold-input",
    id,
    dataset: { thresholdGroup: group.id },
    attrs: { type: "number", inputmode: "decimal", "aria-label": `${group.label} tag threshold` },
  });
  applyRange(input);
  const label = el("label", { className: "lazymod-threshold-label", attrs: { for: id } }, [
    el("strong", { text: group.label }),
    el("span", { className: "lazymod-settings-subtle", text: group.hint }),
  ]);
  return { input, nodes: [label, input] };
}

export async function initAiSettings() {
  const defaultInput = $("#lm-threshold");
  const grid = $("#lm-threshold-groups");
  const summary = $("#lm-threshold-summary");
  applyRange(defaultInput);

  const [savedDefault, savedGroups] = await Promise.all([loadData(STORAGE_KEYS.aiThreshold, undefined), loadData(STORAGE_KEYS.aiGroupThresholds, undefined)]);
  let defaultThreshold = normalizeDefaultThreshold(Number(savedDefault));
  if (savedDefault !== undefined && defaultThreshold !== Number(savedDefault)) console.warn(`${LOG_PREFIX} Saved AI threshold is invalid; using the default value.`);
  let groupThresholds = normalizeGroupThresholds(savedGroups);

  const rows = AI_TAG_GROUPS.map((group) => ({ group, ...groupRow(group) }));
  grid.append(...rows.flatMap((row) => row.nodes));

  function render() {
    defaultInput.value = format(defaultThreshold);
    rows.forEach(({ group, input }) => {
      const own = groupThresholds[group.id];
      input.value = own === undefined ? "" : format(own);
    });
    apply();
  }

  function renderSummary() {
    summary.textContent = `Next analysis: ${describeThresholds(resolveThresholds(defaultThreshold, groupThresholds))}`;
  }

  function apply() {
    setThresholds({ defaultThreshold, groupThresholds });
    rows.forEach(({ input }) => {
      input.placeholder = format(defaultThreshold);
      input.title = `Leave empty to use Default (${format(defaultThreshold)}).`;
    });
    renderSummary();
  }

  async function save(values, label) {
    try {
      await chrome.storage.local.set(values);
    } catch (error) {
      console.error(`${LOG_PREFIX} Could not save the ${label}.`, error);
      setConfigStatus(`Could not save the ${label}: ${error.message}`, "error");
    }
  }

  // Default: applied while typing, saved (or put back) when the field is left.
  defaultInput.addEventListener("input", () => {
    const value = readThreshold(defaultInput, false);
    if (value === undefined) return;
    defaultThreshold = value;
    apply();
  });
  defaultInput.addEventListener("change", () => {
    const value = readThreshold(defaultInput, false);
    if (value !== undefined) defaultThreshold = value;
    defaultInput.value = format(defaultThreshold);
    apply();
    save({ [STORAGE_KEYS.aiThreshold]: defaultThreshold }, "AI threshold");
  });

  // Groups: a value of their own, or empty for Default.
  rows.forEach(({ group, input }) => {
    const setOwn = (value) => {
      const next = { ...groupThresholds };
      if (value === null) delete next[group.id];
      else next[group.id] = value;
      groupThresholds = next;
    };
    input.addEventListener("input", () => {
      const value = readThreshold(input, true);
      if (value === undefined) return;
      setOwn(value);
      apply();
    });
    input.addEventListener("change", () => {
      const value = readThreshold(input, true);
      if (value !== undefined) setOwn(value);
      const own = groupThresholds[group.id];
      input.value = own === undefined ? "" : format(own);
      apply();
      save({ [STORAGE_KEYS.aiGroupThresholds]: groupThresholds }, `${group.label} threshold`);
    });
  });

  render();
  initAiAnalysis({ defaultThreshold, groupThresholds });
}
