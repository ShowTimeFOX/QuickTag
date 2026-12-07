// AI confidence thresholds per tag group and the Settings layout, shared by
// chrome.mjs and firefox.mjs:
// - Settings is split into sections with labeled groups; every control and
//   editor button is still there; the threshold rows line up; no overflow.
// - Default, General, and Character fields: defaults (General empty = Default,
//   Character 0.85), saving, invalid values put back, an emptied group
//   following Default, and the summary of what the next analysis uses.
// - An image analysis sends each group's threshold to ComfyUI (the mock
//   filters scored tags by group like WD14), and the tagger and Focus Mode
//   show the same suggestions.
// - Saved settings from before groups existed (only the Default threshold)
//   and invalid group values fall back cleanly; the shared helpers validate.
// Restores both threshold keys and takes the mock ComfyUI offline again.
import { comfyState } from "./pages.mjs";
import { ROOT, READY, waitFor } from "./checks.mjs";

const KEYS = { default: "lazymod_ai_threshold", groups: "lazymod_ai_group_thresholds" };
const STORED = `chrome.storage.local.get(${JSON.stringify(Object.values(KEYS))})`;
const restore = (snapshot) => `(async () => {
  const snapshot = ${JSON.stringify(snapshot)};
  const missing = ${JSON.stringify(Object.values(KEYS))}.filter((key) => !(key in snapshot));
  if (missing.length) await chrome.storage.local.remove(missing);
  await chrome.storage.local.set(snapshot);
  return true;
})()`;
const store = (values, remove = []) => `(async () => { if (${JSON.stringify(remove)}.length) await chrome.storage.local.remove(${JSON.stringify(remove)}); await chrome.storage.local.set(${JSON.stringify(values)}); return true; })()`;

const SHOW_SETTINGS = `(() => {
  const root = ${ROOT};
  if (root.querySelector("#lazymod-window").hidden) root.querySelector("#lm-show-tagger").click();
  root.querySelector("#lm-tab-btn-sites").click();
  return true;
})()`;
const SHOW_TAGGING = `(() => { ${ROOT}.querySelector("#lm-tab-btn-main").click(); return true; })()`;

// Every control that must stay reachable, and the section it belongs to.
const EXPECTED_CONTROLS = {
  profile: ["lm-settings-profile", "lm-settings-pattern", "lm-settings-matches", "lm-tag-separator", "lm-add-profile-scope", "lm-add-current-site", "lm-edit-site-configs"],
  ai: ["lm-threshold", "lm-threshold-general", "lm-threshold-character", "lm-threshold-summary", "lm-video-interval", "lm-video-interval-unit", "lm-blacklist-count", "lm-edit-blacklist"],
  appearance: ["lm-theme-select", "lm-scale-slider", "lm-reduce-effects"],
  window: ["lm-dock-position", "lm-dock-btn", "lm-ghost-shortcut", "lm-ghost-hold", "lm-ghost-scroll"],
  focus: ["lm-focus-open", "lm-focus-toggle-shortcut", "lm-focus-close-shortcut", "lm-focus-strict", "lm-focus-reset-shortcuts", "lm-focus-scale", "lm-focus-scale-window", "lm-focus-edit-layout"],
  configuration: ["lm-export-config", "lm-import-config", "lm-reset-config", "lm-config-status"],
};
const EXPECTED_SECTIONS = [
  ["profile", "Current page profile", ["Page elements", "Profiles"]],
  ["ai", "AI suggestions", ["Confidence thresholds", "Video", "AI tag blacklist"]],
  ["appearance", "Appearance", []],
  ["window", "Window & controls", ["Window", "Ghost mode", "Pack selector"]],
  ["focus", "Focus Mode", ["Shortcuts", "Workspace"]],
  ["configuration", "Configuration", []],
];

