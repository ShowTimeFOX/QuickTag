## [2.0.0] - 2026-12-13

### Added

- Firefox automatic updates for a signed `.xpi` installed from a GitHub
  release: `browser_specific_settings.gecko.update_url` points to
  `firefox-updates.json` in the update Gist (HTTPS, Firefox update manifest
  format; template in `docs/firefox-updates.example.json`). The add-on id
  stays `quicktag@lazymod.app`.
- AI confidence thresholds per tag group (**Settings › AI suggestions ›
  Confidence thresholds**): **Default**, plus **General** and **Character**,
  the two tag groups of the WD14 tagger, each sent to its own tagger input.
  A group left empty uses Default (its placeholder shows the value); the line
  under the fields shows what the next analysis uses. Image analysis, every
  video frame, and re-analysis use them, so the tagger and Focus Mode show
  the same suggestions. The single threshold saved before becomes Default,
  and Character starts at 0.85, the tagger's own default that QuickTag used
  for characters until now, so results stay the same after updating. Values
  are 0.10 to 0.95; out-of-range input is put back, and invalid saved values
  fall back to Default. Configuration backups include the group values
  (`lazymod_ai_group_thresholds`, validated on import).
- Editor: **Revert** discards unsaved changes and goes back to the last
  saved version (a second click on "Discard changes?" confirms; Escape or a
  few seconds without clicking cancels). It is available only while there
  are unsaved changes, in every editor mode.
- Palette editor: **Save as new palette** checks the JSON (or easyJson) and
  saves it as a new pack with a new ID and a name no other pack uses
  ("<name> (copy)", "(copy 2)", ...). The original pack is not changed. The
  new pack becomes the tagger's active pack, and the editor goes on editing
  it.
- Browser context menu on selected text (new `contextMenus` permission):
  **Add to my palette** adds the selected tags to the **Inbox › Quick add**
  category of the active pack (the Inbox group is created last in the pack
  when missing; a "My tags" pack is created when there is none), skipping
  tags already in the pack. **Blacklist tag** adds them to the AI blacklist,
  and open tabs drop them from the AI suggestions right away. Lines and
  commas separate tags, and the site profile's tag separator applies within
  them, like in the tag field. At most 100 tags per action. A toast on the
  page reports what was added, what was already there, and empty selections.
- Right-click a tag chip (palette or AI suggestions, in the tagger and in
  Focus Mode) to open QuickTag's own menu at the pointer instead of the
  browser's: **Blacklist tag** (shown as "Already blacklisted" when it is)
  and, for tags not in the active pack, **Add to my palette**, with the same
  toast. The menu closes on a choice, an outside click, Escape, scroll,
  resize, or when the window loses focus; in Focus Mode, Escape closes only
  the menu.

- Video support for AI analysis. **Settings › Current page profile** has a
  **Video** element picker (`videoSelector` in the profile, `video` on `.*`;
  empty turns video detection off for that profile). The picker finds a video
  under overlays. The AI button analyzes the profile's video when its selector
  is set explicitly, when the page has no image, or when the video is at least
  as large as the image.
- Automatic frame sampling: AI analysis of a video captures one frame every
  N seconds (**Settings › AI suggestions › Video frame sampling**, 1 s to
  60 min, default 10 s, saved as `lazymod_video_sample_interval`; a profile
  can override it with `videoSampleInterval`). At most 40 frames per run; the
  interval widens for longer videos. Frames come from a hidden copy of the
  video, so page playback is not touched (when a copy cannot load, the page
  video is used and its time and play state are restored). Frames are sent to
  ComfyUI one at a time, and the tags are combined: a tag's tooltip says in
  how many frames it was found. The AI button becomes **Stop** during a run
  and keeps the frames analyzed so far. Live streams and videos that cannot
  seek analyze the current frame only; frames that cannot be read
  (cross-origin video without CORS) or seeked are skipped with a note, and the
  run stops when ComfyUI is unreachable or two frames fail in a row.
