// Service worker: routes fetch requests from the content script and handles clicks
// on the extension icon.
import { SIGA } from '../config.js';
import {
  MESSAGE,
  isEnsureStartedRequest,
  isFetchRequest,
  isDownloadRequest,
  blockedResponse,
  errorResponse,
} from '../infra/messages.js';
import { createSefazBlock, blockMessage } from './sefaz-block.js';
import { createSefazQueue } from './sefaz-queue.js';
import { createFetcher, isAllowed, isSefaz } from './fetch.js';
import { createDownloader } from './downloads.js';
import { injectIntoOpenTabs } from './inject.js';
import { forwardToPage } from './forward.js';

const block = createSefazBlock();
const queue = createSefazQueue();
const fetchUrl = createFetcher({ block });
const download = createDownloader();

/**
 * SEFAZ queries go through the queue (one at a time, spaced out). During the
 * block pause they answer right away without querying.
 * @param {import('../infra/messages.js').FetchRequest} req
 */
function fetchFromSefaz(req) {
  return queue.run(
    async () => ((await block.active()) ? blockedResponse(blockMessage(await block.until())) : fetchUrl(req)),
    async () => !(await block.active()),
  );
}

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (isDownloadRequest(msg)) {
    download(msg)
      .then(respond)
      .catch((e) => respond(errorResponse(String(e?.message || e))));
    return true; // async response
  }

  if (isEnsureStartedRequest(msg)) {
    forwardToPage(msg, sender)
      .then(respond)
      .catch((e) => respond(errorResponse(String(e?.message || e))));
    return true; // async response
  }

  if (!isFetchRequest(msg)) return false;

  if (!isAllowed(msg.url)) {
    respond(errorResponse('Endereço não permitido pela extensão'));
    return false;
  }

  (isSefaz(msg.url) ? fetchFromSefaz(msg) : fetchUrl(msg))
    .then(respond)
    .catch((e) => respond(errorResponse(String(e?.message || e))));

  return true; // async response
});

// Installed or updated: the SIGA tabs already open get the button without reloading.
chrome.runtime.onInstalled?.addListener(() => {
  injectIntoOpenTabs().catch(() => {});
});

// Icon click: opens the menu/panel if already on SIGA; otherwise opens the expenses page.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.tabs.sendMessage(/** @type {number} */ (tab.id), { type: MESSAGE.OPEN_PANEL });
  } catch {
    chrome.tabs.create({ url: SIGA.EXPENSES_PAGE });
  }
});
