// @ts-check
// Message protocol between the content script (SIGA page) and the service worker.
import { SefazBlockedError } from '../domain/errors.js';

export const MESSAGE = Object.freeze({
  /** content → background: fetch a URL the page cannot fetch (CORS). */
  FETCH: 'fetch',
  /** background → content: open the panel (extension icon click). */
  OPEN_PANEL: 'openPanel',
  /** content → background: save a file in the Downloads folder. */
  DOWNLOAD: 'download',
  /** SIGA → background: start sending reports through WhatsApp Web. */
  WHATSAPP_START: 'whatsappStart',
  /** WhatsApp Web → background: which report to prepare in this tab. */
  WHATSAPP_CURRENT: 'whatsappCurrent',
  /** WhatsApp Web → background: what happened to the current report. */
  WHATSAPP_REPORT: 'whatsappReport',
  /** WhatsApp Web → background: stop the queue. */
  WHATSAPP_CANCEL: 'whatsappCancel',
  /** background → SIGA: progress of a report in WhatsApp. */
  WHATSAPP_STATUS: 'whatsappStatus',
});

/**
 * @typedef {Object} WhatsappItem
 * @property {string} id        unique in the queue (establishment code, plus the file index when there are more)
 * @property {number} code      establishment code
 * @property {string} label     prayer house name
 * @property {string} phone     digits with country code
 * @property {string} filename  PDF name
 * @property {string} base64    PDF content
 * @property {string} caption   message sent with the PDF
 */

/**
 * @typedef {'opening' | 'ready' | 'manual' | 'done' | 'skipped' | 'failed' | 'cancelled' | 'finished'} WhatsappStatus
 */

/**
 * Sends a message to the service worker and waits for the answer.
 * @param {unknown} msg
 * @returns {Promise<any>}
 */
export function sendToExtension(msg) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (/** @type {any} */ r) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      resolve(r);
    });
  });
}

/** @typedef {'text' | 'base64'} FetchFormat */

/**
 * @typedef {Object} FetchRequest
 * @property {'fetch'} type
 * @property {string} url
 * @property {FetchFormat} [format]
 * @property {Record<string, string>} [headers]
 */

/**
 * @typedef {{ ok: true, payload: string } | { ok: false, error: string, blocked?: boolean }} FetchResponse
 */

/**
 * @param {string} url
 * @param {FetchFormat} [format]
 * @param {Record<string, string>} [headers]
 * @returns {FetchRequest}
 */
export function fetchRequest(url, format = 'text', headers = {}) {
  return { type: MESSAGE.FETCH, url, format, headers };
}

/**
 * @param {unknown} msg
 * @returns {msg is FetchRequest}
 */
export function isFetchRequest(msg) {
  return /** @type {any} */ (msg)?.type === MESSAGE.FETCH && typeof (/** @type {any} */ (msg).url) === 'string';
}

/**
 * @typedef {Object} DownloadRequest
 * @property {'download'} type
 * @property {string} filename  relative to the Downloads folder ("Folder/file.pdf")
 * @property {string} mime
 * @property {string} base64
 */

/**
 * @param {string} filename
 * @param {string} base64
 * @param {string} [mime]
 * @returns {DownloadRequest}
 */
export function downloadRequest(filename, base64, mime = 'application/pdf') {
  return { type: MESSAGE.DOWNLOAD, filename, mime, base64 };
}

/**
 * @param {unknown} msg
 * @returns {msg is DownloadRequest}
 */
export function isDownloadRequest(msg) {
  const m = /** @type {any} */ (msg);
  return m?.type === MESSAGE.DOWNLOAD && typeof m.filename === 'string' && typeof m.base64 === 'string';
}

/** @param {string} payload @returns {FetchResponse} */
export const okResponse = (payload) => ({ ok: true, payload });
/** @param {string} error @returns {FetchResponse} */
export const errorResponse = (error) => ({ ok: false, error });
/** @param {string} error @returns {FetchResponse} */
export const blockedResponse = (error) => ({ ok: false, blocked: true, error });

/**
 * Asks the service worker to fetch a URL (content script side).
 * Rejects with SefazBlockedError while SEFAZ is paused.
 * @param {string} url
 * @param {FetchFormat} [format]
 * @param {Record<string, string>} [headers]
 * @returns {Promise<string>}
 */
export function fetchViaExtension(url, format = 'text', headers = {}) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(fetchRequest(url, format, headers), (/** @type {FetchResponse | undefined} */ r) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!r?.ok) {
        const message = (r && 'error' in r && r.error) || 'Falha na requisição';
        return reject(r && 'blocked' in r && r.blocked ? new SefazBlockedError(message) : new Error(message));
      }
      resolve(r.payload);
    });
  });
}
