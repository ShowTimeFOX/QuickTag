// Default shortcuts and their one-time upgrade, shared by chrome.mjs and
// firefox.mjs:
// - The pure helper (shared/shortcuts.js migrateShortcutDefaults) moves only
//   saved shortcuts equal to the old defaults and runs once per version.
// - On page load, saved old defaults (ghost mode Ctrl+Shift+G, Focus Mode
//   Alt+A) become Ctrl+Shift+L / Ctrl+Shift+F, other Focus Mode settings stay,
//   and Settings shows the new defaults.
// - Customized shortcuts are kept, and an Alt+A chosen after the upgrade
//   (version 2 saved) stays and still opens Focus Mode.
// - manifest.json: Firefox add-on id and an HTTPS update_url.
// Restores the shortcut keys afterwards.
import { readFileSync } from "node:fs";
import { ROOT, READY, waitFor } from "./checks.mjs";

const KEYS = { version: "lazymod_shortcut_defaults_version", ghost: "lazymod_ghost_shortcut", focus: "lazymod_focus_settings" };
const STORED = `chrome.storage.local.get(${JSON.stringify(Object.values(KEYS))})`;
const restore = (snapshot) => `(async () => {
  const snapshot = ${JSON.stringify(snapshot)};
  const missing = ${JSON.stringify(Object.values(KEYS))}.filter((key) => !(key in snapshot));
  if (missing.length) await chrome.storage.local.remove(missing);
  await chrome.storage.local.set(snapshot);
  return true;
})()`;
const store = (values, remove = []) => `(async () => { if (${JSON.stringify(remove)}.length) await chrome.storage.local.remove(${JSON.stringify(remove)}); await chrome.storage.local.set(${JSON.stringify(values)}); return true; })()`;

const shortcut = (key, modifiers = {}) => ({ ctrl: false, alt: false, shift: false, meta: false, ...modifiers, key });
const OLD_GHOST = shortcut("g", { ctrl: true, shift: true });
const OLD_FOCUS = shortcut("a", { alt: true });
const NEW_GHOST = shortcut("l", { ctrl: true, shift: true });
const NEW_FOCUS = shortcut("f", { ctrl: true, shift: true });
const ESCAPE = shortcut("escape");
const same = (a, b) => ["ctrl", "alt", "shift", "meta", "key"].every((field) => a?.[field] === b?.[field]);

const HELPERS = `import(chrome.runtime.getURL("scripts/shared/shortcuts.js")).then((s) => {
  const OLD_GHOST = ${JSON.stringify(OLD_GHOST)}, OLD_FOCUS = ${JSON.stringify(OLD_FOCUS)}, ESCAPE = ${JSON.stringify(ESCAPE)};
  const custom = { ctrl: true, alt: true, shift: false, meta: false, key: "q" };
  return {
    legacy: s.migrateShortcutDefaults({ ghostShortcut: OLD_GHOST, focusSettings: { toggleShortcut: OLD_FOCUS, closeShortcut: ESCAPE, strictCapture: true } }),
    custom: s.migrateShortcutDefaults({ ghostShortcut: custom, focusSettings: { toggleShortcut: custom, closeShortcut: ESCAPE } }),
    nothingSaved: s.migrateShortcutDefaults({}),
    done: s.migrateShortcutDefaults({ version: 2, ghostShortcut: OLD_GHOST, focusSettings: { toggleShortcut: OLD_FOCUS } }),
    // Moving the toggle would make it equal to the close shortcut: keep it.
    clash: s.migrateShortcutDefaults({ focusSettings: { toggleShortcut: OLD_FOCUS, closeShortcut: { ctrl: true, alt: false, shift: true, meta: false, key: "f" } } }),
  };
})`;

const LABELS = `(() => {
  const root = ${ROOT};
  if (root.querySelector("#lazymod-window").hidden) root.querySelector("#lm-show-tagger").click();
  root.querySelector("#lm-tab-btn-sites").click();
  const text = (id) => root.getElementById(id)?.textContent.trim();
  return { ghost: text("lm-ghost-shortcut"), focusToggle: text("lm-focus-toggle-shortcut"), focusClose: text("lm-focus-close-shortcut"), header: root.getElementById("lm-focus-header")?.title };
})()`;
const FOCUS_OPEN = `(() => { const focus = ${ROOT}.querySelector("#lm-focus-root"); return Boolean(focus && !focus.hidden); })()`;
const PRESS_ALT_A = `(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "a", code: "KeyA", altKey: true, bubbles: true, cancelable: true, composed: true })); return true; })()`;
const EXIT_FOCUS = `(() => { ${ROOT}.querySelector("#lm-focus-root .lm-focus-exit")?.click(); return true; })()`;

async function load({ open, evaluate, origin }, name) {
  const page = await open(`${origin}/plain?shortcuts=${name}-${Date.now()}`);
  await waitFor(evaluate, page, READY, Boolean, 10000);
  return page;
}

