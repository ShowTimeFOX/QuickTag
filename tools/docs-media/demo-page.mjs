// Demo page and encoder page for capture.mjs, served from a local HTTP
// server. Everything shown is drawn here (no third-party images or names):
// a made-up "upload" page with an SVG landscape and a #tags field, which
// QuickTag's general `.*` site profile finds on its own.
import http from "node:http";

/** The tag pack imported into the demo profile (generic landscape tags). */
export const DEMO_PACK = {
  name: "Landscape Pack",
  groups: {
    Environment: {
      Location: ["mountain", "lake", "forest", "pine_tree", "valley", "river", "shore", "meadow", "cliff", "island"],
      Weather: ["sunny", "clear_sky", "cloudy", "fog", "rain", "snow", "storm", "rainbow"],
      "Time of day": ["sunrise", "morning", "noon", "sunset", "dusk", "night", "starry_sky", "golden_hour"],
    },
    Style: {
      Medium: ["digital_painting", "watercolor", "oil_painting", "vector_art", "pixel_art", "ink_sketch"],
      Mood: ["calm", "serene", "warm_colors", "cool_colors", "dramatic", "dreamy", "minimalist"],
    },
    Composition: {
      Framing: ["wide_shot", "panorama", "horizon", "silhouette", "reflection", "symmetry", "rule_of_thirds"],
      Light: ["backlight", "rim_light", "soft_light", "sun_rays", "glow", "long_shadows"],
    },
  },
};

const ART = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 420" width="720" height="420">
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#28325f"/><stop offset=".45" stop-color="#8a5a8c"/><stop offset=".75" stop-color="#f19a6b"/><stop offset="1" stop-color="#ffd59a"/></linearGradient>
  <linearGradient id="lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2a678"/><stop offset=".5" stop-color="#7d5f8f"/><stop offset="1" stop-color="#26305a"/></linearGradient>
  <radialGradient id="sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6d8"/><stop offset=".55" stop-color="#ffd38a"/><stop offset="1" stop-color="#ffd38a" stop-opacity="0"/></radialGradient>
</defs>
<rect width="720" height="420" fill="url(#sky)"/>
<circle cx="470" cy="238" r="92" fill="url(#sun)"/>
<circle cx="470" cy="238" r="34" fill="#fff3d2"/>
<path d="M0 250 L90 170 L150 215 L250 120 L330 200 L400 150 L480 230 L560 160 L640 215 L720 175 L720 270 L0 270 Z" fill="#5b4a7d" opacity=".75"/>
<path d="M0 270 L70 220 L140 250 L210 190 L300 262 L380 215 L470 262 L560 205 L650 255 L720 228 L720 285 L0 285 Z" fill="#3d3765"/>
<rect y="282" width="720" height="138" fill="url(#lake)"/>
<g fill="#fff0c8" opacity=".55"><rect x="430" y="300" width="80" height="3" rx="1.5"/><rect x="445" y="318" width="50" height="3" rx="1.5"/><rect x="455" y="336" width="30" height="2" rx="1"/></g>
<path d="M0 420 L0 300 Q120 290 220 318 T420 330 L420 420 Z" fill="#1d2343"/>
<g fill="#151a33">
  <path d="M40 330 l18 -70 l18 70 Z"/><path d="M70 336 l22 -88 l22 88 Z"/><path d="M110 332 l16 -60 l16 60 Z"/>
  <path d="M150 340 l24 -96 l24 96 Z"/><path d="M196 336 l15 -56 l15 56 Z"/><path d="M640 300 l14 -52 l14 52 Z"/><path d="M664 304 l20 -74 l20 74 Z"/>
</g>
</svg>`;

const DEMO_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Gallery · Upload</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 system-ui, "Segoe UI", sans-serif; color: #1f2733; background: #eef1f5; }
  header { display: flex; align-items: center; gap: 18px; height: 52px; padding: 0 24px; background: #fff; border-bottom: 1px solid #dde3ea; }
  header b { font-size: 16px; }
  header span { color: #6b7686; }
  main { padding: 20px 24px; }
  #image { display: block; width: 720px; height: 420px; border-radius: 10px; box-shadow: 0 6px 22px rgba(20, 30, 50, .16); }
  label { display: block; margin: 14px 0 6px; font-weight: 600; }
  #tags { width: 720px; height: 64px; padding: 8px 10px; border: 1px solid #c9d2dd; border-radius: 8px; font: 13px/1.5 ui-monospace, Consolas, monospace; resize: none; }
</style></head>
<body><header><b>Gallery</b><span>Upload</span><span>Browse</span><span>Collections</span></header>
<main><img id="image" src="/art.svg" alt="Sunset over a mountain lake"><label for="tags">Tags</label><textarea id="tags"></textarea></main></body></html>`;

