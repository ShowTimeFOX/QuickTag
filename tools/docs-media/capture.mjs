// Regenerates the About page dock preview and the Docs demo clips from the
// real extension: loads a temporary copy into headless Chrome (like the
// browser tests), opens a local demo page (demo-page.mjs), and records
// scripted interactions with the DevTools screencast. Frames are encoded in
// the browser (canvas + MediaRecorder, VP9 WebM; no ffmpeg needed), with a
// drawn pointer and click ripples, plus a WebP poster per clip.
//
//   node tools/docs-media/capture.mjs            all media
//   node tools/docs-media/capture.mjs focus-mode one clip (or "dock-preview")
//
// Writes assets/about/dock-preview.webp and assets/docs/<clip>.webm +
// <clip>-poster.webp. Sizes are printed; keep each clip well under 1 MB.
// After changing a clip's size, update DOC_DEMOS in scripts/docs/render.js.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { browserPath, makeTempDir, cleanupTempDirs, createTestCopy, REPO_ROOT } from "../browser-tests/config.mjs";
import { DEMO_PACK, startDemoServer } from "./demo-page.mjs";

const VIEWPORT = { width: 1000, height: 620 };
const ROOT = `document.getElementById("quicktag-extension-root").shadowRoot`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const only = process.argv[2] || "";

// --- Chrome over the DevTools pipe (same approach as browser-tests/chrome.mjs) ---

const chrome = spawn(
  browserPath("chrome"),
  ["--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${makeTempDir("media-profile")}`, "--headless=new", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--force-color-profile=srgb", "about:blank"],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
);
const toChrome = chrome.stdio[3];
let nextId = 1;
let buffer = "";
const pending = new Map();
const listeners = [];
chrome.stdio[4].on("data", (chunk) => {
  buffer += chunk.toString();
  let index;
  while ((index = buffer.indexOf("\0")) >= 0) {
    const message = JSON.parse(buffer.slice(0, index));
    buffer = buffer.slice(index + 1);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
    } else listeners.forEach((listener) => listener(message));
  }
});

function send(method, params = {}, sessionId) {
  const id = nextId++;
  toChrome.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => pending.has(id) && reject(new Error(`timeout ${method}`)), 120000);
  });
}

async function openTab(url) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  await send("Runtime.enable", {}, sessionId);
  await send("Emulation.setDeviceMetricsOverride", { ...VIEWPORT, deviceScaleFactor: 1, mobile: false }, sessionId);
  await send("Page.navigate", { url }, sessionId);
  return { targetId, sessionId };
}

async function evaluate(sessionId, expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}

async function waitFor(sessionId, expression, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await evaluate(sessionId, expression).catch(() => false)) return true;
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${expression}`);
}

// --- Recording: screencast frames, pointer path, clicks ---

let recording = null;
listeners.push((message) => {
  if (message.method !== "Page.screencastFrame") return;
  send("Page.screencastFrameAck", { sessionId: message.params.sessionId }, message.sessionId).catch(() => {});
  if (recording) recording.frames.push({ t: message.params.metadata.timestamp, data: Buffer.from(message.params.data, "base64") });
});

const now = () => Date.now() / 1000;
let pointer = { x: VIEWPORT.width / 2, y: VIEWPORT.height - 40 };

function createActions(sessionId) {
  const mouse = (type, x, y, extra = {}) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", ...extra }, sessionId);
  const note = (list, entry) => recording?.[list].push({ t: now(), ...entry });

  async function moveTo(x, y, duration = 420) {
    const from = { ...pointer };
    const steps = Math.max(6, Math.round(duration / 30));
    for (let step = 1; step <= steps; step += 1) {
      const progress = step / steps;
      const ease = progress < 0.5 ? 2 * progress * progress : 1 - (-2 * progress + 2) ** 2 / 2;
      pointer = { x: from.x + (x - from.x) * ease, y: from.y + (y - from.y) * ease };
      await mouse("mouseMoved", pointer.x, pointer.y, { button: "none" });
      note("pointer", pointer);
      await sleep(duration / steps);
    }
  }

  async function center(expression) {
    const box = await evaluate(sessionId, `(() => { const element = ${expression}; if (!element) return null; const r = element.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!box) throw new Error(`Element not found: ${expression}`);
    return box;
  }

  async function click(expression, { pause = 380 } = {}) {
    const { x, y } = await center(expression);
    await moveTo(x, y);
    await sleep(120);
    await mouse("mousePressed", x, y, { clickCount: 1 });
    note("clicks", { x, y });
    await mouse("mouseReleased", x, y, { clickCount: 1 });
    await sleep(pause);
  }

  const KEYS = {
    Enter: { code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
    Escape: { code: "Escape", windowsVirtualKeyCode: 27 },
    ArrowDown: { code: "ArrowDown", windowsVirtualKeyCode: 40 },
    ArrowUp: { code: "ArrowUp", windowsVirtualKeyCode: 38 },
    Backspace: { code: "Backspace", windowsVirtualKeyCode: 8 },
  };

  async function press(key, { modifiers = 0, pause = 420 } = {}) {
    const info = KEYS[key] || { code: `Key${key.toUpperCase()}`, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), text: modifiers ? undefined : key };
    await send("Input.dispatchKeyEvent", { type: info.text ? "keyDown" : "rawKeyDown", key, modifiers, ...info }, sessionId);
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, modifiers, code: info.code, windowsVirtualKeyCode: info.windowsVirtualKeyCode }, sessionId);
    await sleep(pause);
  }

  async function type(text, delay = 140) {
    for (const character of text) await press(character, { pause: delay });
  }

  return { moveTo, click, press, type };
}

