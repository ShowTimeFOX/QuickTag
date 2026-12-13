// The version on the About and Docs badges. manifest.json keeps the last
// release while the next one is being developed (CLAUDE.md, Versioning), so
// when the newest What's New entry (RELEASES) is ahead of the installed
// version, the badge shows that one and says it is in development.
import { compareVersions } from "../shared/file-hub.js";
import { RELEASES } from "./sections.js";

/** `{ text, title }` for the installed version `installed` ("1.2.0"). */
export function getDisplayVersion(installed, releases = RELEASES) {
  const newest = releases[0];
  if (newest && compareVersions(newest.version, installed) > 0) {
    return { text: `v${newest.version}`, title: `QuickTag ${newest.version}${newest.label ? ` · ${newest.label}` : ""}` };
  }
  return { text: `v${installed}`, title: `QuickTag ${installed}` };
}

/** Fills a version badge; hides it outside the extension. */
export function showVersionBadge(element) {
  try {
    const { text, title } = getDisplayVersion(chrome.runtime.getManifest().version);
    element.textContent = text;
    element.title = title;
  } catch {
    element.hidden = true;
  }
}
