// Reading frames from a page video for AI analysis. No UI.
//
// Sampling uses a hidden copy of the video (a detached <video> with the same
// URL) so the page's player keeps playing undisturbed. Videos without a
// reusable URL (MediaSource "blob:" streams, `srcObject` streams) are sampled
// from the page's own <video>, which is paused during the run and put back
// at its time and play state afterwards. A frame is copied through a canvas;
// a cross-origin video without CORS headers "taints" the canvas, which is
// reported as a FrameCaptureError with code "tainted".
import { formatTimestamp } from "../shared/video-sampling.js";

const METADATA_TIMEOUT_MS = 15000;
const SEEK_TIMEOUT_MS = 10000;
// WD14 works on 448 px images; larger frames only make messages bigger.
const MAX_FRAME_SIDE = 1280;
const THUMBNAIL_WIDTH = 160;
const HAVE_METADATA = 1;
const HAVE_CURRENT_DATA = 2;

/** `code`: "tainted", "no-source", "not-ready", "load", "seek", or "aborted". */
export class FrameCaptureError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "FrameCaptureError";
    this.code = code;
  }
}

const abortError = () => new FrameCaptureError("aborted", "Stopped.");

/**
 * Resolves when `video` fires one of `doneEvents`; rejects on "error", the
 * timeout, or `signal`. Every listener is removed either way.
 */
function waitForVideo(video, doneEvents, { signal, timeoutMs, timeoutError, loadError }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const cleanup = () => {
      clearTimeout(timer);
      doneEvents.forEach((type) => video.removeEventListener(type, onDone));
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const onDone = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(loadError());
    };
    const onAbort = () => {
      cleanup();
      reject(abortError());
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(timeoutError());
    }, timeoutMs);
    doneEvents.forEach((type) => video.addEventListener(type, onDone));
    video.addEventListener("error", onError);
    signal?.addEventListener("abort", onAbort);
  });
}

function describeTimeline(video) {
  const { duration } = video;
  const live = !Number.isFinite(duration) || duration <= 0;
  const seekable = !live && video.seekable.length > 0 && video.seekable.end(video.seekable.length - 1) > 0;
  return { duration: live ? null : duration, live, seekable };
}

function releaseCopy(video) {
  video.removeAttribute("src");
  video.load();
}

/** The URL a hidden copy can load, or null (MediaSource blob:, srcObject, no source). */
export function getReusableVideoUrl(video) {
  if (video.srcObject) return null;
  const url = video.currentSrc || video.src;
  return /^(https?|data):/i.test(url) ? url : null;
}

async function openCopy(url, crossOrigin, signal) {
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.playsInline = true;
  if (crossOrigin) video.crossOrigin = crossOrigin;
  video.src = url;
  try {
    await waitForVideo(video, ["loadeddata"], {
      signal,
      timeoutMs: METADATA_TIMEOUT_MS,
      timeoutError: () => new FrameCaptureError("load", "The video did not load within 15 s."),
      loadError: () => new FrameCaptureError("load", "The video could not be loaded."),
    });
  } catch (error) {
    releaseCopy(video);
    throw error;
  }
  return video;
}

/**
 * Opens the video to sample: `{ video, owned, crossOrigin, duration, live,
 * seekable, close() }`. `owned` is true for the hidden copy. `close()` releases
 * the copy, or restores the page video's time and play state.
 * `crossOrigin: "anonymous"` asks for a CORS copy (after a tainted frame).
 */
export async function openSamplingSource(pageVideo, { signal, crossOrigin = pageVideo.crossOrigin } = {}) {
  const url = getReusableVideoUrl(pageVideo);
  if (url) {
    try {
      const video = await openCopy(url, crossOrigin, signal);
      return { video, owned: true, crossOrigin, ...describeTimeline(video), close: () => releaseCopy(video) };
    } catch (error) {
      if (error.code === "aborted") throw error;
      // A CORS copy that does not load means the server sends no CORS headers.
      if (crossOrigin && crossOrigin !== pageVideo.crossOrigin) {
        throw new FrameCaptureError("tainted", "The video is from another site that does not allow reading its frames (cross-origin video without CORS headers).");
      }
      // Otherwise (cookies, referrer checks, ...) the page's own player can still be used.
    }
  }
  if (!pageVideo.currentSrc && !pageVideo.srcObject) {
    throw new FrameCaptureError("no-source", "The video has no source yet. Start playing it once, then try again.");
  }
  if (pageVideo.readyState < HAVE_METADATA) {
    throw new FrameCaptureError("not-ready", "The video has not loaded yet. Start playing it once, then try again.");
  }
  const saved = { time: pageVideo.currentTime, paused: pageVideo.paused };
  const timeline = describeTimeline(pageVideo);
  return {
    video: pageVideo,
    owned: false,
    crossOrigin: pageVideo.crossOrigin,
    ...timeline,
    close: () => {
      if (!pageVideo.isConnected) return;
      if (!timeline.live && Math.abs(pageVideo.currentTime - saved.time) > 0.01) pageVideo.currentTime = saved.time;
      if (!saved.paused && pageVideo.paused) pageVideo.play().catch(() => {});
    },
  };
}

/** Seeks to `time` and waits until that frame can be drawn. */
export async function seekVideo(video, time, { signal, timeoutMs = SEEK_TIMEOUT_MS } = {}) {
  const target = Math.max(0, Math.min(time, Number.isFinite(video.duration) ? video.duration : time));
  const label = formatTimestamp(target);
  const options = {
    signal,
    timeoutMs,
    timeoutError: () => new FrameCaptureError("seek", `Seeking to ${label} did not finish within ${Math.round(timeoutMs / 1000)} s (the server may not allow seeking).`),
    loadError: () => new FrameCaptureError("load", `The video could not be read at ${label}.`),
  };
  if (Math.abs(video.currentTime - target) > 0.001 || video.seeking) {
    if (!video.paused) video.pause();
    const seeked = waitForVideo(video, ["seeked"], options);
    video.currentTime = target;
    await seeked;
  }
  if (video.readyState < HAVE_CURRENT_DATA) await waitForVideo(video, ["loadeddata", "canplay"], options);
}

/**
 * The current frame of `video`: `{ imageData, thumbnail, width, height }`.
 * `imageData` is a JPEG data URL (at most 1280 px on the long side) for
 * ComfyUI; `thumbnail` a small canvas for the frame list (canvases are not
 * subject to the page's img-src CSP, unlike data: images).
 */
export function captureVideoFrame(video) {
  if (video.readyState < HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) {
    throw new FrameCaptureError("not-ready", "The video frame is not available yet.");
  }
  const scale = Math.min(1, MAX_FRAME_SIDE / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new FrameCaptureError("not-ready", "The browser could not create a canvas.");
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  let imageData;
  try {
    imageData = canvas.toDataURL("image/jpeg", 0.9);
  } catch (error) {
    if (error?.name === "SecurityError") {
      throw new FrameCaptureError("tainted", "The video is from another site that does not allow reading its frames (cross-origin video without CORS headers).");
    }
    throw new FrameCaptureError("not-ready", error?.message || String(error));
  }
  const thumbnail = document.createElement("canvas");
  thumbnail.width = THUMBNAIL_WIDTH;
  thumbnail.height = Math.max(1, Math.round((THUMBNAIL_WIDTH * canvas.height) / canvas.width));
  thumbnail.getContext("2d")?.drawImage(canvas, 0, 0, thumbnail.width, thumbnail.height);
  return { imageData, thumbnail, width: canvas.width, height: canvas.height };
}
