// Fiscal council report: launcher → panel → downloads, with the SIGA API and
// the downloads mocked.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeChrome } from '../helpers/fakes.js';

const COMPETENCES = [
  { code: 'g12', label: '12/2026', year: 2026, month: 12 },
  { code: 'g11', label: '11/2026', year: 2026, month: 11 },
  { code: 'g10', label: '10/2026', year: 2026, month: 10 },
];
const HOUSES = [
  { code: 248653, name: 'BR 21-0256 - VILA CÍSPER', type: 5 },
  { code: 248642, name: 'BR 21-0019 - JARDIM VERÔNIA - ERMELINO MATARAZZO', type: 5 },
  { code: 248628, name: 'BR 21-0791 - JARDIM KERALUX - ERMELINO MATARAZZO', type: 5 },
  { code: 248643, name: 'BR 21-0700 - VILA SÍLVIA', type: 5 },
  { code: 100, name: 'BR 21-0001 - ARICANDUVA', type: 5 },
];

let api;
let prefs; // stored preferences of the user
let preferences;
let save;
let sendWhatsapp;

async function mount() {
  vi.resetModules();
  const { createLauncher } = await import('../../src/ui/launcher.js');
  const { createPanel } = await import('../../src/ui/panel.js');
  const { createReportPanel } = await import('../../src/ui/report-panel.js');
  const { initContent } = await import('../../src/content/init.js');
  await initContent({
    launcher: createLauncher(),
    validator: {
      ui: createPanel(),
      siga: { getEntries: async () => [] },
      validate: async () => ({}),
      config: {
        load: async () => ({ consumerCnpj: '61.526.398/0001-99', paymentMethod: 'Dinheiro' }),
        save: async () => {},
      },
      workMonth: () => '',
    },
    report: {
      ui: createReportPanel(),
      api,
      user: () => ({ key: 'id:1', name: 'LUIZ CARLOS' }),
      preferences,
      save,
      sendWhatsapp,
    },
    now: () => new Date(2026, 11, 8),
  });
}

const root = () => document.getElementById('siga-validador').shadowRoot;
const q = (s) => root().querySelector(s);
const qa = (s) => [...root().querySelectorAll(s)];
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const report = (s) => q(`.report-root ${s}`);
const checked = () => qa('.houses input:checked').map((i) => Number(i.value));

async function openReport() {
  q('.fab').click();
  q('.fab-action[data-action="report"]').click();
  await vi.waitFor(() => expect(report('.competence').disabled).toBe(false));
}

beforeEach(() => {
  document.getElementById('siga-validador')?.remove();
  document.body.innerHTML = '<div>SIGA</div>';
  history.replaceState({}, '', '/SIS/SIS99908.aspx');
  vi.stubGlobal('chrome', fakeChrome());
  api = {
    listCompetences: vi.fn(async () => COMPETENCES),
    listEstablishments: vi.fn(async () => HOUSES),
    listVerifications: vi.fn(async (code) => (code === 248643 ? [] : [{ code: code + 1, establishmentCode: code }])),
    getVerification: vi.fn(async (code) => ({
      code,
      typeName: 'CF',
      establishmentCode: code - 1,
      establishmentName: HOUSES.find((h) => h.code === code - 1).name,
      date: '2026-12-07T00:00:00',
      status: 2,
    })),
    fetchReport: vi.fn(async () => new Uint8Array([37, 80, 68, 70])),
  };
  prefs = { establishments: [248653, 248642, 248628, 248643], phones: {}, message: 'Relatório {casa} {competencia}' };
  preferences = vi.fn(() => ({
    load: vi.fn(async () => structuredClone(prefs)),
    save: vi.fn(async (changes) => Object.assign(prefs, structuredClone(changes))),
  }));
  save = vi.fn(async () => {});
  sendWhatsapp = vi.fn(async () => {});
});

afterEach(() => {
  history.replaceState({}, '', '/TES/TES00801.aspx');
});

