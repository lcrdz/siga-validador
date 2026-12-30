// Mounts the extension UI on every SIGA page: the launcher button, the
// expense validator (on the expenses page), the fiscal council report and the
// findings to register in the verification.
// Dependencies come from outside (src/entries/content.js), which lets us test
// the flows with SIGA, validation and downloads mocked.
import { FINDINGS, INSPECTIONS, SIGA } from '../config.js';
import { errorResponse, isEnsureStartedRequest, MESSAGE, okResponse } from '../infra/messages.js';
import { validateBatch } from '../app/validate-batch.js';
import { checkFindings } from '../app/check-findings.js';
import { checkInspections } from '../app/check-inspections.js';
import { collectEvidence } from '../app/collect-evidence.js';
import { ensureStarted } from '../app/ensure-started.js';
import { listPrayerHouses } from '../app/list-prayer-houses.js';
import { exportFiscalReports } from '../app/export-fiscal-reports.js';
import { defaultCompetence, establishmentId, establishmentLabel } from '../domain/fiscal-report.js';
import { DEFAULT_MESSAGE, renderMessage, titleCase, whatsappLink } from '../domain/whatsapp.js';
import { mergeBatch, parseFindingsFile, pendingFindings } from '../domain/findings.js';
import { currentCompetence, formatDate, isEarly, toFindingsBatch } from '../domain/inspections.js';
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
 * @typedef {Object} InspectionsDeps
 * @property {import('../ui/inspections-panel.js').InspectionsPanel} ui
 * @property {import('../infra/siga/inspection-api.js').InspectionApi} api
 * @property {import('../infra/screen-capture.js').ScreenCapture} screen
 * @property {Pick<import('../infra/storage/inspection-link.js').InspectionLinkStorage, 'save' | 'shown'>} links
 */

/**
 * @param {Object} deps
 * @param {import('../ui/launcher.js').Launcher} deps.launcher
 * @param {ValidatorDeps} deps.validator
 * @param {ReportDeps} deps.report
 * @param {InspectionsDeps} deps.inspections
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
  inspections,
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
  mountReport(report, inspections.api, onToggle(report.ui), now, launcher.container);
  panels.push(report.ui);

  launcher.addAction({
    id: 'report',
    label: 'Relatório do Conselho Fiscal',
    icon: ICONS.report,
    onSelect: () => report.ui.open(),
  });

  // --- preventive maintenance inspections ---
  const resumeInspections = mountInspections(
    inspections,
    findings,
    onToggle(inspections.ui),
    { now, navigate, session, onScreen: INSPECTIONS.PAGE_QUERY.test(local.search) },
    launcher.container,
  );
  panels.push(inspections.ui);

  launcher.addAction({
    id: 'inspections',
    label: 'Verificar inspeções',
    icon: ICONS.inspections,
    onSelect: () => inspections.ui.open(),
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

  // Arrived from "Ver no SIGA": the panel stays at hand, minimized.
  resumeInspections();

  // Icon click, or siga-front about to register findings.
  chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
    if (isEnsureStartedRequest(msg)) {
      ensureStarted({ api: findings.api, request: msg, today: now() })
        .then((started) => respond(okResponse(started ?? '')))
        .catch((e) => respond(errorResponse(String(e?.message || e))));
      return true; // async response
    }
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
 * @param {import('../infra/siga/inspection-api.js').InspectionApi} inspections  tell which establishments are prayer houses
 * @param {(open: boolean) => void} onToggle
 * @param {() => Date} now
 * @param {Element} container
 */
