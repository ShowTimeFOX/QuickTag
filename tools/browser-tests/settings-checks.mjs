// Settings checks shared by chrome.mjs and firefox.mjs: site profile saving
// (element picker, per-site profile that stays active, the ".*" fallback and
// other hosts left unchanged), page and section profiles next to the site
// profile (Add profile for: scope, priority order), tag separator,
// Reduce visual effects, and the File Hub permission page.
import { sleep } from "./pages.mjs";
import { ROOT, READY, waitFor } from "./checks.mjs";

const SHOW_SETTINGS = `(() => {
  const root = ${ROOT};
  if (root.querySelector("#lazymod-window").hidden) root.querySelector("#lm-show-tagger").click();
  root.querySelector("#lm-tab-btn-sites").click();
  return true;
})()`;
const SHOW_TAGGING = `(() => { ${ROOT}.querySelector("#lm-tab-btn-main").click(); return true; })()`;
const PROFILE = `(() => {
  const root = ${ROOT};
  return {
    badge: root.querySelector("#lm-active-badge").textContent,
    profile: root.querySelector("#lm-settings-profile").textContent,
    pattern: root.querySelector("#lm-settings-pattern").textContent,
    tagSelector: root.querySelector("#lm-settings-tag-selector").textContent,
    imgSelector: root.querySelector("#lm-settings-img-selector").textContent,
    separator: root.querySelector("#lm-tag-separator").value,
    addLabel: root.querySelector("#lm-add-current-site").textContent.trim(),
    addDisabled: root.querySelector("#lm-add-current-site").disabled,
    scope: root.querySelector("#lm-add-profile-scope").value,
    scopes: [...root.querySelectorAll("#lm-add-profile-scope option")].map((option) => ({ value: option.value, text: option.textContent, disabled: option.disabled })),
    matches: root.querySelector("#lm-settings-matches").textContent,
    status: root.querySelector("#lm-config-status").textContent,
    field: document.getElementById("tags")?.value ?? "",
    counter: root.querySelector("#lm-tag-count-badge").textContent,
  };
})()`;
const setSeparator = (value) =>
  `(() => { const input = ${ROOT}.querySelector("#lm-tag-separator"); input.focus(); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event("change", { bubbles: true })); input.blur(); return true; })()`;
const EFFECTS = `(() => {
  const host = document.getElementById("quicktag-extension-root");
  const root = host.shadowRoot;
  const button = root.querySelector("#lm-view-main .lazymod-btn");
  const focus = root.querySelector("#lm-focus-root");
  return {
    hostClass: host.classList.contains("lm-reduced-effects"),
    checked: root.querySelector("#lm-reduce-effects").checked,
    buttonTransition: getComputedStyle(button).transitionDuration,
    windowBlur: getComputedStyle(root.querySelector("#lazymod-window")).backdropFilter || "none",
    focusBlur: focus && !focus.hidden ? getComputedStyle(focus).backdropFilter || "none" : null,
  };
})()`;
const CLICK_REDUCE = `(() => { ${ROOT}.querySelector("#lm-reduce-effects").click(); return true; })()`;
const FOCUS_KEY = `(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "F", code: "KeyF", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true, composed: true })); return true; })()`;
const ESC_FOCUS = `(() => { ${ROOT}.querySelector("#lm-focus-root").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true, composed: true })); return true; })()`;

