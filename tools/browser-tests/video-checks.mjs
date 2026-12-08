// Video checks shared by chrome.mjs and firefox.mjs, against the mock
// ComfyUI: the video picker and sampling interval in Settings, automatic
// frame sampling from the tagger's AI button (tags combined per frame),
// stopping a run, Focus Mode's video view (Play/Stop, frame step,
// sampled-frame jumps, the Video / Frame switch, Fit / 1:1 / wheel zoom,
// capture, re-analyze, remove), cross-origin videos with and without CORS, a
// live stream, and a MediaSource stream (mirrored page player). The sample video is made in the browser
// (video-fixture.mjs).
import { comfyState, videoState, sleep, MOCK_AI_TAGS } from "./pages.mjs";
import { ROOT, READY, waitFor } from "./checks.mjs";
import { MAKE_SAMPLE_VIDEO, SAMPLE_VIDEO } from "./video-fixture.mjs";

const SAMPLE_INTERVAL = 2; // seconds: frames at 1, 3, and 5 s of the 6 s video
const EXPECTED_FRAMES = SAMPLE_VIDEO.seconds / SAMPLE_INTERVAL;
const ODD_TAG = "odd_frame";

const SHOW_VIEW = (tabId) => `(() => {
  const root = ${ROOT};
  if (root.querySelector("#lazymod-window").hidden) root.querySelector("#lm-show-tagger").click();
  root.querySelector("${tabId}").click();
  return true;
})()`;
const VIDEO_READY = `(() => { const video = document.getElementById("video"); return video.readyState >= 2; })()`;
const SETTINGS = `(() => {
  const root = ${ROOT};
  return {
    interval: root.querySelector("#lm-video-interval").value,
    unit: root.querySelector("#lm-video-interval-unit").value,
    hint: root.querySelector("#lm-video-interval-hint").textContent,
    videoSelector: root.querySelector("#lm-settings-video-selector").textContent,
    profile: root.querySelector("#lm-settings-profile").textContent,
    status: root.querySelector("#lm-config-status").textContent,
    statusState: root.querySelector("#lm-config-status").dataset.state || "",
  };
})()`;
const setInterval = (value, unit = "1") => `(() => {
  const root = ${ROOT};
  const unitSelect = root.querySelector("#lm-video-interval-unit");
  if (unitSelect.value !== ${JSON.stringify(unit)}) { unitSelect.value = ${JSON.stringify(unit)}; unitSelect.dispatchEvent(new Event("change", { bubbles: true })); }
  const input = root.querySelector("#lm-video-interval");
  input.value = ${JSON.stringify(String(value))};
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
})()`;
// The tagger palette's AI group and button.
const AI_STATE = `(() => {
  const root = ${ROOT};
  const button = root.querySelector("#lm-fetch-ai");
  const video = document.getElementById("video");
  return {
    message: root.querySelector("#lm-user-chips .lazymod-ai-message")?.textContent || "",
    note: root.querySelector("#lm-user-chips .lazymod-ai-note")?.textContent || "",
    chips: [...root.querySelectorAll("#lm-user-chips .lazymod-chip")].map((chip) => ({ tag: chip.dataset.tag, title: chip.title })),
    busy: button.getAttribute("aria-busy") === "true",
    label: button.textContent.trim(),
    disabled: button.disabled,
    pageVideo: { time: video.currentTime, paused: video.paused },
  };
})()`;
const isIdle = (state) => state && !state.busy && (state.chips.length > 0 || /failed|No suggested/.test(state.message));
const CLICK_AI = `(() => { ${ROOT}.querySelector("#lm-fetch-ai").click(); return true; })()`;

