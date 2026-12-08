// Mounts the extension UI on every SIGA page: the launcher button, the
// expense validator (on the expenses page) and the fiscal council report.
// Dependencies come from outside (src/entries/content.js), which lets us test
// the flows with SIGA, validation and downloads mocked.
import { SIGA } from '../config.js';
import { MESSAGE } from '../infra/messages.js';
import { validateBatch } from '../app/validate-batch.js';
import { exportFiscalReports } from '../app/export-fiscal-reports.js';
import { defaultCompetence } from '../domain/fiscal-report.js';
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
 * @property {import('../infra/storage/report-selection.js').ReportSelectionStorage} selection
 * @property {(bytes: Uint8Array, filename: string) => Promise<void>} save
 */

/**
 * @param {Object} deps
 * @param {import('../ui/launcher.js').Launcher} deps.launcher
 * @param {ValidatorDeps} deps.validator
 * @param {ReportDeps} deps.report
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
function mountReport({ ui, api, selection, save }, onToggle, now, container) {
  async function load() {
    try {
      const [competences, establishments, chosen] = await Promise.all([
        api.listCompetences(),
        api.listEstablishments(),
        selection.load(),
      ]);
      ui.setOptions({
        competences,
        establishments,
        selected: chosen,
        competence: defaultCompetence(competences, now())?.code,
      });
    } catch (e) {
      ui.loadFailed(`Não consegui carregar os dados do SIGA: ${e.message}`);
    }
  }

  async function run() {
    if (ui.isRunning()) return;
    const { competence, establishments } = ui.readSelection();
    if (!competence || !establishments.length) return;
    await selection.save(establishments.map((e) => e.code));
    ui.start(establishments);
    try {
      const summary = await exportFiscalReports({
        api,
        save,
        competence,
        establishments,
        onProgress: (p) => ui.record(p),
      });
      ui.finish(summary);
    } catch (e) {
      ui.fail(`Não consegui baixar os relatórios: ${e.message}`);
    }
  }

  ui.mount({
    container,
    load,
    run,
    onSelectionChange: (codes) => selection.save(codes),
    onToggle,
  });
}
