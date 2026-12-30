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
  /** siga-front → background → SIGA page of the same tab: start a verification still pending. */
  ENSURE_STARTED: 'ensureStarted',
});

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

/**
 * @param {unknown} msg
 * @returns {msg is { type: 'ensureStarted' } & import('../app/ensure-started.js').StartRequest}
 */
export function isEnsureStartedRequest(msg) {
  const m = /** @type {any} */ (msg);
  return (
    m?.type === MESSAGE.ENSURE_STARTED &&
    Number.isInteger(m.code) &&
    typeof m.establishment === 'string' &&
    typeof m.competence === 'string'
  );
}

/**
 * siga-front side: asks the SIGA page around it, which has the login for the
 * API, to start the verification if it is still pending.
 * @param {import('../app/ensure-started.js').StartRequest} request
 * @returns {Promise<string | null>} start date (dd/mm/yyyy) when it was started now
 */
export async function ensureStartedViaPage(request) {
  const r = await chrome.runtime.sendMessage({ type: MESSAGE.ENSURE_STARTED, ...request });
  if (!r?.ok) throw new Error(r?.error || 'Não consegui conferir a situação da verificação.');
  return r.payload || null;
}
