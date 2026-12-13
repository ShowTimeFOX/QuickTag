// Focus Mode video view, used by the preview panel (focus-image.js) when AI
// analysis works on the page video (page.js getAnalysisTarget). The panel's
// viewport (`stage`) shows one of:
//
// - the video: its own <video> with the page video's URL (or MediaStream).
//   A MediaSource stream cannot be shared, and the page's CSP or server can
//   block a second copy; then a canvas mirrors the page's own player (drawn
//   on every frame while it plays) and the controls drive the page's player.
//   A short note in the panel header says so.
// - a single frame: clicking a frame in the strip shows that frame's image
//   (decoded from its JPEG, at the captured size) and moves the video to its
//   time. The Video / Frame switch in the header goes back and forth.
// Both get Fit, 1:1, and zoom from the panel (zoom-view.js).
//
// Controls: Play/Pause, Stop (pause and back to the start), a seek bar, mute,
// previous/next sampled frame (in the frame view: the previous/next frame),
// ≈1 frame back/forward, Capture frame (adds the shown video frame and
// analyzes it), and Analyze video / Stop analysis (the automatic run in
// video-analysis.js). The frame strip selects frames to analyze again or
// remove. The combined tags appear in the palette's AI group.
import { formatTimestamp } from "../../shared/video-sampling.js";
import { LOG_PREFIX } from "../../shared/constants.js";
import { on, EVENTS } from "../events.js";
import { FrameCaptureError, getReusableVideoUrl } from "../video-frames.js";
import {
  analyzeFrames,
  captureFrame,
  getVideoFrames,
  getVideoNotice,
  isVideoRunActive,
  removeFrames,
  setFrameSelected,
  showVideo,
  startVideoAnalysis,
  stopVideoAnalysis,
} from "../video-analysis.js";
import { el, button, icon, ICONS } from "./dom.js";

// Most videos run at 24–60 fps; one step is about one frame at 30 fps.
const FRAME_STEP_S = 1 / 30;
// Frames closer than this to the current time count as "here" for previous/next.
const SAMPLE_EPSILON_S = 0.05;
const PAGE_VIDEO_EVENTS = ["loadedmetadata", "loadeddata", "resize", "play", "pause", "playing", "seeked", "timeupdate", "durationchange", "volumechange", "ended"];

const STATUS_TEXT = {
  pending: () => "Not analyzed",
  analyzing: () => "Analyzing…",
  done: (frame) => `${frame.tags.length} ${frame.tags.length === 1 ? "tag" : "tags"}`,
  error: () => "Failed",
};

const MIRROR_NOTES = {
  stream: "This video streams through the page's own player (MediaSource), so it cannot play here. The preview shows the page's player, and these controls control it.",
  blocked: "The video could not be loaded here (the page's security policy or the server may block it). The preview shows the page's player, and these controls control it.",
};

