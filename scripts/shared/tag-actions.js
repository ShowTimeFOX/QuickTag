// Quick tag actions shared by the content script and the background script
// (context menu "Add to my palette" / "Blacklist tag", right-click on a tag
// chip): parsing selected text into tags, adding tags to the Inbox › Quick
// add category of the active pack, and adding tags to the AI blacklist.
// Pure functions on plain data; no DOM and no storage access.
import { isRecord } from "./validation.js";
import { formatTag, normalizeTagList, splitTagText } from "./tags.js";

/** Where quick-added tags go in the active pack (created when missing, the group last). */
export const QUICK_ADD_GROUP = "Inbox";
export const QUICK_ADD_CATEGORY = "Quick add";
/** The pack created when there is no pack at all. */
export const QUICK_ADD_PACK_NAME = "My tags";
/** Larger selections are refused, so selecting a whole page does not flood the pack. */
export const MAX_ACTION_TAGS = 100;

const LIST_PREVIEW = 5;

/**
 * Tags in selected text: lines and commas always separate tags; inside them,
 * the site's tag separator applies (like the page's tag field), so on a site
 * that separates tags with spaces "blue eyes" is two tags, and with ", " it is
 * "blue_eyes". Formatted and without duplicates.
 */
export function splitSelectionTags(text, separator) {
  return normalizeTagList(
    String(text ?? "")
      .split(/[\r\n,]+/)
      .flatMap((part) => splitTagText(part, separator)),
  );
}

const preview = (tags) => (tags.length > LIST_PREVIEW ? `${tags.slice(0, LIST_PREVIEW).join(", ")}, +${tags.length - LIST_PREVIEW} more` : tags.join(", "));
const count = (number) => `${number} ${number === 1 ? "tag" : "tags"}`;

/** A message for an empty or oversized selection, or null when `tags` can be used. */
export function checkActionTags(tags) {
  if (!tags.length) return { message: "No tags found in the selection.", state: "error" };
  if (tags.length > MAX_ACTION_TAGS) return { message: `That is ${tags.length} tags. Select at most ${MAX_ACTION_TAGS} at once.`, state: "error" };
  return null;
}

/**
 * Adds `tags` to the Inbox › Quick add category of the active pack in
 * `paletteData` (decoded palette data, or null before the first start).
 * Tags already anywhere in that pack are skipped. Creates the category (and
 * the Inbox group, placed last) when needed, and a "My tags" pack when there
 * is no pack. Returns `{ paletteData, packName, added, existing }`;
 * `paletteData` is a new object when anything was added, else the input.
 */
export function addTagsToQuickAdd(paletteData, tags, newPackId) {
  const data = isRecord(paletteData) ? paletteData : {};
  const packs = isRecord(data.packs) ? data.packs : {};
  let packId = packs[data.activePackId] ? data.activePackId : Object.keys(packs)[0];
  let pack = packId ? packs[packId] : null;
  if (!pack) {
    packId = newPackId;
    pack = { name: QUICK_ADD_PACK_NAME, groups: {} };
  }
  const groups = isRecord(pack.groups) ? pack.groups : {};
  const known = new Set(
    Object.values(groups)
      .flatMap((categories) => (Array.isArray(categories) ? categories : isRecord(categories) ? Object.values(categories).flat() : []))
      .filter((tag) => typeof tag === "string")
      .map(formatTag),
  );
  const added = tags.filter((tag) => !known.has(tag));
  const existing = tags.filter((tag) => known.has(tag));
  const packName = pack.name || packId;
  if (!added.length) return { paletteData, packName, added, existing };

  const inbox = isRecord(groups[QUICK_ADD_GROUP]) ? groups[QUICK_ADD_GROUP] : {};
  const quickAdd = Array.isArray(inbox[QUICK_ADD_CATEGORY]) ? inbox[QUICK_ADD_CATEGORY] : [];
  const nextPack = { ...pack, groups: { ...groups, [QUICK_ADD_GROUP]: { ...inbox, [QUICK_ADD_CATEGORY]: [...quickAdd, ...added] } } };
  const isNewPack = !packs[packId];
  const next = { ...data, packs: { ...packs, [packId]: nextPack } };
  if (isNewPack) Object.assign(next, { activePackId: packId, activeGroup: QUICK_ADD_GROUP, activeCategory: QUICK_ADD_CATEGORY, defaultPacksLoaded: true });
  return { paletteData: next, packName, added, existing };
}

/** Adds `tags` to `blacklist` (formatted, no duplicates). Returns `{ blacklist, added, existing }`. */
export function addTagsToBlacklist(blacklist, tags) {
  const current = normalizeTagList(Array.isArray(blacklist) ? blacklist : []);
  const known = new Set(current);
  const added = tags.filter((tag) => !known.has(tag));
  return { blacklist: added.length ? [...current, ...added] : current, added, existing: tags.filter((tag) => known.has(tag)) };
}

/** The status message for `addTagsToQuickAdd`'s result: `{ message, state }`. */
export function describeQuickAdd({ packName, added, existing }) {
  const location = `${QUICK_ADD_GROUP} › ${QUICK_ADD_CATEGORY}`;
  if (!added.length) return { message: `Already in ${packName}: ${preview(existing)}. Nothing was added.`, state: "info" };
  const skipped = existing.length ? ` Already in the pack: ${preview(existing)}.` : "";
  return { message: `Added ${count(added.length)} to ${location} in ${packName}: ${preview(added)}.${skipped}`, state: "success" };
}

/** The status message for `addTagsToBlacklist`'s result: `{ message, state }`. */
export function describeBlacklist({ added, existing }) {
  if (!added.length) return { message: `Already blacklisted: ${preview(existing)}.`, state: "info" };
  const skipped = existing.length ? ` Already blacklisted: ${preview(existing)}.` : "";
  return { message: `Blacklisted ${count(added.length)}: ${preview(added)}. AI will not suggest ${added.length === 1 ? "it" : "them"}.${skipped}`, state: "success" };
}
