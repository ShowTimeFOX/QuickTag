// Palette search session shared by the tagger palette and the Focus Mode
// palette, so both search the same way:
// - matching and ranking: searchActivePack (../fuzzy-search.js), best 60;
// - the first result is highlighted; ↑/↓ move the highlight (wrapping),
//   Enter adds the highlighted tag, Escape clears a non-empty search;
// - type-to-search: typing outside an editable field builds the query
//   (Backspace deletes, the buffer restarts after a 1 s pause).
// Each view decides when type-to-search applies and what "add" means.
import { formatTag } from "../../shared/tags.js";
import { searchActivePack } from "../palettes.js";

const TYPE_TO_SEARCH_RESET_MS = 1000;
const NO_RESULTS = Object.freeze([]);

/**
 * `input`: the search field (kept in sync with the query).
 * `render()`: redraws the results after a query or highlight change.
 * `addTag(tag)`: adds the highlighted result (Enter).
 * `onTypeStart()`: optional, runs before type-to-search changes the query.
 */
export function createPaletteSearch({ input, render, addTag, onTypeStart = () => {} }) {
  const session = { query: "", highlighted: 0, typeBuffer: "", typeResetTimer: null };

  /** A query that formats to nothing (only spaces) is not a search. */
  const isSearching = () => Boolean(formatTag(session.query));
  const getResults = () => (isSearching() ? searchActivePack(session.query) : NO_RESULTS);

  function setQuery(query, { silent = false } = {}) {
    session.query = query;
    session.highlighted = 0;
    if (input.value !== query) input.value = query;
    if (!silent) render();
  }

  function resetTypeBuffer() {
    session.typeBuffer = "";
    clearTimeout(session.typeResetTimer);
  }

  /** Empties the search; `silent` skips the redraw (the caller renders). */
  function clear(options) {
    resetTypeBuffer();
    setQuery("", options);
  }

  function addHighlighted() {
    const result = getResults()[session.highlighted];
    if (result) addTag(result.tag);
  }

  /** Moves the highlight; returns false when there are no results. */
  function moveHighlight(direction) {
    const results = getResults();
    if (!results.length) return false;
    session.highlighted = (session.highlighted + direction + results.length) % results.length;
    render();
    return true;
  }

  /** Keydown in the search field. Returns true when the key was handled. */
  function handleInputKey(event) {
    if (event.isComposing) return false;
    if (event.key === "Escape") {
      if (!session.query) return false;
      clear();
      return true;
    }
    if (event.key === "Enter") addHighlighted();
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") moveHighlight(event.key === "ArrowDown" ? 1 : -1);
    else return false;
    return true;
  }

  /**
   * Keydown outside an editable field (the caller checks that). Returns true
   * when the key was used for the search; the caller then stops the event.
   */
  function handleTypeKey(event) {
    if (event.key === "Escape" && session.query) {
      clear();
      return true;
    }
    if (event.key === "Backspace" && session.query) {
      session.typeBuffer = session.typeBuffer.slice(0, -1);
      clearTimeout(session.typeResetTimer);
      setQuery(session.query.slice(0, -1));
      return true;
    }
    if (event.key === "Enter" && session.query) {
      addHighlighted();
      return true;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") return moveHighlight(event.key === "ArrowDown" ? 1 : -1);
    if (event.key.length !== 1) return false;

    onTypeStart();
    session.typeBuffer = `${session.typeBuffer}${event.key}`;
    setQuery(session.typeBuffer);
    clearTimeout(session.typeResetTimer);
    session.typeResetTimer = setTimeout(() => {
      session.typeBuffer = "";
    }, TYPE_TO_SEARCH_RESET_MS);
    return true;
  }

  input.addEventListener("input", () => {
    resetTypeBuffer();
    setQuery(input.value);
  });

  return {
    isSearching,
    getResults,
    getHighlightedIndex: () => session.highlighted,
    clear,
    handleInputKey,
    handleTypeKey,
  };
}
