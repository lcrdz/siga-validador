// Fiscal council report side panel: choose the competence and the prayer
// houses, then follow each download. Same look as the validator panel.
import { establishmentId, establishmentLabel, folderName, sortEstablishments } from '../domain/fiscal-report.js';
import { formatPhone, normalizePhone, MESSAGE_FIELDS } from '../domain/whatsapp.js';
import { esc } from '../infra/text.js';
import { ICONS } from './icons.js';

/** @typedef {import('../domain/fiscal-report.js').Competence} Competence */
/** @typedef {import('../domain/fiscal-report.js').Establishment} Establishment */
/** @typedef {import('../app/export-fiscal-reports.js').ReportProgress} ReportProgress */
/** @typedef {import('../app/export-fiscal-reports.js').ReportSummary} ReportSummary */

/** status → [badge class, text] */
const BADGE = {
  pending: ['pending', 'Na fila'],
  searching: ['searching', 'Buscando…'],
  downloading: ['searching', 'Baixando…'],
  ok: ['ok', 'Salvo'],
  none: ['manual', 'Sem verificação'],
  error: ['divergent', 'Erro'],
};
const DONE = new Set(['ok', 'none', 'error']);

/** WhatsApp status → [tone, text] */
const WHATSAPP_LABEL = {
  opening: ['pending', 'Abrindo o WhatsApp…'],
  ready: ['pending', 'Confira e envie no WhatsApp'],
  manual: ['manual', 'Anexe o PDF no WhatsApp e envie'],
  done: ['ok', 'Enviado pelo WhatsApp'],
  skipped: ['muted', 'Envio pulado'],
  failed: ['divergent', 'Não enviado'],
  cancelled: ['muted', 'Envio interrompido'],
};
/** Statuses of a send still in progress. */
const SENDING = new Set(['opening', 'ready', 'manual']);

const normalize = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

function markup() {
  return `
    <div class="report-root">
      <aside class="panel report" hidden aria-label="Relatório do Conselho Fiscal">
        <header>
          <h1>Relatório do Conselho Fiscal</h1>
          <p class="sub">PDF da verificação mensal</p>
          <button class="x" type="button" title="Fechar" aria-label="Fechar">×</button>
        </header>
        <div class="report-body">
        <section class="report-form">
          <label class="field">
            <span class="field-head">Competência</span>
            <select class="competence" disabled><option>Carregando…</option></select>
            <small class="destination"></small>
          </label>
          <div class="field">
            <div class="field-head">
              <span>Casas de oração</span><span class="count"></span>
              <button class="link toggle-all" type="button" disabled>Marcar todas</button>
            </div>
            <input class="search" type="search" placeholder="Buscar casa de oração" aria-label="Buscar casa de oração" disabled>
            <ul class="houses" aria-label="Casas de oração"></ul>
          </div>
          <details class="config message-config">
            <summary title="Mensagem enviada com cada relatório">${ICONS.chat}<span>Mensagem do WhatsApp</span></summary>
            <div class="fields">
              <label>Mensagem enviada com cada PDF <textarea class="message" rows="3"></textarea></label>
              <small>Use ${MESSAGE_FIELDS.join(', ')} para preencher com os dados de cada casa.</small>
            </div>
          </details>
        </section>
        <div class="progress" hidden><div class="bar"><span></span></div><small></small></div>
        <div class="summary" hidden></div>
        <div class="table-wrap">
          <ul class="results" hidden></ul>
          <p class="empty">Carregando competências e casas de oração…</p>
        </div>
        </div>
        <footer>
          <button class="secondary send-all" type="button" hidden>${ICONS.chat}<span>Enviar pelo WhatsApp</span></button>
          <button class="primary run" type="button" disabled>${ICONS.download}<span>Baixar relatórios</span></button>
        </footer>
      </aside>
    </div>`;
}

