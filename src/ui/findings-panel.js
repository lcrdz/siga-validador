// Findings side panel: loads the files produced by the check skill and opens
// the verification of each prayer house to register them. Same look as the
// other panels.
import { pendingFindings } from '../domain/findings.js';
import { establishmentId, establishmentLabel } from '../domain/fiscal-report.js';
import { esc } from '../infra/text.js';
import { ICONS } from './icons.js';
import { makeMinimizable } from './minimize.js';

/** @typedef {import('../domain/findings.js').FindingsBatch} FindingsBatch */
/** @typedef {import('../app/check-findings.js').BatchTarget} BatchTarget */

/** status → [badge class, text] */
const BADGE = {
  pending: ['pending', 'Pendente'],
  saved: ['ok', 'No SIGA'],
  skipped: ['manual', 'Pulado'],
};

function markup() {
  return `
    <div class="findings-root">
      <aside class="panel findings" hidden aria-label="Lançar apontamentos">
        <header>
          <h1>Lançar apontamentos</h1>
          <p class="sub">Verificação do Conselho Fiscal</p>
          <button class="x" type="button" title="Fechar" aria-label="Fechar">×</button>
        </header>
        <section class="load">
          <button class="primary pick" type="button">${ICONS.report}<span>Carregar arquivos</span></button>
          <input class="files" type="file" accept=".json,application/json" multiple hidden>
          <p>Um arquivo de apontamentos por casa de oração. A extensão preenche; quem salva é você.</p>
        </section>
        <p class="notice" role="alert" hidden></p>
        <div class="table-wrap">
          <div class="batches"></div>
          <p class="empty">Nenhum apontamento carregado.</p>
        </div>
      </aside>
    </div>`;
}

export function createFindingsPanel() {
  let root, el, handlers, size;

  /**
   * @param {Object} deps
   * @param {Element} deps.container
   * @param {() => Promise<void>} deps.check
   * @param {(files: File[]) => Promise<void>} deps.load
   * @param {(batchId: string) => Promise<void>} deps.remove
   * @param {(batchId: string) => Promise<void>} deps.restore
   * @param {(batchId: string, verifications: Record<string, number>) => Promise<void>} deps.start
   * @param {(open: boolean) => void} [deps.onToggle]
   */
  function mount({ container, onToggle = () => {}, ...actions }) {
    handlers = { ...actions, onToggle };
    container.insertAdjacentHTML('beforeend', markup());
    root = container.lastElementChild;
    const q = (s) => root.querySelector(s);
    el = {
      panel: q('.panel'),
      close: q('.x'),
      pick: q('.pick'),
      files: q('.files'),
      alert: q('.notice'),
      batches: q('.batches'),
      empty: q('.empty'),
    };
    size = makeMinimizable(el.panel);
    el.close.addEventListener('click', close);
    el.pick.addEventListener('click', () => el.files.click());
    el.files.addEventListener('change', () => {
      const files = [...el.files.files];
      el.files.value = ''; // the same file can be loaded again
      if (files.length) handlers.load(files);
    });
    el.batches.addEventListener('click', (e) => {
      const button = e.target.closest('button[data-do]');
      if (!button) return;
      const id = button.closest('.house').dataset.id;
      if (button.dataset.do === 'start') handlers.start(id, chosenVerifications());
      else handlers[button.dataset.do](id);
    });
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') close();
    });
  }

  async function open() {
    el.panel.hidden = false;
    size.set(false);
    handlers.onToggle(true);
    await handlers.check();
  }

  function close() {
    el.panel.hidden = true;
    handlers.onToggle(false);
  }

  function chosenVerifications() {
    return Object.fromEntries(
      [...el.batches.querySelectorAll('.house')]
        .map((h) => [h.dataset.id, Number(h.querySelector('select')?.value || h.dataset.verification)])
        .filter(([, code]) => code),
    );
  }

  /**
   * @param {FindingsBatch[]} batches
   * @param {Record<string, BatchTarget>} [targets]  verification of each batch, once checked
   */
  function render(batches, targets = {}) {
    el.alert.hidden = true;
    el.empty.hidden = batches.length > 0;
    el.batches.innerHTML = batches.map((b) => house(b, targets[b.id])).join('');
  }

  /** @param {FindingsBatch} batch @param {BatchTarget} [target] */
  function house(batch, target) {
    const pending = pendingFindings(batch).length;
    const skipped = batch.findings.some((f) => f.status === 'skipped');
    const codes = target?.verifications ?? [];
    const picker =
      codes.length > 1
        ? `<select aria-label="Verificação">${codes.map((c) => `<option value="${c}">Verificação ${c}</option>`).join('')}</select>`
        : '';
    const action = pending
      ? `<button class="primary" type="button" data-do="start"${codes.length ? '' : ' disabled'}>Abrir e preencher ${pending}</button>`
      : `<span class="status ${skipped ? 'manual' : 'ok'}">${batch.findings.length ? (skipped ? 'Com pulados' : 'Concluída') : 'Sem apontamentos'}</span>`;
    return `
      <section class="house" data-id="${esc(batch.id)}" data-verification="${codes.length === 1 ? codes[0] : ''}">
        <div class="house-head">
          <h2>${esc(establishmentLabel(batch.establishment))}
            <small>${esc(establishmentId(batch.establishment))} · ${esc(batch.competence)}${codes.length === 1 ? ` · verificação ${codes[0]}` : ''}</small></h2>
          ${picker}${action}
          ${skipped ? '<button class="link" type="button" data-do="restore">Retomar pulados</button>' : ''}
          <button class="link" type="button" data-do="remove">Remover</button>
        </div>
        ${target?.message ? `<p class="note">${esc(target.message)}</p>` : ''}
        <ul class="results">${batch.findings.map(row).join('')}</ul>
      </section>`;
  }

  /** @param {import('../domain/findings.js').Finding} f */
  function row(f) {
    const [badge, label] = BADGE[f.status];
    return `
      <li>
        <div class="info">
          <span>${esc(f.item || 'Item a escolher')} · Doc ${esc(f.documentNumber || '-')} · ${esc(f.documentDate)}</span>
          <small>${esc(f.note)}</small>
          ${f.evidence ? '' : '<small class="error-text">Sem evidência anexada.</small>'}
        </div>
        <span class="status ${badge}">${label}</span>
      </li>`;
  }

  function checking() {
    for (const b of el.batches.querySelectorAll('[data-do="start"]')) b.textContent = 'Conferindo no SIGA…';
  }

  /** @param {string} message */
  function fail(message) {
    el.alert.textContent = message;
    el.alert.hidden = false;
  }

  return { mount, open, close, isOpen: () => !el.panel.hidden, render, checking, fail };
}

/** @typedef {ReturnType<typeof createFindingsPanel>} FindingsPanel */
