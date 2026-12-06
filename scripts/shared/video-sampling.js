// Video frame sampling for AI analysis: the sampling interval, the timeline
// positions of one automatic run, and how per-frame tags are combined. Pure
// functions (no window/document): used by content scripts and settings
// validation.
import { VIDEO_SAMPLING } from "./constants.js";

/** True for a whole number of seconds within the allowed range. */
export function isValidSampleInterval(value) {
  return Number.isInteger(value) && value >= VIDEO_SAMPLING.minInterval && value <= VIDEO_SAMPLING.maxInterval;
}

/** The saved interval, or the default when it is missing or invalid. */
export function normalizeSampleInterval(value) {
  return isValidSampleInterval(value) ? value : VIDEO_SAMPLING.defaultInterval;
}

/**
 * Timeline positions (seconds) for one automatic run: the middle of every
 * `interval`-long slice of the video, so the first frame is not the (often
 * black) very start and the last is not past the end. A video shorter than
 * one interval gets one frame in its middle. When that would be more than
 * `maxFrames`, the slices are widened to `duration / maxFrames`.
 * Returns `{ times, interval }` (the interval actually used) or null when
 * the duration is unknown (live streams).
 */
export function planSampleTimes(duration, interval, maxFrames = VIDEO_SAMPLING.maxFrames) {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const requested = normalizeSampleInterval(interval);
  const count = Math.min(maxFrames, Math.max(1, Math.floor(duration / requested)));
  const slice = count === 1 && duration < requested ? duration : Math.max(requested, duration / maxFrames);
  const times = Array.from({ length: count }, (_, index) => Math.min(duration, (index + 0.5) * slice));
  return { times, interval: slice };
}

/**
 * Tags of several frames combined: `[{ tag, count }]`, most frames first, then
 * in the order they were first seen. `tagLists` is one array per frame.
 */
export function aggregateFrameTags(tagLists) {
  const counts = new Map();
  tagLists.forEach((tags) => new Set(tags).forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)));
  return [...counts.entries()].map(([tag, count], order) => ({ tag, count, order })).sort((a, b) => b.count - a.count || a.order - b.order).map(({ tag, count }) => ({ tag, count }));
}

/** "0:05", "12:34", or "1:02:03". */
export function formatTimestamp(seconds) {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
}

/** "10 s", "2 min", or "1 min 30 s". */
export function formatInterval(seconds) {
  const minutes = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (!minutes) return `${secs} s`;
  return secs ? `${minutes} min ${secs} s` : `${minutes} min`;
}
