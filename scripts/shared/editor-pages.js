// The code/JSON editor page (pages/palette-editor.html): its modes, the
// address of each mode, and where its tab opens. Every place that opens the
// editor goes through these (content script → background `openEditor`
// message → `editorPagePath`), and the editor page reads its own address
// with `readEditorQuery`. No window/document access (the background imports it).

export const EDITOR_PAGE = "pages/palette-editor.html";

/** Editor modes: a tag pack (`packId` required), the site profiles, the AI blacklist. */
export const EDITOR_MODES = Object.freeze({
  palette: "palette",
  siteConfigs: "site-configs",
  aiBlacklist: "ai-blacklist",
});

const MODE_VALUES = Object.values(EDITOR_MODES);

/** The extension path of the editor for `{ mode, packId }`, or null when the request is invalid. */
export function editorPagePath({ mode, packId } = {}) {
  if (mode === EDITOR_MODES.palette) {
    return typeof packId === "string" && packId ? `${EDITOR_PAGE}?packId=${encodeURIComponent(packId)}` : null;
  }
  return MODE_VALUES.includes(mode) ? `${EDITOR_PAGE}?mode=${mode}` : null;
}

/** `{ mode, packId }` from the editor page's query string; unknown modes are the palette mode. */
export function readEditorQuery(search) {
  const params = new URLSearchParams(search);
  const mode = params.get("mode");
  return { mode: MODE_VALUES.includes(mode) ? mode : EDITOR_MODES.palette, packId: params.get("packId") };
}

/**
 * `chrome.tabs.create` options that put a new tab right after `sourceTab` in
 * its window, or `{}` (the browser's default place) when there is no usable
 * source tab.
 */
export function tabPlacementAfter(sourceTab) {
  if (!sourceTab || !Number.isInteger(sourceTab.index) || sourceTab.index < 0) return {};
  const placement = { index: sourceTab.index + 1 };
  if (Number.isInteger(sourceTab.windowId) && sourceTab.windowId >= 0) placement.windowId = sourceTab.windowId;
  return placement;
}
