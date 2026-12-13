# CLAUDE.md

QuickTag LazyMod is a Manifest V3 browser extension (Chrome and Firefox) for
tagging images with a floating tagger. There is no build step and no package
manager: the repository root is loaded as an unpacked extension. Read
`PROJECT.md` (architecture, storage) and `README.md` (user docs) before larger
changes.

## Standing rules

- **ES modules, well scoped.** All code lives in ES modules with one clear
  responsibility each. New features (e.g. Focus Mode) plug in as a new module
  with an `init…()` called from `scripts/content/main.js`, not as additions to
  an existing large file.
- **No `innerHTML` (or `outerHTML`, `insertAdjacentHTML`, `document.write`)
  with dynamic or untrusted data.** Build DOM with `document.createElement`,
  `textContent`, `setAttribute`, `classList`, and `addEventListener`. Clear
  elements with `replaceChildren()`. The only HTML parsing allowed is the
  packaged `pages/popup.html` template via `DOMParser` in `ui/shell.js`.
- **Chrome and Firefox compatible.** Use the `chrome.*` namespace (works in
  both). Don't use Chrome-only or Firefox-only APIs without a fallback.
  Firefox minimum is `strict_min_version` in `manifest.json`.
- **Strict-CSP safe in Firefox.** Firefox applies the page's CSP to inline
  styles the content script adds: no `style="…"` attributes in
  `pages/popup.html` (use `tagger.css` or `element.style` from JS), and insert
  `<style>` elements only after setting their `textContent`. See
  "Browser loading notes" in `PROJECT.md`.
- **Versioning.** `manifest.json` `version` stays at the last release while the
  CHANGELOG has `[x.y.z] - Unreleased`. Bump it only when releasing, and update
  the Gist `update.json` last (see `PROJECT.md` → Releases).
- **Commit messages.** No AI co-author trailers (`Co-Authored-By: …`) or
  other automated attribution lines in commit messages.
- **One shared `manifest.json`.** Never split it into per-browser manifests or
  add a build step that generates them. It intentionally declares both
  `background.service_worker` (Chrome) and `background.scripts` (Firefox).
- **Don't add unrequested features.** Refactors keep behavior identical unless
  a change is called out.
- **Docs in the same change.** Keep `README.md`, `PROJECT.md`, and
  `CHANGELOG.md` in English. Update `PROJECT.md` and `CHANGELOG.md` whenever
  features, architecture, configuration, or file structure change.
- **English UI and comments.**

## Module layout