describe('fiscal council report', () => {
  it('starts with nothing selected for a new user', async () => {
    prefs = { establishments: [], phones: {}, message: '' };
    await mount();
    await openReport();
    expect(checked()).toEqual([]);
    expect(report('.run').disabled).toBe(true);
    expect(text(report('.sub'))).toBe('Preferências de LUIZ CARLOS');
    expect(preferences).toHaveBeenCalledWith({ key: 'id:1', name: 'LUIZ CARLOS' });
  });

  it('opens from the launcher with the previous month and the saved prayer houses', async () => {
    await mount();
    await openReport();
    expect(report('.panel').hidden).toBe(false);
    expect(q('.launcher').hidden).toBe(true);
    expect(report('.competence').selectedOptions[0].textContent).toBe('11/2026');
    expect(checked()).toEqual([248628, 248642, 248653, 248643]); // selected first, alphabetical
    expect(text(report('.count'))).toBe('4 de 5');
    expect(text(report('.destination'))).toBe('Salva em Downloads/Conselho Fiscal 11-2026/');
    expect(text(report('.run'))).toBe('Baixar 4 relatórios');
    expect(api.listCompetences).toHaveBeenCalledTimes(1);
  });

  it('downloads each chosen prayer house into the competence folder', async () => {
    await mount();
    await openReport();
    report('.competence').value = 'g10';
    report('.competence').dispatchEvent(new Event('change'));
    expect(text(report('.destination'))).toBe('Salva em Downloads/Conselho Fiscal 10-2026/');

    report('.run').click();
    await vi.waitFor(() => expect(report('.summary').hidden).toBe(false));
    expect(text(report('.run'))).toBe('Baixar 4 relatórios');

    expect(api.listVerifications.mock.calls.map((c) => c[1])).toEqual(['g10', 'g10', 'g10', 'g10']);
    expect(save.mock.calls.map((c) => c[1])).toEqual([
      'Conselho Fiscal 10-2026/JARDIM KERALUX - ERMELINO MATARAZZO.pdf',
      'Conselho Fiscal 10-2026/JARDIM VERÔNIA - ERMELINO MATARAZZO.pdf',
      'Conselho Fiscal 10-2026/VILA CÍSPER.pdf',
    ]);
    expect(qa('.results li').map((li) => text(li.querySelector('.status')))).toEqual([
      'Salvo',
      'Salvo',
      'Salvo',
      'Sem verificação',
    ]);
    expect(text(report('.summary'))).toBe('3 salvos 1 sem verificação');
    expect(text(report('.progress small'))).toBe('4 de 4');
    expect(prefs.establishments).toEqual([248628, 248642, 248653, 248643]);
  });

  it('lets the user pick other prayer houses and remembers them', async () => {
    await mount();
    await openReport();
    report('.search').value = 'aricand';
    report('.search').dispatchEvent(new Event('input'));
    expect(qa('.houses li').map(text)).toEqual(['ARICANDUVA BR 21-0001']);
    const box = report('.houses input');
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(prefs.establishments).toEqual([248628, 248642, 248653, 248643, 100]);
    expect(text(report('.count'))).toBe('5 de 5');

    report('.search').value = '';
    report('.search').dispatchEvent(new Event('input'));
    report('.toggle-all').click(); // all checked → uncheck all
    expect(checked()).toEqual([]);
    expect(report('.run').disabled).toBe(true);
    expect(text(report('.run'))).toBe('Baixar relatórios');
  });

  it('shows the error of each prayer house and keeps the others', async () => {
    api.fetchReport.mockImplementation(async (v) => {
      if (v.establishmentCode === 248653) throw new Error('A sessão do SIGA expirou.');
      return new Uint8Array([1]);
    });
    await mount();
    await openReport();
    report('.run').click();
    await vi.waitFor(() => expect(report('.summary').hidden).toBe(false));
    const failed = qa('.results li').find((li) => text(li).includes('VILA CÍSPER'));
    expect(text(failed)).toContain('A sessão do SIGA expirou.');
    expect(text(failed.querySelector('.status'))).toBe('Erro');
    expect(text(report('.summary'))).toBe('2 salvos 1 sem verificação 1 com erro');
  });

  it('explains when SIGA data cannot be loaded and tries again on the next opening', async () => {
    api.listCompetences.mockRejectedValueOnce(new Error('A sessão do SIGA expirou.'));
    await mount();
    q('.fab').click();
    q('.fab-action[data-action="report"]').click();
    await vi.waitFor(() => expect(report('.empty').classList.contains('failure')).toBe(true));
    expect(text(report('.empty'))).toContain('A sessão do SIGA expirou.');
    report('.x').click();
    await openReport();
    expect(api.listCompetences).toHaveBeenCalledTimes(2);
  });

  it('opens only one panel at a time on the expenses page', async () => {
    history.replaceState({}, '', '/TES/TES00801.aspx');
    await mount();
    q('.fab').click();
    q('.fab-action[data-action="validate"]').click();
    expect(q('.validator .panel').hidden).toBe(false);
    await openReport();
    expect(q('.validator .panel').hidden).toBe(true);
    expect(report('.panel').hidden).toBe(false);
  });

  it('adds a WhatsApp number to a downloaded prayer house and remembers it', async () => {
    await mount();
    await openReport();
    report('.run').click();
    await vi.waitFor(() => expect(report('.summary').hidden).toBe(false));
    expect(report('.send-all').hidden).toBe(true); // nobody has a number yet

    const row = () => qa('.results li').find((li) => text(li).includes('VILA CÍSPER'));
    row().querySelector('[data-action="edit-phone"]').click();
    const input = row().querySelector('.phone-input');
    input.value = '1234';
    row()
      .querySelector('.phone-edit')
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(row().querySelector('.phone-input').classList.contains('invalid')).toBe(true);

    row().querySelector('.phone-input').value = '(11) 91234-5678';
    row()
      .querySelector('.phone-edit')
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(text(row().querySelector('.phone'))).toBe('+55 (11) 91234-5678');
    expect(prefs.phones).toEqual({ 248653: '5511912345678' });
    expect(text(report('.send-all'))).toBe('Enviar pelo WhatsApp (1)');
    expect(report('.send-all').hidden).toBe(false);
  });

  it('sends the downloaded PDFs with the saved message through WhatsApp', async () => {
    prefs.phones = { 248653: '5511912345678', 248628: '5511900000000', 248643: '5511911111111' };
    await mount();
    await openReport();
    report('.competence').value = 'g10';
    report('.competence').dispatchEvent(new Event('change'));
    report('.run').click();
    await vi.waitFor(() => expect(report('.summary').hidden).toBe(false));
    // Vila Sílvia has a number but no verification: nothing to send.
    expect(text(report('.send-all'))).toBe('Enviar pelo WhatsApp (2)');

    report('.send-all').click();
    await vi.waitFor(() => expect(sendWhatsapp).toHaveBeenCalled());
    const items = sendWhatsapp.mock.calls[0][0];
    expect(items.map((i) => [i.id, i.phone, i.filename, i.caption])).toEqual([
      [
        '248628',
        '5511900000000',
        'JARDIM KERALUX - ERMELINO MATARAZZO.pdf',
        'Relatório JARDIM KERALUX - ERMELINO MATARAZZO 10/2026',
      ],
      ['248653', '5511912345678', 'VILA CÍSPER.pdf', 'Relatório VILA CÍSPER 10/2026'],
    ]);
    expect(items[0].base64).toBe('JVBERg==');

    const status = (code) =>
      text(
        qa('.results li')
          .find((li) => li.dataset.code === String(code))
          .querySelector('.wa-status'),
      );
    expect(status(248653)).toBe('Abrindo o WhatsApp…');
    const fromWorker = (msg) => globalThis.chrome._listeners.forEach((f) => f({ type: 'whatsappStatus', ...msg }));
    fromWorker({ id: '248628', status: 'done' });
    fromWorker({ id: '248653', status: 'ready' });
    expect(status(248628)).toBe('Enviado pelo WhatsApp');
    expect(status(248653)).toBe('Confira e envie no WhatsApp');
    fromWorker({ status: 'cancelled' });
    expect(status(248653)).toBe('Envio interrompido');
  });

  it('saves the message the user edits', async () => {
    await mount();
    await openReport();
    report('.message').value = 'Segue {casa}';
    report('.message').dispatchEvent(new Event('change'));
    expect(prefs.message).toBe('Segue {casa}');
  });

  it('shows when WhatsApp Web could not be opened', async () => {
    prefs.phones = { 248653: '5511912345678' };
    sendWhatsapp.mockRejectedValue(new Error('Não consegui abrir o WhatsApp Web.'));
    await mount();
    await openReport();
    report('.run').click();
    await vi.waitFor(() => expect(report('.summary').hidden).toBe(false));
    qa('.results li [data-action="send"]')[0].click();
    await vi.waitFor(() =>
      expect(text(report('.results'))).toContain('Não enviado: Não consegui abrir o WhatsApp Web.'),
    );
  });
});
