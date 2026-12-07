// AI suggestion state shared by the tagger's AI panel and the Focus Mode
// palette: sends the page image to ComfyUI (via the background script) and
// keeps the suggested tags, minus the AI blacklist. When the background script
// cannot fetch the image, it is taken from the page (`image-capture.js`) and
// sent as data. Video analysis (video-analysis.js) reports through the same
// state with `beginAnalysisRun`. No rendering; every change emits
// `aiSuggestionsChanged`, so both views stay in sync.
import { MESSAGE_ACTIONS } from "../shared/constants.js";
import { formatTag } from "../shared/tags.js";
import { DEFAULT_AI_GROUP_THRESHOLDS, DEFAULT_AI_THRESHOLD, describeThresholds, resolveThresholds } from "../shared/ai-thresholds.js";
import { state } from "./state.js";
import { emit, EVENTS } from "./events.js";
import { getTargetImageSource } from "./page.js";
import { captureImageFromPage } from "./image-capture.js";

const analysis = {
  /**
   * WD14 returns an array of tags already filtered by each group's threshold.
   * An object of `{ tag: score }` is also supported; its tags have no group,
   * so they are filtered locally by the Default threshold.
   */
  rawTags: {},
  /** "image" or "video": what the current or last run analyzed. */
  kind: "image",
  /** Tag → short explanation shown on its chip (video: "In 2 of 3 frames"). */
  details: new Map(),
  /** Stops the running analysis (video runs); null when it cannot be stopped. */
  stopRun: null,
  activeId: null,
  /** "idle" (never run), "busy", "done", or "error". */
  phase: "idle",
  /** Default threshold and per-group values (shared/ai-thresholds.js). */
  defaultThreshold: DEFAULT_AI_THRESHOLD,
  groupThresholds: { ...DEFAULT_AI_GROUP_THRESHOLDS },
  /** The resolved thresholds of the last finished run. */
  lastThresholds: null,
  status: { message: "", state: "info" },
};

function changed() {
  emit(EVENTS.aiSuggestionsChanged, { phase: analysis.phase });
}

function setStatus(message, statusState) {
  analysis.status = { message, state: statusState };
  changed();
}

export function getAnalysisPhase() {
  return analysis.phase;
}

export function getAnalysisStatus() {
  return { ...analysis.status };
}

export function getAnalysisKind() {
  return analysis.kind;
}

/** True while a run that can be stopped (video) is in progress. */
export function canStopAnalysis() {
  return analysis.phase === "busy" && Boolean(analysis.stopRun);
}

export function stopAnalysis() {
  analysis.stopRun?.();
}

/** The explanation for a suggested tag ("In 2 of 3 frames"), or "". */
export function getSuggestionDetail(tag) {
  return analysis.details.get(tag) || "";
}

export function isScoreList() {
  return !Array.isArray(analysis.rawTags);
}

export function hasSuggestions() {
  return Array.isArray(analysis.rawTags) ? analysis.rawTags.length > 0 : Object.keys(analysis.rawTags).length > 0;
}

/** `{ general, character }`: the threshold each tag group uses in the next analysis. */
export function getThresholds() {
  return resolveThresholds(analysis.defaultThreshold, analysis.groupThresholds);
}

export function getLastThresholds() {
  return analysis.lastThresholds ? { ...analysis.lastThresholds } : null;
}

/**
 * Sets the Default threshold (`defaultThreshold`, a number) and the values of
 * groups with their own threshold (`groupThresholds`, `{ group: number }`)
 * for the next analysis. Score lists are filtered again right away.
 */
export function setThresholds({ defaultThreshold = analysis.defaultThreshold, groupThresholds = analysis.groupThresholds } = {}) {
  const changedDefault = defaultThreshold !== analysis.defaultThreshold;
  analysis.defaultThreshold = defaultThreshold;
  analysis.groupThresholds = { ...groupThresholds };
  if (changedDefault && isScoreList() && hasSuggestions()) changed();
}

/** Suggested tags allowed by the blacklist (and threshold for score lists): `[[tag, score|null]]`. */
export function getSuggestedEntries() {
  const isAllowed = (tag) => !state.tagBlacklist.includes(formatTag(tag));
  if (Array.isArray(analysis.rawTags)) return analysis.rawTags.filter(isAllowed).map((tag) => [formatTag(tag), null]);
  return Object.entries(analysis.rawTags)
    .filter(([tag, score]) => score >= analysis.defaultThreshold && isAllowed(tag))
    .map(([tag, score]) => [formatTag(tag), score]);
}

export function getSuggestedTags() {
  return [...new Set(getSuggestedEntries().map(([tag]) => tag).filter(Boolean))];
}

