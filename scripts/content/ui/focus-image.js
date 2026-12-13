// Focus Mode preview panel: the page image found by the site profile, or,
// when AI analysis works on the page video (getAnalysisTarget), the video
// view (focus-video.js), which shows the video or a selected frame here.
//
// Image, video, and frame share one viewport and one pan/zoom model
// (zoom-view.js): Fit or 1:1 (the `imageZoom` pref), wheel zoom around the
// pointer, drag to pan, and the zoom label or a double-click to reset.
//
// The image preview is an <img> in the page's document, so the page's CSP
// (img-src) and the image server's rules apply exactly as for the page
// itself; a blocked or failed load shows a message instead.
import { getAnalysisTarget, getExplicitVideoSelector } from "../page.js";
import { el, button, ICONS } from "./dom.js";
import { createFocusVideoView } from "./focus-video.js";
import { createZoomView } from "./zoom-view.js";

export function createFocusImagePanel(api) {
  const image = el("img", { className: "lm-focus-media lm-focus-image", attrs: { alt: "Image from this page", decoding: "async", draggable: "false" } });
  const message = el("p", { className: "lm-focus-empty", hidden: true });
  const viewport = el("div", { className: "lm-focus-image-viewport", attrs: { title: "Scroll to zoom, drag to move, double-click to reset" } }, [message]);
  const dimensions = el("span", { className: "lm-focus-meta", attrs: { "aria-live": "polite" } });
  const zoomLabel = el("button", { className: "lazymod-btn lm-focus-zoom-label", text: "100%", title: "Reset zoom and position", attrs: { type: "button" } });
  const fitButton = button("Fit", { iconPath: ICONS.fit, title: "Fit to the panel" });
  const actualButton = button("1:1", { iconPath: ICONS.actual, title: "Show at the natural size" });
  const reloadButton = button("", { iconPath: ICONS.sync, className: "lazymod-btn lm-focus-icon-btn", title: "Find the page image again", attrs: { "aria-label": "Find the page image again" } });

  const zoom = createZoomView(viewport, {
    getMode: () => api.getPrefs().imageZoom,
    onChange: (scale) => {
      zoomLabel.textContent = scale === null ? "100%" : `${Math.round(scale * 100)}%`;
      zoomLabel.disabled = fitButton.disabled = actualButton.disabled = scale === null;
    },
  });

  /**
   * What the viewport shows: one media element (or a message). The video view
   * uses it too. Media shown before stay attached but hidden (the player keeps
   * its state while a frame is shown).
   */
  let shownMedia = null;
  const stage = {
    show(media, width, height) {
      if (media.parentNode !== viewport) viewport.prepend(media);
      shownMedia = media;
      viewport.querySelectorAll(".lm-focus-media").forEach((item) => (item.hidden = item !== media));
      stage.setMessage("");
      dimensions.textContent = width && height ? `${width} × ${height} px` : "";
      zoom.setMedia(media, width, height);
    },
    setSize(width, height) {
      dimensions.textContent = width && height ? `${width} × ${height} px` : "";
      zoom.setSize(width, height);
    },
    /** A message instead of the media (an empty text shows the media again). */
    setMessage(text) {
      message.textContent = text;
      message.hidden = !text;
      if (shownMedia) shownMedia.hidden = Boolean(text);
      if (text) {
        dimensions.textContent = "";
        zoom.clear();
      }
    },
    clear(text) {
      viewport.querySelectorAll(".lm-focus-media").forEach((item) => (item.hidden = true));
      shownMedia = null;
      stage.setMessage(text);
      zoom.clear();
    },
  };

  const title = el("h2", { className: "lazymod-title", text: "Image" });
  const videoView = createFocusVideoView(api, stage);
  const element = el("section", { className: "lm-focus-panel lm-focus-image-panel", attrs: { "aria-label": "Image preview" } }, [
    el("div", { className: "lm-focus-panel-header" }, [
      el("div", { className: "lm-focus-preview-heading" }, [title, videoView.headerControls]),
      el("div", { className: "lm-focus-toolbar" }, [dimensions, zoomLabel, fitButton, actualButton, reloadButton]),
    ]),
    viewport,
    videoView.element,
  ]);

  let currentUrl = null;

  function applyZoomMode() {
    const mode = api.getPrefs().imageZoom;
    viewport.dataset.zoom = mode;
    fitButton.setAttribute("aria-pressed", String(mode === "fit"));
    actualButton.setAttribute("aria-pressed", String(mode === "actual"));
  }

  function setZoomMode(mode) {
    api.setPref("imageZoom", mode);
    applyZoomMode();
    zoom.reset();
  }

  function setMode(mode) {
    const isVideo = mode === "video";
    element.dataset.mode = mode;
    element.setAttribute("aria-label", isVideo ? "Video" : "Image preview");
    title.textContent = isVideo ? "Video" : "Image";
    reloadButton.title = isVideo ? "Find the page video again" : "Find the page image again";
    reloadButton.setAttribute("aria-label", reloadButton.title);
  }

  function refresh() {
    applyZoomMode();
    const target = getAnalysisTarget();
    if (target?.kind === "video") {
      if (element.dataset.mode !== "video") currentUrl = null;
      setMode("video");
      videoView.show(target.video);
      return;
    }
    if (element.dataset.mode === "video") {
      videoView.hide();
      stage.clear("");
    }
    setMode("image");
    const url = target?.image.url;
    if (!url) {
      currentUrl = null;
      image.removeAttribute("src");
      const videoSelector = getExplicitVideoSelector();
      stage.clear(
        videoSelector
          ? `No image or video found on this page: this profile's video selector (${videoSelector}) and image selector match nothing. Pick them again in Settings.`
          : "No image found on this page. Set the image selector with Pick element in Settings.",
      );
      return;
    }
    if (url === currentUrl && image.complete && image.naturalWidth) {
      stage.show(image, image.naturalWidth, image.naturalHeight);
      return;
    }
    currentUrl = url;
    // The image stays in the viewport while it loads; its size is known on load.
    stage.show(image, 0, 0);
    dimensions.textContent = "Loading…";
    image.src = url;
  }

  image.addEventListener("load", () => {
    if (element.dataset.mode === "image") stage.show(image, image.naturalWidth, image.naturalHeight);
  });
  image.addEventListener("error", () => {
    if (element.dataset.mode === "image") stage.setMessage("The image could not be loaded here. The page's security policy or the image server may block it.");
  });

  fitButton.addEventListener("click", () => setZoomMode("fit"));
  actualButton.addEventListener("click", () => setZoomMode("actual"));
  zoomLabel.addEventListener("click", () => zoom.reset());
  reloadButton.addEventListener("click", () => {
    currentUrl = null;
    refresh();
  });

  return { element, refresh };
}
