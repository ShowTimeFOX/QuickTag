// Pan and zoom for one media element (an <img>, <video>, or <canvas>) inside
// a viewport, used by the Focus Mode preview for images, the video, and a
// selected video frame, so all three behave the same:
//
// - The media is absolutely positioned and sized from `scale` (displayed px
//   per media px) and `x/y`.
// - Fit starts at the scale that fills the viewport with the whole media:
//   larger media are scaled down, smaller media up (at most MAX_SCALE); 1:1
//   starts at the natural size. The mode comes from `getMode()`.
// - The mouse wheel zooms around the pointer; dragging pans. Wheel events are
//   only handled inside the viewport (never the page or panel).
// - reset() (Fit, 1:1, double-click, the zoom label) returns to the mode's
//   start, so the view can't get stuck; pan is clamped so the media always
//   stays in view.
// - Viewport size changes refit in Fit mode, else keep the media in view.

const MAX_SCALE = 8;
const WHEEL_ZOOM_SPEED = 0.0015;

/**
 * @param {HTMLElement} viewport
 * @param {{ getMode: () => "fit" | "actual", onChange?: (scale: number | null) => void }} options
 */
export function createZoomView(viewport, { getMode, onChange = () => {} }) {
  const view = { media: null, width: 0, height: 0, scale: 1, x: 0, y: 0, drag: null };

  const ready = () => Boolean(view.media && view.width && view.height);

  function fitScaleFor(spaceWidth, spaceHeight) {
    if (!view.width || !view.height || !spaceWidth || !spaceHeight) return 1;
    return Math.min(MAX_SCALE, spaceWidth / view.width, spaceHeight / view.height);
  }
  const fitScale = () => fitScaleFor(viewport.clientWidth, viewport.clientHeight);

  /** Centered when smaller than the viewport; edges never inside when larger. */
  function clampPosition() {
    const clampAxis = (offset, shown, space) => (shown <= space ? (space - shown) / 2 : Math.min(0, Math.max(space - shown, offset)));
    view.x = clampAxis(view.x, view.width * view.scale, viewport.clientWidth);
    view.y = clampAxis(view.y, view.height * view.scale, viewport.clientHeight);
  }

  function apply() {
    viewport.classList.toggle("has-media", ready());
    if (!ready()) {
      viewport.classList.remove("can-pan");
      onChange(null);
      return;
    }
    clampPosition();
    const { style } = view.media;
    style.width = `${view.width * view.scale}px`;
    style.height = `${view.height * view.scale}px`;
    style.transform = `translate(${view.x}px, ${view.y}px)`;
    viewport.classList.toggle("can-pan", view.width * view.scale > viewport.clientWidth + 0.5 || view.height * view.scale > viewport.clientHeight + 0.5);
    onChange(view.scale);
  }

  /** Back to the mode's start: fit (or 1:1), centered. */
  function reset() {
    view.scale = getMode() === "actual" ? 1 : fitScale();
    // Top-left for larger media; clampPosition centers smaller media.
    view.x = 0;
    view.y = 0;
    apply();
  }

  /** Zooms to `scale`, keeping the media point under (clientX, clientY) in place. */
  function zoomAt(scale, clientX, clientY) {
    const rect = viewport.getBoundingClientRect();
    const pointX = clientX - rect.left;
    const pointY = clientY - rect.top;
    const next = Math.min(MAX_SCALE, Math.max(Math.min(fitScale(), 1), scale));
    view.x = pointX - ((pointX - view.x) * next) / view.scale;
    view.y = pointY - ((pointY - view.y) * next) / view.scale;
    view.scale = next;
    apply();
  }

  viewport.addEventListener(
    "wheel",
    (event) => {
      if (!ready() || view.media.hidden) return;
      event.preventDefault();
      const pixels = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * viewport.clientHeight : event.deltaY;
      zoomAt(view.scale * Math.exp(-pixels * WHEEL_ZOOM_SPEED), event.clientX, event.clientY);
    },
    { passive: false },
  );

  viewport.addEventListener("pointerdown", (event) => {
    if (!ready() || view.media.hidden || event.button !== 0) return;
    event.preventDefault();
    view.drag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: view.x, y: view.y };
    try {
      viewport.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointers cannot be captured; dragging still works inside the viewport.
    }
    viewport.classList.add("is-dragging");
  });
  viewport.addEventListener("pointermove", (event) => {
    if (!view.drag || event.pointerId !== view.drag.pointerId) return;
    view.x = view.drag.x + event.clientX - view.drag.startX;
    view.y = view.drag.y + event.clientY - view.drag.startY;
    apply();
  });
  const endDrag = (event) => {
    if (!view.drag || event.pointerId !== view.drag.pointerId) return;
    view.drag = null;
    viewport.classList.remove("is-dragging");
  };
  viewport.addEventListener("pointerup", endDrag);
  viewport.addEventListener("pointercancel", endDrag);
  viewport.addEventListener("lostpointercapture", endDrag);
  viewport.addEventListener("dblclick", reset);

  let lastWidth = 0;
  let lastHeight = 0;
  new ResizeObserver(() => {
    if (viewport.clientWidth === lastWidth && viewport.clientHeight === lastHeight) return;
    const wasFit = ready() && Math.abs(view.scale - fitScaleFor(lastWidth, lastHeight)) < 0.001;
    lastWidth = viewport.clientWidth;
    lastHeight = viewport.clientHeight;
    if (wasFit && getMode() === "fit") reset();
    else apply();
  }).observe(viewport);

  return {
    /** Shows `media` (already a child of the viewport) at `width` × `height` natural px, from the mode's start. */
    setMedia(media, width, height) {
      view.media = media;
      view.width = width || 0;
      view.height = height || 0;
      view.drag = null;
      reset();
    },
    /** The natural size changed (video metadata, a new frame): start again from the mode's start. */
    setSize(width, height) {
      if (view.width === width && view.height === height) return;
      view.width = width || 0;
      view.height = height || 0;
      reset();
    },
    clear() {
      view.media = null;
      view.width = 0;
      view.height = 0;
      view.drag = null;
      apply();
    },
    reset,
  };
}
