// @ts-check
// Drives the "Não conformidade" form of SIGA (siga-front, VER00203/VER00204):
// opens it and fills the fields the way a person would. It never clicks a
// save button; it only notices when the user does.
import { FINDINGS } from '../../config.js';
import { normalizeItem } from '../../domain/findings.js';
import { base64ToBytes } from '../bytes.js';

/** @typedef {import('../../domain/findings.js').Finding} Finding */
/** @typedef {'saved' | 'unconfirmed' | 'cancelled' | 'aborted'} FormOutcome */

/** @param {number} ms */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** @param {Element | null | undefined} el */
const label = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();

/**
 * @param {Object} [deps]
 * @param {Document} [deps.doc]
 * @param {number} [deps.timeoutMs]        waiting for the page, the form and the item list
 * @param {number} [deps.confirmTimeoutMs] waiting for the new row after saving
 * @param {number} [deps.pollMs]
 */
export function createFindingForm({ doc = document, timeoutMs = 20000, confirmTimeoutMs = 10000, pollMs = 150 } = {}) {
  /**
   * @template T
   * @param {() => T} read
   * @param {number} [limit]
   * @returns {Promise<T | null>} null on timeout
   */
  async function waitFor(read, limit = timeoutMs) {
    const end = Date.now() + limit;
    for (;;) {
      const value = read();
      if (value) return value;
      if (Date.now() >= end) return null;
      await sleep(pollMs);
    }
  }

  const modal = () => /** @type {HTMLElement | null} */ (doc.querySelector('ngb-modal-window app-ver00204'));
  /** @param {string} name */
  const control = (name) =>
    /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ (
      modal()?.querySelector(`[formcontrolname="${name}"]`) ?? null
    );
  const establishment = () =>
    /** @type {HTMLInputElement | null} */ (doc.querySelector('app-ver00203 input[name="localidade"]'))?.value.trim() ??
    '';
  const newButton = () =>
    /** @type {HTMLButtonElement | undefined} */ (
      [...doc.querySelectorAll('app-ver00203 button')].find((b) => /^não conformidade$/i.test(label(b)))
    );

  /** Findings registered in the verification ("… de N registros"); null if the page doesn't tell. */
  function registeredCount() {
    const page = doc.querySelector('app-ver00203');
    const m = /Mostrando de\s*\d+\s*até\s*\d+\s*de\s*(\d+)\s*registros/i.exec(label(page));
    return m ? Number(m[1]) : null;
  }

  /**
   * The form only lists the items after the verification itself is loaded.
   * @returns {Promise<string>} name of the prayer house on the page
   */
  async function ready() {
    const name = await waitFor(establishment);
    if (!name) throw new Error('A tela da verificação não carregou.');
    return name;
  }

  /** Closes the form without saving, if it is open. */
  async function close() {
    if (!modal()) return;
    const cancel = /** @type {HTMLElement | undefined} */ (
      [...(modal()?.querySelectorAll('.modal-footer button') ?? [])].find((b) => /^cancelar$/i.test(label(b)))
    );
    cancel?.click();
    if (!(await waitFor(() => !modal(), 3000)))
      throw new Error('Não consegui limpar o formulário. Feche-o e tente de novo.');
  }

  /**
   * Waits until the verification screen is gone. siga-front reads the
   * verification only when it creates the screen, so it cannot be reused.
   * @returns {Promise<boolean>}
   */
  const left = async () => !!(await waitFor(() => !doc.querySelector('app-ver00203')));

  /** Opens a clean form. One with data (skipped finding, "Preencher de novo") is discarded first, attachments included. */
  async function open() {
    if (modal()) {
      const used =
        control('observacao')?.value || control('dataDocumento')?.value || modal()?.querySelector('.single-file');
      if (!used) return;
      await close();
    }
    const button = newButton();
    if (!button || button.disabled)
      throw new Error('Não achei o botão "Não conformidade". A verificação pode estar encerrada.');
    button.click();
    if (!(await waitFor(modal))) throw new Error('O formulário de não conformidade não abriu.');
  }

  /**
   * @param {HTMLInputElement | HTMLTextAreaElement} field
   * @param {string} value
   */
  function type(field, value) {
    field.focus();
    field.value = value;
    for (const event of ['input', 'change', 'blur']) field.dispatchEvent(new Event(event, { bubbles: true }));
  }

  /**
   * Picks an option of an ng-select.
   * @param {string} name
   * @param {(text: string) => boolean} matches
   * @returns {Promise<boolean>}
   */
  async function choose(name, matches) {
    const select = modal()?.querySelector(`ng-select[formcontrolname="${name}"]`);
    if (!select) return false;
    /** @param {string} selector */
    const press = (selector) =>
      select.querySelector(selector)?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    if (!doc.querySelector('ng-dropdown-panel')) press('.ng-select-container');
    const option = await waitFor(
      () =>
        /** @type {HTMLElement | undefined} */ (
          [...doc.querySelectorAll('ng-dropdown-panel .ng-option')].find((o) => matches(label(o)))
        ),
    );
    if (!option) {
      press('.ng-arrow-wrapper'); // closes the list
      return false;
    }
    option.click();
    return !!(await waitFor(() => matches(label(select.querySelector('.ng-value-label'))), 2000));
  }

  /** @param {import('../../domain/findings.js').Evidence} evidence */
  async function attach(evidence) {
    const files = modal()?.querySelector('app-c-arquivos');
    const tab = /** @type {HTMLElement | undefined} */ (
      [...(files?.querySelectorAll('a.nav-link') ?? [])].find((a) => label(a) === 'Anexar')
    );
    tab?.click();
    const input = await waitFor(
      () => /** @type {HTMLInputElement | null} */ (files?.querySelector('input[type="file"]') ?? null),
      3000,
    );
    if (!files || !input) return false;
    const listed = () => label(files.querySelector('.files-list')).includes(evidence.name);
    const transfer = new DataTransfer();
    const bytes = /** @type {Uint8Array<ArrayBuffer>} */ (base64ToBytes(evidence.base64));
    transfer.items.add(new File([bytes], evidence.name, { type: evidence.type }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return !!(await waitFor(listed, 3000));
  }

  /**
   * Opens the form (if needed) and fills it.
   * @param {Finding} finding
   * @returns {Promise<string[]>} what the user has to complete by hand
   */
  async function fill(finding) {
    await open();
    /** @type {string[]} */
    const problems = [];
    if (!finding.item) problems.push('Escolha o Item de Verificação.');
    else if (!(await choose('codigoItemVerificacao', (t) => normalizeItem(t.split(' ')[0]) === finding.item)))
      problems.push(`Não achei o item ${finding.item} na lista; escolha à mão.`);

    const recurrence = finding.recurrence ? 'Sim' : 'Não';
    const current = label(modal()?.querySelector('ng-select[formcontrolname="reincidencia"] .ng-value-label'));
    if (current !== recurrence && !(await choose('reincidencia', (t) => t === recurrence)))
      problems.push(`Marque Reincidência como "${recurrence}".`);

    for (const [name, value, title] of [
      ['dataDocumento', finding.documentDate, 'Data Documento'],
      ['numeroDocumento', finding.documentNumber, 'N Documento'],
      ['observacao', finding.note, 'Observação'],
    ]) {
      const field = control(name);
      if (field) type(field, value);
      if (field?.value !== value) problems.push(`Confira o campo ${title}.`);
    }

    if (finding.evidence && !(await attach(finding.evidence)))
      problems.push('Não consegui anexar a evidência; anexe à mão.');
    return problems;
  }

  /**
   * Waits for what the user does with the form. "Saved" needs a click on a
   * save button, the form gone (or cleared, on "Salvar e Novo") and one more
   * row in the list of the verification.
   * @param {AbortSignal} signal
   * @returns {Promise<FormOutcome>}
   */
  async function outcome(signal) {
    const before = registeredCount();
    let saveClicked = false;
    const onClick = (/** @type {Event} */ e) => {
      const button = /** @type {Element | null} */ (e.target)?.closest?.('app-ver00204 button');
      if (!button) return;
      if (/^salvar/i.test(label(button))) saveClicked = true;
      else if (/^(cancelar|fechar)$/i.test(label(button)) || button.classList.contains('btn-close'))
        saveClicked = false;
    };
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (e.key === 'Escape') saveClicked = false; // Esc closes the form without saving
    };
    doc.addEventListener('click', onClick, true);
    doc.addEventListener('keydown', onKey, true);
    try {
      for (;;) {
        if (signal.aborted) return 'aborted';
        const cleared = !!modal() && !control('observacao')?.value && !control('dataDocumento')?.value;
        if (saveClicked && (!modal() || cleared)) {
          if (before == null) return 'saved';
          const grew = await waitFor(() => (registeredCount() ?? 0) > before, confirmTimeoutMs);
          return grew ? 'saved' : 'unconfirmed';
        }
        if (!saveClicked && !modal()) return 'cancelled';
        await sleep(pollMs);
      }
    } finally {
      doc.removeEventListener('click', onClick, true);
      doc.removeEventListener('keydown', onKey, true);
    }
  }

  /** @param {string} path @returns {number | null} */
  const verificationOf = (path) => {
    const m = FINDINGS.FORM_ROUTE.exec(path);
    return m ? Number(m[1]) : null;
  };

  return { ready, close, left, fill, outcome, verificationOf };
}

/** @typedef {ReturnType<typeof createFindingForm>} FindingForm */
