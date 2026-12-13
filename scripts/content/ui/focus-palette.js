// Focus Mode palette, laid out like the tagger palette: AI button and pack in
// the header; group tabs (with the AI group first while it has results or is
// running); category sub-tabs, or Flat view with category labels; "+ All";
// search (./palette-search.js, the same session as the tagger palette:
// fuzzy ranking, highlight, ↑/↓/Enter/Escape, type-to-search inside the
// overlay); chips that reflect the Focus Mode tag states. The pack <select>
// also gets the wheel ghost scroll reel (pack-ghost-scroll.js), drawn inside
// the overlay and closed first by Escape (api.pushDismissable).
// Click: active → remove, absent or muted → add (muting is on the badges).
import { formatTag } from "../../shared/tags.js";
import { state } from "../state.js";
import { emit, on, EVENTS } from "../events.js";
import { getActivePack, selectCategory, selectGroup, selectPack } from "../palettes.js";
import { addTags, getTagState, toggleAllTags, togglePaletteTag } from "../focus-tags.js";
import { isEditableTarget } from "../page.js";
import { canStopAnalysis, getAnalysisKind, getAnalysisPhase, getAnalysisStatus, getSuggestedEntries, getSuggestedTags, getSuggestionDetail } from "../ai-analysis.js";
import { toggleMediaAnalysis } from "../media-analysis.js";
import { el, button, ICONS } from "./dom.js";
import { createEmptyMessage, createTagChip } from "./chips.js";
import { attachScrollArrows, enableWheelScrolling } from "./scroll-arrows.js";
import { attachGhostScroll } from "./pack-ghost-scroll.js";
import { createPaletteSearch } from "./palette-search.js";

const STATE_ICONS = { active: "−", muted: "+", none: "+" };
const STATE_TITLES = { active: "Active: click to remove", muted: "Muted in the tag list: click to switch on", none: "Click to add" };
const AI_CATEGORY_LABEL = "Suggestions";

function applyChipState(chip) {
  const tagState = getTagState(chip.dataset.tag);
  chip.classList.toggle("active", tagState === "active");
  chip.classList.toggle("muted", tagState === "muted");
  chip.title = `${chip.dataset.location ? `${chip.dataset.location} · ` : ""}${STATE_TITLES[tagState]}`;
  const icon = chip.querySelector(".icon");
  if (icon) icon.textContent = STATE_ICONS[tagState];
}

function chip(tag, location, { score = null, isHighlighted = false } = {}) {
  const element = createTagChip(tag, { onClick: togglePaletteTag, score, isHighlighted });
  if (location) element.dataset.location = location;
  applyChipState(element);
  return element;
}

const cleanTags = (tags) => [...new Set(tags.map(formatTag).filter(Boolean))];