export async function runSettingsChecks({ open, evaluate, check, origin }) {
  const host = new URL(origin).host;
  const page = await open(`${origin}/plain`);
  await waitFor(evaluate, page, READY, Boolean, 10000);
  await evaluate(page, SHOW_SETTINGS);
  const start = await evaluate(page, PROFILE);

  // Picking an element on the ".*" fallback saves it into a new profile for this site.
  await evaluate(page, `(() => { ${ROOT}.querySelector('[data-pick-type="tagInputSelector"]').click(); return true; })()`);
  await sleep(200);
  await evaluate(page, `(() => { document.getElementById("tags").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); return true; })()`);
  const picked = await waitFor(evaluate, page, PROFILE, (state) => state.profile === host && state.tagSelector === "#tags");
  await sleep(2000); // storage echo and the 1.5 s page watcher must not switch profiles
  const later = await evaluate(page, PROFILE);
  check(
    "Profiles: a pick on the .* fallback saves into a new profile for this site (host with port), which stays active",
    start.profile === ".*" &&
      start.addLabel === "＋ Add" &&
      !start.addDisabled &&
      start.scope === "site" &&
      start.scopes.map((scope) => scope.text).join("|") === `Whole site: ${host}|Section: /plain/…|This page only: /plain` &&
      start.matches === "None" &&
      picked.scope === "section" &&
      picked.scopes[0].disabled &&
      /\(in use\)$/.test(picked.scopes[0].text) &&
      picked.matches === ".*" &&
      picked.badge === host &&
      picked.tagSelector === "#tags" &&
      picked.imgSelector === start.imgSelector &&
      new RegExp(picked.pattern, "i").test(`${origin}/plain`) &&
      new RegExp(picked.pattern, "i").test(`${origin}/csp?x=1`) &&
      later.profile === host &&
      later.tagSelector === "#tags",
    { start: start.profile, picked, later: later.profile },
  );

  // Tag separator: saved in this site's profile, used to write and read the field.
  await evaluate(page, setSeparator(", "));
  await waitFor(evaluate, page, PROFILE, (state) => state.separator === ", ");
  await evaluate(page, SHOW_TAGGING);
  await evaluate(page, `(() => { const field = document.getElementById("tags"); field.value = ""; field.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  const chips = await evaluate(page, `(() => { const chips = [...${ROOT}.querySelectorAll("#lm-user-chips .lazymod-chip")].slice(0, 2); chips.forEach((chip) => chip.click()); return chips.map((chip) => chip.dataset.tag); })()`);
  const joined = await evaluate(page, PROFILE);
  await evaluate(page, `(() => { const field = document.getElementById("tags"); field.value = "one_tag, two tag ,three"; field.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  await sleep(200);
  const parsedCount = (await evaluate(page, PROFILE)).counter;

  // Saved: a new tab on another page of the same site uses the same profile.
  const other = await open(`${origin}/csp`);
  await waitFor(evaluate, other, READY, Boolean, 10000);
  await evaluate(other, SHOW_SETTINGS);
  const otherProfile = await waitFor(evaluate, other, PROFILE, (state) => state.profile === host);
  check(
    "Tag separator: saved per site profile, joins tags in the page field, and parses it; persists on other pages of the site",
    chips.length === 2 &&
      joined.field === `${chips[0]}, ${chips[1]}` &&
      parsedCount === "Tags: 3" &&
      otherProfile.profile === host &&
      otherProfile.separator === ", " &&
      otherProfile.tagSelector === "#tags",
    { chips, field: joined.field, parsedCount, other: otherProfile },
  );

  // The pick and the separator changed only this host's profile: the same
  // server under another host name still uses the untouched ".*" fallback.
  const otherHost = await open(`${origin.replace("127.0.0.1", "localhost")}/plain`);
  await waitFor(evaluate, otherHost, READY, Boolean, 10000);
  await evaluate(otherHost, SHOW_SETTINGS);
  const fallback = await evaluate(otherHost, PROFILE);
  check(
    "Profiles: picks and the separator on one site leave the .* fallback (used by another host) unchanged",
    fallback.profile === ".*" && fallback.tagSelector === start.tagSelector && fallback.separator === "" && !fallback.addDisabled,
    { start: { tagSelector: start.tagSelector }, fallback },
  );

  await evaluate(page, SHOW_SETTINGS);
  await evaluate(page, setSeparator(""));
  const reset = await waitFor(evaluate, page, PROFILE, (state) => state.separator === "");

  // Reduce visual effects: one switch for the tagger and Focus Mode, saved globally.
  const effectsBefore = await evaluate(page, EFFECTS);
  await evaluate(page, CLICK_REDUCE);
  const effectsOn = await evaluate(page, EFFECTS);
  await evaluate(page, FOCUS_KEY);
  const effectsFocus = await waitFor(evaluate, page, EFFECTS, (state) => state.focusBlur !== null);
  await evaluate(page, ESC_FOCUS);
  const synced = await waitFor(evaluate, other, EFFECTS, (state) => state.hostClass);
  await evaluate(page, CLICK_REDUCE);
  const effectsOff = await waitFor(evaluate, page, EFFECTS, (state) => !state.hostClass);
  check(
    "Reduce visual effects: turns off transitions and blur in the tagger and Focus Mode, syncs to other tabs, and turns back on",
    reset.separator === "" &&
      !effectsBefore.hostClass &&
      effectsBefore.buttonTransition !== "0s" &&
      effectsOn.hostClass &&
      effectsOn.checked &&
      effectsOn.buttonTransition === "0s" &&
      effectsOn.windowBlur === "none" &&
      effectsFocus.focusBlur === "none" &&
      synced.hostClass &&
      !effectsOff.hostClass &&
      effectsOff.buttonTransition !== "0s",
    { effectsBefore, effectsOn, effectsFocus, synced: synced.hostClass, effectsOff },
  );

  await runPageProfileChecks({ open, evaluate, check, origin, host });
  await runDockedProfileSummaryCheck({ evaluate, check }, page);
}

const chooseScope = (scope) => `(() => {
  const root = ${ROOT};
  const select = root.querySelector("#lm-add-profile-scope");
  select.value = ${JSON.stringify(scope)};
  select.dispatchEvent(new Event("change", { bubbles: true }));
  const button = root.querySelector("#lm-add-current-site");
  if (button.disabled) return false;
  button.click();
  return true;
})()`;
const pickTagField = (id) => `(() => {
  ${ROOT}.querySelector('[data-pick-type="tagInputSelector"]').click();
  setTimeout(() => document.getElementById(${JSON.stringify(id)}).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })), 150);
  return true;
})()`;

/**
 * Page and section profiles on a site that has a site profile: gallery pages
 * (/gallery/<id>) have another layout than the rest of the site. A "Pages like
 * this" profile covers every gallery page and gets its own tag field; the rest
 * of the site keeps the site profile. Narrower profiles always come first:
 * "This page only" wins over "Pages like this", and a broader Section profile
 * added later is placed after them.
 */
async function runPageProfileChecks({ open, evaluate, check, origin, host }) {
  const openSettings = async (path, predicate = () => true) => {
    const page = await open(`${origin}${path}`);
    await waitFor(evaluate, page, READY, Boolean, 10000);
    await evaluate(page, SHOW_SETTINGS);
    return { page, state: await waitFor(evaluate, page, PROFILE, predicate) };
  };
  const similarKey = `${host}/gallery/:id`;

  const { page: gallery, state: before } = await openSettings("/gallery/101", (state) => state.profile === host);
  await evaluate(gallery, chooseScope("similar"));
  const added = await waitFor(evaluate, gallery, PROFILE, (state) => state.profile === similarKey && /saved and used here/.test(state.status));
  await evaluate(gallery, pickTagField("gallery-tags"));
  const picked = await waitFor(evaluate, gallery, PROFILE, (state) => state.tagSelector === "#gallery-tags");
  const { state: otherGallery } = await openSettings("/gallery/202", (state) => state.profile === similarKey);
  const { state: rest } = await openSettings("/plain", (state) => state.profile === host);
  check(
    "Profiles: on a page with another layout, Add profile for › Pages like this creates a profile for every similar page (/gallery/:id) that wins over the site profile; its picks apply to those pages only",
    before.scopes.map((scope) => scope.text).join("|") === `Whole site: ${host} (in use)|Section: /gallery/…|Pages like this: /gallery/:id|This page only: /gallery/101` &&
      before.scope === "section" &&
      added.profile === similarKey &&
      added.matches === `${host} › .*` &&
      new RegExp(added.pattern, "i").test(`${origin}/gallery/999?page=2`) &&
      !new RegExp(added.pattern, "i").test(`${origin}/gallery`) &&
      picked.profile === similarKey &&
      otherGallery.tagSelector === "#gallery-tags" &&
      rest.profile === host &&
      rest.tagSelector === "#tags",
    { before: { scopes: before.scopes, scope: before.scope }, added: { profile: added.profile, pattern: added.pattern, matches: added.matches, status: added.status }, picked: picked.tagSelector, otherGallery: { profile: otherGallery.profile, tagSelector: otherGallery.tagSelector }, rest: { profile: rest.profile, tagSelector: rest.tagSelector } },
  );

  // This page only beats Pages like this; a Section profile added afterwards goes after both.
  const { page: page202 } = await openSettings("/gallery/202", (state) => state.profile === similarKey);
  await evaluate(page202, chooseScope("page"));
  const exact = await waitFor(evaluate, page202, PROFILE, (state) => state.profile === `${host}/gallery/202`);
  await evaluate(page202, chooseScope("section"));
  const section = await waitFor(evaluate, page202, PROFILE, (state) => /still comes first/.test(state.status));
  const { state: reloaded } = await openSettings("/gallery/202", (state) => state.profile === `${host}/gallery/202`);
  const { state: page303 } = await openSettings("/gallery/303", (state) => state.profile === similarKey);
  check(
    "Profiles: This page only wins over Pages like this; a broader Section profile added later is placed after them (the page keeps its profile, the order lists narrower profiles first)",
    exact.profile === `${host}/gallery/202` &&
      exact.matches === `${similarKey} › ${host} › .*` &&
      exact.tagSelector === "#gallery-tags" &&
      section.profile === `${host}/gallery/202` &&
      reloaded.matches === `${similarKey} › ${host}/gallery/* › ${host} › .*` &&
      reloaded.scopes.every((scope) => scope.disabled) &&
      reloaded.addDisabled &&
      page303.profile === similarKey,
    { exact: { profile: exact.profile, matches: exact.matches }, section: { profile: section.profile, status: section.status }, reloaded: { profile: reloaded.profile, matches: reloaded.matches, addDisabled: reloaded.addDisabled }, page303: page303.profile },
  );
}

/**
 * Settings › Current page profile while docked (narrow): the Matched profile
 * and URL pattern rows (labels and values) stay inside the summary box, and
 * nothing in it scrolls horizontally. The profile here has a long generated
 * URL pattern; a very long profile name is tried too.
 */
const SUMMARY_LAYOUT = `(() => {
  const root = ${ROOT};
  const win = root.querySelector("#lazymod-window");
  const summary = root.querySelector(".lazymod-settings-summary");
  const box = summary.getBoundingClientRect();
  const style = getComputedStyle(summary);
  const inner = { left: box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft), right: box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight) };
  const view = root.querySelector("#lm-view-sites").getBoundingClientRect();
  const parts = ["#lm-settings-profile", "#lm-settings-pattern"].flatMap((id) => {
    const value = root.querySelector(id);
    const row = value.closest(".lazymod-settings-row");
    return [row, row.firstElementChild, value].map((element) => {
      const rect = element.getBoundingClientRect();
      return { id: id + (element === row ? " row" : element === value ? " value" : " label"), left: Math.round(rect.left * 10) / 10, right: Math.round(rect.right * 10) / 10, inside: rect.left >= inner.left - 0.5 && rect.right <= inner.right + 0.5, scrolls: element.scrollWidth > element.clientWidth + 1 && element !== value };
    });
  });
  return {
    docked: win.classList.contains("docked"),
    scale: root.querySelector("#lm-scale-slider").value,
    summary: { left: Math.round(inner.left), right: Math.round(inner.right), scrolls: summary.scrollWidth > summary.clientWidth + 1, inView: box.left >= view.left - 0.5 && box.right <= view.right + 0.5 },
    viewScrolls: root.querySelector("#lm-view-sites").scrollWidth > root.querySelector("#lm-view-sites").clientWidth + 1,
    pattern: root.querySelector("#lm-settings-pattern").textContent,
    profile: root.querySelector("#lm-settings-profile").textContent,
    parts,
  };
})()`;
const setScale = (value) => `(() => {
  const slider = ${ROOT}.querySelector("#lm-scale-slider");
  slider.value = ${JSON.stringify(String(value))};
  slider.dispatchEvent(new Event("input", { bubbles: true }));
  slider.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
})()`;
const setDocked = (docked) => `(() => { const root = ${ROOT}; if (root.querySelector("#lazymod-window").classList.contains("docked") !== ${docked}) root.querySelector("#lm-dock-btn").click(); return true; })()`;
const fits = (layout) => layout.docked && layout.parts.every((part) => part.inside && !part.scrolls) && !layout.summary.scrolls && layout.summary.inView && !layout.viewScrolls;

async function runDockedProfileSummaryCheck({ evaluate, check }, page) {
  await evaluate(page, SHOW_SETTINGS);
  await evaluate(page, setDocked(true));
  await sleep(300);
  const docked = await evaluate(page, SUMMARY_LAYOUT);
  await evaluate(page, setScale(1.3));
  await sleep(300);
  const dockedLarge = await evaluate(page, SUMMARY_LAYOUT);
  // A very long profile name (display only; nothing is saved).
  await evaluate(page, `(() => { ${ROOT}.querySelector("#lm-settings-profile").textContent = "a-very-long-profile-name-without-any-spaces.example.com:8080"; return true; })()`);
  const longName = await evaluate(page, SUMMARY_LAYOUT);
  await evaluate(page, setScale(1));
  await evaluate(page, setDocked(false));
  await evaluate(page, SHOW_SETTINGS);
  check(
    "Settings (docked): Matched profile and URL pattern stay inside the profile summary (no horizontal overflow), also at 130% scale and with a long profile name",
    docked.pattern.length > 30 && fits(docked) && fits(dockedLarge) && fits(longName),
    { docked, dockedLarge: { scale: dockedLarge.scale, summary: dockedLarge.summary, bad: dockedLarge.parts.filter((part) => !part.inside || part.scrolls) }, longName: { summary: longName.summary, bad: longName.parts.filter((part) => !part.inside || part.scrolls) } },
  );
}

const PERMISSION_STATE = `(() => ({
  origins: [...document.querySelectorAll("#permission-origins li")].map((item) => item.textContent),
  allowDisabled: document.getElementById("permission-allow").disabled,
  status: document.getElementById("permission-status").textContent,
  state: document.getElementById("permission-status").dataset.state || "",
}))()`;
/**
 * `openPage(query)` opens pages/permissions.html?query and returns a handle.
 * `clickAsUser(handle, expression)` runs `expression` with user activation.
 * permissions.request() needs a user gesture: Chrome accepts the DevTools
 * `userGesture` flag, but Firefox only accepts real input, which BiDi cannot
 * send to privileged moz-extension pages. There (`realGesture: false`) the
 * request is refused, which checks the explained manual fallback instead.
 */
export async function runPermissionPageChecks({ openPage, evaluate, clickAsUser, check, origin, realGesture = true }) {
  const allowed = `${new URL(origin).origin}/*`;
  const valid = await openPage(new URLSearchParams({ origins: JSON.stringify([allowed]), packageId: "good", purpose: "install" }).toString());
  const shown = await waitFor(evaluate, valid, PERMISSION_STATE, (state) => state.origins.length > 0, 8000);
  await clickAsUser(valid, `document.getElementById("permission-allow").click()`);
  // Access to the test server is already granted, so the browser answers without a prompt.
  const granted = await waitFor(evaluate, valid, PERMISSION_STATE, (state) => state.state === "success" || state.state === "error", 8000);
  const invalid = await openPage(new URLSearchParams({ origins: JSON.stringify(["http://evil.example/*", "<all_urls>"]), packageId: "x", purpose: "install" }).toString());
  const rejected = await waitFor(evaluate, invalid, PERMISSION_STATE, (state) => Boolean(state.status), 8000);
  check(
    realGesture
      ? "Permission page: lists the requested sites, asks the browser on a user click, and rejects invalid requests"
      : "Permission page: lists the requested sites, explains the manual fallback when the browser refuses, and rejects invalid requests",
    shown.origins.join() === new URL(origin).origin &&
      !shown.allowDisabled &&
      (realGesture
        ? granted.state === "success" && /Access granted/.test(granted.status)
        : granted.state === "error" && /about:addons › QuickTag LazyMod › Permissions/.test(granted.status) && !granted.allowDisabled) &&
      rejected.allowDisabled &&
      rejected.state === "error" &&
      rejected.origins.length === 0,
    { shown, granted, rejected },
  );
}