const FOCUS = `${ROOT}.querySelector("#lm-focus-root")`;
const FOCUS_STATE = `(() => {
  const focus = ${FOCUS};
  if (!focus || focus.hidden) return { open: false };
  const panel = focus.querySelector(".lm-focus-image-panel");
  const player = focus.querySelector(".lm-focus-video");
  const viewport = panel.querySelector(".lm-focus-image-viewport");
  const media = viewport.querySelector(".lm-focus-media:not([hidden])");
  const tabs = [...panel.querySelectorAll(".lm-focus-view-tab")];
  const play = panel.querySelector(".lm-focus-play");
  return {
    open: true,
    mode: panel.dataset.mode,
    title: panel.querySelector(".lazymod-title").textContent,
    media: media ? [...media.classList].filter((name) => name !== "lm-focus-media").join(" ") : "",
    mediaWidth: media ? Math.round(media.getBoundingClientRect().width) : 0,
    mediaHeight: media ? Math.round(media.getBoundingClientRect().height) : 0,
    viewportSize: [Math.round(viewport.clientWidth), Math.round(viewport.clientHeight)],
    mediaHidden: media ? media.hidden : true,
    view: tabs.find((tab) => tab.getAttribute("aria-pressed") === "true")?.textContent.trim() || "",
    frameTab: { label: tabs[1]?.textContent.trim(), disabled: tabs[1]?.disabled },
    note: panel.querySelector(".lm-focus-video-note").hidden ? "" : panel.querySelector(".lm-focus-video-note").textContent,
    dimensions: panel.querySelector(".lm-focus-panel-header .lm-focus-meta").textContent,
    zoom: panel.querySelector(".lm-focus-zoom-label").textContent,
    zoomMode: viewport.dataset.zoom,
    play: play.getAttribute("aria-label"),
    meta: panel.querySelector(".lm-focus-video-meta").textContent,
    playerReady: Boolean(player && player.readyState >= 1),
    playerPaused: player ? player.paused : true,
    pageVideo: { time: document.getElementById("video").currentTime, paused: document.getElementById("video").paused },
    time: player ? player.currentTime : -1,
    analyze: focus.querySelector(".lm-focus-video-analyze").textContent.trim(),
    status: focus.querySelector(".lm-focus-video-status").textContent,
    frames: [...focus.querySelectorAll(".lm-focus-frame")].map((frame) => ({ id: frame.dataset.frameId, status: frame.dataset.status, manual: frame.dataset.manual === "true", time: frame.querySelector(".lm-focus-frame-select span").textContent })),
    chips: [...focus.querySelectorAll(".lm-focus-palette-panel .lazymod-chip")].map((chip) => ({ tag: chip.dataset.tag, title: chip.title })),
  };
})()`;
const focusClick = (selector, index = 0) => `(() => { const target = ${FOCUS}.querySelectorAll(${JSON.stringify(selector)})[${index}]; if (!target) return false; target.click(); return true; })()`;
const focusButton = (label) => `(() => { const target = [...${FOCUS}.querySelectorAll(".lm-focus-image-panel button")].find((button) => (button.getAttribute("aria-label") || button.textContent.trim()).startsWith(${JSON.stringify(label)})); if (!target || target.disabled) return false; target.click(); return true; })()`;
// Wheel zoom on the preview: a few notches toward the viewer, at its center.
const WHEEL_ZOOM_IN = `(() => {
  const viewport = ${FOCUS}.querySelector(".lm-focus-image-viewport");
  const rect = viewport.getBoundingClientRect();
  viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: -400, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, bubbles: true, cancelable: true }));
  return true;
})()`;
const CLICK_ZOOM_LABEL = `(() => { ${FOCUS}.querySelector(".lm-focus-zoom-label").click(); return true; })()`;
// A pixel of the mirrored page player (the MediaSource page's video is same-origin, so the canvas can be read).
const MIRROR_PIXEL = `(() => {
  const canvas = ${FOCUS}.querySelector(".lm-focus-video-mirror");
  if (!canvas || !canvas.width) return null;
  return [...canvas.getContext("2d").getImageData(10, 10, 1, 1).data];
})()`;
const zoomPercent = (state) => Number.parseInt(state.zoom, 10);

