// Palette search checks shared by chrome.mjs and firefox.mjs: the tagger
// palette and the Focus Mode palette use the same search session
// (scripts/content/ui/palette-search.js), so the same query gives the same
// ranked results, the first result is highlighted, ↑/↓ move the highlight
// (wrapping), Enter adds the highlighted tag, Escape clears the search (and
// in Focus Mode, a second Escape closes it), type-to-search works outside
// editable fields, and a query of only spaces is no search.
// Restores an empty search in both views and removes the tags it added.
import { sleep } from "./pages.mjs";
import { ROOT, READY, waitFor } from "./checks.mjs";

const FOCUS = `${ROOT}.querySelector("#lm-focus-root")`;
const DOCK_INPUT = `${ROOT}.querySelector("#lm-palette-search")`;
const FOCUS_INPUT = `${FOCUS}.querySelector(".lm-focus-filter")`;

const SHOW_TAGGING = `(() => {
  const root = ${ROOT};
  if (root.querySelector("#lazymod-window").hidden) root.querySelector("#lm-show-tagger").click();
  root.querySelector("#lm-tab-btn-main").click();
  return true;
})()`;
const OPEN_FOCUS = `(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "F", code: "KeyF", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true, composed: true })); return true; })()`;
const FOCUS_OPEN = `(() => { const focus = ${FOCUS}; return Boolean(focus && !focus.hidden && focus.querySelectorAll(".lm-focus-palette-body .lazymod-chip").length > 0); })()`;
const FOCUS_CLOSED = `(() => { const focus = ${FOCUS}; return !focus || focus.hidden; })()`;
const CLOSE_FOCUS = `(() => { const focus = ${FOCUS}; if (focus && !focus.hidden) focus.querySelector(".lm-focus-exit").click(); return true; })()`;
/** Moves focus out of every field so type-to-search applies. */
const BLUR = `(() => { ${ROOT}.activeElement?.blur(); document.activeElement?.blur?.(); return true; })()`;
const FOCUS_ROOT = `(() => { ${ROOT}.activeElement?.blur(); ${FOCUS}.focus(); return true; })()`;

/** Two letters of the first palette tag: a query with several results. */
const PICK_QUERY = `(() => {
  const letters = [...${ROOT}.querySelectorAll("#lm-user-chips .lazymod-chip")].map((chip) => chip.dataset.tag.replace(/[^a-z]/g, "")).find((tag) => tag.length >= 2);
  return letters ? letters.slice(0, 2) : "a";
})()`;

const setValue = (input, value) => `(() => { const input = ${input}; input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event("input", { bubbles: true, composed: true })); return true; })()`;
const press = (target, key) => `(() => { ${target}.dispatchEvent(new KeyboardEvent("keydown", { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true, composed: true })); return true; })()`;

