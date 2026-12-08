// @ts-check
// After installing or updating the extension, puts the scripts into the SIGA
// tabs that are already open, so the button shows up without reloading.
import { SIGA } from '../config.js';

/**
 * @param {Object} [deps]
 * @param {() => typeof chrome.tabs} [deps.tabs]
 * @param {() => typeof chrome.scripting} [deps.scripting]
 * @returns {Promise<number>} tabs that received the scripts
 */
export async function injectIntoOpenTabs({ tabs = () => chrome.tabs, scripting = () => chrome.scripting } = {}) {
  const open = await tabs().query({ url: SIGA.MATCH });
  let injected = 0;
  for (const tab of open) {
    if (tab.id == null) continue;
    try {
      await scripting().executeScript({ target: { tabId: tab.id }, files: ['bridge.js'], world: 'MAIN' });
      await scripting().executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      injected += 1;
    } catch {
      /* tab being discarded, error page or without permission: it gets the scripts on the next load */
    }
  }
  return injected;
}
