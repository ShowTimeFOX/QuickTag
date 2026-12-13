// Site profiles: URL patterns mapped to page selectors.
import { FALLBACK_SITE_KEY, SITE_SELECTOR_KEYS, VIDEO_SAMPLING, createDefaultSiteConfigs } from "./constants.js";
import { isRecord, orderedObject } from "./validation.js";
import { MAX_TAG_SEPARATOR_LENGTH } from "./tags.js";
import { isValidSampleInterval } from "./video-sampling.js";

const isValidSeparator = (value) => value === undefined || (typeof value === "string" && value.length <= MAX_TAG_SEPARATOR_LENGTH);
// Optional per-profile override of the global video sampling interval.
const isValidProfileInterval = (value) => value === undefined || isValidSampleInterval(value);

/** True if `pattern` compiles as a case-insensitive regular expression. */
export function isValidUrlPattern(pattern) {
  try {
    new RegExp(pattern, "i");
    return true;
  } catch {
    return false;
  }
}

/**
 * True if profile `key` (not the ".*" fallback) matches `url`. A profile with
 * an invalid pattern never matches, so one broken profile cannot stop
 * detection for every page.
 */
export function profileMatchesUrl(key, config, url) {
  if (key === FALLBACK_SITE_KEY || !isRecord(config)) return false;
  const pattern = config.urlPattern || key;
  return Boolean(pattern) && isValidUrlPattern(pattern) && new RegExp(pattern, "i").test(url);
}

/**
 * Profiles in their saved order. Chrome's storage.local returns keys sorted,
 * and detection uses the first matching profile, so the order is stored
 * separately (`lazymod_site_profile_order`) and restored here. The ".*"
 * fallback is never matched by position (it is only used when nothing else
 * matches), so it is always listed last, where its role is obvious.
 */
export function orderSiteConfigs(configs, order) {
  const ordered = orderedObject(configs, order);
  if (!isRecord(ordered) || !Object.hasOwn(ordered, FALLBACK_SITE_KEY)) return ordered;
  const entries = Object.entries(ordered).filter(([key]) => key !== FALLBACK_SITE_KEY);
  return Object.fromEntries([...entries, [FALLBACK_SITE_KEY, ordered[FALLBACK_SITE_KEY]]]);
}

/** Returns the first non-fallback profile key whose pattern matches `url`. */
export function detectSiteKey(siteConfigs, url) {
  for (const [key, config] of Object.entries(siteConfigs)) {
    if (profileMatchesUrl(key, config, url)) return key;
  }
  return FALLBACK_SITE_KEY;
}

/**
 * How specific a URL pattern is, estimated from its literal text: the number
 * of characters that must appear in a matching URL (escaped characters count,
 * character classes, `\d`-style classes, and optional characters do not), plus
 * a half point for patterns that end at the path (`/?(?:[?#]|$)`, as "This
 * page only" and "Pages like this" profiles do), so a page profile outranks
 * a site profile with the same text. Used only to place new profiles; detection
 * always follows the saved order.
 */
