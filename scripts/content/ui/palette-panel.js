// Palette view: group/category tabs (or Flat view with category labels), tag
// chips, fuzzy search and type-to-search (./palette-search.js, shared with the
// Focus Mode palette) when focus is outside an editable field,
// and the AI group: the AI button analyzes the page image or video (a video
// run can be stopped with the same button), and its suggested tags appear as
// an extra group at the start of the group tabs (never saved into the pack).
// The analysis lives in ../ai-analysis.js and ../media-analysis.js.
import { LOG_PREFIX, STORAGE_KEYS } from "../../shared/constants.js";
import { formatTag } from "../../shared/tags.js";
import { onLocalStorageChange } from "../../shared/storage.js";
import { decodePaletteData } from "../../shared/palette.js";
import { state } from "../state.js";
import { emit, on, EVENTS } from "../events.js";
import { addTagToMain, getMainTags, isEditableTarget, setMainTags } from "../page.js";
import { canStopAnalysis, getAnalysisKind, getAnalysisPhase, getAnalysisStatus, getSuggestedEntries, getSuggestedTags, getSuggestionDetail } from "../ai-analysis.js";
import { toggleMediaAnalysis } from "../media-analysis.js";
import { requestEditor } from "../messaging.js";
import { EDITOR_MODES } from "../../shared/editor-pages.js";
import {
  exportActivePack,
  getActivePack,
  getVisiblePaletteTags,
  importPackFile,
  selectCategory,
  selectGroup,
} from "../palettes.js";
import { $, $$, shell, setIconPath, ICON_PATHS } from "./shell.js";
import { createEmptyMessage, createTagChip, syncChipStates } from "./chips.js";
import { el } from "./dom.js";
import { isMainTabActive, showMainTab } from "./tabs.js";
import { setTaggerCollapsed } from "./window-controls.js";
import { attachScrollArrows, enableWheelScrolling } from "./scroll-arrows.js";
import { createPaletteSearch } from "./palette-search.js";

const NO_PACKS_MESSAGE = "No tag packs. Import a JSON pack to get started.";

export const AI_GROUP_LABEL = "AI";
const AI_CATEGORY_LABEL = "Suggestions";

const view = {
  flatView: false,
  /** The AI group is shown (view state only; selecting a pack group clears it). */
  aiActive: false,
};

/** The search session (created by initPalettePanel). */
let search = null;
const isSearching = () => Boolean(search?.isSearching());

function createTabButton(className, label, isActive, onClick) {
  const tab = document.createElement("button");
  tab.type = "button";
  tab.className = className;
  tab.classList.toggle("active", isActive);
  tab.textContent = label;
  tab.onclick = onClick;
  return tab;
}

// --- AI group ---

function hasAiGroup() {
  return getAnalysisPhase() !== "idle";
}

/** The AI button shows the analysis state (spinner and "AI…" while running; "Stop" during a video run). */
function renderAiButton() {
  const button = $("#lm-fetch-ai");
  const busy = getAnalysisPhase() === "busy";
  const stoppable = canStopAnalysis();
  button.disabled = busy && !stoppable;
  button.classList.toggle("is-busy", busy);
  if (busy) button.setAttribute("aria-busy", "true");
  else button.removeAttribute("aria-busy");
  button.querySelector("span").textContent = stoppable ? "Stop" : busy ? "AI…" : "AI";
  button.title = stoppable
    ? "Stop the video analysis (frames analyzed so far are kept)"
    : busy
      ? "Analyzing the page image…"
      : "AI suggestions: analyze the page image or video with ComfyUI (WD14)";
}

/** Chips (or a loading / empty / error message) for the AI group. */
function appendAiContent(container, mainTags) {
  const phase = getAnalysisPhase();
  const { message } = getAnalysisStatus();
  if (phase === "busy") {
    container.appendChild(el("div", { className: "lazymod-empty lazymod-ai-message", dataset: { state: "busy" }, text: message || "Analyzing the page image…" }));
    return;
  }
  if (phase === "error") {
    container.appendChild(el("div", { className: "lazymod-empty lazymod-ai-message", dataset: { state: "error" }, text: message }));
    return;
  }
  const entries = getSuggestedEntries();
  if (!entries.length) {
    container.appendChild(el("div", { className: "lazymod-empty lazymod-ai-message", dataset: { state: "empty" }, text: "No suggested tags above the thresholds." }));
    return;
  }
  // Video: how many frames the tags come from.
  if (getAnalysisKind() === "video" && message) container.appendChild(el("div", { className: "lazymod-ai-note", text: message }));
  entries.forEach(([tag, score]) =>
    container.appendChild(createTagChip(tag, { isActive: mainTags.includes(tag), score, title: getSuggestionDetail(tag) || "AI suggestion" })),
  );
}

// --- Rendering ---

/** Tags "+ All" acts on: the AI suggestions, or the visible palette tags. */
function getVisibleTags() {
  if (view.aiActive) return getAnalysisPhase() === "done" ? getSuggestedTags() : [];
  return getVisiblePaletteTags(view.flatView);
}

