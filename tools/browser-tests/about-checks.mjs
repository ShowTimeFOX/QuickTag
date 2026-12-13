// About and Docs page checks, shared by chrome.mjs and firefox.mjs.
// `openAbout()` opens pages/about.html, `openDocs(hash)` pages/docs.html,
// `setViewport(handle, size|null)` sizes the page, and the optional
// `setReducedMotion(handle, on)` emulates prefers-reduced-motion (Chrome).
// Firefox (WebDriver BiDi) cannot resize extension pages: the layout checks
// then use the window's own width, and the narrow-window check is skipped.
import { waitFor } from "./checks.mjs";
import { sleep } from "./pages.mjs";
import fs from "node:fs";
import path from "node:path";
import { DOC_DEMOS } from "../../scripts/docs/render.js";
import { RELEASES } from "../../scripts/docs/sections.js";
import { getDisplayVersion } from "../../scripts/docs/version.js";
import { compareVersions } from "../../scripts/shared/file-hub.js";
import { REPO_ROOT } from "./config.mjs";

// The support address belongs on the About page only.
const SUPPORT_EMAIL = "techfox.support@proton.me";
const SUPPORT_PATTERN = /techfox\.support|@proton\.me/i;

const EXPECTED_SECTIONS = ["getting-started", "palette-ai", "window", "site-profiles", "assets", "troubleshooting", "whats-new"];
const EXPECTED_FAQ = ["window-moved", "window-off-screen", "url-pattern", "profile-elements", "unsaved-changes", "file-hub", "image-fetch", "shortcuts-changed"];
// Sections with demo clips, and the clips in each.
const EXPECTED_DEMOS = { "getting-started": ["palette-search"], window: ["ghost-mode", "focus-mode"] };
// Words that would mean internal details leaked into the user docs.
const JARGON = /scripts\/|\.mjs\b|\bstorage\.local\b|lazymod_|innerHTML|content script|service worker|module/i;

const ABOUT_STATE = `(() => ({
  ready: Boolean(document.getElementById("about-version")?.textContent),
  version: document.getElementById("about-version").textContent,
  versionTitle: document.getElementById("about-version").title,
  installedVersion: chrome.runtime.getManifest().version,
  support: [...document.querySelectorAll('a[href^="mailto:"]')].map((link) => {
    const box = link.getBoundingClientRect();
    return { href: link.getAttribute("href"), text: link.textContent.trim(), section: link.closest("section")?.className || "", visible: box.width > 0 && box.height > 0, line: link.closest("p")?.textContent.replace(/\\s+/g, " ").trim() || "" };
  }),
  highlights: [...document.querySelectorAll("#highlights .card h3")].map((heading) => heading.textContent),
  docsHref: document.getElementById("about-open-docs")?.getAttribute("href"),
  docsLinks: [...document.querySelectorAll('a[href^="docs.html"]')].map((link) => link.getAttribute("href")),
  author: (() => {
    const link = document.querySelector("#about-author a");
    const brand = document.querySelector(".brand").getBoundingClientRect();
    const box = link?.getBoundingClientRect();
    return link && {
      text: document.getElementById("about-author").textContent.replace(/\\s+/g, " ").trim(),
      visibleName: link.firstChild.textContent,
      accessibleText: link.textContent,
      href: link.href,
      target: link.target,
      rel: link.rel,
      besideBrand: Math.abs(box.top + box.height / 2 - (brand.top + brand.height / 2)) < 12 && box.left > brand.right,
    };
  })(),
  preview: (() => {
    const figure = document.getElementById("about-preview");
    const image = figure?.querySelector("img");
    const title = document.querySelector(".hero-copy h1").getBoundingClientRect();
    const box = figure?.getBoundingClientRect();
    const style = figure ? getComputedStyle(figure) : null;
    const eyebrow = document.querySelector(".hero-copy .eyebrow").getBoundingClientRect();
    const actions = document.querySelector(".hero-copy .hero-actions").getBoundingClientRect();
    return image && {
      loaded: image.complete && image.naturalWidth > 0,
      ratio: Math.round((image.naturalWidth / image.naturalHeight) * 100) / 100,
      alt: image.alt,
      mask: style.maskImage || style.webkitMaskImage || "",
      besideTitle: box.left >= title.right - 1 && box.top < title.bottom && box.bottom > title.top,
      belowCopy: box.top >= document.querySelector(".hero-copy").getBoundingClientRect().bottom - 1,
      width: Math.round(box.width),
      // The window's top starts with the copy; the faded bottom ends near the buttons.
      topGap: Math.round(box.top - eyebrow.top),
      bottomGap: Math.round(box.bottom - actions.bottom),
    };
  })(),
  overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  wide: innerWidth > 900,
  releaseNotes: Boolean(document.querySelector("#whats-new, .showcase, .demo")) || /What's new in|NEW IN 1\\./.test(document.body.textContent),
  words: document.querySelector("main").textContent.trim().split(/\\s+/).length,
}))()`;