/** A frame's JPEG as a bitmap, without a data: <img> (the page's img-src CSP would apply to that). */
async function decodeFrame(frame) {
  const binary = atob(frame.imageData.slice(frame.imageData.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return createImageBitmap(new Blob([bytes], { type: "image/jpeg" }));
}

/** Sets an icon button's icon and accessible label. */
function setIconButton(target, iconPath, label) {
  target.replaceChildren(icon(iconPath));
  target.title = label;
  target.setAttribute("aria-label", label);
}

/**
 * @param {object} api the Focus Mode controller api
 * @param {{ show(media: Element, width: number, height: number): void, setSize(width: number, height: number): void, setMessage(text: string): void }} stage the preview panel's viewport
 */
export function createFocusVideoView(api, stage) {
  const player = el("video", { className: "lm-focus-media lm-focus-video", attrs: { playsinline: true, preload: "metadata", "aria-label": "Video from this page" } });
  const mirror = el("canvas", { className: "lm-focus-media lm-focus-video-mirror", attrs: { role: "img", "aria-label": "Video from the page's player" } });
  const frameCanvas = el("canvas", { className: "lm-focus-media lm-focus-frame-view", attrs: { role: "img" } });

  // Header: the Video / Frame switch and the short note.
  const videoTab = button("Video", { iconPath: ICONS.video, className: "lazymod-btn lm-focus-view-tab", title: "Show the video", attrs: { "aria-pressed": "true" } });
  const frameTab = button("Frame", { iconPath: ICONS.camera, className: "lazymod-btn lm-focus-view-tab", title: "Click a frame below to show it here", attrs: { "aria-pressed": "false" } });
  const note = el("span", { className: "lm-focus-video-note", hidden: true, attrs: { role: "status" } });
  const headerControls = el("div", { className: "lm-focus-video-header", hidden: true }, [
    el("div", { className: "lm-focus-view-switch", attrs: { role: "group", "aria-label": "Preview" } }, [videoTab, frameTab]),
    note,
  ]);

  const iconButton = (iconPath, title) => button("", { iconPath, className: "lazymod-btn lm-focus-icon-btn", title, attrs: { "aria-label": title } });
  const playButton = iconButton(ICONS.play, "Play");
  playButton.classList.add("lm-focus-play");
  const stopButton = iconButton(ICONS.stop, "Stop");
  const muteButton = iconButton(ICONS.volume, "Mute");
  const seekBar = el("input", { className: "lm-focus-video-seek", attrs: { type: "range", min: "0", max: "0", step: "any", value: "0", "aria-label": "Position in the video" } });
  const meta = el("span", { className: "lm-focus-meta lm-focus-video-meta" });
  const prevSampleButton = iconButton(ICONS.samplePrev, "Previous sampled frame");
  const frameBackButton = iconButton(ICONS.frameBack, "Back one frame");
  const frameForwardButton = iconButton(ICONS.frameForward, "Forward one frame");
  const nextSampleButton = iconButton(ICONS.sampleNext, "Next sampled frame");
  const captureButton = button("Capture frame", { iconPath: ICONS.camera, title: "Add the frame shown now and analyze it" });
  const analyzeButton = button("Analyze video", { iconPath: ICONS.ai, className: "lazymod-btn lazymod-btn-accent lm-focus-video-analyze", title: "Sample frames along the video and analyze them" });
  const status = el("p", { className: "lm-focus-hint lm-focus-video-status", attrs: { role: "status", "aria-live": "polite" } });

  const framesTitle = el("h3", { className: "lm-focus-category-title", text: "Frames" });
  const analyzeSelectedButton = button("Analyze selected", { iconPath: ICONS.sync, title: "Analyze the selected frames again" });
  const removeSelectedButton = button("Remove selected", { iconPath: ICONS.trash, title: "Remove the selected frames (their tags leave the suggestions)" });
  const frameList = el("div", { className: "lm-focus-frames", attrs: { role: "list", "aria-label": "Sampled frames" } });

  const element = el("div", { className: "lm-focus-video-view", hidden: true }, [
    el("div", { className: "lm-focus-toolbar lm-focus-video-transport" }, [playButton, stopButton, seekBar, meta, muteButton]),
    el("div", { className: "lm-focus-toolbar lm-focus-video-controls" }, [prevSampleButton, frameBackButton, frameForwardButton, nextSampleButton, captureButton, analyzeButton]),
    status,
    el("div", { className: "lm-focus-toolbar lm-focus-frames-header" }, [framesTitle, analyzeSelectedButton, removeSelectedButton]),
    frameList,
  ]);

  let pageVideo = null;
  /** Why the player cannot show this video ("stream" or "blocked"); then the page's player is mirrored and controlled. */
  let mirrorReason = "";
  /** "video" or "frame": what the viewport shows. */
  let view = "video";
  /** The frame the Frame view shows (kept while the video is shown, so the switch can go back to it). */
  let shownFrameId = null;
  let frameRequest = 0;
  let pageListeners = null;
  let mirrorRaf = 0;
  let scrubbing = false;

  const activeVideo = () => (mirrorReason ? pageVideo : player);
  const videoMedia = () => (mirrorReason ? mirror : player);
  const shownFrame = () => getVideoFrames().find((frame) => frame.id === shownFrameId) || null;
  const visible = () => !element.hidden;

  // --- Video in the viewport ---

  function presentVideo() {
    const video = activeVideo();
    if (mirrorReason) sizeMirror();
    stage.show(videoMedia(), video?.videoWidth || 0, video?.videoHeight || 0);
    if (mirrorReason) scheduleMirror();
  }

  /** Keeps the mirror canvas at the page video's size; false while the page video has no picture. */
  function sizeMirror() {
    if (!pageVideo?.videoWidth || !pageVideo.videoHeight) return false;
    if (mirror.width !== pageVideo.videoWidth || mirror.height !== pageVideo.videoHeight) {
      mirror.width = pageVideo.videoWidth;
      mirror.height = pageVideo.videoHeight;
      if (view === "video" && visible()) stage.setSize(mirror.width, mirror.height);
    }
    return true;
  }

  function drawMirror() {
    mirrorRaf = 0;
    if (!mirrorReason || view !== "video" || !visible() || !sizeMirror()) return;
    try {
      mirror.getContext("2d")?.drawImage(pageVideo, 0, 0, mirror.width, mirror.height);
    } catch (error) {
      // Drawing (not reading) a video is allowed across origins; this only fails while no frame is decoded.
      console.debug(`${LOG_PREFIX} Could not draw the page video preview.`, error);
    }
    if (!pageVideo.paused && !pageVideo.ended) scheduleMirror();
  }

  function scheduleMirror() {
    if (!mirrorRaf) mirrorRaf = requestAnimationFrame(drawMirror);
  }

  function stopMirror() {
    if (mirrorRaf) cancelAnimationFrame(mirrorRaf);
    mirrorRaf = 0;
  }

  function useMirror(reason) {
    mirrorReason = reason;
    player.pause();
    note.textContent = "Showing the page's player";
    note.title = MIRROR_NOTES[reason];
    note.hidden = false;
    if (view === "video" && visible()) presentVideo();
    renderTransport();
  }

  /** Loads the page video into the player (or mirrors the page's own player). */
  function load(video) {
    pageListeners?.abort();
    pageListeners = new AbortController();
    PAGE_VIDEO_EVENTS.forEach((type) =>
      video.addEventListener(
        type,
        () => {
          if (!mirrorReason) return;
          scheduleMirror();
          renderTransport();
        },
        { signal: pageListeners.signal },
      ),
    );
    pageVideo = video;
    mirrorReason = "";
    note.hidden = true;
    shownFrameId = null;
    view = "video";
    const url = getReusableVideoUrl(video);
    if (url) {
      if (video.crossOrigin) player.crossOrigin = video.crossOrigin;
      else player.removeAttribute("crossorigin");
      if (player.src !== url) {
        player.srcObject = null;
        player.src = url;
      }
    } else if (video.srcObject) {
      player.removeAttribute("src");
      player.srcObject = video.srcObject;
    } else {
      player.removeAttribute("src");
      player.srcObject = null;
      useMirror("stream");
    }
  }

  // --- Frame in the viewport ---

  async function showFrame(frame) {
    const request = ++frameRequest;
    view = "frame";
    shownFrameId = frame.id;
    stopMirror();
    seek(frame.time);
    render();
    try {
      const bitmap = await decodeFrame(frame);
      if (request !== frameRequest) {
        bitmap.close();
        return;
      }
      frameCanvas.width = bitmap.width;
      frameCanvas.height = bitmap.height;
      frameCanvas.getContext("2d")?.drawImage(bitmap, 0, 0);
      bitmap.close();
      frameCanvas.setAttribute("aria-label", `Frame at ${formatTimestamp(frame.time)}`);
      stage.show(frameCanvas, frameCanvas.width, frameCanvas.height);
    } catch (error) {
      if (request !== frameRequest) return;
      console.warn(`${LOG_PREFIX} Could not show the video frame.`, error);
      stage.show(frameCanvas, 0, 0);
      stage.setMessage(`This frame could not be shown: ${error?.message || error}`);
    }
  }

  function showVideoView() {
    frameRequest += 1;
    view = "video";
    presentVideo();
    render();
  }

  // --- Playback ---

  function seekTo(time) {
    const video = activeVideo();
    if (!video) return;
    const end = Number.isFinite(video.duration) ? video.duration : time;
    video.currentTime = Math.max(0, Math.min(end, time));
  }

  /** Frame steps and sample jumps pause first, so the shown frame stays put. */
  function seek(time) {
    activeVideo()?.pause();
    seekTo(time);
  }

  function togglePlay() {
    const video = activeVideo();
    if (!video) return;
    if (view === "frame") showVideoView();
    if (!video.paused && !video.ended) {
      video.pause();
      return;
    }
    video.play().catch((error) => api.setStatus(`The video could not be played: ${error.message}`, "error"));
  }

  function stopPlayback() {
    const video = activeVideo();
    if (!video) return;
    if (view === "frame") showVideoView();
    video.pause();
    if (Number.isFinite(video.duration)) seekTo(0);
  }

  /** Video view: seek to the previous/next sampled frame. Frame view: show the previous/next frame. */
  function jumpToSample(direction) {
    const frames = getVideoFrames();
    if (view === "frame") {
      const target = frames[frames.findIndex((frame) => frame.id === shownFrameId) + direction];
      if (target) showFrame(target);
      return;
    }
    const now = activeVideo()?.currentTime ?? 0;
    const times = frames.map((frame) => frame.time).sort((a, b) => a - b);
    const target = direction > 0 ? times.find((time) => time > now + SAMPLE_EPSILON_S) : times.reverse().find((time) => time < now - SAMPLE_EPSILON_S);
    if (target !== undefined) seek(target);
  }

  function step(direction) {
    if (view === "frame") showVideoView();
    seek((activeVideo()?.currentTime ?? 0) + direction * FRAME_STEP_S);
  }

  // --- Rendering ---

  function renderTransport() {
    const video = activeVideo();
    const hasVideo = Boolean(video && video.readyState >= 1);
    const playing = hasVideo && !video.paused && !video.ended;
    setIconButton(playButton, playing ? ICONS.pause : ICONS.play, playing ? "Pause" : "Play");
    setIconButton(muteButton, video?.muted ? ICONS.muted : ICONS.volume, video?.muted ? "Unmute" : "Mute");
    playButton.disabled = stopButton.disabled = muteButton.disabled = !hasVideo;
    const duration = hasVideo && Number.isFinite(video.duration) ? video.duration : 0;
    seekBar.disabled = !duration;
    seekBar.max = String(duration);
    if (!scrubbing) seekBar.value = String(hasVideo ? Math.min(video.currentTime, duration) : 0);
    const length = !hasVideo ? "" : duration ? formatTimestamp(duration) : "live";
    meta.textContent = length ? `${formatTimestamp(video.currentTime)} / ${length}` : "";
    seekBar.setAttribute("aria-valuetext", meta.textContent || "No video");
  }

  function renderSwitch() {
    const frame = shownFrame();
    videoTab.setAttribute("aria-pressed", String(view === "video"));
    frameTab.setAttribute("aria-pressed", String(view === "frame"));
    frameTab.disabled = !frame;
    frameTab.lastElementChild.textContent = frame ? `Frame ${formatTimestamp(frame.time)}` : "Frame";
    frameTab.title = frame ? `Show the frame at ${formatTimestamp(frame.time)}` : "Click a frame below to show it here";
    element.dataset.view = view;
  }

  function frameCard(frame, busy) {
    const thumbnail = el("canvas", { className: "lm-focus-frame-canvas", attrs: { width: frame.thumbnail.width, height: frame.thumbnail.height } });
    thumbnail.getContext("2d")?.drawImage(frame.thumbnail, 0, 0);
    const time = formatTimestamp(frame.time);
    const current = view === "frame" && frame.id === shownFrameId;
    const checkbox = el("input", { attrs: { type: "checkbox", "aria-label": `Select the frame at ${time}` } });
    checkbox.checked = frame.selected;
    checkbox.disabled = busy;
    checkbox.addEventListener("change", () => setFrameSelected(frame.id, checkbox.checked));
    const remove = button("", { iconPath: ICONS.close, className: "lazymod-btn lm-focus-icon-btn lm-focus-frame-remove", title: `Remove the frame at ${time}`, attrs: { "aria-label": `Remove the frame at ${time}` } });
    remove.disabled = busy;
    remove.addEventListener("click", () => removeFrames([frame.id]));
    const show = el("button", { className: "lm-focus-frame-thumb", title: `Show this frame (${time})`, attrs: { type: "button", "aria-pressed": String(current) } }, [thumbnail]);
    show.addEventListener("click", () => showFrame(frame));
    const details = frame.status === "error" ? frame.error : frame.tags.join(", ");
    return el(
      "div",
      { className: `lm-focus-frame${current ? " is-current" : ""}`, dataset: { status: frame.status, frameId: String(frame.id), manual: String(frame.manual) }, title: details, attrs: { role: "listitem" } },
      [
        show,
        el("div", { className: "lm-focus-frame-meta" }, [el("label", { className: "lm-focus-frame-select" }, [checkbox, el("span", { text: `${time}${frame.manual ? " +" : ""}` })]), remove]),
        el("span", { className: "lm-focus-frame-status", text: STATUS_TEXT[frame.status](frame) }),
      ],
    );
  }

  function render() {
    // The shown frame was removed (or the frames belong to another video): back to the video.
    if (shownFrameId !== null && !shownFrame()) {
      shownFrameId = null;
      if (view === "frame") {
        showVideoView();
        return;
      }
    }
    const busy = isVideoRunActive();
    const frames = getVideoFrames();
    const selected = frames.filter((frame) => frame.selected).map((frame) => frame.id);
    analyzeButton.lastElementChild.textContent = busy ? "Stop analysis" : "Analyze video";
    analyzeButton.title = busy ? "Stop the analysis (frames analyzed so far are kept)" : "Sample frames along the video and analyze them";
    analyzeButton.disabled = !pageVideo;
    captureButton.disabled = busy || !pageVideo || view === "frame";
    captureButton.title = view === "frame" ? "Switch to Video to capture the frame shown there" : "Add the frame shown now and analyze it";
    analyzeSelectedButton.disabled = busy || !selected.length;
    removeSelectedButton.disabled = busy || !selected.length;
    analyzeSelectedButton.lastElementChild.textContent = selected.length ? `Analyze selected (${selected.length})` : "Analyze selected";
    prevSampleButton.disabled = nextSampleButton.disabled = !frames.length;
    framesTitle.textContent = frames.length ? `Frames (${frames.length})` : "Frames";
    frameList.replaceChildren(
      ...(frames.length ? frames.map((frame) => frameCard(frame, busy)) : [el("p", { className: "lm-focus-empty", text: "No frames yet. Analyze video samples them automatically; Capture frame adds the one shown." })]),
    );
    const notice = getVideoNotice();
    status.textContent = busy ? "Analyzing… the AI group in the palette shows the progress." : notice.message;
    status.dataset.state = busy ? "busy" : notice.state;
    renderSwitch();
    renderTransport();
  }

  /** After a tainted frame: load the player again as a CORS request (works when the server allows it). */
  function reloadWithCors() {
    const time = player.currentTime;
    player.crossOrigin = "anonymous";
    player.addEventListener("loadedmetadata", () => (player.currentTime = time), { once: true });
    player.load();
  }

  async function capture() {
    const video = activeVideo();
    try {
      await captureFrame(video, pageVideo);
    } catch (error) {
      if (error instanceof FrameCaptureError && error.code === "tainted" && video === player && !player.crossOrigin) {
        reloadWithCors();
        api.setStatus("The video was loaded again with a CORS request so its frames can be read. Try Capture frame again.", "info");
        return;
      }
      api.setStatus(error instanceof FrameCaptureError ? error.message : `Could not capture the frame: ${error.message}`, "error");
    }
  }

  videoTab.addEventListener("click", () => {
    if (view !== "video") showVideoView();
  });
  frameTab.addEventListener("click", () => {
    const frame = shownFrame();
    if (frame && view !== "frame") showFrame(frame);
  });
  playButton.addEventListener("click", togglePlay);
  stopButton.addEventListener("click", stopPlayback);
  muteButton.addEventListener("click", () => {
    const video = activeVideo();
    if (video) video.muted = !video.muted;
  });
  seekBar.addEventListener("input", () => {
    scrubbing = true;
    if (view === "frame") showVideoView();
    seekTo(Number(seekBar.value));
  });
  seekBar.addEventListener("change", () => {
    scrubbing = false;
    renderTransport();
  });
  prevSampleButton.addEventListener("click", () => jumpToSample(-1));
  nextSampleButton.addEventListener("click", () => jumpToSample(1));
  frameBackButton.addEventListener("click", () => step(-1));
  frameForwardButton.addEventListener("click", () => step(1));
  captureButton.addEventListener("click", capture);
  analyzeButton.addEventListener("click", () => {
    if (isVideoRunActive()) stopVideoAnalysis();
    else if (pageVideo) startVideoAnalysis(pageVideo).catch((error) => api.setStatus(`Video analysis failed: ${error.message}`, "error"));
  });
  analyzeSelectedButton.addEventListener("click", () => analyzeFrames(getVideoFrames().filter((frame) => frame.selected).map((frame) => frame.id)));
  removeSelectedButton.addEventListener("click", () => removeFrames(getVideoFrames().filter((frame) => frame.selected).map((frame) => frame.id)));

  ["play", "pause", "playing", "seeked", "timeupdate", "durationchange", "volumechange", "ended"].forEach((type) => player.addEventListener(type, renderTransport));
  ["loadedmetadata", "resize"].forEach((type) =>
    player.addEventListener(type, () => {
      if (!mirrorReason && view === "video" && visible()) stage.setSize(player.videoWidth, player.videoHeight);
      renderTransport();
    }),
  );
  player.addEventListener("error", () => {
    // The page's CSP (media-src) or the server can block a second copy; the page's own player still works.
    if (!pageVideo || mirrorReason || !player.getAttribute("src")) return;
    useMirror("blocked");
  });
  on(EVENTS.videoFramesChanged, () => {
    if (visible()) render();
  });
  on(EVENTS.focusModeChanged, ({ active }) => {
    if (active) return;
    player.pause();
    stopMirror();
  });

  return {
    element,
    headerControls,
    /** Shows `video` (the page video); keeps the frames and the view when it is the same video. */
    show(video) {
      element.hidden = false;
      headerControls.hidden = false;
      if (video !== pageVideo || (getReusableVideoUrl(video) && player.src !== getReusableVideoUrl(video))) load(video);
      showVideo(video);
      const frame = view === "frame" ? shownFrame() : null;
      if (frame) showFrame(frame);
      else showVideoView();
    },
    hide() {
      element.hidden = true;
      headerControls.hidden = true;
      frameRequest += 1;
      player.pause();
      stopMirror();
    },
  };
}
