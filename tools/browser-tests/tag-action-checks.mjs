// Quick tag action checks shared by chrome.mjs and firefox.mjs: the context
// menu items exist (Add to my palette, Blacklist tag), their actions on a
// page (Inbox › Quick add in the active pack, the AI blacklist, duplicates,
// empty selections, the toast), and the chip menu (right-click a tag chip in
// the tagger or Focus Mode: Blacklist tag / Add to my palette, closing on
// Escape, outside clicks, and scrolling).
//
// Headless automation cannot open a browser context menu, so an extension
// page sends the page the same message the background script sends on a
// click (background/context-menus.js). The click itself is a manual check.
import { comfyState, sleep, MOCK_AI_TAGS } from "./pages.mjs";
import { ROOT, READY, waitFor } from "./checks.mjs";

const PAGE_MARK = "tag-actions";
const MENU = { quickAdd: "lazymod-quick-add", blacklist: "lazymod-blacklist-tag" };
const KEYS = { palettes: "lazymod_global_palettes", blacklist: "lazymod_global_ai_blacklist" };

// In the extension page: does each menu item exist? (update() fails for unknown ids.)
const MENUS = `Promise.all(${JSON.stringify(Object.values(MENU))}.map((id) => new Promise((resolve) => chrome.contextMenus.update(id, {}, () => resolve(chrome.runtime.lastError ? chrome.runtime.lastError.message : "ok")))))`;
const STORED = `chrome.storage.local.get(${JSON.stringify(Object.values(KEYS))})`;
// Puts both keys back as they were (a key that did not exist is removed).
const restore = (snapshot) => `(async () => {
  const snapshot = ${JSON.stringify(snapshot)};
  const missing = ${JSON.stringify(Object.values(KEYS))}.filter((key) => !(key in snapshot));
  if (missing.length) await chrome.storage.local.remove(missing);
  await chrome.storage.local.set(snapshot);
  return true;
})()`;
/** The background's message for a click on `menuItemId` with `selectionText`, sent to the marked tab. */
const sendMenu = (menuItemId, selectionText) => `(async () => {
  const tab = (await chrome.tabs.query({})).find((item) => (item.url || "").includes(${JSON.stringify(PAGE_MARK)}));
  if (!tab) return { error: "tab not found" };
  return chrome.tabs.sendMessage(tab.id, { action: "tag_action", menuItemId: ${JSON.stringify(menuItemId)}, selectionText: ${JSON.stringify(selectionText)} }, { frameId: 0 });
})()`;
const quickAddTags = (stored) => {
  const data = stored[KEYS.palettes];
  const pack = data?.packs?.[data.activePackId];
  return { tags: pack?.groups?.Inbox?.["Quick add"] || null, lastGroup: pack?.groupOrder?.at(-1), packName: pack?.name };
};