export function createFocusPalettePanel(api) {
  const view = { aiActive: false };

  const packSelect = el("select", { className: "lazymod-input lm-focus-pack", attrs: { "aria-label": "Tag pack" } });
  const aiButton = button("AI", { iconPath: ICONS.ai, className: "lazymod-btn lm-focus-ai-button", title: "AI suggestions: analyze the page image or video with ComfyUI (WD14)" });
  const groupTabs = el("div", { className: "lazymod-tabs lazymod-palette-scroller lm-focus-groups", attrs: { role: "tablist", "aria-label": "Folder groups" } });
  const categoryTabs = el("div", { className: "lazymod-subtabs lm-focus-categories", attrs: { role: "tablist", "aria-label": "Categories" } });
  const flatInput = el("input", { attrs: { type: "checkbox" } });
  const flatLabel = el("label", { className: "lazymod-checkbox-option lm-focus-flat", title: "Show every category of the group, each under its label" }, [flatInput, el("span", { text: "Flat view" })]);
  const allToggle = el("button", { className: "lazymod-btn lm-focus-all-toggle lm-focus-group-all", text: "+ All", attrs: { type: "button", "aria-pressed": "false" } });
  const filterInput = el("input", {
    className: "lazymod-input lm-focus-filter",
    attrs: { type: "search", placeholder: "Search this pack…", "aria-label": "Search tags in this pack", autocomplete: "off" },
  });
  const body = el("div", { className: "lm-focus-palette-body" });

  const element = el("section", { className: "lm-focus-panel lm-focus-palette-panel", attrs: { "aria-label": "Palette" } }, [
    el("div", { className: "lm-focus-panel-header" }, [el("h2", { className: "lazymod-title", text: "Palette" }), packSelect, aiButton]),
    el("div", { className: "lm-focus-group-row" }, [groupTabs, flatLabel, allToggle]),
    categoryTabs,
    filterInput,
    body,
  ]);
  enableWheelScrolling(groupTabs);
  // The strip must be in the DOM before its arrows wrap it.
  attachScrollArrows(groupTabs);

  const isFlat = () => api.getPrefs().paletteFlat === true;
  const hasAiGroup = () => getAnalysisPhase() !== "idle";

  /** Tags "+ All" acts on: AI suggestions, the active category, or the whole group (flat). */
  function visibleTags(pack) {
    if (view.aiActive) return getAnalysisPhase() === "done" ? getSuggestedTags() : [];
    const categories = pack?.groups[state.paletteData.activeGroup] || {};
    return cleanTags(isFlat() ? Object.values(categories).flat() : categories[state.paletteData.activeCategory] || []);
  }

  function renderAllToggle(pack) {
    const tags = visibleTags(pack);
    const allActive = tags.length > 0 && tags.every((tag) => getTagState(tag) === "active");
    allToggle.disabled = tags.length === 0 || search.isSearching();
    allToggle.textContent = allActive ? "− All" : "+ All";
    allToggle.title = allActive ? "Remove all visible tags" : "Add all visible tags";
    allToggle.setAttribute("aria-pressed", String(allActive));
  }

  function renderAiButton() {
    const busy = getAnalysisPhase() === "busy";
    const stoppable = canStopAnalysis();
    aiButton.disabled = busy && !stoppable;
    aiButton.classList.toggle("is-busy", busy);
    if (busy) aiButton.setAttribute("aria-busy", "true");
    else aiButton.removeAttribute("aria-busy");
    aiButton.lastElementChild.textContent = stoppable ? "Stop" : busy ? "AI…" : "AI";
    aiButton.title = stoppable ? "Stop the video analysis (frames analyzed so far are kept)" : "AI suggestions: analyze the page image or video with ComfyUI (WD14)";
  }

  function renderPacks() {
    const { packs, activePackId } = state.paletteData;
    const entries = Object.entries(packs || {});
    packSelect.replaceChildren(...entries.map(([packId, pack]) => el("option", { text: pack.name, attrs: { value: packId, selected: packId === activePackId } })));
    if (!entries.length) packSelect.appendChild(el("option", { text: "No tag packs", attrs: { value: "", selected: true } }));
    packSelect.disabled = !entries.length;
  }

  function tab(className, label, active, onClick, attrs = {}) {
    return el("button", {
      className: `${className}${active ? " active" : ""}`,
      text: label,
      attrs: { type: "button", role: "tab", "aria-selected": String(active), ...attrs },
      on: { click: onClick },
    });
  }

  function renderGroups(pack) {
    if (!hasAiGroup()) view.aiActive = false;
    const tabs = [];
    if (hasAiGroup()) {
      const aiTab = tab("lazymod-tab lazymod-ai-tab", "AI", view.aiActive, () => {
        view.aiActive = true;
        render();
      });
      aiTab.dataset.state = getAnalysisPhase();
      tabs.push(aiTab);
    }
    Object.keys(pack?.groups || {}).forEach((groupName) => {
      tabs.push(
        tab("lazymod-tab", groupName, !view.aiActive && groupName === state.paletteData.activeGroup, () => {
          view.aiActive = false;
          selectGroup(groupName);
          emit(EVENTS.paletteChanged, { source: "focus" });
          render();
        }),
      );
    });
    groupTabs.replaceChildren(...tabs);
  }

  function renderCategories(pack) {
    categoryTabs.hidden = isFlat() || search.isSearching();
    if (view.aiActive) {
      categoryTabs.replaceChildren(tab("lazymod-subtab", AI_CATEGORY_LABEL, true, () => {}));
      return;
    }
    const categories = pack?.groups[state.paletteData.activeGroup] || {};
    const names = Object.keys(categories);
    if (names.length && !names.includes(state.paletteData.activeCategory)) state.paletteData.activeCategory = names[0];
    categoryTabs.replaceChildren(
      ...names.map((categoryName) =>
        tab("lazymod-subtab", categoryName, categoryName === state.paletteData.activeCategory, () => {
          selectCategory(categoryName);
          emit(EVENTS.paletteChanged, { source: "focus" });
          render();
        }),
      ),
    );
  }

  function aiContent() {
    const phase = getAnalysisPhase();
    const { message } = getAnalysisStatus();
    if (phase === "busy") return [el("p", { className: "lm-focus-ai-message", dataset: { state: "busy" }, text: message || "Analyzing the page image…" })];
    if (phase === "error") return [el("p", { className: "lm-focus-ai-message", dataset: { state: "error" }, text: message })];
    const entries = getSuggestedEntries();
    if (!entries.length) return [el("p", { className: "lm-focus-ai-message", dataset: { state: "empty" }, text: "No suggested tags above the thresholds." })];
    // Video: a note on how many frames the tags come from; each chip says how often.
    const note = getAnalysisKind() === "video" && message ? el("p", { className: "lm-focus-ai-message", dataset: { state: "note" }, text: message }) : null;
    return [note, el("div", { className: "lazymod-chips lm-focus-chips" }, entries.map(([tag, score]) => chip(tag, getSuggestionDetail(tag) || "AI suggestion", { score })))].filter(Boolean);
  }

  function category(name, tags) {
    const unique = cleanTags(tags);
    return el("div", { className: "lm-focus-category" }, [
      el("h3", { className: "lm-focus-category-title", text: name }, [el("span", { className: "lm-focus-meta", text: ` ${unique.length}` })]),
      el("div", { className: "lazymod-chips lm-focus-chips" }, unique.map((tag) => chip(tag, name))),
    ]);
  }

  function renderBody(pack) {
    body.replaceChildren();
    if (search.isSearching() && pack) {
      const results = search.getResults();
      const highlighted = search.getHighlightedIndex();
      const chips = el(
        "div",
        { className: "lazymod-chips lm-focus-chips" },
        results.map((result, index) => chip(result.tag, `${result.groupName} / ${result.categoryName}`, { isHighlighted: index === highlighted })),
      );
      if (!results.length) chips.appendChild(createEmptyMessage("No matching tags found."));
      body.appendChild(chips);
      return;
    }
    if (view.aiActive) {
      body.append(...(isFlat() ? [el("div", { className: "lm-focus-category" }, [el("h3", { className: "lm-focus-category-title", text: AI_CATEGORY_LABEL }), ...aiContent()])] : aiContent()));
      return;
    }
    if (!pack) {
      body.appendChild(createEmptyMessage("No tag packs. Import a JSON pack in the tagger to get started."));
      return;
    }
    const categories = pack.groups[state.paletteData.activeGroup] || {};
    if (isFlat()) {
      Object.entries(categories).forEach(([name, tags]) => body.appendChild(category(name, tags)));
      return;
    }
    const tags = categories[state.paletteData.activeCategory] || [];
    body.appendChild(el("div", { className: "lazymod-chips lm-focus-chips" }, cleanTags(tags).map((tag) => chip(tag, state.paletteData.activeCategory))));
  }

  function render() {
    if (!state.paletteData) return;
    const pack = getActivePack();
    if (pack && !pack.groups[state.paletteData.activeGroup]) {
      state.paletteData.activeGroup = Object.keys(pack.groups)[0];
    }
    flatInput.checked = isFlat();
    renderPacks();
    renderAiButton();
    renderGroups(pack);
    renderCategories(pack);
    renderBody(pack);
    renderAllToggle(pack);
  }

  // Ghost scroll on the pack <select>; its native list stays untouched.
  const ghostReel = el("div", { className: "lazymod-ghost-list lm-focus-ghost-list", id: "lm-focus-ghost-list", hidden: true, attrs: { role: "listbox", "aria-label": "Tag packs" } });
  api.root.appendChild(ghostReel);
  let releaseEscape = null;
  const reel = attachGhostScroll({
    trigger: packSelect,
    list: ghostReel,
    isBlocked: () => packSelect.disabled,
    onOpen: () => {
      releaseEscape ??= api.pushDismissable(() => reel.close());
    },
    onClose: () => {
      releaseEscape?.();
      releaseEscape = null;
    },
  });

  packSelect.addEventListener("change", () => {
    if (!selectPack(packSelect.value)) return;
    view.aiActive = false;
    emit(EVENTS.paletteChanged, { source: "focus" });
    render();
  });
  aiButton.addEventListener("click", () => {
    if (canStopAnalysis()) {
      toggleMediaAnalysis();
      return;
    }
    view.aiActive = true;
    // Show the AI group, not search results.
    search.clear({ silent: true });
    toggleMediaAnalysis();
    render();
  });
  flatInput.addEventListener("change", () => {
    api.setPref("paletteFlat", flatInput.checked);
    render();
  });
  allToggle.addEventListener("click", () => toggleAllTags(visibleTags(getActivePack())));

  const search = createPaletteSearch({
    input: filterInput,
    render: () => {
      const pack = getActivePack();
      renderCategories(pack);
      renderBody(pack);
      renderAllToggle(pack);
    },
    // Enter adds (or switches on a muted tag); it never removes.
    addTag: (tag) => addTags([tag]),
  });
  // Escape with an empty search falls through to the close shortcut.
  filterInput.addEventListener("keydown", (event) => {
    if (!search.handleInputKey(event)) return;
    event.preventDefault();
    event.stopPropagation();
  });
  // Type-to-search inside the overlay. Registered on the root before Focus
  // Mode's own key isolation, so a used key (e.g. Escape that clears the
  // search) never reaches the close shortcut.
  const handleTypeToSearch = (event) => {
    if (shouldIgnoreTypeToSearch(event) || !search.handleTypeKey(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  api.root.addEventListener("keydown", handleTypeToSearch);
  // Focus Mode is modal, but focus can still fall out of it onto the page
  // (a clicked badge or chip is redrawn). Those keys search too. Capture on
  // document runs before the cooperative close shortcut (document, bubble);
  // with strict capture (window) the shortcut still goes first. The tagger's
  // own type-to-search is off while Focus Mode is open.
  document.addEventListener(
    "keydown",
    (event) => {
      if (state.focusModeActive && !event.composedPath().includes(api.root)) handleTypeToSearch(event);
    },
    true,
  );

  function shouldIgnoreTypeToSearch(event) {
    const path = event.composedPath();
    return (
      event.isComposing ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      !state.focusModeActive ||
      state.recordingShortcut ||
      state.chipMenuOpen ||
      // A bare-key close shortcut still closes; Escape first clears the search.
      (event.key !== "Escape" && api.isCloseShortcut(event)) ||
      // The palette is hidden by the layout.
      !element.getClientRects().length ||
      path.some(isEditableTarget) ||
      // Space still activates the focused button or video.
      (event.key === " " && path[0] instanceof Element && Boolean(path[0].closest("button, a, video, summary, [role='button'], [role='tab'], [role='option']")))
    );
  }

  on(EVENTS.focusTagsChanged, () => {
    element.querySelectorAll(".lazymod-chip").forEach(applyChipState);
    renderAllToggle(getActivePack());
  });
  // A run started anywhere (e.g. Focus Mode's video view) shows the AI group.
  let lastPhase = getAnalysisPhase();
  on(EVENTS.aiSuggestionsChanged, ({ phase }) => {
    if (phase === "busy" && lastPhase !== "busy") view.aiActive = true;
    lastPhase = phase;
    if (state.focusModeActive) render();
  });
  on(EVENTS.blacklistChanged, () => {
    if (state.focusModeActive && view.aiActive) render();
  });
  on(EVENTS.paletteChanged, ({ source }) => {
    if (source !== "focus" && state.focusModeActive) render();
  });

  return { element, render };
}