const DOCS_STATE = `(() => {
  const section = document.querySelector("#docs-content .docs-section");
  return {
    nav: [...document.querySelectorAll("#docs-nav .docs-nav-link")].map((link) => link.dataset.section),
    active: [...document.querySelectorAll("#docs-nav .docs-nav-link.active")].map((link) => link.dataset.section),
    current: document.querySelector("#docs-nav [aria-current='page']")?.dataset.section || "",
    section: section?.dataset.section || "",
    title: section?.querySelector("h1")?.textContent || "",
    blocks: section ? section.children.length : 0,
    text: section?.textContent || "",
    internalLinks: [...(section?.querySelectorAll("a[href^='#']") || [])].map((link) => link.getAttribute("href")),
    externalLinks: [...(section?.querySelectorAll("a[href^='http']") || [])].map((link) => ({ href: link.href, target: link.target, rel: link.rel })),
    faq: [...(section?.querySelectorAll("details[data-faq]") || [])].map((item) => ({ id: item.dataset.faq, open: item.open })),
    badges: [...(section?.querySelectorAll(".docs-badge") || [])].map((badge) => badge.textContent),
    headingBadges: section ? section.querySelectorAll(".docs-heading .docs-badge").length : 0,
    newMarkers: [...(section?.querySelectorAll(".docs-heading .docs-new") || [])].map((marker) => {
      const style = getComputedStyle(marker);
      const box = marker.getBoundingClientRect();
      const heading = marker.closest(".docs-heading").getBoundingClientRect();
      return {
        text: marker.textContent,
        fontSize: parseFloat(style.fontSize),
        fontWeight: Number(style.fontWeight),
        textTransform: style.textTransform,
        height: box.height,
        inHeading: box.top >= heading.top - 1 && box.bottom <= heading.bottom + 1,
      };
    }),
    version: document.getElementById("docs-version").textContent,
    support: /techfox\\.support|@proton\\.me/i.test(document.body.textContent) || Boolean(document.querySelector('a[href^="mailto:"]')),
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  };
})()`;
/** Every demo clip in the shown section, once its video can play. */
const DEMOS_STATE = `(() => [...document.querySelectorAll("#docs-content figure.docs-demo")].map((figure) => {
  const video = figure.querySelector("video");
  const box = figure.getBoundingClientRect();
  const text = figure.parentElement.querySelector(".docs-feature-text")?.getBoundingClientRect();
  return {
    name: figure.dataset.demo,
    src: video.currentSrc || video.src,
    poster: video.getAttribute("poster"),
    ready: video.readyState >= 2,
    size: [video.videoWidth, video.videoHeight],
    attrs: [video.width, video.height],
    muted: video.muted,
    loop: video.loop,
    playsInline: video.playsInline,
    controls: video.controls,
    paused: video.paused,
    time: video.currentTime,
    label: video.getAttribute("aria-label"),
    caption: figure.querySelector("figcaption")?.textContent || "",
    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    error: Boolean(video.error),
    besideText: Boolean(text) && box.left >= text.right - 1,
    belowText: Boolean(text) && box.top >= text.bottom - 1,
    width: Math.round(box.width),
  };
}))()`;
const POSTERS_LOAD = `Promise.all([...document.querySelectorAll("#docs-content video.docs-demo-video")].map((video) => new Promise((resolve) => { const image = new Image(); image.onload = () => resolve(image.naturalWidth > 0); image.onerror = () => resolve(false); image.src = video.poster; })))`;
const SCROLL_TO_DEMO = (name) => `(() => { document.querySelector('figure.docs-demo[data-demo="${name}"]').scrollIntoView({ block: "center" }); return true; })()`;
const SCROLL_TOP = `(() => { window.scrollTo(0, 0); return true; })()`;
const clickNav = (id) => `(() => { document.querySelector('#docs-nav [data-section="${id}"]').click(); return true; })()`;
const setHash = (hash) => `(() => { location.hash = ${JSON.stringify(hash)}; return true; })()`;

