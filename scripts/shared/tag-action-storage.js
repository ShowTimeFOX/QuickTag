// Saves quick tag actions (shared/tag-actions.js) in chrome.storage.local:
// read, change, write. Used by the content script and, when no page script
// answers a context menu click, by the background script. Open tabs pick the
// change up through their storage listeners (palettes, AI blacklist).
import { CONTEXT_MENU_IDS, DEFAULT_AI_BLACKLIST, STORAGE_KEYS } from "./constants.js";
import { decodePaletteData, encodePaletteData } from "./palette.js";
import { addTagsToBlacklist, addTagsToQuickAdd, checkActionTags, describeBlacklist, describeQuickAdd } from "./tag-actions.js";

/** Adds `tags` to Inbox › Quick add in the active pack. Resolves to `{ message, state, added }`. */
export async function saveQuickAddTags(tags) {
  const problem = checkActionTags(tags);
  if (problem) return { ...problem, added: [] };
  const stored = await chrome.storage.local.get(STORAGE_KEYS.palettes);
  const result = addTagsToQuickAdd(decodePaletteData(stored[STORAGE_KEYS.palettes] ?? null), tags, `quick-add-${Date.now()}`);
  if (result.added.length) await chrome.storage.local.set({ [STORAGE_KEYS.palettes]: encodePaletteData(result.paletteData) });
  return { ...describeQuickAdd(result), added: result.added };
}

/** Adds `tags` to the AI blacklist. Resolves to `{ message, state, added }`. */
export async function saveBlacklistTags(tags) {
  const problem = checkActionTags(tags);
  if (problem) return { ...problem, added: [] };
  const stored = await chrome.storage.local.get(STORAGE_KEYS.aiBlacklist);
  const current = Array.isArray(stored[STORAGE_KEYS.aiBlacklist]) ? stored[STORAGE_KEYS.aiBlacklist] : DEFAULT_AI_BLACKLIST;
  const result = addTagsToBlacklist(current, tags);
  if (result.added.length) await chrome.storage.local.set({ [STORAGE_KEYS.aiBlacklist]: result.blacklist });
  return { ...describeBlacklist(result), added: result.added };
}

/** Runs the action of context menu item `menuItemId`; null for other items. */
export function saveMenuAction(menuItemId, tags) {
  if (menuItemId === CONTEXT_MENU_IDS.quickAdd) return saveQuickAddTags(tags);
  if (menuItemId === CONTEXT_MENU_IDS.blacklist) return saveBlacklistTags(tags);
  return null;
}
