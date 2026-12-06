// Settings view: active site profile summary, AI blacklist summary, editor
// shortcuts, and configuration backup / restore.
import { FALLBACK_SITE_KEY, LOG_PREFIX, MESSAGE_ACTIONS, createDefaultSiteConfigs } from "../../shared/constants.js";
import { state } from "../state.js";
import { on, EVENTS } from "../events.js";
import { requestExtensionPage } from "../messaging.js";
import { addProfileForCurrentPage, getActiveSiteConfig, getMatchingProfileKeys, getProfileScopes, saveActiveProfileFields } from "../site-profiles.js";
import { DEFAULT_TAG_SEPARATOR, normalizeTagSeparator } from "../../shared/tags.js";
import { exportConfiguration, readBackupFile, replaceConfiguration, resetConfiguration } from "../config-backup.js";
import { $, shell } from "./shell.js";
import { setConfigStatus } from "./status.js";

const BLACKLIST_PREVIEW_COUNT = 6;
// A ".*" profile saved before the video selector existed uses the default one.
const DEFAULT_VIDEO_SELECTOR = createDefaultSiteConfigs()[FALLBACK_SITE_KEY].videoSelector;
const RELOAD_DELAY_MS = 600;

export function renderActiveSiteBadge() {
  const badge = $("#lm-active-badge");
  badge.textContent = state.activeSiteKey;
  // The badge truncates long profile keys; the full key is in the tooltip.
  badge.title = `Active site profile: ${state.activeSiteKey}`;
}

export function renderSettingsUI() {
  const config = getActiveSiteConfig();
  const pattern = config.urlPattern || state.activeSiteKey;
  // Long values are truncated in a narrow window; the tooltip shows them in full.
  Object.assign($("#lm-settings-profile"), { textContent: state.activeSiteKey, title: state.activeSiteKey });
  Object.assign($("#lm-settings-pattern"), { textContent: pattern, title: pattern });
  // The profiles this one wins over here, in the order they would be used.
  const others = getMatchingProfileKeys().filter((key) => key !== state.activeSiteKey);
  const matches = others.join(" › ") || "None";
  Object.assign($("#lm-settings-matches"), { textContent: matches, title: others.length ? `Also matching this page, in order: ${matches}` : "Only the matched profile applies here." });
  [
    ["#lm-settings-tag-selector", config.tagInputSelector],
    ["#lm-settings-img-selector", config.imgSelector],
    ["#lm-settings-link-selector", config.linkSelector],
    ["#lm-settings-video-selector", config.videoSelector ?? (state.activeSiteKey === FALLBACK_SITE_KEY ? DEFAULT_VIDEO_SELECTOR : "")],
  ].forEach(([selector, value]) => {
    const field = $(selector);
    field.textContent = value || "Not configured";
    field.title = value || "Not configured";
  });
  renderAddProfile();
  // Don't overwrite what the user is typing.
  const separatorInput = $("#lm-tag-separator");
  if (separatorInput !== shell.root.activeElement) {
    const separator = normalizeTagSeparator(config.tagSeparator);
    separatorInput.value = separator === DEFAULT_TAG_SEPARATOR ? "" : separator;
  }

  const blacklist = state.tagBlacklist;
  $("#lm-blacklist-count").textContent = `${blacklist.length} ${blacklist.length === 1 ? "tag" : "tags"} excluded`;
  const preview = blacklist.slice(0, BLACKLIST_PREVIEW_COUNT).join(", ");
  const remainingCount = blacklist.length - BLACKLIST_PREVIEW_COUNT;
  const previewElement = $("#lm-blacklist-preview");
  previewElement.textContent = preview ? `${preview}${remainingCount > 0 ? `, +${remainingCount} more` : ""}` : "No excluded tags";
  previewElement.title = blacklist.join(", ") || "No excluded tags";
}

const SCOPE_TITLES = {
  site: (scope) => `Every page on ${scope.detail}`,
  section: (scope) => `${scope.detail.replace("/…", "")} and every page under it`,
  similar: (scope) => `Pages like ${scope.detail} (:id stands for any ID)`,
  page: (scope) => `Only ${scope.detail} (any query or #hash)`,
};

/**
 * "Add profile for [scope] + Add": the scopes for this page, broadest first.
 * Scopes that already have a profile are listed but cannot be picked. The
 * first free scope is selected, unless the user already chose another free one.
 */
function renderAddProfile() {
  const select = $("#lm-add-profile-scope");
  const button = $("#lm-add-current-site");
  const scopes = getProfileScopes();
  const previous = select.value;
  select.replaceChildren(
    ...scopes.map((scope) => {
      const option = document.createElement("option");
      option.value = scope.scope;
      option.textContent = `${scope.label}: ${scope.detail}${scope.active ? " (in use)" : scope.exists ? " (saved)" : ""}`;
      option.title = `${SCOPE_TITLES[scope.scope](scope)}. Profile name: ${scope.key}`;
      option.disabled = scope.exists;
      return option;
    }),
  );
  const free = scopes.filter((scope) => !scope.exists);
  select.value = (free.find((scope) => scope.scope === previous) || free[0])?.scope || "";
  select.disabled = !scopes.length;
  const chosen = free.find((scope) => scope.scope === select.value);
  button.disabled = !chosen;
  const title = !scopes.length
    ? "This page has no host name, so it cannot have a site profile. Add a URL pattern for it with Edit profiles."
    : chosen
      ? `Create a profile for: ${SCOPE_TITLES[chosen.scope](chosen)}`
      : "Every kind of profile for this page already exists. Change them with Edit profiles.";
  button.title = title;
  select.title = chosen ? `${SCOPE_TITLES[chosen.scope](chosen)}. Profile name: ${chosen.key}` : title;
}