export async function runAboutChecks({ openAbout, openDocs, evaluate, check, setViewport, setReducedMotion }) {
  /** Resizes the page; false when the browser refuses (Firefox extension pages). */
  const resize = (handle, size) =>
    setViewport(handle, size).then(
      () => true,
      () => false,
    );
  const aboutPage = await openAbout();
  const resizable = await resize(aboutPage, { width: 1280, height: 800 });
  const about = await waitFor(evaluate, aboutPage, ABOUT_STATE, (state) => state?.ready && state.preview?.loaded, 10000);
  check(
    "About: short overview with 4 highlights, the version badge, and Open the Docs; no release notes",
    about.version === getDisplayVersion(about.installedVersion).text &&
      about.highlights.length === 4 &&
      about.docsHref === "docs.html" &&
      about.docsLinks.includes("docs.html#troubleshooting") &&
      about.docsLinks.includes("docs.html#whats-new") &&
      !about.releaseNotes &&
      about.words < 350,
    about,
  );
  check(
    'About: "by ShowTimeFox" next to the name, linking to https://showtimefox.github.io/ in a new tab (announced to screen readers)',
    about.author?.text.startsWith("by ShowTimeFox") &&
      about.author.visibleName === "ShowTimeFox" &&
      /opens in a new tab/.test(about.author.accessibleText) &&
      about.author.href === "https://showtimefox.github.io/" &&
      about.author.target === "_blank" &&
      /noopener/.test(about.author.rel) &&
      about.author.besideBrand,
    about.author,
  );
  // manifest.json keeps the last release during development (the badge then shows the
  // newest What's New version); at a release, manifest, What's New, and CHANGELOG agree.
  const newest = RELEASES[0];
  const expectedBadge = getDisplayVersion(about.installedVersion);
  const changelogTop = fs.readFileSync(path.join(REPO_ROOT, "CHANGELOG.md"), "utf8").match(/^## \[(\d+\.\d+\.\d+)\] - (\S+)/m);
  const released = compareVersions(newest.version, about.installedVersion) === 0;
  check(
    `About: the version badge shows ${expectedBadge.text}; manifest.json (${about.installedVersion}), What's New (${newest.version}, ${newest.label}), and CHANGELOG (${changelogTop?.[1]} - ${changelogTop?.[2]}) agree`,
    about.version === expectedBadge.text &&
      about.versionTitle === expectedBadge.title &&
      compareVersions(about.installedVersion, newest.version) <= 0 &&
      changelogTop?.[1] === newest.version &&
      (released ? /^\d{4}-\d{2}-\d{2}$/.test(changelogTop[2]) && newest.label !== "In development" : changelogTop[2] === "Unreleased" && newest.label === "In development"),
    { version: about.version, title: about.versionTitle, installed: about.installedVersion, newest, changelog: changelogTop?.slice(1) },
  );
  const readme = fs.readFileSync(path.join(REPO_ROOT, "README.md"), "utf8");
  check(
    `About: one support link, mailto:${SUPPORT_EMAIL}, showing the address in the "Need a hand?" section; README.md has no support address and says QuickTag is actively maintained`,
    about.support.length === 1 &&
      about.support[0].href === `mailto:${SUPPORT_EMAIL}` &&
      about.support[0].text === SUPPORT_EMAIL &&
      about.support[0].visible &&
      /docs-cta/.test(about.support[0].section) &&
      !SUPPORT_PATTERN.test(readme) &&
      /actively maintained/.test(readme) &&
      !/Work in progress/i.test(readme),
    { support: about.support, readmeHasAddress: SUPPORT_PATTERN.test(readme) },
  );
  check(
    "About: the dock preview loads next to the title, cut at about half the window, with a faded bottom (mask) and alt text",
    about.preview?.loaded &&
      (about.wide
        ? about.preview.besideTitle && about.preview.width >= 440 && Math.abs(about.preview.topGap) <= 48 && Math.abs(about.preview.bottomGap) <= 90
        : about.preview.belowCopy) && /gradient/.test(about.preview.mask) && about.preview.alt.length > 20 && about.preview.ratio > 1.1 && about.preview.ratio < 1.6 && !about.overflow,
    about.preview,
  );
  if (resizable) {
    await resize(aboutPage, { width: 600, height: 800 });
    const narrowAbout = await waitFor(evaluate, aboutPage, ABOUT_STATE, (state) => state?.preview?.belowCopy, 3000);
    check("About: on a narrow window the preview moves below the text, without sideways scrolling", narrowAbout?.preview?.belowCopy && narrowAbout.preview.width <= 460 && !narrowAbout.overflow, narrowAbout?.preview);
    await resize(aboutPage, null);
  }

  const page = await openDocs();
  await resize(page, { width: 1280, height: 800 });
  const first = await waitFor(evaluate, page, DOCS_STATE, (state) => state?.section, 10000);
  check(
    "Docs: sidebar lists the 7 sections in order; the first opens by default; version badge",
    first.nav.join() === EXPECTED_SECTIONS.join() && first.section === "getting-started" && first.active.join() === "getting-started" && first.current === "getting-started" && first.version === about.version,
    { nav: first.nav, section: first.section, active: first.active, version: first.version },
  );

  // Every sidebar link shows its section; collect links and text along the way.
  const visited = [];
  for (const id of EXPECTED_SECTIONS) {
    await evaluate(page, clickNav(id));
    visited.push(await waitFor(evaluate, page, DOCS_STATE, (state) => state.section === id, 3000));
  }
  const brokenLinks = visited.flatMap((state) => state.internalLinks.filter((href) => !EXPECTED_SECTIONS.includes(href.slice(1).split("/")[0])));
  const unsafeExternal = visited.flatMap((state) => state.externalLinks.filter((link) => !link.href.startsWith("https://") || link.target !== "_blank" || !/noopener/.test(link.rel)));
  const jargon = visited.filter((state) => JARGON.test(state.text)).map((state) => `${state.section}: ${state.text.match(JARGON)[0]}`);
  check(
    "Docs: each sidebar link shows its section (title, content, active item); links resolve; external links open safely; no internal jargon; no support address",
    visited.every((state, index) => state.section === EXPECTED_SECTIONS[index] && state.active.join() === state.section && state.title && state.blocks >= 3) &&
      brokenLinks.length === 0 &&
      unsafeExternal.length === 0 &&
      jargon.length === 0 &&
      visited.every((state) => !state.overflow && !state.support),
    { sections: visited.map((state) => [state.section, state.title, state.blocks]), brokenLinks, unsafeExternal, jargon, support: visited.filter((state) => state.support).map((state) => state.section) },
  );

  // Demo clips: packaged files only, the size DOC_DEMOS reserves, muted, looping, inline.
  const demos = {};
  for (const [sectionId, names] of Object.entries(EXPECTED_DEMOS)) {
    await evaluate(page, clickNav(sectionId));
    demos[sectionId] = await waitFor(evaluate, page, DEMOS_STATE, (list) => list.length === names.length && list.every((demo) => demo.ready || demo.error), 8000);
    demos[`${sectionId}:posters`] = await evaluate(page, POSTERS_LOAD);
  }
  const allDemos = Object.entries(EXPECTED_DEMOS).flatMap(([sectionId]) => demos[sectionId] || []);
  const demoProblems = allDemos.filter((demo) => {
    const expected = DOC_DEMOS[demo.name];
    return (
      !expected ||
      demo.error ||
      !demo.ready ||
      !new URL(demo.src).pathname.endsWith(`/assets/docs/${demo.name}.webm`) ||
      demo.poster !== `../assets/docs/${demo.name}-poster.webp` ||
      demo.size.join() !== `${expected.width},${expected.height}` ||
      demo.attrs.join() !== demo.size.join() ||
      !demo.muted ||
      !demo.loop ||
      !demo.playsInline ||
      !demo.label.startsWith("Demo: ") ||
      /[`*]/.test(demo.label) ||
      !demo.caption
    );
  });
  check(
    "Docs: demo clips (search, Ghost Mode, Focus Mode) load from the packaged files at their listed size, muted, looping, inline, with posters and captions",
    Object.entries(EXPECTED_DEMOS).every(([sectionId, names]) => (demos[sectionId] || []).map((demo) => demo.name).join() === names.join()) &&
      demoProblems.length === 0 &&
      Object.keys(EXPECTED_DEMOS).every((sectionId) => demos[`${sectionId}:posters`]?.every(Boolean)),
    { demos: allDemos.map(({ name, size, ready, error }) => ({ name, size, ready, error })), demoProblems },
  );
  const search = demos["getting-started"]?.[0];
  const focus = demos.window?.find((demo) => demo.name === "focus-mode");
  check("Docs: a tall clip sits beside its text, a wide clip below it", search?.besideText && focus?.belowText, { search: search && { besideText: search.besideText, width: search.width }, focus: focus && { belowText: focus.belowText, width: focus.width } });

  // Playback: on screen it plays (no controls); off screen it pauses.
  await evaluate(page, clickNav("getting-started"));
  await waitFor(evaluate, page, DEMOS_STATE, (list) => list[0]?.ready, 5000);
  await evaluate(page, SCROLL_TO_DEMO("palette-search"));
  const playing = await waitFor(evaluate, page, DEMOS_STATE, (list) => list[0] && (list[0].reduced || (!list[0].paused && list[0].time > 0.2)), 5000);
  await evaluate(page, SCROLL_TOP);
  await evaluate(page, `document.querySelector(".docs-pager").scrollIntoView({ block: "end" })`);
  const offscreen = await waitFor(evaluate, page, DEMOS_STATE, (list) => list[0]?.paused, 3000);
  check(
    "Docs: a clip plays by itself while it is on screen and pauses when scrolled away (unless reduced motion is on)",
    playing?.[0]?.reduced ? playing[0].paused && playing[0].controls : playing?.[0] && !playing[0].paused && !playing[0].controls && offscreen?.[0]?.paused,
    { playing: playing?.[0], offscreen: offscreen?.[0]?.paused },
  );

  if (setReducedMotion) {
    await setReducedMotion(page, true);
    await evaluate(page, SCROLL_TO_DEMO("palette-search"));
    await sleep(400);
    const reduced = await waitFor(evaluate, page, DEMOS_STATE, (list) => list[0]?.reduced && list[0].paused && list[0].controls, 3000);
    await setReducedMotion(page, false);
    const resumed = await waitFor(evaluate, page, DEMOS_STATE, (list) => list[0] && !list[0].reduced && !list[0].paused && !list[0].controls, 4000);
    check(
      "Docs: with reduced motion the clip stops on its poster and shows play controls; it plays again when the setting is off",
      reduced?.[0]?.reduced && reduced[0].paused && reduced[0].controls && resumed?.[0] && !resumed[0].paused && !resumed[0].controls,
      { reduced: reduced?.[0] && { paused: reduced[0].paused, controls: reduced[0].controls }, resumed: resumed?.[0] && { paused: resumed[0].paused, controls: resumed[0].controls } },
    );
  }
  await resize(page, null);

  // Headings of new features carry a low-profile lowercase "new in v…" marker, not a bold badge.
  const markers = visited.flatMap((state) => state.newMarkers);
  check(
    'Docs: new features are marked with a small lowercase "new in v…" pill (10px, regular weight, within the heading)',
    markers.length > 0 &&
      visited.every((state) => state.headingBadges === 0) &&
      markers.every((marker) => /^new in v\d+\.\d+\.\d+$/.test(marker.text) && marker.fontSize === 10 && marker.fontWeight <= 500 && marker.textTransform === "none" && marker.height <= 18 && marker.inHeading),
    { markers: markers.slice(0, 3), count: markers.length, headingBadges: visited.map((state) => state.headingBadges) },
  );

  const troubleshooting = visited.find((state) => state.section === "troubleshooting");
  const whatsNew = visited.find((state) => state.section === "whats-new");
  check(
    "Docs: Troubleshooting answers the common questions (also image fetch and changed shortcuts); What's New has v2.0.0, v1.2.0, and v1.1.0",
    EXPECTED_FAQ.every((id) => troubleshooting.faq.some((item) => item.id === id)) && ["v2.0.0", "v1.2.0", "v1.1.0"].every((badge) => whatsNew.badges.includes(badge)),
    { faq: troubleshooting.faq.map((item) => item.id), badges: whatsNew.badges },
  );

  // Addresses: a question deep link opens it; unknown addresses fall back.
  await evaluate(page, setHash("#troubleshooting/url-pattern"));
  const deep = await waitFor(evaluate, page, DOCS_STATE, (state) => state.section === "troubleshooting" && state.faq.some((item) => item.open), 3000);
  await evaluate(page, setHash("#no-such-section"));
  const unknown = await waitFor(evaluate, page, DOCS_STATE, (state) => state.section === "getting-started", 3000);
  const direct = await waitFor(evaluate, await openDocs("#whats-new"), DOCS_STATE, (state) => state?.section, 10000);
  check(
    "Docs: docs.html#section opens that section, #troubleshooting/<question> opens the question, unknown addresses show Getting Started",
    deep.faq.filter((item) => item.open).map((item) => item.id).join() === "url-pattern" && unknown.section === "getting-started" && direct.section === "whats-new",
    { deep: deep.faq, unknown: unknown.section, direct: direct.section },
  );
}