async function record(sessionId, run) {
  recording = { frames: [], pointer: [{ t: now(), ...pointer }], clicks: [] };
  await send("Page.startScreencast", { format: "jpeg", quality: 92, everyNthFrame: 1 }, sessionId);
  await sleep(400);
  await run();
  await sleep(300);
  await send("Page.stopScreencast", {}, sessionId);
  const result = recording;
  recording = null;
  return result;
}

// --- Page helpers ---

const windowRect = (sessionId) =>
  evaluate(sessionId, `(() => { const r = ${ROOT}.querySelector("#lazymod-window").getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }; })()`);

const IMPORT_PACK = `(() => {
  const input = ${ROOT}.querySelector("#lm-pack-file");
  const transfer = new DataTransfer();
  transfer.items.add(new File([${JSON.stringify(JSON.stringify(DEMO_PACK))}], "landscape.json", { type: "application/json" }));
  input.files = transfer.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
})()`;

const chip = (tag, container = `${ROOT}.querySelector("#lm-user-chips")`) => `${container}.querySelector('.lazymod-chip[data-tag="${tag}"]')`;
const FOCUS = `${ROOT}.querySelector("#lm-focus-root")`;
const focusChip = (tag) => chip(tag, `${FOCUS}.querySelector(".lm-focus-palette-body")`);
const focusBadge = (tag) => `${FOCUS}.querySelector('.lm-focus-badge[data-tag="${tag}"] .lm-focus-badge-toggle')`;
const CLEAR_TAGS = `(() => { const field = document.getElementById("tags"); field.value = ""; field.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`;

/** Fresh demo page: tagger shown, Landscape Pack active, Environment › Location. */
async function openDemo(origin) {
  const tab = await openTab(`${origin}/demo`);
  await waitFor(tab.sessionId, `(() => { const host = document.getElementById("quicktag-extension-root"); return host?.style.visibility === "visible"; })()`);
  await evaluate(tab.sessionId, `(() => { const root = ${ROOT}; if (root.querySelector("#lazymod-window").hidden) root.querySelector("#lm-show-tagger").click(); return true; })()`);
  await waitFor(tab.sessionId, `!${ROOT}.querySelector("#lazymod-window").hidden`);
  const imported = await evaluate(tab.sessionId, `${ROOT}.querySelector("#lm-pack-current")?.textContent === ${JSON.stringify(DEMO_PACK.name)}`);
  if (!imported) {
    await evaluate(tab.sessionId, IMPORT_PACK);
    await waitFor(tab.sessionId, `Boolean(${chip("mountain")})`);
  }
  await evaluate(tab.sessionId, CLEAR_TAGS);
  await sleep(600);
  return tab;
}

const closeTab = (tab) => send("Target.closeTarget", { targetId: tab.targetId }).catch(() => {});

// --- Output ---

const OUT = { about: path.join(REPO_ROOT, "assets", "about"), docs: path.join(REPO_ROOT, "assets", "docs") };
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  console.log(`  ${path.relative(REPO_ROOT, file)}  ${kb(data.length)}`);
}

async function encode(encoder, clip, name, rect, { fps = 24, bitrate = 300000, hold = 1.2, posterAt } = {}) {
  Object.assign(clip, { frames: recordingResult.frames, pointer: recordingResult.pointer, clicks: recordingResult.clicks });
  await send("Target.activateTarget", { targetId: encoder.targetId });
  const result = await evaluate(encoder.sessionId, `window.encodeClip(${JSON.stringify({ clip: rect, fps, bitrate, hold, posterAt })})`);
  write(path.join(OUT.docs, `${name}.webm`), Buffer.from(result.webm, "base64"));
  write(path.join(OUT.docs, `${name}-poster.webp`), Buffer.from(result.poster, "base64"));
  console.log(`  ${name}: ${rect.width}×${rect.height}, ${result.duration.toFixed(1)} s, ${recordingResult.frames.length} frames`);
}
let recordingResult = null;

// --- Media ---

