// Gets the page image for AI analysis from the page itself, for when the
// background script cannot fetch it (blob: URLs, hotlink protection, images
// that need the page's cookies, blocked requests). Tries a fetch from the
// content script first (the original file, same-origin with the page's
// cookies), then copies the already-loaded <img> through a canvas. No UI.
import { LOG_PREFIX, MAX_ANALYSIS_IMAGE_BYTES } from "../shared/constants.js";

// WD14 works on 448 px images; a canvas copy larger than this only makes the
// message to the background script bigger.
const MAX_CAPTURE_SIDE = 2048;
const MAX_IMAGE_MB = MAX_ANALYSIS_IMAGE_BYTES / (1024 * 1024);

const describe = (error) => error?.message || String(error);

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("could not read the image data"));
    reader.readAsDataURL(blob);
  });
}

async function fetchFromPage(url) {
  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new Error(`network or CORS error (${describe(error)})`);
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const blob = await response.blob();
  if (blob.size === 0) throw new Error("empty file");
  if (blob.type && !blob.type.startsWith("image/")) throw new Error(`not an image (${blob.type.split(";")[0]})`);
  if (blob.size > MAX_ANALYSIS_IMAGE_BYTES) throw new Error(`larger than ${MAX_IMAGE_MB} MB`);
  // blob: URLs may have no type; the background script accepts it as binary data.
  return blobToDataUrl(blob.type ? blob : new Blob([blob], { type: "application/octet-stream" }));
}

/** A PNG copy of an <img> that has finished loading (scaled down if very large). */
function captureLoadedImage(image) {
  if (!image.complete || !image.naturalWidth || !image.naturalHeight) throw new Error("the image has not finished loading");
  const scale = Math.min(1, MAX_CAPTURE_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("the browser could not create a canvas");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  try {
    return canvas.toDataURL("image/png");
  } catch (error) {
    // A cross-origin image without CORS headers "taints" the canvas.
    if (error?.name === "SecurityError") throw new Error("the image is from another site that does not allow reading it (cross-origin image without CORS)");
    throw new Error(describe(error));
  }
}

/**
 * The image at `url` as a base64 data URL, taken from the page. `element` is
 * the <img> showing it, if any. Rejects with every attempt's reason.
 */
export async function captureImageFromPage({ url, element }) {
  const failures = [];
  try {
    return await fetchFromPage(url);
  } catch (error) {
    failures.push(`page fetch: ${describe(error)}`);
  }
  if (element) {
    try {
      return captureLoadedImage(element);
    } catch (error) {
      failures.push(`copy of the loaded image: ${describe(error)}`);
    }
  } else {
    failures.push("copy of the loaded image: the image URL comes from the source link or field, not an image on the page");
  }
  console.warn(`${LOG_PREFIX} Image capture for AI analysis failed (content script).`, { url, failures });
  throw new Error(failures.join("; "));
}
