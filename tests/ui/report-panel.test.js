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
let openUrl;

let inspectionApi;

async function mount() {
  vi.resetModules();
  const { createLauncher } = await import('../../src/ui/launcher.js');
  const { createPanel } = await import('../../src/ui/panel.js');
  const { createFindingsPanel } = await import('../../src/ui/findings-panel.js');
  const { createFindingsStorage } = await import('../../src/infra/storage/findings.js');
  const { createReportPanel } = await import('../../src/ui/report-panel.js');
  const { createInspectionsPanel } = await import('../../src/ui/inspections-panel.js');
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
      openUrl,
    },
    inspections: { ui: createInspectionsPanel(), api: inspectionApi, screen: {}, links: {} },
    findings: { ui: createFindingsPanel(), api, storage: createFindingsStorage() },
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
  inspectionApi = {};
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
  openUrl = vi.fn();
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
    expect(qa('.results [data-action="send"]')).toHaveLength(0); // nobody has a number yet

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
    expect(row().querySelector('[data-action="send"]')).not.toBeNull();
  });

  it('opens the chat with the message written for the prayer house', async () => {
    prefs.phones = { 248653: '5511912345678', 248643: '5511911111111' };
    await mount();
    await openReport();
    report('.competence').value = 'g10';
    report('.competence').dispatchEvent(new Event('change'));
    report('.run').click();
    await vi.waitFor(() => expect(report('.summary').hidden).toBe(false));
    // Vila Sílvia has a number but no verification: no button.
    const row = (code) => qa('.results li').find((li) => li.dataset.code === String(code));
    expect(row(248643).querySelector('[data-action="send"]')).toBeNull();

    row(248653).querySelector('[data-action="send"]').click();
    expect(openUrl).toHaveBeenCalledTimes(1);
    const url = new URL(openUrl.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://wa.me/5511912345678');
    expect(url.searchParams.get('text')).toBe('Relatório Vila Císper 10/2026');
    expect(text(row(248653).querySelector('.wa-status'))).toBe('Conversa aberta no WhatsApp: anexe o PDF e envie');
  });

  it('uses the standard message when the user has not changed it', async () => {
    prefs.phones = { 248653: '5511912345678' };
    prefs.message = undefined;
    await mount();
    await openReport();
    report('.message').value = '';
    report('.message').dispatchEvent(new Event('change'));
    report('.run').click();
    await vi.waitFor(() => expect(report('.summary').hidden).toBe(false));
    qa('.results li [data-action="send"]')[0].click();
    const written = new URL(openUrl.mock.calls[0][0]).searchParams.get('text');
    expect(written.startsWith('A paz de Deus!')).toBe(true);
    expect(written).toContain(
      'o relatório de verificações da casa de oração: Vila Císper referente à competência 11/2026',
    );
  });

  it('saves the message the user edits', async () => {
    await mount();
    await openReport();
    report('.message').value = 'Segue {casa}';
    report('.message').dispatchEvent(new Event('change'));
    expect(prefs.message).toBe('Segue {casa}');
  });

  it('lists only the prayer houses', async () => {
    const extra = ['PIA - SETOR SALETE', 'SEC - SALETE', 'SET - SALETE - SP', 'BR 21-9001 - ARICANDUVA - GARAGEM'];
    api.listEstablishments.mockResolvedValue([
      ...extra.map((name, i) => ({ code: 900 + i, name, type: 1 })),
      ...HOUSES,
    ]);
    inspectionApi = {
      listCompetences: async () => [{ code: 'm11', label: '11/2026', year: 2026, month: 11 }],
      listInspections: vi.fn(async () =>
        HOUSES.map((h, i) => ({
          code: i,
          establishment: h.name,
          type: 'Inspeção Semanal',
          date: '01/11/2026',
          status: 3,
        })),
      ),
    };
    await mount();
    await openReport();
    expect(inspectionApi.listInspections).toHaveBeenCalledWith('m11');
    expect(
      qa('.houses input')
        .map((b) => Number(b.value))
        .sort(),
    ).toEqual(HOUSES.map((h) => h.code).sort());
  });
});
