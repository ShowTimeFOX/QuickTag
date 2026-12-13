// Docs page renderer: turns the plain data in sections.js into DOM. Only
// createElement / textContent / setAttribute / replaceChildren; content text
// is never parsed as HTML.
//
// Demo clips ({ demo } blocks): short, muted, looping WebM files packaged in
// assets/docs/ (made by tools/docs-media/capture.mjs). Only names listed in
// DOC_DEMOS are shown, always from that folder, so sections.js can never
// point a video at another address. A clip plays only while it is on screen;
// with "reduce motion" it shows its poster (a still) and plays only when the
// reader presses play.

const SVG_NS = "http://www.w3.org/2000/svg";

export function el(tagName, { className, text, attrs } = {}, children = []) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  Object.entries(attrs || {}).forEach(([name, value]) => element.setAttribute(name, value));
  element.append(...children.filter(Boolean));
  return element;
}

export function strokeIcon(pathData, className = "docs-icon") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", pathData);
  svg.appendChild(path);
  return svg;
}

/** Packaged demo clips: `<name>.webm` and `<name>-poster.webp`, with their pixel size. */
export const DOC_DEMOS = Object.freeze({
  "palette-search": Object.freeze({ width: 480, height: 560 }),
  "focus-mode": Object.freeze({ width: 1000, height: 620 }),
  "ghost-mode": Object.freeze({ width: 800, height: 620 }),
});
const DEMO_FOLDER = "../assets/docs/";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

const demoPlayback = {
  observer: null,
  motion: null,
};

const prefersReducedMotion = () => Boolean(demoPlayback.motion?.matches);

function playVisible(video) {
  video.play().catch(() => {
    // Autoplay refused (or the file failed): let the reader start it.
    video.controls = true;
  });
}

/** Reduced motion: still poster with controls. Otherwise: autoplay while visible. */
function applyMotionPreference(video) {
  const reduced = prefersReducedMotion();
  video.controls = reduced;
  video.autoplay = false;
  if (reduced) video.pause();
  else if (video.dataset.visible === "true") playVisible(video);
}

function setupDemoPlayback(video) {
  if (!demoPlayback.motion) {
    demoPlayback.motion = window.matchMedia(REDUCED_MOTION);
    demoPlayback.motion.addEventListener("change", () => document.querySelectorAll("video.docs-demo-video").forEach(applyMotionPreference));
  }
  if (!demoPlayback.observer) {
    demoPlayback.observer = new IntersectionObserver(
      (entries) =>
        entries.forEach(({ target, isIntersecting }) => {
          // Clips of a section that was replaced are left alone.
          if (!target.isConnected) {
            demoPlayback.observer.unobserve(target);
            return;
          }
          target.dataset.visible = String(isIntersecting);
          if (!isIntersecting) target.pause();
          else if (!prefersReducedMotion()) playVisible(target);
        }),
      { threshold: 0.35 },
    );
  }
  video.addEventListener("error", () => {
    // Missing or unreadable file: keep the poster, without dead controls.
    video.controls = false;
    video.closest(".docs-demo")?.classList.add("is-unavailable");
  });
  applyMotionPreference(video);
  demoPlayback.observer.observe(video);
}

/** Inline text without its markup (for labels). */
const plainText = (text) => text.replace(INLINE_PATTERN, (match, bold, code, label) => bold ?? code ?? label);

function renderDemo(block, sectionId, releases) {
  const text = el("div", { className: "docs-feature-text" }, renderBlocks(block.blocks || [], sectionId, releases));
  const media = Object.hasOwn(DOC_DEMOS, block.demo) ? DOC_DEMOS[block.demo] : null;
  if (!media) {
    console.warn("[QuickTag] Unknown docs demo:", block.demo);
    return text;
  }
  const source = `${DEMO_FOLDER}${block.demo}`;
  const video = el("video", {
    className: "docs-demo-video",
    attrs: {
      width: String(media.width),
      height: String(media.height),
      poster: `${source}-poster.webp`,
      preload: "metadata",
      muted: "",
      loop: "",
      playsinline: "",
      disablepictureinpicture: "",
      disableremoteplayback: "",
      "aria-label": `Demo: ${plainText(block.caption)}`,
    },
  });
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.src = `${source}.webm`;
  setupDemoPlayback(video);
  const figure = el("figure", { className: "docs-demo", attrs: { "data-demo": block.demo } }, [video, el("figcaption", {}, inline(block.caption))]);
  const wide = media.width / media.height > 1.2;
  return el("div", { className: `docs-feature${wide ? " docs-feature-wide" : ""}` }, [text, figure]);
}

