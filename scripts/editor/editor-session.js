// Editor page lifecycle shared by every mode (palette, site profiles, AI
// blacklist): the last saved text, unsaved-change tracking, the status line,
// parsing errors, saving, and Revert (discard unsaved changes, with a second
// click to confirm). Modes only load, parse, and build what to store.

// How long "Discard changes?" waits for the confirming click.
const REVERT_CONFIRM_MS = 5000;
const REVERT_LABEL = "Revert";
const REVERT_CONFIRM_LABEL = "Discard changes?";

/**
 * `editor` is the code editor (`createCodeEditor`), `controls` the buttons
 * enabled only while the content is loaded and not saving (Save, Format,
 * Save as new palette), `revertButton` the Revert button.
 */
export function createEditorSession({ editor, textarea, status, controls, revertButton }) {
  let savedText = "";
  let ready = false;
  let busy = false;
  let confirmTimer = 0;

  function setStatus(message, state = "") {
    status.textContent = message;
    status.dataset.state = state;
  }

  const isDirty = () => ready && textarea.value !== savedText;

  function cancelRevert() {
    if (!confirmTimer) return false;
    clearTimeout(confirmTimer);
    confirmTimer = 0;
    revertButton.classList.remove("is-confirming");
    revertButton.textContent = REVERT_LABEL;
    return true;
  }

  function updateControls() {
    controls.forEach((button) => {
      button.disabled = !ready || busy;
    });
    revertButton.disabled = !ready || busy || !isDirty();
    if (revertButton.disabled) cancelRevert();
  }

  /** "Unsaved changes" or "Ready", after the content changed. */
  function showChangeState() {
    if (isDirty()) setStatus("Unsaved changes", "dirty");
    else setStatus("Ready");
  }

  /**
   * `text` is the saved state; the editor shows `current` (by default the
   * saved text). Used after loading and saving, and when a mode changes how
   * the same data is written (easyJson).
   */
  function setSaved(text, current = text) {
    savedText = text;
    editor.setValue(current);
    updateControls();
  }

  /** First content after loading: enables editing. */
  function start(text) {
    ready = true;
    textarea.disabled = false;
    setSaved(text);
    setStatus("Ready");
    textarea.focus();
  }

  /** Call after the user changed the text (typing, Tab, Format). */
  function contentChanged() {
    cancelRevert();
    updateControls();
    showChangeState();
  }

  /**
   * Runs `parse()`; on error shows "<invalidLabel>: <message>" and returns
   * undefined, so every mode reports invalid input the same way.
   */
  function parse(parseText, invalidLabel) {
    try {
      return parseText();
    } catch (error) {
      setStatus(`${invalidLabel}: ${error.message}`, "error");
      textarea.focus();
      return undefined;
    }
  }

  /**
   * Stores `values`; on success calls `onSaved()` (which sets the new saved
   * text) and shows `savedMessage`. Resolves to true when saved.
   */
  async function persist(values, { failureLabel, savedMessage, onSaved }) {
    busy = true;
    cancelRevert();
    updateControls();
    setStatus("Saving…");
    try {
      await chrome.storage.local.set(values);
      onSaved();
      setStatus(savedMessage, "saved");
      return true;
    } catch (error) {
      setStatus(`${failureLabel}: ${error.message}`, "error");
      return false;
    } finally {
      busy = false;
      updateControls();
    }
  }

  /**
   * Revert button: the first click asks for confirmation, the second (within
   * a few seconds) puts back the last saved text. `onReverted` lets the mode
   * reset its own draft state.
   */
  function requestRevert(onReverted) {
    if (!isDirty() || busy) return;
    if (!confirmTimer) {
      revertButton.classList.add("is-confirming");
      revertButton.textContent = REVERT_CONFIRM_LABEL;
      setStatus("Click “Discard changes?” again to drop your unsaved changes and go back to the last saved version.", "dirty");
      confirmTimer = setTimeout(() => {
        cancelRevert();
        showChangeState();
      }, REVERT_CONFIRM_MS);
      return;
    }
    cancelRevert();
    onReverted?.();
    editor.setValue(savedText);
    updateControls();
    setStatus("Reverted to the last saved version", "saved");
    textarea.focus();
  }

  /** Escape: cancels a pending Revert confirmation. Returns true if there was one. */
  function cancelPendingRevert() {
    if (!cancelRevert()) return false;
    showChangeState();
    return true;
  }

  /** Loading failed: the editor stays disabled and shows why. */
  function fail(message) {
    ready = false;
    textarea.disabled = true;
    updateControls();
    setStatus(message, "error");
  }

  return {
    setStatus,
    isDirty,
    canRun: () => ready && !busy,
    start,
    setSaved,
    contentChanged,
    showChangeState,
    parse,
    persist,
    requestRevert,
    cancelPendingRevert,
    fail,
  };
}
