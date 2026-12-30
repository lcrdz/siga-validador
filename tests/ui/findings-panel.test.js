// Findings panel: launcher → load files → open the verification, with the SIGA
// API mocked.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeChrome } from '../helpers/fakes.js';
import { rawFile, rawFinding } from '../helpers/findings.js';
import { createLauncher } from '../../src/ui/launcher.js';
import { createPanel } from '../../src/ui/panel.js';
import { createInspectionsPanel } from '../../src/ui/inspections-panel.js';
import { createReportPanel } from '../../src/ui/report-panel.js';
import { createFindingsPanel } from '../../src/ui/findings-panel.js';
import { createFindingsStorage } from '../../src/infra/storage/findings.js';
import { initContent } from '../../src/content/init.js';

const NOW = new Date(2026, 11, 23);
let api, navigate, storage;

async function mount() {
  storage = createFindingsStorage();
  await initContent({
    launcher: createLauncher(),
    validator: { ui: createPanel(), siga: {}, validate: async () => ({}), config: {}, workMonth: () => '' },
    report: { ui: createReportPanel(), api, save: async () => {} },
    inspections: { ui: createInspectionsPanel(), api: {}, screen: {}, links: {} },
    findings: { ui: createFindingsPanel(), api, storage },
    navigate,
    now: () => NOW,
  });
}
const root = () => document.getElementById('siga-validador').shadowRoot.querySelector('.findings-root');
const q = (s) => root().querySelector(s);
const qa = (s) => [...root().querySelectorAll(s)];
const file = (content, name = 'a.json') => ({
  name,
  text: async () => (typeof content === 'string' ? content : JSON.stringify(content)),
});
function choose(...files) {
  const input = q('.files');
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  Object.defineProperty(input, 'value', { configurable: true, value: '', writable: true });
  input.dispatchEvent(new Event('change'));
}
const openPanel = () =>
  document.getElementById('siga-validador').shadowRoot.querySelector('[data-action="findings"]').click();

beforeEach(() => {
  document.body.innerHTML = '<div>SIGA</div>';
  history.replaceState({}, '', '/SIS/SIS99908.aspx');
  vi.stubGlobal('chrome', fakeChrome());
  navigate = vi.fn();
  api = {
    listCompetences: async () => [{ code: 'g11', label: '11/2026', year: 2026, month: 11 }],
    listEstablishments: async () => [
      { code: 1, name: 'BR 21-0256 - VILA CÍSPER' },
      { code: 2, name: 'BR 21-0700 - VILA SÍLVIA' },
    ],
    listVerifications: vi.fn(async (code) => [{ code: 1000 + code }]),
    listFindings: vi.fn(async (v) =>
      v === 1001 ? [{ code: 9, item: '04.03', documentNumber: '23662', documentDate: '21/11/2026' }] : [],
    ),
  };
});
afterEach(() => vi.unstubAllGlobals());

describe('findings panel', () => {
  it('loads files, marks what is in SIGA and opens the verification with the rest queued', async () => {
    await mount();
    openPanel();
    expect(q('.empty').hidden).toBe(false);
    choose(file(rawFile()), file(rawFile({ casa: 'BR 21-0700 - VILA SÍLVIA' })));
    await vi.waitFor(() =>
      expect(qa('[data-do="start"]').map((b) => b.textContent)).toEqual(['Abrir e preencher 1', 'Abrir e preencher 2']),
    );
    expect(qa('.house')[0].textContent).toContain('verificação 1001');
    expect([...qa('.house')[0].querySelectorAll('.results .status')].map((s) => s.textContent)).toEqual([
      'No SIGA',
      'Pendente',
    ]);

    q('[data-do="start"]').click();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(expect.stringContaining('programa=VER00201')));
    expect(await storage.loadRun()).toEqual({
      batchId: 'BR 21-0256|11/2026',
      verificationCode: 1001,
      verifications: { 'BR 21-0256|11/2026': 1001, 'BR 21-0700|11/2026': 1002 },
      goTo: NOW.getTime(),
    });
  });

  it('reports a bad file and still loads the good one', async () => {
    await mount();
    openPanel();
    choose(file('x', 'ruim.json'), file(rawFile()));
    await vi.waitFor(() => expect(q('.notice').hidden).toBe(false));
    expect(q('.notice').textContent).toContain('ruim.json: não é um arquivo de apontamentos');
    expect(qa('.house')).toHaveLength(1);
  });

  it('does not open without a verification, and lets the user pick when there is more than one', async () => {
    api.listVerifications = vi.fn(async (code) => (code === 1 ? [] : [{ code: 7 }, { code: 8 }]));
    await mount();
    openPanel();
    choose(file(rawFile()), file(rawFile({ casa: 'BR 21-0700 - VILA SÍLVIA' })));
    await vi.waitFor(() => expect(q('select')).toBeTruthy());
    const [a, b] = qa('[data-do="start"]');
    expect([a.disabled, b.disabled]).toEqual([true, false]);
    q('select').value = '8';
    b.click();
    await vi.waitFor(async () => expect((await storage.loadRun())?.verificationCode).toBe(8));
  });

  it('removes a prayer house and shows skipped findings again', async () => {
    await mount();
    openPanel();
    choose(file(rawFile({ apontamentos: [rawFinding({ numeroDocumento: '1' })] })));
    await vi.waitFor(() => expect(q('[data-do="start"]')?.disabled).toBe(false));
    const [batch] = await storage.loadBatches();
    batch.findings[0].status = 'skipped';
    await storage.saveBatches([batch]);
    q('.x').click();
    openPanel();
    await vi.waitFor(() => expect(q('[data-do="restore"]')).toBeTruthy());
    q('[data-do="restore"]').click();
    await vi.waitFor(() => expect(q('[data-do="start"]')?.textContent).toBe('Abrir e preencher 1'));
    q('[data-do="remove"]').click();
    await vi.waitFor(() => expect(qa('.house')).toHaveLength(0));
  });

  it('warns when the verification screen is not available in the establishment', async () => {
    storage = createFindingsStorage();
    await storage.saveRun({ batchId: 'x', verificationCode: 1, verifications: {}, goTo: 1 });
    history.replaceState({}, '', '/SIS/Programa.aspx?programa=VER00201');
    document.body.innerHTML =
      '<p>Este programa não pode ser executado neste estabelecimento, favor selecionar outra opção!</p>';
    await mount();
    expect(q('.panel').hidden).toBe(false);
    expect(q('.notice').textContent).toContain('Troque para o Setor');
  });

  it('starts a pending verification when siga-front asks', async () => {
    let status = 1;
    api.getVerification = async (code) => ({
      code,
      status,
      date: '2026-12-07T00:00:00',
      establishmentName: 'BR 21-0256 - VILA CÍSPER',
    });
    api.startVerification = vi.fn(async () => void (status = 2));
    await mount();
    const ask = (request) =>
      new Promise((resolve) => {
        const msg = { type: 'ensureStarted', code: 1001, competence: '11/2026', ...request };
        expect(globalThis.chrome._listeners.at(-1)(msg, {}, resolve)).toBe(true);
      });
    expect(await ask({ establishment: 'BR 21-0700 - VILA SÍLVIA' })).toMatchObject({ ok: false });
    expect(api.startVerification).not.toHaveBeenCalled();
    const establishment = 'BR 21-0256 - VILA CÍSPER';
    expect(await ask({ establishment })).toEqual({ ok: true, payload: '07/12/2026' });
    expect(await ask({ establishment })).toEqual({ ok: true, payload: '' });
    expect(api.startVerification).toHaveBeenCalledOnce();
  });
});
