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
 * @property {'opening' | 'filling' | 'review' | 'cancelled' | 'unconfirmed' | 'done' | 'failed'} state
 * @property {FindingsBatch} [batch]
 * @property {Finding} [finding]
 * @property {string[]} [problems]
 * @property {FindingsBatch | null} [next]  next prayer house with pending findings
 * @property {string} [message]
 * @property {string} [notice]  what the extension did, for the user to know
 */

/**
 * @param {Object} deps
 * @param {import('../infra/storage/findings.js').FindingsStorage} deps.storage
 * @param {import('../infra/siga/finding-form.js').FindingForm} deps.form
 * @param {{ show: (view: RunnerView) => void, hide: () => void }} deps.ui
 * @param {() => string} deps.path
 * @param {(path: string) => void} deps.navigate
 * @param {(request: import('./ensure-started.js').StartRequest) => Promise<string | null>} deps.ensureStarted  start date when started now
 * @param {() => number} [deps.now]
 */
export function createFindingsRunner({ storage, form, ui, path, navigate, ensureStarted, now = Date.now }) {
  /** @type {AbortController | null} */
  let current = null;
  /** Verification the extension has just started. @type {{ code: number, date: string } | null} */
  let started = null;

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
      if (fresh) await open(run, batch);
      return;
    }
    if (form.verificationOf(path()) !== run.verificationCode) return ui.hide();
    if (run.goTo != null) await storage.saveRun({ ...run, goTo: null });
    await fillNext();
  }

  /**
   * From the list to the verification, starting it first if it is pending
   * (the screen only reads the situation when it is created).
   * @param {import('../infra/storage/findings.js').FindingsRun} run
   * @param {FindingsBatch} batch
   */
  async function open(run, batch) {
    const code = run.verificationCode;
    const controller = new AbortController();
    current = controller;
    if (!(await form.left()) || controller.signal.aborted) return;
    ui.show({ state: 'opening', batch });
    try {
      const { establishment, competence } = batch;
      const date = await ensureStarted({ code, establishment, competence });
      if (date) started = { code, date };
      if (controller.signal.aborted || !FINDINGS.LIST_ROUTE.test(path())) return;
      navigate(FINDINGS.formPath(code));
    } catch (e) {
      if (!controller.signal.aborted)
        ui.show({ state: 'failed', batch, message: String(/** @type {Error} */ (e)?.message || e) });
    }
  }

  /** "Tentar de novo": repeats the step that failed, on whichever screen it was. */
  async function retry() {
    if (!FINDINGS.LIST_ROUTE.test(path())) return fillNext();
    const { run } = await load();
    if (run) await storage.saveRun({ ...run, goTo: now() });
    await onPage();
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
      const notice =
        started?.code === run.verificationCode
          ? `A verificação passou para "Em andamento", com início em ${started.date}.`
          : undefined;
      ui.show({ state: 'review', batch, finding, problems, notice });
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

  return { onPage, retry, fillNext, mark, openBatch, finish };
}

/** @typedef {ReturnType<typeof createFindingsRunner>} FindingsRunner */
