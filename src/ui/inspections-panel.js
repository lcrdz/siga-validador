// Inspections side panel: the situation of every prayer house in the month and
// the ones to register as findings. Same look as the other panels.
import { establishmentId, establishmentLabel } from '../domain/fiscal-report.js';
import { statusLabel } from '../domain/inspections.js';
import { esc } from '../infra/text.js';
import { ICONS } from './icons.js';
import { makeMinimizable } from './minimize.js';

/** @typedef {import('../domain/inspections.js').HouseInspections} HouseInspections */

/** situation → [badge class, text] */
const BADGE = {
  missed: ['divergent', 'Nada encerrado'],
  partial: ['manual', 'Avaliar'],
  ok: ['ok', 'Em dia'],
};

function markup() {
  return `
    <div class="inspections-root">
      <aside class="panel report inspections" hidden aria-label="Verificar inspeções">
        <header>
          <h1>Verificar inspeções</h1>
          <p class="sub">Inspeção semanal</p>
          <button class="x" type="button" title="Fechar" aria-label="Fechar">×</button>
        </header>
        <div class="report-body">
          <section class="report-form">
            <label class="field">
              <span class="field-head">Competência</span>
              <select class="competence" disabled><option>Carregando…</option></select>
            </label>
          </section>
          <p class="notice" role="alert" hidden></p>
          <div class="summary" hidden></div>
          <div class="table-wrap">
            <ul class="results"></ul>
            <p class="empty">Consultando o SIGA…</p>
          </div>
        </div>
        <p class="capture-hint">A evidência é uma foto da tela inteira do computador, com o relógio. Quando o Chrome perguntar, escolha <b>Tela inteira</b> e o monitor onde está o SIGA. Antes, feche o que não deve aparecer e saia do modo tela cheia, que esconde o relógio.</p>
        <footer>
          <button class="secondary refresh" type="button" disabled>Atualizar</button>
          <button class="primary run" type="button" disabled>${ICONS.findings}<span>Preparar apontamentos</span></button>
        </footer>
      </aside>
    </div>`;
}