function mountReport({ ui, api, preferences, user, save, openUrl }, inspections, onToggle, now, container) {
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
      const today = now();
      const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const month = { year: lastMonth.getFullYear(), month: lastMonth.getMonth() + 1 };
      const [competences, establishments, saved] = await Promise.all([
        api.listCompetences(),
        listPrayerHouses({ api, inspections, month }),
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
 * @param {InspectionsDeps} deps
 * @param {FindingsDeps} findings  where the prepared findings go
 * @param {(open: boolean) => void} onToggle
 * @param {{ now: () => Date, navigate: (url: string) => void, session: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, onScreen: boolean }} page  onScreen: the page is Manut Preventiva › Inspeção
 * @param {Element} container
 * @returns {() => void} brings the panel back after "Ver no SIGA"
 */
function mountInspections({ ui, api, screen, links }, findings, onToggle, page, container) {
  const { now, navigate, session, onScreen } = page;
  /** @type {import('../domain/fiscal-report.js').Competence[]} */
  let competences = [];
  /** Competence of the result on the panel. */
  let result = null;
  /** Choices to restore after changing pages. @type {{ competence: string, selected: string[], capture?: boolean } | null} */
  let restored = null;

  async function load() {
    if (ui.isBusy()) return;
    ui.checking();
    try {
      if (!competences.length) {
        competences = await api.listCompetences();
        const known = competences.find((c) => c.code === restored?.competence);
        ui.setCompetences(competences, (known ?? currentCompetence(competences, now()))?.code);
      }
    } catch (e) {
      ui.fail(`Não consegui carregar as competências do SIGA: ${e.message}`);
      return;
    }
    await check();
  }

  async function check() {
    if (!competences.length) return load();
    const competence = competences.find((c) => c.code === ui.competenceCode());
    if (!competence) return;
    ui.checking();
    result = null;
    try {
      const checkedAt = now();
      const houses = await checkInspections({ api, competence, today: checkedAt });
      result = { competence };
      const time = checkedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const chosen = restored?.competence === competence.code ? restored.selected : undefined;
      const capture = restored?.capture;
      restored = null;
      const context = { early: isEarly(competence, checkedAt), checkedAt: `${formatDate(checkedAt)} às ${time}` };
      ui.render(houses, context, chosen);
      if (capture && chosen?.length)
        ui.notify('Tela de inspeções aberta. Clique em Capturar e preparar para fotografar cada casa.');
    } catch (e) {
      ui.fail(`Não consegui consultar as inspeções: ${e.message}`);
    }
  }

  /** @param {{ capture?: boolean }} [options] */
  function goToScreen({ capture = false } = {}) {
    try {
      const selected = ui.readSelection().map((h) => h.id);
      session.setItem(
        INSPECTIONS.RESUME_KEY,
        JSON.stringify({ competence: result.competence.code, selected, capture }),
      );
    } catch {
      /* without sessionStorage the panel does not come back by itself */
    }
    navigate(INSPECTIONS.PAGE);
  }

  /** @param {import('../domain/inspections.js').HouseInspections} house */
  const linkTo = (house) => ({
    establishment: house.establishment,
    competence: result.competence.label,
    at: now().getTime(),
  });

  // Photographs the screen with each prayer house and leaves the findings in
  // "Lançar apontamentos". Nothing is saved in SIGA here.
  async function prepare() {
    const houses = ui.readSelection();
    if (!result || !houses.length || ui.isBusy()) return;
    // The photos need the inspections screen; leaving the page would end the capture.
    if (!onScreen) return goToScreen({ capture: true });

    const { competence } = result;
    let session;
    try {
      session = await screen.start(); // first, while the click still counts
    } catch (e) {
      ui.fail(`Não consegui capturar a tela: ${e.message}`);
      return;
    }
    ui.conceal(true);
    let failures;
    try {
      window.scrollTo(0, 0);
      failures = await collectEvidence({
        houses,
        competence,
        screen: session,
        show: async (house) => {
          const link = linkTo(house);
          await links.save(link);
          return links.shown(link, INSPECTIONS.SHOW_TIMEOUT_MS);
        },
        // Saved one by one: what was already photographed is not lost.
        onEvidence: async (house, evidence) => {
          const batch = toFindingsBatch(house, competence, now(), evidence);
          await findings.storage.saveBatches(mergeBatch(await findings.storage.loadBatches(), batch));
        },
      });
    } finally {
      session.stop();
      ui.conceal(false);
    }
    if (failures.length) {
      const list = failures.map((f) => `${establishmentLabel(f.house.establishment)}: ${f.message}`);
      ui.fail(`Sem evidência:\n${list.join('\n')}\nAs outras casas já estão em Lançar apontamentos.`);
      return;
    }
    await findings.ui.open();
  }

  // Goes to Manut Preventiva › Inspeção; front.js makes the search there.
  async function openInSiga(house) {
    if (!result) return;
    try {
      await links.save(linkTo(house));
    } catch (e) {
      ui.fail(`Não consegui abrir a casa no SIGA: ${e.message}`);
      return;
    }
    goToScreen();
  }

  function resume() {
    try {
      restored = JSON.parse(session.getItem(INSPECTIONS.RESUME_KEY) ?? 'null');
      session.removeItem(INSPECTIONS.RESUME_KEY);
    } catch {
      restored = null;
    }
    if (restored) ui.open({ minimized: !restored.capture });
  }

  const guarded = () => prepare().catch((e) => ui.fail(`Algo deu errado: ${e.message}`));
  ui.mount({ container, load, check, prepare: guarded, openInSiga, onScreen, onToggle });
  return resume;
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
