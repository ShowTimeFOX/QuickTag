# QuickTag LazyMod

QuickTag LazyMod is a Manifest V3 browser extension for tagging images with a
floating interface. It provides editable tag packs, site-specific profiles,
interface customization, and optional image analysis through a local ComfyUI
installation with the WD14 Tagger node. The repository root is the extension
source directory; `manifest.json` contains the shared browser configuration.

## Features

- **Tag packs:** Start with the Character Portrait and Anthro & Fursuit packs
  from `data/character.json` and `data/anthro.json`. Import, export, edit, and
  delete any pack, including defaults. Organize tags into groups and categories.
- **Tag management:** Toggle tags individually or add and remove visible tags
  in batches (**+ All**). AI suggestions appear as an "AI" group at the start
  of the palette groups, with the same batch action.
- **Fuzzy search:** Find approximate matches. Keyboard controls include the
  arrow keys, Enter, and Escape; typing mode can start a search when focus is
  outside an editable field, including when the page uses an open shadow root.
  The tagger and Focus Mode palettes share one search session
  (`ui/palette-search.js`), so both search identically.
- **AI image analysis:** Send an image to the local ComfyUI-WD14-Tagger
  integration. Review progress, filter suggestions by a confidence threshold
  per tag group (General, Character, with a Default fallback), and exclude
  selected tags. The thresholds are saved locally.
- **Quick tag actions:** Select text on a page and right-click: **Add to my
  palette** puts the tags into the active pack's Inbox › Quick add category,
  **Blacklist tag** adds them to the AI blacklist. Right-click a tag chip for
  QuickTag's menu with the same actions for that tag. A toast reports each
  result.
- **Video analysis:** A site profile can point at a video. AI analysis then
  samples one frame every N seconds (default 10 s, per-profile override),
  sends the frames to ComfyUI one at a time, and combines their tags. Focus
  Mode shows a player with frame stepping, the sampled frames, and manual
  capture, removal, and re-analysis of frames.
- **Configuration backup:** Export or import QuickTag settings, including tag
  packs, site profiles, the AI blacklist, window settings, and global
  visibility. Import replaces the current configuration.
- **Restore defaults:** Clear saved extension data and restore the default
  values after the page is reloaded.
- **Site profiles:** Configure CSS selectors for tag fields, images, videos,
  and source links, and the tag separator per site. The element picker
  highlights the selected element; changes save into the site's profile.
- **Toolbar popup:** Show or hide the tagger across all pages, check the
  ComfyUI connection and available updates, and open the About page. Global
  visibility changes apply immediately without reloading pages. A newer
  version is indicated by a "NEW" badge on the toolbar icon and a small
  lowercase "new" pill next to the popup's update card title.
- **Palette editor:** Edit palette JSON with formatting support, word wrapping,
  or the easier-to-read easyJson format. Revert discards unsaved edits, and
  Save as new palette stores the edits as a new pack without changing the
  original. The same editor edits site profiles and the AI blacklist; it
  opens in a tab next to the current one.
- **Tab strips:** Group and category strips scroll with the mouse wheel or
  with arrow buttons that appear when the strip overflows.
- **Focus Mode:** `Ctrl+Shift+F` opens a full-screen workspace with the page image
  (fit or 1:1), a tag list with mutable badges, a Raw text view, sorting,
  deduplication, copy, and clear, and a full-height palette. The page's tag
  field follows live (two-way) unless Live sync is off. `Esc` closes menus and
  dialogs first, then Focus Mode. Shortcuts, strict capture, and a JSON grid
  layout with presets are configurable. A header button next to ghost mode
  opens it. **Customize** moves and resizes panels and saves arrangements as
  new layouts. Its scale follows Window scale or a separate setting.
- **Pack switcher:** The pack selector opens a dropdown panel that searches
  every installed pack (name, File Hub metadata, groups, categories, tags),
  switches packs, and uninstalls them with Undo. Scrolling the list shows a
  "ghost" overlay with the centered pack.
- **Assets:** The Assets tab lists the community tag packs on File Hub
  (`https://showtimefox-file-hub.pages.dev/`) with search, a category filter,
  and sorting, and installs a pack with one click. Installed packs show as
  installed, and a newer hub version can replace them (Update).
- **Interface controls:** Move, resize, dock, collapse, or hide the tagger.
  Ghost mode can be toggled with a keyboard shortcut, including while an
  editable field has focus; it can optionally be active only while a button or
  shortcut is held. Transparency works when docked and across themes. Docking
  mode, dock edge, visibility, and floating position are saved per page origin.
  A page starts hidden with a handle at the right edge until a visibility state
  has been saved for it.
- **Themes:** Choose Dark mode, Light mode, Femboy, Halloween, Minimalistic, or
  Cyberpunk, or select a custom accent color. The theme and custom accent are
  saved locally and included in configuration backups. **Reduce visual
  effects** turns off blur, shadows, filters, transitions, and animations.
- **Quick actions:** Copy tags, clear the tag field, and view the tag count.
- **About and Docs pages:** About (`pages/about.html`) is a short overview
  with the version badge, "by ShowTimeFox" (linking to the project
  website) next to the name, a preview of the tagger window next to the
  title, links to Docs, and the support email (only on this page). The About
  and Docs badges show the newest What's New version when it is ahead of
  `manifest.json` (the version being developed, with its label in the
  tooltip), otherwise the installed version (`scripts/docs/version.js`). Docs (`pages/docs.html`) is
  the user guide: a left sidebar with Getting Started, Tag Palette & AI
  Suggestions, Window Controls / Ghost Mode / Focus Mode, Site Profiles &
  Auto-Detect, Assets & File Hub, Troubleshooting, and What's New. Sections
  open by address (`docs.html#troubleshooting`), and a Troubleshooting
  question by `docs.html#troubleshooting/<question id>`. Short demo clips
  (palette search, Ghost Mode, Focus Mode) sit beside the feature text.
- **Consistent interface:** The tagger, editor, About, and Docs pages use English
  labels, consistent control states, and lightweight SVG action icons. Themes
  retain their own color palettes and visual details.

## Requirements

