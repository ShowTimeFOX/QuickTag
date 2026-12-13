# Privacy Policy — QuickTag LazyMod

QuickTag LazyMod is designed to operate locally in your browser without collecting or selling personal user data.

## Data Storage
- Tag packs, groups, categories, custom site selector profiles, layout preferences (such as panel position, docking, visibility, and theme), and optional integration settings are stored locally in browser storage (`chrome.storage` / `browser.storage`).
- The developer does not operate a backend server that collects or logs your browsing history, tag selections, or personal data.

## Optional Network Connections
- **ComfyUI (Local AI Tagging):** If enabled and configured by the user, requests are sent only to the user's configured local address (default: `http://127.0.0.1:8188`) to analyze images with WD14 Tagger.
- **Page images for AI analysis:** When you click **AI**, the extension loads the image shown on the current page (or captures frames of its video) from the site that already serves it to you, then sends it only to your local ComfyUI. If the image cannot be loaded in the background, it is copied from the page instead. Images and frames are not uploaded to any other server and are not saved; video frames stay in memory only while the page is open.
- **File Hub (Community Tag Packs):** When opening the Assets tab or clicking Refresh, the extension fetches public tag-pack files from `https://showtimefox-file-hub.pages.dev/`.
- **Tag pack downloads:** When you click **Install**, **Update**, or **Preview** in the Assets tab, the pack is downloaded from the address File Hub lists for it (for example, a GitHub release). Downloads are made without cookies and are checked against the checksum File Hub publishes before anything is saved.

## Update Checks
- About every six hours, and when you open the toolbar popup, the extension reads a small public version file (`update.json`) from a GitHub Gist to tell you when a new version is available. No information about you or your browsing is sent with this request.
- If you installed the signed Firefox version from a GitHub release, Firefox itself reads `firefox-updates.json` from the same Gist to install updates.

## Context Menu Actions
- **Add to my palette** and **Blacklist tag** (on selected text or on a tag chip) only change your tag packs and AI blacklist in local browser storage. The selected text is not sent anywhere.

## Contact
For questions regarding this extension or privacy practices, please open an issue in the project's GitHub repository.