export function patternSpecificity(pattern) {
  if (typeof pattern !== "string") return 0;
  let literal = 0;
  let index = 0;
  let lastWasLiteral = false;
  while (index < pattern.length) {
    const char = pattern[index];
    if (char === "\\") {
      const next = pattern[index + 1] || "";
      // \d, \w, \s, \b, ... are classes or anchors; \. \/ \- ... are literal characters.
      lastWasLiteral = !/[a-z0-9]/i.test(next);
      if (lastWasLiteral) literal += 1;
      index += 2;
    } else if (char === "[") {
      const close = pattern.indexOf("]", index + 2);
      index = close < 0 ? pattern.length : close + 1;
      lastWasLiteral = false;
    } else if (char === "?" || char === "*") {
      // The character (or group) before may be missing.
      if (lastWasLiteral) literal -= 1;
      lastWasLiteral = false;
      index += 1;
    } else if (char === "{") {
      const close = pattern.indexOf("}", index);
      if (lastWasLiteral && /^\{0/.test(pattern.slice(index))) literal -= 1;
      index = close < 0 ? pattern.length : close + 1;
      lastWasLiteral = false;
    } else if ("^$()|+.".includes(char)) {
      // Group syntax ("(?:" counts its "?" here, not as a quantifier).
      if (char === "(" && pattern[index + 1] === "?") index += 1;
      if (char === "(" && pattern[index + 1] === ":") index += 1;
      lastWasLiteral = false;
      index += 1;
    } else {
      literal += 1;
      lastWasLiteral = true;
      index += 1;
    }
  }
  return Math.max(0, literal) + (pattern.endsWith(PAGE_END) ? 0.5 : 0);
}

/**
 * A copy of `configs` with `profile` stored under `key`, placed so that more
 * specific profiles come first: directly before the first other profile that
 * matches `url` and is not more specific (`patternSpecificity`), or, when
 * none is, just before the ".*" fallback. A new site profile therefore goes
 * after this site's page and section profiles, and a new page profile before
 * the site profile. Profiles for other pages keep their place.
 */
export function placeSiteProfile(configs, key, profile, url) {
  const entries = Object.entries(configs).filter(([profileKey]) => profileKey !== key);
  const specificity = patternSpecificity(profile.urlPattern || key);
  let index = entries.findIndex(
    ([profileKey, config]) => profileMatchesUrl(profileKey, config, url) && patternSpecificity(config.urlPattern || profileKey) <= specificity,
  );
  if (index < 0) index = entries.findIndex(([profileKey]) => profileKey === FALLBACK_SITE_KEY);
  if (index < 0) index = entries.length;
  entries.splice(index, 0, [key, profile]);
  return Object.fromEntries(entries);
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
// Any scheme, then exactly this host and port.
const hostPattern = (host) => `^[a-z][a-z0-9+.-]*://${escapeRegExp(host)}`;
// The path ends here (an optional trailing slash, then the query, hash, or end).
const PAGE_END = "/?(?:[?#]|$)";
// Path segments that look like IDs: numbers, long hex strings, UUIDs.
const ID_SEGMENT = /^(?:\d+|[0-9a-f]{8,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/**
 * The profiles that can be created for `url`, broadest first: `{ scope, key,
 * label, pattern }` with scope "site" (every page on this host and port),
 * "section" (the first path segment and everything under it), "similar"
 * (this path with ID-like segments as wildcards, offered only when there are
 * any), and "page" (this path only; query and hash are ignored). Empty for
 * URLs without a host (file:, data:, about:).
 */
export function buildProfileScopes(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return [];
  }
  const host = parsed.host;
  if (!host) return [];
  const segments = parsed.pathname.split("/").filter(Boolean);
  const scopes = [{ scope: "site", key: host, label: "Whole site", detail: host, pattern: `${hostPattern(host)}(?:[/?#]|$)` }];
  if (segments.length) {
    const first = segments[0];
    scopes.push({ scope: "section", key: `${host}/${first}/*`, label: "Section", detail: `/${first}/…`, pattern: `${hostPattern(host)}/${escapeRegExp(first)}(?:[/?#]|$)` });
  }
  if (segments.some((segment) => ID_SEGMENT.test(segment))) {
    const shown = segments.map((segment) => (ID_SEGMENT.test(segment) ? ":id" : segment)).join("/");
    const pattern = segments.map((segment) => (ID_SEGMENT.test(segment) ? "[^/?#]+" : escapeRegExp(segment))).join("/");
    scopes.push({ scope: "similar", key: `${host}/${shown}`, label: "Pages like this", detail: `/${shown}`, pattern: `${hostPattern(host)}/${pattern}${PAGE_END}` });
  }
  const path = segments.join("/");
  scopes.push({ scope: "page", key: `${host}/${path}`, label: "This page only", detail: `/${path}`, pattern: `${hostPattern(host)}${path ? `/${escapeRegExp(path)}` : ""}${PAGE_END}` });
  return scopes;
}

/** Lenient shape check used when importing a configuration backup. */
export function isValidSiteConfigs(configs) {
  return (
    isRecord(configs) &&
    Object.values(configs).every(
      (config) =>
        isRecord(config) &&
        ["urlPattern", ...SITE_SELECTOR_KEYS].every((key) => config[key] === undefined || typeof config[key] === "string") &&
        (config.urlPattern === undefined || isValidUrlPattern(config.urlPattern)) &&
        (config.isXPath === undefined || typeof config.isXPath === "boolean") &&
        isValidSeparator(config.tagSeparator) &&
        isValidProfileInterval(config.videoSampleInterval),
    )
  );
}

/** Strict normalization used by the settings editor; throws user-facing errors. */
export function normalizeSiteConfigs(rawConfigs) {
  if (!isRecord(rawConfigs)) {
    throw new Error("URL profiles must be a JSON object.");
  }

  const entries = Object.entries(rawConfigs);
  if (entries.length === 0) throw new Error("At least one URL profile is required.");
  if (!Object.hasOwn(rawConfigs, FALLBACK_SITE_KEY)) {
    throw new Error(`Keep the "${FALLBACK_SITE_KEY}" fallback profile so the tagger always has a default configuration.`);
  }

  const normalized = {};
  entries.forEach(([profileKey, config]) => {
    if (!isRecord(config)) {
      throw new Error(`Profile "${profileKey}" must be an object.`);
    }
    if (config.urlPattern !== undefined && typeof config.urlPattern !== "string") {
      throw new Error(`Profile "${profileKey}" URL pattern must be a string.`);
    }
    const urlPattern = typeof config.urlPattern === "string" && config.urlPattern.trim() ? config.urlPattern.trim() : profileKey;
    try {
      new RegExp(urlPattern, "i");
    } catch (error) {
      throw new Error(`Profile "${profileKey}" has an invalid URL pattern: ${error.message}`);
    }

    for (const selectorKey of SITE_SELECTOR_KEYS) {
      if (config[selectorKey] !== undefined && typeof config[selectorKey] !== "string") {
        throw new Error(`Profile "${profileKey}" field "${selectorKey}" must be a string.`);
      }
    }
    if (config.isXPath !== undefined && typeof config.isXPath !== "boolean") {
      throw new Error(`Profile "${profileKey}" isXPath must be true or false.`);
    }
    if (!isValidSeparator(config.tagSeparator)) {
      throw new Error(`Profile "${profileKey}" tagSeparator must be text of up to ${MAX_TAG_SEPARATOR_LENGTH} characters.`);
    }
    if (!isValidProfileInterval(config.videoSampleInterval)) {
      throw new Error(`Profile "${profileKey}" videoSampleInterval must be a whole number of seconds from ${VIDEO_SAMPLING.minInterval} to ${VIDEO_SAMPLING.maxInterval}.`);
    }

    normalized[profileKey] = {
      ...config,
      urlPattern,
      tagInputSelector: config.tagInputSelector || "",
      imgSelector: config.imgSelector || "",
      linkSelector: config.linkSelector || "",
      isXPath: Boolean(config.isXPath),
    };
    // The video selector is optional: like the other selectors, an empty one
    // uses the ".*" selector, and "" on ".*" turns video detection off. A ".*"
    // fallback saved before the field existed gets the default one.
    if (profileKey === FALLBACK_SITE_KEY && config.videoSelector === undefined) {
      normalized[profileKey].videoSelector = createDefaultSiteConfigs()[FALLBACK_SITE_KEY].videoSelector;
    }
  });
  return normalized;
}
