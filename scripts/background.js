// Background entry module (Chrome: module service worker; Firefox: module
// background script). Listeners must be registered synchronously at top level
// so the browser can wake the worker for these events.
import { handleMessage } from "./background/messages.js";
import { handleUpdateAlarm, scheduleUpdateChecks } from "./background/updates.js";
import { createContextMenus, handleContextMenuClick } from "./background/context-menus.js";

chrome.runtime.onMessage.addListener(handleMessage);
chrome.runtime.onInstalled.addListener(scheduleUpdateChecks);
chrome.runtime.onStartup.addListener(scheduleUpdateChecks);
chrome.alarms.onAlarm.addListener(handleUpdateAlarm);
// Menus are created on install/update and again on startup (removeAll first),
// since persistence across restarts differs between browsers.
chrome.runtime.onInstalled.addListener(createContextMenus);
chrome.runtime.onStartup.addListener(createContextMenus);
chrome.contextMenus.onClicked.addListener(handleContextMenuClick);