const LAYOUT = `(() => {
  const root = ${ROOT};
  const view = root.querySelector("#lm-view-sites");
  const sections = [...view.children].filter((child) => child.classList.contains("lazymod-section"));
  const controls = ${JSON.stringify(EXPECTED_CONTROLS)};
  const misplaced = Object.entries(controls).flatMap(([section, ids]) =>
    ids.filter((id) => root.getElementById(id)?.closest("[data-settings-section]")?.dataset.settingsSection !== section).map((id) => section + ":" + id),
  );
  const grid = root.querySelector("#lm-threshold-groups");
  const rows = [...grid.querySelectorAll("label")].map((label) => {
    const input = root.getElementById(label.htmlFor);
    const labelBox = label.getBoundingClientRect();
    const inputBox = input.getBoundingClientRect();
    return {
      name: label.querySelector("strong").textContent,
      inputLeft: Math.round(inputBox.left),
      inputWidth: Math.round(inputBox.width),
      labelRight: labelBox.right,
      centered: Math.abs(labelBox.top + labelBox.height / 2 - (inputBox.top + inputBox.height / 2)) <= 12,
    };
  });
  return {
    sections: sections.map((section) => ({
      id: section.dataset.settingsSection,
      title: section.querySelector(".lazymod-title").textContent.trim(),
      groups: [...section.querySelectorAll(".lazymod-settings-group-label")].map((label) => label.textContent.trim()),
    })),
    misplaced,
    rows,
    scopes: [...root.querySelectorAll("#lm-add-profile-scope option")].map((option) => option.textContent),
    overflow: view.scrollWidth > view.clientWidth + 1,
  };
})()`;

const THRESHOLDS = `(() => {
  const root = ${ROOT};
  const field = (id) => ({ value: root.getElementById(id).value, placeholder: root.getElementById(id).placeholder });
  return {
    default: root.getElementById("lm-threshold").value,
    general: field("lm-threshold-general"),
    character: field("lm-threshold-character"),
    summary: root.getElementById("lm-threshold-summary").textContent,
  };
})()`;
/** Types `value` into the field and leaves it (input, then change), like a user. */
const enter = (id, value) => `(() => {
  const input = ${ROOT}.getElementById(${JSON.stringify(id)});
  input.focus();
  input.value = ${JSON.stringify(value)};
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  input.blur();
  return true;
})()`;

const AI_STATE = `(() => {
  const root = ${ROOT};
  const focus = root.querySelector("#lm-focus-root");
  return {
    busy: root.querySelector("#lm-fetch-ai").getAttribute("aria-busy") === "true",
    text: root.querySelector("#lm-user-chips")?.textContent || "",
    chips: [...root.querySelectorAll("#lm-user-chips .lazymod-chip")].map((chip) => chip.dataset.tag),
    focusChips: focus && !focus.hidden ? [...focus.querySelectorAll(".lm-focus-palette-panel .lazymod-chip")].map((chip) => chip.dataset.tag) : null,
  };
})()`;
const PRESS_ESCAPE = `(() => { ${ROOT}.querySelector("#lm-focus-root").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true, composed: true })); return true; })()`;

const HELPERS = `import(chrome.runtime.getURL("scripts/shared/ai-thresholds.js")).then((t) => ({
  groups: t.AI_TAG_GROUPS.map((group) => group.id + ":" + group.node),
  resolvedDefault: t.resolveThresholds(0.35, t.normalizeGroupThresholds(undefined)),
  resolvedEmpty: t.resolveThresholds(0.4, t.normalizeGroupThresholds({})),
  resolvedInvalid: t.resolveThresholds(0.4, t.normalizeGroupThresholds({ general: 5, rating: 0.5 })),
  valid: [t.isValidGroupThresholds({ general: 0.5 }), t.isValidGroupThresholds({}), t.isValidGroupThresholds({ character: 0.95 })],
  invalid: [t.isValidGroupThresholds({ general: 1.2 }), t.isValidGroupThresholds({ rating: 0.5 }), t.isValidGroupThresholds([]), t.isValidGroupThresholds({ general: "0.5" }), t.isValidThreshold(0.05), t.isValidThreshold(0.333)],
  described: t.describeThresholds({ general: 0.5, character: 0.4 }),
}))`;

// Scored mock tags, filtered per group by the mock like WD14.
const SCORED = [
  { tag: "general_high", group: "general", score: 0.9 },
  { tag: "general_mid", group: "general", score: 0.45 },
  { tag: "character_high", group: "character", score: 0.9 },
  { tag: "character_mid", group: "character", score: 0.45 },
];

