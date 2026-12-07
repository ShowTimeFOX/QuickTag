// Browser context menu on selected text: "Add to my palette" and "Blacklist
// tag", both top-level items of QuickTag (no submenu of our own; browsers put
// several items of one extension under its name).
//
// A click is passed to the page's content script (top frame), which reads the
// selection with its line breaks, splits it with the site profile's tag
// separator, saves, and shows the result on the page. When no QuickTag script
// answers (a page it does not run on, or one loaded before the extension), the
// action runs here with the default separator, and the result is logged.
import { CONTEXT_MENU_IDS, LOG_PREFIX, MESSAGE_ACTIONS } from "../shared/constants.js";
import { saveMenuAction } from "../shared/tag-action-storage.js";
import { splitSelectionTags } from "../shared/tag-actions.js";

const MENU_ITEMS = [
  { id: CONTEXT_MENU_IDS.quickAdd, title: "Add to my palette" },
  { id: CONTEXT_MENU_IDS.blacklist, title: "Blacklist tag" },
];

export function createContextMenus() {
  chrome.contextMenus.removeAll(() => {
    if (chrome.runtime.lastError) console.warn(`${LOG_PREFIX} Could not reset the context menu.`, chrome.runtime.lastError.message);
    MENU_ITEMS.forEach(({ id, title }) =>
      chrome.contextMenus.create({ id, title, contexts: ["selection"] }, () => {
        if (chrome.runtime.lastError) console.error(`${LOG_PREFIX} Could not create the "${title}" context menu item.`, chrome.runtime.lastError.message);
      }),
    );
  });
}

export async function handleContextMenuClick(info, tab) {
  if (!MENU_ITEMS.some(({ id }) => id === info.menuItemId)) return;
  const selectionText = info.selectionText || "";
  if (Number.isInteger(tab?.id) && tab.id >= 0) {
    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: MESSAGE_ACTIONS.tagAction, menuItemId: info.menuItemId, selectionText }, { frameId: 0 });
      if (response?.handled) return;
    } catch (error) {
      console.info(`${LOG_PREFIX} No QuickTag page script answered the context menu; saving from the background.`, error?.message || error);
    }
  }
  try {
    const result = await saveMenuAction(info.menuItemId, splitSelectionTags(selectionText));
    const log = result.state === "error" ? console.warn : console.info;
    log(`${LOG_PREFIX} ${result.message}`);
  } catch (error) {
    console.error(`${LOG_PREFIX} The context menu action failed.`, error);
  }
}
