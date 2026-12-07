// Code/JSON editor page entry (pages/palette-editor.html). The address says
// what to edit (shared/editor-pages.js):
//   ?packId=<id>         tag pack (JSON or easyJson)
//   ?mode=site-configs   site profiles JSON
//   ?mode=ai-blacklist   AI blacklist JSON
// Every mode shares one lifecycle (editor/editor-session.js): Save, Revert
// (discard unsaved changes), Format, word wrap, and the unsaved-changes
// warning. The palette mode adds easyJson and Save as new palette.
import { LOG_PREFIX } from "./shared/constants.js";
import { EDITOR_MODES, readEditorQuery } from "./shared/editor-pages.js";
import { createCodeEditor } from "./editor/code-editor.js";
import { createEditorSession } from "./editor/editor-session.js";
import { createPaletteMode } from "./editor/palette-mode.js";
import { createAiBlacklistMode, createSiteConfigsMode } from "./editor/settings-modes.js";

const { mode: editorMode, packId } = readEditorQuery(window.location.search);

const textarea = document.querySelector("#palette-json");
const paletteName = document.querySelector("#palette-name");
const saveButton = document.querySelector("#save-button");
const saveAsNewButton = document.querySelector("#save-as-new-button");
const revertButton = document.querySelector("#revert-button");
const formatButton = document.querySelector("#format-button");
const wordWrapToggle = document.querySelector("#word-wrap-toggle");
const easyJsonToggle = document.querySelector("#easy-json-toggle");

const editor = createCodeEditor({
  container: document.querySelector(".code-editor"),
  textarea,
  lineNumbers: document.querySelector("#line-numbers"),
  activeLine: document.querySelector("#active-line"),
});

const session = createEditorSession({
  editor,
  textarea,
  status: document.querySelector("#editor-status"),
  controls: [saveButton, saveAsNewButton, formatButton],
  revertButton,
});

const elements = {
  name: paletteName,
  easyJsonToggle,
  formatLabel: document.querySelector("#format-label"),
  formatKind: document.querySelector(".editor-meta > span"),
};

function createMode() {
  if (editorMode === EDITOR_MODES.siteConfigs) return createSiteConfigsMode({ session, elements });
  if (editorMode === EDITOR_MODES.aiBlacklist) return createAiBlacklistMode({ session, elements });
  return createPaletteMode({ session, packId, elements });
}
const mode = createMode();

// Page labels for the mode.
document.title = mode.page.documentTitle;
document.querySelector("#editor-title").textContent = mode.page.title;
document.querySelector("#editor-footer-note").textContent = mode.page.footerNote;
document.querySelector("#save-label").textContent = mode.page.saveLabel;
if (mode.page.name) paletteName.textContent = mode.page.name;
saveAsNewButton.hidden = !mode.saveAsNew;

/** Runs `command(text)` only when the content is loaded and not being saved (buttons and shortcuts alike). */
const run = (command) => () => {
  if (session.canRun()) command(textarea.value);
};

const save = run((text) => mode.save(text));
const saveAsNew = run((text) => mode.saveAsNew?.(text));
const revert = run(() => session.requestRevert(mode.onReverted));
const format = run((text) => {
  const kind = mode.kind();
  const formatted = session.parse(() => mode.format(text), `Invalid ${kind}`);
  if (formatted === undefined) return;
  editor.setValue(formatted);
  session.contentChanged();
  session.setStatus(session.isDirty() ? `${kind} formatted · unsaved changes` : `${kind} formatted`, session.isDirty() ? "dirty" : "");
  textarea.focus();
});

saveButton.addEventListener("click", save);
saveAsNewButton.addEventListener("click", saveAsNew);
revertButton.addEventListener("click", revert);
formatButton.addEventListener("click", format);
easyJsonToggle.addEventListener(
  "click",
  run((text) => {
    mode.toggleEasyJson?.(text);
    textarea.focus();
  }),
);

wordWrapToggle.addEventListener("click", () => {
  const isWrapped = wordWrapToggle.getAttribute("aria-pressed") !== "true";
  wordWrapToggle.setAttribute("aria-pressed", String(isWrapped));
  wordWrapToggle.textContent = `Word wrap: ${isWrapped ? "On" : "Off"}`;
  editor.setWordWrap(isWrapped);
});

textarea.addEventListener("input", () => session.contentChanged());
textarea.addEventListener("keydown", (event) => {
  if (event.key !== "Tab") return;
  event.preventDefault();
  editor.insertIndent();
  session.contentChanged();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && session.cancelPendingRevert()) {
    event.preventDefault();
    return;
  }
  const modifier = event.ctrlKey || event.metaKey;
  if (!modifier) return;
  if (event.key.toLowerCase() === "s" || event.key === "Enter") {
    event.preventDefault();
    save();
  } else if (event.shiftKey && event.key.toLowerCase() === "f") {
    event.preventDefault();
    format();
  }
});

window.addEventListener("beforeunload", (event) => {
  if (!session.isDirty()) return;
  event.preventDefault();
  event.returnValue = "";
});

mode.load().catch((error) => {
  console.error(`${LOG_PREFIX} Could not load the editor:`, error);
  paletteName.textContent = "Editor unavailable";
  session.fail(error.message);
});
