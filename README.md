# QuickTag LazyMod

QuickTag LazyMod is a browser extension for tagging images with a floating
tagger in Chrome and Firefox. It includes editable tag palettes, page-specific
profiles, interface customization, and optional image analysis through a local
ComfyUI installation with the WD14 Tagger node.

> **Status:** QuickTag LazyMod is actively maintained. Report bugs and ideas in
> [GitHub Issues](https://github.com/ShowTimeFOX/QuickTag/issues).

## Features

- Organize tags into palettes, groups, and categories; import and export palette
  JSON files.
- Edit palettes with JSON formatting, easyJson mode, and optional word wrap
  with aligned line numbers and current-line highlighting; revert unsaved
  edits or save them as a new palette.
- Add or remove tags individually or in batches, and search with fuzzy matching.
- Find any installed tag pack by name, group, category, or tag from the pack
  selector, and uninstall packs with Undo.
- Open Focus Mode (`Ctrl+Shift+F`) for a full-screen workspace with the page image,
  the tag list, and the palette side by side.
- Browse and install community tag packs from
  [File Hub](https://showtimefox-file-hub.pages.dev/) in the **Assets** tab.
- Analyze the current image with ComfyUI-WD14-Tagger (**AI** in the tag
  palettes); suggested tags appear as an "AI" group at the start of the groups.
  Set a confidence threshold per tag group (General, Character) in Settings.
- Analyze videos too: frames are sampled automatically (every 10 s by
  default) and their tags combined; Focus Mode adds a player with frame
  stepping and manual frame capture.
- Configure site profiles: selectors for tag fields, images, videos, and source links,
  and the tag separator each site uses (space, comma, or another character).
- Move, resize, dock, collapse, or hide the tagger. Its layout is remembered
  separately for each site.
- Choose a built-in theme or a custom accent color, and reduce visual effects
  (blur, shadows, animations) for slower computers.
- Show or hide QuickTag across all pages from the toolbar popup.
- Export or import the extension configuration and restore default settings.
- Check for a newer version from the toolbar popup.

The extension interface and project documentation are in English.

## Custom Tag Packs Format

Custom tag packs are JSON files with a `name` and a `groups` object. Each group
contains categories, and each category contains an array of tag strings. Use at
least one group and category; names are labels shown in the tagger.

```json
{
  "name": "Landscape Pack",
  "groups": {
    "Environment": {
      "Location": ["forest", "mountain", "beach"],
      "Weather": ["sunny", "rain", "snow"]
    },
    "Composition": {
      "Framing": ["wide_shot", "close-up", "from_above"]
    }
  }
}
```

`name` is the pack’s display name. `groups` organizes tags into top-level
sections; each group’s properties are category names, and each category’s
value must be an array of strings. Save the file as `.json`, then choose
**Import** in the tagger to add it.

## Tag palettes

Tags are organized as packs, groups (tabs), and categories (sub-tabs). **Flat
view** shows every category of the group at once, each under its label.
**+ All** adds every visible tag, or removes them when they are all in the
tag field. **AI** analyzes the page image with ComfyUI; while it runs, the
button shows a spinner, and the "AI" group at the start of the groups shows
the progress, the suggested tags, or what went wrong. The "AI" group is not
saved into the pack. The palette uses the full height of the tagger window.

### Editing packs, profiles, and the blacklist

**Edit** in the palette, **Edit profiles** in Settings, and **Edit list**
under the AI tag blacklist open the editor in a new tab right next to the
current one. The editor has:

- **Save palette** / **Save settings** / **Save list** (`Ctrl+S`): checks the
  content and saves it. Invalid JSON is reported and nothing is saved.
- **Revert**: discards unsaved changes and goes back to the last saved
  version. Click it, then click **Discard changes?** to confirm (Escape
  cancels).
- **Save as new palette** (palette only): saves the edited pack as a new pack
  with a free name such as "Characters (copy)". The original pack stays as it
  was, the new one becomes the active pack, and further saves go to it.
- **Format** (`Ctrl+Shift+F`), **Word wrap**, and, for packs, **easyJson**.

Closing the tab with unsaved changes asks for confirmation first.

## Site profiles and tag separator

**Settings › Current page profile** shows the profile used on this page. Pick
an element to set the tag field, image, video, or source selector. Changes are saved
right away in the matched profile; if the page only matched the `.*`
fallback, a profile for this site (its host, including any port) is created
first, so changes never apply to every site or to the `.*` fallback.

Pages of one site can have different layouts (a gallery, a post page, a
wiki). **Add profile for** creates a profile for just part of the site,
with the URL pattern written for you:

- **Whole site:** every page on this host and port.
- **Section:** for example `/posts/…`, the first part of the path and every
  page under it.
- **Pages like this:** for example `/posts/:id`, pages with the same path
  where numbers and other IDs differ (shown when the path has IDs).
- **This page only:** exactly this path (the query and `#` part are ignored).

The new profile starts from the selectors used on the page so far, then pick
the elements that differ. Profiles are checked from top to bottom in **Edit
profiles**: the first matching URL pattern wins, and `.*` (always listed
last) is used when none matches. A new profile is placed so narrower
profiles stay above broader ones (This page only › Pages like this ›
Section › Whole site), whatever order you add them in. **Also matches**
shows which other profiles match the page, in order. **Tag separator** sets how tags are joined and
split in this site's tag field: leave it empty for a space, or enter for
example `, ` for comma-separated sites. Tags themselves keep underscores.

## AI confidence thresholds

The WD14 tagger sorts its tags into two groups, each with its own minimum
confidence. Set them in **Settings › AI suggestions › Confidence thresholds**:

- **Default** (0.35): used by every group without its own value.
- **General** (empty, so Default): content, clothing, pose, background.
- **Character** (0.85): named characters.

Lower values show more suggestions. Leave a group empty to use Default; the
field's placeholder shows that value, and the line below the fields shows
what the next analysis uses (for example "General 0.35 · Character 0.85").
Values go from 0.10 to 0.95. Changes apply to the next analysis of an image
or a video (every frame uses the same values) and are saved when you leave
the field. If you set a single threshold in an earlier version, it is now
Default.

## Settings

The **Settings** tab is split into sections, each with small group labels:

- **Current page profile**: the matched profile, **Page elements** (Pick
  element for tag input, image, source, and video; the tag separator), and
  **Profiles** (Add profile for *Whole site*, *Section*, *Pages like this*,
  or *This page only*, and **Edit profiles**).
- **AI suggestions**: **Confidence thresholds**, **Video** (frame sampling),
  and **AI tag blacklist** (**Edit list**).
- **Appearance**: theme, window scale, reduce visual effects.
- **Window & controls**: docking, ghost mode (shortcut, hold only), and
  ghost scroll on the pack selector.
- **Focus Mode**: open it, its **Shortcuts**, and **Workspace** (scale,
  **Edit layout JSON**).
- **Configuration**: export, import, or restore defaults.

## Video analysis

Pick the page's player with **Pick element** next to **Video** (the picker
finds the video under overlays and controls). The `.*` fallback uses the first
`<video>` on the page; an empty video selector turns video detection off for
that profile. **AI** analyzes the video instead of the image when the
profile's video selector is set, when the page has no image, or when the
video is at least as large as the image.

Video analysis samples one frame every N seconds, set in **Settings › AI
suggestions › Video frame sampling** (1 s to 60 min, default 10 s). A profile
can override it with `"videoSampleInterval": <seconds>` in **Edit profiles**.
A run analyzes at most 40 frames; for longer videos the frames are spread
evenly over the whole video. Frames are read from a hidden copy of the video,
so the page keeps playing where it is, and they go to ComfyUI one at a time.
The suggestions combine all frames; hover a tag to see in how many frames it
was found. During a run the AI button reads **Stop**; stopping keeps the tags
of the frames analyzed so far.

Limitations:

- A video from another site can only be read if that site allows it (CORS).
  Chrome blocks such frames otherwise, and the run reports that they could
  not be read.
- Live streams and videos that cannot seek analyze the current frame only;
  add more with **Capture frame** in Focus Mode.
- The run stops when ComfyUI is not reachable or two frames in a row fail.

## Quick tag actions

Select text on any page and right-click it:

- **Add to my palette** adds the selected tags to the **Inbox › Quick add**
  category of your active pack. The **Inbox** group is created at the end of
  the pack the first time; tags that are already somewhere in the pack are
  skipped. Move them to other categories later with **Edit** in the palette.
- **Blacklist tag** adds the selected tags to the AI tag blacklist. AI stops
  suggesting them at once, on every open tab.

Lines and commas always separate tags; inside them, the site profile's tag
separator applies, like in the tag field (with the default space, "blue eyes"
is two tags; with `, ` it is `blue_eyes`). A message at the bottom of the page
says what was added, what was already there, or that the selection had no
tags. Up to 100 tags at once.

Right-click a tag chip in the palette or in the AI suggestions (also in Focus
Mode) to open QuickTag's menu for that tag: **Blacklist tag**, and **Add to my
palette** when the tag is not in the active pack yet. Click outside the menu,
press Escape, or scroll to close it without doing anything. Edit or undo blacklisting with **Edit list** under **Settings › AI
suggestions › AI tag blacklist**.

Browsers group several menu items of one extension under its name, so the two
items may appear under **QuickTag LazyMod**. Pages that were open before
QuickTag was installed or updated need a reload for the message on the page;
the tags are saved either way.

## Switching, searching, and uninstalling tag packs

Click the tag pack selector (it shows the selected pack) to open the pack
list: every installed pack, local and from File Hub, with its source, group
count, and tag count. Type to filter by pack name, File Hub version, or any
group, category, or tag name (case-insensitive); a matching tag or category
is shown under the pack. Click a pack, or use the arrow keys and Enter, to
switch to it. Scrolling the list never scrolls the tagger or the page. `Esc`
or a click outside closes the list.

**Ghost scroll:** without opening the list, scroll the mouse wheel over the
pack selector (in the tagger or in Focus Mode) to flip through your packs: they slide past under the pointer
like a reel, so you can keep the mouse still. The pack under the pointer is
highlighted; click it to switch. Move the pointer away, wait a
moment, press `Esc`, or click elsewhere to close it without switching. Turn
it off in **Settings › Window & controls › Ghost scroll on the pack selector**.

**Uninstall** (in the list, or **Uninstall** in the palette header for the
selected pack) removes a pack right away and offers **Undo** for 5 seconds
below the pack selector. If the removed pack was selected, the next pack in
the list is selected. A pack installed from File Hub can also be uninstalled
from its card in the **Assets** tab, which then offers **Install** again.

## Focus Mode

Press `Ctrl+Shift+F` on any page, select the Focus Mode button next to the ghost
mode button in the tagger header, or select **Open** under **Settings › Focus
Mode**, to open a full-screen workspace:

- **Top bar:** the page host and site profile, the layout preset, the number
  of active and muted tags, the **Live sync** switch, and **Exit**. Muting a
  tag does not move anything on the screen.
- **Image:** the page image found by the site profile, fitted to the panel
  (images smaller than the panel are scaled up to fill it) or at 1:1, with
  its dimensions. Scroll to zoom around the pointer and drag to
  move the image; double-click, the zoom percentage, **Fit**, or **1:1** reset
  the view. When AI would analyze a video, this panel shows the **Video**
  instead, with **Play**/**Pause**, **Stop** (back to the start), a seek bar,
  mute, previous/next sampled frame, one-frame steps back and forward,
  **Capture frame** (adds the current frame and analyzes it), and **Analyze
  video** / **Stop analysis**. Below it, the sampled frames show their time
  and status. Click a frame to show it as an image in the panel; the
  **Video** / **Frame** switch in the panel header goes back and forth. In
  the frame view, previous/next show the neighboring frame. Select frames to
  **Analyze selected** again, or **Remove selected** (the suggestions are
  recombined right away). **Fit**, **1:1**, scroll to zoom, and drag work on
  the video and on frames like on images. A video that streams through the
  page's own player (MediaSource) cannot be copied: the panel then shows a
  live preview of the page's player, the note "Showing the page's player"
  appears in the header (hover it for why), and the controls drive the
  page's player.
- **Tags:** click a badge to mute it (it leaves the page's tag field but stays
  in the list) and click again to switch it back on; `×` removes it. Type in
  the input to add tags (Enter, space, or comma separate them). Next to the
  **Tags** heading: switch between **Badges** and **Raw text**, and the Sort
  (A–Z, Z–A, added order, or by pack group), Deduplicate, Copy (all active tags
  as one string, joined with the site's tag separator), and Clear buttons.
- **Palette:** laid out like the tagger palette: group tabs and category tabs,
  or **Flat view** (every category of the group under its label). **AI** runs
  the image analysis; its suggestions are the "AI" group at the start of the
  groups (shared with the tagger). Clicking a tag adds it or removes it;
  **+ All** adds every visible tag, or removes them when all are active.
  Search works exactly like in the tagger: the same fuzzy results in the same
  order, the first one highlighted, the arrow keys to move, `Enter` to add
  the highlighted tag (a muted tag is switched back on), and `Esc` to clear
  the search. You can also just start typing anywhere in Focus Mode outside
  a text field.

With **Live sync** on, the page's tag field follows every change, and edits
made on the page appear in Focus Mode. With it off, use **Apply to page** and
**Reload from page**. Muted tags are kept only until the page is reloaded.

`Esc` closes an open menu or dialog first, then clears a palette search, then
closes Focus Mode. Both shortcuts can
be changed in **Settings › Focus Mode**. By default the page handles keys
first, and QuickTag skips a shortcut the page already uses; turn on **Strict
shortcut capture** to let QuickTag handle its shortcuts before the page.
The default shortcuts are `Ctrl+Shift+F` (Focus Mode) and `Ctrl+Shift+L`
(ghost mode); on macOS they use the Control key, which the browser's own
shortcuts (Command) leave free. Versions before 2.0.0 used `Alt+A` and
`Ctrl+Shift+G`, which clash with browser access keys, macOS Option+A, and Find
previous; saved shortcuts still equal to those old defaults switch to the new
ones once, and shortcuts you changed are kept. Another extension can use the
same keys (for example, a password manager on `Ctrl+Shift+L`); change the
shortcut in Settings if one does.

**Focus Mode scale** (Settings › Focus Mode) follows **Window scale** by
default; turn off **Match window scale** to give Focus Mode its own size.

### Customizing the layout

Select **Customize** in the Focus Mode top bar. Each panel shows arrows that
move it (it swaps places with the panel in that direction) and **Width −/+**
and **Height −/+** buttons; a size button is disabled where the layout cannot
change that size (for example, a panel that spans the full width). Changes are
saved to the selected layout right away. Type a name and select **Save as new
layout** to add the arrangement to the **Layout** list. **Delete layout**
removes the selected saved layout (select it twice) and shows **Default**
again; the built-in layouts cannot be deleted. `Esc` or **Done** stops
customizing. **Reset to defaults** in the layout JSON dialog restores the
built-in layouts. Messages appear as a small notice at the bottom of the
screen and never move the panels.

### Focus Mode layout JSON

Select **Layout** in Focus Mode (or **Edit layout JSON** in Settings) to view,
edit, import, or export the layout. Each preset places the panels `topbar`,
`image`, `tags`, and `palette` on a CSS grid:

```json
{
  "version": 1,
  "activePreset": "default",
  "presets": {
    "default": {
      "name": "Default",
      "columns": "minmax(280px, 2fr) minmax(320px, 3fr)",
      "rows": "auto minmax(0, 1fr) minmax(0, 1.25fr)",
      "areas": ["topbar topbar", "image palette", "tags palette"],
      "panels": {
        "topbar": { "visible": true },
        "image": { "visible": true },
        "tags": { "visible": true },
        "palette": { "visible": true }
      }
    }
  }
}
```

`areas` lists the grid rows; each word is a panel or `.` for an empty cell,
every row needs the same number of cells, and each panel must form a
rectangle. `columns` and `rows` are CSS grid track sizes. A panel that is not
placed in `areas`, or has `"visible": false`, is hidden. Preset ids use
lowercase letters, digits, and hyphens. On narrow windows the panels are
stacked. The built-in presets are **Default**, **Wide palette**, and **Image
review**; **Reset to defaults** restores them.

## Assets (File Hub)

The **Assets** tab lists the QuickTag tag packs published on
[File Hub](https://showtimefox-file-hub.pages.dev/). Search by name, author,
or description, filter by category, and sort by update date, newest, score,
downloads, or name. **Install** adds the pack to your tag packs and selects
it; an installed pack shows **Installed**, and **Update** appears when File
Hub has a newer version (select it twice: updating replaces the installed
pack, including your edits to it). On each card, the eye button (**Preview
contents**) shows the groups, categories, and first tags of a package before
you install it, and the open-in-new-tab button (**Show in Hub**) opens the
package's page on File Hub. The refresh button
next to **Website** reloads the package list.

QuickTag contacts File Hub only when you open the Assets tab or select
**Refresh**. Package files are checked before anything is saved: at most
2 MB, matching the SHA-256 checksum published on File Hub, and valid tag pack
JSON. Only JSON tag packs can be installed. If QuickTag is not allowed to
access the download sites (Firefox lets you turn this off), a small QuickTag
window asks for access when you select **Install** or **Preview**; after you
allow it, the download continues. If the browser refuses, the card explains
where to allow access manually.

## Requirements

- Chrome or Firefox with Manifest V3 support.
- Access to the websites where you want to use the tagger.
- Optional: ComfyUI running locally at `http://127.0.0.1:8188`, with the
  [ComfyUI-WD14-Tagger](https://github.com/pythongosssss/ComfyUI-WD14-Tagger)
  custom node installed.

## Permissions

QuickTag asks only for what its features use:

| Permission | Why |
|---|---|
| `storage` | Saves palettes, site profiles, settings, and layouts in the browser. |
| `alarms` | Checks for updates every six hours. |
| `contextMenus` | **Add to my palette** and **Blacklist tag** on selected text. |
| Access to all websites (`<all_urls>`) | Shows the tagger on the pages you tag, fetches the page image for AI analysis (image hosts rarely allow other sites to read their images), checks the update Gist, and downloads File Hub packs. |
| `http://127.0.0.1:8188/*` | Talks to ComfyUI on your computer. It is listed on its own so AI analysis keeps working if you turn off access to all websites in Firefox. |

## Install

- **Chrome (Unpacked):** open `chrome://extensions`, enable **Developer mode**, click Load unpacked, and select the unpacked extension folder. Updates require clicking the reload button after rebuilding.
- **Firefox (Signed .xpi):** install the final signed .xpi file (downloaded from GitHub Releases or generated via Mozilla AMO) directly by dragging it into Firefox or using Install Add-on From File....
- **Firefox (Temporary debugging):** open `about:debugging#/runtime/this-firefox`, choose **Load
  Temporary Add-on...**, and select downloaded package (temporary add-ons are removed when Firefox closes).

Click the QuickTag LazyMod toolbar icon to open its control panel.

After changing the source files, click **Reload** for the extension on the
browser's extensions page, rebuild the relevant package, and refresh the
website where you are testing it. Temporary Firefox add-ons are removed when
Firefox closes. Unpacked extensions are not installed or updated automatically.

## Optional: enable AI image analysis

1. Install and start ComfyUI, making sure it is available at
   `http://127.0.0.1:8188`.
2. Install the **ComfyUI-WD14-Tagger** custom node using ComfyUI-Manager or the
   installation instructions in its
   [GitHub repository](https://github.com/pythongosssss/ComfyUI-WD14-Tagger).
3. Restart ComfyUI after installing the node.
4. Open a page with an image or video and select **AI** in the tag palettes.
   The suggested tags appear in the "AI" group at the start of the groups.
   See [Video analysis](#video-analysis) for videos.

The extension's **Docs** page (open **About**, then **Open the Docs**) has
step-by-step setup instructions and a Troubleshooting section.
Palette editing, tagging, and other non-AI features do not require ComfyUI.

## Checking for updates

The toolbar popup checks the configured public GitHub Gist for update metadata.
When it detects a newer version, the extension displays a **NEW** badge on its
toolbar icon, marks **Extension updates** in the popup with a small "new"
label, and provides a link to the GitHub release page.

This check does not install updates automatically. For an unpacked extension,
download the updated source, replace the local files, and reload the extension
from the browser's extensions page. A signed Firefox package (`.xpi`)
installed from a GitHub release updates itself: Firefox reads the
`update_url` in `manifest.json` (`firefox-updates.json` in the same Gist). The release page and its files must be
accessible to your GitHub account.

## Project notes

The extension is loaded directly from this folder and does not currently
require a JavaScript package manager or build step. See
[PROJECT.md](PROJECT.md) for additional project details and development notes.

## Source layout

- `manifest.json` is the single Manifest V3 manifest shared by Chrome and
  Firefox.
- `scripts/` contains ES modules: `content/` (the tagger, with `content/ui/`
  for its interface components), `background/` (messages, update checks,
  ComfyUI, File Hub), `editor/` (palette editor components), and `shared/` (constants,
  storage, and validation used by every context). `scripts/content.js` is a
  small loader that imports the content modules.
- `pages/` contains the extension pages and the tagger interface template.
- `styles/` is the stylesheet catalog, including `tagger.css`, page styles, and
  themes.
- `data/` contains built-in palette data; `assets/` contains extension images,
  the About page preview, and the Docs demo clips (`assets/docs/`).
  `node tools/docs-media/capture.mjs` records the preview and clips again
  from the real extension in headless Chrome.

The toolbar popup's **Global visibility** toggle immediately shows or hides
QuickTag across all open pages without reloading them. Newly opened pages use
the saved global visibility setting.

## Development

After changing JavaScript files, check the syntax of every script (Node.js 22
or later detects ES module syntax automatically):

```powershell
Get-ChildItem scripts -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }
```

Validate `manifest.json` as JSON and reload the unpacked extension in your
browser after making changes. Full AI analysis testing requires a running
ComfyUI instance with the WD14 Tagger node installed.

See [CHANGELOG.md](CHANGELOG.md) for project changes and [LICENCE](LICENCE) for
the MIT license.
