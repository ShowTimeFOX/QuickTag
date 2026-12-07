// Video AI analysis: samples frames along the page video's timeline, sends
// them to ComfyUI one at a time (via the background script), and combines
// their tags into the AI suggestions (ai-analysis.js). Also keeps the frame
// list that Focus Mode shows, where frames can be added, removed, or
// re-analyzed. No rendering; changes emit `videoFramesChanged`.
//
// One run at a time: an automatic sampling run, or analysis of chosen frames.
// A run can be stopped at any point (the AI button turns into Stop); the
// frames analyzed so far are kept. A request already sent to ComfyUI is left
// to finish there, but its answer is ignored.
import { LOG_PREFIX, VIDEO_SAMPLING } from "../shared/constants.js";
import { formatTag } from "../shared/tags.js";
import { aggregateFrameTags, formatInterval, formatTimestamp, normalizeSampleInterval, planSampleTimes } from "../shared/video-sampling.js";
import { emit, on, EVENTS } from "./events.js";
import { getActiveSiteConfig } from "./site-profiles.js";
import { beginAnalysisRun, replaceVideoSuggestions, requestComfyAnalysis } from "./ai-analysis.js";
import { FrameCaptureError, captureVideoFrame, getReusableVideoUrl, openSamplingSource, seekVideo } from "./video-frames.js";

// Two failed ComfyUI answers in a row end a run (each frame would fail).
const MAX_CONSECUTIVE_FAILURES = 2;

const model = {
  /** `{ id, time, imageData, thumbnail, manual, status, tags, error, selected }`; status: pending | analyzing | done | error. */
  frames: [],
  /** The page video the frames belong to, and its URL (null for streams). */
  pageVideo: null,
  sourceUrl: null,
  /** `{ controller, aiRun }` while a run is in progress. */
  run: null,
  /** The last run's summary or problem, shown in Focus Mode: `{ message, state }`. */
  notice: { message: "", state: "info" },
  globalInterval: VIDEO_SAMPLING.defaultInterval,
  nextId: 1,
};

function changed() {
  emit(EVENTS.videoFramesChanged);
}

function setNotice(message, noticeState = "info") {
  model.notice = { message, state: noticeState };
}

// --- Reading the model ---

export function getVideoFrames() {
  return model.frames.map((frame) => ({ ...frame, tags: [...frame.tags] }));
}

export function isVideoRunActive() {
  return Boolean(model.run);
}

export function getVideoNotice() {
  return { ...model.notice };
}

/** The interval in use: `{ seconds, fromProfile }` (a profile's `videoSampleInterval` overrides the setting). */
export function getSampleInterval() {
  const override = getActiveSiteConfig()?.videoSampleInterval;
  if (override !== undefined) return { seconds: normalizeSampleInterval(override), fromProfile: true };
  return { seconds: model.globalInterval, fromProfile: false };
}

export function setGlobalSampleInterval(seconds) {
  model.globalInterval = normalizeSampleInterval(seconds);
}

// --- Frames ---

/** Frames belong to one video: another video (or source) starts a new list. */
function useVideo(pageVideo) {
  const url = getReusableVideoUrl(pageVideo);
  if (model.pageVideo === pageVideo && model.sourceUrl === url) return;
  model.pageVideo = pageVideo;
  model.sourceUrl = url;
  model.frames = [];
  setNotice("");
  changed();
}

/** Called by Focus Mode when it shows `pageVideo` (clears frames of another video). */
export function showVideo(pageVideo) {
  if (!model.run) useVideo(pageVideo);
}

function addFrame(captured, time, manual) {
  const frame = { id: model.nextId++, time, ...captured, manual, status: "pending", tags: [], error: "", selected: false };
  model.frames.push(frame);
  model.frames.sort((a, b) => a.time - b.time);
  changed();
  return frame;
}

export function setFrameSelected(id, selected) {
  const frame = model.frames.find((item) => item.id === id);
  if (!frame || frame.selected === selected) return;
  frame.selected = selected;
  changed();
}

