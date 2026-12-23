// @ts-check
// Use case (inside siga-front): takes the user from the verification list to
// the right verification and fills one finding at a time. Moves on only after
// the user saves or skips.
import { FINDINGS } from '../config.js';
import { establishmentId } from '../domain/fiscal-report.js';
import { pendingFindings, withStatus } from '../domain/findings.js';

/** @typedef {import('../domain/findings.js').Finding} Finding */
/** @typedef {import('../domain/findings.js').FindingsBatch} FindingsBatch */

/**
 * What the helper card shows.
 * @typedef {Object} RunnerView
 * @property {'filling' | 'review' | 'cancelled' | 'unconfirmed' | 'done' | 'failed'} state
 * @property {FindingsBatch} [batch]
 * @property {Finding} [finding]
 * @property {string[]} [problems]
 * @property {FindingsBatch | null} [next]  next prayer house with pending findings
 * @property {string} [message]
 */

/**
 * @param {Object} deps
 * @param {import('../infra/storage/findings.js').FindingsStorage} deps.storage
 * @param {import('../infra/siga/finding-form.js').FindingForm} deps.form
 * @param {{ show: (view: RunnerView) => void, hide: () => void }} deps.ui
 * @param {() => string} deps.path
 * @param {(path: string) => void} deps.navigate
 * @param {() => number} [deps.now]
 */
export function createFindingsRunner({ storage, form, ui, path, navigate, now = Date.now }) {
  /** @type {AbortController | null} */
  let current = null;

  async function load() {
    const run = await storage.loadRun();
    const batches = await storage.loadBatches();
    return { run, batches, batch: batches.find((b) => b.id === run?.batchId) };
  }

  /**
   * Called when the page changes: opens the requested verification or starts
   * filling when already there. Does nothing without a run in progress.
   */
  async function onPage() {
    stop();
    const { run, batch } = await load();
    if (!run || !batch) return ui.hide();

    if (FINDINGS.LIST_ROUTE.test(path())) {
      const fresh = run.goTo != null && now() - run.goTo < FINDINGS.GO_TO_MAX_AGE_MS;
      ui.hide();
      if (fresh && (await form.left())) navigate(FINDINGS.formPath(run.verificationCode));
      return;
    }
    if (form.verificationOf(path()) !== run.verificationCode) return ui.hide();
    if (run.goTo != null) await storage.saveRun({ ...run, goTo: null });
    await fillNext();
  }

  async function fillNext() {
    stop();
    const { run, batches, batch } = await load();
    if (!run || !batch) return ui.hide();
    const finding = pendingFindings(batch)[0];
    if (!finding) {
      const next = batches.find((b) => b.id !== batch.id && run.verifications[b.id] && pendingFindings(b).length);
      return ui.show({ state: 'done', batch, next: next ?? null });
    }

    const controller = new AbortController();
    current = controller;
    const { signal } = controller;
    ui.show({ state: 'filling', batch, finding });
    try {
      const name = await form.ready();
      if (signal.aborted) return;
      if (establishmentId(name) !== establishmentId(batch.establishment))
        throw new Error(`Esta verificação é de ${name}, não de ${batch.establishment}. Nada foi preenchido.`);
      const problems = await form.fill(finding);
      if (signal.aborted) return;
      ui.show({ state: 'review', batch, finding, problems });
      const outcome = await form.outcome(signal);
      if (outcome === 'aborted') return;
      if (outcome === 'saved') return await mark(finding.id, 'saved');
      ui.show({ state: outcome, batch, finding });
    } catch (e) {
      if (!signal.aborted)
        ui.show({ state: 'failed', batch, finding, message: String(/** @type {Error} */ (e)?.message || e) });
    }
  }

  /**
   * @param {string} findingId
   * @param {import('../domain/findings.js').FindingStatus} status
   */
  async function mark(findingId, status) {
    stop();
    const { run, batches } = await load();
    if (!run) return;
    await storage.saveBatches(withStatus(batches, run.batchId, findingId, status));
    await fillNext();
  }

  /**
   * Goes through the list, which opens the requested verification (onPage).
   * An open form belongs to the previous verification, so it is closed first.
   * @param {string} batchId
   */
  async function openBatch(batchId) {
    stop();
    const { run, batch } = await load();
    const verificationCode = run?.verifications[batchId];
    if (!run || !verificationCode) return;
    try {
      await form.close();
    } catch (e) {
      return ui.show({ state: 'failed', batch, message: String(/** @type {Error} */ (e)?.message || e) });
    }
    await storage.saveRun({ ...run, batchId, verificationCode, goTo: now() });
    navigate(FINDINGS.LIST_PATH);
  }

  async function finish() {
    stop();
    await storage.saveRun(null);
    ui.hide();
  }

  function stop() {
    current?.abort();
    current = null;
  }

  return { onPage, fillNext, mark, openBatch, finish };
}

/** @typedef {ReturnType<typeof createFindingsRunner>} FindingsRunner */
