// AI image checks shared by chrome.mjs and firefox.mjs, against the mock
// ComfyUI (pages.mjs): the background script fetches the page image, an
// http:// image on a non-loopback host, the page fallback for a
// hotlink-protected image, and a clear error when no way works.
import { PROBES, comfyState, imageState, IMAGE_HOST, MOCK_AI_TAGS } from "./pages.mjs";
import { ROOT, READY, waitFor } from "./checks.mjs";

const SHOW_TAGGING = `(() => {
  const root = ${ROOT};
  if (root.querySelector("#lazymod-window").hidden) root.querySelector("#lm-show-tagger").click();
  root.querySelector("#lm-tab-btn-main").click();
  return true;
})()`;
const IMAGE_LOADED = `(() => { const image = document.getElementById("image"); return image.complete && image.naturalWidth > 0; })()`;
// After a successful analysis the AI group shows the suggested tags as chips.
const AI_STATE = `(() => ({
  message: ${PROBES.aiStatus},
  aiTags: [...${ROOT}.querySelectorAll("#lm-user-chips .lazymod-chip")].map((chip) => chip.dataset.tag).filter((tag) => ${JSON.stringify(MOCK_AI_TAGS)}.includes(tag)),
  busy: ${ROOT}.querySelector("#lm-fetch-ai")?.getAttribute("aria-busy") === "true",
}))()`;
const fetched = (state) => state?.aiTags?.length === MOCK_AI_TAGS.length;
const isFinal = (state) => !state?.busy && (fetched(state) || /Analysis failed/.test(state?.message || ""));

/** Opens `path`, runs AI analysis, and returns the final status plus what the servers saw. */
async function analyze({ open, evaluate, origin }, path) {
  const requestsBefore = imageState.requests.length;
  const tlsBefore = imageState.tlsAttempts;
  const uploadsBefore = comfyState.uploads.length;
  const page = await open(`${origin}${path}`);
  await waitFor(evaluate, page, READY, Boolean, 10000);
  await waitFor(evaluate, page, IMAGE_LOADED, Boolean, 5000);
  await evaluate(page, SHOW_TAGGING);
  await evaluate(page, PROBES.analyze);
  const state = await waitFor(evaluate, page, AI_STATE, isFinal, 20000);
  return {
    ...state,
    requests: imageState.requests.slice(requestsBefore),
    uploads: comfyState.uploads.slice(uploadsBefore),
    upgradedToHttps: imageState.tlsAttempts - tlsBefore,
  };
}

export async function runAiImageChecks(adapters) {
  const { check } = adapters;
  comfyState.online = true;
  try {
    const plain = await analyze(adapters, "/plain");
    check(
      "AI image: the background script fetches the page image and ComfyUI returns tags",
      fetched(plain) && plain.uploads.length === 1 && plain.uploads[0].png && plain.requests.some((request) => request.kind === "fetch"),
      plain,
    );

    // Firefox's default extension CSP (upgrade-insecure-requests) turned this
    // fetch into https://, which failed with "NetworkError when attempting to
    // fetch resource" (the page fallback must not be what makes this pass).
    const foreign = await analyze(adapters, "/ai-foreign");
    check(
      `AI image: an http:// image on another host (${IMAGE_HOST}) is fetched over http by the background script`,
      fetched(foreign) && foreign.upgradedToHttps === 0 && foreign.uploads.length === 1 && foreign.requests.some((request) => request.host === IMAGE_HOST && request.kind === "fetch"),
      foreign,
    );

    // The background fetch gets HTTP 403; the copy of the loaded <img> works.
    const hotlink = await analyze(adapters, "/ai-hotlink");
    check(
      "AI image: a hotlink-protected image (HTTP 403 for fetch) is taken from the loaded <img> on the page",
      fetched(hotlink) && hotlink.uploads.length === 1 && hotlink.uploads[0].png && hotlink.requests.filter((request) => request.kind === "fetch").length >= 1,
      hotlink,
    );

    // Cross-origin and hotlink-protected: a canvas copy is blocked (tainted)
    // unless the browser lets the content script read that host. Either it
    // works, or the error names the URL and every reason, and the UI is idle.
    const blocked = await analyze(adapters, "/ai-foreign-hotlink");
    const explained =
      /Analysis failed: Could not get the image for analysis\./.test(blocked.message) &&
      blocked.message.includes(`http://${IMAGE_HOST}:`) &&
      /HTTP 403/.test(blocked.message) &&
      /From the page: page fetch: /.test(blocked.message) &&
      /copy of the loaded image: /.test(blocked.message);
    check(
      "AI image: when neither the background fetch nor the page copy works, the error names the URL and each reason, and the AI button is idle again",
      !blocked.busy && ((fetched(blocked) && blocked.uploads.length === 1) || (explained && blocked.uploads.length === 0)),
      blocked,
    );
  } finally {
    comfyState.online = false;
  }
}
