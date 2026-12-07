// Palette (tag pack) mode of the editor page: JSON or easyJson, Save (this
// pack), and Save as new palette (a copy under a new ID and a free name; the
// source pack stays as it was saved). Saving reads the stored palettes first,
// so packs and tagger changes made while the editor was open are kept.
import { LOG_PREFIX, STORAGE_KEYS } from "../shared/constants.js";
import {
  createPackId,
  decodePack,
  decodePaletteData,
  encodePack,
  encodePaletteData,
  normalizePalettePack,
  serializePalettePack,
  uniquePackName,
} from "../shared/palette.js";
import { isRecord } from "../shared/validation.js";
import { editorPagePath, EDITOR_MODES } from "../shared/editor-pages.js";
import { parsePaletteEasy, serializePaletteEasy } from "./easy-json.js";

const LEGACY_STARTER_ID = "builtin-import";

/**
 * Legacy fallback for the pre-1.1 "builtin-import" pack. `data/import.json` is
 * no longer bundled (current defaults are data/character.json and
 * data/anthro.json), so this normally ends in a clear, non-fatal error.
 */
async function loadLegacyStarterPalette() {
  const unavailable = "This legacy starter palette is no longer bundled. Import a JSON tag pack in the tagger instead.";
  // Chrome rejects fetch() for a missing packaged file; Firefox resolves it
  // and rejects while reading the body (AbortError). Handle both.
  try {
    const response = await fetch(chrome.runtime.getURL("data/import.json"));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    console.warn(`${LOG_PREFIX} Legacy starter palette unavailable.`, error);
    throw new Error(unavailable);
  }
}

/** The stored palette data with a `packs` object (empty before the first start). */
async function readPaletteData() {
  const stored = await chrome.storage.local.get([STORAGE_KEYS.palettes, STORAGE_KEYS.builtinPaletteOverride]);
  const data = decodePaletteData(stored[STORAGE_KEYS.palettes]);
  return { stored, data: isRecord(data) && isRecord(data.packs) ? data : { ...(isRecord(data) ? data : {}), packs: {} } };
}

/** `data` with `packId` active and the tagger's group/category valid in `pack`. */
function withActivePack(data, packId, pack) {
  const activeGroup = pack.groups[data.activeGroup] ? data.activeGroup : Object.keys(pack.groups)[0];
  const activeCategory = pack.groups[activeGroup][data.activeCategory] ? data.activeCategory : Object.keys(pack.groups[activeGroup])[0];
  return { ...data, activePackId: packId, activeGroup, activeCategory };
}

/**
 * `elements`: the page's name line, the easyJson toggle, the Format button
 * label, and the JSON/EASYJSON label above the editor.
 */
