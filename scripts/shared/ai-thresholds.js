// AI suggestion confidence thresholds per tag group (pure; used by the
// content script, the background script, and the backup import).
//
// The WD14 tagger node sorts its tags into groups, each with its own
// threshold input: "general" (threshold) and "character"
// (character_threshold). It returns only the tags above them, without scores,
// so every analysis request (image, each video frame, re-analysis) carries
// the resolved threshold of every group.
//
// Settings: the Default threshold (`lazymod_ai_threshold`, the single value
// used before groups existed) plus optional per-group values
// (`lazymod_ai_group_thresholds`). A group without its own value uses
// Default; so do suggestions whose group is unknown (score lists).
import { AI_THRESHOLD_RANGE } from "./constants.js";
import { isRecord } from "./validation.js";

/** Tag groups, in display order; `node` is the WD14 node input it sets. */
export const AI_TAG_GROUPS = Object.freeze([
  Object.freeze({ id: "general", label: "General", hint: "Content, clothing, pose, background", node: "threshold" }),
  Object.freeze({ id: "character", label: "Character", hint: "Named characters", node: "character_threshold" }),
]);

const GROUP_IDS = AI_TAG_GROUPS.map((group) => group.id);

export const DEFAULT_AI_THRESHOLD = 0.35;
/**
 * Group values used while `lazymod_ai_group_thresholds` is not saved: 0.85
 * for characters, the WD14 node's own default, which QuickTag always used
 * for them before thresholds per group existed.
 */
export const DEFAULT_AI_GROUP_THRESHOLDS = Object.freeze({ character: 0.85 });

/** A threshold within AI_THRESHOLD_RANGE (two decimals at most). */
export function isValidThreshold(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= AI_THRESHOLD_RANGE.min && value <= AI_THRESHOLD_RANGE.max && Math.abs(value * 100 - Math.round(value * 100)) < 1e-9;
}

/** Saved group values: an object of known group ids with valid thresholds (missing groups use Default). */
export function isValidGroupThresholds(value) {
  return isRecord(value) && Object.entries(value).every(([group, threshold]) => GROUP_IDS.includes(group) && isValidThreshold(threshold));
}

/**
 * The group values to use from what was saved: the defaults when nothing was
 * saved, else only the known groups with valid values (an invalid entry falls
 * back to Default instead of breaking analysis).
 */
export function normalizeGroupThresholds(saved) {
  if (saved === undefined || saved === null) return { ...DEFAULT_AI_GROUP_THRESHOLDS };
  if (!isRecord(saved)) return {};
  return Object.fromEntries(GROUP_IDS.filter((group) => isValidThreshold(saved[group])).map((group) => [group, saved[group]]));
}

/** The Default threshold from what was saved, or DEFAULT_AI_THRESHOLD. */
export function normalizeDefaultThreshold(saved) {
  return isValidThreshold(saved) ? saved : DEFAULT_AI_THRESHOLD;
}

/** `{ general, character }`: each group's own value, or `defaultThreshold`. */
export function resolveThresholds(defaultThreshold, groupThresholds = {}) {
  return Object.fromEntries(GROUP_IDS.map((group) => [group, isValidThreshold(groupThresholds[group]) ? groupThresholds[group] : defaultThreshold]));
}

/**
 * True if `thresholds` has a number from 0 to 1 for every group (what the
 * background script accepts from the content script).
 */
export function isValidResolvedThresholds(thresholds) {
  return isRecord(thresholds) && GROUP_IDS.every((group) => typeof thresholds[group] === "number" && Number.isFinite(thresholds[group]) && thresholds[group] >= 0 && thresholds[group] <= 1);
}

/** "General 0.35 · Character 0.85" for status messages. */
export function describeThresholds(thresholds) {
  return AI_TAG_GROUPS.map((group) => `${group.label} ${Number(thresholds[group.id]).toFixed(2)}`).join(" · ");
}