async function openSettings({ open, evaluate, origin }) {
  const page = await open(`${origin}/plain?thresholds=${Date.now()}`);
  await waitFor(evaluate, page, READY, Boolean, 10000);
  await evaluate(page, SHOW_SETTINGS);
  return page;
}

export async function runAiThresholdChecks(adapters) {
  const { evaluate, check, extensionPage } = adapters;
  const snapshot = await evaluate(extensionPage, STORED);
  try {
    await evaluate(extensionPage, store({}, Object.values(KEYS)));
    const page = await openSettings(adapters);

    // --- Settings layout ---
    const layout = await evaluate(page, LAYOUT);
    const sectionsMatch = EXPECTED_SECTIONS.every(([id, title, groups], index) => {
      const section = layout.sections[index];
      return section?.id === id && section.title === title && section.groups.join("|") === groups.join("|");
    });
    const [firstRow] = layout.rows;
    check(
      "Settings: sections in order (Current page profile, AI suggestions, Appearance, Window & controls, Focus Mode, Configuration) with labeled groups; every control in its section; profile scopes kept; no overflow",
      layout.sections.length === EXPECTED_SECTIONS.length && sectionsMatch && layout.misplaced.length === 0 && layout.scopes.some((text) => /Whole site/.test(text)) && !layout.overflow,
      { sections: layout.sections, misplaced: layout.misplaced, scopes: layout.scopes },
    );
    check(
      "Settings: threshold rows Default, General, Character line up (same field position and width, labels left of the fields)",
      layout.rows.map((row) => row.name).join("|") === "Default|General|Character" &&
        layout.rows.every((row) => row.inputLeft === firstRow.inputLeft && row.inputWidth === firstRow.inputWidth && row.labelRight <= row.inputLeft && row.centered),
      layout.rows,
    );

    // --- Fields: defaults, saving, invalid values, Default fallback ---
    const initial = await evaluate(page, THRESHOLDS);
    await evaluate(page, enter("lm-threshold-general", "0.5"));
    const afterGeneral = await waitFor(evaluate, extensionPage, STORED, (stored) => stored[KEYS.groups]?.general === 0.5, 3000);
    await evaluate(page, enter("lm-threshold-character", "1.5"));
    const afterInvalid = await evaluate(page, THRESHOLDS);
    const storedAfterInvalid = await evaluate(extensionPage, STORED);
    await evaluate(page, enter("lm-threshold-character", ""));
    const afterClear = await waitFor(evaluate, extensionPage, STORED, (stored) => stored[KEYS.groups] && !("character" in stored[KEYS.groups]), 3000);
    await evaluate(page, enter("lm-threshold", "0.4"));
    const afterDefault = await waitFor(evaluate, extensionPage, STORED, (stored) => stored[KEYS.default] === 0.4, 3000);
    const shown = await evaluate(page, THRESHOLDS);
    check(
      "AI thresholds: Default 0.35, General empty (uses Default), Character 0.85 at first; a group value is saved, an out-of-range one is put back, an emptied group follows Default",
      initial.default === "0.35" &&
        initial.general.value === "" &&
        initial.general.placeholder === "0.35" &&
        initial.character.value === "0.85" &&
        initial.summary === "Next analysis: General 0.35 · Character 0.85" &&
        JSON.stringify(afterGeneral?.[KEYS.groups]) === JSON.stringify({ character: 0.85, general: 0.5 }) &&
        afterInvalid.character.value === "0.85" &&
        JSON.stringify(storedAfterInvalid[KEYS.groups]) === JSON.stringify({ character: 0.85, general: 0.5 }) &&
        JSON.stringify(afterClear?.[KEYS.groups]) === JSON.stringify({ general: 0.5 }) &&
        afterDefault?.[KEYS.default] === 0.4 &&
        shown.character.value === "" &&
        shown.character.placeholder === "0.40" &&
        shown.summary === "Next analysis: General 0.50 · Character 0.40",
      { initial, afterGeneral, afterInvalid, afterClear, afterDefault, shown },
    );

    // --- Analysis: each group's threshold reaches ComfyUI; tagger and Focus Mode agree ---
    comfyState.online = true;
    comfyState.scoredTags = SCORED;
    const promptsBefore = comfyState.prompts.length;
    await evaluate(page, SHOW_TAGGING);
    await evaluate(page, `(() => { ${ROOT}.querySelector("#lm-fetch-ai").click(); return true; })()`);
    const analyzed = await waitFor(evaluate, page, AI_STATE, (state) => !state.busy && (state.chips.some((tag) => tag.endsWith("_high")) || /failed/i.test(state.text)), 20000);
    const prompt = comfyState.prompts[promptsBefore];
    await evaluate(page, `(() => { ${ROOT}.querySelector("#lm-focus-header").click(); return true; })()`);
    await waitFor(evaluate, page, `Boolean(${ROOT}.querySelector("#lm-focus-root .lm-focus-palette-panel .lazymod-ai-tab"))`, Boolean, 5000);
    await evaluate(page, `(() => { ${ROOT}.querySelector("#lm-focus-root .lm-focus-palette-panel .lazymod-ai-tab").click(); return true; })()`);
    const inFocus = await waitFor(evaluate, page, AI_STATE, (state) => state.focusChips?.length > 0, 5000);
    await evaluate(page, PRESS_ESCAPE);
    const expected = ["general_high", "character_high", "character_mid"];
    const suggested = (tags) => (tags || []).filter((tag) => SCORED.some((entry) => entry.tag === tag));
    check(
      "AI thresholds: analysis sends General 0.50 and Character 0.40 to ComfyUI; the tagger and Focus Mode show the same tags above each group's threshold",
      comfyState.prompts.length === promptsBefore + 1 &&
        prompt?.threshold === 0.5 &&
        prompt?.character_threshold === 0.4 &&
        suggested(analyzed.chips).join("|") === expected.join("|") &&
        suggested(inFocus?.focusChips).join("|") === expected.join("|"),
      { prompt, chips: analyzed.chips, focusChips: inFocus?.focusChips, text: analyzed.text },
    );

    // --- Saved settings from before groups existed, and invalid group values ---
    await evaluate(extensionPage, store({ [KEYS.default]: 0.3 }, [KEYS.groups]));
    const legacyPage = await openSettings(adapters);
    const legacy = await evaluate(legacyPage, THRESHOLDS);
    await evaluate(extensionPage, store({ [KEYS.groups]: { general: 5, rating: 0.5 } }));
    const brokenPage = await openSettings(adapters);
    const broken = await evaluate(brokenPage, THRESHOLDS);
    check(
      "AI thresholds: an older setup (only the single threshold) keeps it as Default with Character 0.85; invalid saved group values fall back to Default",
      legacy.default === "0.30" &&
        legacy.general.value === "" &&
        legacy.character.value === "0.85" &&
        legacy.summary === "Next analysis: General 0.30 · Character 0.85" &&
        broken.general.value === "" &&
        broken.character.value === "" &&
        broken.summary === "Next analysis: General 0.30 · Character 0.30",
      { legacy, broken },
    );

    const helpers = await evaluate(extensionPage, HELPERS);
    check(
      "AI thresholds: shared helpers map groups to the WD14 inputs, resolve the fallback, and validate saved values (used by the backup import)",
      helpers.groups.join() === "general:threshold,character:character_threshold" &&
        JSON.stringify(helpers.resolvedDefault) === JSON.stringify({ general: 0.35, character: 0.85 }) &&
        JSON.stringify(helpers.resolvedEmpty) === JSON.stringify({ general: 0.4, character: 0.4 }) &&
        JSON.stringify(helpers.resolvedInvalid) === JSON.stringify({ general: 0.4, character: 0.4 }) &&
        helpers.valid.every(Boolean) &&
        helpers.invalid.every((value) => value === false) &&
        helpers.described === "General 0.50 · Character 0.40",
      helpers,
    );
  } finally {
    comfyState.online = false;
    comfyState.scoredTags = null;
    await evaluate(extensionPage, restore(snapshot));
  }
}
