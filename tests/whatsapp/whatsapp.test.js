// WhatsApp Web side: prepares the report in a simulated WhatsApp chat
// (the real one is only checked by hand).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { initWhatsapp } from '../../src/whatsapp/init.js';
import { normalizeText } from './helpers.js';

const TIMEOUTS = { chatTimeoutMs: 300, previewTimeoutMs: 200, typingSettleMs: 150, sentTimeoutMs: 2000 };
const ITEM = {
  id: '248653',
  code: 248653,
  label: 'VILA CÍSPER',
  phone: '5511912345678',
  filename: 'VILA CÍSPER.pdf',
  base64: 'JVBERg==',
  caption: 'Relatório VILA CÍSPER 10/2026',
};

// jsdom has no DataTransfer/ClipboardEvent/DragEvent with files.
class FakeDataTransfer {
  constructor() {
    this.files = [];
    this.items = { add: (f) => this.files.push(f) };
  }
}
class FakeClipboardEvent extends Event {
  constructor(type, init) {
    super(type, init);
    this.clipboardData = init.clipboardData;
  }
}
class FakeDragEvent extends Event {
  constructor(type, init) {
    super(type, init);
    this.dataTransfer = init.dataTransfer;
  }
}

const typing = (e) => {
  e.target.textContent += e.data;
};

/** Simulated chat: pasting (or dropping) a file opens a preview with a caption box. */
function chat({ acceptPaste = true, acceptDrop = true } = {}) {
  document.body.innerHTML = `
    <div id="side"><div contenteditable="true" class="search"></div></div>
    <div id="main"><footer><div contenteditable="true" class="composer"></div></footer></div>`;
  const attached = [];
  const openPreview = (files) => {
    attached.push(...files);
    const preview = document.createElement('div');
    preview.className = 'preview';
    preview.innerHTML = '<div contenteditable="true" class="caption"></div>';
    document.body.appendChild(preview);
  };
  document
    .querySelector('.composer')
    .addEventListener('paste', (e) => acceptPaste && openPreview(e.clipboardData.files));
  document.querySelector('#main').addEventListener('drop', (e) => acceptDrop && openPreview(e.dataTransfer.files));
  // Typing (WhatsApp's editor listens to beforeinput).
  document.removeEventListener('beforeinput', typing);
  document.addEventListener('beforeinput', typing);
  return { attached };
}

let sent;
let banner;

function send(job) {
  const log = sent; // a test still running after it ends doesn't write into the next one
  return vi.fn(async (msg) => {
    log.push(msg);
    return msg.type === 'whatsappCurrent' ? job : true;
  });
}

beforeEach(() => {
  vi.stubGlobal('DataTransfer', FakeDataTransfer);
  vi.stubGlobal('ClipboardEvent', FakeClipboardEvent);
  vi.stubGlobal('DragEvent', FakeDragEvent);
  sent = [];
  banner = { show: vi.fn(), remove: vi.fn() };
  document.execCommand = undefined;
});

afterEach(() => {
  document.body.innerHTML = '';
});

const reports = () => sent.filter((m) => m.type === 'whatsappReport').map((m) => m.status);
const lastBanner = () => banner.show.mock.calls.at(-1)[0];