const results = (container, input) => `(() => {
  const chips = [...${container}.querySelectorAll(".lazymod-chip")];
  const highlighted = chips.find((chip) => chip.classList.contains("search-highlighted"));
  return {
    query: ${input}.value,
    tags: chips.map((chip) => chip.dataset.tag),
    highlighted: chips.indexOf(highlighted),
    highlightedTag: highlighted?.dataset.tag || "",
    highlightCount: chips.filter((chip) => chip.classList.contains("search-highlighted")).length,
    highlightOutline: highlighted ? getComputedStyle(highlighted).outlineStyle : "",
    activeTags: chips.filter((chip) => chip.classList.contains("active")).map((chip) => chip.dataset.tag),
    empty: ${container}.querySelector(".lazymod-search-empty")?.textContent || "",
  };
})()`;
const DOCK_RESULTS = results(`${ROOT}.querySelector("#lm-user-chips")`, DOCK_INPUT);
const FOCUS_RESULTS = results(`${FOCUS}.querySelector(".lm-focus-palette-body")`, FOCUS_INPUT);
const DOCK_ALL_HIDDEN = `${ROOT}.querySelector("#lm-add-all-palette").hidden`;
const FOCUS_BADGES = `[...${FOCUS}.querySelectorAll(".lm-focus-badge")].map((badge) => badge.dataset.tag)`;
const removeBadge = (tag) => `(() => { ${FOCUS}.querySelector('.lm-focus-badge[data-tag=' + JSON.stringify(${JSON.stringify(tag)}) + '] .lm-focus-badge-remove')?.click(); return true; })()`;
const clickDockChip = (tag) => `(() => { ${ROOT}.querySelector('#lm-user-chips .lazymod-chip[data-tag=' + JSON.stringify(${JSON.stringify(tag)}) + ']')?.click(); return true; })()`;
/** Mutes `tag` with its badge (the badge is redrawn) and leaves no focus in the overlay. */
const muteAndDropFocus = (tag) => `(() => {
  const badge = [...${FOCUS}.querySelectorAll(".lm-focus-badge")].find((item) => item.dataset.tag === ${JSON.stringify(tag)});
  badge.querySelector(".lm-focus-badge-toggle").click();
  ${ROOT}.activeElement?.blur();
  return true;
})()`;
const SET_CLOSE_Q = `(() => { const button = ${ROOT}.querySelector("#lm-focus-close-shortcut"); button.click(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "q", code: "KeyQ", bubbles: true, cancelable: true, composed: true })); return button.textContent; })()`;
const RESET_FOCUS_SHORTCUTS = `(() => { ${ROOT}.querySelector("#lm-focus-reset-shortcuts").click(); return true; })()`;