/** The combined tags of every analyzed frame, for ai-analysis. */
function summarize() {
  const analyzed = model.frames.filter((frame) => frame.status === "done");
  const combined = aggregateFrameTags(analyzed.map((frame) => frame.tags.map(formatTag).filter(Boolean)));
  const total = analyzed.length;
  return {
    total,
    tags: combined.map(({ tag }) => tag),
    details: new Map(combined.map(({ tag, count }) => [tag, `In ${count} of ${total} ${total === 1 ? "frame" : "frames"}`])),
  };
}

const framesLabel = (count) => `${count} ${count === 1 ? "frame" : "frames"}`;

/** Removes frames (not during a run) and updates the suggestions from the rest. */
export function removeFrames(ids) {
  if (model.run) return;
  const before = model.frames.length;
  model.frames = model.frames.filter((frame) => !ids.includes(frame.id));
  if (model.frames.length === before) return;
  const summary = summarize();
  replaceVideoSuggestions({ ...summary, message: `Tags from ${framesLabel(summary.total)}.` });
  changed();
}

// --- Runs ---

/** Resolves with `promise`, or rejects as soon as `signal` aborts. */
function untilAborted(promise, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new FrameCaptureError("aborted", "Stopped."));
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

/**
 * Sends one frame to ComfyUI. Returns `{ failed, fatal }`: `fatal` is a
 * message when the run cannot go on (ComfyUI unreachable, extension
 * reloaded).
 */
async function analyzeFrame(frame, aiRun, signal) {
  frame.status = "analyzing";
  frame.error = "";
  changed();
  let response;
  try {
    response = await untilAborted(requestComfyAnalysis({ analysisId: `${aiRun.id}-frame-${frame.id}`, imageData: frame.imageData, thresholds: aiRun.thresholds }), signal);
  } catch (error) {
    // Stopped before ComfyUI answered: the frame can be analyzed again later.
    frame.status = frame.tags.length ? "done" : "pending";
    changed();
    throw error;
  }
  if (response?.success && Array.isArray(response.data)) {
    Object.assign(frame, { status: "done", tags: response.data, error: "" });
    changed();
    return { failed: false, fatal: null };
  }
  const message = response?.runtimeError ? `The extension did not answer (${response.runtimeError}). Reload the page.` : response?.error || "ComfyUI returned an invalid response.";
  Object.assign(frame, { status: "error", error: message });
  changed();
  console.warn(`${LOG_PREFIX} Video frame analysis failed.`, { time: frame.time, error: message });
  return { failed: true, fatal: response?.runtimeError || response?.comfyUnavailable ? message : null };
}

function startRun(message) {
  const controller = new AbortController();
  const aiRun = beginAnalysisRun({ kind: "video", message, onStop: stopVideoAnalysis });
  model.run = { controller, aiRun };
  setNotice("");
  changed();
  return model.run;
}

/** Ends the run: suggestions from every analyzed frame, or the error. */
function endRun(run, { error = null, notes = [] } = {}) {
  model.run = null;
  const stopped = run.controller.signal.aborted;
  const summary = summarize();
  const problem = error && error.code !== "aborted" ? error.message : "";
  const parts = [`Tags from ${framesLabel(summary.total)}.`, ...notes];
  if (stopped) parts.unshift("Stopped.");
  if (problem) parts.push(`Stopped early: ${problem}`);
  if (!summary.total && (problem || !stopped)) {
    const message = problem || notes.join(" ") || "No frame could be analyzed.";
    run.aiRun.fail(`Video analysis failed: ${message}`);
    setNotice(message, "error");
  } else {
    run.aiRun.finish({ tags: summary.tags, details: summary.details, message: parts.join(" ") });
    setNotice(parts.join(" "), problem ? "error" : notes.length ? "warning" : "success");
  }
  changed();
}

/**
 * Automatic run: samples the page video every N seconds (see
 * planSampleTimes) and analyzes each frame. Live streams and videos that
 * cannot seek get only their current frame.
 */
