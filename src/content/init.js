// Mounts the extension UI on every SIGA page: the launcher button, the
// expense validator (on the expenses page), the fiscal council report and the
// findings to register in the verification.
// Dependencies come from outside (src/entries/content.js), which lets us test
// the flows with SIGA, validation and downloads mocked.
import { FINDINGS, SIGA } from '../config.js';
import { MESSAGE } from '../infra/messages.js';
import { validateBatch } from '../app/validate-batch.js';
import { checkFindings } from '../app/check-findings.js';
import { exportFiscalReports } from '../app/export-fiscal-reports.js';
import { defaultCompetence, establishmentId, establishmentLabel } from '../domain/fiscal-report.js';
import { DEFAULT_MESSAGE, renderMessage, titleCase, whatsappLink } from '../domain/whatsapp.js';
import { mergeBatch, parseFindingsFile, pendingFindings } from '../domain/findings.js';
import { ICONS } from '../ui/icons.js';

/**
 * @typedef {Object} ValidatorDeps
 * @property {import('../ui/panel.js').Panel} ui
 * @property {{ getEntries: () => Promise<import('../domain/types.js').Entry[]> }} siga
 * @property {(entry: any, cfg: any) => Promise<import('../domain/types.js').Result>} validate
 * @property {import('../infra/storage/config.js').ConfigStorage} config
 * @property {() => string} workMonth
 */

/**
 * @typedef {Object} ReportDeps
 * @property {import('../ui/report-panel.js').ReportPanel} ui
 * @property {import('../infra/siga/verification-api.js').VerificationApi} api
 * @property {(user: import('../infra/siga/user.js').SigaUser) => import('../infra/storage/report-preferences.js').ReportPreferencesStorage} preferences
 * @property {() => import('../infra/siga/user.js').SigaUser} user
 * @property {(bytes: Uint8Array, filename: string) => Promise<void>} save
 * @property {(url: string) => void} openUrl  opens the WhatsApp link
 */

/**
 * @typedef {Object} FindingsDeps
 * @property {import('../ui/findings-panel.js').FindingsPanel} ui
 * @property {import('../infra/siga/verification-api.js').VerificationApi} api
 * @property {import('../infra/storage/findings.js').FindingsStorage} storage
 */

/**
 * @param {Object} deps
 * @param {import('../ui/launcher.js').Launcher} deps.launcher
 * @param {ValidatorDeps} deps.validator
 * @param {ReportDeps} deps.report
 * @param {FindingsDeps} deps.findings
 * @param {Location} [deps.local]
 * @param {(url: string) => void} [deps.navigate]
 * @param {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} [deps.session]
 * @param {() => Date} [deps.now]
 * @returns {Promise<boolean>} true if the UI was mounted
 */
export async function initContent({
  launcher,
  validator,
  report,
  findings,
  local = location,
  navigate = (url) => location.assign(url),
  session = sessionStorage,
  now = () => new Date(),
}) {
  // Only the top window (SIGA opens some screens inside iframes).
  if (window.top !== window) return false;

  launcher.mount();
  const onExpensesPage = SIGA.EXPENSES_ROUTE.test(local.pathname);
  const panels = [];

  // One panel at a time; the launcher shows again when every panel is closed.
  const onToggle = (/** @type {any} */ panel) => (/** @type {boolean} */ open) => {
    if (open) {
      for (const other of panels) if (other !== panel && other.isOpen()) other.close();
      launcher.hide();
    } else if (!panels.some((p) => p.isOpen())) {
      launcher.show();
    }
  };

  // --- expense validator ---
  if (onExpensesPage) {
    await mountValidator(validator, onToggle(validator.ui), launcher.container);
    panels.push(validator.ui);
  }

  launcher.addAction({
    id: 'validate',
    label: 'Validar despesas',
    icon: ICONS.check,
    onSelect: () => {
      if (onExpensesPage) return validator.ui.open();
      // Elsewhere: goes to Tesouraria › Despesa › Consulta and opens the panel there.
      try {
        session.setItem(SIGA.OPEN_VALIDATOR_KEY, '1');
      } catch {
        /* without sessionStorage it only navigates */
      }
      navigate(SIGA.EXPENSES_PAGE);
    },
  });

  // --- fiscal council report ---
  mountReport(report, onToggle(report.ui), now, launcher.container);
  panels.push(report.ui);

  launcher.addAction({
    id: 'report',
    label: 'Relatório do Conselho Fiscal',
    icon: ICONS.report,
    onSelect: () => report.ui.open(),
  });

  // --- findings of the fiscal council ---
  mountFindings(findings, onToggle(findings.ui), navigate, now, launcher.container);
  panels.push(findings.ui);

  launcher.addAction({
    id: 'findings',
    label: 'Lançar apontamentos',
    icon: ICONS.findings,
    onSelect: () => findings.ui.open(),
  });

  // The verification screen does not run in every SIGA establishment.
  if (FINDINGS.VERIFICATIONS_ROUTE.test(local.pathname)) await warnIfUnavailable(findings);

  // Arrived from the "Validar despesas" action on another page.
  if (onExpensesPage && readFlag(session)) validator.ui.open();

  // Extension icon click.
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== MESSAGE.OPEN_PANEL) return;
    if (onExpensesPage) validator.ui.open();
    else launcher.expand();
  });
  return true;
}