function manifestChecks(check) {
  const manifest = JSON.parse(readFileSync(new URL("../../manifest.json", import.meta.url), "utf8"));
  const gecko = manifest.browser_specific_settings?.gecko || {};
  let updateUrl = null;
  try {
    updateUrl = new URL(gecko.update_url);
  } catch {
    // Reported below.
  }
  check(
    "Manifest: Firefox gecko id is set and update_url is an HTTPS address of a JSON update manifest",
    /^[\w.-]+@[\w.-]+$/.test(gecko.id || "") && updateUrl?.protocol === "https:" && /\.json$/.test(updateUrl.pathname) && Boolean(gecko.strict_min_version),
    { id: gecko.id, update_url: gecko.update_url },
  );
  check("Manifest: no browser commands to clash with (shortcuts live in Settings)", !manifest.commands, Object.keys(manifest.commands || {}));
}

export async function runShortcutChecks(adapters) {
  const { evaluate, check, extensionPage } = adapters;
  manifestChecks(check);

  const helpers = await evaluate(extensionPage, HELPERS);
  check(
    "Shortcut upgrade (helper): old defaults move to Ctrl+Shift+L / Ctrl+Shift+F with other Focus settings kept; custom shortcuts and finished upgrades are left alone",
    helpers.legacy?.version === 2 &&
      same(helpers.legacy.ghostShortcut, NEW_GHOST) &&
      same(helpers.legacy.focusSettings?.toggleShortcut, NEW_FOCUS) &&
      helpers.legacy.focusSettings.strictCapture === true &&
      same(helpers.legacy.focusSettings.closeShortcut, ESCAPE) &&
      helpers.custom?.version === 2 &&
      !helpers.custom.ghostShortcut &&
      !helpers.custom.focusSettings &&
      helpers.nothingSaved?.version === 2 &&
      !helpers.nothingSaved.ghostShortcut &&
      !helpers.nothingSaved.focusSettings &&
      helpers.done === null &&
      helpers.clash?.version === 2 &&
      !helpers.clash.focusSettings,
    helpers,
  );

  const snapshot = await evaluate(extensionPage, STORED);
  try {
    // Saved old defaults from an earlier version.
    await evaluate(extensionPage, store({ [KEYS.ghost]: OLD_GHOST, [KEYS.focus]: { toggleShortcut: OLD_FOCUS, closeShortcut: ESCAPE, strictCapture: true } }, [KEYS.version]));
    const upgradedPage = await load(adapters, "legacy");
    const upgraded = await waitFor(evaluate, extensionPage, STORED, (stored) => stored[KEYS.version] === 2, 5000);
    check(
      "Shortcut upgrade (storage): saved Ctrl+Shift+G and Alt+A become Ctrl+Shift+L and Ctrl+Shift+F once; strict capture and Esc are kept",
      upgraded[KEYS.version] === 2 &&
        same(upgraded[KEYS.ghost], NEW_GHOST) &&
        same(upgraded[KEYS.focus]?.toggleShortcut, NEW_FOCUS) &&
        same(upgraded[KEYS.focus]?.closeShortcut, ESCAPE) &&
        upgraded[KEYS.focus]?.strictCapture === true,
      upgraded,
    );
    const labels = await evaluate(upgradedPage, LABELS);
    check(
      "Settings: shortcut buttons show the new defaults (Ctrl + Shift + L, Ctrl + Shift + F, Esc) and the Focus Mode button names Ctrl + Shift + F",
      labels.ghost === "Ctrl + Shift + L" && labels.focusToggle === "Ctrl + Shift + F" && labels.focusClose === "Esc" && /Ctrl \+ Shift \+ F/.test(labels.header || ""),
      labels,
    );

    // Customized shortcuts from an earlier version stay as they are.
    const customGhost = shortcut("k", { alt: true, shift: true });
    const customFocus = shortcut("q", { ctrl: true, alt: true });
    await evaluate(extensionPage, store({ [KEYS.ghost]: customGhost, [KEYS.focus]: { toggleShortcut: customFocus, closeShortcut: ESCAPE, strictCapture: false } }, [KEYS.version]));
    await load(adapters, "custom");
    const custom = await waitFor(evaluate, extensionPage, STORED, (stored) => stored[KEYS.version] === 2, 5000);
    check(
      "Shortcut upgrade (storage): customized ghost and Focus Mode shortcuts are kept",
      custom[KEYS.version] === 2 && same(custom[KEYS.ghost], customGhost) && same(custom[KEYS.focus]?.toggleShortcut, customFocus),
      custom,
    );

    // After the upgrade, Alt+A chosen on purpose is kept and works.
    await evaluate(extensionPage, store({ [KEYS.version]: 2, [KEYS.ghost]: NEW_GHOST, [KEYS.focus]: { toggleShortcut: OLD_FOCUS, closeShortcut: ESCAPE, strictCapture: false } }));
    const chosenPage = await load(adapters, "chosen");
    await evaluate(chosenPage, PRESS_ALT_A);
    const opened = await waitFor(evaluate, chosenPage, FOCUS_OPEN, Boolean, 5000);
    const chosen = await evaluate(extensionPage, STORED);
    await evaluate(chosenPage, EXIT_FOCUS);
    check(
      "Shortcut upgrade: an Alt+A recorded after the upgrade is kept and opens Focus Mode",
      opened === true && same(chosen[KEYS.focus]?.toggleShortcut, OLD_FOCUS),
      { opened, toggle: chosen[KEYS.focus]?.toggleShortcut },
    );
  } finally {
    await evaluate(extensionPage, restore(snapshot));
  }
}
