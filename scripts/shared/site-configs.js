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
 * A copy of `configs` with `profile` stored under `key`, placed so it is the
 * profile detected for `url`: directly before the first other profile that
 * matches `url` (which would otherwise win), or, when none does, after all
 * other site profiles (just before the ".*" fallback). Profiles for other
 * paths, hosts, or ports on the same site keep their place, so a more
 * specific profile listed earlier still wins on its own pages.
 */
export function placeSiteProfile(configs, key, profile, url) {
  const entries = Object.entries(configs).filter(([profileKey]) => profileKey !== key);
  let index = entries.findIndex(([profileKey, config]) => profileMatchesUrl(profileKey, config, url));
  if (index < 0) index = entries.findIndex(([profileKey]) => profileKey === FALLBACK_SITE_KEY);
  if (index < 0) index = entries.length;
  entries.splice(index, 0, [key, profile]);
  return Object.fromEntries(entries);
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
