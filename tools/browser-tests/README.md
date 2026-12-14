# Browser tests

Automated checks that load QuickTag into real, installed Chrome and Firefox
(headless) and exercise the tagger, Focus Mode, the Assets tab, background
script, popup, and editor on a plain page and on a page with a strict Content
Security Policy. Run them before
a release and after changes to loading, manifest, or shared modules.

No dependencies are needed: the runners use only Node.js (22 or later) and the
browsers' built-in automation protocols.

## Run

From the repository root:

```powershell
node tools/browser-tests/chrome.mjs
node tools/browser-tests/firefox.mjs
```

Each runner prints PASS/FAIL per check, a summary, and any console errors or
warnings, and exits with code 1 if a check failed. Run them one after the
other: the checks use fixed wait times, and running both browsers at once can
make a slow machine miss them.

Browser paths default to the standard install locations. Override them with
environment variables:

```powershell
$env:CHROME_PATH = "C:\path\to\chrome.exe"
$env:FIREFOX_PATH = "C:\path\to\firefox.exe"
```

## How it works

| File | Purpose |
| --- | --- |
| `pages.mjs` | Local HTTP server with a plain page, a strict-CSP page (`default-src 'none'` and Trusted Types), tall, wide, and small SVG images for the Focus Mode Fit checks, a mock File Hub under `/hub/` (`hubState` lets checks change versions and fail requests), a mock ComfyUI under `/comfy/` (`comfyState`; offline by default, so a ComfyUI running on the test machine does not matter), AI image pages (a hotlink-protected image that only `<img>` loads get, and images on `quicktag-image.test`, which both runners resolve to 127.0.0.1 as a non-loopback `http://` host; `imageState` records image requests and HTTPS upgrade attempts), gallery pages (`/gallery/<id>`, a second layout on the same site with its own tag field, for page profiles), video pages (`/video`, a cross-origin video without and with CORS on `quicktag-image.test`, `/video-live`, a canvas `captureStream()`, and `/video-mse`, the sample video through MediaSource; each with an image and an overlay over the video; `videoState` holds the WebM, served with Range support), plus the probe expressions evaluated in pages. The mock ComfyUI keeps every upload (`comfyState.uploads`, with its type) and answers each prompt with `comfyState.tagsFor(upload)`, so checks can return different tags per frame. It records each prompt's group thresholds (`comfyState.prompts`: `threshold`, `character_threshold`), and with `comfyState.scoredTags` answers only the tags at or above their group's threshold, like WD14. |
| `video-fixture.mjs` | The sample video, made in the test browser with WebCodecs (VP8) and a minimal WebM muxer with a Duration and Cues: 6 s, 2 frames per second, each a different color and number. No binary fixture. |
| `checks.mjs`, `focus-checks.mjs`, `assets-checks.mjs`, `pack-checks.mjs`, `settings-checks.mjs`, `palette-checks.mjs`, `titlebar-checks.mjs`, `about-checks.mjs`, `ghost-scroll-checks.mjs`, `ai-image-checks.mjs`, `video-checks.mjs`, `tag-action-checks.mjs`, `editor-checks.mjs`, `ai-threshold-checks.mjs`, `shortcut-checks.mjs`, `manifest-checks.mjs`, `focus-stability-checks.mjs`, `search-checks.mjs` | Checks shared by both runners (layout fixes, Focus Mode, Assets tab, pack browser, site profiles (scopes: Whole site, Pages like this, This page only, Section; priority order; Also matches) / tag separator / reduced effects / docked profile summary / permission page, palette order / AI group / Flat view / full height, title bar clicks and drag at 90% scale, About overview and Docs sidebar / sections / Troubleshooting / What's New / deep links / the small lowercase "new in v…" heading markers, the popup's "new" update pill (size and position next to the card title), wheel ghost scroll on the tagger and Focus Mode pack selectors and its setting, AI analysis image fetching: background fetch, `http://` image without an HTTPS upgrade, page fallback, and the error when nothing works; video analysis: the Video picker and sampling interval setting, automatic sampling with combined tags, the page video left untouched, Stop, the Focus Mode video view (Play/Stop, frame steps, the Video / Frame switch with a frame shown as an image, next sample, Fit / 1:1 / wheel zoom on frame and video, capture, re-analysis, removal), CORS and non-CORS cross-origin videos, a live stream, and a MediaSource stream shown through the mirrored page player with the header note; quick tag actions: both context menu items exist, their messages add to Inbox › Quick add and the AI blacklist with duplicate and empty results and the toast, and right-click on AI chips in the tagger and Focus Mode opens the chip menu (its items and focus, closing on Escape, outside click, and scroll without blacklisting, Escape in Focus Mode closing only the menu, Add to my palette, and Blacklist tag removing the chip)). `ai-threshold-checks.mjs` runs after the quick tag action checks: the Settings sections and group labels in order, every control in its section, aligned threshold rows, Default/General/Character defaults, saving, out-of-range input put back, an emptied group following Default, an image analysis sending each group's threshold (the mock ComfyUI filters `scoredTags` by group like WD14) with the same tags in the tagger and Focus Mode, older saved settings and invalid group values, and the shared helpers; it restores both threshold keys. `shortcut-checks.mjs` runs after it: the default-shortcut upgrade (helper and on page load) moves saved `Ctrl+Shift+G` / `Alt+A` to `Ctrl+Shift+L` / `Ctrl+Shift+F` once, keeps strict capture, Esc, and customized shortcuts, and keeps an `Alt+A` chosen after the upgrade (which still opens Focus Mode); Settings shows the new defaults. It restores the shortcut keys. `manifest-checks.mjs` runs after it: the permissions are exactly `storage`, `alarms`, `contextMenus` (each used by the code) and the host permissions exactly `<all_urls>` and the `COMFYUI_BASE_URL` origin, no code uses an API or tab field that needs an undeclared permission, the browser grants exactly those API permissions, and Firefox has a gecko id, no `update_url` (AMO-hosted add-ons must not have one), and no browser `commands`. `focus-stability-checks.mjs` runs right after the Focus Mode checks: at 1280×720 and 1024×640 (`setViewport`), muting and unmuting tags, with Live sync on and off ("Unapplied changes"), moves nothing (top bar, its controls, panels, palette chips, badges); it restores the viewport and Live sync. `about-checks.mjs` also checks the version badges (About and Docs show the newest What's New version while it is ahead of `manifest.json`, with its label in the tooltip), the support link (exactly one `mailto:techfox.support@proton.me` on About, in "Need a hand?"; none on any Docs section; none in `README.md`, which must say "actively maintained" and no longer "Work in progress"), the About page's "by ShowTimeFox" link (beside the name, https, new tab announced to screen readers) and the dock preview (loaded, at least 440px wide next to the title on wide windows with its top near the eyebrow and its faded bottom near the buttons, and below the text on narrow ones, faded bottom via `mask-image`, alt text), and the Docs demo clips: each one listed in `DOC_DEMOS` loads from `assets/docs/` at its listed size with its poster, is muted, looping, and inline, sits beside (tall) or below (wide) its text, plays while on screen and pauses off screen; in Chrome, emulated reduced motion stops it on its poster with play controls, and it plays again when turned off. Firefox cannot resize extension pages over WebDriver BiDi, so there the layout checks use the window's own width and the narrow-window check is skipped. `search-checks.mjs` runs after it: the same query in the tagger and Focus Mode palettes gives the same ranked results with the first highlighted (a solid outline in Focus Mode); in both, ↑/↓ move and wrap the highlight, Enter adds the highlighted tag, Escape clears the search, type-to-search outside fields gives the same results (in Focus Mode inside the overlay, with Backspace), and a query of only spaces is no search; in Focus Mode, Escape in an empty search closes it, a typed search is cleared by the first Escape, a bare-key close shortcut (Q) still closes instead of searching, and typing still searches (and Escape clears first) after keyboard focus falls out of the overlay when a clicked badge is redrawn. It removes the tags it added and resets the Focus Mode shortcuts. `focus-checks.mjs` opens Focus Mode with `Ctrl+Shift+F`, toggles ghost mode with `Ctrl+Shift+L`, and checks that `Ctrl+Shift+G` and `Alt+A` do nothing and are not cancelled. `video-checks.mjs` also checks that every sampled frame carries the per-group thresholds. `editor-checks.mjs` runs after the editor mode checks: palette **Edit** and **Edit list** open the editor right after the tagger's tab (not at the end), the placement and address helpers, a refused invalid request, Revert (off without changes, confirm, Escape, restore without saving), Save as new palette (new `copy-` ID, "(copy)" then "(copy 2)", source unchanged, new pack active, address switched, invalid JSON refused), and the per-mode toolbar; it restores the palettes and blacklist. `tag-action-checks.mjs` runs after the popup checks and sends the background's menu message from the popup page, since automation cannot open a browser context menu; it restores the palettes and blacklist afterwards. `ghost-scroll-checks.mjs` is called from `pack-checks.mjs`. `pack-checks.mjs` runs after the Assets checks (it uses the installed mock packs) and ends with only the `default-character` pack, which the editor check opens. |
| `chrome.mjs` | Starts Chrome with `--remote-debugging-pipe --enable-unsafe-extension-debugging` and loads the test copy with the DevTools `Extensions.loadUnpacked` command (branded Chrome no longer accepts `--load-extension`). |
| `firefox.mjs` | Starts Firefox with WebDriver BiDi and installs a temporary add-on with `webExtension.install`. |
| `pointer` adapter | Both runners pass real (trusted) mouse clicks, hover moves, drags (press, move, release), and wheel input to the checks: DevTools `Input.dispatchMouseEvent` in Chrome, BiDi `input.performActions` in Firefox. The pack switcher checks use it. |
| `config.mjs` | Browser paths, temporary directories, the test copies (`createTestCopy`), and result reporting. |