function updatePaletteToggleButton() {
  const button = $("#lm-add-all-palette");
  if (!button) return;
  if (isSearching()) {
    button.hidden = true;
    return;
  }
  button.hidden = false;
  const visibleTags = getVisibleTags();
  const mainTags = getMainTags();
  const allSelected = visibleTags.length > 0 && visibleTags.every((tag) => mainTags.includes(tag));

  button.disabled = visibleTags.length === 0;
  button.title = allSelected ? "Remove all visible tags" : "Add all visible tags";
  button.setAttribute("aria-pressed", String(allSelected));
  setIconPath(button, allSelected ? ICON_PATHS.minus : ICON_PATHS.plus);
  button.classList.toggle("lazymod-btn-danger", allSelected);
  button.classList.toggle("lazymod-btn-accent", !allSelected);
}

function renderUserChips() {
  const container = $("#lm-user-chips");
  if (!container) return;
  container.replaceChildren();
  const mainTags = getMainTags();
  const searchResults = isSearching() ? search.getResults() : null;
  const activePack = getActivePack();

  if (!searchResults && view.aiActive) {
    if (view.flatView) container.appendChild(el("div", { className: "lazymod-chip-group-label", text: AI_CATEGORY_LABEL }));
    appendAiContent(container, mainTags);
    updatePaletteToggleButton();
    return;
  }

  if (searchResults && searchResults.length === 0) {
    container.appendChild(createEmptyMessage(activePack ? "No matching tags found." : NO_PACKS_MESSAGE));
  } else if (!activePack) {
    container.appendChild(createEmptyMessage(NO_PACKS_MESSAGE));
  }

  if (!searchResults && activePack && view.flatView) {
    // Flat view: every category of the group, each under its label.
    Object.entries(activePack.groups[state.paletteData.activeGroup] || {}).forEach(([categoryName, tags]) => {
      const cleanTags = [...new Set(tags.map(formatTag).filter(Boolean))];
      container.appendChild(el("div", { className: "lazymod-chip-group-label", text: categoryName }));
      cleanTags.forEach((tag) => container.appendChild(createTagChip(tag, { isActive: mainTags.includes(tag), title: categoryName })));
    });
    updatePaletteToggleButton();
    return;
  }

  const tags = searchResults ? searchResults.map((result) => result.tag) : getVisiblePaletteTags(false);
  tags.forEach((tag, index) => {
    const result = searchResults?.[index];
    container.appendChild(
      createTagChip(tag, {
        isActive: mainTags.includes(tag),
        isHighlighted: Boolean(searchResults) && index === search.getHighlightedIndex(),
        title: result ? `${result.groupName} / ${result.categoryName}` : "",
      }),
    );
  });
  updatePaletteToggleButton();
}

function renderCategoriesUI() {
  const activePack = getActivePack();
  const tabsContainer = $("#lm-category-tabs");
  tabsContainer.hidden = view.flatView;
  tabsContainer.replaceChildren();
  if (view.aiActive) {
    if (!view.flatView) tabsContainer.appendChild(createTabButton("lazymod-subtab", AI_CATEGORY_LABEL, true, () => {}));
    renderUserChips();
    return;
  }
  if (!activePack) {
    renderUserChips();
    return;
  }

  const paletteData = state.paletteData;
  const categoryNames = Object.keys(activePack.groups[paletteData.activeGroup]);
  if (!categoryNames.includes(paletteData.activeCategory)) {
    paletteData.activeCategory = categoryNames[0];
  }
  if (!view.flatView) {
    categoryNames.forEach((categoryName) => {
      tabsContainer.appendChild(
        createTabButton("lazymod-subtab", categoryName, categoryName === paletteData.activeCategory, () => {
          selectCategory(categoryName);
          renderCategoriesUI();
        }),
      );
    });
  }
  renderUserChips();
}

/**
 * Re-renders the whole palette view from `state.paletteData` and announces
 * the change to other palette views (Focus Mode) unless `notify` is false.
 */
export function renderPalettePanel({ notify = true } = {}) {
  renderPaletteView();
  if (notify) emit(EVENTS.paletteChanged, { source: "tagger" });
}

function renderPaletteView() {
  const paletteData = state.paletteData;
  paletteData.packs = paletteData.packs || {};
  // The pack switcher (pack-browser.js) renders the pack list itself.

  // #lm-uninstall-pack belongs to the pack switcher (pack-browser.js).
  const activePack = getActivePack();
  $("#lm-edit-pack").disabled = !activePack;
  $("#lm-export-pack").disabled = !activePack;

  const groupTabs = $("#lm-palette-tabs");
  groupTabs.replaceChildren();
  renderAiButton();
  if (!hasAiGroup()) view.aiActive = false;
  if (hasAiGroup()) {
    const aiTab = createTabButton("lazymod-tab lazymod-ai-tab", AI_GROUP_LABEL, view.aiActive, () => {
      view.aiActive = true;
      renderPaletteView();
    });
    aiTab.dataset.state = getAnalysisPhase();
    aiTab.title = "AI suggestions for this page's image";
    groupTabs.appendChild(aiTab);
  }
  if (!activePack) {
    renderCategoriesUI();
    return;
  }

  const groupNames = Object.keys(activePack.groups);
  if (!groupNames.includes(paletteData.activeGroup)) {
    paletteData.activeGroup = groupNames[0];
  }
  groupNames.forEach((groupName) => {
    groupTabs.appendChild(
      createTabButton("lazymod-tab", groupName, !view.aiActive && groupName === paletteData.activeGroup, () => {
        view.aiActive = false;
        selectGroup(groupName);
        renderPalettePanel();
      }),
    );
  });
  renderCategoriesUI();
}