describe('WhatsApp Web', () => {
  it('does nothing when there is no report waiting for this tab', async () => {
    const result = await initWhatsapp({ doc: document, send: send(null), banner, timeouts: TIMEOUTS });
    expect(result).toBe('idle');
    expect(banner.show).not.toHaveBeenCalled();
  });

  it('attaches the PDF, writes the caption and waits for the user to send', async () => {
    const { attached } = chat();
    const running = initWhatsapp({
      doc: document,
      send: send({ item: ITEM, index: 0, total: 2 }),
      banner,
      timeouts: TIMEOUTS,
    });
    await vi.waitFor(() => expect(reports()).toEqual(['ready']));
    expect(attached.map((f) => [f.name, f.type])).toEqual([['VILA CÍSPER.pdf', 'application/pdf']]);
    expect(normalizeText(document.querySelector('.caption').textContent)).toBe('Relatório VILA CÍSPER 10/2026');
    expect(document.querySelector('.composer').textContent).toBe('');
    expect(lastBanner().detail).toBe('Confira o PDF e a mensagem e clique em enviar no WhatsApp.');

    document.querySelector('.preview').remove(); // the user clicked send
    expect(await running).toBe('done');
    expect(reports()).toEqual(['ready', 'done']);
  });

  it('drops the file on the chat when pasting does not work', async () => {
    const { attached } = chat({ acceptPaste: false });
    initWhatsapp({ doc: document, send: send({ item: ITEM, index: 0, total: 1 }), banner, timeouts: TIMEOUTS });
    await vi.waitFor(() => expect(reports()).toEqual(['ready']));
    expect(attached).toHaveLength(1);
  });

  it('leaves the message in the box and asks to attach by hand when WhatsApp ignores the file', async () => {
    chat({ acceptPaste: false, acceptDrop: false });
    const result = await initWhatsapp({
      doc: document,
      send: send({ item: ITEM, index: 0, total: 1 }),
      banner,
      timeouts: TIMEOUTS,
    });
    expect(result).toBe('manual');
    expect(document.querySelector('.composer').textContent).toBe('Relatório VILA CÍSPER 10/2026');
    expect(reports()).toEqual(['manual']);
    expect(lastBanner().detail).toContain('Anexe "VILA CÍSPER.pdf"');
    lastBanner()
      .actions.find((a) => a.label === 'Próxima')
      .onClick();
    expect(reports()).toEqual(['manual', 'done']);
  });

  it('reports a number that is not on WhatsApp', async () => {
    document.body.innerHTML = '<div role="dialog">O número de telefone compartilhado por url é inválido.</div>';
    const result = await initWhatsapp({
      doc: document,
      send: send({ item: ITEM, index: 0, total: 1 }),
      banner,
      timeouts: TIMEOUTS,
    });
    expect(result).toBe('failed');
    expect(lastBanner()).toMatchObject({ tone: 'error', detail: 'Este número não está no WhatsApp.' });
    lastBanner()
      .actions.find((a) => a.label === 'Continuar')
      .onClick();
    expect(sent.at(-1)).toMatchObject({ type: 'whatsappReport', status: 'failed' });
  });

  it('lets the user skip or stop the sending', async () => {
    chat();
    initWhatsapp({ doc: document, send: send({ item: ITEM, index: 0, total: 3 }), banner, timeouts: TIMEOUTS });
    await vi.waitFor(() => expect(reports()).toEqual(['ready']));
    lastBanner()
      .actions.find((a) => a.label === 'Pular')
      .onClick();
    lastBanner()
      .actions.find((a) => a.label === 'Parar envios')
      .onClick();
    expect(sent.slice(-2).map((m) => m.type + ':' + (m.status ?? ''))).toEqual([
      'whatsappReport:skipped',
      'whatsappCancel:',
    ]);
  });

  it('writes the caption only once when WhatsApp shows the text a moment later', async () => {
    chat();
    // Like WhatsApp's editor: handles insertText itself (returns false) and updates the screen later.
    document.execCommand = vi.fn((command, _ui, text) => {
      const target = document.activeElement;
      setTimeout(() => {
        target.textContent += text;
      }, 60);
      return false;
    });
    const running = initWhatsapp({
      doc: document,
      send: send({ item: ITEM, index: 0, total: 1 }),
      banner,
      timeouts: TIMEOUTS,
    });
    await vi.waitFor(() => expect(reports()).toEqual(['ready']));
    await new Promise((r) => setTimeout(r, 200));
    expect(document.querySelector('.caption').textContent).toBe('Relatório VILA CÍSPER 10/2026');
    expect(document.execCommand).toHaveBeenCalledTimes(1);
    document.querySelector('.preview').remove();
    await running;
  });

  it('does not type again when the caption already has the message', async () => {
    chat();
    document.querySelector('.composer').addEventListener('paste', () => {
      setTimeout(() => {
        document.querySelector('.caption').textContent = 'Relatório VILA CÍSPER 10/2026';
      }, 0);
    });
    initWhatsapp({ doc: document, send: send({ item: ITEM, index: 0, total: 1 }), banner, timeouts: TIMEOUTS });
    await vi.waitFor(() => expect(reports()).toEqual(['ready']));
    expect(document.querySelector('.caption').textContent).toBe('Relatório VILA CÍSPER 10/2026');
  });
});
