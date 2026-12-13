// manifest.json checks, shared by chrome.mjs and firefox.mjs:
// - Permissions are the strict minimum: `storage`, `alarms`, `contextMenus`,
//   and host access `<all_urls>` plus the ComfyUI origin (COMFYUI_BASE_URL);
//   every declared API is used, and no code calls an API that needs a
//   permission the manifest does not declare.
// - The browser grants exactly these API permissions (chrome.permissions).
// - Firefox: a gecko add-on id and an HTTPS update_url; no browser commands.
// The source checks read the repository's files (not the test copy, whose
// ComfyUI and File Hub addresses point at local mocks).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const EXPECTED_PERMISSIONS = ["alarms", "contextMenus", "storage"];
// The API each permission unlocks, as it appears in the code.
const PERMISSION_APIS = { alarms: "chrome.alarms", contextMenus: "chrome.contextMenus", storage: "chrome.storage" };
// APIs (or tab fields) that need a permission QuickTag does not declare.
const UNDECLARED_APIS = /chrome\.(scripting|cookies|downloads|notifications|webRequest|declarativeNetRequest|history|bookmarks|offscreen|identity|management|sidePanel|tabGroups|debugger|webNavigation|browsingData|topSites|sessions|proxy|privacy|nativeMessaging)\b|chrome\.tabs\.(executeScript|insertCSS|captureVisibleTab)\b|\b(tab|activeTab|sender\.tab)\.(url|title|favIconUrl|pendingUrl)\b/;

function readSources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return readSources(full);
    return entry.name.endsWith(".js") ? [{ file: path.relative(REPO, full).replaceAll("\\", "/"), text: readFileSync(full, "utf8") }] : [];
  });
}

function comfyOrigin() {
  const constants = readFileSync(path.join(REPO, "scripts/shared/constants.js"), "utf8");
  const url = constants.match(/export const COMFYUI_BASE_URL = "([^"]+)";/)?.[1];
  return url ? `${new URL(url).origin}/*` : null;
}

const sameSet = (a, b) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");

export async function runManifestChecks({ evaluate, check, extensionPage }) {
  const manifest = JSON.parse(readFileSync(path.join(REPO, "manifest.json"), "utf8"));
  const sources = readSources(path.join(REPO, "scripts"));
  const permissions = manifest.permissions || [];
  const hosts = manifest.host_permissions || [];
  const expectedHosts = ["<all_urls>", comfyOrigin()];

  const unused = permissions.filter((permission) => !sources.some(({ text }) => text.includes(PERMISSION_APIS[permission] || "\u0000")));
  check(
    "Manifest: permissions are only storage, alarms, and contextMenus, and each one is used by the code",
    sameSet(permissions, EXPECTED_PERMISSIONS) && unused.length === 0 && !manifest.optional_permissions,
    { permissions, unused },
  );
  check(
    "Manifest: host permissions are only <all_urls> and the ComfyUI origin (COMFYUI_BASE_URL)",
    sameSet(hosts, expectedHosts) && !manifest.optional_host_permissions,
    { hosts, expectedHosts },
  );
  const undeclared = sources.filter(({ text }) => UNDECLARED_APIS.test(text)).map(({ file, text }) => `${file}: ${text.match(UNDECLARED_APIS)[0]}`);
  check("Manifest: no code uses an API or tab field that needs an undeclared permission (tabs, scripting, downloads, ...)", undeclared.length === 0, undeclared);

  const granted = await evaluate(extensionPage, "chrome.permissions.getAll()");
  check(
    "Manifest: the browser grants exactly the declared API permissions",
    sameSet(granted?.permissions || [], EXPECTED_PERMISSIONS),
    granted,
  );

  const gecko = manifest.browser_specific_settings?.gecko || {};
  let updateUrl = null;
  try {
    updateUrl = new URL(gecko.update_url);
  } catch {
    // Reported below.
  }
  check(
    "Manifest: Firefox gecko id is set and update_url is an HTTPS address of a JSON update manifest",
    /^[\w.-]+@[\w.-]+$/.test(gecko.id || "") && updateUrl?.protocol === "https:" && /\.json$/.test(updateUrl.pathname) && Boolean(gecko.strict_min_version),
    { id: gecko.id, update_url: gecko.update_url },
  );
  check("Manifest: no browser commands to clash with (shortcuts live in Settings)", !manifest.commands, Object.keys(manifest.commands || {}));
}
