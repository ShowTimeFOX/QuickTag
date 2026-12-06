// Settings › AI suggestions › Video frame sampling: the time between frames
// that video analysis samples, entered in seconds or minutes and saved in
// seconds (`lazymod_video_sample_interval`). A site profile can override it
// with `videoSampleInterval` in the profiles JSON; the hint then says so.
import { LOG_PREFIX, STORAGE_KEYS, VIDEO_SAMPLING } from "../../shared/constants.js";
import { loadData, onLocalStorageChange } from "../../shared/storage.js";
import { formatInterval, isValidSampleInterval, normalizeSampleInterval } from "../../shared/video-sampling.js";
import { state } from "../state.js";
import { on, EVENTS } from "../events.js";
import { getSampleInterval, setGlobalSampleInterval } from "../video-analysis.js";
import { $, shell } from "./shell.js";
import { setConfigStatus } from "./status.js";

const MINUTE = 60;

export async function initVideoSettings() {
  const input = $("#lm-video-interval");
  const unit = $("#lm-video-interval-unit");
  const hint = $("#lm-video-interval-hint");
  let savedSeconds = normalizeSampleInterval(await loadData(STORAGE_KEYS.videoSampleInterval, VIDEO_SAMPLING.defaultInterval));
  setGlobalSampleInterval(savedSeconds);

  const unitSeconds = () => Number(unit.value);

  function setLimits() {
    input.min = String(Math.max(1, Math.ceil(VIDEO_SAMPLING.minInterval / unitSeconds())));
    input.max = String(Math.floor(VIDEO_SAMPLING.maxInterval / unitSeconds()));
  }

  /** Whole minutes are shown in minutes, everything else in seconds. */
  function showInterval(seconds) {
    unit.value = seconds >= MINUTE && seconds % MINUTE === 0 ? String(MINUTE) : "1";
    setLimits();
    input.value = String(seconds / unitSeconds());
  }

  function renderHint() {
    const { seconds, fromProfile } = getSampleInterval();
    hint.textContent = fromProfile
      ? `The ${state.activeSiteKey} profile overrides this: one frame every ${formatInterval(seconds)}.`
      : `AI analyzes one frame every ${formatInterval(seconds)} of video (at most ${VIDEO_SAMPLING.maxFrames} frames per run).`;
  }

  async function save(seconds) {
    if (seconds === savedSeconds) return;
    savedSeconds = seconds;
    setGlobalSampleInterval(seconds);
    renderHint();
    try {
      await chrome.storage.local.set({ [STORAGE_KEYS.videoSampleInterval]: seconds });
    } catch (error) {
      console.error(`${LOG_PREFIX} Could not save the video sampling interval.`, error);
      setConfigStatus(`Could not save the video sampling interval: ${error.message}`, "error");
    }
  }

  // Saved when the field is left or Enter is pressed; an invalid value is put back.
  input.addEventListener("change", () => {
    const value = Number(input.value);
    const seconds = value * unitSeconds();
    if (input.value.trim() === "" || !Number.isInteger(value) || !isValidSampleInterval(seconds)) {
      setConfigStatus(`Enter a whole number from ${formatInterval(VIDEO_SAMPLING.minInterval)} to ${formatInterval(VIDEO_SAMPLING.maxInterval)} for video sampling.`, "error");
      showInterval(savedSeconds);
      return;
    }
    save(seconds);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") input.blur();
  });
  // Switching the unit converts the interval to whole units of the new one (90 s → 2 min).
  unit.addEventListener("change", () => {
    setLimits();
    const seconds = Math.min(VIDEO_SAMPLING.maxInterval, Math.max(VIDEO_SAMPLING.minInterval, Math.round(savedSeconds / unitSeconds()) * unitSeconds() || unitSeconds()));
    input.value = String(seconds / unitSeconds());
    save(seconds);
  });

  onLocalStorageChange((changes) => {
    if (!changes[STORAGE_KEYS.videoSampleInterval]) return;
    savedSeconds = normalizeSampleInterval(changes[STORAGE_KEYS.videoSampleInterval].newValue);
    setGlobalSampleInterval(savedSeconds);
    // Don't overwrite what the user is typing.
    if (shell.root.activeElement !== input) showInterval(savedSeconds);
    renderHint();
  });
  on(EVENTS.siteProfilesChanged, renderHint);

  showInterval(savedSeconds);
  renderHint();
}
