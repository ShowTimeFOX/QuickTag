// Site profile and AI blacklist state for the current page.
import { LOG_PREFIX, STORAGE_KEYS, DEFAULT_AI_BLACKLIST, FALLBACK_SITE_KEY, createDefaultSiteConfigs } from "../shared/constants.js";
import { loadData, onLocalStorageChange } from "../shared/storage.js";
import { buildProfileScopes, detectSiteKey, orderSiteConfigs, placeSiteProfile, profileMatchesUrl } from "../shared/site-configs.js";
import { normalizeTagList } from "../shared/tags.js";
import { state } from "./state.js";
import { emit, EVENTS } from "./events.js";

export async function loadSiteProfileState() {
  let blacklist = await loadData(STORAGE_KEYS.aiBlacklist, DEFAULT_AI_BLACKLIST);
  if (!Array.isArray(blacklist)) {
    console.error(`${LOG_PREFIX} Saved AI blacklist is not an array; using the built-in list.`);
    blacklist = DEFAULT_AI_BLACKLIST;
  }
  state.tagBlacklist = normalizeTagList(blacklist);
  state.siteConfigs = orderSiteConfigs(await loadData(STORAGE_KEYS.siteConfigs, createDefaultSiteConfigs()), await loadData(STORAGE_KEYS.siteProfileOrder, null));
  state.activeSiteKey = detectSiteKey(state.siteConfigs, window.location.href);
}

/** The profile for the active site, falling back to the ".*" profile. */
export function getActiveSiteConfig() {
  return state.siteConfigs[state.activeSiteKey] || state.siteConfigs[FALLBACK_SITE_KEY];
}

export function getFallbackSiteConfig() {
  return state.siteConfigs[FALLBACK_SITE_KEY];
}

/**
 * The profiles that can be added for this page, broadest first (see
 * `buildProfileScopes`): Whole site, Section, Pages like this, This page
 * only. Each has `exists` (a profile with that key is saved) and `active`.
 * Empty on pages without a host (file:, data:, about:).
 */
export function getProfileScopes() {
  return buildProfileScopes(window.location.href).map((scope) => ({
    ...scope,
    exists: Object.hasOwn(state.siteConfigs, scope.key),
    active: state.activeSiteKey === scope.key,
  }));
}

/** Every profile matching this page, in priority order (the first is used), ending with the ".*" fallback. */
export function getMatchingProfileKeys() {
  const url = window.location.href;
  const keys = Object.entries(state.siteConfigs)
    .filter(([key, config]) => profileMatchesUrl(key, config, url))
    .map(([key]) => key);
  return [...keys, FALLBACK_SITE_KEY];
}

/**
 * The profile to use for `configs` on this page: the current one while it
 * still exists and matches the URL (so a profile the user just added or
 * edited stays active through storage echoes and the page watcher), otherwise
 * the first matching profile.
 */
function resolveActiveSiteKey(configs) {
  const url = window.location.href;
  const key = state.activeSiteKey;
  return profileMatchesUrl(key, configs[key], url) ? key : detectSiteKey(configs, url);
}

/** Re-detects the profile for the current URL; returns true if it changed. */
export function refreshActiveSiteKey() {
  const detected = resolveActiveSiteKey(state.siteConfigs);
  if (detected === state.activeSiteKey) return false;
  state.activeSiteKey = detected;
  return true;
}

export async function saveSiteConfigs(siteConfigs) {
  state.siteConfigs = siteConfigs;
  await chrome.storage.local.set({ [STORAGE_KEYS.siteConfigs]: siteConfigs, [STORAGE_KEYS.siteProfileOrder]: Object.keys(siteConfigs) });
  emit(EVENTS.siteProfilesChanged);
}

/**
 * Creates a profile for this page with the given scope ("site", "section",
 * "similar", or "page"; see `getProfileScopes`) and returns the profile now
 * used on this page. The new profile starts from the selectors, XPath mode,
 * and separator of the profile used here so far, so nothing that worked
 * stops working. It is placed before broader profiles that match this page
 * and after more specific ones (`placeSiteProfile`), so a new site profile
 * does not hide this site's page profiles; the active profile is then
 * detected from that order.
 */
export async function addProfileForCurrentPage(scopeId = "site") {
  const scope = buildProfileScopes(window.location.href).find((item) => item.scope === scopeId);
  if (!scope) throw new Error("This page has no host name, so it cannot have a site profile. Add a URL pattern for it with Edit profiles.");
  if (Object.hasOwn(state.siteConfigs, scope.key)) throw new Error(`A profile named ${scope.key} already exists. Edit it with Edit profiles.`);
  const current = getActiveSiteConfig() || {};
  const profile = {
    urlPattern: scope.pattern,
    tagInputSelector: current.tagInputSelector || "",
    imgSelector: current.imgSelector || "",
    linkSelector: current.linkSelector || "",
    isXPath: Boolean(current.isXPath),
  };
  // Copied only when set, so a missing value keeps following the ".*" default.
  if (current.videoSelector !== undefined) profile.videoSelector = current.videoSelector;
  if (current.tagSeparator !== undefined) profile.tagSeparator = current.tagSeparator;
  if (current.videoSampleInterval !== undefined) profile.videoSampleInterval = current.videoSampleInterval;
  const configs = placeSiteProfile(state.siteConfigs, scope.key, profile, window.location.href);
  state.activeSiteKey = detectSiteKey(configs, window.location.href);
  await saveSiteConfigs(configs);
  return state.activeSiteKey;
}

/**
 * Saves fields (selectors, tag separator) into the current page's profile.
 * On the ".*" fallback, this site's profile (Whole site) is created first,
 * so a change made for one site never changes every site.
 */
export async function saveActiveProfileFields(fields) {
  if (state.activeSiteKey === FALLBACK_SITE_KEY || !state.siteConfigs[state.activeSiteKey]) {
    const site = getProfileScopes().find((scope) => scope.scope === "site");
    // A site profile that exists but does not match (edited pattern) is not overwritten.
    if (!site || site.exists) throw new Error("This page uses the .* fallback. Add a profile for it first (Add profile) or edit the profiles.");
    await addProfileForCurrentPage("site");
  }
  const key = state.activeSiteKey;
  await saveSiteConfigs({ ...state.siteConfigs, [key]: { ...state.siteConfigs[key], ...fields } });
  return key;
}

/** Keeps profiles and blacklist in sync with edits made in other tabs/pages. */
export function watchSiteProfileStorage() {
  onLocalStorageChange((changes) => {
    const changedConfigs = changes[STORAGE_KEYS.siteConfigs]?.newValue;
    if (changedConfigs) {
      // The order comes with the same write; otherwise keep the known order.
      const order = changes[STORAGE_KEYS.siteProfileOrder]?.newValue || Object.keys(state.siteConfigs);
      const updatedConfigs = orderSiteConfigs(changedConfigs, order);
      state.siteConfigs = updatedConfigs;
      state.activeSiteKey = resolveActiveSiteKey(updatedConfigs);
      emit(EVENTS.siteProfilesChanged);
    }
    const updatedBlacklist = changes[STORAGE_KEYS.aiBlacklist]?.newValue;
    if (Array.isArray(updatedBlacklist)) {
      state.tagBlacklist = normalizeTagList(updatedBlacklist);
      emit(EVENTS.blacklistChanged);
    }
  });
}
