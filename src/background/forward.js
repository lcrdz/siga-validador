// @ts-check
// Takes a message from siga-front (iframe) to the SIGA page around it, in the
// same tab.
import { FINDINGS } from '../config.js';

/**
 * @param {unknown} msg
 * @param {chrome.runtime.MessageSender} sender
 * @param {{ tries?: number, waitMs?: number }} [options]  the page's script may still be loading
 * @returns {Promise<any>}
 */
export async function forwardToPage(msg, sender, { tries = 20, waitMs = 250 } = {}) {
  const tab = sender.tab?.id;
  if (tab == null || sender.origin !== FINDINGS.FRONT_ORIGIN) throw new Error('Pedido fora da tela do SIGA.');
  for (let i = 1; ; i += 1) {
    try {
      return await chrome.tabs.sendMessage(tab, msg, { frameId: 0 });
    } catch (e) {
      // Only "nobody is listening yet" is safe to repeat.
      const noListener = /receiving end does not exist/i.test(String(/** @type {Error} */ (e)?.message));
      if (!noListener || i >= tries) throw e;
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}
