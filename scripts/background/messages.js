// Runtime message router for the background script.
import { LOG_PREFIX, MESSAGE_ACTIONS } from "../shared/constants.js";
import { checkForUpdate } from "./updates.js";
import { analyzeImageWithWd14 } from "./comfyui.js";
import { getHubCatalogue, downloadHubPackage, getMissingHubPermissions, openPermissionPrompt } from "./file-hub.js";
import { editorPagePath, tabPlacementAfter } from "../shared/editor-pages.js";

function sendAnalysisProgress(tabId, analysisId, message) {
  if (!Number.isInteger(tabId) || typeof analysisId !== "string") return;
  chrome.tabs.sendMessage(tabId, { action: MESSAGE_ACTIONS.analysisProgress, analysisId, message }).catch((error) => {
    console.debug(`${LOG_PREFIX} Analysis progress could not be delivered.`, error);
  });
}

function openExtensionTab(path, sendResponse) {
  chrome.tabs.create({ url: chrome.runtime.getURL(path) }, (tab) => {
    const error = chrome.runtime.lastError;
    sendResponse(error ? { success: false, error: error.message } : { success: true, tabId: tab.id });
  });
}

/**
 * The tab the editor opens next to: the tab that asked (a page with the
 * tagger, or an extension page in a tab), else the active tab of the last
 * focused window (e.g. a request from the toolbar popup), else none.
 */
async function editorSourceTab(senderTab) {
  if (senderTab) return senderTab;
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return activeTab || null;
  } catch {
    return null;
  }
}

/**
 * Opens the editor right after the source tab. If the browser refuses that
 * place (e.g. the window closed meanwhile, or it only holds one tab like a
 * popup window), the tab opens in the default place instead.
 */
async function openEditorTab(path, senderTab) {
  const url = chrome.runtime.getURL(path);
  const placement = tabPlacementAfter(await editorSourceTab(senderTab));
  if (Object.keys(placement).length) {
    try {
      return await chrome.tabs.create({ url, ...placement });
    } catch (error) {
      console.debug(`${LOG_PREFIX} Could not open the editor next to the current tab.`, error);
    }
  }
  return chrome.tabs.create({ url });
}

/** `chrome.runtime.onMessage` handler. Returns true when it responds async. */
export function handleMessage(request, sender, sendResponse) {
  if (request.action === MESSAGE_ACTIONS.checkUpdates) {
    checkForUpdate()
      .then((update) => sendResponse({ success: true, update }))
      .catch((error) => {
        console.error(`${LOG_PREFIX} Could not check for updates.`, error);
        sendResponse({ success: false, error: error.message });
      });
    return true;
  }

  if (request.action === MESSAGE_ACTIONS.analyzeImage) {
    const tabId = sender.tab?.id;
    const reportProgress = (message) => sendAnalysisProgress(tabId, request.analysisId, message);
    analyzeImageWithWd14({ imgUrl: request.imgUrl, imageData: request.imageData }, request.thresholds, reportProgress)
      .then((data) => sendResponse({ success: true, data }))
      .catch((error) =>
        sendResponse({ success: false, error: error.message, imageFetchFailed: error.imageFetchFailed === true, comfyUnavailable: error.comfyUnavailable === true }),
      );
    return true;
  }

  if (request.action === MESSAGE_ACTIONS.fileHubCatalogue) {
    getHubCatalogue({ force: request.force === true })
      .then((catalogue) => sendResponse({ success: true, catalogue }))
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (request.action === MESSAGE_ACTIONS.fileHubDownload) {
    const purpose = request.purpose === "preview" ? "preview" : "install";
    downloadHubPackage(request.packageId, { tabId: sender.tab?.id, purpose })
      .then((result) => sendResponse({ success: true, ...result }))
      .catch((error) => sendResponse({ success: false, error: error.message, permission: error.permission === true, origins: error.origins || [] }));
    return true;
  }

  // "Allow access" on an Assets card: reopen the permission page.
  if (request.action === MESSAGE_ACTIONS.fileHubRequestPermission) {
    const purpose = request.purpose === "preview" ? "preview" : "install";
    getMissingHubPermissions(String(request.packageId || ""))
      .then(async (origins) => {
        if (origins.length) await openPermissionPrompt({ origins, tabId: sender.tab?.id, packageId: String(request.packageId), purpose });
        sendResponse({ success: true, missing: origins.length });
      })
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }

  // From pages/permissions.html: tell the tab that asked, so it can retry.
  if (request.action === MESSAGE_ACTIONS.fileHubPermissionResult) {
    const tabId = Number(request.tabId);
    if (Number.isInteger(tabId) && tabId >= 0) {
      chrome.tabs
        .sendMessage(tabId, { action: MESSAGE_ACTIONS.fileHubPermissionResult, granted: request.granted === true, packageId: String(request.packageId || ""), purpose: request.purpose === "preview" ? "preview" : "install" })
        .catch((error) => console.debug(`${LOG_PREFIX} Permission result could not be delivered.`, error));
    }
    sendResponse({ success: true });
    return false;
  }

  if (request.action === MESSAGE_ACTIONS.openAboutPage) {
    openExtensionTab("pages/about.html", sendResponse);
    return true;
  }

  if (request.action === MESSAGE_ACTIONS.openEditor) {
    const editorPath = editorPagePath(request);
    if (!editorPath) {
      sendResponse({ success: false, error: "Invalid editor request (unknown mode or missing palette ID)." });
      return false;
    }
    openEditorTab(editorPath, sender.tab)
      .then((tab) => sendResponse({ success: true, tabId: tab.id }))
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }

  return false;
}
