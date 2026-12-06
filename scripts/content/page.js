// Helpers that read or change the host page (outside the tagger's shadow DOM).
import { formatTag, joinTags, normalizeTagSeparator, splitTagText } from "../shared/tags.js";
import { FALLBACK_SITE_KEY, LOG_PREFIX, createDefaultSiteConfigs } from "../shared/constants.js";
import { state } from "./state.js";
import { emit, EVENTS } from "./events.js";
import { getActiveSiteConfig, getFallbackSiteConfig } from "./site-profiles.js";

// --- Body margins (docked tagger reserves page space) ---

const MARGIN_PROPERTIES = { left: "marginLeft", right: "marginRight", top: "marginTop", bottom: "marginBottom" };
let originalBodyMargins = null;

export function captureBodyMargins() {
  if (!document.body) return;
  const { marginLeft, marginRight, marginTop, marginBottom } = document.body.style;
  originalBodyMargins = { marginLeft, marginRight, marginTop, marginBottom };
}

export function restoreBodyMargins() {
  if (document.body && originalBodyMargins) Object.assign(document.body.style, originalBodyMargins);
}

export function setBodyMargin(edge, value) {
  if (document.body) document.body.style[MARGIN_PROPERTIES[edge]] = value;
}

// --- Element lookup via site profiles ---

export function getElementBySelector(selectorText, isXPath = false) {
  if (!selectorText) return null;
  if (isXPath) {
    try {
      return document.evaluate(selectorText, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
    } catch {
      return null;
    }
  }
  const selectors = selectorText
    .split(",")
    .map((selector) => selector.trim())
    .filter(Boolean);
  for (const selector of selectors) {
    const element = document.querySelector(selector);
    if (element) return element;
  }
  return null;
}

const DEFAULT_FALLBACK_CONFIG = createDefaultSiteConfigs()[FALLBACK_SITE_KEY];

/** A ".*" selector; its default when a fallback saved by an older version lacks the field (videoSelector). */
function getFallbackSelector(selectorKey) {
  const selector = getFallbackSiteConfig()?.[selectorKey];
  return selector === undefined ? DEFAULT_FALLBACK_CONFIG[selectorKey] : selector;
}

/** True when the page uses the ".*" fallback profile. */
const isOnFallbackProfile = () => state.activeSiteKey === FALLBACK_SITE_KEY || !state.siteConfigs[state.activeSiteKey];

/** Finds a profile element, retrying with the ".*" profile on miss. */
function findProfileElement(selectorKey) {
  const config = getActiveSiteConfig();
  if (isOnFallbackProfile()) return getElementBySelector(getFallbackSelector(selectorKey), config?.isXPath);
  return getElementBySelector(config?.[selectorKey], config?.isXPath) || getElementBySelector(getFallbackSelector(selectorKey), false);
}

export function getMainInput() {
  return findProfileElement("tagInputSelector");
}

export function getSourceInput() {
  return findProfileElement("linkSelector");
}

/** `value` as an absolute URL, resolved against the page (fields often hold "/images/1.jpg"). */
function toAbsoluteUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    return new URL(value.trim(), document.baseURI).href;
  } catch {
    return null;
  }
}

/**
 * The page image: `{ url, element }`, where `url` is absolute and `element`
 * is the `<img>` showing it (null when the URL comes from the source link or
 * field). `src` comes first: `currentSrc` lags behind until a new `src` has
 * loaded, but it is the only URL of a `srcset`-only image.
 */
export function getTargetImageSource() {
  const image = findProfileElement("imgSelector");
  const imageUrl = toAbsoluteUrl(image?.src || image?.currentSrc);
  if (imageUrl) return { url: imageUrl, element: image.tagName === "IMG" ? image : null };

  const link = getSourceInput();
  let linkUrl = null;
  if (link?.tagName === "A") linkUrl = toAbsoluteUrl(link.href);
  else if (link?.tagName === "INPUT" || link?.tagName === "TEXTAREA") linkUrl = toAbsoluteUrl(link.value);
  else if (link) linkUrl = toAbsoluteUrl(link.src);
  return linkUrl ? { url: linkUrl, element: null } : null;
}

export function getTargetImageURL() {
  return getTargetImageSource()?.url || null;
}

/** The page video: the profile's video element, or the first <video> inside the matched element (players often wrap it). */
export function getTargetVideo() {
  const element = findProfileElement("videoSelector");
  if (!element) return null;
  return element.tagName === "VIDEO" ? element : element.querySelector("video");
}

/**
 * The active profile's own video selector, when the user picked one (not
 * empty and not the generic ".*" default); null otherwise.
 */
export function getExplicitVideoSelector() {
  if (isOnFallbackProfile()) return null;
  const selector = getActiveSiteConfig()?.videoSelector;
  return selector && selector !== DEFAULT_FALLBACK_CONFIG.videoSelector ? selector : null;
}