- Browser profiles are created in the OS temp directory and deleted afterwards.
- Both runners load a temporary copy of the extension in which
  `FILE_HUB_BASE_URL` points at the mock hub and `COMFYUI_BASE_URL` at the
  mock ComfyUI, so the checks never contact the live File Hub or a local
  ComfyUI. Passing an extension directory as the first
  argument loads it unchanged (its Assets checks then fail without the mock).
- Firefox's BiDi refuses direct navigation to `moz-extension://` pages, so
  the Firefox copy's manifest also lists `pages/extension-popup.html`, `pages/palette-editor.html`, `pages/about.html`, `pages/docs.html`, and `pages/permissions.html` as
  web-accessible. A test page then navigates to them. The copy is created in
  the OS temp directory and deleted afterwards; the repository manifest is
  never changed. Evaluating scripts in extension pages also requires
  `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1`, which the runner sets for Firefox only.
- The permission page needs a user gesture for `permissions.request()`.
  Chrome accepts the DevTools `userGesture` flag, so the Chrome run checks a
  granted request. Firefox accepts only real input, which BiDi cannot send to
  `moz-extension://` pages, so the Firefox run checks the explained manual
  fallback instead; a real click needs a manual check.
- Firefox has no direct check of the background script; it is verified
  through its replies (update check, AI analysis request, opening the About
  page).

