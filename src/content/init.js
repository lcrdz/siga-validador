// Mounts the extension UI on every SIGA page: the launcher button, the
// expense validator (on the expenses page) and the fiscal council report.
// Dependencies come from outside (src/entries/content.js), which lets us test
// the flows with SIGA, validation and downloads mocked.
import { SIGA } from '../config.js';
import { MESSAGE } from '../infra/messages.js';
import { validateBatch } from '../app/validate-batch.js';
import { exportFiscalReports } from '../app/export-fiscal-reports.js';
import { defaultCompetence, establishmentId, establishmentLabel } from '../domain/fiscal-report.js';
import { DEFAULT_MESSAGE, renderMessage } from '../domain/whatsapp.js';
import { bytesToBase64 } from '../infra/bytes.js';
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
 * @property {(items: import('../infra/messages.js').WhatsappItem[]) => Promise<void>} sendWhatsapp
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
function mountReport({ ui, api, preferences, user, save, sendWhatsapp }, onToggle, now, container) {
  /** @type {import('../infra/storage/report-preferences.js').ReportPreferencesStorage | null} */
  let prefs = null;
  /** Message saved for the current user. */
  let message = DEFAULT_MESSAGE;
  /** @type {Record<string, string>} */
  let phones = {};
  /** Competence of the last download (the WhatsApp message mentions it). */
  let downloadedCompetence = null;
  /** PDFs of the last download, by establishment code. @type {Map<number, { filename: string, bytes: Uint8Array, establishment: any }[]>} */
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
          const list = downloaded.get(establishment.code) ?? [];
          list.push({ filename: filename.split('/').pop() ?? filename, bytes, establishment });
          downloaded.set(establishment.code, list);
        },
        onProgress: (p) => ui.record(p),
      });
      ui.finish(summary);
    } catch (e) {
      ui.fail(`Não consegui baixar os relatórios: ${e.message}`);
    }
  }

  /** @param {number[]} codes */
  async function sendToWhatsapp(codes) {
    /** @type {import('../infra/messages.js').WhatsappItem[]} */
    const items = [];
    for (const code of codes) {
      const phone = phones[code];
      const files = downloaded.get(code) ?? [];
      if (!phone || !files.length) continue;
      files.forEach((f, i) => {
        const name = f.establishment.name;
        items.push({
          id: files.length > 1 ? `${code}:${i}` : String(code),
          code,
          label: establishmentLabel(name),
          phone,
          filename: f.filename,
          base64: bytesToBase64(f.bytes),
          caption: renderMessage(message, {
            casa: establishmentLabel(name),
            competencia: downloadedCompetence?.label ?? '',
            codigo: establishmentId(name),
          }),
        });
      });
    }
    if (!items.length) return;
    for (const code of new Set(items.map((i) => i.code))) ui.whatsappStatus({ code, status: 'opening' });
    try {
      await sendWhatsapp(items);
    } catch (e) {
      for (const code of new Set(items.map((i) => i.code)))
        ui.whatsappStatus({ code, status: 'failed', message: e.message });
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
    sendWhatsapp: sendToWhatsapp,
    onToggle,
  });

  // Progress of the sending, reported by the service worker.
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== MESSAGE.WHATSAPP_STATUS) return;
    const code = msg.id != null ? Number(String(msg.id).split(':')[0]) : undefined;
    ui.whatsappStatus({ code, status: msg.status, message: msg.message });
  });
}