function reloadPageSoon(message) {
  setConfigStatus(message, "success");
  setTimeout(() => window.location.reload(), RELOAD_DELAY_MS);
}

function initConfigBackup() {
  const configFileInput = $("#lm-config-file");

  $("#lm-export-config").onclick = async () => {
    try {
      await exportConfiguration();
      setConfigStatus("Configuration exported successfully.", "success");
    } catch (error) {
      console.error(`${LOG_PREFIX} Could not export the configuration.`, error);
      setConfigStatus(`Could not export configuration: ${error.message}`, "error");
    }
  };

  $("#lm-import-config").onclick = () => configFileInput.click();
  configFileInput.onchange = async () => {
    const file = configFileInput.files?.[0];
    if (!file) return;
    try {
      const data = await readBackupFile(file);
      if (!confirm("Import this configuration? It will replace all current QuickTag settings, palettes, and profiles. The current page will reload.")) {
        return;
      }
      await replaceConfiguration(data);
      reloadPageSoon("Configuration imported. Reloading this page…");
    } catch (error) {
      console.error(`${LOG_PREFIX} Could not import the configuration.`, error);
      setConfigStatus(`Could not import configuration: ${error.message}`, "error");
    } finally {
      configFileInput.value = "";
    }
  };

  $("#lm-reset-config").onclick = async () => {
    if (
      !confirm(
        "Restore QuickTag to its original state? This will permanently delete all saved QuickTag palettes, profiles, and settings. The current page will reload.",
      )
    ) {
      return;
    }
    try {
      await resetConfiguration();
      reloadPageSoon("QuickTag defaults restored. Reloading this page…");
    } catch (error) {
      console.error(`${LOG_PREFIX} Could not restore the default configuration.`, error);
      setConfigStatus(`Could not restore defaults: ${error.message}`, "error");
    }
  };
}

/** Saves the tag separator into this site's profile (a blank value means a space). */
async function saveTagSeparator() {
  const input = $("#lm-tag-separator");
  const value = input.value;
  const tagSeparator = value.trim() ? value : undefined;
  if (tagSeparator === getActiveSiteConfig().tagSeparator) return;
  try {
    await saveActiveProfileFields({ tagSeparator });
    setConfigStatus(tagSeparator ? `Tag separator "${tagSeparator}" saved for ${state.activeSiteKey}.` : `Tags are separated by spaces on ${state.activeSiteKey}.`, "success");
  } catch (error) {
    console.error(`${LOG_PREFIX} Could not save the tag separator.`, error);
    setConfigStatus(`Could not save the tag separator: ${error.message}`, "error");
  }
}

export function initSettingsPanel() {
  $("#lm-add-profile-scope").addEventListener("change", renderAddProfile);
  $("#lm-add-current-site").onclick = async () => {
    const scope = getProfileScopes().find((item) => item.scope === $("#lm-add-profile-scope").value);
    if (!scope || scope.exists) return;
    const saving = addProfileForCurrentPage(scope.scope);
    // The active profile is set as soon as the call starts; show it before the save finishes.
    renderActiveSiteBadge();
    renderSettingsUI();
    try {
      const active = await saving;
      setConfigStatus(
        active === scope.key
          ? `Profile ${scope.key} saved and used here. It covers: ${SCOPE_TITLES[scope.scope](scope)}.`
          : `Profile ${scope.key} saved. On this page the more specific profile ${active} still comes first.`,
        "success",
      );
    } catch (error) {
      console.error(`${LOG_PREFIX} Could not save the site profile.`, error);
      setConfigStatus(`Could not save the site profile: ${error.message}`, "error");
    }
  };
  // Saved when the field is left or Enter is pressed (not on every keystroke).
  const separatorInput = $("#lm-tag-separator");
  separatorInput.addEventListener("change", saveTagSeparator);
  separatorInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") separatorInput.blur();
  });

  $("#lm-edit-site-configs").onclick = () => {
    requestExtensionPage({ action: MESSAGE_ACTIONS.openSiteConfigEditor }, "Could not open settings editor");
  };
  $("#lm-edit-blacklist").onclick = () => {
    requestExtensionPage({ action: MESSAGE_ACTIONS.openAiBlacklistEditor }, "Could not open AI blacklist editor");
  };

  initConfigBackup();

  on(EVENTS.siteProfilesChanged, () => {
    renderActiveSiteBadge();
    renderSettingsUI();
  });
  on(EVENTS.blacklistChanged, renderSettingsUI);
}