/** @param {Pick<Storage, 'getItem' | 'removeItem'>} session */
function readFlag(session) {
  try {
    const on = session.getItem(SIGA.OPEN_VALIDATOR_KEY) === '1';
    session.removeItem(SIGA.OPEN_VALIDATOR_KEY);
    return on;
  } catch {
    return false;
  }
}

/**
 * @param {ValidatorDeps} deps
 * @param {(open: boolean) => void} onToggle
 * @param {Element} container
 */
async function mountValidator({ ui, siga, validate, config, workMonth }, onToggle, container) {
  async function validateEntries(entries, cfg) {
    await validateBatch(entries, { validate, cfg, onValidate: (r) => ui.record(r) });
    ui.finish();
  }

  async function run() {
    if (ui.isRunning()) return;
    const cfg = ui.readConfig();
    await config.save(cfg);

    let entries;
    try {
      entries = await siga.getEntries();
    } catch (e) {
      ui.reportFailure(`Não consegui ler a lista de lançamentos: ${e.message}`);
      return;
    }

    ui.start(entries);
    await validateEntries(entries, cfg);
  }

  // Re-checks only the entries that failed; the other results stay as they are.
  async function revalidateErrors() {
    if (ui.isRunning()) return;
    const withError = ui.entriesWithError();
    if (!withError.length) return;
    const cfg = ui.readConfig();
    await config.save(cfg);
    ui.startPartial(withError);
    await validateEntries(withError, cfg);
  }

  ui.mount({
    container,
    validate: run,
    revalidateErrors,
    saveConfig: config.save,
    workMonth,
    onToggle,
  });
  ui.setConfig(await config.load());
}

/**
 * @param {ReportDeps} deps
 * @param {(open: boolean) => void} onToggle
 * @param {() => Date} now
 * @param {Element} container
 */
function mountReport({ ui, api, preferences, user, save, openUrl }, onToggle, now, container) {
  /** @type {import('../infra/storage/report-preferences.js').ReportPreferencesStorage | null} */
  let prefs = null;
  /** Message saved for the current user. */
  let message = DEFAULT_MESSAGE;
  /** @type {Record<string, string>} */
  let phones = {};
  /** Competence of the last download (the WhatsApp message mentions it). */
  let downloadedCompetence = null;
  /** Prayer houses of the last download, by code. @type {Map<number, any>} */
  const downloaded = new Map();

  async function load() {
    try {
      prefs = preferences(user());
      const [competences, establishments, saved] = await Promise.all([
        api.listCompetences(),
        api.listEstablishments(),
        prefs.load(),
      ]);
      message = saved.message;
      phones = saved.phones;
      ui.setOptions({
        competences,
        establishments,
        selected: saved.establishments,
        competence: defaultCompetence(competences, now())?.code,
        phones,
        message,
        userName: user().name,
      });
    } catch (e) {
      ui.loadFailed(`Não consegui carregar os dados do SIGA: ${e.message}`);
    }
  }

  async function run() {
    if (ui.isRunning()) return;
    const { competence, establishments } = ui.readSelection();
    if (!competence || !establishments.length) return;
    await prefs?.save({ establishments: establishments.map((e) => e.code) });
    downloaded.clear();
    downloadedCompetence = competence;
    ui.start(establishments);
    try {
      const summary = await exportFiscalReports({
        api,
        competence,
        establishments,
        save: async (bytes, filename, { establishment }) => {
          await save(bytes, filename);
          downloaded.set(establishment.code, establishment);
        },
        onProgress: (p) => ui.record(p),
      });
      ui.finish(summary);
    } catch (e) {
      ui.fail(`Não consegui baixar os relatórios: ${e.message}`);
    }
  }

  /**
   * Opens the chat (wa.me) with the message filled in; the user attaches the
   * PDF from Downloads and sends it. Nothing is automated inside WhatsApp.
   * @param {number[]} codes
   */
  function openWhatsapp(codes) {
    for (const code of codes) {
      const establishment = downloaded.get(code);
      const phone = phones[code];
      if (!establishment || !phone) continue;
      const text = renderMessage(message, {
        casa: titleCase(establishmentLabel(establishment.name)),
        competencia: downloadedCompetence?.label ?? '',
        codigo: establishmentId(establishment.name),
      });
      openUrl(whatsappLink(phone, text));
      ui.whatsappStatus({ code, status: 'opened' });
    }
  }

  ui.mount({
    container,
    load,
    run,
    onSelectionChange: (codes) => prefs?.save({ establishments: codes }),
    onPhoneChange: (code, phone) => {
      phones = { ...phones };
      if (phone) phones[code] = phone;
      else delete phones[code];
      prefs?.save({ phones });
    },
    onMessageChange: (text) => {
      message = text || DEFAULT_MESSAGE;
      prefs?.save({ message });
    },
    openWhatsapp,
    onToggle,
  });
}