- Chrome or Firefox with Manifest V3 support.
- Access to the websites where you want to use the tagger.
- Optional: ComfyUI running locally at `http://127.0.0.1:8188`, with the
  [ComfyUI-WD14-Tagger](https://github.com/pythongosssss/ComfyUI-WD14-Tagger)
  custom node installed.

## Permissions

`manifest.json` declares only what runtime features use
(`tools/browser-tests/manifest-checks.mjs` checks the exact lists, that each
API is used, and that no code calls an API needing an undeclared permission):

- `storage`: every saved setting (`chrome.storage.local`).
- `alarms`: the six-hour update check (`background/updates.js`).
- `contextMenus`: the selected-text menu items (`background/context-menus.js`).
- Host `<all_urls>`: the content script runs on every page; the background
  fetches page images for AI analysis without CORS, the update Gist
  (`api.github.com`), and File Hub packages (any `downloadUrl` host); Firefox
  users can withhold it, in which case File Hub asks again through
  `pages/permissions.html`.
- Host `http://127.0.0.1:8188/*` (`COMFYUI_BASE_URL`): ComfyUI, from the
  background and the toolbar popup. Listed separately so Firefox users can
  keep ComfyUI while withholding all-sites access.

Not needed: `activeTab` (host access already covers the active tab),
`tabs` (no code reads a tab's URL or title; `tabs.query`, `tabs.create`,
and `tabs.sendMessage` work without it), `scripting`, `downloads`
(downloads use `<a download>`).

## Load for development

There is no package manager or build step. Load the repository root directly
as an unpacked extension:

- **Chrome:** Open `chrome://extensions`, enable **Developer mode**, select
  **Load unpacked**, and choose this repository directory.
- **Firefox:** Open `about:debugging#/runtime/this-firefox`, select **Load
  Temporary Add-on...**, and choose the root `manifest.json`.

The manifest includes the Chrome service-worker and Firefox background-script
entries, plus Firefox's `browser_specific_settings`. After changing source
files, reload the extension in the browser and refresh the page being tested.
Firefox temporary add-ons are removed when Firefox closes.

## Set up ComfyUI and WD14

AI analysis is optional. Tagging, palette editing, and other non-AI features do
not require ComfyUI.

1. Install Python 3 and Git.
2. Install and start ComfyUI. One installation method provided by `comfy-cli`
   is:

   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install --upgrade pip
   python -m pip install comfy-cli
   comfy install
   comfy launch
   ```

   Confirm that ComfyUI is available at `http://127.0.0.1:8188` and keep it
   running while using image analysis. See the
   [Comfy-Org/comfy-cli](https://github.com/Comfy-Org/comfy-cli) documentation.
3. Install **ComfyUI-WD14-Tagger** through ComfyUI-Manager by searching for
   "WD14 Tagger", or clone it into `ComfyUI\custom_nodes`:

   ```powershell
   git clone https://github.com/pythongosssss/ComfyUI-WD14-Tagger.git
   ```

4. Install the node's requirements in the Python environment used by ComfyUI,
   following the node repository's instructions, then restart ComfyUI. WD14
   models are downloaded on first use if they are not already available.
5. Open a page containing an image and select **AI** in the tag palettes.
   Progress and connection errors are shown in the "AI" group.

Requirements may differ between portable installations, `comfy-cli`, and
other ways of running ComfyUI. Refer to the
[ComfyUI-WD14-Tagger documentation](https://github.com/pythongosssss/ComfyUI-WD14-Tagger)
if you need help.

## Project structure

| File or directory | Purpose |
| --- | --- |
| `manifest.json` | Manifest V3 configuration, shared permissions and resources, and browser-specific background settings. |
| `assets/icon.png` | Icon used in the browser toolbar and extension popup. |
| `assets/about/dock-preview.webp` | About page preview: the top part of the tagger window (2× pixels, transparent around it). The bottom fade is CSS (`mask-image` in `about.css`). |
| `assets/docs/` | Docs demo clips: `<name>.webm` (VP9, muted, no audio track, looping) and `<name>-poster.webp` (the still for reduced motion and before playback). Listed with their pixel size in `DOC_DEMOS` (`scripts/docs/render.js`). |
| `data/character.json` | Default Character Portrait tag pack. |
| `data/anthro.json` | Default Anthro & Fursuit tag pack. |
| `scripts/shared/` | ES modules used by every context: `constants.js` (storage keys, message actions, defaults), `storage.js`, `tags.js`, `palette.js`, `site-configs.js`, `shortcuts.js` (shortcut matching, formatting, and the default-shortcut upgrade), `focus-layout.js` (layout schema, presets, and layout editing), `file-hub.js` (File Hub catalogue and pack validation), `video-sampling.js` (sampling interval, frame times, tag aggregation), `tag-actions.js` (quick tag actions: selection parsing, Inbox › Quick add, blacklist; pure), `tag-action-storage.js` (saves them in storage), `editor-pages.js` (editor modes, editor addresses, and the tab placement next to the current tab), `ai-thresholds.js` (AI tag groups, threshold defaults, fallback, and validation), and `validation.js`. No DOM access at module level. |
| `scripts/background.js` | Background entry module; registers event listeners. |
| `scripts/background/` | `messages.js` (message router, opens extension pages), `updates.js` (update check and badge), `comfyui.js` (WD14 analysis), `file-hub.js` (File Hub catalogue and package downloads), `context-menus.js` (the "Add to my palette" and "Blacklist tag" menu items on selected text). |
| `scripts/content.js` | Classic-script loader that imports `scripts/content/main.js`. |
| `scripts/content/` | Tagger logic: `main.js` (startup order), `state.js` (shared runtime state), `events.js` (event bus), `visibility.js`, `page.js` (host page DOM and tag field), `site-profiles.js`, `palettes.js`, `fuzzy-search.js`, `config-backup.js`, `messaging.js`, `shortcut-defaults.js` (startup upgrade of saved shortcuts that equal old defaults), `focus-tags.js` (Focus Mode tag model and page sync), `file-hub.js` (File Hub install records), `pack-manager.js` (uninstall with undo, installed-pack search), `ai-analysis.js` (AI suggestions and analysis runs), `image-capture.js` (page image fallback for AI analysis), `media-analysis.js` (the AI button: image or video, start or stop), `video-analysis.js` (video frames, sampling runs, aggregation), `video-frames.js` (opening, seeking, and capturing video frames; no UI), `tag-actions.js` (context menu tag actions on the page, and the blacklist and quick-add actions the chip menu calls; no DOM). |
| `scripts/content/ui/` | Tagger interface components: `shell.js` (Shadow DOM), `theme.js`, `tabs.js`, `palette-panel.js` (tag palettes and the "AI" group), `chips.js` (tag chips; right-click opens the chip menu), `chip-menu.js` (QuickTag's right-click menu on a tag chip: Blacklist tag, Add to my palette), `toast.js` (page toast for quick tag actions), `ai-settings.js` (Default and per-group AI thresholds; builds one row per `AI_TAG_GROUPS` entry), `video-settings.js` (video sampling interval), `settings-panel.js`, `quick-actions.js`, `element-picker.js`, `window-layout.js`, `window-controls.js`, `ghost-mode.js`, `status.js`, `scroll-arrows.js`, `dom.js` (safe element builder), `palette-search.js` (search session shared by the tagger and Focus Mode palettes), `shortcut-recorder.js`, `assets-panel.js` (Assets tab), `pack-browser.js` (pack switcher dropdown: search, uninstall), `pack-ghost-scroll.js` (wheel ghost scroll reel for the tagger and Focus Mode pack selectors, and its setting); Focus Mode: `focus-mode.js` (controller), `focus-topbar.js`, `focus-image.js` (preview panel), `zoom-view.js` (pan and zoom for the preview), `focus-video.js` (video and frame views, playback controls, frame strip), `focus-tags-panel.js`, `focus-palette.js`, `focus-layout-dialog.js`, `focus-layout-editor.js` (Customize), `focus-settings.js`. |
| `scripts/extension-popup.js` | Toolbar popup module: global visibility, ComfyUI connectivity, and update checks. |
| `scripts/about-page.js` | About page module: fills the version badge (`docs/version.js`). |
| `scripts/docs-page.js` | Docs page module: sidebar, one section at a time, `#section` and `#section/question` addresses, previous/next links. |
| `scripts/docs/` | Docs content and rendering: `sections.js` (all Docs text as plain data: `DOCS_SECTIONS` and `RELEASES`; editing notes at the top) `version.js` (the About and Docs version badge: the newest `RELEASES` entry while it is ahead of the manifest version), and `render.js` (blocks and inline `**bold**`, `` `code` ``, `[label](target)` to DOM with `createElement`/`textContent`; `{ demo }` blocks put a clip from `DOC_DEMOS` beside their text). |
| `scripts/palette-editor.js` | Editor page entry: reads the mode from the address, picks the mode module, and wires the toolbar (Save, Save as new palette, Revert, Format, word wrap, easyJson), shortcuts, and the unsaved-changes warning. |
| `scripts/editor/` | Editor components: `editor-session.js` (the lifecycle every mode shares: saved text, unsaved changes, status, parse errors, saving, Revert with confirmation), `palette-mode.js` (tag packs: JSON/easyJson, Save, Save as new palette), `settings-modes.js` (site profiles and AI blacklist), `easy-json.js` (easyJson format), and `code-editor.js` (line numbers and word wrap). |
| `pages/extension-popup.html` | Toolbar popup for global visibility, ComfyUI status, updates, and the About link. |
| `pages/palette-editor.html` | Code/JSON editor page for tag packs, site profiles, and the AI blacklist. |
| `pages/about.html` | Short About page: brand with "by ShowTimeFox", dock preview next to the title, what QuickTag is, who it is for, highlights, version, links to Docs, and the support email. |
| `pages/docs.html` | Docs page shell; the content comes from `scripts/docs/sections.js`. |
| `pages/popup.html` | Floating tagger interface template. The Settings tab is a list of `.lazymod-section` elements with `data-settings-section` (`profile`, `ai`, `appearance`, `window`, `focus`, `configuration`), each split into `.lazymod-settings-group` blocks with a `.lazymod-settings-group-label` and rows (`.lazymod-settings-control`: text left, control right). |
| `styles/tagger.css` | Shared styles for the tagger and its overlays. |
| `styles/extension-popup.css` | Toolbar popup styles (including `.new-pill`, the low-profile update marker). |
| `styles/palette-editor.css` | Palette editor styles. |
| `styles/about.css` | About page styles and the shared base of the guide pages (colors, brand and author link, the hero with the faded dock preview, buttons, code, footer). |
| `styles/docs.css` | Docs page layout: sidebar (a scrolling row on narrow screens), sections, feature text with demo clips, Troubleshooting questions, What's New, and the low-profile `.docs-new` "new in v…" heading marker. |
| `styles/theme-dark.css` | Dark mode theme. |
| `styles/theme-light.css` | Light mode theme. |
| `styles/theme-femboy.css` | Femboy theme. |
| `styles/theme-halloween.css` | Halloween theme. |
| `styles/theme-minimalistic.css` | Minimalistic theme. |
| `styles/theme-cyberpunk.css` | Cyberpunk theme. |
| `styles/theme-custom.css` | Base styles for the custom accent color theme. |
| `README.md` | User guide, including the custom tag pack JSON format. |
| `CHANGELOG.md` | Release and project change history. |
| `tools/browser-tests/` | Real-browser test runners and checks (see its README). |
| `tools/docs-media/` | Development tool, not packaged: `capture.mjs` regenerates the About preview and the Docs clips from the real extension in headless Chrome; `demo-page.mjs` serves the made-up demo page (SVG landscape, `#tags` field), the demo tag pack, and the in-browser encoder. |

## Architecture and data storage

- All scripts are ES modules. Manifest V3 cannot declare module content
  scripts, so `scripts/content.js` (listed in `content_scripts`) imports
  `scripts/content/main.js` with a dynamic `import()`. The content and shared
  module folders are listed in `web_accessible_resources` so both browsers can
  load them. Extension pages use `<script type="module">`, and the background
  entry is declared with `"type": "module"`.
- `scripts/content/main.js` runs on pages matched by `content_scripts` and
  creates the interface inside a Shadow DOM to reduce style conflicts with the
  host page. It loads saved state, mounts the interface hidden, restores page
  layout and visibility, wires each feature module, and reveals the interface
  last to prevent flicker. Feature modules share mutable values through
  `content/state.js` and react to each other through `content/events.js`
  (`tagsChanged`, `extensionHidden`, `siteProfilesChanged`,
  `blacklistChanged`, `themeChanged`, `paletteChanged`, `focusModeChanged`,
  `focusTagsChanged`, `aiSuggestionsChanged`, `videoFramesChanged`,
  `tagActionDone`) instead of importing each other.
- Interface elements are built with `document.createElement`, `textContent`,
  and explicit attributes. The packaged `pages/popup.html` template is parsed
  with `DOMParser`; no dynamic data is inserted as HTML.
- Shared tagger components use `styles/tagger.css`. The selected theme is
  loaded asynchronously from `styles/theme-<name>.css` into the same Shadow
  DOM. Theme stylesheets, the popup template, and both default pack JSON files
  are listed in `web_accessible_resources`.
- `scripts/background.js` registers extension event listeners; the modules in
  `scripts/background/` handle messages, run scheduled update checks, open
  extension pages, and send requests to the local ComfyUI server. The root
  manifest declares the background worker form for Chrome and the background
  script form for Firefox.
- The extension uses the `chrome.*` WebExtension API namespace, which is
  supported by both target browsers.
- Settings, site profiles, palettes, and the AI blacklist are stored locally
  with `chrome.storage.local`.
- The toolbar's global visibility toggle stores a single boolean in
  `lazymod_enabled`. Each content script listens for storage changes and hides
  or shows its existing extension host immediately, without reloading tabs.
  New pages read the same saved setting on startup. Older per-site blacklist
  and domain-rule values may remain in imported backups but do not control
  visibility.
- Update checks fetch `update.json` from the public Gist
  `30eeb54c1474ffedee3eae97d10eb715` (set in `scripts/background/updates.js`),
  compare its version with the
  manifest, and set a "NEW" badge through the browser action API. Checks run at
  startup, every six hours, and when requested from the toolbar popup. The
  button opens the GitHub Releases page; unpacked installations still require
  a manual update and reload.
- Docking mode, dock edge, panel visibility, and floating position are saved
  per origin under `lazymod_site_layout_<origin>`. Panel visibility is distinct
  from the global toggle: it controls that page's tagger window and handle,
  while global visibility hides the extension host everywhere.
- Export includes entries from the extension's local storage. Import validates
  the file and replaces the saved entries. Restoring defaults clears extension
  storage and reloads the current page to apply the initial state.
- The editor (`pages/palette-editor.html`) opens as an internal extension
  page. The tagger opens it only through `requestEditor(mode, packId)`
  (`content/messaging.js`), which sends `MESSAGE_ACTIONS.openEditor` with one
  of `EDITOR_MODES` (`shared/editor-pages.js`: `palette` with a `packId`,
  `site-configs`, `ai-blacklist`). The background builds the address with
  `editorPagePath` (invalid requests are refused) and opens the tab at
  `tabPlacementAfter(sender.tab)`: right after the tab that asked; without
  a sender tab (e.g. the toolbar popup), after the active tab of the last
  focused window; and if that place is refused or unknown, in the browser's
  default place. The editor page reads its address with `readEditorQuery`.
  All modes share `editor/editor-session.js`: the saved text is the
  baseline (unsaved changes = the text differs from it), Save and Format
  are disabled while loading or saving (shortcuts too), parse errors are
  reported as "Invalid …: <message>", **Revert** asks once ("Discard
  changes?", 5 s, Escape cancels) and puts the saved text back without
  saving, and closing the tab with unsaved changes asks first. Palette
  saves read `lazymod_global_palettes` again before writing, so packs added
  meanwhile are kept; Save makes the edited pack active (as before). **Save
  as new palette** stores the parsed pack under `createPackId("copy", …)`
  with `uniquePackName` (`shared/palette.js`: "<name> (copy)", "(copy 2)",
  …), makes it active, leaves the source pack untouched, and switches the
  editor's address to the new pack. Its easyJson mode
  edits pack structure without requiring users to write JSON syntax by hand.
  Default packs are fetched from the two bundled JSON files on first
  initialization. A saved initialization marker prevents deleted default packs
  from being re-added on later page loads.
- ComfyUI analysis uses the `WD14Tagger|pysssss` node. The extension fetches
  the page image, uploads it to `/upload/image`, submits a workflow to `/prompt`,
  checks `/history` and `/queue`, and reads the resulting tags.
- Getting the page image: `page.js` `getTargetImageSource()` returns the
  image URL resolved against the page (`src`, else `currentSrc`, else the
  source link or field) and the `<img>` showing it. The background script
  (`background/comfyui.js`) fetches the URL first: it has host access, keeps
  the original file, and rejects non-images (e.g. an HTML login page) and
  files over `MAX_ANALYSIS_IMAGE_BYTES`. When that fails (HTTP error, network
  error, `blob:` URL) its response has `imageFetchFailed`, and
  `content/ai-analysis.js` asks `content/image-capture.js` for the image from
  the page: a content-script `fetch()` (same-origin requests carry the page's
  cookies), then a PNG copy of the loaded `<img>` through a canvas (scaled to
  at most 2048 px; a cross-origin image without CORS taints the canvas and is
  reported as such). The result goes back as a base64 data URL
  (`imageData`). Each failed step is logged with the URL, the context
  (background or content script), and the reason, and the final error names
  all of them. `blob:` URLs skip the background fetch.
- The ComfyUI address is `COMFYUI_BASE_URL` (`http://127.0.0.1:8188`) in
  `scripts/shared/constants.js`. Changing its host or port requires matching
  changes to `host_permissions` in `manifest.json`.
- Storage keys, message action names, and default values are defined once in
  `scripts/shared/constants.js`. All storage keys start with `lazymod_`.
- Focus Mode (`ui/focus-mode.js`) is an overlay (`#lm-focus-root`) in the
  same Shadow DOM, styled by `styles/focus-mode.css`. The theme rules are
  scoped to `#lazymod-window`, so the controller copies the computed `--lm-*`
  theme variables onto the overlay whenever the theme changes. Panels receive
  an `api` object from the controller instead of importing it. Menus and
  dialogs register on a dismiss stack, which the close shortcut empties
  before it exits. While Focus Mode is open, page scrolling is locked, and
  keys typed inside the overlay do not reach the page's bubble-phase handlers.
- Focus Mode stores `lazymod_focus_settings` (toggle and close shortcuts,
  `strictCapture`), `lazymod_focus_layout` (the layout JSON, validated by
  `shared/focus-layout.js`), and `lazymod_focus_prefs` (live sync, tag view,
  image zoom, and `scale`: `"window"` to follow Window scale, or a number from
  0.75 to 1.5). With `strictCapture` off, shortcuts are handled by a
  bubble-phase `document` listener that skips events the page already
  handled; with it on, by a capture-phase `window` listener that stops the
  event. Page listeners registered on `window` in the capture phase before
  QuickTag loaded still run first. Shortcuts act only on `keydown` and ignore
  auto-repeat (`event.repeat`): opening Focus Mode moves focus into the
  overlay, so the `keyup` of the same press arrives there and must not toggle
  again.
- Default shortcuts (`shared/constants.js`): Focus Mode `Ctrl+Shift+F`, close
  `Esc`, ghost mode `Ctrl+Shift+L`. Defaults must not clash with browser or
  OS shortcuts in Chrome or Firefox on Windows, Linux, or macOS (macOS
  browsers use Command, so Control combinations are free there; Alt/Option
  letters type characters or open menus). Version 1 defaults (`Alt+A`,
  `Ctrl+Shift+G`) are in `LEGACY_DEFAULT_SHORTCUTS`. At startup,
  `content/shortcut-defaults.js` calls `migrateShortcutDefaults`
  (`shared/shortcuts.js`) once per `SHORTCUT_DEFAULTS_VERSION`, saved in
  `lazymod_shortcut_defaults_version`: a saved shortcut equal to an old
  default moves to the new default; any other saved shortcut is kept, and
  so is a shortcut chosen after the upgrade. Changing a default later means
  adding the old value to `LEGACY_DEFAULT_SHORTCUTS` and raising the version.
- **Site profiles** (`content/site-profiles.js`, matching in
  `shared/site-configs.js`). Profiles are checked in their saved order and the
  first matching pattern wins; `.*` is only the fallback and is always listed
  last (`orderSiteConfigs`). A profile with an invalid pattern never matches
  (`profileMatchesUrl`) instead of stopping detection, and backups with
  invalid patterns are rejected. **Add profile for** (`#lm-add-profile-scope`
  and `#lm-add-current-site`) offers the scopes from `buildProfileScopes(url)`,
  broadest first, each with a generated key and pattern (any scheme, exactly
  this host and port):

  | Scope | Key | Pattern after the host |
  | --- | --- | --- |
  | `site` (Whole site) | `host` | `(?:[/?#]\|$)` |
  | `section` | `host/posts/*` | `/posts(?:[/?#]\|$)` |
  | `similar` (Pages like this; only when a segment looks like an ID: digits, 8+ hex, UUID) | `host/posts/:id/edit` | `/posts/[^/?#]+/edit/?(?:[?#]\|$)` |
  | `page` (This page only; query and hash ignored) | `host/posts/123/edit` | `/posts\/123\/edit/?(?:[?#]\|$)` |

  Scopes whose key already exists are listed as "(saved)" or "(in use)" and
  disabled; the first free scope is selected. `addProfileForCurrentPage(scope)`
  copies the selectors, XPath mode, separator, and sampling interval of the
  profile used on the page so far. `placeSiteProfile` inserts it before the
  first profile that matches the page and is not more specific, else before
  `.*`. Specificity (`patternSpecificity`) is the number of literal
  characters a pattern requires (escapes count; classes and optional
  characters do not), plus 0.5 for patterns ending at the path
  (`/?(?:[?#]|$)`): page > similar > section > site for generated patterns,
  and a reasonable estimate for hand-written ones. It is used only for
  placement; detection always follows the saved order, which users can change
  in **Edit profiles**. After adding, the active profile is detected from the
  new order (a narrower existing profile can still win; the status says so).
  The summary's **Also matches** row lists the other matching profiles in
  order (`getMatchingProfileKeys`). Pages without a host get no scopes. The
  active profile is kept while it still matches the URL
  (`resolveActiveSiteKey`), so storage echoes and the 1.5 s page watcher
  cannot switch away from a profile the user just added.
  `saveActiveProfileFields()` saves picks and the tag separator into the
  active profile; on the `.*` fallback it creates the Whole site profile
  first (and refuses when a profile with that key exists but no longer
  matches, instead of overwriting its pattern).
- **Tag separator** (`tagSeparator` in a site profile, default a space;
  `shared/tags.js` `splitTagText` / `joinTags`). `page.js` reads and writes
  the tag field with it; whitespace separators split on any whitespace, other
  separators on their non-space part. Focus Mode's Copy, Raw text, and input
  parsing use it too.
- **AI suggestions** (`content/ai-analysis.js`, no DOM) hold the analysis
  state (`idle`, `busy`, `done`, `error`), request, and results;
  `aiSuggestionsChanged` updates both palettes. The **AI** button sits in the
  palette controls and shows `aria-busy` and a spinner while running. Its
  results are a virtual "AI" group placed first in the group tabs (category
  "Suggestions") once an analysis has run; selecting it is view state in each
  palette, never written to `lazymod_global_palettes`, so it cannot clash
  with a pack group named "AI". The thresholds are set in Settings
  (`ui/ai-settings.js`) and modeled in `shared/ai-thresholds.js`: the WD14
  node has two tag groups with their own input, `general` (`threshold`) and
  `character` (`character_threshold`), and returns only the tags above them
  (no scores or groups), so each request carries `thresholds: { general,
  character }`, resolved from the Default threshold (`lazymod_ai_threshold`,
  the single value of earlier versions) and the per-group values
  (`lazymod_ai_group_thresholds`; a missing group uses Default; while the key
  is not saved, `DEFAULT_AI_GROUP_THRESHOLDS` = `{ character: 0.85 }`, the
  node default QuickTag used before). The background script
  (`background/comfyui.js`) rejects requests without a 0–1 value for every
  group and maps them onto the node inputs. A run fixes its thresholds when
  it starts (`beginAnalysisRun`), so all frames of a video use the same
  values; re-analysis starts a new run with the current ones. Score lists
  (`{ tag: score }`, no group) are filtered locally by Default. Values are
  `AI_THRESHOLD_RANGE` (0.10–0.95, two decimals); invalid saved values fall
  back to Default, and the backup import validates the group object
  (`isValidGroupThresholds`). Every analysis is a run (`beginAnalysisRun`): a
  newer run, Stop, or hiding the tagger makes the older run's answers be
  ignored. A tag can carry a detail (`getSuggestionDetail`), shown as the chip
  tooltip.
- **Video analysis.** The analysis target (`page.js` `getAnalysisTarget()`)
  is the profile's video (`videoSelector`; `.*` defaults to `video`, an empty
  selector turns video off) when that selector is set explicitly (not the
  default `video`), when there is no image, or when the video's rendered area
  is at least the image's; otherwise the image. `content/media-analysis.js`
  starts or stops the matching analysis from the AI buttons.
  `content/video-analysis.js` holds the frames
  (`{id, time, imageData, thumbnail, manual, status, tags, error, selected}`)
  and emits `videoFramesChanged`. `startVideoAnalysis` opens a sampling
  source (`video-frames.js` `openSamplingSource`): a hidden `<video>` copy of
  an `http(s)`/`data:` source, so page playback is untouched; for `srcObject`,
  `blob:` (MediaSource), or a copy that fails to load, the page video itself,
  whose time and play state are restored on close. `shared/video-sampling.js`
  `planSampleTimes` places frames in the middle of each interval, at most
  `VIDEO_SAMPLING.maxFrames` (40, the interval widens for longer videos);
  live or unseekable videos get one frame at the current time. Each frame is
  seeked (10 s timeout), drawn to a canvas (JPEG, longest side at most
  1280 px, plus a 160 px thumbnail), and sent to ComfyUI as `imageData`, one
  request at a time. `aggregateFrameTags` combines the tags (most frames
  first), with "In N of M frames" as the detail. A tainted canvas
  (`SecurityError`, cross-origin video without CORS) retries once with a
  `crossOrigin="anonymous"` copy; unreadable, unseekable, or unloaded frames
  are skipped and noted. The run stops on an unreachable ComfyUI
  (`comfyUnavailable` in the background response), a runtime error, or two
  failed frames in a row. The interval is `lazymod_video_sample_interval`
  (seconds, 1 to 3600, default 10; `ui/video-settings.js`), overridden by a
  profile's `videoSampleInterval`.
- **Focus Mode preview** (`ui/focus-image.js`). Image, video, and a
  selected video frame share one viewport and one pan/zoom model
  (`ui/zoom-view.js`): the media element is absolutely positioned and sized
  from a scale; Fit (the whole media in the viewport, scaled down or up to
  at most 8×) or 1:1 is the `imageZoom` pref; the
  wheel zooms around the pointer, dragging pans (clamped), and the zoom
  label or a double-click resets. The panel hands the video view a `stage`
  (`show(media, width, height)`, `setSize`, `setMessage`); media shown
  before stay attached but hidden.
- **Focus Mode video view** (`ui/focus-video.js`), used when the analysis
  target is a video. The video is a separate `<video>` (no native controls,
  which would not follow zoom) with the same source or `srcObject` stream.
  When it cannot play there (MediaSource `blob:` source, or a copy blocked
  by the page's CSP or server), a canvas mirrors the page's player, drawn
  each animation frame while it plays and on its media events, and the
  controls drive the page's player; a short note in the panel header (its
  tooltip has the reason) says so. Controls: Play/Pause, Stop (pause, back
  to 0 when the duration is known), seek bar, mute, previous/next sampled
  frame, 1/30 s steps, Capture frame (`captureFrame`, analyzed right away),
  and Analyze video / Stop analysis. Clicking a frame in the strip switches
  to the Frame view: its JPEG is decoded with `createImageBitmap` from a
  Blob (a `data:` `<img>` would fall under the page's img-src CSP) onto a
  canvas at the captured size, and the video is paused at that time. The
  header's Video / Frame switch goes back and forth (the Frame button keeps
  the last frame); in the Frame view, previous/next show the neighboring
  frame, and Play, steps, and the seek bar return to the video. Removing the
  shown frame returns to the video. Selected frames can be analyzed again
  (`analyzeFrames`) or removed (`removeFrames`, recombined without a
  request). Playback pauses and the mirror stops when Focus Mode closes.
- **Quick tag actions.** `background/context-menus.js` creates two top-level
  items for the `selection` context, **Add to my palette**
  (`lazymod-quick-add`) and **Blacklist tag** (`lazymod-blacklist-tag`), on
  install and on startup (`removeAll` first; menus persist differently per
  browser). Browsers show several items of one extension under its name;
  QuickTag adds no submenu of its own. A click is sent to the tab's top frame
  (`MESSAGE_ACTIONS.tagAction`); `content/tag-actions.js` reads the page's own
  selection when it equals `selectionText` (which has line breaks collapsed
  in some browsers), splits it with `splitSelectionTags` (lines and commas,
  then the site profile's separator), saves through
  `shared/tag-action-storage.js`, and answers `{ handled: true }`. Without an
  answer (no content script on that page), the background saves with the
  default separator and logs the result. **Add to my palette** reads
  `lazymod_global_palettes`, adds tags not yet anywhere in the active pack to
  group `Inbox` › category `Quick add` (`QUICK_ADD_GROUP`,
  `QUICK_ADD_CATEGORY`; the group is appended last when missing), and creates
  a "My tags" pack when there is none. **Blacklist tag** appends to
  `lazymod_global_ai_blacklist`. At most `MAX_ACTION_TAGS` (100) tags per
  action. Open tabs update through their storage listeners (palettes, AI
  suggestions via `blacklistChanged`). Right-click on a tag chip
  (`ui/chips.js`) opens `ui/chip-menu.js`, QuickTag's own menu at the pointer
  (the native menu is suppressed): **Blacklist tag** calls `blacklistTags`
  (disabled as "Already blacklisted" for listed tags), and **Add to my
  palette** calls `quickAddTags` (only for tags not in the active pack). It is
  appended last in the shadow root (above Focus Mode), clamped to the
  viewport, and closes on a choice, outside pointerdown or right-click,
  Escape, scroll, wheel outside, resize, window blur, or `extensionHidden`.
  While it is open `state.chipMenuOpen` is set, so Focus Mode's Escape
  shortcut leaves Focus Mode open. Each result is emitted as
  `tagActionDone` and shown by `ui/toast.js`, a fixed toast in the shadow root
  outside the tagger window (moved last on every message, so it is above
  Focus Mode); it is not visible while QuickTag is hidden on all pages.
- **Palettes** in the tagger and Focus Mode share one structure: group tabs,
  category sub-tabs, or Flat view (category labels with all tags of the
  group; Focus Mode saves it as the `paletteFlat` pref), and **+ All** on the
  visible tags. Focus Mode palette chips add or remove tags (no muting; mute
  on the badges). In the tagger, the Tagging view is a flex column and the
  chips take the free height (`#lm-user-chips` `flex: 1 1 0`).
- **Palette search** (`ui/palette-search.js`, one `createPaletteSearch()`
  per palette): the query, the highlighted result, and the keys are shared
  by the tagger and Focus Mode. Results come from `searchActivePack`
  (`fuzzy-search.js`: best 60, lower score first, ties A–Z); a query that
  `formatTag` empties (only spaces) is no search. In the search field ↑/↓
  move the highlight (wrapping), Enter adds the highlighted tag, and Escape
  clears a non-empty search. Type-to-search builds the query from printable
  keys outside editable fields (Backspace deletes; the buffer restarts after
  1 s). Each palette supplies the rest: the tagger adds with `addTagToMain`,
  listens on `document` (capture) and is off while Focus Mode is open, and
  also swallows Escape in its empty search field. Focus Mode adds with
  `addTags` (a muted tag becomes active), listens on the overlay root before
  Focus Mode's key isolation (a used key, such as Escape clearing the
  search, never reaches the close shortcut) and on `document` (capture) for
  keys that land outside the overlay while it is open (focus falls out when a
  clicked badge is redrawn; with strict capture the shortcut still goes
  first), lets Escape in an empty search
  close Focus Mode, and leaves alone a bare-key close shortcut
  (`api.isCloseShortcut`), Space on a focused button or video, the open chip
  menu, and a palette hidden by the layout. The AI button clears the search
  in both.
- **Title bar drag** (`initDragging` in `ui/window-controls.js`): pointer
  events; presses on controls (checked along the event path, so a button's
  icon counts) never drag; a drag starts after 4 px; positions come from the
  window's CSS `left`/`top` (its bounding box is offset by `transform:
  scale()` with `transform-origin: top right`); pointer capture, and ending
  on `pointercancel`, lost capture, or a move with no button pressed.
- **Window layout.** The tagger window is a flex column: the title bar and
  the tab strip (`#lm-main-tabs`) are `flex: 0 0 auto` and never shrink (the
  strip's `overflow-x: auto` would otherwise let it collapse to its padding in
  a short window); the active view (`#lm-view-main`, `#lm-view-sites`,
  `#lm-view-assets`) is the scroll area (`flex: 1 1 auto; min-height: 0;
  overflow-y: auto`). The body's flex layout uses a class selector so the
  collapse rules (`display: none`) still win.
- **Order in storage.** Chrome's `storage.local` returns object keys sorted
  alphabetically (Firefox keeps insertion order), which reordered groups,
  categories, and packs after the first save. Palette data is written with
  `encodePaletteData()` (adds `packOrder`, and `groupOrder` / `categoryOrder`
  per pack) and read with `decodePaletteData()` (`shared/palette.js`). Site
  profiles, which are matched in order, store their key order in
  `lazymod_site_profile_order`. Integer-like keys (e.g. a group named "2024")
  still sort first: JavaScript orders them before other keys.
- **Focus Mode image** (`ui/focus-image.js`): one pan/zoom model for Fit and
  1:1. The image is absolutely positioned and sized from a scale and offset;
  the wheel zooms around the pointer (handled only inside the image area,
  `passive: false`), dragging pans (pointer capture), and the offset is
  clamped so the image stays in view. Fit, 1:1, double-click, and the zoom
  label reset the view; a `ResizeObserver` refits when the panel changes size.
  The background is a soft gradient instead of a checkerboard.
- **Reduce visual effects** (`ui/visual-effects.js`, `lazymod_reduced_effects`)
  toggles `lm-reduced-effects` on the shadow host; `:host(.lm-reduced-effects)`
  rules in `tagger.css` and `focus-mode.css` cover every element in the shadow
  root, including theme styles.
- **Undo** after an uninstall is offered for `UNDO_TIMEOUT_MS` (5 s,
  `content/pack-manager.js`) in the pack switcher notice and on Assets cards.
- **Focus Mode scale** is CSS `zoom` on `#lm-focus-root`, so text,
  controls, and gaps scale together while the overlay still fills the
  viewport (Firefox supports `zoom` since version 126). The tagger window's
  own scale stays a `transform`. Focus Mode follows the Window scale slider
  live; only the `scale` pref is adopted from storage changes, so an echo of
  this tab's own earlier write can never undo a newer view change.
- **Customize** (`ui/focus-layout-editor.js`) uses pure preset transforms in
  `shared/focus-layout.js`: `swapPanels` swaps two panel names in `areas`
  (both stay rectangles), `neighborPanel` finds the panel to swap with in a
  direction, and `resizePanel` multiplies or divides the `fr` factors of the
  tracks a panel spans by 1.25 (clamped to 0.25–8; `minmax()` minimums are
  kept). Tracks without `fr`, `repeat()` lists, and panels spanning every
  track cannot be resized, and their buttons are disabled. Edits are saved to
  the active preset; `addPresetCopy` saves a named copy with a unique id.
  `Esc` leaves Customize before it exits Focus Mode (dismiss stack).
  `removePreset` deletes a user-saved preset (two clicks on **Delete
  layout**); built-in presets (`BUILT_IN_PRESET_IDS`) and the last preset are
  kept, and an active deleted preset falls back to `default`.
- **Focus Mode notices** (`setStatus`) are a toast on `#lm-focus-root`
  (absolute, `pointer-events: none`), so a message never resizes the top bar
  or moves panels; errors stay 8 seconds, other messages 3.5 seconds.
- The Focus Mode tag model (`content/focus-tags.js`) keeps muted tags in
  memory only. The page's tag field always holds the active tags in list
  order; with live sync on, changes are written immediately and page edits
  are merged back through `tagsChanged`.
- Muting must not move the Focus Mode layout (`ui/focus-topbar.js`): the
  count always reads "N active · M muted" with tabular digits, and
  "Unapplied changes" is laid out whenever **Apply to page** is shown and
  only hidden with `visibility` (`.is-clean`) while nothing is dirty. Palette
  chips and badges keep their size in every state.
- **Assets (File Hub).** The catalogue (`GET api/v1/packages?app=quicktag`)
  is requested only when the Assets tab is first opened or **Refresh** is
  selected, never at page load. All File Hub requests run in the background
  script (`background/file-hub.js`): the download endpoints send no CORS
  headers, and Chrome applies the page's CORS rules to content-script
  requests. The `<all_urls>` host permission covers the hub and GitHub
  release downloads, so the manifest needs no extra entry.
  - The content script sends only a package id; the background script looks
    up the download address, size, and checksum in the catalogue it fetched
    itself (cached for two minutes).
  - Downloads try `api/download/:assetId` when the catalogue provides an
    `assetId` (the hub endpoint takes the GitHub release asset id, not the
    package `id`), then `downloadUrl`. Only `https` addresses are accepted,
    including after redirects.
  - The file must be at most 2 MB (checked while streaming), match `sha256`
    when the catalogue provides one (otherwise `fileSize`), be UTF-8 JSON
    without `__proto__`, `constructor`, or `prototype` keys at any depth, and
    have an explicit `groups` object in the tag pack format, within size
    limits. Checks live in `shared/file-hub.js`.
  - Host access: before downloading, the background checks the origins in
    `hubPermissionOrigins()` (the hub, the `downloadUrl` host, and GitHub's
    release-asset hosts). Firefox lets users withhold MV3 host permissions;
    if any is missing, the background opens `pages/permissions.html` in a
    popup window (content scripts cannot use `chrome.permissions`, and
    `permissions.request()` needs a user gesture in an extension page). Its
    **Allow access** click calls `permissions.request()` first thing, then
    sends `file_hub_permission_result` to the background, which forwards it
    to the tab; the Assets card retries the install or preview, or explains
    the manual steps. The page accepts only https origins (http on loopback)
    validated by `isValidPermissionOrigin()`. Origins are within the declared
    `<all_urls>` host permission, so the manifest is unchanged.
  - Installs are stored as normal packs (`hub-<package id>`) in
    `lazymod_global_palettes` and recorded in `lazymod_hub_packages`
    (`{ [package id]: { packId, version, sha256, name, installedAt } }`). A
    record whose pack was deleted counts as not installed. Update replaces
    the pack after a second confirmation click.
  - Only `json` packages for `targetApp: "quicktag"` can be installed; other
    file types are listed as not supported.
  - **Preview** uses the same background download and validation as an
    install, but saves nothing; the card shows `summarizePack()` (groups,
    categories, tag counts, the first tags per category). Previews are cached
    per package version.
  - **Show in Hub** links to `hubPackageUrl()`: the catalogue's `pageUrl`
    when set, otherwise the package deep link `index.html?package=<id>`
    (only a package without an id falls back to the hub list filtered to
    QuickTag and its category).
- **Pack switcher** (`ui/pack-browser.js`). The Tagging view's pack selector
  is a button (`#lm-pack-switcher`) that opens a dropdown panel, not a native
  `<select>`: browsers close a native select popup whenever an ancestor
  scrolls (a wheel over the select scrolls `#lazymod-body`). The panel
  closes on a pack choice, `Escape`, the
  switcher button, or a `pointerdown` outside it; the outside check uses
  `composedPath()` because document listeners see shadow-DOM clicks
  retargeted to the host. The list is rendered while closed too, so the label
  and list follow every palette change. The list scrolls natively, with no
  wheel handling or ghost effects (`overscroll-behavior: contain` keeps it
  from scrolling the tagger). Focus Mode's palette keeps a native
  `<select>`; nothing around it scrolls.
- **Uninstall and pack search** (`content/pack-manager.js`, shown by
  `ui/pack-browser.js` and the Assets cards). `palettes.removePack` deletes a
  pack and, if it was active, activates its neighbor (next, else previous,
  else none); it returns what `restorePack` needs to put the pack back at the
  same position. Uninstall also removes the pack's `lazymod_hub_packages`
  record, and Undo restores both. Uninstall acts immediately; Undo is offered
  for 5 seconds (`UNDO_TIMEOUT_MS`) instead of a blocking confirmation. It is the only way to
  remove a pack: the palette header's **Uninstall** (formerly a Delete
  button with `confirm()`) runs the same flow on the selected pack, and its
  Undo appears in `#lm-pack-notice` under the switcher, visible whether the
  list is open or not. Views learn about changes
  through `paletteChanged` (sources `packs` and `assets`) and storage change
  events. Search matches case-insensitive substrings against a per-pack index
  cached by pack object (a `WeakMap`), and never modifies packs.
- **Ghost scroll** (`ui/pack-ghost-scroll.js`). A mouse wheel over a pack
  selector opens a floating pack "reel" centered on it, with the active
  pack's row on the selector; hovering alone does nothing, and the selector's
  own list stays closed. One core serves both selectors through
  `attachGhostScroll({ trigger, list, isBlocked, onOpen, onClose })`, and only
  one reel is open at a time: the tagger's pack switcher (reel
  `#lm-pack-ghost-list`, a direct child of the tagger window; blocked while
  the dropdown is open) and the Focus Mode pack `<select>` (reel
  `#lm-focus-ghost-list`, created by `focus-palette.js` as a child of
  `#lm-focus-root`, `z-index` above the panels; registered with
  `api.pushDismissable` while open, so `Escape` closes it before Focus Mode).
  Being direct children of their positioned containers keeps scrolling views
  from clipping them. The containers scale differently (the window with
  `transform: scale()`, Focus Mode with CSS `zoom`), so the reel measures the
  container's scale and origin by placing itself as a 100 px probe, then
  positions itself in the container's CSS pixels, kept inside the container
  and the viewport. Spacer elements above and below the packs are sized so
  pack i sits on the switcher's row at `scrollTop = i × row height`, which
  lets the first and last pack reach it too; for that, the reel has no
  vertical padding or top/bottom border. Each wheel step moves a target index
  by exactly one pack, clamped at both ends: a mouse notch (a line/page
  delta, or one pixel delta of at least 50 px) is one step whatever its size;
  smaller pixel deltas (touchpads) add up to 40 px, step at most once per
  90 ms, and start over on a change of direction. `scrollTo` slides there smoothly (instantly with
  Reduce visual effects or reduced motion), so packs pass under the still
  pointer. Wheel input is handled with `preventDefault` only while ghost
  scroll is on and the dropdown is closed, so the tagger body never scrolls
  under it. The pack under the pointer gets `is-hovered` from
  `elementFromPoint` on pointer moves and every scroll frame, because
  `:hover` does not follow content scrolling under a still pointer; the
  highlighted pack is raised slightly (`scale(1.05)`, `z-index: 1`, an opaque
  background over its neighbors; the reel's side padding leaves room for it
  inside the borders). Styling: borders on the left and right only, and a `mask-image` (with
  `-webkit-mask-image`) gradient fades the background and packs out at the
  top and bottom; a click selects it (`paletteChanged`, source
  `ghost-scroll`). Leaving the list and the switcher, or 2 s without wheel or
  pointer movement, fades it out (`is-closing`: opacity, 150 ms ease-out); a
  choice, `Escape`, a `pointerdown` outside, opening the dropdown, hiding the
  extension, or turning the setting off close it at once. Setting:
  **Settings › Window & controls › Ghost scroll on the pack selector**
  (`lazymod_ghost_scroll`, on unless `false`), applied immediately and in
  every tab through storage change events; when it is off, wheel events over
  the switcher are left alone.

## Browser loading notes

| Part | Chrome (unpacked) | Firefox (temporary add-on) |
| --- | --- | --- |
| Background | `background.service_worker` with `"type": "module"` (module service worker; `background.scripts` is ignored) | `background.scripts` with `"type": "module"` (event page; `service_worker` is ignored) |
| Content script | `scripts/content.js` runs `import(chrome.runtime.getURL("scripts/content/main.js"))`; imported modules run in the content script's isolated world | Same; supported since Firefox 89 |
| Popup and editor | `<script type="module">` | Same |

- Every module that the content script imports must be listed in
  `web_accessible_resources` (`scripts/content/*`, `scripts/content/ui/*`,
  `scripts/shared/*`). The entry uses `"matches": ["<all_urls>"]` because the
  tagger runs on every page. A new module subfolder must be added explicitly;
  a `*` is not relied on to match nested folders.
- `use_dynamic_url` is not set; loading was verified without it. It is a
  Chrome-only option that limits fingerprinting through the fixed extension
  ID, and enabling it would need a separate test in Chrome. Firefox already
  uses a random per-install UUID. Like the stylesheets and template that were
  already web-accessible, the module files let a page detect that QuickTag is
  installed in Chrome.
- Page CSPs do not block module loading or the extension's `fetch()` calls
  for packaged files in either browser. Firefox does apply a strict page CSP
  to inline styles that the content script adds to the page's DOM, including
  its Shadow DOM:
  - `pages/popup.html` must not contain `style="…"` attributes
    (`style-src-attr`). Use rules in `styles/tagger.css`, or set
    `element.style` from script (CSSOM is not blocked).
  - A `<style>` element must already contain its CSS when it is inserted
    (`style-src-elem`); `ui/theme.js` creates a new, filled element for each
    theme change.
- `content_security_policy.extension_pages` is set to
  `script-src 'self'; object-src 'self'` (Chrome's MV3 default). Firefox's own
  MV3 default adds `upgrade-insecure-requests`, which turned the background
  script's `fetch()` of `http://` page images into `https://` requests; on
  hosts without HTTPS they failed with "NetworkError when attempting to fetch
  resource". (Loopback addresses such as the ComfyUI server were never
  upgraded.)
- For a missing packaged file, Chrome rejects `fetch()`, while Firefox
  resolves it and rejects while the body is read (`AbortError`). Handle both
  when fetching optional files.
- The editor's `builtin-import` pack ID and its `data/import.json` fallback
  are kept for palettes saved by early versions. The file is no longer
  bundled, so opening that ID without a saved override shows a clear error.
- On first initialization, the content script saves the palette state
  (including the default packs and `defaultPacksLoaded`) so the editor page
  can open default packs immediately.

## Releases and update metadata

`manifest.json` `version` stays at the last released version during
development; the next version is listed as `[x.y.z] - Unreleased` in
`CHANGELOG.md`. To release: bump `version` in `manifest.json`, date the
changelog entry, publish the GitHub release, and only then update `version`
in the Gist's `update.json`. If the Gist is updated first, installed copies
show a "NEW" badge that links to a release that does not exist yet.

Firefox self-distributed updates: `browser_specific_settings.gecko` sets the
add-on `id` (`quicktag@lazymod.app`) and `update_url`, which points to
`firefox-updates.json` in the same Gist (HTTPS). Firefox reads it only for a
signed `.xpi` installed outside addons.mozilla.org (a temporary add-on from
`about:debugging` ignores it). The file uses Firefox's update manifest format;
`docs/firefox-updates.example.json` is a template. When releasing, attach the
signed `.xpi` to the GitHub release, then add the version and its
`update_link` (HTTPS) to `firefox-updates.json` together with `update.json`.
Keep the `id` stable: Firefox treats a new id as a different add-on.

## Validation

Check JavaScript syntax after changing scripts (Node.js 22 or later detects ES
module syntax automatically):

```powershell
Get-ChildItem scripts -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }
```

Validate `manifest.json` as JSON, then run the automated browser tests in
installed Chrome and Firefox, one after the other (see
`tools/browser-tests/README.md`):

```powershell
node tools/browser-tests/chrome.mjs
node tools/browser-tests/firefox.mjs
```

They cover loading, the strict-CSP page, the tagger, Focus Mode, the Assets
tab (against a local mock File Hub), the pack switcher (real mouse and wheel
input, search, native dropdown scrolling, wheel ghost scroll and its setting,
uninstall and undo), the background script, the popup, and
the editor, and AI analysis against a local mock ComfyUI (including images
that need the page fallback and an `http://` image on a non-loopback host),
and video analysis (a WebM generated in the browser: the picker and interval
setting, automatic sampling, Stop, the Focus Mode video view (Play/Stop, frame
steps, the Video / Frame switch, Fit / 1:1 / wheel zoom, capture, removal),
CORS and non-CORS cross-origin videos, a live stream, and a MediaSource
stream shown through the mirrored page player), and quick tag actions
(the context menu items exist; their messages add to Inbox › Quick add and
the AI blacklist with duplicate and empty-selection results and a toast;
the chip menu on AI chips in the tagger and Focus Mode: its items, focus,
closing on Escape, outside click, and scroll, and both actions).
Then load the repository root in each target browser for the manual checks
listed in that README. Analysis with a real WD14 model still requires a
running ComfyUI instance with the WD14 node installed.

## Documentation maintenance

Keep `README.md`, `PROJECT.md`, and `CHANGELOG.md` in English. Update
`PROJECT.md` and `CHANGELOG.md` in the same change when project features,
architecture, configuration, or file structure changes. Describe the current
implementation and omit cosmetic changes that do not affect use or maintenance.

### About and Docs pages (user-facing)

- **About stays high-level:** what QuickTag is, who it is for, a few
  highlights, the version, and links to Docs. No release notes, setup guides,
  or feature details there.
- **Docs is the user guide.** Whenever a user-facing feature or a common
  workflow changes, update `scripts/docs/sections.js` in the same change:
  the section where people would look for it (mark new things with
  `since: "x.y.z"`), a **Troubleshooting** question for problems users are
  likely to hit, and the **What's New** entry (`RELEASES`, newest first) for
  the version being developed.
- **Plain, non-technical language:** say what to click and what happens. No
  file, module, storage, or API names; use the labels users see in the
  interface. The browser tests reject a few internal terms in Docs text.
- Keep section ids stable; About and the Troubleshooting deep links use them.
- **Support email** (`techfox.support@proton.me`) is shown only on the About
  page ("Need a hand?"), never in the Docs or `README.md`; the browser tests
  check all three.
- **Version badge:** don't bump `manifest.json` to change it. While
  `RELEASES[0]` (What's New) is ahead of the manifest, both badges show it
  with its label ("In development"); after the release bump they show the
  installed version again. The About check also requires the manifest, the
  newest What's New entry, and the top CHANGELOG entry to agree: "Unreleased"
  with "In development" during development, a date and a month label once
  released.
- **Demo clips and the About preview** are recorded, never hand-edited:
  `node tools/docs-media/capture.mjs` (or one name: `dock-preview`,
  `palette-search`, `focus-mode`, `ghost-mode`) loads a temporary copy of the
  extension into headless Chrome, scripts the feature on a local demo page,
  records it with the DevTools screencast (a pointer and click ripples are
  drawn in), and encodes it in the browser (canvas + `MediaRecorder`, VP9
  WebM; no ffmpeg). It writes only `assets/about/` and `assets/docs/`. Keep a
  clip short (under ~15 s) and small (well under 1 MB). A new clip is a
  function in `capture.mjs`, an entry in `DOC_DEMOS` with its size, and a
  `{ demo, caption, blocks }` block in `sections.js`; recapture after visible
  UI changes.
- **Media playback** (`render.js`): only names in `DOC_DEMOS`, only from
  `assets/docs/`; `muted`, `loop`, `playsinline`, `preload="metadata"`, no
  picture-in-picture or casting. A clip plays only while at least a third
  of it is on screen (one `IntersectionObserver`) and pauses otherwise. With
  `prefers-reduced-motion: reduce` it stays on its poster with play controls,
  and the page follows changes to that setting live. A clip that fails to
  load keeps its poster without controls.