- Focus Mode video view: when the analysis target is a video, the preview
  shows the video with **Play**/**Pause**, **Stop** (back to the start), a
  seek bar, mute, previous/next sampled frame, one-frame steps,
  **Capture frame** (adds the current frame and analyzes it), and
  **Analyze video** / **Stop analysis**. A strip shows the sampled frames
  with their status; click a frame to show it as an image in the preview
  (the header's **Video** / **Frame** switch goes back and forth), select
  frames to **Analyze selected** again or **Remove selected** (the tags are
  recombined without a new request). **Fit**, **1:1**, wheel zoom, and drag
  work on the video and on a frame like on images. A video that cannot play
  in Focus Mode (a MediaSource stream, or a copy blocked by the page) still
  shows a live preview of the page's player, with a short note in the panel
  header, and the controls drive the page's player.

- About page: "by ShowTimeFox" next to the name, linking to the project
  website (opens in a new tab), and a preview of the tagger window next to
  the title, cut at about half its height with a soft fade at the bottom. On
  narrow windows the preview moves below the text. The preview is larger
  (up to 500px wide) and lines up with the title, text, and buttons. The
  "Need a hand?" section has a support email link
  (`techfox.support@proton.me`); the address appears only on the About page.
- The About and Docs version badges show the installed version. During
  development, while `manifest.json` still has the last release, they show
  the newest What's New version instead, labeled "In development" in the
  tooltip.
- Docs: short looping demo clips (muted, no sound) beside the palette search,
  Ghost Mode, and Focus Mode descriptions. A clip plays only while it is on
  screen; with "reduce motion" turned on in the system it shows a still
  picture with a play button. New Docs content for v2.0.0: Settings at a
  glance, how to stay up to date (including Firefox self-updates), Focus Mode
  search and video, and Troubleshooting answers for images AI cannot get and
  for the changed default shortcuts. What's New lists every v2.0.0
  highlight.
- `tools/docs-media/capture.mjs` records the About preview and the Docs clips
  from the real extension in headless Chrome (WebM encoded in the browser, no
  extra tools needed).

### Changed

- `README.md`: the "Work in progress" note is replaced by a short status
  note that QuickTag LazyMod is actively maintained.
- Focus Mode palette search now works exactly like the tagger's: both use
  one shared search session (`ui/palette-search.js`). The first result is
  highlighted, the arrow keys move the highlight, `Enter` adds the
  highlighted tag (or switches a muted one back on), and `Esc` clears the
  search before it closes Focus Mode. Typing anywhere in Focus Mode outside
  a text field starts a search, as typing on the page does for the tagger
  (a close shortcut set to a single key still closes). Typing also searches
  when keyboard focus has left the overlay, for example after clicking a tag
  badge that is then redrawn. The AI button clears
  the search in both palettes. In both palettes, a search of only spaces now
  shows the palette instead of "No matching tags found".
- Fewer permissions: `activeTab` is gone (QuickTag already reaches pages
  through its host access), and the host permissions are now only
  `<all_urls>` and the ComfyUI address `http://127.0.0.1:8188/*`. The
  entries for every port on 127.0.0.1, port 7860, and `api.github.com` were
  covered by `<all_urls>` or unused.
- New default shortcuts that do not clash with browser or system shortcuts:
  Focus Mode **Ctrl+Shift+F** (was `Alt+A`, a browser access key and a
  typed character with Option on macOS) and ghost mode **Ctrl+Shift+L** (was
  `Ctrl+Shift+G`, Find previous in Chrome and Firefox). `Esc` still closes
  Focus Mode. On macOS the defaults use Control, which the browsers' Command
  shortcuts leave free. Saved shortcuts that still equal the old defaults
  switch to the new ones once (`lazymod_shortcut_defaults_version`, included
  in configuration backups and validated on import); customized shortcuts,
  strict capture, and a shortcut chosen again after the update are kept.
- Settings is reorganized into sections with labeled groups:
  **Current page profile** (Page elements, Profiles), **AI suggestions**
  (Confidence thresholds, Video, AI tag blacklist), **Appearance** (theme,
  window scale, reduced effects), **Window & controls** (Window, Ghost mode,
  Pack selector), **Focus Mode** (Shortcuts, Workspace), and
  **Configuration**. Rows in a group are divided by a faint line, and
  controls line up on the right. The former Interface section is split into
  Appearance and Window & controls. Nothing was removed.
- The AI threshold accepts up to 0.95 (was 0.80), so the Character default
  of 0.85 fits.
- The editor (palette **Edit**, **Edit profiles**, **Edit list**) opens in a
  new tab right after the current tab instead of at the end of the tab
  strip; without a usable current tab it opens in the browser's default
  place. All three open through one request, and the editor page shares one
  lifecycle for loading, saving, unsaved changes, Revert, and status
  messages. The Save button is labeled for what it saves (**Save palette**,
  **Save settings**, **Save list**).
- Saving a palette in the editor reads the stored palettes first, so packs
  added and tagger changes made while the editor was open are kept.
- The "new" markers are now small and low-key: the toolbar popup's update
  marker is a lowercase **new** pill next to "Extension updates" (it was a
  bold uppercase NEW at the edge of the card), and Docs headings of new
  features show a lowercase "new in v…" pill instead of a bold badge. Both are
  10px with a faint accent tint and border. The toolbar icon badge is
  unchanged.
- Site profiles: **Add profile for** creates a profile for the current page
  with a chosen scope instead of only one profile per site: **Whole site**
  (every page on the host and port), **Section** (`/posts/…`, the first path
  segment and everything under it), **Pages like this** (`/posts/:id`, this
  path with ID-like segments as wildcards; offered when there are any), or
  **This page only** (this path; query and hash ignored). The pattern is
  written for you; scopes that already have a profile are shown as saved or
  in use and cannot be added again. A new profile starts from the selectors,
  XPath mode, separator, and sampling interval of the profile used on the
  page so far (before, always from `.*`), and is placed before broader
  profiles that match the page and after narrower ones (specificity is
  estimated from the pattern's literal text), so page profiles stay ahead of
  the site profile whatever order they are added in; `.*` stays last. The
  status says when a more specific profile still applies on this page.
  **Settings › Current page profile** also lists the other profiles that
  match the page, in order (**Also matches**).
- The `.*` fallback profile is always listed last in the profile editor.
- AI analysis: when the background script cannot fetch the page image
  (HTTP error such as hotlink protection, network error, `blob:` URL), the
  image is taken from the page instead: a fetch from the page, then a copy of
  the loaded image. Errors name the image URL and why each way failed, and
  each failure is logged with its URL, context, and reason. Relative image
  URLs in the source field are resolved against the page, and web pages
  returned instead of an image are rejected.

### Fixed

- The editor no longer shows the easyJson toggle in the settings and AI
  blacklist modes, where it did nothing.
- Editor shortcuts (`Ctrl+S`, `Ctrl+Shift+F`) do nothing while the content
  is still loading or being saved, instead of saving twice or failing.
- A site profile with an invalid URL pattern no longer stops profile
  detection (and the tagger) on every page; such a pattern never matches, and
  configuration backups containing one are rejected.
- Adding a profile on pages without a host (file:, data:) no longer creates a
  profile that can never match; it explains why it cannot be added.
- Firefox: AI analysis failed with "Could not fetch the image from the page:
  NetworkError when attempting to fetch resource" for `http://` images. The
  default Firefox extension CSP upgraded the background request to
  `https://`; the manifest now sets the extension page CSP explicitly.
- Focus Mode: muting or unmuting a tag no longer shifts the layout on
  smaller screens. The tag count grew from "3 active" to "3 active · 1
  muted", moving the top bar controls, and with Live sync off the
  "Unapplied changes" note could wrap the top bar onto a second line and push
  every panel down. The count now always shows both numbers ("3 active · 0
  muted", tabular digits), and the note keeps its place next to **Apply to
  page**, becoming visible only when there are changes to apply.
- Focus Mode preview: **Fit** now works for images smaller than the panel.
  Fit never scaled up, so a small image stayed at 100% and Fit looked like it
  did nothing; it now scales the image (and a small video or frame) up to
  fill the panel, at most 800%. **1:1** still shows the natural size.

## [1.2.0] - 2026-11-27

### Added

- Focus Mode (`Alt+A`): a full-screen workspace with a top bar (page and
  site profile, layout preset, active and muted tag counts, live sync, exit),
  an image preview (fit or 1:1, with dimensions), a tag list, and a
  full-height palette. Badges switch between active and muted without being
  deleted, `×` removes them, and an inline input adds tags. The list has
  Badges and Raw text views and can be sorted (A–Z, Z–A, added order, by pack
  group), deduplicated, copied as one string, or cleared. The page's tag field
  stays in sync both ways while Live sync is on.
- A Focus Mode button in the tagger header, next to the ghost mode button, and
  the QuickTag mark with the "Focus Mode" title in the top-left corner of
  Focus Mode.
- Customize in Focus Mode: move panels (swap with a neighbor), make them wider,
  narrower, taller, or shorter, and save the arrangement as a new layout in the
  Layout list.
- Focus Mode scale: follows Settings › Window scale, or a separate scale from
  75% to 150%.
- Focus Mode settings: toggle and close shortcuts (defaults `Alt+A` and
  `Esc`; `Esc` closes open menus and dialogs first), and strict shortcut
  capture, which lets QuickTag handle its shortcuts before the page.
- Focus Mode layout JSON with presets (Default, Wide palette, Image review):
  grid areas, column and row sizes, and panel visibility. It can be viewed,
  edited, imported, exported, and reset from Focus Mode, and is included in
  configuration backups.
- Assets tab next to Settings: browse the QuickTag tag packs on File Hub
  (`showtimefox-file-hub.pages.dev`) with search by name, author, or
  description, a category filter, and sorting (recently updated, newest, top
  rated, most downloaded, name). One-click Install adds and selects a pack;
  installed packs are marked, and Update replaces a pack with a newer File Hub
  version after a confirmation click. Downloads run in the background script,
  are limited to 2 MB, are checked against the published SHA-256 checksum, and
  must be valid tag pack JSON without `__proto__`, `constructor`, or
  `prototype` keys. File Hub is contacted only when the tab is opened.
- Pack switcher: the tag pack selector opens a list that searches every
  installed pack by name, File Hub version, or group, category, and tag names,
  switches packs (also with the arrow keys), and uninstalls packs with Undo.
  It replaces the native drop-down, which closed whenever the tagger scrolled
  under the pointer. If the selected pack is
  uninstalled, the next one is selected. The opened list scrolls natively.
- Ghost scroll on the pack selector, in the tagger and in Focus Mode:
  scrolling the mouse wheel over the closed selector opens a floating reel of
  packs centered on it (hovering alone does nothing; in Focus Mode, Escape
  closes the reel before Focus Mode). Each wheel notch slides exactly one pack under the
  still pointer (touchpad movement adds up, so a quick swipe never skips
  packs), all the way to the first and last pack; the pack under the pointer
  is highlighted, slightly larger than its neighbors, and a click selects it. The reel has borders on its sides
  only and fades out at the top and bottom. It disappears with a 150 ms
  ease-out fade when the pointer leaves it or after 2 seconds without
  movement, and closes on Escape or a click outside. It can be turned off in
  Settings › Interface › Ghost scroll on the pack selector (on by default).
- Uninstall with Undo for installed packs on their Assets cards; the card
  offers Install again afterwards.
- Delete layout in Focus Mode Customize removes a saved layout (built-in
  layouts are kept) and shows Default again.
- Docs page (`pages/docs.html`, opened from About): a user guide with a left
  sidebar (Getting Started, Tag Palette & AI Suggestions, Window Controls /
  Ghost Mode / Focus Mode, Site Profiles & Auto-Detect, Assets & File Hub,
  Troubleshooting, What's New), written in plain language with small version
  badges for new features. Troubleshooting covers a window that moved or is
  off-screen, URL patterns with IDs or `*`, profiles that don't find the tag
  field, unsaved editor changes, File Hub loading, and AI setup. Sections and
  questions can be linked directly (`docs.html#troubleshooting/url-pattern`).
- Assets cards: Preview shows a package's groups, categories, and first tags
  before installing (validated like an install, nothing is saved), and Show
  in Hub opens the package's page on File Hub.
- Tag separator per site profile (Settings › Current page profile): how tags
  are joined and split in the site's tag field, for example `, ` for
  comma-separated sites; a space by default.
- Reduce visual effects (Settings › Appearance): turns off blur, shadows, and
  animations in the tagger and Focus Mode for slower computers.
- AI suggestions live in the tag palettes: the AI button (with a loading
  spinner) analyzes the image, and the suggestions appear as an "AI" group at
  the start of the groups in the tagger and Focus Mode, with loading, empty,
  and error states.
- Focus Mode palette: group and category tabs like the tagger, Flat view, and
  "+ All".
- Focus Mode image: zoom with the mouse wheel and drag to move; double-click,
  the zoom percentage, Fit, or 1:1 reset the view.
- File Hub: when QuickTag lacks access to the download sites, a small QuickTag
  window asks the browser for it and the install or preview continues.
- Automated browser tests in `tools/browser-tests/` that load the extension
  into installed Chrome and Firefox (headless, no dependencies) and check the
  tagger, background script, popup, and editor on a plain page and a
  strict-CSP page.
- Semi-transparent left and right arrows on the group and category tab strips
  scroll them smoothly. They appear only when the strip overflows, and the
  arrow at an edge is disabled.
- A link to the project website (`showtimefox.github.io`) and the GitHub
  repository on the About page.

### Changed

- Split all scripts into ES modules: `scripts/shared/` (constants, storage, tag,
  palette, site profile, and validation helpers), `scripts/content/` and
  `scripts/content/ui/` (tagger logic and interface components),
  `scripts/background/` (messages, update checks, ComfyUI), and
  `scripts/editor/` (easyJson and code editor components).
- `scripts/content.js` is now a loader that imports the content modules. The
  shared manifest lists the module folders in `web_accessible_resources` and
  declares the background entry with `"type": "module"`.
- Storage keys, message actions, and defaults are defined once in
  `scripts/shared/constants.js` instead of being repeated across scripts.
- Replaced the remaining `innerHTML` assignments with `replaceChildren()`.
- The separate AI Suggestions section is gone (now the AI button and "AI"
  group in the palettes). "Add tags" is now "+ All", Flat view shows category
  labels, and the palette uses the full height of the Tagging tab.
- The title bar and tab strip stay in place; each tab's content scrolls in its
  own area below them (and keeps its scroll position when you switch tabs).
- The Focus Mode image area uses a calm gradient instead of a checkerboard.
- Focus Mode: the tag list controls sit next to the "Tags" heading as compact
  buttons, badges use the normal chip size, and palette chips add or remove
  tags (muting stays on the badges).
- The Undo prompt after an uninstall disappears after 5 seconds (and can be
  dismissed); on Assets cards it now expires too.
- "Add current page profile" is now "Add profile for this site": the profile
  covers every page of the site (host and port) and starts from the `.*`
  selectors.
- The palette header's Delete button is now Uninstall: packs are removed the
  same way everywhere, right away with Undo, instead of after
  a confirmation dialog.
- About page: now a short overview (what QuickTag is, who it's for, four
  highlights, the installed version) with links to Docs. The feature list,
  ComfyUI and WD14 setup, tag pack format, and troubleshooting moved to Docs.
- Imported tag packs skip groups and categories named `__proto__`,
  `constructor`, or `prototype`.
- The tag counter now also updates when the page's tag field is edited
  directly or the Palette tab is opened.

### Fixed

- Settings › Current page profile: in a docked (narrow) window, the Matched
  profile and URL pattern values ran past the edge of their box. Long values
  are now truncated inside it, with the full text in a tooltip.
- The window buttons, including close (x), no longer shift when the site
  profile badge is long, when a theme decorates the title, or when the page
  sets inherited text styles such as `line-height`, `letter-spacing`, or
  `text-transform`. Long profile names are truncated, with the full name in a
  tooltip.
- Long tags and lists no longer overflow horizontally: tag lists stay within
  the window, chip text wraps, and a side-docked window never exceeds the
  viewport width at larger window scales.
- Settings › Current page profile: the profile editor button reads "Edit
  profiles", with its icon on the left on one line (the icon used to sit on
  its own line above the label in Settings and Assets).
- Assets: the Website link has an open-in-new-tab icon; Refresh, Show in Hub,
  and Preview are compact icon buttons with tooltips and accessible names.
- Translated the remaining Polish interface text (copy confirmation and the AI
  blacklist editor title) to English.
- On a fresh install, editing a default tag pack failed with "The selected
  palette could not be found" until the pack selection changed. The initial
  palette state is now saved on first load.
- Chip states and the tag counter now follow direct edits of the page's tag
  field immediately, instead of after the first 1.5-second page check.
- Firefox: on pages with a strict Content Security Policy, the Settings view
  and the AI "Add all" button showed on load, and the theme stylesheet could
  stay blocked. The tagger template no longer uses inline style attributes,
  and theme styles are inserted with their content.
- Importing a tag pack threw an error after the import and did not reset the
  file picker, so selecting the same file again did nothing.
- Title bar: clicking Ghost Mode (or another title bar button) on its icon
  could start dragging the window. At a window scale other than 100% the
  window then jumped sideways on the slightest movement, so the button moved
  out from under the pointer and the click was lost. Buttons never start a
  drag now, a drag needs a few pixels of movement, the window follows the
  pointer exactly at any scale, and a release outside the page no longer
  leaves the window stuck to the cursor.
- Chrome: tag groups, categories, and packs switched to alphabetical order
  after the first save, because Chrome's storage returns object keys sorted.
  Their order is now saved with them; site profile order is saved too (it
  decides which profile matches first).
- Settings › Current page profile: changes did not reliably stay. A new
  profile only matched its exact page and never matched sites with a port, so
  the tagger switched back to `.*` right away, and element picks on `.*`
  changed the fallback for every site. Picks and the separator now save into
  this site's profile, which stays active.
- Opening the legacy `builtin-import` pack, whose `data/import.json` is no
  longer bundled, now shows a clear error in both browsers instead of
  "Failed to fetch" or "The operation was aborted".

### Documentation

- Renamed `project.md` to `PROJECT.md` to match the links in `README.md`.
- Added `docs/v1.2.0-todo.html`, an interactive checklist of the remaining
  manual checks, known issues, polish, and release steps.
- Documented browser loading, `web_accessible_resources`, Firefox CSP
  behavior, and the release and update-metadata workflow in `PROJECT.md`.

## [1.1.0] - 2026-10-21

### Added

- Global Visibility Toggle: Extension visibility state is now stored in `chrome.storage.local` and synchronized in real-time across all browser tabs without page reloads.
- Added a word-wrap toggle to the palette editor.
- Added clear JSON format guidelines and examples to `README.md`.
- Added this changelog, documented the source layout, and added development checks in the README.
- Added the MIT license in `LICENCE`.

### Changed

- Users can now delete any tag pack, including pre-installed default packs.
- Combined separate manifest.json files into a single file shared across all browsers.
- Organized extension files into `scripts/`, `pages/`, `styles/`, `data/`, and `assets/` while keeping `manifest.json` at the project root.
- Renamed the shared tagger stylesheet to `styles/tagger.css`.
- Compacted the toolbar popup and moved the About link into its banner.
- Improved 'theme-halloween' CSS performance for Firefox.

### Fixed

- The palette editor now resets its scroll position to the top when content is loaded or replaced.
- Word-wrap mode now keeps line numbers and current-line highlighting visible and aligns them with wrapped lines.

### Removed

- Per-site Blacklist/Whitelist System: Removed the old per-site filtering logic in favor of the new simplified Global Visibility Toggle.
