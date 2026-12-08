// Prepares a report in the open WhatsApp Web chat: attaches the PDF and writes
// the caption. It never clicks "send": the user checks and sends it.
//
// WhatsApp Web has no API for this; we use what a person does (paste or drop
// the file in the chat). If WhatsApp changes its screen and that stops
// working, the text is left in the message box and the user attaches the PDF.

/**
 * Waits until fn() returns something truthy.
 * @template T
 * @param {() => T} fn
 * @param {{ timeout: number, interval?: number }} options
 * @returns {Promise<T | null>}
 */
export function waitFor(fn, { timeout, interval = 250 }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      let value;
      try {
        value = fn();
      } catch {
        value = null;
      }
      if (value) return resolve(value);
      if (Date.now() - started >= timeout) return resolve(null);
      setTimeout(tick, interval);
    };
    tick();
  });
}

/** Message box of the open chat. @param {Document} doc */
export const composer = (doc) => doc.querySelector('#main footer [contenteditable="true"]');

/** WhatsApp's dialog for a number that is not on WhatsApp. @param {Document} doc */
export function invalidNumberDialog(doc) {
  for (const dialog of doc.querySelectorAll('[role="dialog"], [data-animate-modal-popup="true"]')) {
    if (/inv[aá]lid|n[aã]o est[aá] no whatsapp|not on whatsapp/i.test(dialog.textContent || '')) return dialog;
  }
  return null;
}

/**
 * Caption box of the attachment preview: an editable field outside the chat
 * footer and the side bar.
 * @param {Document} doc
 */
export function captionBox(doc) {
  return (
    [...doc.querySelectorAll('[contenteditable="true"]')].find(
      (el) => !el.closest('#main footer') && !el.closest('#side') && !el.closest('#siga-validador-whatsapp'),
    ) ?? null
  );
}

/** @param {File} file */
function transfer(file) {
  const data = new DataTransfer();
  data.items.add(file);
  return data;
}

/**
 * Same as pasting the file (Ctrl+V) into the message box.
 * @param {Element} target
 * @param {File} file
 */
export function pasteFile(target, file) {
  /** @type {HTMLElement} */ (target).focus?.();
  target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer(file), bubbles: true, cancelable: true }));
}

/**
 * Same as dragging the file onto the chat.
 * @param {Element} target
 * @param {File} file
 */
export function dropFile(target, file) {
  const dataTransfer = transfer(file);
  for (const type of ['dragenter', 'dragover', 'drop']) {
    target.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
  }
}

const squash = (/** @type {string | null | undefined} */ t) => (t || '').replace(/\s+/g, ' ').trim();

/**
 * Types text into an editable field, once. WhatsApp's editor updates the
 * screen a moment after the input, so each way of typing gets time to show
 * up before trying the next one, and none is tried once the field has text
 * (trying again in a hurry is what repeated the message).
 * @param {Document} doc
 * @param {HTMLElement} el
 * @param {string} text
 * @param {{ settleMs?: number }} [options]
 * @returns {Promise<boolean>} true if the text is in the field
 */
export async function typeText(doc, el, text, { settleMs = 600 } = {}) {
  const has = () => squash(el.textContent).includes(squash(text).slice(0, 24));
  if (has()) return true; // already there (e.g. WhatsApp kept what was typed)

  const attempts = [
    () => typeof doc.execCommand === 'function' && doc.execCommand('insertText', false, text),
    () =>
      el.dispatchEvent(
        new InputEvent('beforeinput', { inputType: 'insertText', data: text, bubbles: true, cancelable: true }),
      ),
    () => {
      const data = new DataTransfer();
      data.setData('text/plain', text);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    },
  ];
  for (const attempt of attempts) {
    el.focus();
    try {
      attempt();
    } catch {
      continue;
    }
    if (await waitFor(() => squash(el.textContent), { timeout: settleMs, interval: 50 })) return has();
  }
  return false;
}

/**
 * @typedef {{ status: 'ready', caption: HTMLElement }
 *   | { status: 'manual', message: string }
 *   | { status: 'failed', message: string }} PrepareResult
 */

/**
 * @param {Document} doc
 * @param {{ file: File, caption: string }} report
 * @param {{ chatTimeoutMs: number, previewTimeoutMs: number, typingSettleMs?: number }} timeouts
 * @returns {Promise<PrepareResult>}
 */
export async function prepareChat(doc, { file, caption }, { chatTimeoutMs, previewTimeoutMs, typingSettleMs }) {
  const opened = await waitFor(() => composer(doc) || invalidNumberDialog(doc), { timeout: chatTimeoutMs });
  if (!opened) return { status: 'failed', message: 'A conversa não abriu. Confira se o WhatsApp Web está conectado.' };
  if (invalidNumberDialog(doc)) return { status: 'failed', message: 'Este número não está no WhatsApp.' };

  const box = /** @type {HTMLElement} */ (composer(doc));
  const tries = [() => pasteFile(box, file), () => dropFile(doc.querySelector('#main') ?? box, file)];
  for (const attach of tries) {
    try {
      attach();
    } catch {
      continue;
    }
    const preview = await waitFor(() => captionBox(doc), { timeout: previewTimeoutMs / tries.length });
    if (preview) {
      await typeText(doc, /** @type {HTMLElement} */ (preview), caption, { settleMs: typingSettleMs });
      return { status: 'ready', caption: /** @type {HTMLElement} */ (preview) };
    }
  }

  await typeText(doc, box, caption, { settleMs: typingSettleMs });
  return {
    status: 'manual',
    message: `Não consegui anexar o PDF sozinho. Anexe "${file.name}" (está na pasta Downloads) e envie.`,
  };
}
