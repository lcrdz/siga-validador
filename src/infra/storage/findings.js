// @ts-check
// Findings loaded from the skill files and the run in progress. Kept in
// chrome.storage because two pages use them: SIGA (panel) and siga-front
// (the screen with the form).

/** @typedef {import('../../domain/findings.js').FindingsBatch} FindingsBatch */

/**
 * Run in progress: which verification is being filled.
 * @typedef {Object} FindingsRun
 * @property {string} batchId
 * @property {number} verificationCode
 * @property {Record<string, number>} verifications  verification of each batch that still has pending findings
 * @property {number | null} goTo  when the user asked to open it (ms); null after arriving
 */

const BATCHES = 'findingsBatches';
const RUN = 'findingsRun';

/**
 * @param {Object} [deps]
 * @param {() => chrome.storage.StorageArea} [deps.area]  read on every use
 */
export function createFindingsStorage({ area = () => chrome.storage.local } = {}) {
  /** @returns {Promise<FindingsBatch[]>} */
  async function loadBatches() {
    const saved = /** @type {any} */ (await area().get({ [BATCHES]: [] }))[BATCHES];
    return Array.isArray(saved) ? saved : [];
  }

  /** @param {FindingsBatch[]} batches */
  const saveBatches = (batches) => area().set({ [BATCHES]: batches });

  /** @returns {Promise<FindingsRun | null>} */
  async function loadRun() {
    return /** @type {any} */ (await area().get({ [RUN]: null }))[RUN] ?? null;
  }

  /** @param {FindingsRun | null} run */
  const saveRun = (run) => area().set({ [RUN]: run });

  return { loadBatches, saveBatches, loadRun, saveRun };
}

/** @typedef {ReturnType<typeof createFindingsStorage>} FindingsStorage */