## Expected console output

These entries are expected:

- A dropped connection to the mock ComfyUI's `/comfy/system_stats` (popup
  status; the mock is offline outside the AI image checks).
- "Image fetch for AI analysis failed (background script)" for
  `hotlink.png`, and "Image capture for AI analysis failed (content script)"
  plus a failed `hotlink.png` request on `quicktag-image.test` (the AI image
  checks test the fallback and the final error on purpose).
- "Video analysis stopped" / frames that could not be read on
  `/video-foreign` (a cross-origin video without CORS; Chrome blocks its
  frames on purpose, Firefox may read them), and a dropped media request when
  a check closes a video page.
- `data/import.json` not found and "This legacy starter palette is no longer
  bundled" (the legacy `builtin-import` editor check runs on purpose).
- "Could not install tampered/proto/toobig" and "Could not load the File Hub
  catalogue … HTTP error 503" (the Assets checks reject bad packages and
  simulate an API error on purpose).

The update check contacts the public GitHub Gist, as the extension does.

## Not covered

Visual appearance (including the ghost scroll fade,
`prefers-reduced-motion`, the About preview fade, and the Docs clips with
reduced motion in Firefox), mouse dragging and resizing, trackpad scrolling,
physical key presses,
file dialogs, clipboard access, the toolbar button itself, analysis with a
real ComfyUI instance and WD14 model, clicking the browser's context menu
items themselves, video on real sites (streaming
players, DRM, long videos), and installing from the live File Hub (GitHub
release downloads, Firefox host permission prompts) still need a manual
check.
