// Shared constants for every extension context (content, background, pages).
// Must not touch `window` or `document` at module level: the background
// service worker imports this file too.

export const LOG_PREFIX = "[QuickTag]";

export const STORAGE_KEY_PREFIX = "lazymod_";

export const STORAGE_KEYS = Object.freeze({
  enabled: "lazymod_enabled",
  palettes: "lazymod_global_palettes",
  siteConfigs: "lazymod_global_site_configs",
  // Profile keys in order (Chrome's storage returns object keys sorted).
  siteProfileOrder: "lazymod_site_profile_order",
  aiBlacklist: "lazymod_global_ai_blacklist",
  builtinPaletteOverride: "lazymod_builtin_palette_override",
  theme: "lazymod_theme",
  customAccent: "lazymod_custom_accent",
  scale: "lazymod_scale",
  ghostMode: "lazymod_ghost_mode",
  ghostHoldMode: "lazymod_ghost_hold_mode",
  ghostShortcut: "lazymod_ghost_shortcut",
  // Which default shortcuts the saved shortcuts were migrated to (SHORTCUT_DEFAULTS_VERSION).
  shortcutDefaultsVersion: "lazymod_shortcut_defaults_version",
  windowSize: "lazymod_win_size",
  windowPosition: "lazymod_win_pos",
  // The Default AI confidence threshold (groups without their own value use it).
  aiThreshold: "lazymod_ai_threshold",
  // Thresholds per AI tag group: { general?, character? } (shared/ai-thresholds.js).
  aiGroupThresholds: "lazymod_ai_group_thresholds",
  // Seconds between video frames sampled for AI analysis (a profile can override it).
  videoSampleInterval: "lazymod_video_sample_interval",
  // Focus Mode: shortcuts + capture priority, layout JSON, and view preferences.
  focusSettings: "lazymod_focus_settings",
  focusLayout: "lazymod_focus_layout",
  focusPrefs: "lazymod_focus_prefs",
  // Packs installed from File Hub: { [hubPackageId]: { packId, version, sha256, name, installedAt } }.
  hubPackages: "lazymod_hub_packages",
  // Settings › Reduce visual effects (no blur, shadows, or animations).
  reducedEffects: "lazymod_reduced_effects",
  /** Ghost scroll on the pack switcher (wheel over it opens a floating list); default true. */
  ghostScroll: "lazymod_ghost_scroll",
  // Per-origin layout: `${siteLayoutPrefix}${encodeURIComponent(origin)}`.
  siteLayoutPrefix: "lazymod_site_layout_",
});

// Keys from older versions that can still appear in imported backups. They are
// validated on import but no longer drive any behavior.
export const LEGACY_STORAGE_KEYS = Object.freeze({
  docked: "lazymod_docked",
  dockPosition: "lazymod_dock_position",
  domainMode: "lazymod_domain_mode",
  domains: "lazymod_domains",
  siteBlacklist: "lazymod_site_blacklist",
});

export const MESSAGE_ACTIONS = Object.freeze({
  checkUpdates: "check_updates",
  analyzeImage: "analyze_image",
  analysisProgress: "analysis_progress",
  openAboutPage: "open_about_page",
  // `{ mode, packId }`: one of EDITOR_MODES (shared/editor-pages.js).
  openEditor: "open_editor",
  fileHubCatalogue: "file_hub_catalogue",
  fileHubDownload: "file_hub_download",
  fileHubRequestPermission: "file_hub_request_permission",
  fileHubPermissionResult: "file_hub_permission_result",
  // Background → content: a context menu tag action (`menuItemId`, `selectionText`).
  tagAction: "tag_action",
});

// Browser context menu items on selected text (background/context-menus.js).
export const CONTEXT_MENU_IDS = Object.freeze({
  quickAdd: "lazymod-quick-add",
  blacklist: "lazymod-blacklist-tag",
});

export const THEME_NAMES = Object.freeze(["dark", "light", "femboy", "halloween", "minimalistic", "cyberpunk", "custom"]);
export const DEFAULT_THEME = "dark";
export const DEFAULT_CUSTOM_ACCENT = "#7cafff";
export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const DOCK_EDGES = Object.freeze(["left", "right", "top", "bottom"]);
export const DEFAULT_DOCK_EDGE = "right";
export const DEFAULT_WINDOW_POSITION = Object.freeze({ top: "100px", left: "100px" });
// Default shortcuts avoid keys the browsers and operating systems use:
// Chrome and Firefox take most Ctrl+Shift+letter keys (Ctrl+Shift+G is Find
// previous in both); Alt+letter is a page access key in Chrome and opens menus;
// on macOS, Option+letter types a character (Option+A is "å", "ą" on the
// Polish Pro layout). Ctrl+Shift+F and Ctrl+Shift+L are free in both
// browsers on Windows, Linux, and macOS (where they use the Control key, and
// the browsers use Command).
export const DEFAULT_GHOST_SHORTCUT = Object.freeze({ ctrl: true, alt: false, shift: true, meta: false, key: "l" });