// Turns recorded screencast frames into a looping WebM (canvas +
// MediaRecorder) and a WebP poster. Driven by capture.mjs through
// window.encodeClip(); frames are fetched from this server.
const ENCODER_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>encoder</title></head><body>
<canvas id="canvas"></canvas>
<script>
const CURSOR = new Path2D("M0 0 L0 17 L4.5 13 L7.5 20 L10.5 18.8 L7.6 12 L13 12 Z");
const load = (src) => new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = src; });
const toBase64 = (blob) => new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(",")[1]); reader.readAsDataURL(blob); });

function pointerAt(pointer, time) {
  let last = null;
  for (const point of pointer) { if (point.t > time) break; last = point; }
  return last;
}

function draw(context, image, clip, pointer, clicks, time) {
  context.drawImage(image, clip.x, clip.y, clip.width, clip.height, 0, 0, clip.width, clip.height);
  clicks.filter((click) => time >= click.t && time - click.t < 0.45).forEach((click) => {
    const progress = (time - click.t) / 0.45;
    context.beginPath();
    context.arc(click.x - clip.x, click.y - clip.y, 6 + progress * 16, 0, Math.PI * 2);
    context.strokeStyle = "rgba(124, 175, 255, " + (0.85 * (1 - progress)) + ")";
    context.lineWidth = 2.5;
    context.stroke();
  });
  const point = pointerAt(pointer, time);
  if (!point) return;
  context.save();
  context.translate(point.x - clip.x, point.y - clip.y);
  context.fillStyle = "#fff"; context.strokeStyle = "#111"; context.lineWidth = 1.4; context.lineJoin = "round";
  context.fill(CURSOR); context.stroke(CURSOR);
  context.restore();
}

window.encodeClip = async ({ clip, fps, bitrate, hold, posterAt }) => {
  const meta = await (await fetch("/clip/meta.json")).json();
  const images = await Promise.all(meta.frames.map((frame, index) => load("/clip/frame-" + index + ".jpg")));
  const canvas = document.getElementById("canvas");
  canvas.width = clip.width; canvas.height = clip.height;
  const context = canvas.getContext("2d");
  const start = meta.frames[0].t;
  const duration = meta.frames[meta.frames.length - 1].t - start + hold;
  const frameAt = (time) => { let index = 0; while (index + 1 < meta.frames.length && meta.frames[index + 1].t - start <= time) index += 1; return index; };
  const pointer = meta.pointer.map((point) => ({ ...point, t: point.t - start }));
  const clicks = meta.clicks.map((click) => ({ ...click, t: click.t - start }));

  // Poster first (a still for reduced motion and before playback).
  const posterTime = Math.min(duration, Math.max(0, posterAt ?? duration - hold));
  draw(context, images[frameAt(posterTime)], clip, pointer, [], posterTime);
  const poster = canvas.toDataURL("image/webp", 0.82).split(",")[1];

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp9", videoBitsPerSecond: bitrate });
  const chunks = [];
  recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
  const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
  recorder.start();
  const began = performance.now();
  await new Promise((resolve) => {
    const tick = () => {
      const time = (performance.now() - began) / 1000;
      draw(context, images[frameAt(time)], clip, pointer, clicks, time);
      if (time >= duration) return resolve();
      setTimeout(tick, 1000 / fps);
    };
    tick();
  });
  recorder.stop();
  await stopped;
  return { webm: await toBase64(new Blob(chunks, { type: "video/webm" })), poster, duration };
};
</script></body></html>`;

/** Starts the demo server; `clip` holds the frames encodeClip() fetches. */
export function startDemoServer() {
  const clip = { frames: [], pointer: [], clicks: [] };
  const server = http.createServer((req, res) => {
    const url = req.url.split("?")[0];
    if (url === "/demo") return send(res, "text/html", DEMO_HTML);
    if (url === "/art.svg") return send(res, "image/svg+xml", ART);
    if (url === "/encoder") return send(res, "text/html", ENCODER_HTML);
    if (url === "/clip/meta.json") {
      return send(res, "application/json", JSON.stringify({ frames: clip.frames.map(({ t }) => ({ t })), pointer: clip.pointer, clicks: clip.clicks }));
    }
    const frame = url.match(/^\/clip\/frame-(\d+)\.jpg$/);
    if (frame && clip.frames[Number(frame[1])]) return send(res, "image/jpeg", clip.frames[Number(frame[1])].data);
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, clip, origin: `http://127.0.0.1:${server.address().port}` })));
}

function send(res, type, body) {
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(body);
}