/**
 * Sends one analyze request to the background script (`imgUrl` or
 * `imageData`, `analysisId`, `thresholds`); resolves to the response, or
 * `{ runtimeError }` if it was not delivered.
 */
export function requestComfyAnalysis(payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ action: MESSAGE_ACTIONS.analyzeImage, ...payload }, (response) => {
      const runtimeError = chrome.runtime.lastError;
      resolve(runtimeError ? { runtimeError: runtimeError.message } : response);
    });
  });
}

const newRunId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Starts an analysis run and makes it the current one (a newer run makes an
 * older one stale: its results are ignored). `onStop`, if given, lets the AI
 * button stop the run. Returns a handle for reporting:
 * `{ id, thresholds, isCurrent(), progress(message), finish({ tags, details, message }), fail(message) }`.
 * `thresholds` (each tag group's threshold) is fixed for the whole run, so
 * every frame of a video uses the same values.
 */
export function beginAnalysisRun({ kind, message, onStop = null }) {
  const id = newRunId();
  const thresholds = getThresholds();
  Object.assign(analysis, { activeId: id, kind, rawTags: [], details: new Map(), phase: "busy", stopRun: onStop });
  setStatus(message, "working");
  const isCurrent = () => analysis.activeId === id;
  const end = () => Object.assign(analysis, { activeId: null, stopRun: null });
  return {
    id,
    thresholds,
    isCurrent,
    progress: (text) => {
      if (isCurrent()) setStatus(text, "working");
    },
    finish: ({ tags, details = new Map(), message: doneMessage }) => {
      if (!isCurrent()) return;
      end();
      Object.assign(analysis, { rawTags: tags, details, lastThresholds: thresholds, phase: "done" });
      setStatus(doneMessage, "success");
    },
    fail: (text) => {
      if (!isCurrent()) return;
      end();
      analysis.phase = "error";
      setStatus(text, "error");
    },
  };
}

/**
 * Replaces the shown suggestions of a finished video run without a new
 * request (frames removed or re-analyzed in Focus Mode). Ignored while a run
 * is in progress or when the last run was an image.
 */
export function replaceVideoSuggestions({ tags, details, message }) {
  if (analysis.phase === "busy" || analysis.kind !== "video") return;
  Object.assign(analysis, { rawTags: tags, details, phase: "done" });
  setStatus(message, "success");
}

/**
 * The background script fetches the image by URL (it has host access and
 * keeps the original file). If that fails, or the URL is a page-only blob:
 * address, the image is taken from the page and sent as data. Resolves to
 * the final response, or null when a newer analysis replaced this one.
 */
async function runImageAnalysis(run, source) {
  let backgroundFailure = "";
  if (!source.url.startsWith("blob:")) {
    const response = await requestComfyAnalysis({ analysisId: run.id, imgUrl: source.url, thresholds: run.thresholds });
    if (!response?.imageFetchFailed) return response;
    backgroundFailure = response.error;
  }
  if (!run.isCurrent()) return null;
  run.progress("Getting the image from the page...");
  let imageData;
  try {
    imageData = await captureImageFromPage(source);
  } catch (error) {
    return { success: false, error: `Could not get the image for analysis. ${backgroundFailure ? `${backgroundFailure} ` : ""}From the page: ${error.message}.` };
  }
  if (!run.isCurrent()) return null;
  return requestComfyAnalysis({ analysisId: run.id, imageData, thresholds: run.thresholds });
}

function finishImageRun(run, response) {
  if (response?.runtimeError) {
    run.fail(`Could not start analysis: ${response.runtimeError}`);
  } else if (response?.success && Array.isArray(response.data)) {
    run.finish({ tags: response.data, message: `Fetched ${response.data.length} tags (thresholds: ${describeThresholds(run.thresholds)}).` });
  } else {
    run.fail(`Analysis failed: ${response?.error || "ComfyUI returned an invalid response."}`);
  }
}

/** Starts WD14 analysis of the page image; progress and results arrive as events. */
export function startAnalysis() {
  const source = getTargetImageSource();
  if (!source) {
    setStatus("No image or video found on this page. Set the image or video selector with Pick element in Settings.", "error");
    return;
  }
  const run = beginAnalysisRun({ kind: "image", message: "Connecting to ComfyUI..." });
  runImageAnalysis(run, source)
    .catch((error) => ({ success: false, error: error.message }))
    .then((response) => {
      if (response !== null) finishImageRun(run, response);
    });
}

/** `thresholds`: `{ defaultThreshold, groupThresholds }` as saved in Settings. */
export function initAiAnalysis(thresholds) {
  setThresholds(thresholds);
  chrome.runtime.onMessage.addListener((request) => {
    if (request.action === MESSAGE_ACTIONS.analysisProgress && request.analysisId === analysis.activeId) {
      setStatus(request.message, "working");
    }
  });
}
