// QuickTag's own context menu for tag chips (palette and AI suggestions, in
// the tagger and in Focus Mode): right-click a chip to open it at the
// pointer, then choose an action explicitly:
// - Blacklist tag (AI stops suggesting it; disabled when already listed)
// - Add to my palette (Inbox › Quick add of the active pack; only for tags
//   not in that pack yet, e.g. AI suggestions)
//
// The menu lives in the shadow root outside the tagger window (moved last on
// open, so it is above Focus Mode) and copies the window's theme colors. It
// closes on an action, a click outside, Escape, scrolling, resizing, or when
// the page loses focus. While it is open, `state.chipMenuOpen` keeps Focus
// Mode's shortcuts (Esc) from acting on the same key.
import { formatTag } from "../../shared/tags.js";
import { QUICK_ADD_CATEGORY, QUICK_ADD_GROUP } from "../../shared/tag-actions.js";
import { state } from "../state.js";
import { on, EVENTS } from "../events.js";
import { getActivePack } from "../palettes.js";
import { blacklistTags, quickAddTags } from "../tag-actions.js";
import { el, button, ICONS } from "./dom.js";
import { $, shell } from "./shell.js";

const THEME_VARIABLES = ["--lm-accent", "--lm-bg", "--lm-border", "--lm-muted", "--lm-surface", "--lm-surface-raised", "--lm-text", "--lm-theme-hover"];
const EDGE_GAP = 6;

let menu = null;
let closeMenu = null;

on(EVENTS.extensionHidden, () => closeMenu?.());

function packHasTag(tag) {
  const groups = getActivePack()?.groups;
  if (!groups) return false;
  return Object.values(groups).some((categories) => Object.values(categories).some((tags) => Array.isArray(tags) && tags.some((item) => formatTag(item) === tag)));
}

function copyTheme(target) {
  const source = $("#lazymod-window");
  if (!source) return;
  const computed = getComputedStyle(source);
  THEME_VARIABLES.forEach((name) => {
    const value = computed.getPropertyValue(name).trim();
    if (value) target.style.setProperty(name, value);
    else target.style.removeProperty(name);
  });
}

/** Keeps the menu inside the viewport, opening up/left of the pointer when needed. */
function place(element, x, y) {
  const { width, height } = element.getBoundingClientRect();
  const left = x + width + EDGE_GAP > window.innerWidth ? Math.max(EDGE_GAP, x - width) : x;
  const top = y + height + EDGE_GAP > window.innerHeight ? Math.max(EDGE_GAP, y - height) : y;
  element.style.left = `${Math.round(left)}px`;
  element.style.top = `${Math.round(top)}px`;
}

function buildItems(tag, close) {
  const blacklisted = state.tagBlacklist.includes(tag);
  const blacklist = button(blacklisted ? "Already blacklisted" : "Blacklist tag", {
    iconPath: ICONS.close,
    className: "lazymod-chip-menu-item is-danger",
    title: blacklisted ? "This tag is already in the AI tag blacklist." : "Add this tag to the AI tag blacklist: AI will not suggest it again.",
    attrs: { role: "menuitem" },
  });
  blacklist.disabled = blacklisted;
  blacklist.addEventListener("click", () => {
    close();
    blacklistTags([tag]);
  });
  const items = [blacklist];
  const pack = getActivePack();
  if (!packHasTag(tag)) {
    const add = button("Add to my palette", {
      iconPath: ICONS.upload,
      className: "lazymod-chip-menu-item",
      title: `Add this tag to ${QUICK_ADD_GROUP} › ${QUICK_ADD_CATEGORY}${pack?.name ? ` in ${pack.name}` : ""}.`,
      attrs: { role: "menuitem" },
    });
    add.addEventListener("click", () => {
      close();
      quickAddTags([tag]);
    });
    items.push(add);
  }
  return items;
}

/** Opens the menu for `tag` at the pointer (client coordinates). Replaces an open menu. */
export function openChipMenu(tag, x, y) {
  closeMenu?.();
  const tagName = formatTag(tag);
  if (!tagName || !shell.root) return;
  const listeners = new AbortController();
  const close = () => {
    if (closeMenu !== close) return;
    closeMenu = null;
    listeners.abort();
    menu.hidden = true;
    menu.replaceChildren();
    state.chipMenuOpen = false;
  };
  menu ??= el("div", { className: "lazymod-chip-menu", id: "lm-chip-menu", attrs: { role: "menu" } });
  menu.setAttribute("aria-label", `Actions for ${tagName}`);
  const items = buildItems(tagName, close);
  menu.replaceChildren(el("div", { className: "lazymod-chip-menu-title", text: tagName, title: tagName }), ...items);
  copyTheme(menu);
  shell.root.append(menu);
  menu.hidden = false;
  menu.style.left = "0px";
  menu.style.top = "0px";
  place(menu, x, y);
  closeMenu = close;
  state.chipMenuOpen = true;

  const { signal } = listeners;
  const inside = (event) => event.composedPath().includes(menu);
  // Outside presses close it (the press still reaches its target).
  window.addEventListener("pointerdown", (event) => !inside(event) && close(), { capture: true, signal });
  // A right-click elsewhere closes it too; on another chip the chip opens a new menu.
  window.addEventListener("contextmenu", (event) => !inside(event) && close(), { capture: true, signal });
  menu.addEventListener("contextmenu", (event) => event.preventDefault(), { signal });
  // Scrolling the page or any QuickTag scroll area, resizing, or leaving the page.
  window.addEventListener("scroll", close, { capture: true, signal });
  shell.root.addEventListener("scroll", close, { capture: true, signal });
  window.addEventListener("wheel", (event) => !inside(event) && close(), { capture: true, passive: true, signal });
  window.addEventListener("resize", close, { signal });
  window.addEventListener("blur", close, { signal });
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
        return;
      }
      if (!inside(event)) return;
      // Keys pressed in the menu do not reach page or tagger shortcuts.
      event.stopPropagation();
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const enabled = items.filter((item) => !item.disabled);
        const index = enabled.indexOf(shell.root.activeElement);
        enabled[(index + (event.key === "ArrowDown" ? 1 : enabled.length - 1)) % enabled.length]?.focus();
      } else if (event.key === "Tab") {
        event.preventDefault();
      }
    },
    { capture: true, signal },
  );
  items.find((item) => !item.disabled)?.focus({ preventScroll: true });
}

/** Closes the menu if it is open. */
export function closeChipMenu() {
  closeMenu?.();
}
