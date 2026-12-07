// Quick tag actions on this page: the context menu items "Add to my palette"
// and "Blacklist tag" (background/context-menus.js passes the click here) and
// the tag chip menu (ui/chip-menu.js). Saving is shared with the
// background (shared/tag-action-storage.js); every result is announced with
// `tagActionDone` ({ message, state }), which ui/toast.js shows. No DOM.
import { LOG_PREFIX, MESSAGE_ACTIONS } from "../shared/constants.js";
import { saveBlacklistTags, saveMenuAction, saveQuickAddTags } from "../shared/tag-action-storage.js";
import { splitSelectionTags } from "../shared/tag-actions.js";
import { normalizeTagList } from "../shared/tags.js";
import { emit, EVENTS } from "./events.js";
import { getActiveSiteConfig } from "./site-profiles.js";

const squash = (text) => text.replace(/\s+/g, " ").trim();

/**
 * The selected text with its line breaks: the menu's `selectionText` has them
 * collapsed in some browsers. The page's own selection is used when it is the
 * same text (not, e.g., a selection inside a frame or a text field).
 */
function readSelection(selectionText) {
  const own = window.getSelection()?.toString() || "";
  return own && squash(own) === squash(selectionText) ? own : selectionText;
}

async function announce(run, failure) {
  let result;
  try {
    result = await run();
  } catch (error) {
    console.error(`${LOG_PREFIX} ${failure}`, error);
    result = { message: `${failure} ${error?.message || error}`, state: "error", added: [] };
  }
  emit(EVENTS.tagActionDone, result);
  return result;
}

/** Adds `tags` to the AI blacklist (chip menu). */
export function blacklistTags(tags) {
  return announce(() => saveBlacklistTags(normalizeTagList(tags)), "Could not update the AI blacklist.");
}

/** Adds `tags` to Inbox › Quick add of the active pack (chip menu). */
export function quickAddTags(tags) {
  return announce(() => saveQuickAddTags(normalizeTagList(tags)), "Could not save the tags.");
}

/** Runs a context menu item on `selectionText`, split with this site's tag separator. */
function runMenuAction(menuItemId, selectionText) {
  const tags = splitSelectionTags(readSelection(selectionText), getActiveSiteConfig()?.tagSeparator);
  return announce(() => saveMenuAction(menuItemId, tags), "Could not save the tags.");
}

export function initTagActions() {
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request?.action !== MESSAGE_ACTIONS.tagAction || sender.id !== chrome.runtime.id) return undefined;
    runMenuAction(request.menuItemId, String(request.selectionText ?? "")).then((result) => sendResponse({ handled: true, ...result }));
    return true;
  });
}
