// Helper card shown next to the "Não conformidade" form in siga-front: which
// finding is on the form, what to check and the evidence.
import { FINDINGS } from '../config.js';
import { pendingFindings } from '../domain/findings.js';
import { establishmentLabel } from '../domain/fiscal-report.js';
import { esc } from '../infra/text.js';
import { STYLES } from './styles.js';

const CARD_STYLES = `
  .card {
    position: fixed; top: 8px; right: 8px; z-index: 2147483000; width: 216px; padding: var(--sv-space-3);
    display: grid; gap: var(--sv-space-2); background: var(--sv-bg); border: 1px solid var(--sv-border);
    border-top: 3px solid var(--sv-primary); border-radius: var(--sv-radius); box-shadow: 0 6px 22px rgba(0,0,0,.28);
  }
  .card h1 { font-size: 13px; }
  .card p { margin: 0; overflow-wrap: anywhere; }
  .card .muted { color: var(--sv-muted); font-size: 12px; }
  .card ul { margin: 0; padding: 6px 8px 6px 22px; border-radius: var(--sv-radius); background: var(--sv-manual-bg); color: var(--sv-manual); font-size: 12px; }
  .card .failure { color: var(--sv-divergent); }
  .card .buttons { display: flex; flex-wrap: wrap; gap: 6px; }
  .card .buttons button { padding: 4px 9px; font-size: 12px; }
  .card .thumb { border: 1px solid var(--sv-border); border-radius: var(--sv-radius); padding: 0; background: #fff; overflow: hidden; max-height: 110px; cursor: zoom-in; }
  .card .thumb img { display: block; width: 100%; }
  .zoom { position: fixed; inset: 0; z-index: 2147483001; overflow: auto; padding: 16px; border: 0; background: rgba(10,14,20,.82); text-align: center; cursor: zoom-out; }
  .zoom img { max-width: 100%; background: #fff; }
`;
// In narrow windows the card would cover the form: it becomes a strip and the form moves down.
const NARROW = '(max-width: 1259px)';
const CARD_NARROW = `@media ${NARROW} { .card { left: 8px; width: auto; max-height: 230px; overflow: auto; } .card .thumb { display: none; } }`;
const PAGE_NARROW = `@media ${NARROW} { ngb-modal-window .modal-dialog { margin-top: 250px !important; } }`;

/** @param {Document} [doc] */
export function createFindingCard(doc = document) {
  let host, root, pageStyle, handlers;

  /**
   * @param {Object} actions
   * @param {() => void} actions.refill
   * @param {(id: string, status: 'saved' | 'skipped') => void} actions.mark
   * @param {(batchId: string) => void} actions.openBatch
   * @param {() => void} actions.finish
   */
  function mount(actions) {
    handlers = actions;
  }

  function ensureHost() {
    if (host?.isConnected) return;
    doc.getElementById(FINDINGS.HOST_ID)?.remove();
    host = doc.createElement('div');
    host.id = FINDINGS.HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${STYLES}${CARD_STYLES}${CARD_NARROW}</style><div class="root"></div>`;
    root = shadow.querySelector('.root');
    doc.documentElement.appendChild(host);
    pageStyle = doc.createElement('style');
    pageStyle.textContent = PAGE_NARROW;
    doc.head.appendChild(pageStyle);
    // The form traps the focus and listens to keys: what happens in the card stays in the card.
    for (const type of ['keydown', 'mousedown']) host.addEventListener(type, (e) => e.stopPropagation());
  }

  function hide() {
    host?.remove();
    pageStyle?.remove();
    host = null;
  }

  /** @param {import('../app/run-findings.js').RunnerView} view */
  function show({ state, batch, finding, problems = [], next, message, notice }) {
    ensureHost();
    const total = batch.findings.length;
    const position = finding ? batch.findings.findIndex((f) => f.id === finding.id) + 1 : total;
    const title =
      state === 'done'
        ? `${establishmentLabel(batch.establishment)}: concluída`
        : !finding
          ? establishmentLabel(batch.establishment)
          : `Apontamento ${position} de ${total}: ${establishmentLabel(batch.establishment)}`;

    const text = {
      opening: 'Conferindo a situação da verificação…',
      filling: 'Preenchendo o formulário…',
      review: 'Revise os campos e salve no próprio SIGA. O próximo abre sozinho.',
      cancelled: 'O formulário foi fechado sem salvar.',
      unconfirmed: 'Não vi o apontamento novo na lista. Confira se ele foi salvo antes de continuar.',
      failed: message,
      done: summary(batch),
    }[state];

    const checks = [...problems, ...(state === 'review' && finding.reviewHint ? [finding.reviewHint] : [])];
    const image = finding?.evidence?.type.startsWith('image/') ? finding.evidence : null;
    const button = (action, label, main = false) =>
      `<button type="button" class="${main ? 'primary' : 'secondary'}" data-do="${action}">${esc(label)}</button>`;
    const buttons = {
      opening: [],
      filling: [],
      review: [button('refill', 'Preencher de novo'), button('skip', 'Pular')],
      cancelled: [button('refill', 'Abrir de novo', true), button('skip', 'Pular')],
      unconfirmed: [button('saved', 'Já está salvo', true), button('refill', 'Preencher de novo')],
      failed: [button('refill', 'Tentar de novo', true), ...(finding ? [button('skip', 'Pular')] : [])],
      done: next ? [button('next', `Abrir ${establishmentLabel(next.establishment)}`, true)] : [],
    }[state];

    root.innerHTML = `
      <section class="card" aria-live="polite" data-state="${state}">
        <h1>${esc(title)}</h1>
        ${finding ? `<p class="muted">Lançto ${esc(finding.entry || '-')} · Item ${esc(finding.item || 'a escolher')} · Doc ${esc(finding.documentNumber || '-')}</p>` : ''}
        <p class="${state === 'failed' ? 'failure' : ''}">${esc(text)}</p>
        ${notice ? `<p class="muted">${esc(notice)}</p>` : ''}
        ${checks.length ? `<ul>${checks.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
        ${image ? `<button type="button" class="thumb" title="Ampliar a evidência"><img alt="Evidência" src="data:${esc(image.type)};base64,${image.base64}"></button>` : ''}
        <div class="buttons">${buttons.join('')}${button('finish', state === 'done' ? 'Fechar' : 'Parar')}</div>
      </section>`;

    const actions = {
      refill: () => handlers.refill(),
      skip: () => handlers.mark(finding.id, 'skipped'),
      saved: () => handlers.mark(finding.id, 'saved'),
      next: () => handlers.openBatch(next.id),
      finish: () => handlers.finish(),
    };
    for (const b of root.querySelectorAll('[data-do]')) b.addEventListener('click', actions[b.dataset.do]);
    root.querySelector('.thumb')?.addEventListener('click', () => zoom(image));
  }

  function zoom(image) {
    const overlay = doc.createElement('button');
    overlay.type = 'button';
    overlay.className = 'zoom';
    overlay.title = 'Fechar';
    overlay.innerHTML = `<img alt="Evidência ampliada" src="data:${esc(image.type)};base64,${image.base64}">`;
    overlay.addEventListener('click', () => overlay.remove());
    root.appendChild(overlay);
  }

  function summary(batch) {
    const count = (status) => batch.findings.filter((f) => f.status === status).length;
    const parts = [`${count('saved')} no SIGA`];
    if (count('skipped')) parts.push(`${count('skipped')} pulado(s)`);
    if (pendingFindings(batch).length) parts.push(`${pendingFindings(batch).length} pendente(s)`);
    return `${parts.join(', ')}.`;
  }

  return { mount, show, hide };
}