export async function startVideoAnalysis(pageVideo) {
  if (model.run) return;
  useVideo(pageVideo);
  model.frames = [];
  const run = startRun("Opening the video…");
  const { signal } = run.controller;
  const notes = [];
  let source = null;
  let error = null;
  try {
    source = await openSamplingSource(pageVideo, { signal });
    let times;
    let seek = true;
    if (source.live || !source.seekable) {
      times = [source.video.currentTime];
      seek = false;
      notes.push(source.live ? "Live stream: only the current frame was captured. Add frames with Capture frame in Focus Mode." : "This video cannot be seeked: only the current frame was captured.");
    } else {
      const requested = getSampleInterval().seconds;
      const plan = planSampleTimes(source.duration, requested);
      times = plan.times;
      if (plan.interval > requested + 0.5) notes.push(`Long video: sampled every ${formatInterval(Math.round(plan.interval))} to stay within ${VIDEO_SAMPLING.maxFrames} frames.`);
    }
    const skipped = [];
    let failuresInRow = 0;
    for (let index = 0; index < times.length; index += 1) {
      const where = `Frame ${index + 1} of ${times.length} (${formatTimestamp(times[index])})`;
      run.aiRun.progress(`${where}: capturing…`);
      let captured;
      try {
        if (seek) await seekVideo(source.video, times[index], { signal });
        captured = captureVideoFrame(source.video);
      } catch (captureError) {
        if (captureError.code === "tainted" && source.owned && !source.crossOrigin) {
          // Try once more with a CORS request; works when the server allows it.
          source.close();
          source = null;
          source = await openSamplingSource(pageVideo, { signal, crossOrigin: "anonymous" });
          index -= 1;
          continue;
        }
        if (captureError.code !== "seek" && captureError.code !== "load" && captureError.code !== "not-ready") throw captureError;
        skipped.push(`${formatTimestamp(times[index])} (${captureError.message})`);
        continue;
      }
      const frame = addFrame(captured, source.video.currentTime, false);
      run.aiRun.progress(`${where}: analyzing…`);
      const result = await analyzeFrame(frame, run.aiRun, signal);
      if (result.fatal) throw new Error(result.fatal);
      failuresInRow = result.failed ? failuresInRow + 1 : 0;
      if (failuresInRow >= MAX_CONSECUTIVE_FAILURES) throw new Error(`ComfyUI failed on ${MAX_CONSECUTIVE_FAILURES} frames in a row: ${frame.error}`);
    }
    if (skipped.length) notes.push(`Skipped ${framesLabel(skipped.length)}: ${skipped.join("; ")}.`);
  } catch (runError) {
    error = runError;
  } finally {
    source?.close();
  }
  if (error && error.code !== "aborted") console.warn(`${LOG_PREFIX} Video analysis stopped.`, error);
  endRun(run, { error, notes });
}

/** Analyzes the given frames again (or for the first time). */
export async function analyzeFrames(ids) {
  if (model.run) return;
  const frames = model.frames.filter((frame) => ids.includes(frame.id));
  if (!frames.length) return;
  const run = startRun(`Analyzing ${framesLabel(frames.length)}…`);
  let error = null;
  try {
    let failuresInRow = 0;
    for (const [index, frame] of frames.entries()) {
      run.aiRun.progress(`Frame ${index + 1} of ${frames.length} (${formatTimestamp(frame.time)}): analyzing…`);
      const result = await analyzeFrame(frame, run.aiRun, run.controller.signal);
      if (result.fatal) throw new Error(result.fatal);
      failuresInRow = result.failed ? failuresInRow + 1 : 0;
      if (failuresInRow >= MAX_CONSECUTIVE_FAILURES) throw new Error(`ComfyUI failed on ${MAX_CONSECUTIVE_FAILURES} frames in a row: ${frame.error}`);
    }
  } catch (runError) {
    error = runError;
  }
  endRun(run, { error });
}

/**
 * Adds the frame `video` shows now (Focus Mode's player, or the page video)
 * and analyzes it. Throws a FrameCaptureError (e.g. "tainted") with a
 * user-facing message when the frame cannot be read.
 */
export async function captureFrame(video, pageVideo) {
  if (model.run) return;
  useVideo(pageVideo);
  const frame = addFrame(captureVideoFrame(video), video.currentTime, true);
  await analyzeFrames([frame.id]);
}

export function stopVideoAnalysis() {
  model.run?.controller.abort();
}

/** Hiding QuickTag (toolbar toggle) stops a run. */
export function initVideoAnalysis() {
  on(EVENTS.extensionHidden, stopVideoAnalysis);
}