export function createInspectionsPanel() {
  let root, el, handlers, size;
  /** @type {HouseInspections[]} */
  let houses = [];
  /** Ids of the prayer houses to register. @type {Set<string>} */
  let selected = new Set();
  let busy = false;
  let hasCompetences = false;

  /**
   * @param {Object} deps
   * @param {Element} deps.container
   * @param {() => void} deps.load   on opening
   * @param {() => void} deps.check  another competence or "Atualizar"
   * @param {() => void} deps.prepare
   * @param {(house: HouseInspections) => void} deps.openInSiga
   * @param {boolean} [deps.onScreen]  the page is the inspections screen, where the photos are taken
   * @param {(open: boolean) => void} [deps.onToggle]
   */
  function mount({ container, onToggle = () => {}, ...actions }) {
    handlers = { ...actions, onToggle };
    container.insertAdjacentHTML('beforeend', markup());
    root = container.lastElementChild;
    const q = (s) => root.querySelector(s);
    el = {
      panel: q('.panel'),
      competence: q('.competence'),
      notice: q('.notice'),
      summary: q('.summary'),
      results: q('.results'),
      empty: q('.empty'),
      refresh: q('.refresh'),
      run: q('.run'),
    };
    size = makeMinimizable(el.panel);
    q('.x').addEventListener('click', close);
    el.competence.addEventListener('change', () => handlers.check());
    el.refresh.addEventListener('click', () => handlers.check());
    el.run.addEventListener('click', () => handlers.prepare());
    el.results.addEventListener('change', (e) => {
      const box = e.target.closest('input[type="checkbox"]');
      if (!box) return;
      if (box.checked) selected.add(box.value);
      else selected.delete(box.value);
      renderFooter();
    });
    el.results.addEventListener('click', (e) => {
      const link = e.target.closest('.open-siga');
      const house = link && houses.find((h) => h.id === link.closest('li').dataset.id);
      if (house) handlers.openInSiga(house);
    });
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') close();
    });
  }

  /** @param {{ minimized?: boolean }} [options] */
  function open({ minimized = false } = {}) {
    el.panel.hidden = false;
    size.set(minimized);
    handlers.onToggle(true);
    handlers.load();
  }

  function close() {
    el.panel.hidden = true;
    handlers.onToggle(false);
  }

  /** @param {import('../domain/fiscal-report.js').Competence[]} competences @param {string} [code] */
  function setCompetences(competences, code) {
    hasCompetences = competences.length > 0;
    el.competence.innerHTML = competences
      .map((c) => `<option value="${esc(c.code)}"${c.code === code ? ' selected' : ''}>${esc(c.label)}</option>`)
      .join('');
  }

  const competenceCode = () => el.competence.value;

  function checking() {
    busy = true;
    houses = [];
    selected = new Set();
    el.notice.hidden = true;
    el.summary.hidden = true;
    el.results.innerHTML = '';
    el.empty.hidden = false;
    el.empty.classList.remove('failure');
    el.empty.textContent = 'Consultando o SIGA…';
    renderFooter();
  }

  /**
   * @param {HouseInspections[]} list
   * @param {{ early: boolean, checkedAt: string }} context  early: before the last days of the month
   * @param {string[]} [chosen]  prayer houses to mark, instead of the default
   */
  function render(list, { early, checkedAt }, chosen) {
    busy = false;
    houses = list;
    const mark = chosen ? (h) => h.late.length > 0 && chosen.includes(h.id) : (h) => !early && h.situation === 'missed';
    selected = new Set(list.filter(mark).map((h) => h.id));
    el.empty.hidden = list.length > 0;
    el.empty.textContent = 'Nenhuma inspeção semanal encontrada nesta competência.';
    el.notice.hidden = !early;
    if (early)
      el.notice.textContent =
        'O mês ainda não terminou. Verifique de novo no último ou penúltimo dia antes de lançar os apontamentos.';

    const count = (situation) => list.filter((h) => h.situation === situation).length;
    el.summary.hidden = !list.length;
    el.summary.innerHTML = [
      ...Object.entries(BADGE)
        .filter(([situation]) => count(situation))
        .map(([situation, [tone, text]]) => `<span class="chip ${tone}"><b>${count(situation)}</b> ${text}</span>`),
      `<span class="checked-at">Consultado em ${esc(checkedAt)}</span>`,
    ].join(' ');
    el.results.innerHTML = list.map(row).join('');
    renderFooter();
  }

  /** @param {HouseInspections} house */
  function row(house) {
    const [tone, text] = BADGE[house.situation];
    const name = establishmentLabel(house.establishment);
    const box = house.late.length
      ? `<input type="checkbox" value="${esc(house.id)}" aria-label="Apontar ${esc(name)}"${selected.has(house.id) ? ' checked' : ''}>`
      : '';
    const late = house.late
      .map((i) => `<li>${esc(i.date.slice(0, 5))} · ${esc(i.type)} · ${esc(statusLabel(i.status))}</li>`)
      .join('');
    return `
      <li data-id="${esc(house.id)}" data-situation="${house.situation}">
        <span class="pick">${box}</span>
        <div class="info">
          <span>${esc(name)}</span>
          <small>${esc(establishmentId(house.establishment))}${house.late.length ? ` · ${house.late.length} de ${house.inspections.length} em atraso` : ''}</small>
          <button class="link open-siga" type="button" title="Abrir Manut Preventiva › Inspeção filtrada nesta casa">${ICONS.external}<span>Ver no SIGA</span></button>
          ${late ? `<details><summary>Ver em atraso</summary><ul>${late}</ul></details>` : ''}
        </div>
        <span class="status ${tone}">${text}</span>
      </li>`;
  }

  function renderFooter() {
    el.competence.disabled = busy || !hasCompetences;
    el.refresh.disabled = busy;
    el.run.disabled = busy || !selected.size;
    el.run.querySelector('span').textContent = selected.size
      ? `${handlers.onScreen ? 'Capturar e preparar' : 'Preparar'} ${selected.size} apontamento${selected.size > 1 ? 's' : ''}`
      : 'Preparar apontamentos';
  }

  /** @returns {HouseInspections[]} */
  const readSelection = () => houses.filter((h) => selected.has(h.id));

  /** Leaves the photo without the extension on it. @param {boolean} hidden */
  function conceal(hidden) {
    busy = hidden;
    el.panel.style.visibility = hidden ? 'hidden' : '';
    renderFooter();
  }

  /** @param {string} message */
  function notify(message) {
    el.notice.hidden = false;
    el.notice.textContent = message;
  }

  /** @param {string} message */
  function fail(message) {
    busy = false;
    el.notice.hidden = false;
    el.notice.textContent = message;
    if (!houses.length) el.empty.hidden = true;
    renderFooter();
  }

  return {
    mount,
    open,
    close,
    isOpen: () => !el.panel.hidden,
    isBusy: () => busy,
    setCompetences,
    competenceCode,
    checking,
    render,
    readSelection,
    conceal,
    notify,
    fail,
  };
}

/** @typedef {ReturnType<typeof createInspectionsPanel>} InspectionsPanel */
