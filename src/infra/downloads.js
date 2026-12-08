// @ts-check
// Saves files in the Downloads folder through the service worker
// (chrome.downloads lets us choose a subfolder; a page link does not).
import { bytesToBase64 } from './bytes.js';
import { downloadRequest } from './messages.js';

/**
 * @param {Uint8Array} bytes
 * @param {string} filename  relative to Downloads ("Folder/file.pdf")
 * @param {string} [mime]
 * @returns {Promise<void>}
 */
export function saveViaExtension(bytes, filename, mime = 'application/pdf') {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(
      downloadRequest(filename, bytesToBase64(bytes), mime),
      (/** @type {import('./messages.js').FetchResponse | undefined} */ r) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        if (!r?.ok) return reject(new Error((r && 'error' in r && r.error) || 'Não consegui salvar o arquivo'));
        resolve();
      },
    );
  });
}
