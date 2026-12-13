// Keyboard shortcuts: `{ ctrl, alt, shift, meta, key }` where `key` is the
// lower-cased `KeyboardEvent.key` ("a", "escape", "arrowup", …).
import { isRecord } from "./validation.js";
import { DEFAULT_FOCUS_SETTINGS, DEFAULT_GHOST_SHORTCUT, LEGACY_DEFAULT_SHORTCUTS, SHORTCUT_DEFAULTS_VERSION } from "./constants.js";

const MODIFIERS = ["ctrl", "alt", "shift", "meta"];

export function isValidShortcut(shortcut) {
  return isRecord(shortcut) && MODIFIERS.every((key) => typeof shortcut[key] === "boolean") && typeof shortcut.key === "string" && Boolean(shortcut.key);
}

export function hasModifier(shortcut) {
  return MODIFIERS.some((key) => shortcut[key]);
}

/** Returns a clean copy, or `fallback` when `raw` is not a valid shortcut. */
export function normalizeShortcut(raw, fallback) {
  if (!isValidShortcut(raw)) return { ...fallback };
  return { ctrl: raw.ctrl, alt: raw.alt, shift: raw.shift, meta: raw.meta, key: raw.key.toLowerCase() };
}

export function shortcutFromEvent(event) {
  return { ctrl: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, meta: event.metaKey, key: event.key.toLowerCase() };
}

function keyMatches(event, shortcutKey) {
  const key = event.key.toLowerCase();
  if (key === shortcutKey) return true;
  // macOS Option and some layouts turn Alt+letter into another character
  // (Option+A → "å"). For letter/digit shortcuts, fall back to the physical key.
  if (/^[a-z0-9]$/.test(shortcutKey) && !/^[a-z0-9]$/.test(key)) {
    return event.code === (/\d/.test(shortcutKey) ? `Digit${shortcutKey}` : `Key${shortcutKey.toUpperCase()}`);
  }
  return false;
}

export function matchesShortcut(event, shortcut) {
  return (
    event.ctrlKey === shortcut.ctrl &&
    event.altKey === shortcut.alt &&
    event.shiftKey === shortcut.shift &&
    event.metaKey === shortcut.meta &&
    keyMatches(event, shortcut.key)
  );
}

const KEY_LABELS = { escape: "Esc", " ": "Space", arrowup: "Up", arrowdown: "Down", arrowleft: "Left", arrowright: "Right" };

export function formatShortcut(shortcut) {
  const parts = [];
  if (shortcut.ctrl) parts.push("Ctrl");
  if (shortcut.alt) parts.push("Alt");
  if (shortcut.shift) parts.push("Shift");
  if (shortcut.meta) parts.push("Meta");
  const key = KEY_LABELS[shortcut.key] || (shortcut.key.length === 1 ? shortcut.key.toUpperCase() : shortcut.key.charAt(0).toUpperCase() + shortcut.key.slice(1));
  return [...parts, key].join(" + ");
}

/** Keys that are only modifiers and can never complete a shortcut. */
export function isModifierKey(key) {
  return ["Control", "Alt", "Shift", "Meta", "AltGraph", "OS"].includes(key);
}

const sameShortcut = (a, b) => isValidShortcut(a) && isValidShortcut(b) && MODIFIERS.every((key) => a[key] === b[key]) && a.key.toLowerCase() === b.key.toLowerCase();

/**
 * One-time move from the old default shortcuts to the current ones. `saved`
 * holds what is stored: `{ version, ghostShortcut, focusSettings }`. Returns
 * the values to store: `{ version }` plus `ghostShortcut` and/or
 * `focusSettings` when a saved shortcut equals an old default (it was never
 * changed, or the settings object was saved with it). Other saved shortcuts
 * are kept. Returns null when the migration already ran.
 */
export function migrateShortcutDefaults({ version, ghostShortcut, focusSettings }) {
  if (Number.isInteger(version) && version >= SHORTCUT_DEFAULTS_VERSION) return null;
  const changes = { version: SHORTCUT_DEFAULTS_VERSION };
  if (sameShortcut(ghostShortcut, LEGACY_DEFAULT_SHORTCUTS.ghost)) changes.ghostShortcut = { ...DEFAULT_GHOST_SHORTCUT };
  if (isRecord(focusSettings) && sameShortcut(focusSettings.toggleShortcut, LEGACY_DEFAULT_SHORTCUTS.focusToggle)) {
    const toggleShortcut = { ...DEFAULT_FOCUS_SETTINGS.toggleShortcut };
    // A close shortcut set to the new toggle default would make them equal: keep the toggle as it was then.
    if (!sameShortcut(focusSettings.closeShortcut, toggleShortcut)) changes.focusSettings = { ...focusSettings, toggleShortcut };
  }
  return changes;
}