const framesDone = (state, count) => state.open && state.frames.length === count && state.frames.every((frame) => frame.status === "done" || frame.status === "error") && state.analyze === "Analyze video";

const titleOf = (chips, tag) => chips.find((chip) => chip.tag === tag)?.title || "";

async function openVideoPage({ open, evaluate, origin }, path) {
  const page = await open(`${origin}${path}`);
  await waitFor(evaluate, page, READY, Boolean, 10000);
  await waitFor(evaluate, page, VIDEO_READY, Boolean, 10000);
  return page;
}

async function analyzeFromTagger(adapters, page) {
  const { evaluate } = adapters;
  await evaluate(page, SHOW_VIEW("#lm-tab-btn-main"));
  await evaluate(page, CLICK_AI);
  await sleep(300);
  return waitFor(evaluate, page, AI_STATE, isIdle, 30000);
}

export async function runVideoChecks(adapters) {
  const { open, evaluate, check } = adapters;

  // The sample video, made in the browser.
  const generator = await open(`${adapters.origin}/plain`);
  let encoded;
  try {
    encoded = await evaluate(generator, MAKE_SAMPLE_VIDEO);
  } catch (error) {
    check("Video: the sample video is encoded in the browser (WebCodecs VP8)", false, error.message);
    return;
  }
  videoState.webm = Buffer.from(encoded, "base64");

  comfyState.online = true;
  const base = comfyState.uploads.length;
  // Every other uploaded frame also gets ODD_TAG, so the combined counts differ per tag.
  comfyState.tagsFor = (upload) => ((upload - base) % 2 === 1 ? [...MOCK_AI_TAGS, ODD_TAG] : MOCK_AI_TAGS);
  try {
    // Settings: the video picker (under an overlay) and the sampling interval.
    const page = await openVideoPage(adapters, "/video");
    await evaluate(page, SHOW_VIEW("#lm-tab-btn-sites"));
    const initial = await evaluate(page, SETTINGS);
    await evaluate(page, setInterval(0));
    const invalid = await evaluate(page, SETTINGS);
    await evaluate(page, setInterval(SAMPLE_INTERVAL));
    await evaluate(page, `(() => { ${ROOT}.querySelector('[data-pick-type="videoSelector"]').click(); return true; })()`);
    await sleep(200);
    await evaluate(
      page,
      `(() => { const rect = document.querySelector("#player .overlay").getBoundingClientRect(); document.querySelector("#player .overlay").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 })); return true; })()`,
    );
    const picked = await waitFor(evaluate, page, SETTINGS, (state) => state.videoSelector === "#video");
    check(
      "Video settings: the picker saves the <video> under a player overlay into this site's profile; the sampling interval rejects 0 and saves 2 s",
      initial.interval === "10" &&
        initial.unit === "1" &&
        initial.videoSelector === "video" &&
        invalid.interval === "10" &&
        invalid.statusState === "error" &&
        picked.videoSelector === "#video" &&
        picked.profile !== ".*" &&
        picked.interval === String(SAMPLE_INTERVAL) &&
        /every 2 s/.test(picked.hint),
      { initial, invalid, picked },
    );

    // Automatic run from the tagger's AI button (new tab: the saved interval is loaded).
    const tagger = await openVideoPage(adapters, "/video");
    const uploadsBefore = comfyState.uploads.length;
    const promptsBefore = comfyState.prompts.length;
    const result = await analyzeFromTagger(adapters, tagger);
    const uploads = comfyState.uploads.slice(uploadsBefore);
    const prompts = comfyState.prompts.slice(promptsBefore);
    check(
      `Video analysis: the AI button samples ${EXPECTED_FRAMES} frames (every ${SAMPLE_INTERVAL} s), sends them one by one as JPEGs, and combines their tags with frame counts; the page's video is not moved`,
      uploads.length === EXPECTED_FRAMES &&
        uploads.every((upload) => upload.jpeg) &&
        titleOf(result.chips, "mock_tag") === `In ${EXPECTED_FRAMES} of ${EXPECTED_FRAMES} frames` &&
        titleOf(result.chips, ODD_TAG) === `In 2 of ${EXPECTED_FRAMES} frames` &&
        result.chips[result.chips.length - 1]?.tag === ODD_TAG &&
        new RegExp(`Tags from ${EXPECTED_FRAMES} frames`).test(result.note) &&
        result.label === "AI" &&
        result.pageVideo.time === 0 &&
        result.pageVideo.paused,
      { uploads: uploads.length, result },
    );

    // Every frame request carries each tag group's threshold (here the
    // defaults: General uses Default 0.35, Character 0.85).
    check(
      "Video analysis: every sampled frame is analyzed with the per-group thresholds (General 0.35, Character 0.85 by default)",
      prompts.length === EXPECTED_FRAMES && prompts.every((prompt) => prompt.threshold === 0.35 && prompt.character_threshold === 0.85),
      prompts,
    );

    // Stop mid-run: no more frames are sent, and the button is the AI button again.
    comfyState.promptDelayMs = 1500;
    await evaluate(tagger, CLICK_AI);
    const running = await waitFor(evaluate, tagger, AI_STATE, (state) => state.label === "Stop" && !state.disabled, 8000);
    await waitFor(evaluate, tagger, "true", () => comfyState.uploads.length > uploadsBefore + EXPECTED_FRAMES, 8000);
    await evaluate(tagger, CLICK_AI);
    const stopped = await waitFor(evaluate, tagger, AI_STATE, (state) => !state.busy, 5000);
    const uploadsAtStop = comfyState.uploads.length;
    await sleep(2500);
    comfyState.promptDelayMs = 0;
    check(
      "Video analysis: Stop ends the run at once (the AI button reads Stop while it runs), and no further frames are sent",
      running.label === "Stop" && !stopped.busy && stopped.label === "AI" && comfyState.uploads.length === uploadsAtStop && uploadsAtStop - uploadsBefore - EXPECTED_FRAMES <= 1,
      { running: running.label, stopped, sentAfterStop: comfyState.uploads.length - uploadsAtStop, sentInRun: uploadsAtStop - uploadsBefore - EXPECTED_FRAMES },
    );

    // Focus Mode: video view, automatic run, frame controls, manual changes.
    await evaluate(tagger, `(() => { ${ROOT}.querySelector("#lm-focus-header").click(); return true; })()`);
    const focusOpen = await waitFor(evaluate, tagger, FOCUS_STATE, (state) => state.open && state.playerReady, 8000);
    await evaluate(tagger, focusButton("Analyze video"));
    const sampled = await waitFor(evaluate, tagger, FOCUS_STATE, (state) => framesDone(state, EXPECTED_FRAMES), 30000);
    await evaluate(tagger, focusButton("Forward one frame"));
    await sleep(300);
    const stepped = await evaluate(tagger, FOCUS_STATE);
    check(
      "Focus Mode video: the panel shows the video player in the preview (Video view); Analyze video fills the frame list; Forward one frame steps the player",
      focusOpen.mode === "video" &&
        focusOpen.title === "Video" &&
        focusOpen.media === "lm-focus-video" &&
        focusOpen.view === "Video" &&
        focusOpen.frameTab.disabled &&
        !focusOpen.note &&
        sampled.frames.length === EXPECTED_FRAMES &&
        sampled.frames.every((frame) => frame.status === "done" && !frame.manual) &&
        Math.abs(stepped.time - (sampled.time + 1 / 30)) < 0.02,
      { focusOpen: { mode: focusOpen.mode, title: focusOpen.title, media: focusOpen.media, view: focusOpen.view, frameTab: focusOpen.frameTab, note: focusOpen.note }, sampled: sampled.frames, times: { before: sampled.time, stepped: stepped.time } },
    );

    // Play / Stop.
    await evaluate(tagger, focusButton("Play"));
    const playing = await waitFor(evaluate, tagger, FOCUS_STATE, (state) => !state.playerPaused && state.play === "Pause", 5000);
    await sleep(400);
    await evaluate(tagger, focusButton("Stop"));
    const stoppedPlayback = await waitFor(evaluate, tagger, FOCUS_STATE, (state) => state.playerPaused && state.time === 0, 3000);
    check(
      "Focus Mode video: Play plays the preview (the button becomes Pause); Stop pauses and goes back to the start; the page video is not touched",
      Boolean(playing) && Boolean(stoppedPlayback) && stoppedPlayback.play === "Play" && /^0:00 \/ 0:06$/.test(stoppedPlayback.meta) && stoppedPlayback.pageVideo.paused && stoppedPlayback.pageVideo.time === 0,
      { playing: playing && { play: playing.play, paused: playing.playerPaused }, stopped: stoppedPlayback && { play: stoppedPlayback.play, time: stoppedPlayback.time, meta: stoppedPlayback.meta, pageVideo: stoppedPlayback.pageVideo } },
    );

    // Frame <-> video: a thumbnail shows that frame as an image; Next sampled frame shows the next frame; Video goes back.
    await evaluate(tagger, focusClick(".lm-focus-frame-thumb", 1));
    const shown = await waitFor(evaluate, tagger, FOCUS_STATE, (state) => state.media === "lm-focus-frame-view" && state.dimensions.includes("×"), 3000);
    await evaluate(tagger, focusButton("Next sampled frame"));
    await sleep(400);
    const next = await evaluate(tagger, FOCUS_STATE);
    await evaluate(tagger, focusButton("Video"));
    await sleep(300);
    const back = await evaluate(tagger, FOCUS_STATE);
    await evaluate(tagger, focusButton("Frame"));
    await sleep(300);
    const again = await evaluate(tagger, FOCUS_STATE);
    check(
      "Focus Mode video: clicking a frame shows it as an image in the preview (Frame view, captured size, video moved to its time); Next sampled frame shows the next frame; Video and Frame switch back and forth",
      Boolean(shown) &&
        shown.view.startsWith("Frame") &&
        shown.frameTab.label === "Frame 0:03" &&
        shown.dimensions === `${SAMPLE_VIDEO.width} × ${SAMPLE_VIDEO.height} px` &&
        !shown.mediaHidden &&
        Math.abs(shown.time - 3) < 0.3 &&
        next.media === "lm-focus-frame-view" &&
        next.frameTab.label === "Frame 0:05" &&
        Math.abs(next.time - 5) < 0.3 &&
        back.view === "Video" &&
        back.media === "lm-focus-video" &&
        Math.abs(back.time - 5) < 0.3 &&
        again.media === "lm-focus-frame-view" &&
        again.frameTab.label === "Frame 0:05",
      { shown: shown && { view: shown.view, tab: shown.frameTab, dimensions: shown.dimensions, time: shown.time }, next: { media: next.media, tab: next.frameTab, time: next.time }, back: { view: back.view, media: back.media, time: back.time }, again: { media: again.media, tab: again.frameTab } },
    );

    // Fit / 1:1 / zoom apply to the frame and to the video alike.
    await evaluate(tagger, focusButton("1:1"));
    await sleep(200);
    const frameActual = await evaluate(tagger, FOCUS_STATE);
    await evaluate(tagger, WHEEL_ZOOM_IN);
    await sleep(200);
    const frameZoomed = await evaluate(tagger, FOCUS_STATE);
    await evaluate(tagger, focusButton("Video"));
    await sleep(300);
    const videoReset = await evaluate(tagger, FOCUS_STATE);
    await evaluate(tagger, WHEEL_ZOOM_IN);
    await sleep(200);
    const videoZoomed = await evaluate(tagger, FOCUS_STATE);
    await evaluate(tagger, CLICK_ZOOM_LABEL);
    await sleep(200);
    const videoBack = await evaluate(tagger, FOCUS_STATE);
    await evaluate(tagger, focusButton("Fit"));
    await sleep(200);
    const videoFit = await evaluate(tagger, FOCUS_STATE);
    check(
      "Focus Mode video: 1:1 shows the frame at its natural size; the wheel zooms the frame and the video; switching views and the zoom label reset; Fit fills the panel with the video",
      frameActual.zoomMode === "actual" &&
        frameActual.zoom === "100%" &&
        frameActual.mediaWidth === SAMPLE_VIDEO.width &&
        zoomPercent(frameZoomed) > 100 &&
        frameZoomed.mediaWidth > SAMPLE_VIDEO.width &&
        videoReset.zoom === "100%" &&
        videoReset.mediaWidth === SAMPLE_VIDEO.width &&
        zoomPercent(videoZoomed) > 100 &&
        videoBack.zoom === "100%" &&
        videoFit.zoomMode === "fit" &&
        videoFit.mediaWidth <= videoFit.viewportSize[0] + 1 &&
        videoFit.mediaHeight <= videoFit.viewportSize[1] + 1 &&
        (Math.abs(videoFit.mediaWidth - videoFit.viewportSize[0]) <= 1 || Math.abs(videoFit.mediaHeight - videoFit.viewportSize[1]) <= 1) &&
        videoFit.media === "lm-focus-video",
      { frameActual: [frameActual.zoom, frameActual.mediaWidth], frameZoomed: [frameZoomed.zoom, frameZoomed.mediaWidth], videoReset: [videoReset.zoom, videoReset.mediaWidth], videoZoomed: videoZoomed.zoom, videoBack: videoBack.zoom, videoFit: [videoFit.zoomMode, videoFit.zoom, videoFit.mediaWidth, videoFit.mediaHeight, videoFit.viewportSize] },
    );

    const beforeManual = comfyState.uploads.length;
    await evaluate(tagger, focusButton("Capture frame"));
    const captured = await waitFor(evaluate, tagger, FOCUS_STATE, (state) => framesDone(state, EXPECTED_FRAMES + 1), 15000);
    await evaluate(tagger, focusClick(".lm-focus-frame-select input", 0));
    await evaluate(tagger, focusButton("Analyze selected"));
    const reanalyzed = await waitFor(evaluate, tagger, FOCUS_STATE, (state) => framesDone(state, EXPECTED_FRAMES + 1) && comfyState.uploads.length >= beforeManual + 2, 15000);
    await evaluate(tagger, focusClick(".lm-focus-frame-remove", 0));
    const removed = await waitFor(evaluate, tagger, FOCUS_STATE, (state) => state.frames.length === EXPECTED_FRAMES, 5000);
    check(
      "Focus Mode video: Capture frame adds and analyzes the shown frame; selected frames are analyzed again; removing a frame updates the combined tags (no request)",
      captured.frames.filter((frame) => frame.manual).length === 1 &&
        comfyState.uploads.length === beforeManual + 2 &&
        reanalyzed.frames.length === EXPECTED_FRAMES + 1 &&
        removed.frames.length === EXPECTED_FRAMES &&
        new RegExp(`of ${EXPECTED_FRAMES} frames`).test(titleOf(removed.chips, "mock_tag")),
      { captured: captured.frames, uploads: comfyState.uploads.length - beforeManual, removed: removed.frames, chip: titleOf(removed.chips, "mock_tag") },
    );
    await evaluate(tagger, `(() => { ${FOCUS}.querySelector(".lm-focus-exit").click(); return true; })()`);

    // Cross-origin video with CORS headers: the second (CORS) copy can be read.
    const corsUploads = comfyState.uploads.length;
    const cors = await analyzeFromTagger(adapters, await openVideoPage(adapters, "/video-foreign-cors"));
    check(
      "Video analysis: a cross-origin video whose server sends CORS headers is sampled through a CORS copy",
      comfyState.uploads.length - corsUploads === EXPECTED_FRAMES && titleOf(cors.chips, "mock_tag") === `In ${EXPECTED_FRAMES} of ${EXPECTED_FRAMES} frames`,
      { uploads: comfyState.uploads.length - corsUploads, cors },
    );

    // Cross-origin video without CORS: frames cannot be read (tainted canvas), unless the browser lets the extension read that host.
    const blockedUploads = comfyState.uploads.length;
    const blocked = await analyzeFromTagger(adapters, await openVideoPage(adapters, "/video-foreign"));
    const explained = /Video analysis failed: The video is from another site that does not allow reading its frames \(cross-origin video without CORS headers\)/.test(blocked.message);
    check(
      "Video analysis: a cross-origin video without CORS ends with a clear error and nothing sent (or, where the browser allows reading it, normal results); the AI button is idle again",
      !blocked.busy && blocked.label === "AI" && ((explained && comfyState.uploads.length === blockedUploads) || titleOf(blocked.chips, "mock_tag").startsWith("In ")),
      { blocked, uploads: comfyState.uploads.length - blockedUploads },
    );

    // Live stream (no duration): only the current frame, with a note.
    const liveUploads = comfyState.uploads.length;
    const live = await analyzeFromTagger(adapters, await openVideoPage(adapters, "/video-live"));
    check(
      "Video analysis: a live stream (srcObject, no duration) analyzes only the current frame and says so",
      comfyState.uploads.length - liveUploads === 1 && /Live stream: only the current frame/.test(live.note) && titleOf(live.chips, "mock_tag") === "In 1 of 1 frame",
      { live, uploads: comfyState.uploads.length - liveUploads },
    );

    // MediaSource stream: the player cannot load it, so the preview mirrors the page's player, and the controls drive it.
    const mse = await openVideoPage(adapters, "/video-mse");
    await evaluate(mse, `(() => { ${ROOT}.querySelector("#lm-focus-header").click(); return true; })()`);
    const mseOpen = await waitFor(evaluate, mse, FOCUS_STATE, (state) => state.open && state.media === "lm-focus-video-mirror" && state.dimensions.includes("×"), 8000);
    const pixel = await waitFor(evaluate, mse, MIRROR_PIXEL, (value) => Array.isArray(value) && value[3] > 0 && value[0] + value[1] + value[2] > 60, 5000);
    await evaluate(mse, focusButton("Play"));
    const msePlaying = await waitFor(evaluate, mse, FOCUS_STATE, (state) => !state.pageVideo.paused && state.play === "Pause", 5000);
    await sleep(300);
    await evaluate(mse, focusButton("Stop"));
    const mseStopped = await waitFor(evaluate, mse, FOCUS_STATE, (state) => state.pageVideo.paused && state.pageVideo.time === 0, 3000);
    check(
      "Focus Mode video: a MediaSource stream shows a visible preview of the page's player with a short note in the panel header; Play and Stop control the page's player",
      mseOpen?.open === true && mseOpen.media === "lm-focus-video-mirror" && /page's player/.test(mseOpen.note) && mseOpen.dimensions === `${SAMPLE_VIDEO.width} × ${SAMPLE_VIDEO.height} px` && Boolean(pixel) && msePlaying?.open === true && mseStopped?.open === true,
      { open: mseOpen?.open ? { media: mseOpen.media, note: mseOpen.note, dimensions: mseOpen.dimensions } : mseOpen, pixel, playing: msePlaying?.open ? msePlaying.pageVideo : msePlaying, stopped: mseStopped?.open ? mseStopped.pageVideo : mseStopped },
    );
    await evaluate(mse, `(() => { ${FOCUS}.querySelector(".lm-focus-exit").click(); return true; })()`);

    // Back to the default interval for later checks and runs.
    await evaluate(page, SHOW_VIEW("#lm-tab-btn-sites"));
    await evaluate(page, setInterval(10));
  } finally {
    comfyState.online = false;
    comfyState.tagsFor = null;
    comfyState.promptDelayMs = 0;
  }
}
