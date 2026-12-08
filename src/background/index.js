// Service worker: routes fetch requests from the content script and handles clicks
// on the extension icon.
import { SIGA } from '../config.js';
import {
  MESSAGE,
  isFetchRequest,
  isDownloadRequest,
  blockedResponse,
  errorResponse,
  okResponse,
} from '../infra/messages.js';
import { createSefazBlock, blockMessage } from './sefaz-block.js';
import { createSefazQueue } from './sefaz-queue.js';
import { createFetcher, isAllowed, isSefaz } from './fetch.js';
import { createDownloader } from './downloads.js';
import { injectIntoOpenTabs } from './inject.js';
import { createWhatsappQueue } from './whatsapp-queue.js';

const block = createSefazBlock();
const queue = createSefazQueue();
const fetchUrl = createFetcher({ block });
const download = createDownloader();
const whatsapp = createWhatsappQueue();

/**
 * WhatsApp queue messages (from the SIGA tab and from the WhatsApp Web tab).
 * @param {any} msg
 * @param {chrome.runtime.MessageSender} sender
 * @returns {Promise<unknown> | null}
 */
function handleWhatsapp(msg, sender) {
  const tabId = sender.tab?.id;
  switch (msg?.type) {
    case MESSAGE.WHATSAPP_START:
      return whatsapp.start(msg.items ?? [], tabId ?? null).then(() => okResponse('ok'));
    case MESSAGE.WHATSAPP_CURRENT:
      return whatsapp.current(tabId);
    case MESSAGE.WHATSAPP_REPORT:
      return whatsapp.report(tabId, { id: msg.id, status: msg.status, message: msg.message });
    case MESSAGE.WHATSAPP_CANCEL:
      return whatsapp.cancel(tabId);
    default:
      return null;
  }
}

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
  const whatsappTask = handleWhatsapp(msg, sender);
  if (whatsappTask) {
    whatsappTask.then(respond).catch((e) => respond(errorResponse(String(e?.message || e))));
    return true; // async response
  }

  if (isDownloadRequest(msg)) {
    download(msg)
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
