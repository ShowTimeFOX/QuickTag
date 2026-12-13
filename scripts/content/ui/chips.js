// Tag chips shared by the palette and AI suggestion lists. Right-click a chip
// to open QuickTag's chip menu (Blacklist tag, Add to my palette) instead of
// the browser's context menu.
import { toggleTagInMain } from "../page.js";
import { openChipMenu } from "./chip-menu.js";

function getChipIcon(isActive) {
  return isActive ? "−" : "+";
}

/**
 * Creates a chip that toggles `tag` in the page tag field when clicked
 * (or calls `onClick(tag)` instead). `isMuted` marks a tag kept but switched
 * off in Focus Mode.
 * Structure: <div.lazymod-chip data-tag><span.icon/> tag [<span.score/>]</div>
 */
export function createTagChip(tag, { isActive = false, isMuted = false, isHighlighted = false, score = null, title = "", onClick = null } = {}) {
  const chip = document.createElement("div");
  chip.className = "lazymod-chip";
  chip.classList.toggle("active", isActive);
  chip.classList.toggle("search-highlighted", isHighlighted);
  chip.classList.toggle("muted", isMuted);
  chip.dataset.tag = tag;
  if (title) chip.title = title;

  const icon = document.createElement("span");
  icon.className = "icon";
  icon.textContent = getChipIcon(isActive);
  chip.append(icon, document.createTextNode(` ${tag}`));

  if (Number.isFinite(score)) {
    const scoreLabel = document.createElement("span");
    scoreLabel.className = "score";
    scoreLabel.textContent = ` ${Math.round(score * 100)}%`;
    chip.appendChild(scoreLabel);
  }

  chip.addEventListener("click", () => (onClick ? onClick(tag) : toggleTagInMain(tag)));
  chip.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openChipMenu(tag, event.clientX, event.clientY);
  });
  return chip;
}

/** Updates the active state of every chip in `container`. */
export function syncChipStates(container, mainTags) {
  if (!container) return;
  container.querySelectorAll(".lazymod-chip").forEach((chip) => {
    const tag = chip.dataset.tag;
    if (!tag) return;
    const isActive = mainTags.includes(tag);
    chip.classList.toggle("active", isActive);
    const icon = chip.querySelector(".icon");
    if (icon) icon.textContent = getChipIcon(isActive);
  });
}

export function createEmptyMessage(text) {
  const message = document.createElement("span");
  message.className = "lazymod-search-empty";
  message.textContent = text;
  return message;
}