export async function runSearchChecks({ open, evaluate, check, origin }) {
  const page = await open(`${origin}/plain?search=${Date.now()}`);
  await waitFor(evaluate, page, READY, Boolean, 10000);
  await evaluate(page, SHOW_TAGGING);
  const query = await evaluate(page, PICK_QUERY);
  let focusTag = "";
  let dockTag = "";

  try {
    // --- Tagger palette ---
    await evaluate(page, setValue(DOCK_INPUT, query));
    const dock = await evaluate(page, DOCK_RESULTS);
    check(
      `Search (tagger): "${query}" lists ranked results with the first highlighted; "+ All" is hidden`,
      dock.tags.length >= 2 && dock.highlighted === 0 && dock.highlightCount === 1 && (await evaluate(page, DOCK_ALL_HIDDEN)) === true,
      { query, count: dock.tags.length, highlighted: dock.highlighted },
    );
    await evaluate(page, press(DOCK_INPUT, "ArrowDown"));
    const dockDown = await evaluate(page, DOCK_RESULTS);
    await evaluate(page, press(DOCK_INPUT, "ArrowUp"));
    await evaluate(page, press(DOCK_INPUT, "ArrowUp"));
    const dockWrap = await evaluate(page, DOCK_RESULTS);
    check("Search (tagger): ArrowDown moves the highlight; ArrowUp wraps to the last result", dockDown.highlighted === 1 && dockWrap.highlighted === dock.tags.length - 1, { down: dockDown.highlighted, wrap: dockWrap.highlighted, count: dock.tags.length });
    dockTag = dockWrap.highlightedTag;
    await evaluate(page, press(DOCK_INPUT, "Enter"));
    const dockAdded = await waitFor(evaluate, page, DOCK_RESULTS, (state) => state.activeTags.includes(dockTag), 3000);
    check("Search (tagger): Enter adds the highlighted tag", dockAdded.activeTags.includes(dockTag), { dockTag, active: dockAdded.activeTags });
    await evaluate(page, clickDockChip(dockTag));
    dockTag = "";
    await evaluate(page, press(DOCK_INPUT, "Escape"));
    const dockCleared = await evaluate(page, DOCK_RESULTS);
    check("Search (tagger): Escape clears the search", dockCleared.query === "" && dockCleared.highlighted === -1 && (await evaluate(page, DOCK_ALL_HIDDEN)) === false, { query: dockCleared.query });

    await evaluate(page, BLUR);
    for (const letter of query) await evaluate(page, press("document.body", letter));
    const dockTyped = await evaluate(page, DOCK_RESULTS);
    check("Search (tagger): type-to-search outside fields gives the same results", dockTyped.query === query && JSON.stringify(dockTyped.tags) === JSON.stringify(dock.tags), { query: dockTyped.query });
    await evaluate(page, press("document.body", "Escape"));

    await evaluate(page, setValue(DOCK_INPUT, "   "));
    const dockSpaces = await evaluate(page, DOCK_RESULTS);
    check("Search (tagger): a query of only spaces is no search", dockSpaces.highlighted === -1 && !dockSpaces.empty && (await evaluate(page, DOCK_ALL_HIDDEN)) === false, dockSpaces);
    await evaluate(page, setValue(DOCK_INPUT, ""));

    // --- Focus Mode palette ---
    await evaluate(page, OPEN_FOCUS);
    await waitFor(evaluate, page, FOCUS_OPEN, Boolean, 5000);
    await evaluate(page, setValue(FOCUS_INPUT, query));
    const focus = await evaluate(page, FOCUS_RESULTS);
    check(
      "Search (Focus Mode): the same query gives the same ranked results as the tagger, first highlighted",
      JSON.stringify(focus.tags) === JSON.stringify(dock.tags) && focus.highlighted === 0 && focus.highlightCount === 1 && focus.highlightOutline === "solid",
      { dock: dock.tags.slice(0, 8), focus: focus.tags.slice(0, 8), highlighted: focus.highlighted, outline: focus.highlightOutline },
    );
    await evaluate(page, press(FOCUS_INPUT, "ArrowDown"));
    const focusDown = await evaluate(page, FOCUS_RESULTS);
    await evaluate(page, press(FOCUS_INPUT, "ArrowUp"));
    await evaluate(page, press(FOCUS_INPUT, "ArrowUp"));
    const focusWrap = await evaluate(page, FOCUS_RESULTS);
    check("Search (Focus Mode): ArrowDown moves the highlight; ArrowUp wraps to the last result", focusDown.highlighted === 1 && focusWrap.highlighted === focus.tags.length - 1, { down: focusDown.highlighted, wrap: focusWrap.highlighted });
    focusTag = focusWrap.highlightedTag;
    await evaluate(page, press(FOCUS_INPUT, "Enter"));
    await evaluate(page, press(FOCUS_INPUT, "Enter"));
    const badges = await waitFor(evaluate, page, FOCUS_BADGES, (tags) => tags.includes(focusTag), 3000);
    check("Search (Focus Mode): Enter adds the highlighted tag (a second Enter keeps it)", badges.includes(focusTag), { focusTag, badges });

    await evaluate(page, press(FOCUS_INPUT, "Escape"));
    const focusCleared = await evaluate(page, FOCUS_RESULTS);
    const stillOpen = !(await evaluate(page, FOCUS_CLOSED));
    check("Search (Focus Mode): Escape clears the search and keeps Focus Mode open", focusCleared.query === "" && focusCleared.highlighted === -1 && stillOpen, { query: focusCleared.query, stillOpen });
    await evaluate(page, press(FOCUS_INPUT, "Escape"));
    const closed = await waitFor(evaluate, page, FOCUS_CLOSED, Boolean, 2000);
    check("Search (Focus Mode): Escape in the empty search closes Focus Mode", closed === true, { closed });

    await evaluate(page, OPEN_FOCUS);
    await waitFor(evaluate, page, FOCUS_OPEN, Boolean, 5000);
    await evaluate(page, FOCUS_ROOT);
    for (const letter of `${query}x`) await evaluate(page, press(FOCUS, letter));
    await evaluate(page, press(FOCUS, "Backspace"));
    const focusTyped = await evaluate(page, FOCUS_RESULTS);
    check(
      "Search (Focus Mode): type-to-search in the overlay (Backspace deletes) gives the same results",
      focusTyped.query === query && JSON.stringify(focusTyped.tags) === JSON.stringify(dock.tags) && focusTyped.highlighted === 0,
      { query: focusTyped.query, count: focusTyped.tags.length },
    );
    await evaluate(page, press(FOCUS, "Escape"));
    const typedCleared = await evaluate(page, FOCUS_RESULTS);
    const typedOpen = !(await evaluate(page, FOCUS_CLOSED));
    await evaluate(page, press(FOCUS, "Escape"));
    const typedClosed = await waitFor(evaluate, page, FOCUS_CLOSED, Boolean, 2000);
    check("Search (Focus Mode): Escape clears a typed search first, then closes Focus Mode", typedCleared.query === "" && typedOpen && typedClosed === true, { query: typedCleared.query, typedOpen, typedClosed });

    // Focus can fall out of the overlay (a clicked badge is redrawn): typing still searches.
    await evaluate(page, OPEN_FOCUS);
    await waitFor(evaluate, page, FOCUS_OPEN, Boolean, 5000);
    await evaluate(page, removeBadge(focusTag));
    focusTag = await evaluate(page, `(() => { const chip = ${FOCUS}.querySelector(".lm-focus-palette-body .lazymod-chip:not(.active)"); chip.click(); return chip.dataset.tag; })()`);
    await evaluate(page, muteAndDropFocus(focusTag));
    const lostFocus = await evaluate(page, `${ROOT}.activeElement === null && !${FOCUS}.contains(document.activeElement)`);
    for (const letter of query) await evaluate(page, press("document.body", letter));
    const outside = await evaluate(page, FOCUS_RESULTS);
    await evaluate(page, press("document.body", "Escape"));
    const outsideCleared = await evaluate(page, FOCUS_RESULTS);
    const outsideOpen = !(await evaluate(page, FOCUS_CLOSED));
    check(
      "Search (Focus Mode): after focus falls out of the overlay (badge clicked), typing still searches and Escape clears first",
      lostFocus && outside.query === query && JSON.stringify(outside.tags) === JSON.stringify(dock.tags) && outsideCleared.query === "" && outsideOpen,
      { lostFocus, query: outside.query, cleared: outsideCleared.query, outsideOpen },
    );
    await evaluate(page, setValue(FOCUS_INPUT, "   "));
    const focusSpaces = await evaluate(page, FOCUS_RESULTS);
    const categoriesShown = await evaluate(page, `!${FOCUS}.querySelector(".lm-focus-categories").hidden`);
    check("Search (Focus Mode): a query of only spaces is no search", focusSpaces.highlighted === -1 && !focusSpaces.empty && categoriesShown, { ...focusSpaces, categoriesShown });
    await evaluate(page, setValue(FOCUS_INPUT, ""));
    await evaluate(page, removeBadge(focusTag));
    focusTag = "";
    await evaluate(page, CLOSE_FOCUS);
    await waitFor(evaluate, page, FOCUS_CLOSED, Boolean, 2000);

    // A bare-key close shortcut still closes; type-to-search does not take it.
    await evaluate(page, SET_CLOSE_Q);
    await sleep(300);
    await evaluate(page, OPEN_FOCUS);
    await waitFor(evaluate, page, FOCUS_OPEN, Boolean, 5000);
    await evaluate(page, FOCUS_ROOT);
    await evaluate(page, press(FOCUS, "q"));
    const closedByQ = await waitFor(evaluate, page, FOCUS_CLOSED, Boolean, 2000);
    const qQuery = await evaluate(page, `${FOCUS_INPUT}.value`);
    check("Search (Focus Mode): a bare-key close shortcut (Q) closes instead of searching", closedByQ === true && qQuery === "", { closedByQ, qQuery });
  } finally {
    await evaluate(page, RESET_FOCUS_SHORTCUTS).catch(() => {});
    await sleep(300);
    if (dockTag) await evaluate(page, clickDockChip(dockTag)).catch(() => {});
    if (focusTag) {
      await evaluate(page, OPEN_FOCUS).catch(() => {});
      await sleep(300);
      await evaluate(page, removeBadge(focusTag)).catch(() => {});
    }
    await evaluate(page, setValue(DOCK_INPUT, "")).catch(() => {});
    await evaluate(page, CLOSE_FOCUS).catch(() => {});
  }
}
