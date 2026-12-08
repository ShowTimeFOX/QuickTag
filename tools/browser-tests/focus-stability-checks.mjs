// Focus Mode layout stability on laptop-sized viewports, shared by chrome.mjs
// and firefox.mjs: muting and unmuting tags (with Live sync on, and off so
// "Unapplied changes" appears) must not move or resize the top bar, its
// controls, the panels, the palette chips, or the tag badges.
// Restores the viewport, the Live sync preference, and an empty tag list.
import { ROOT, READY, waitFor } from "./checks.mjs";

const FOCUS = `${ROOT}.querySelector("#lm-focus-root")`;
const VIEWPORTS = [
  { width: 1280, height: 720 },
  { width: 1024, height: 640 },
];
// Up to this many palette tags are added (at least three are needed).
const TAG_COUNT = 6;

const OPEN_FOCUS = `(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "F", code: "KeyF", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true, composed: true })); return true; })()`;
const READY_STATE = `(() => { const focus = ${FOCUS}; return Boolean(focus && !focus.hidden && focus.querySelectorAll(".lm-focus-palette-body .lazymod-chip").length >= 3); })()`;
const CLOSE_FOCUS = `(() => { ${FOCUS}.querySelector(".lm-focus-exit").click(); return true; })()`;
/** Adds the first palette chips that are not active yet; returns their tags. */
const ADD_PALETTE_TAGS = `(() => {
  const chips = [...${FOCUS}.querySelectorAll(".lm-focus-palette-body .lazymod-chip")].filter((chip) => !chip.classList.contains("active")).slice(0, ${TAG_COUNT});
  chips.forEach((chip) => chip.click());
  return chips.map((chip) => chip.dataset.tag);
})()`;
const toggleBadge = (tag) => `(() => { ${FOCUS}.querySelector('.lm-focus-badge[data-tag=' + JSON.stringify(${JSON.stringify(tag)}) + '] .lm-focus-badge-toggle').click(); return true; })()`;
const removeTags = (tags) => `(() => { const focus = ${FOCUS}; for (const tag of ${JSON.stringify(tags)}) focus.querySelector('.lm-focus-badge[data-tag=' + JSON.stringify(tag) + '] .lm-focus-badge-remove')?.click(); return focus.querySelectorAll(".lm-focus-badge").length; })()`;
const setLiveSync = (on) => `(() => { const input = ${FOCUS}.querySelector(".lm-focus-live-sync input"); if (input.checked !== ${on}) input.click(); return input.checked; })()`;

/** Every box that must stay put, rounded to half pixels. */
const SNAPSHOT = `(() => {
  const focus = ${FOCUS};
  const box = (element) => { const r = element.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((value) => Math.round(value * 2) / 2).join(","); };
  const visible = (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
  const topbar = focus.querySelector(".lm-focus-topbar");
  const dirty = focus.querySelector(".lm-focus-dirty");
  return {
    count: focus.querySelector(".lm-focus-count").textContent,
    muted: [...focus.querySelectorAll(".lm-focus-badge.muted")].map((badge) => badge.dataset.tag),
    dirtyShown: visible(dirty),
    boxes: {
      topbar: box(topbar),
      controls: [...topbar.querySelectorAll(".lm-focus-count, .lm-focus-dirty, label, select, button")].filter((element) => element.getClientRects().length > 0).map(box),
      panels: [...focus.querySelectorAll(".lm-focus-grid > .lm-focus-panel")].filter(visible).map(box),
      chips: [...focus.querySelectorAll(".lm-focus-palette-body .lazymod-chip")].map(box),
      badges: [...focus.querySelectorAll(".lm-focus-badge")].map(box),
    },
  };
})()`;

/** The groups of boxes that moved between two snapshots. */
function moved(before, after) {
  return Object.keys(before.boxes).filter((group) => JSON.stringify(before.boxes[group]) !== JSON.stringify(after.boxes[group]));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runFocusStabilityChecks({ open, evaluate, check, origin, setViewport }) {
  const page = await open(`${origin}/plain?stability=${Date.now()}`);
  await waitFor(evaluate, page, READY, Boolean, 10000);
  let tags = [];
  try {
    for (const viewport of VIEWPORTS) {
      await setViewport(page, viewport);
      await sleep(300);
      await evaluate(page, OPEN_FOCUS);
      await waitFor(evaluate, page, READY_STATE, Boolean, 5000);
      tags = await evaluate(page, ADD_PALETTE_TAGS);
      await sleep(300);
      const label = `${viewport.width}×${viewport.height}`;

      // Live sync on: mute two tags, then switch them on again.
      const start = await evaluate(page, SNAPSHOT);
      await evaluate(page, toggleBadge(tags[0]));
      await sleep(150);
      const oneMuted = await evaluate(page, SNAPSHOT);
      await evaluate(page, toggleBadge(tags[1]));
      await sleep(150);
      const twoMuted = await evaluate(page, SNAPSHOT);
      await evaluate(page, toggleBadge(tags[0]));
      await evaluate(page, toggleBadge(tags[1]));
      await sleep(150);
      const unmuted = await evaluate(page, SNAPSHOT);
      check(
        `Focus Mode layout (${label}): muting and unmuting tags moves nothing (top bar, its controls, panels, palette chips, badges)`,
        tags.length >= 3 &&
          oneMuted.muted.length === 1 &&
          /1 muted/.test(oneMuted.count) &&
          twoMuted.muted.length === 2 &&
          unmuted.muted.length === 0 &&
          moved(start, oneMuted).length === 0 &&
          moved(start, twoMuted).length === 0 &&
          moved(start, unmuted).length === 0,
        { tags, counts: [start.count, oneMuted.count, twoMuted.count, unmuted.count], moved: { oneMuted: moved(start, oneMuted), twoMuted: moved(start, twoMuted), unmuted: moved(start, unmuted) } },
      );

      // Live sync off: the first mute shows "Unapplied changes" in its reserved place.
      await evaluate(page, setLiveSync(false));
      await sleep(150);
      const offStart = await evaluate(page, SNAPSHOT);
      await evaluate(page, toggleBadge(tags[2]));
      await sleep(150);
      const offMuted = await evaluate(page, SNAPSHOT);
      check(
        `Focus Mode layout (${label}): with Live sync off, "Unapplied changes" appears without moving anything`,
        !offStart.dirtyShown && offMuted.dirtyShown && offMuted.muted.length === 1 && moved(offStart, offMuted).length === 0,
        { dirty: [offStart.dirtyShown, offMuted.dirtyShown], moved: moved(offStart, offMuted) },
      );

      await evaluate(page, toggleBadge(tags[2]));
      await evaluate(page, setLiveSync(true));
      await evaluate(page, removeTags(tags));
      tags = [];
      await evaluate(page, CLOSE_FOCUS);
      await sleep(200);
    }
  } finally {
    if (tags.length) await evaluate(page, removeTags(tags)).catch(() => {});
    await evaluate(page, setLiveSync(true)).catch(() => {});
    await setViewport(page, null);
  }
}
