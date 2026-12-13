// Page toast for quick tag actions (`tagActionDone`): context menu results
// and right-click blacklisting. It sits in the shadow root outside the tagger
// window, so it shows while the window is collapsed or hidden and above Focus
// Mode (moved to the end of the root on every message).
import { on, EVENTS } from "../events.js";
import { el } from "./dom.js";
import { shell } from "./shell.js";

const VISIBLE_MS = { success: 4000, info: 4000, error: 7000 };

export function initToast() {
  const toast = el("div", { className: "lazymod-toast", id: "lm-toast", hidden: true, attrs: { role: "status", "aria-live": "polite" } });
  let timer = 0;
  on(EVENTS.tagActionDone, ({ message, state }) => {
    clearTimeout(timer);
    shell.root.append(toast);
    toast.textContent = message;
    toast.dataset.state = state;
    toast.hidden = false;
    timer = setTimeout(() => (toast.hidden = true), VISIBLE_MS[state] || VISIBLE_MS.info);
  });
}
