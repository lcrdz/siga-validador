// @ts-check
// Fiscal council report preferences of each SIGA user: chosen prayer houses,
// WhatsApp number of each one and the message. Nothing comes pre-selected.
import { DEFAULT_MESSAGE } from '../../domain/whatsapp.js';

/**
 * @typedef {Object} ReportPreferences
 * @property {number[]} establishments
 * @property {Record<string, string>} phones  establishment code → phone (digits)
 * @property {string} message
 */

/** @returns {ReportPreferences} */
const empty = () => ({ establishments: [], phones: {}, message: DEFAULT_MESSAGE });

/**
 * @param {Object} deps
 * @param {() => string} deps.userKey  read on every use (the user may change)
 * @param {() => chrome.storage.StorageArea} [deps.area]
 */
export function createReportPreferences({ userKey, area = () => chrome.storage.local }) {
  const key = () => `fiscalReport:${userKey()}`;

  /** @returns {Promise<ReportPreferences>} */
  async function load() {
    try {
      const saved = /** @type {any} */ ((await area().get({ [key()]: null }))[key()]);
      if (!saved || typeof saved !== 'object') return empty();
      return {
        establishments: Array.isArray(saved.establishments) ? saved.establishments.map(Number).filter(Boolean) : [],
        phones: saved.phones && typeof saved.phones === 'object' ? { ...saved.phones } : {},
        message: typeof saved.message === 'string' && saved.message.trim() ? saved.message : DEFAULT_MESSAGE,
      };
    } catch {
      return empty();
    }
  }

  /**
   * Saves only the fields given; the others stay.
   * @param {Partial<ReportPreferences>} changes
   */
  async function save(changes) {
    try {
      const current = await load();
      await area().set({ [key()]: { ...current, ...changes } });
    } catch {
      /* no storage (e.g. test outside the extension) */
    }
  }

  return { load, save };
}

/** @typedef {ReturnType<typeof createReportPreferences>} ReportPreferencesStorage */