export const DEFAULT_FOCUS_SETTINGS = Object.freeze({
  toggleShortcut: Object.freeze({ ctrl: true, alt: false, shift: true, meta: false, key: "f" }),
  closeShortcut: Object.freeze({ ctrl: false, alt: false, shift: false, meta: false, key: "escape" }),
  // false: the page handles keys first (QuickTag skips keys the page already
  // handled). true: QuickTag captures its shortcuts before page handlers.
  strictCapture: false,
});

/**
 * Version 2 (QuickTag 2.0.0) replaced the defaults of version 1: ghost mode
 * Ctrl+Shift+G and the Focus Mode toggle Alt+A. A saved shortcut equal to an
 * old default is moved to the new default once (`migrateShortcutDefaults`);
 * any other saved shortcut is kept.
 */
export const SHORTCUT_DEFAULTS_VERSION = 2;
export const LEGACY_DEFAULT_SHORTCUTS = Object.freeze({
  ghost: Object.freeze({ ctrl: true, alt: false, shift: true, meta: false, key: "g" }),
  focusToggle: Object.freeze({ ctrl: false, alt: true, shift: false, meta: false, key: "a" }),
});

export const DEFAULT_FOCUS_PREFS = Object.freeze({
  liveSync: true,
  // "window" follows the tagger's Window scale; a number is a fixed scale.
  scale: "window",
  // Palette Flat view (every category of a group, with labels).
  paletteFlat: false,
  tagView: "badges",
  imageZoom: "fit",
});
export const FOCUS_TAG_VIEWS = Object.freeze(["badges", "raw"]);
export const FOCUS_IMAGE_ZOOMS = Object.freeze(["fit", "actual"]);
// Mirrors the min/max of #lm-focus-scale in pages/popup.html.
export const FOCUS_SCALE_RANGE = Object.freeze({ min: 0.75, max: 1.5 });

export const FALLBACK_SITE_KEY = ".*";
export const SITE_SELECTOR_KEYS = Object.freeze(["tagInputSelector", "imgSelector", "linkSelector", "videoSelector"]);

const DEFAULT_SITE_CONFIGS = Object.freeze({
  [FALLBACK_SITE_KEY]: Object.freeze({
    urlPattern: FALLBACK_SITE_KEY,
    tagInputSelector: "#tags, #post_tag_string, textarea[name='tags'], input[name='tags']",
    imgSelector: "#image, .main-image, img:not([src^='data:image/svg'])",
    linkSelector: "a.image-link, input[name='source'], input[name='file_url']",
    videoSelector: "video",
    isXPath: false,
  }),
});

/** Returns a fresh, mutable copy of the default site profiles. */
export function createDefaultSiteConfigs() {
  return structuredClone(DEFAULT_SITE_CONFIGS);
}

export const DEFAULT_PALETTE_FILES = Object.freeze({
  "default-character": "data/character.json",
  "default-anthro": "data/anthro.json",
});

export const DEFAULT_AI_BLACKLIST = Object.freeze([
  "uncensored",
  "censored",
  "furry_with_furry",
  "explicit",
  "yaoi",
  "bara",
  "questionable",
  "hetero",
  "realistic",
  "sensitive",
  "two-tone_fur",
  "watermark",
  "artist_name",
  "pubic_hair",
  "loli",
  "interspecies",
  "furry_with_non-furry",
  "english_text",
]);

// Ranges mirror the min/max of the matching controls in pages/popup.html.
export const SCALE_RANGE = Object.freeze({ min: 0.75, max: 1.3 });
export const AI_THRESHOLD_RANGE = Object.freeze({ min: 0.1, max: 0.95 });

export const BACKUP_FORMAT = "quicktag-lazymod-backup";
export const BACKUP_VERSION = 1;

// Changing the ComfyUI host or port also requires updating `host_permissions`
// in manifest.json. The browser tests rewrite COMFYUI_BASE_URL in their
// temporary copy (to a mock server): keep it a single-line string literal.
export const COMFYUI_BASE_URL = "http://127.0.0.1:8188";
export const WD14_NODE_TYPE = "WD14Tagger|pysssss";
// Largest image sent to ComfyUI, fetched or captured from the page.
export const MAX_ANALYSIS_IMAGE_BYTES = 32 * 1024 * 1024;
// Video frame sampling for AI analysis (seconds; whole numbers). `maxFrames`
// caps one automatic run: longer videos are sampled at a wider interval.
export const VIDEO_SAMPLING = Object.freeze({ defaultInterval: 10, minInterval: 1, maxInterval: 3600, maxFrames: 40 });

// File Hub (Assets tab). The background script fetches the catalogue and
// package files (the download endpoints send no CORS headers); the
// `<all_urls>` host permission covers the hub and GitHub release downloads.
// The browser tests rewrite FILE_HUB_BASE_URL in their temporary copy.
export const FILE_HUB_BASE_URL = "https://showtimefox-file-hub.pages.dev/";
export const FILE_HUB = Object.freeze({
  appId: "quicktag",
  cataloguePath: "api/v1/packages",
  downloadPath: "api/download/",
  /** Largest accepted catalogue response and package file. */
  maxCatalogueBytes: 5 * 1024 * 1024,
  maxPackageBytes: 2 * 1024 * 1024,
  requestTimeoutMs: 20000,
  /** The background reuses a fetched catalogue this long (the hub caches 120 s). */
  catalogueTtlMs: 2 * 60 * 1000,
});
