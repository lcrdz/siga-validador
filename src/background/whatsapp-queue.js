// @ts-check
// Queue of reports to send through WhatsApp Web, one chat at a time. Kept in
// storage.session because the WhatsApp tab reloads for each chat and the
// service worker may sleep between them.
import { WHATSAPP } from '../config.js';
import { MESSAGE } from '../infra/messages.js';
import { chatUrl } from '../domain/whatsapp.js';

/** @typedef {import('../infra/messages.js').WhatsappItem} WhatsappItem */
/** @typedef {import('../infra/messages.js').WhatsappStatus} WhatsappStatus */

/**
 * @typedef {Object} Queue
 * @property {WhatsappItem[]} items
 * @property {number} index
 * @property {number | null} originTabId  SIGA tab that follows the progress
 * @property {number | null} whatsappTabId
 */

const KEY = 'whatsappQueue';
/** storage.session holds 10 MB; leaves room for the rest. */
export const MAX_QUEUE_BYTES = 8 * 1024 * 1024;
/** Statuses that keep the current item waiting for the user. */
const WAITING = new Set(['ready', 'manual']);

/**
 * @param {Object} [deps]
 * @param {() => chrome.storage.StorageArea} [deps.session]
 * @param {() => typeof chrome.tabs} [deps.tabs]
 * @param {() => typeof chrome.windows | undefined} [deps.windows]
 */
export function createWhatsappQueue({
  session = () => chrome.storage.session,
  tabs = () => chrome.tabs,
  windows = () => chrome.windows,
} = {}) {
  /** @returns {Promise<Queue | null>} */
  async function read() {
    return /** @type {Queue | null} */ ((await session().get({ [KEY]: null }))[KEY] ?? null);
  }
  /** @param {Queue} queue */
  const write = (queue) => session().set({ [KEY]: queue });
  const clear = () => session().remove(KEY);

  /**
   * @param {Queue} queue
   * @param {{ id?: string, status: WhatsappStatus, message?: string }} update
   */
  async function notify(queue, update) {
    if (queue.originTabId == null) return;
    try {
      await tabs().sendMessage(queue.originTabId, { type: MESSAGE.WHATSAPP_STATUS, ...update });
    } catch {
      /* SIGA tab closed or reloaded: the sending goes on */
    }
  }

  /** Opens the chat of the current item, reusing the WhatsApp Web tab. @param {Queue} queue */
  async function openCurrent(queue) {
    const item = queue.items[queue.index];
    const url = chatUrl(item.phone);
    /** @type {chrome.tabs.Tab | null | undefined} */
    let tab = null;
    if (queue.whatsappTabId != null)
      tab = await tabs()
        .get(queue.whatsappTabId)
        .catch(() => null);
    if (!tab) [tab] = await tabs().query({ url: WHATSAPP.MATCH });
    tab =
      tab?.id != null ? await tabs().update(tab.id, { url, active: true }) : await tabs().create({ url, active: true });
    if (tab?.windowId != null)
      await windows()
        ?.update(tab.windowId, { focused: true })
        .catch(() => {});
    queue.whatsappTabId = tab?.id ?? null;
    await write(queue);
    await notify(queue, { id: item.id, status: 'opening' });
  }

  /**
   * @param {WhatsappItem[]} items
   * @param {number | null} originTabId
   */
  async function start(items, originTabId) {
    if (!items.length) throw new Error('Nenhum relatório para enviar.');
    const size = items.reduce((n, i) => n + i.base64.length, 0);
    if (size > MAX_QUEUE_BYTES) throw new Error('Os PDFs são grandes demais para enviar de uma vez. Envie em partes.');
    const previous = await read();
    if (previous) await notify(previous, { status: 'cancelled' });
    /** @type {Queue} */
    const queue = { items, index: 0, originTabId, whatsappTabId: previous?.whatsappTabId ?? null };
    await openCurrent(queue);
  }

  /**
   * The item the WhatsApp tab should prepare (only for the queue's own tab).
   * @param {number | undefined} tabId
   */
  async function current(tabId) {
    const queue = await read();
    if (!queue || tabId == null || queue.whatsappTabId !== tabId) return null;
    return { item: queue.items[queue.index], index: queue.index, total: queue.items.length };
  }

  /**
   * What happened to the current item; moves on when it is finished.
   * @param {number | undefined} tabId
   * @param {{ id: string, status: WhatsappStatus, message?: string }} update
   */
  async function report(tabId, update) {
    const queue = await read();
    if (!queue || queue.whatsappTabId !== tabId || queue.items[queue.index]?.id !== update.id) return false;
    await notify(queue, update);
    if (WAITING.has(update.status)) return true;
    queue.index += 1;
    if (queue.index >= queue.items.length) {
      await clear();
      await notify(queue, { status: 'finished' });
      return true;
    }
    await openCurrent(queue);
    return true;
  }

  /** @param {number | undefined} tabId */
  async function cancel(tabId) {
    const queue = await read();
    if (!queue || queue.whatsappTabId !== tabId) return false;
    await clear();
    await notify(queue, { status: 'cancelled' });
    return true;
  }

  return { start, current, report, cancel };
}