// A low-profile marker for headings of features added in `version`.
const newPill = (version) => el("span", { className: "docs-new", text: `new in v${version}`, attrs: { title: `Since QuickTag ${version}` } });

// **bold**, `code`, [label](target)
const INLINE_PATTERN = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;

function link(label, target) {
  if (target.startsWith("#")) return el("a", { className: "docs-link", text: label, attrs: { href: target } });
  if (/^https:\/\//.test(target)) {
    return el("a", { className: "docs-link", text: label, attrs: { href: target, target: "_blank", rel: "noopener noreferrer" } });
  }
  return document.createTextNode(label); // Unknown targets stay plain text.
}

/** Inline text → nodes. Bold may contain code and links. */
export function inline(text) {
  const nodes = [];
  let last = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    if (match.index > last) nodes.push(document.createTextNode(text.slice(last, match.index)));
    const [, bold, code, label, target] = match;
    if (bold !== undefined) nodes.push(el("strong", {}, inline(bold)));
    else if (code !== undefined) nodes.push(el("code", { text: code }));
    else nodes.push(link(label, target));
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(document.createTextNode(text.slice(last)));
  return nodes;
}

function renderReleases(releases) {
  return el(
    "div",
    { className: "docs-releases" },
    releases.map((release) =>
      el("article", { className: "docs-release", attrs: { id: `release-${release.version}` } }, [
        el("header", { className: "docs-release-head" }, [
          el("span", { className: "docs-badge docs-badge-large", text: `v${release.version}` }),
          release.label ? el("span", { className: "docs-release-label", text: release.label }) : null,
        ]),
        el(
          "ul",
          { className: "docs-list" },
          release.highlights.map((item) => el("li", {}, inline(item))),
        ),
      ]),
    ),
  );
}

function renderFaq(items, sectionId) {
  return el(
    "div",
    { className: "docs-faq" },
    items.map((item) =>
      el("details", { className: "docs-faq-item", attrs: { id: `${sectionId}-${item.id}`, "data-faq": item.id } }, [
        el("summary", {}, inline(item.q)),
        el("div", { className: "docs-faq-body" }, renderBlocks(item.a, sectionId, null)),
      ]),
    ),
  );
}

function renderBlock(block, sectionId, releases) {
  if (block.heading !== undefined) {
    return el("h2", { className: "docs-heading" }, [...inline(block.heading), block.since ? newPill(block.since) : null]);
  }
  if (block.p !== undefined) return el("p", {}, inline(block.p));
  if (block.steps) return el("ol", { className: "docs-steps" }, block.steps.map((step) => el("li", {}, inline(step))));
  if (block.list) return el("ul", { className: "docs-list" }, block.list.map((item) => el("li", {}, inline(item))));
  if (block.code !== undefined) return el("pre", {}, [el("code", { text: block.code })]);
  if (block.tip !== undefined) return el("p", { className: "docs-callout" }, inline(block.tip));
  if (block.warning !== undefined) return el("p", { className: "docs-callout docs-callout-warning" }, inline(block.warning));
  if (block.faq) return renderFaq(block.faq, sectionId);
  if (block.releases && releases) return renderReleases(releases);
  if (block.demo !== undefined) return renderDemo(block, sectionId, releases);
  console.warn("[QuickTag] Unknown docs block:", block);
  return null;
}

export function renderBlocks(blocks, sectionId, releases) {
  return blocks.map((block) => renderBlock(block, sectionId, releases)).filter(Boolean);
}
