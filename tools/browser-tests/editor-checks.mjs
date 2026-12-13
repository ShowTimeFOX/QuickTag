// Code/JSON editor checks shared by chrome.mjs and firefox.mjs: the editor
// opens from the tagger (palette Edit, Settings › Edit list) in a tab right
// after the page's tab, invalid open requests are refused, the shared tab
// placement and address helpers, Revert (confirm, Escape, discard), Save as
// new palette (new ID and name, source unchanged, invalid input refused),
// and the per-mode toolbar. Restores the stored palettes and blacklist.
//
// `openEditor(query)` opens pages/palette-editor.html?<query>;
// `extensionPage` is an extension page in a tab (it has the tabs API);
// `contentPage` is a page with the tagger and an active pack.
import { ROOT, waitFor } from "./checks.mjs";

const KEYS = { palettes: "lazymod_global_palettes", blacklist: "lazymod_global_ai_blacklist" };
const STORED = `chrome.storage.local.get(${JSON.stringify(Object.values(KEYS))})`;
const restore = (snapshot) => `(async () => {
  const snapshot = ${JSON.stringify(snapshot)};
  const missing = ${JSON.stringify(Object.values(KEYS))}.filter((key) => !(key in snapshot));
  if (missing.length) await chrome.storage.local.remove(missing);
  await chrome.storage.local.set(snapshot);
  return true;
})()`;

// In the extension page: every tab, in order.
const TABS = `chrome.tabs.query({}).then((tabs) => tabs.map((tab) => ({ id: tab.id, index: tab.index, windowId: tab.windowId, url: tab.url || "" })))`;
const removeTabs = (ids) => `chrome.tabs.remove(${JSON.stringify(ids)}).then(() => true)`;
const clickInTagger = (selector) => `(() => { ${ROOT}.querySelector(${JSON.stringify(selector)}).click(); return true; })()`;

const HELPERS = `import(chrome.runtime.getURL("scripts/shared/editor-pages.js")).then((pages) => ({
  none: pages.tabPlacementAfter(null),
  noIndex: pages.tabPlacementAfter({ id: 3 }),
  negative: pages.tabPlacementAfter({ index: -1, windowId: 1 }),
  after: pages.tabPlacementAfter({ index: 2, windowId: 7 }),
  palette: pages.editorPagePath({ mode: "palette", packId: "a b" }),
  paletteWithoutId: pages.editorPagePath({ mode: "palette" }),
  blacklist: pages.editorPagePath({ mode: "ai-blacklist" }),
  unknown: pages.editorPagePath({ mode: "nope" }),
  query: pages.readEditorQuery("?mode=nope&packId=x"),
}))`;
const BAD_REQUEST = `chrome.runtime.sendMessage({ action: "open_editor", mode: "nope" })`;

const EDITOR_STATE = `(() => {
  const button = (id) => {
    const element = document.getElementById(id);
    return { text: element.textContent.replace(/\\s+/g, " ").trim(), disabled: element.disabled, hidden: element.hidden || getComputedStyle(element).display === "none", confirming: element.classList.contains("is-confirming") };
  };
  return {
    status: document.querySelector("#editor-status").textContent,
    statusState: document.querySelector("#editor-status").dataset.state || "",
    name: document.querySelector("#palette-name").textContent,
    text: document.querySelector("#palette-json").value,
    query: location.search,
    save: button("save-button"),
    revert: button("revert-button"),
    saveAsNew: button("save-as-new-button"),
    easyJson: button("easy-json-toggle"),
  };
})()`;
const setText = (text) => `(() => {
  const textarea = document.querySelector("#palette-json");
  textarea.value = ${JSON.stringify(text)};
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
})()`;
const click = (id) => `(() => { document.getElementById(${JSON.stringify(id)}).click(); return true; })()`;
const PRESS_ESCAPE = `(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); return true; })()`;

const packsOf = (stored) => stored[KEYS.palettes]?.packs || {};

