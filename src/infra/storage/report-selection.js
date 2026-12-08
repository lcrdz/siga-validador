// @ts-check
// Prayer houses last chosen for the fiscal council report.
import { FISCAL_REPORT } from '../../config.js';

const KEY = 'fiscalReportEstablishments';

/**
 * @param {Object} [deps]
 * @param {() => chrome.storage.StorageArea} [deps.area]  read on every use
 */
export function createReportSelectionStorage({ area = () => chrome.storage.local } = {}) {
  /** @returns {Promise<number[]>} */
  async function load() {
    try {
      const saved = (await area().get({ [KEY]: null }))[KEY];
      return Array.isArray(saved) ? saved.map(Number).filter(Boolean) : [...FISCAL_REPORT.DEFAULT_ESTABLISHMENTS];
    } catch {
      return [...FISCAL_REPORT.DEFAULT_ESTABLISHMENTS];
    }
  }

  /** @param {number[]} codes */
  async function save(codes) {
    try {
      await area().set({ [KEY]: codes });
    } catch {
      /* no storage (e.g. test outside the extension) */
    }
  }

  return { load, save };
}

/** @typedef {ReturnType<typeof createReportSelectionStorage>} ReportSelectionStorage */
