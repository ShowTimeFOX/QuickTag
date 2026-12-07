// Site profiles and AI blacklist modes of the editor page: plain JSON, loaded
// from and saved to one storage key each. The lifecycle (saved text, status,
// Revert) is the editor session's.
import { STORAGE_KEYS, DEFAULT_AI_BLACKLIST, createDefaultSiteConfigs } from "../shared/constants.js";
import { normalizeSiteConfigs, orderSiteConfigs } from "../shared/site-configs.js";
import { normalizeTagList } from "../shared/tags.js";

const toJson = (value) => JSON.stringify(value, null, 2);
const formatJson = (text) => toJson(JSON.parse(text));

/** Site profiles: the ".*" fallback stays last; the written order is kept. */
export function createSiteConfigsMode({ session }) {
  return {
    page: {
      documentTitle: "QuickTag Settings Editor",
      title: "Settings editor",
      name: "URL patterns and page selectors",
      footerNote: "Profiles are checked from top to bottom: the first matching URL pattern wins, and \".*\" is used when none matches. Save to apply.",
      saveLabel: "Save settings",
    },
    async load() {
      const stored = await chrome.storage.local.get([STORAGE_KEYS.siteConfigs, STORAGE_KEYS.siteProfileOrder]);
      const siteConfigs = normalizeSiteConfigs(orderSiteConfigs(stored[STORAGE_KEYS.siteConfigs] || createDefaultSiteConfigs(), stored[STORAGE_KEYS.siteProfileOrder]));
      session.start(toJson(siteConfigs));
    },
    async save(text) {
      // Keeps the written order; the ".*" fallback is listed last.
      const configs = session.parse(() => orderSiteConfigs(normalizeSiteConfigs(JSON.parse(text))), "Invalid settings JSON");
      if (!configs) return;
      await session.persist(
        { [STORAGE_KEYS.siteConfigs]: configs, [STORAGE_KEYS.siteProfileOrder]: Object.keys(configs) },
        { failureLabel: "Could not save settings", savedMessage: "Saved · settings updated", onSaved: () => session.setSaved(toJson(configs)) },
      );
    },
    kind: () => "JSON",
    format: formatJson,
  };
}

function normalizeAiBlacklist(rawBlacklist) {
  if (!Array.isArray(rawBlacklist)) {
    throw new Error("The AI blacklist must be a JSON array of tag strings.");
  }
  if (rawBlacklist.some((tag) => typeof tag !== "string")) {
    throw new Error("Every AI blacklist entry must be a string.");
  }
  return normalizeTagList(rawBlacklist);
}

const countLabel = (blacklist) => `${blacklist.length} excluded tags`;

/** AI blacklist: a JSON array of tags (formatted, no duplicates). */
export function createAiBlacklistMode({ session, elements }) {
  return {
    page: {
      documentTitle: "QuickTag AI Blacklist Editor",
      title: "AI blacklist editor",
      name: "",
      footerNote: "Tags in this list are always hidden from AI suggestions. Save to update the tagger.",
      saveLabel: "Save list",
    },
    async load() {
      const stored = await chrome.storage.local.get(STORAGE_KEYS.aiBlacklist);
      const blacklist = normalizeAiBlacklist(stored[STORAGE_KEYS.aiBlacklist] ?? [...DEFAULT_AI_BLACKLIST]);
      elements.name.textContent = countLabel(blacklist);
      session.start(toJson(blacklist));
    },
    async save(text) {
      const blacklist = session.parse(() => normalizeAiBlacklist(JSON.parse(text)), "Invalid AI blacklist JSON");
      if (!blacklist) return;
      await session.persist(
        { [STORAGE_KEYS.aiBlacklist]: blacklist },
        {
          failureLabel: "Could not save AI blacklist",
          savedMessage: "Saved · AI blacklist updated",
          onSaved: () => {
            session.setSaved(toJson(blacklist));
            elements.name.textContent = countLabel(blacklist);
          },
        },
      );
    },
    kind: () => "JSON",
    format: formatJson,
  };
}