// --- Search ---

function shouldIgnoreTypeToSearch(event) {
  return (
    event.isComposing ||
    !state.extensionEnabled ||
    shell.windowEl.hidden ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    event.composedPath().some(isEditableTarget) ||
    isEditableTarget(document.activeElement) ||
    isEditableTarget(shell.root.activeElement) ||
    state.elementPickerActive ||
    state.recordingShortcut ||
    state.focusModeActive
  );
}

function consumeKey(event) {
  event.preventDefault();
  event.stopPropagation();
}

/** Typing anywhere on the page (outside inputs) starts a palette search. */
function handleTypeToSearch(event) {
  if (shouldIgnoreTypeToSearch(event)) return;
  if (search.handleTypeKey(event)) consumeKey(event);
}

// --- Pack controls ---

async function handleImportPack(event) {
  // The input is in the shadow root: browsers clear event.target after
  // dispatch, so keep a reference for the reset after the await.
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  try {
    await importPackFile(file);
    renderPalettePanel();
  } catch (error) {
    console.error(`${LOG_PREFIX} Could not import palette JSON:`, error);
    alert(`Could not import palette JSON: ${error.message}`);
  } finally {
    input.value = "";
  }
}

function handleToggleVisibleTags() {
  const visibleTags = getVisibleTags();
  if (visibleTags.length === 0) return;
  const current = getMainTags();
  const allSelected = visibleTags.every((tag) => current.includes(tag));
  setMainTags(allSelected ? current.filter((tag) => !visibleTags.includes(tag)) : [...new Set([...current, ...visibleTags])]);
}

export function initPalettePanel() {
  const searchInput = $("#lm-palette-search");
  search = createPaletteSearch({
    input: searchInput,
    render: renderUserChips,
    addTag: addTagToMain,
    onTypeStart: () => {
      if (!isMainTabActive()) showMainTab();
      setTaggerCollapsed(false);
    },
  });
  // The tagger window keeps Escape in its search field even when it is empty.
  searchInput.addEventListener("keydown", (event) => {
    if (search.handleInputKey(event) || event.key === "Escape") consumeKey(event);
  });
  document.addEventListener("keydown", handleTypeToSearch, true);

  $("#lm-flat-view").onchange = (event) => {
    view.flatView = event.target.checked;
    renderCategoriesUI();
  };

  $("#lm-edit-pack").onclick = () => {
    if (!getActivePack()) return;
    requestEditor(EDITOR_MODES.palette, state.paletteData.activePackId);
  };

  $$(".lazymod-palette-scroller").forEach((scroller) => {
    enableWheelScrolling(scroller);
    attachScrollArrows(scroller);
  });

  $("#lm-import-pack").onclick = () => $("#lm-pack-file").click();
  $("#lm-pack-file").onchange = handleImportPack;
  $("#lm-export-pack").onclick = exportActivePack;
  $("#lm-add-all-palette").onclick = handleToggleVisibleTags;
  // AI: analyze the page image and show the AI group.
  $("#lm-fetch-ai").onclick = () => {
    if (canStopAnalysis()) {
      toggleMediaAnalysis();
      return;
    }
    view.aiActive = true;
    // Show the AI group, not search results.
    search.clear({ silent: true });
    toggleMediaAnalysis();
    renderPaletteView();
  };
  // A run started anywhere (e.g. Focus Mode's video view) shows the AI group.
  let lastPhase = getAnalysisPhase();
  on(EVENTS.aiSuggestionsChanged, ({ phase }) => {
    if (phase === "busy" && lastPhase !== "busy") view.aiActive = true;
    lastPhase = phase;
    renderPaletteView();
  });
  on(EVENTS.blacklistChanged, () => {
    if (view.aiActive) renderUserChips();
  });

  on(EVENTS.tagsChanged, () => {
    syncChipStates($("#lm-user-chips"), getMainTags());
    updatePaletteToggleButton();
  });
  // Pack or group switched in another view (Focus Mode palette).
  on(EVENTS.paletteChanged, ({ source }) => {
    if (source !== "tagger") renderPalettePanel({ notify: false });
  });

  // Palette edits from the editor page or other tabs.
  onLocalStorageChange((changes) => {
    const updated = decodePaletteData(changes[STORAGE_KEYS.palettes]?.newValue);
    if (!updated || !updated.packs) return;
    state.paletteData = updated;
    renderPalettePanel();
  });
}