/** Top half of the tagger window with its shadow, on a transparent page. */
async function dockPreview(origin) {
  const tab = await openDemo(origin);
  const { sessionId } = tab;
  for (const tag of ["mountain", "lake", "pine_tree"]) await evaluate(sessionId, `${chip(tag)}.click()`);
  await sleep(400);
  await evaluate(sessionId, `(() => { document.documentElement.style.background = "transparent"; document.body.style.background = "transparent"; [...document.body.children].forEach((child) => { if (child.id !== "quicktag-extension-root") child.style.visibility = "hidden"; }); return true; })()`);
  await send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } }, sessionId);
  await send("Emulation.setDeviceMetricsOverride", { ...VIEWPORT, deviceScaleFactor: 2, mobile: false }, sessionId);
  await sleep(500);
  const rect = await windowRect(sessionId);
  const margin = 18;
  const { data } = await send(
    "Page.captureScreenshot",
    { format: "webp", quality: 88, captureBeyondViewport: false, clip: { x: rect.x - margin, y: rect.y - margin, width: rect.width + margin * 2, height: Math.round(rect.height * 0.6) + margin, scale: 1 } },
    sessionId,
  );
  console.log(`dock-preview (window ${rect.width}×${rect.height})`);
  write(path.join(OUT.about, "dock-preview.webp"), Buffer.from(data, "base64"));
  await closeTab(tab);
}

/** Type-to-search, arrow keys, Enter adds, Escape clears. Cropped to the window. */
async function paletteSearch(origin, encoder, clip) {
  const tab = await openDemo(origin);
  const actions = createActions(tab.sessionId);
  const rect = await windowRect(tab.sessionId);
  await actions.moveTo(rect.x - 120, rect.y + 260, 10);
  recordingResult = await record(tab.sessionId, async () => {
    await sleep(500);
    await actions.type("sun");
    await sleep(700);
    await actions.press("ArrowDown", { pause: 550 });
    await actions.press("Enter", { pause: 900 });
    await actions.press("Escape", { pause: 500 });
    await actions.type("rainbw");
    await sleep(600);
    await actions.press("Enter", { pause: 1000 });
    await actions.press("Escape", { pause: 700 });
  });
  const pad = 10;
  await encode(encoder, clip, "palette-search", { x: rect.x - pad, y: rect.y - pad, width: rect.width + pad * 2, height: Math.min(rect.height + pad * 2, 560) }, { posterAt: 3.4 });
  await closeTab(tab);
}

/** Focus Mode: open, add tags from the palette, mute one, search, close. */
async function focusMode(origin, encoder, clip) {
  const tab = await openDemo(origin);
  const { sessionId } = tab;
  const actions = createActions(sessionId);
  await actions.moveTo(820, 420, 10);
  recordingResult = await record(sessionId, async () => {
    await sleep(500);
    await actions.click(`${ROOT}.querySelector("#lm-focus-header")`, { pause: 900 });
    await waitFor(sessionId, `Boolean(${focusChip("mountain")})`);
    for (const tag of ["mountain", "lake", "valley"]) await actions.click(focusChip(tag), { pause: 300 });
    await sleep(400);
    await actions.click(focusBadge("valley"), { pause: 700 });
    await actions.moveTo(VIEWPORT.width - 220, VIEWPORT.height - 120);
    await actions.type("snst", 160);
    await sleep(600);
    await actions.press("Enter", { pause: 1100 });
    await actions.press("Escape", { pause: 900 });
  });
  await encode(encoder, clip, "focus-mode", { x: 0, y: 0, ...VIEWPORT }, { bitrate: 420000, hold: 1.4, posterAt: 9.6 });
  await closeTab(tab);
}

/** Ghost Mode: the window turns see-through over the image, then back. */
async function ghostMode(origin, encoder, clip) {
  const tab = await openDemo(origin);
  const { sessionId } = tab;
  const actions = createActions(sessionId);
  const rect = await windowRect(sessionId);
  await actions.moveTo(rect.x + rect.width - 140, rect.y + 200, 10);
  recordingResult = await record(sessionId, async () => {
    await sleep(600);
    await actions.click(`${ROOT}.querySelector("#lm-ghost-toggle")`, { pause: 1400 });
    await actions.moveTo(rect.x - 60, rect.y + 260, 700);
    await sleep(900);
    await actions.click(`${ROOT}.querySelector("#lm-ghost-toggle")`, { pause: 1000 });
  });
  // The window over the right part of the image.
  const x = Math.max(0, rect.x - 100);
  const width = Math.min(VIEWPORT.width - x, rect.width + 340);
  await encode(encoder, clip, "ghost-mode", { x, y: 0, width, height: Math.min(VIEWPORT.height, rect.y + rect.height + 12) }, { posterAt: 2.4 });
  await closeTab(tab);
}

const CLIPS = { "palette-search": paletteSearch, "focus-mode": focusMode, "ghost-mode": ghostMode };

const { server, clip, origin } = await startDemoServer();
const extensionDir = createTestCopy({ label: "media", hubBaseUrl: `${origin}/hub/`, comfyBaseUrl: `${origin}/comfy` });
let failed = false;
try {
  await sleep(1500);
  const { id } = await send("Extensions.loadUnpacked", { path: extensionDir });
  console.log("Extension id:", id);
  if (!only || only === "dock-preview") await dockPreview(origin);
  const encoder = await openTab(`${origin}/encoder`);
  await waitFor(encoder.sessionId, "typeof window.encodeClip === 'function'");
  for (const [name, capture] of Object.entries(CLIPS)) {
    if (only && only !== name) continue;
    console.log(name);
    await capture(origin, encoder, clip);
  }
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  server.close();
  chrome.kill();
  await sleep(500);
  cleanupTempDirs();
}
process.exit(failed ? 1 : 0);
