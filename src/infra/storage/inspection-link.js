// @ts-check
// Request to open the inspections of a prayer house. In chrome.storage because
// SIGA (panel) writes it and siga-front (the screen) reads it.

/**
 * @typedef {Object} InspectionLink
 * @property {string} establishment
 * @property {string} competence  "MM/YYYY"
 * @property {number} at          when the user asked (ms)
 */

export const INSPECTION_LINK_KEY = 'inspectionLink';
const KEY = INSPECTION_LINK_KEY;
const SHOWN = 'inspectionShown';

/** @param {{ area?: () => chrome.storage.StorageArea, pollMs?: number }} [deps] */
export function createInspectionLinkStorage({ area = () => chrome.storage.local, pollMs = 200 } = {}) {
  /** @param {InspectionLink} link */
  const save = (link) => area().set({ [KEY]: link });

  /** Reads the request and forgets it. @returns {Promise<InspectionLink | null>} */
  async function take() {
    const link = /** @type {any} */ (await area().get({ [KEY]: null }))[KEY] ?? null;
    if (link) await area().remove(KEY);
    return link;
  }

  /** Answers a request (siga-front). @param {InspectionLink} link @param {boolean} ok */
  const answer = (link, ok) => area().set({ [SHOWN]: { at: link.at, ok } });

  /**
   * Waits for the answer to a request.
   * @param {InspectionLink} link
   * @param {number} timeoutMs
   * @returns {Promise<boolean>} true when the screen shows the prayer house
   */
  async function shown(link, timeoutMs) {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const answered = /** @type {any} */ (await area().get({ [SHOWN]: null }))[SHOWN];
      if (answered?.at === link.at) return answered.ok === true;
      if (Date.now() >= end) return false;
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }

  return { save, take, answer, shown };
}

/** @typedef {ReturnType<typeof createInspectionLinkStorage>} InspectionLinkStorage */
