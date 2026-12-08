// @ts-check
// Saves files sent by the content script into the Downloads folder.
import { errorResponse, okResponse } from '../infra/messages.js';

/** @typedef {import('../infra/messages.js').DownloadRequest} DownloadRequest */

/**
 * Only plain relative paths inside Downloads ("Folder/file.pdf").
 * @param {string} filename
 */
export function isSafeFilename(filename) {
  const parts = filename.split('/');
  return (
    !!filename &&
    !filename.startsWith('/') &&
    !filename.includes('\\') &&
    parts.every((p) => p && p !== '.' && p !== '..') &&
    /\.pdf$/i.test(filename)
  );
}

/**
 * @param {Object} [deps]
 * @param {() => typeof chrome.downloads} [deps.downloads]
 */
export function createDownloader({ downloads = () => chrome.downloads } = {}) {
  /**
   * @param {DownloadRequest} req
   * @returns {Promise<import('../infra/messages.js').FetchResponse>}
   */
  return async function download(req) {
    if (!isSafeFilename(req.filename)) return errorResponse('Nome de arquivo não permitido');
    const id = await downloads().download({
      url: `data:${req.mime};base64,${req.base64}`,
      filename: req.filename,
      conflictAction: 'overwrite',
      saveAs: false,
    });
    return okResponse(String(id));
  };
}