```
scripts/
  content.js            classic loader → import("scripts/content/main.js")
  content/              tagger logic (no rendering)
    main.js             startup order: load state → mount hidden → restore layout → init features → reveal
    state.js            shared mutable runtime state (one object)
    events.js           event bus: tagsChanged, extensionHidden, siteProfilesChanged, blacklistChanged
    page.js             host-page DOM: tag field, selectors, body margins
    site-profiles.js, palettes.js, fuzzy-search.js, config-backup.js, visibility.js, messaging.js
    shortcut-defaults.js  startup step: saved shortcuts equal to old defaults → new defaults, once — no DOM
    focus-tags.js       Focus Mode tag model (active/muted, sort, page sync) — no DOM
    file-hub.js         File Hub install records (Assets tab) — no DOM
    pack-manager.js     uninstall/undo and installed-pack search — no DOM
    ai-analysis.js      AI suggestion state/request; results are the "AI" palette group (tagger + Focus) — no DOM
    image-capture.js    page image for AI analysis when the background fetch fails (content fetch, then <img> canvas copy) — no UI
    media-analysis.js   AI button action: image or video analysis, start or stop
    tag-actions.js      context menu tag actions on the page + blacklist/quick-add for the chip menu; emits tagActionDone — no DOM
    video-analysis.js   video frames model, automatic sampling runs, re-analysis, tag aggregation — no DOM UI
    video-frames.js     open a sampling source (hidden copy or page video), seek, capture frames to JPEG — no UI
    ui/                 Shadow-DOM interface components (shell, theme, tabs, palette-panel, ai-settings, ...)
      dom.js            el()/icon()/button() — the safe way to build UI from JS
      palette-search.js search session (query, highlight, ↑/↓/Enter/Escape, type-to-search) shared by the tagger and Focus Mode palettes
      shortcut-recorder.js  reusable "press a shortcut" buttons
      focus-mode.js     Focus Mode controller; focus-*.js are its panels (they get an `api`, never import it)
      focus-layout-editor.js  Customize: move/resize panels, save as new layout
      assets-panel.js   Assets tab (File Hub browse/install)
      pack-browser.js   pack switcher dropdown: search, uninstall with undo (native scrolling)
      pack-ghost-scroll.js  wheel ghost scroll reel (attachGhostScroll: tagger switcher + Focus pack select) + its Settings toggle
      visual-effects.js Reduce visual effects (class on the shadow host)
      toast.js          page toast for quick tag actions (outside the window, above Focus Mode)
      chip-menu.js      right-click menu on a tag chip (Blacklist tag, Add to my palette); sets state.chipMenuOpen so Focus Mode ignores its Escape
      ai-settings.js    AI confidence thresholds: Default + one row per tag group (Settings › AI suggestions)
      video-settings.js video sampling interval (Settings)
      focus-video.js    Focus Mode video and single-frame views, playback controls, frame strip (gets a `stage` from focus-image.js)
      zoom-view.js      pan/zoom (Fit fills the viewport, up or down; 1:1; wheel; drag) for one media element; Focus preview for image, video, and frames
  background.js         background entry (registers listeners synchronously)
  background/           messages.js, updates.js, comfyui.js, file-hub.js (all File Hub network requests),
                        context-menus.js ("Add to my palette" / "Blacklist tag" on selected text; forwards to the tab)
  shared/               used by every context; NO window/document at module level (service worker imports it)
    constants.js        storage keys, message actions, defaults — single source of truth
    shortcuts.js        shortcut match/format (macOS Option fallback); focus-layout.js = layout JSON schema
    file-hub.js         File Hub catalogue/pack validation (unsafe keys, limits, sha256)
    video-sampling.js   sampling interval validation, frame times, frame tag aggregation (pure)
    tag-actions.js      selection → tags, Inbox › Quick add, blacklist (pure); tag-action-storage.js saves them
    editor-pages.js     EDITOR_MODES, editor addresses (editorPagePath/readEditorQuery), tabPlacementAfter
    ai-thresholds.js    AI tag groups (general/character → WD14 inputs), Default fallback, validation (pure)
  editor/               editor page (pages/palette-editor.html): editor-session.js = shared lifecycle
                        (saved text, dirty, status, Save/Revert), palette-mode.js (JSON/easyJson, Save as
                        new palette), settings-modes.js (site profiles, AI blacklist), code-editor.js, easy-json.js
  docs/                 Docs page content (sections.js: plain data, user language), render.js, and
                        version.js (About/Docs badge: newest RELEASES entry while ahead of the manifest)
                        ({ demo } blocks: clips listed in DOC_DEMOS, from assets/docs/ only)
  extension-popup.js, palette-editor.js, about-page.js, docs-page.js, permissions-page.js   page entry modules (<script type="module">)
docs/                   project documents that are not part of the extension (v1.2.0-todo.html checklist)
assets/about/, assets/docs/  About dock preview and Docs demo clips, recorded by tools/docs-media/capture.mjs
                        (never hand-edited; recapture after visible UI changes)
```

- Feature modules talk through `state.js` and `events.js` instead of importing
  each other, to avoid circular imports.
- Content-script modules are loaded from extension URLs, so every content
  module folder must be listed in `web_accessible_resources` (currently
  `scripts/content/*`, `scripts/content/ui/*`, `scripts/shared/*`). Adding a
  new subfolder means adding it there.
- Keydown listeners on `document` (capture phase) run in registration order;
  `main.js` documents the required order.

## Conventions

- Tagger window: title bar and tab strip never shrink; each tab view is its own
  scroll area. Don't give `.lazymod-body` id-level `display` rules (they would
  override the collapse rules).
- Site profiles are matched in saved order (first match wins, `.*` only as
  the fallback, always last). Add profiles through `placeSiteProfile` in
  `shared/site-configs.js` (narrower before broader, by `patternSpecificity`),
  never by prepending; generated keys and patterns come from
  `buildProfileScopes`.