export async function runEditorChecks({ openEditor, evaluate, check, extensionPage, contentPage }) {
  const snapshot = await evaluate(extensionPage, STORED);
  try {
    // --- Opening: next to the tab that asked ---
    const pageUrl = await evaluate(contentPage, "location.href");
    const before = await evaluate(extensionPage, TABS);
    const source = before.find((tab) => tab.url === pageUrl);
    await evaluate(contentPage, clickInTagger("#lm-edit-pack"));
    // Earlier checks left editor tabs open: the new tab is the one with a new ID.
    const newTab = (tabs, known, part) => tabs?.find((tab) => !known.some((item) => item.id === tab.id) && tab.url.includes(part));
    const afterPalette = await waitFor(evaluate, extensionPage, TABS, (tabs) => Boolean(newTab(tabs, before, "palette-editor.html?packId=")), 10000);
    await evaluate(contentPage, clickInTagger("#lm-edit-blacklist"));
    const afterBoth = await waitFor(evaluate, extensionPage, TABS, (tabs) => Boolean(newTab(tabs, afterPalette, "palette-editor.html?mode=ai-blacklist")), 10000);
    const paletteTab = newTab(afterPalette, before, "palette-editor.html?packId=");
    const paletteTabLater = afterBoth?.find((tab) => tab.id === paletteTab?.id);
    const blacklistTab = newTab(afterBoth, afterPalette, "palette-editor.html?mode=ai-blacklist");
    const lastIndex = Math.max(...before.filter((tab) => tab.windowId === source?.windowId).map((tab) => tab.index));
    check(
      "Editor: opens in a new tab right after the tagger's tab (palette Edit, then Settings › Edit list), not at the end",
      Boolean(source) &&
        source.index < lastIndex &&
        paletteTab?.index === source.index + 1 &&
        paletteTab.windowId === source.windowId &&
        blacklistTab?.index === source.index + 1 &&
        paletteTabLater?.index === source.index + 2,
      { source, lastIndex, paletteTab, blacklistTab, paletteTabLater },
    );
    await evaluate(extensionPage, removeTabs([paletteTab?.id, blacklistTab?.id].filter(Number.isInteger)));

    const helpers = await evaluate(extensionPage, HELPERS);
    const refused = await evaluate(extensionPage, BAD_REQUEST);
    check(
      "Editor: placement falls back to the default place without a source tab; one address helper; invalid requests are refused",
      JSON.stringify(helpers.none) === "{}" &&
        JSON.stringify(helpers.noIndex) === "{}" &&
        JSON.stringify(helpers.negative) === "{}" &&
        JSON.stringify(helpers.after) === JSON.stringify({ index: 3, windowId: 7 }) &&
        helpers.palette === "pages/palette-editor.html?packId=a%20b" &&
        helpers.paletteWithoutId === null &&
        helpers.blacklist === "pages/palette-editor.html?mode=ai-blacklist" &&
        helpers.unknown === null &&
        helpers.query.mode === "palette" &&
        refused?.success === false,
      { helpers, refused },
    );

    // --- Revert ---
    const stored = await evaluate(extensionPage, STORED);
    const sourceId = stored[KEYS.palettes].activePackId;
    const sourcePack = packsOf(stored)[sourceId];
    const editor = await openEditor(`packId=${encodeURIComponent(sourceId)}`);
    const loaded = await waitFor(evaluate, editor, EDITOR_STATE, (state) => state?.status === "Ready", 10000);
    const original = loaded.text;
    const json = JSON.parse(original);
    const [firstGroup] = Object.keys(json.groups);
    const [firstCategory] = Object.keys(json.groups[firstGroup]);
    json.groups[firstGroup][firstCategory] = [...json.groups[firstGroup][firstCategory], "editor_check_tag"];
    const edited = JSON.stringify(json, null, 2);

    await evaluate(editor, setText(edited));
    const dirty = await evaluate(editor, EDITOR_STATE);
    await evaluate(editor, click("revert-button"));
    const asking = await evaluate(editor, EDITOR_STATE);
    await evaluate(editor, PRESS_ESCAPE);
    const cancelled = await evaluate(editor, EDITOR_STATE);
    await evaluate(editor, click("revert-button"));
    await evaluate(editor, click("revert-button"));
    const reverted = await evaluate(editor, EDITOR_STATE);
    const afterRevert = await evaluate(extensionPage, STORED);
    check(
      "Editor: Revert is off without changes; with changes it asks once (Escape cancels), then restores the saved text without saving",
      loaded.revert.disabled &&
        !dirty.revert.disabled &&
        dirty.statusState === "dirty" &&
        asking.revert.confirming &&
        asking.revert.text === "Discard changes?" &&
        asking.text === edited &&
        !cancelled.revert.confirming &&
        cancelled.revert.text === "Revert" &&
        cancelled.text === edited &&
        reverted.text === original &&
        reverted.status === "Reverted to the last saved version" &&
        reverted.revert.disabled &&
        JSON.stringify(packsOf(afterRevert)[sourceId]) === JSON.stringify(sourcePack),
      { loaded: loaded.revert, dirty: dirty.revert, asking: asking.revert, cancelled: cancelled.revert, reverted: { status: reverted.status, same: reverted.text === original } },
    );

    // --- Save as new palette ---
    await evaluate(editor, setText(edited));
    await evaluate(editor, click("save-as-new-button"));
    const savedNew = await waitFor(evaluate, editor, EDITOR_STATE, (state) => state.statusState === "saved" || state.statusState === "error", 5000);
    const afterNew = await evaluate(extensionPage, STORED);
    const newIds = Object.keys(packsOf(afterNew)).filter((id) => !packsOf(stored)[id]);
    const newPack = packsOf(afterNew)[newIds[0]];
    check(
      "Editor: Save as new palette stores a new pack (new ID, free name, active), keeps the source pack, and edits the new one",
      savedNew.statusState === "saved" &&
        /Saved as new palette/.test(savedNew.status) &&
        newIds.length === 1 &&
        /^copy-/.test(newIds[0]) &&
        newPack?.name === `${sourcePack.name} (copy)` &&
        JSON.stringify(newPack.groups).includes("editor_check_tag") &&
        JSON.stringify(packsOf(afterNew)[sourceId]) === JSON.stringify(sourcePack) &&
        afterNew[KEYS.palettes].activePackId === newIds[0] &&
        savedNew.query === `?packId=${encodeURIComponent(newIds[0])}` &&
        savedNew.name === newPack.name &&
        savedNew.revert.disabled,
      { status: savedNew.status, newIds, newName: newPack?.name, query: savedNew.query, active: afterNew[KEYS.palettes].activePackId },
    );

    await evaluate(editor, click("save-as-new-button"));
    const second = await waitFor(evaluate, editor, EDITOR_STATE, (state) => /copy 2/.test(state.status) || state.statusState === "error", 5000);
    await evaluate(editor, setText("{ not json"));
    await evaluate(editor, click("save-as-new-button"));
    const invalid = await evaluate(editor, EDITOR_STATE);
    const afterInvalid = await evaluate(extensionPage, STORED);
    check(
      'Editor: a second copy gets "(copy 2)"; invalid JSON is refused with a message and saves nothing',
      /copy 2/.test(second.name) &&
        invalid.statusState === "error" &&
        /^Invalid palette JSON/.test(invalid.status) &&
        Object.keys(packsOf(afterInvalid)).length === Object.keys(packsOf(stored)).length + 2,
      { second: second.name, invalid: invalid.status, packs: Object.keys(packsOf(afterInvalid)).length },
    );

    // --- Per-mode toolbar and Revert in another mode ---
    const blacklist = await openEditor("mode=ai-blacklist");
    const listLoaded = await waitFor(evaluate, blacklist, EDITOR_STATE, (state) => state?.status === "Ready", 10000);
    await evaluate(blacklist, setText('["editor_check_tag"]'));
    await evaluate(blacklist, click("revert-button"));
    await evaluate(blacklist, click("revert-button"));
    const listReverted = await evaluate(blacklist, EDITOR_STATE);
    const sites = await openEditor("mode=site-configs");
    const sitesLoaded = await waitFor(evaluate, sites, EDITOR_STATE, (state) => state?.status === "Ready", 10000);
    check(
      "Editor: every mode shares Revert; Save as new palette and easyJson only in palette mode; Save is labeled per mode",
      loaded.saveAsNew.hidden === false &&
        loaded.easyJson.hidden === false &&
        /^Save palette/.test(loaded.save.text) &&
        listLoaded.saveAsNew.hidden &&
        listLoaded.easyJson.hidden &&
        /^Save list/.test(listLoaded.save.text) &&
        listReverted.text === listLoaded.text &&
        listReverted.status === "Reverted to the last saved version" &&
        sitesLoaded.saveAsNew.hidden &&
        sitesLoaded.easyJson.hidden &&
        /^Save settings/.test(sitesLoaded.save.text),
      { palette: [loaded.save.text, loaded.saveAsNew.hidden], list: [listLoaded.save.text, listLoaded.saveAsNew.hidden, listReverted.status], sites: [sitesLoaded.save.text, sitesLoaded.saveAsNew.hidden] },
    );
  } finally {
    await evaluate(extensionPage, restore(snapshot));
  }
}
