// Startup step: moves saved shortcuts that still equal an old default (ghost
// mode Ctrl+Shift+G, Focus Mode toggle Alt+A) to the current defaults, once
// (`lazymod_shortcut_defaults_version`). Customized shortcuts are kept. Runs
// before ghost mode and Focus Mode load their settings. No DOM.
import { LOG_PREFIX, STORAGE_KEYS } from "../shared/constants.js";
import { migrateShortcutDefaults } from "../shared/shortcuts.js";

export async function upgradeShortcutDefaults() {
  try {
    const stored = await chrome.storage.local.get([STORAGE_KEYS.shortcutDefaultsVersion, STORAGE_KEYS.ghostShortcut, STORAGE_KEYS.focusSettings]);
    const changes = migrateShortcutDefaults({
      version: stored[STORAGE_KEYS.shortcutDefaultsVersion],
      ghostShortcut: stored[STORAGE_KEYS.ghostShortcut],
      focusSettings: stored[STORAGE_KEYS.focusSettings],
    });
    if (!changes) return;
    const values = { [STORAGE_KEYS.shortcutDefaultsVersion]: changes.version };
    if (changes.ghostShortcut) values[STORAGE_KEYS.ghostShortcut] = changes.ghostShortcut;
    if (changes.focusSettings) values[STORAGE_KEYS.focusSettings] = changes.focusSettings;
    await chrome.storage.local.set(values);
  } catch (error) {
    // Not fatal: the saved shortcuts stay as they are.
    console.warn(`${LOG_PREFIX} Could not update the default shortcuts.`, error);
  }
}