- Chrome's `storage.local` returns object keys sorted. Never rely on stored
  object key order: palettes go through `encodePaletteData` /
  `decodePaletteData`, site profiles through `lazymod_site_profile_order`.
- Storage: `chrome.storage.local` only; every key starts with `lazymod_` and is
  defined in `STORAGE_KEYS` in `scripts/shared/constants.js`. Per-origin layout
  keys are `lazymod_site_layout_<encoded origin>`. Config backup import rejects
  keys without the prefix, and validates known keys in `content/config-backup.js`
  (add a rule there when adding a key).
- Message actions: `MESSAGE_ACTIONS` in `shared/constants.js`.
- AI analysis requests carry `thresholds: { general, character }` resolved by
  `resolveThresholds` (`shared/ai-thresholds.js`); never send a single
  threshold. A new tag group is an `AI_TAG_GROUPS` entry (Settings builds
  its row from it).
- Settings markup: sections (`data-settings-section`) → labeled
  `.lazymod-settings-group` blocks → `.lazymod-settings-control` rows. Put a
  new setting in the group it belongs to; don't add separator classes.
- The editor page opens only through `requestEditor(mode, packId)`
  (`content/messaging.js`) → `openEditor` → `editorPagePath`, in a tab right
  after the sender's tab. A new editor mode is a module in `scripts/editor/`
  that uses the shared `editor-session.js` (don't add a separate save or
  dirty-state flow).
- Default shortcuts must not clash with Chrome, Firefox, or OS shortcuts on
  Windows, Linux, or macOS (no Alt/Option + letter, no browser Ctrl+Shift
  combos). Changing a default: add the old one to `LEGACY_DEFAULT_SHORTCUTS`
  and raise `SHORTCUT_DEFAULTS_VERSION` (`shared/constants.js`) so saved old
  defaults move once; never overwrite a customized shortcut.
- Firefox `browser_specific_settings.gecko`: keep `id` stable; `update_url`
  must stay HTTPS (`firefox-updates.json` in the update Gist; template in
  `docs/firefox-updates.example.json`).
- Log prefix: `LOG_PREFIX` (`[QuickTag]`).
- DOM ids/classes in the tagger use `lm-` / `lazymod-` prefixes.
- ComfyUI URL is `COMFYUI_BASE_URL`; changing it also requires `host_permissions`.
- Permissions stay minimal: `storage`, `alarms`, `contextMenus`, host
  `<all_urls>` and the ComfyUI origin (see `PROJECT.md` → Permissions). A
  feature that needs another permission must justify it in `PROJECT.md` and
  update `tools/browser-tests/manifest-checks.mjs`.
- Focus Mode state changes (mute, dirty, counts) must not move the layout:
  reserve space (fixed text, `visibility`) instead of adding or removing
  elements in the top bar or changing chip/badge sizes.
- `chrome.permissions.request()` only works in an extension page during a
  user click (not in content scripts or the background); File Hub opens
  `pages/permissions.html` for that.
- File Hub URL is `FILE_HUB_BASE_URL`. Network requests to it (and package
  downloads) go through the background script, never the content script.
  Untrusted JSON must be checked with `hasUnsafeKeys`/`isSafeKey`
  (`shared/validation.js`) before keys are copied into objects.
- The browser tests load a temporary copy of the extension with
  `FILE_HUB_BASE_URL` and `COMFYUI_BASE_URL` rewritten to local mocks; keep
  those constants single-line string literals.

## Validation

```powershell
Get-ChildItem scripts -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }
node -e "JSON.parse(require('fs').readFileSync('manifest.json','utf8'))"
```

Real-browser tests (installed Chrome and Firefox, headless, no dependencies;
run sequentially; exit code 1 on failure). Run them after changes to loading,
the manifest, shared modules, or anything they cover, and extend
`tools/browser-tests/` when adding features:

```powershell
node tools/browser-tests/chrome.mjs
node tools/browser-tests/firefox.mjs
```

Then reload the unpacked extension in Chrome (`chrome://extensions`) and
Firefox (`about:debugging#/runtime/this-firefox`) for the manual checks listed
in `tools/browser-tests/README.md`.