export function createReportPanel() {
  let root, el;
  /** @type {Competence[]} */
  let competences = [];
  /** @type {Establishment[]} */
  let establishments = [];
  /** @type {Set<number>} */
  let selected = new Set();
  /** @type {Map<number, ReportProgress>} */
  let progress = new Map();
  let running = false;
  /** @type {Map<number, string>} establishment code → phone */
  let phones = new Map();
  /** @type {Map<number, { status: string, message?: string }>} */
  const whatsapp = new Map();
  /** Row whose phone is being edited. @type {number | null} */
  let editingPhone = null;
  let state = /** @type {'idle' | 'loading' | 'ready'} */ ('idle');
  let handlers;

  /**
   * @param {Object} deps
   * @param {Element} deps.container
   * @param {() => void} deps.load  loads competences and prayer houses (first opening)
   * @param {() => void} deps.run
   * @param {(codes: number[]) => void} [deps.onSelectionChange]
   * @param {(code: number, phone: string) => void} [deps.onPhoneChange]
   * @param {(message: string) => void} [deps.onMessageChange]
   * @param {(codes: number[]) => void} [deps.sendWhatsapp]
   * @param {(open: boolean) => void} [deps.onToggle]
   */
  function mount({
    container,
    load,
    run,
    onSelectionChange = () => {},
    onPhoneChange = () => {},
    onMessageChange = () => {},
    sendWhatsapp = () => {},
    onToggle = () => {},
  }) {
    handlers = { load, run, onSelectionChange, onPhoneChange, onMessageChange, sendWhatsapp, onToggle };
    container.insertAdjacentHTML('beforeend', markup());
    root = container.lastElementChild;
    const q = (s) => root.querySelector(s);
    el = {
      panel: q('.panel'),
      close: q('.x'),
      competence: q('.competence'),
      count: q('.count'),
      toggleAll: q('.toggle-all'),
      search: q('.search'),
      houses: q('.houses'),
      progress: q('.progress'),
      bar: q('.bar span'),
      progressText: q('.progress small'),
      summary: q('.summary'),
      results: q('.results'),
      empty: q('.empty'),
      destination: q('.destination'),
      run: q('.run'),
      sendAll: q('.send-all'),
      sub: q('.sub'),
      message: q('.message'),
    };

    el.close.addEventListener('click', close);
    el.run.addEventListener('click', () => handlers.run());
    el.competence.addEventListener('change', renderFooter);
    el.search.addEventListener('input', renderHouses);
    el.toggleAll.addEventListener('click', toggleAllVisible);
    el.houses.addEventListener('change', (e) => {
      const box = e.target.closest('input[type="checkbox"]');
      if (!box) return;
      const code = Number(box.value);
      if (box.checked) selected.add(code);
      else selected.delete(code);
      handlers.onSelectionChange(selectedCodes());
      renderCount();
      renderFooter();
    });
    el.message.addEventListener('change', () => handlers.onMessageChange(el.message.value.trim()));
    el.sendAll.addEventListener('click', () => handlers.sendWhatsapp(sendableCodes()));
    el.results.addEventListener('click', onResultsClick);
    el.results.addEventListener('submit', onPhoneSubmit);
    el.results.addEventListener('input', (e) => {
      const input = /** @type {HTMLInputElement} */ (e.target);
      if (!input.classList.contains('phone-input')) return;
      input.setCustomValidity('');
      input.classList.remove('invalid');
    });
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (editingPhone != null) {
        editingPhone = null;
        renderResults();
      } else close();
    });
  }

  function open() {
    el.panel.hidden = false;
    handlers.onToggle(true);
    if (state === 'idle') {
      state = 'loading';
      handlers.load();
    }
  }

  function close() {
    el.panel.hidden = true;
    handlers.onToggle(false);
  }

  /** Codes in the order they appear in the list. */
  const selectedCodes = () => establishments.filter((e) => selected.has(e.code)).map((e) => e.code);

  /**
   * @param {Object} options
   * @param {Competence[]} options.competences
   * @param {Establishment[]} options.establishments
   * @param {number[]} options.selected
   * @param {string} [options.competence]  code selected at first
   * @param {Record<string, string>} [options.phones]
   * @param {string} [options.message]
   * @param {string} [options.userName]
   */
  function setOptions(options) {
    state = 'ready';
    phones = new Map(Object.entries(options.phones ?? {}).map(([k, v]) => [Number(k), v]));
    el.message.value = options.message ?? '';
    el.sub.textContent = options.userName ? `Preferências de ${options.userName}` : 'PDF da verificação mensal';
    competences = options.competences;
    const known = new Set(options.establishments.map((e) => e.code));
    selected = new Set(options.selected.filter((c) => known.has(c)));
    establishments = sortEstablishments(options.establishments, selected);

    el.competence.innerHTML = competences
      .map(
        (c) =>
          `<option value="${esc(c.code)}"${c.code === options.competence ? ' selected' : ''}>${esc(c.label)}</option>`,
      )
      .join('');
    el.empty.classList.remove('failure');
    el.empty.innerHTML = 'Escolha a competência e as casas de oração e clique em <b>Baixar relatórios</b>.';
    setFormEnabled(true);
    renderHouses();
    renderCount();
    renderFooter();
  }

  /** @param {string} message */
  function loadFailed(message) {
    state = 'idle'; // tries again on the next opening
    el.competence.innerHTML = '<option>Indisponível</option>';
    el.empty.classList.add('failure');
    el.empty.textContent = `${message} Feche e abra o painel para tentar de novo.`;
  }

  /** @param {boolean} enabled */
  function setFormEnabled(enabled) {
    for (const field of [el.competence, el.search, el.toggleAll, el.message]) field.disabled = !enabled;
    for (const box of el.houses.querySelectorAll('input')) box.disabled = !enabled;
    el.run.disabled = !enabled || !selected.size || !el.competence.value;
  }

  function visibleEstablishments() {
    const term = normalize(el.search.value.trim());
    if (!term) return establishments;
    return establishments.filter((e) => normalize(e.name).includes(term));
  }

  function renderHouses() {
    const list = visibleEstablishments();
    el.houses.innerHTML = list.length
      ? list
          .map(
            (e) => `
        <li><label>
          <input type="checkbox" value="${e.code}"${selected.has(e.code) ? ' checked' : ''}${running ? ' disabled' : ''}>
          <span class="name" title="${esc(e.name)}">${esc(establishmentLabel(e.name))}</span>
          <small>${esc(establishmentId(e.name))}</small>
        </label></li>`,
          )
          .join('')
      : '<li class="none">Nenhuma casa de oração encontrada.</li>';
    renderToggleAll();
  }

  function renderCount() {
    el.count.textContent = `${selected.size} de ${establishments.length}`;
    renderToggleAll();
  }

  function renderToggleAll() {
    const visible = visibleEstablishments();
    const all = visible.length > 0 && visible.every((e) => selected.has(e.code));
    el.toggleAll.textContent = all ? 'Desmarcar todas' : 'Marcar todas';
  }

  function toggleAllVisible() {
    const visible = visibleEstablishments();
    const all = visible.every((e) => selected.has(e.code));
    for (const e of visible) {
      if (all) selected.delete(e.code);
      else selected.add(e.code);
    }
    handlers.onSelectionChange(selectedCodes());
    renderHouses();
    renderCount();
    renderFooter();
  }

  const currentCompetence = () => competences.find((c) => c.code === el.competence.value);

  function renderFooter() {
    const competence = currentCompetence();
    el.destination.textContent = competence ? `Salva em Downloads/${folderName(competence)}/` : '';
    el.destination.title = el.destination.textContent;
    el.run.disabled = running || !selected.size || !competence;
    el.run.querySelector('span').textContent = selected.size
      ? `Baixar ${selected.size} relatório${selected.size > 1 ? 's' : ''}`
      : 'Baixar relatórios';
  }

  /** @returns {{ competence: Competence | undefined, establishments: Establishment[] }} */
  function readSelection() {
    return { competence: currentCompetence(), establishments: establishments.filter((e) => selected.has(e.code)) };
  }

  /** @param {Establishment[]} list */
  function start(list) {
    running = true;
    whatsapp.clear();
    editingPhone = null;
    el.sendAll.hidden = true;
    progress = new Map(list.map((e) => [e.code, { code: e.code, status: 'pending' }]));
    setFormEnabled(false);
    el.run.querySelector('span').textContent = 'Baixando…';
    el.progress.hidden = false;
    el.summary.hidden = true;
    el.empty.hidden = true;
    el.results.hidden = false;
    renderResults();
    renderProgress();
  }

  /** @param {ReportProgress} update */
  function record(update) {
    progress.set(update.code, update);
    renderResults();
    renderProgress();
  }

  function renderProgress() {
    const total = progress.size;
    const done = [...progress.values()].filter((p) => DONE.has(p.status)).length;
    el.bar.style.width = total ? `${(done / total) * 100}%` : '0';
    el.progressText.textContent = `${done} de ${total}`;
  }

  function renderResults() {
    const byCode = new Map(establishments.map((e) => [e.code, e]));
    el.results.innerHTML = [...progress.values()]
      .map((p) => {
        const e = byCode.get(p.code);
        const [badge, label] = BADGE[p.status];
        const files = p.files?.map((f) => f.split('/').pop()).join(', ');
        const detail =
          p.status === 'error'
            ? `<small class="error-text">${esc(p.message)}</small>`
            : files
              ? `<small title="${esc(files)}">${esc(files)}</small>`
              : p.status === 'none'
                ? '<small>Nenhuma verificação nesta competência.</small>'
                : `<small>${esc(establishmentId(e?.name ?? ''))}</small>`;
        return `
          <li data-code="${p.code}">
            <div class="info"><span>${esc(establishmentLabel(e?.name ?? String(p.code)))}</span>${detail}${whatsappLine(p.code)}</div>
            ${p.status === 'ok' ? whatsappActions(p.code) : ''}
            <span class="status ${badge}">${label}</span>
          </li>`;
      })
      .join('');
    if (editingPhone != null)
      /** @type {HTMLInputElement | null} */ (el.results.querySelector('.phone-input'))?.focus();
    renderSendAll();
  }

  /** @param {number} code */
  function whatsappLine(code) {
    const w = whatsapp.get(code);
    if (!w) return '';
    const [tone, text] = WHATSAPP_LABEL[w.status] ?? ['muted', w.status];
    return `<small class="wa-status ${tone}">${esc(text)}${w.message ? `: ${esc(w.message)}` : ''}</small>`;
  }

  /** @param {number} code */
  function whatsappActions(code) {
    if (editingPhone === code) {
      return `
        <form class="phone-edit" data-code="${code}">
          <input class="phone-input" type="tel" inputmode="tel" placeholder="(11) 91234-5678" aria-label="WhatsApp" value="${esc(formatPhone(phones.get(code) ?? ''))}">
          <button type="submit" class="icon" title="Salvar número" aria-label="Salvar">${ICONS.check}</button>
          <button type="button" class="icon" data-action="cancel-phone" title="Cancelar" aria-label="Cancelar">${ICONS.close}</button>
        </form>`;
    }
    const phone = phones.get(code);
    if (!phone) {
      return `<div class="wa"><button type="button" class="link" data-action="edit-phone" data-code="${code}">+ WhatsApp</button></div>`;
    }
    const busy = SENDING.has(whatsapp.get(code)?.status ?? '');
    return `
      <div class="wa">
        <button type="button" class="phone" data-action="edit-phone" data-code="${code}" title="Alterar número">${esc(formatPhone(phone))}</button>
        <button type="button" class="icon send" data-action="send" data-code="${code}" title="Enviar pelo WhatsApp" aria-label="Enviar pelo WhatsApp"${busy ? ' disabled' : ''}>${ICONS.chat}</button>
      </div>`;
  }

  /** Downloaded prayer houses with a phone. */
  const sendableCodes = () =>
    [...progress.values()].filter((p) => p.status === 'ok' && phones.has(p.code)).map((p) => p.code);

  function renderSendAll() {
    const n = sendableCodes().length;
    el.sendAll.hidden = running || n === 0;
    el.sendAll.querySelector('span').textContent = `Enviar pelo WhatsApp (${n})`;
  }

  /** @param {MouseEvent} e */
  function onResultsClick(e) {
    const button = /** @type {HTMLElement | null} */ (
      /** @type {HTMLElement} */ (e.target).closest('button[data-action]')
    );
    if (!button) return;
    const code = Number(button.dataset.code);
    switch (button.dataset.action) {
      case 'edit-phone':
        editingPhone = code;
        renderResults();
        break;
      case 'cancel-phone':
        editingPhone = null;
        renderResults();
        break;
      case 'send':
        handlers.sendWhatsapp([code]);
        break;
    }
  }

  /** @param {SubmitEvent} e */
  function onPhoneSubmit(e) {
    e.preventDefault();
    const form = /** @type {HTMLFormElement} */ (e.target);
    const code = Number(form.dataset.code);
    const input = /** @type {HTMLInputElement} */ (form.querySelector('.phone-input'));
    const typed = input.value.trim();
    const phone = normalizePhone(typed);
    if (typed && !phone) {
      input.setCustomValidity('Número inválido. Use DDD + número, ex.: (11) 91234-5678.');
      input.reportValidity?.();
      input.classList.add('invalid');
      return;
    }
    if (phone) phones.set(code, phone);
    else phones.delete(code);
    editingPhone = null;
    handlers.onPhoneChange(code, phone);
    renderResults();
  }

  /**
   * Progress of a report in WhatsApp (comes from the service worker).
   * @param {{ code?: number, status: string, message?: string }} update
   */
  function whatsappStatus({ code, status, message }) {
    if (status === 'cancelled' || status === 'finished') {
      for (const [c, w] of whatsapp) {
        if (SENDING.has(w.status)) whatsapp.set(c, { status: status === 'cancelled' ? 'cancelled' : w.status });
      }
    } else if (code != null) {
      whatsapp.set(code, { status, message });
    }
    renderResults();
  }

  /** @param {ReportSummary} summary */
  function finish(summary) {
    running = false;
    setFormEnabled(true);
    renderHouses();
    renderFooter();
    el.summary.hidden = false;
    el.summary.innerHTML = [
      summary.files ? `<span class="chip ok"><b>${summary.files}</b> salvo${summary.files > 1 ? 's' : ''}</span>` : '',
      summary.none ? `<span class="chip manual"><b>${summary.none}</b> sem verificação</span>` : '',
      summary.error ? `<span class="chip error"><b>${summary.error}</b> com erro</span>` : '',
    ]
      .filter(Boolean)
      .join(' ');
  }

  /** @param {string} message */
  function fail(message) {
    running = false;
    setFormEnabled(true);
    renderHouses();
    renderFooter();
    el.progress.hidden = true;
    el.results.hidden = true;
    el.empty.hidden = false;
    el.empty.classList.add('failure');
    el.empty.textContent = message;
  }

  return {
    mount,
    open,
    close,
    isOpen: () => !el.panel.hidden,
    isRunning: () => running,
    setOptions,
    loadFailed,
    readSelection,
    whatsappStatus,
    start,
    record,
    finish,
    fail,
  };
}

/** @typedef {ReturnType<typeof createReportPanel>} ReportPanel */