/**
 * @param {FindingsDeps} deps
 * @param {(open: boolean) => void} onToggle
 * @param {(url: string) => void} navigate
 * @param {() => Date} now
 * @param {Element} container
 */
function mountFindings({ ui, api, storage }, onToggle, navigate, now, container) {
  // Finds the verification of each prayer house and marks what is already in SIGA.
  async function check() {
    const batches = await storage.loadBatches();
    ui.render(batches);
    if (!batches.length) return;
    ui.checking();
    try {
      const result = await checkFindings({ api, batches });
      await storage.saveBatches(result.batches);
      ui.render(result.batches, result.targets);
    } catch (e) {
      ui.fail(`Não consegui consultar as verificações: ${e.message}`);
    }
  }

  /** @param {File[]} files */
  async function load(files) {
    let batches = await storage.loadBatches();
    const errors = [];
    for (const file of files) {
      try {
        batches = mergeBatch(batches, parseFindingsFile(await file.text()));
      } catch (e) {
        errors.push(`${file.name}: ${e.message}`);
      }
    }
    try {
      await storage.saveBatches(batches);
    } catch (e) {
      errors.push(`Não consegui guardar os apontamentos: ${e.message}`);
    }
    await check();
    if (errors.length) ui.fail(errors.join('\n'));
  }

  /** @param {string} batchId */
  async function remove(batchId) {
    await storage.saveBatches((await storage.loadBatches()).filter((b) => b.id !== batchId));
    const run = await storage.loadRun();
    if (run?.batchId === batchId) await storage.saveRun(null);
    await check();
  }

  /** Skipped findings go back to the queue. @param {string} batchId */
  async function restore(batchId) {
    const batches = (await storage.loadBatches()).map((b) =>
      b.id === batchId
        ? { ...b, findings: b.findings.map((f) => (f.status === 'skipped' ? { ...f, status: 'pending' } : f)) }
        : b,
    );
    await storage.saveBatches(batches);
    await check();
  }

  /**
   * @param {string} batchId
   * @param {Record<string, number>} chosen  verification of each prayer house
   */
  async function start(batchId, chosen) {
    const pending = new Set((await storage.loadBatches()).filter((b) => pendingFindings(b).length).map((b) => b.id));
    const verifications = Object.fromEntries(Object.entries(chosen).filter(([id]) => pending.has(id)));
    if (!verifications[batchId]) return;
    await storage.saveRun({
      batchId,
      verificationCode: verifications[batchId],
      verifications,
      goTo: now().getTime(),
    });
    navigate(FINDINGS.VERIFICATIONS_PAGE);
  }

  const guard =
    (action) =>
    (...args) =>
      action(...args).catch((e) => ui.fail(`Algo deu errado: ${e.message}`));

  ui.mount({
    container,
    check: guard(check),
    load: guard(load),
    remove: guard(remove),
    restore: guard(restore),
    start: guard(start),
    onToggle,
  });
}

/** @param {FindingsDeps} deps */
async function warnIfUnavailable({ ui, storage }) {
  const run = await storage.loadRun().catch(() => null);
  if (run?.goTo == null || !/não pode ser executado neste estabelecimento/i.test(document.body.innerText)) return;
  await storage.saveRun({ ...run, goTo: null });
  await ui.open();
  ui.fail('A verificação não abre no estabelecimento selecionado. Troque para o Setor no topo do SIGA e abra de novo.');
}