const PAGE_STATE = `(() => {
  const root = ${ROOT};
  const toast = root.querySelector("#lm-toast");
  const focus = root.querySelector("#lm-focus-root");
  return {
    toast: toast && !toast.hidden ? toast.textContent : "",
    toastState: toast?.dataset.state || "",
    groups: [...root.querySelectorAll("#lm-palette-tabs .lazymod-tab")].map((tab) => tab.textContent.trim()),
    aiChips: [...root.querySelectorAll("#lm-user-chips .lazymod-chip")].map((chip) => chip.dataset.tag),
    aiBusy: root.querySelector("#lm-fetch-ai").getAttribute("aria-busy") === "true",
    focusChips: focus && !focus.hidden ? [...focus.querySelectorAll(".lm-focus-palette-panel .lazymod-chip")].map((chip) => chip.dataset.tag) : null,
  };
})()`;
/** Right-clicks the chip for `tag` in `scope`; returns whether the browser menu was suppressed. */
const rightClickChip = (scope, tag) => `(() => {
  const chip = ${ROOT}.querySelector(${JSON.stringify(scope)} + " .lazymod-chip[data-tag=" + JSON.stringify(${JSON.stringify(tag)}) + "]");
  if (!chip) return null;
  const rect = chip.getBoundingClientRect();
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true, button: 2, clientX: rect.left + 4, clientY: rect.top + 4 });
  chip.dispatchEvent(event);
  return event.defaultPrevented;
})()`;
// The chip menu: title, items, and which item has focus.
const CHIP_MENU = `(() => {
  const root = ${ROOT};
  const menu = root.querySelector("#lm-chip-menu");
  if (!menu || menu.hidden) return { open: false };
  const rect = menu.getBoundingClientRect();
  return {
    open: true,
    title: menu.querySelector(".lazymod-chip-menu-title")?.textContent,
    items: [...menu.querySelectorAll(".lazymod-chip-menu-item")].map((item) => ({ label: item.textContent.trim(), disabled: item.disabled })),
    focused: root.activeElement?.textContent.trim() || "",
    inView: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
  };
})()`;
const clickMenuItem = (label) => `(() => {
  const item = [...${ROOT}.querySelectorAll("#lm-chip-menu .lazymod-chip-menu-item")].find((button) => button.textContent.trim() === ${JSON.stringify(label)});
  if (!item || item.disabled) return false;
  item.click();
  return true;
})()`;
// Escape pressed while the menu has focus (Focus Mode must stay open).
const PRESS_ESCAPE = `(() => {
  const target = ${ROOT}.activeElement || ${ROOT}.querySelector("#lm-chip-menu");
  target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true, composed: true }));
  return true;
})()`;
const CLICK_OUTSIDE = `(() => { document.querySelector("h1").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 })); return true; })()`;
const SCROLL = `(() => { window.dispatchEvent(new Event("scroll")); return true; })()`;
const FOCUS_OPEN = `(() => { const focus = ${ROOT}.querySelector("#lm-focus-root"); return Boolean(focus && !focus.hidden); })()`;
const isClosed = (state) => state && state.open === false;
const labels = (state) => (state.items || []).map((item) => item.label).join("|");

const SHOW_TAGGING = `(() => {
  const root = ${ROOT};
  if (root.querySelector("#lazymod-window").hidden) root.querySelector("#lm-show-tagger").click();
  root.querySelector("#lm-tab-btn-main").click();
  return true;
})()`;