export function createPaletteMode({ session, packId: initialPackId, elements }) {
  const { name: nameElement, easyJsonToggle, formatLabel, formatKind } = elements;
  let packId = initialPackId;
  let savedPack = null;
  // easyJson has no name line: the name it keeps while switching formats.
  let draftName = "";
  let easyJson = false;

  const serialize = (pack) => (easyJson ? serializePaletteEasy(pack) : serializePalettePack(pack));
  const kind = () => (easyJson ? "easyJson" : "JSON");
  const invalidLabel = () => (easyJson ? "Invalid easyJson" : "Invalid palette JSON");

  function showFormat() {
    formatKind.textContent = easyJson ? "EASYJSON" : "JSON";
    formatLabel.textContent = `Format ${kind()}`;
    easyJsonToggle.setAttribute("aria-pressed", String(easyJson));
    easyJsonToggle.textContent = `easyJson: ${easyJson ? "On" : "Off"}`;
  }

  /** `pack` is now the saved pack: shown in the header and as the saved text. */
  function showSavedPack(pack) {
    savedPack = pack;
    draftName = pack.name;
    nameElement.textContent = pack.name;
    session.setSaved(serialize(pack));
  }

  const parseText = (text) => (easyJson ? parsePaletteEasy(text, draftName) : normalizePalettePack(JSON.parse(text), draftName || savedPack.name));

  async function load() {
    if (!packId) throw new Error("Missing palette ID in the editor URL.");
    const { stored, data } = await readPaletteData();

    // Legacy sources: the pre-pack built-in palette override and `folders` data.
    let sourcePack = data.packs[packId];
    if (packId === LEGACY_STARTER_ID && stored[STORAGE_KEYS.builtinPaletteOverride]) {
      sourcePack = decodePack(stored[STORAGE_KEYS.builtinPaletteOverride]);
    }
    if (!sourcePack && packId === "legacy-saved" && data.folders) {
      sourcePack = { name: "My palettes", groups: data.folders };
    }
    if (!sourcePack && packId === LEGACY_STARTER_ID) {
      sourcePack = await loadLegacyStarterPalette();
    }
    if (!sourcePack) throw new Error("The selected palette could not be found.");

    const pack = normalizePalettePack(sourcePack, "Untitled palette");
    showFormat();
    easyJsonToggle.hidden = false;
    savedPack = pack;
    draftName = pack.name;
    nameElement.textContent = pack.name;
    session.start(serialize(pack));
  }

  /** Save: replaces this pack (and makes it the tagger's active pack, as before). */
  async function save(text) {
    const pack = session.parse(() => parseText(text), invalidLabel());
    if (!pack) return;
    const { data } = await readPaletteData();
    const nextData = withActivePack({ ...data, packs: { ...data.packs, [packId]: pack } }, packId, pack);
    const values = { [STORAGE_KEYS.palettes]: encodePaletteData(nextData) };
    if (packId === LEGACY_STARTER_ID) values[STORAGE_KEYS.builtinPaletteOverride] = encodePack(pack);
    await session.persist(values, {
      failureLabel: "Could not save palette",
      savedMessage: "Saved · tagger updated",
      onSaved: () => showSavedPack(pack),
    });
  }

  /**
   * Save as new palette: the edited pack becomes a new pack with a fresh ID
   * and a name no other pack uses, and the tagger's active pack. The source
   * pack keeps its saved state. The editor then edits the new pack.
   */
  async function saveAsNew(text) {
    const parsed = session.parse(() => parseText(text), invalidLabel());
    if (!parsed) return;
    const { data } = await readPaletteData();
    const sourceName = savedPack.name;
    const newPack = { ...parsed, name: uniquePackName(parsed.name, data.packs) };
    const newPackId = createPackId("copy", data.packs);
    const nextData = withActivePack({ ...data, packs: { ...data.packs, [newPackId]: newPack } }, newPackId, newPack);
    await session.persist(
      { [STORAGE_KEYS.palettes]: encodePaletteData(nextData) },
      {
        failureLabel: "Could not save the new palette",
        savedMessage: `Saved as new palette “${newPack.name}” · now active in the tagger; “${sourceName}” is unchanged`,
        onSaved: () => {
          packId = newPackId;
          history.replaceState(null, "", chrome.runtime.getURL(editorPagePath({ mode: EDITOR_MODES.palette, packId })));
          showSavedPack(newPack);
        },
      },
    );
  }

  /** Switches between JSON and easyJson, keeping unsaved edits (they must parse). */
  function toggleEasyJson(text) {
    const pack = session.parse(() => parseText(text), invalidLabel());
    if (!pack) return;
    draftName = pack.name;
    easyJson = !easyJson;
    showFormat();
    session.setSaved(serialize(savedPack), serialize(pack));
    session.showChangeState();
  }

  return {
    page: {
      documentTitle: "QuickTag Palette Editor",
      title: "Palette editor",
      name: "",
      footerNote: "Changes are saved in this browser and synced back to the tagger.",
      saveLabel: "Save palette",
    },
    load,
    save,
    saveAsNew,
    toggleEasyJson,
    kind,
    /** Formatted text; throws on invalid input. */
    format: (text) => (easyJson ? serializePaletteEasy(parsePaletteEasy(text, draftName)) : JSON.stringify(JSON.parse(text), null, 2)),
    onReverted: () => {
      draftName = savedPack.name;
    },
  };
}