const renderedArea = (element) => {
  if (!element?.isConnected) return 0;
  const rect = element.getBoundingClientRect();
  return Math.max(0, rect.width) * Math.max(0, rect.height);
};

/**
 * What AI analysis works on: `{ kind: "video", video }` or
 * `{ kind: "image", image }` (from getTargetImageSource), or null. A video
 * wins when the profile picked it explicitly, when there is no image, or
 * when it is at least as large on screen as the image (the ".*" image
 * selector also matches logos and thumbnails next to a video; an image URL
 * from the source link or field has no size, and on video pages it is
 * usually the video file).
 */
export function getAnalysisTarget() {
  const video = getTargetVideo();
  const image = getTargetImageSource();
  if (video && (getExplicitVideoSelector() || !image || renderedArea(video) >= renderedArea(image.element))) return { kind: "video", video };
  return image ? { kind: "image", image } : null;
}

// --- Page tag field ---

/** The current page profile's tag separator (a space by default). */
export function getTagSeparator() {
  return normalizeTagSeparator(getActiveSiteConfig()?.tagSeparator);
}

export function getMainTags() {
  const input = getMainInput();
  if (!input) return [];
  return splitTagText(input.value, getTagSeparator());
}

export function notifyTagsChanged() {
  emit(EVENTS.tagsChanged);
}

/** Writes tags to the page field and fires input/change so the site reacts. */
export function setMainTags(tags) {
  const input = getMainInput();
  if (!input) return;
  input.value = joinTags(tags, getTagSeparator());
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  notifyTagsChanged();
}

export function toggleTagInMain(tag) {
  const cleanTag = formatTag(tag);
  if (!cleanTag) return;
  const tags = getMainTags();
  const index = tags.indexOf(cleanTag);
  if (index > -1) tags.splice(index, 1);
  else tags.push(cleanTag);
  setMainTags(tags);
}

export function addTagToMain(tag) {
  const tags = getMainTags();
  if (tags.includes(tag)) return;
  tags.push(tag);
  setMainTags(tags);
}

/** Keeps chip states in sync when the user edits the page field directly. */
export function watchMainInput() {
  const input = getMainInput();
  if (!input) return;
  // Same function reference each time, so repeated calls never stack listeners.
  input.removeEventListener("input", notifyTagsChanged);
  input.addEventListener("input", notifyTagsChanged);
}

// --- Misc page helpers ---

export function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  return target.isContentEditable || target.matches("input, textarea, select");
}

/** Identifier used to store this page's window layout. */
export function getPageLayoutId() {
  return window.location.origin === "null" ? window.location.hostname || "unknown" : window.location.origin;
}

export function downloadJsonFile(fileName, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toSafeFileName(name) {
  return name
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/\s+/g, "_");
}

// --- CSS selector generation (element picker) ---

function escapeCssIdentifier(value) {
  if (window.CSS && typeof CSS.escape === "function") return CSS.escape(value);
  return value.replace(/[^a-zA-Z0-9_-]/g, (character) => `\\${character}`);
}

function isUniqueSelector(selector) {
  try {
    return document.querySelectorAll(selector).length === 1;
  } catch (error) {
    console.warn(`${LOG_PREFIX} Could not validate a generated CSS selector.`, error);
    return false;
  }
}

/** Builds a CSS selector that matches only `element` on the current page. */
export function getUniqueElementSelector(element) {
  if (element.id) {
    const idSelector = `#${escapeCssIdentifier(element.id)}`;
    if (document.querySelectorAll(idSelector).length === 1) return idSelector;
  }

  const tagName = element.tagName.toLowerCase();
  const candidates = [];
  const nameAttribute = element.getAttribute("name");
  if (nameAttribute) {
    candidates.push(`${tagName}[name="${nameAttribute.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`);
  }
  if (element.classList.length) {
    candidates.push(`${tagName}${[...element.classList].map((className) => `.${escapeCssIdentifier(className)}`).join("")}`);
  }
  for (const selector of candidates) {
    if (isUniqueSelector(selector)) return selector;
  }

  const parts = [];
  let current = element;
  while (current && current !== document.documentElement) {
    if (current.id) {
      parts.unshift(`#${escapeCssIdentifier(current.id)}`);
      const selector = parts.join(" > ");
      if (isUniqueSelector(selector)) return selector;
      break;
    }

    let part = current.tagName.toLowerCase();
    const siblings = current.parentElement ? [...current.parentElement.children].filter((sibling) => sibling.tagName === current.tagName) : [];
    if (siblings.length > 1) {
      part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
    }
    parts.unshift(part);
    const selector = parts.join(" > ");
    if (isUniqueSelector(selector)) return selector;
    current = current.parentElement;
  }
  return parts.join(" > ");
}