export async function runTagActionChecks({ open, evaluate, check, origin, extensionPage }) {
  const snapshot = await evaluate(extensionPage, STORED);
  // localhost uses the ".*" profile: tags are separated by spaces.
  const page = await open(`${origin.replace("127.0.0.1", "localhost")}/plain?${PAGE_MARK}`);
  await waitFor(evaluate, page, READY, Boolean, 10000);
  await evaluate(page, SHOW_TAGGING);
  try {
    const menus = await evaluate(extensionPage, MENUS);

    // Add to my palette: lines and commas separate tags, the site separator (space) too; duplicates are dropped.
    const added = await evaluate(extensionPage, sendMenu(MENU.quickAdd, "QA_Alpha qa_beta\nqa_alpha, qa_gamma"));
    const addedToast = await waitFor(evaluate, page, PAGE_STATE, (state) => /^Added/.test(state.toast) && state.groups.includes("Inbox"), 5000);
    const afterAdd = quickAddTags(await evaluate(extensionPage, STORED));
    const again = await evaluate(extensionPage, sendMenu(MENU.quickAdd, "qa_beta qa_alpha"));
    const againToast = await waitFor(evaluate, page, PAGE_STATE, (state) => /^Already in/.test(state.toast), 5000);
    const afterAgain = quickAddTags(await evaluate(extensionPage, STORED));
    const empty = await evaluate(extensionPage, sendMenu(MENU.quickAdd, " ,\n "));
    check(
      "Context menu: both items exist; Add to my palette puts the selected tags (split like the tag field, no duplicates) into Inbox › Quick add of the active pack, created last; repeats and empty selections are reported, and a toast shows each result",
      menus.every((result) => result === "ok") &&
        added?.handled === true &&
        added.state === "success" &&
        /^Added 3 tags to Inbox › Quick add in /.test(added.message) &&
        afterAdd.tags?.join() === "qa_alpha,qa_beta,qa_gamma" &&
        afterAdd.lastGroup === "Inbox" &&
        addedToast.toastState === "success" &&
        again?.state === "info" &&
        /Nothing was added/.test(again.message) &&
        againToast.toastState === "info" &&
        afterAgain.tags?.join() === afterAdd.tags?.join() &&
        empty?.state === "error" &&
        /No tags found/.test(empty.message),
      { menus, added, afterAdd, again: again?.message, empty: empty?.message, toast: addedToast.toast },
    );

    // Blacklist tag: saved once; a repeat is reported.
    const listed = await evaluate(extensionPage, sendMenu(MENU.blacklist, "qa_bad_one, qa_bad_two"));
    const listedAgain = await evaluate(extensionPage, sendMenu(MENU.blacklist, "qa_bad_two"));
    const blacklist = (await evaluate(extensionPage, STORED))[KEYS.blacklist] || [];
    check(
      "Context menu: Blacklist tag adds the selected tags to the AI blacklist once; a repeat says they are already blacklisted",
      listed?.state === "success" &&
        /^Blacklisted 2 tags: qa_bad_one, qa_bad_two/.test(listed.message) &&
        listedAgain?.state === "info" &&
        /^Already blacklisted: qa_bad_two/.test(listedAgain.message) &&
        blacklist.filter((tag) => tag === "qa_bad_two").length === 1 &&
        blacklist.includes("qa_bad_one"),
      { listed: listed?.message, listedAgain: listedAgain?.message, saved: blacklist.filter((tag) => tag.startsWith("qa_")) },
    );

    // Chip menu in the tagger: right-click opens QuickTag's menu (no instant blacklisting); it closes on
    // Escape, an outside click, and scrolling; Blacklist tag then removes the suggestion at once.
    comfyState.online = true;
    await evaluate(page, `(() => { ${ROOT}.querySelector("#lm-fetch-ai").click(); return true; })()`);
    const analyzed = await waitFor(evaluate, page, PAGE_STATE, (state) => !state.aiBusy && MOCK_AI_TAGS.every((tag) => state.aiChips.includes(tag)), 15000);
    const [first, second] = MOCK_AI_TAGS;
    const suppressed = await evaluate(page, rightClickChip("#lm-user-chips", first));
    const opened = await waitFor(evaluate, page, CHIP_MENU, (state) => state.open, 3000);
    const stillSuggested = (await evaluate(page, PAGE_STATE)).aiChips.includes(first);
    await evaluate(page, PRESS_ESCAPE);
    const afterEscape = await waitFor(evaluate, page, CHIP_MENU, isClosed, 3000);
    await evaluate(page, rightClickChip("#lm-user-chips", first));
    await waitFor(evaluate, page, CHIP_MENU, (state) => state.open, 3000);
    await evaluate(page, CLICK_OUTSIDE);
    const afterOutside = await waitFor(evaluate, page, CHIP_MENU, isClosed, 3000);
    await evaluate(page, rightClickChip("#lm-user-chips", first));
    await waitFor(evaluate, page, CHIP_MENU, (state) => state.open, 3000);
    await evaluate(page, SCROLL);
    const afterScroll = await waitFor(evaluate, page, CHIP_MENU, isClosed, 3000);
    const notBlacklisted = (await evaluate(page, PAGE_STATE)).aiChips.includes(first);
    await evaluate(page, rightClickChip("#lm-user-chips", first));
    await waitFor(evaluate, page, CHIP_MENU, (state) => state.open, 3000);
    const chose = await evaluate(page, clickMenuItem("Blacklist tag"));
    const afterChoice = await waitFor(evaluate, page, PAGE_STATE, (state) => !state.aiChips.includes(first) && /^Blacklisted 1 tag/.test(state.toast), 5000);
    const menuAfterChoice = await evaluate(page, CHIP_MENU);
    check(
      "Tag chips: right-click opens QuickTag's chip menu at the pointer (browser menu suppressed, nothing blacklisted yet) with Blacklist tag and Add to my palette; Escape, an outside click, and scrolling close it; choosing Blacklist tag closes it, shows a toast, and removes the suggestion",
      Boolean(analyzed?.aiChips) &&
        suppressed === true &&
        opened.open &&
        opened.title === first &&
        labels(opened) === "Blacklist tag|Add to my palette" &&
        opened.focused === "Blacklist tag" &&
        opened.inView &&
        stillSuggested &&
        isClosed(afterEscape) &&
        isClosed(afterOutside) &&
        isClosed(afterScroll) &&
        notBlacklisted &&
        chose === true &&
        !afterChoice.aiChips.includes(first) &&
        afterChoice.toastState === "success" &&
        isClosed(menuAfterChoice),
      { suppressed, opened, stillSuggested, afterEscape, afterOutside, afterScroll, notBlacklisted, chose, afterChoice: { chips: afterChoice.aiChips, toast: afterChoice.toast } },
    );

    // Focus Mode: Escape closes only the menu; Add to my palette, then Blacklist tag, from the menu.
    await evaluate(page, `(() => { ${ROOT}.querySelector("#lm-focus-header").click(); return true; })()`);
    await waitFor(evaluate, page, `Boolean(${ROOT}.querySelector("#lm-focus-root .lm-focus-palette-panel .lazymod-ai-tab"))`, Boolean, 5000);
    await evaluate(page, `(() => { ${ROOT}.querySelector("#lm-focus-root .lm-focus-palette-panel .lazymod-ai-tab").click(); return true; })()`);
    await waitFor(evaluate, page, PAGE_STATE, (state) => state.focusChips?.includes(second), 5000);
    const focusSuppressed = await evaluate(page, rightClickChip(".lm-focus-palette-panel", second));
    const focusMenu = await waitFor(evaluate, page, CHIP_MENU, (state) => state.open, 3000);
    await evaluate(page, PRESS_ESCAPE);
    const focusEscape = await waitFor(evaluate, page, CHIP_MENU, isClosed, 3000);
    const focusStillOpen = await evaluate(page, FOCUS_OPEN);
    await evaluate(page, rightClickChip(".lm-focus-palette-panel", second));
    await waitFor(evaluate, page, CHIP_MENU, (state) => state.open, 3000);
    await evaluate(page, clickMenuItem("Add to my palette"));
    const quickAdded = await waitFor(evaluate, page, PAGE_STATE, (state) => new RegExp(`^Added 1 tag to Inbox › Quick add in .*: ${second}`).test(state.toast), 5000);
    await evaluate(page, rightClickChip(".lm-focus-palette-panel", second));
    const menuInPack = await waitFor(evaluate, page, CHIP_MENU, (state) => state.open, 3000);
    await evaluate(page, clickMenuItem("Blacklist tag"));
    const afterFocus = await waitFor(evaluate, page, PAGE_STATE, (state) => state.focusChips && !state.focusChips.includes(second) && new RegExp(`Blacklisted 1 tag: ${second}`).test(state.toast), 5000);
    await evaluate(page, `(() => { ${ROOT}.querySelector("#lm-focus-root .lm-focus-exit").click(); return true; })()`);
    check(
      "Tag chips in Focus Mode: the chip menu opens above Focus Mode; Escape closes only the menu; Add to my palette adds the tag to Inbox › Quick add (then the menu offers only Blacklist tag); Blacklist tag removes the suggestion",
      focusSuppressed === true &&
        focusMenu.open &&
        isClosed(focusEscape) &&
        focusStillOpen === true &&
        Boolean(quickAdded?.toast) &&
        labels(menuInPack) === "Blacklist tag" &&
        Array.isArray(afterFocus.focusChips) &&
        !afterFocus.focusChips.includes(second),
      { focusSuppressed, focusMenu, focusEscape, focusStillOpen, quickAdded: quickAdded?.toast, menuInPack, afterFocus: { chips: afterFocus.focusChips, toast: afterFocus.toast } },
    );
  } finally {
    comfyState.online = false;
    // Later checks expect the original palettes and blacklist.
    await evaluate(extensionPage, restore(snapshot));
    await sleep(300);
  }
}
