// Site profile and AI blacklist state for the current page.
import { LOG_PREFIX, STORAGE_KEYS, DEFAULT_AI_BLACKLIST, FALLBACK_SITE_KEY, createDefaultSiteConfigs } from "../shared/constants.js";
import { loadData, onLocalStorageChange } from "../shared/storage.js";
import { detectSiteKey, orderSiteConfigs, placeSiteProfile, profileMatchesUrl } from "../shared/site-configs.js";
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
 * The key of this site's own profile: the host, including the port
 * (e.g. "localhost:8080"). Null on pages without a host (file:, data:,
 * about:), which no host profile can match.
 */
export function getCurrentSiteKey() {
  return window.location.host || null;
}

/** True when the active profile is this site's own host profile. */
export function isCurrentSiteProfileActive() {
  const key = getCurrentSiteKey();
  return Boolean(key) && state.activeSiteKey === key && Boolean(state.siteConfigs[key]);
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

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");

/** Every page on exactly this host and port, on any scheme. */
const hostUrlPattern = (host) => `^[a-z][a-z0-9+.-]*://${escapeRegExp(host)}(?:[/?#]|$)`;

/**
 * Creates (if needed) and activates the profile for this site: every page on
 * the current host, including its port. A new profile starts from the
 * selectors, XPath mode, and separator of the profile used on this page so
 * far (the ".*" fallback or a broader pattern), so nothing that worked stops
 * working. The profile is placed before any other profile matching this page
 * (see `placeSiteProfile`), so it is detected here on the next load too.
 */
export async function addProfileForCurrentPage() {
  const key = getCurrentSiteKey();
  if (!key) throw new Error("This page has no host name, so it cannot have a site profile. Add a URL pattern for it with Edit profiles.");
  let profile = state.siteConfigs[key];
  if (!profile) {
    const current = getActiveSiteConfig() || {};
    profile = {
      urlPattern: hostUrlPattern(key),
      tagInputSelector: current.tagInputSelector || "",
      imgSelector: current.imgSelector || "",
      linkSelector: current.linkSelector || "",
      isXPath: Boolean(current.isXPath),
    };
    if (current.tagSeparator !== undefined) profile.tagSeparator = current.tagSeparator;
  }
  state.activeSiteKey = key;
  await saveSiteConfigs(placeSiteProfile(state.siteConfigs, key, profile, window.location.href));
}

/**
 * Saves fields (selectors, tag separator) into the current page's profile.
 * On the ".*" fallback, this site's profile is created first, so a change
 * made for one site never changes every site.
 */
export async function saveActiveProfileFields(fields) {
  if (state.activeSiteKey === FALLBACK_SITE_KEY || !state.siteConfigs[state.activeSiteKey]) await addProfileForCurrentPage();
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
