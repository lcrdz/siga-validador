// Inspections panel: launcher → check → prepare the findings, with the SIGA API mocked.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeChrome } from '../helpers/fakes.js';
import { PIXEL } from '../helpers/findings.js';
import { inspections, DECEMBER } from '../helpers/inspections.js';
import { createLauncher } from '../../src/ui/launcher.js';
import { createPanel } from '../../src/ui/panel.js';
import { createReportPanel } from '../../src/ui/report-panel.js';
import { createFindingsPanel } from '../../src/ui/findings-panel.js';
import { createInspectionsPanel } from '../../src/ui/inspections-panel.js';
import { createFindingsStorage } from '../../src/infra/storage/findings.js';
import { initContent } from '../../src/content/init.js';

let api, now, storage, navigate, links, screen, photo;
const shadow = () => document.getElementById('siga-validador').shadowRoot;
const q = (s) => shadow().querySelector(`.inspections-root ${s}`);
const qa = (s) => [...shadow().querySelectorAll(`.inspections-root ${s}`)];

async function mount() {
  storage = createFindingsStorage();
  await initContent({
    launcher: createLauncher(),
    validator: { ui: createPanel(), siga: {}, validate: async () => ({}), config: {}, workMonth: () => '' },
    report: { ui: createReportPanel(), api: {}, save: async () => {} },
    inspections: {
      ui: createInspectionsPanel(),
      api,
      screen,
      links,
    },
    findings: {
      ui: createFindingsPanel(),
      storage,
      api: {
        listCompetences: async () => [DECEMBER],
        listEstablishments: async () => [
          { code: 1, name: 'BR 21-1656 - JARDIM JAÚ' },
          { code: 2, name: 'BR 21-0011 - CANGAÍBA' },
          { code: 3, name: 'BR 21-0058 - JARDIM DANFER' },
        ],
        listVerifications: async (code) => [{ code: 1000 + code }],
        listFindings: async () => [],
      },
    },
    navigate,
    now: () => now,
  });
}
async function open() {
  await mount();
  shadow().querySelector('[data-action="inspections"]').click();
}

beforeEach(() => {
  sessionStorage.clear();
  navigate = vi.fn();
  links = { save: vi.fn(async () => {}), shown: vi.fn(async () => true) };
  photo = { grab: vi.fn(async (name) => ({ name, type: 'image/jpeg', base64: PIXEL })), stop: vi.fn() };
  screen = { start: vi.fn(async () => photo) };
  window.scrollTo = vi.fn();
  document.body.innerHTML = '<div>SIGA</div>';
  history.replaceState({}, '', '/SIS/SIS99908.aspx');
  vi.stubGlobal('chrome', fakeChrome());
  now = new Date(2026, 11, 30, 17, 40);
  api = {
    listCompetences: vi.fn(async () => [DECEMBER, { code: 'g11', label: '11/2026', year: 2026, month: 11 }]),
    listInspections: vi.fn(async () => [
      ...inspections('BR 21-1656 - JARDIM JAÚ', [1, 1, 1, 1, 1]),
      ...inspections('BR 21-0011 - CANGAÍBA', [3, 3, 3, 3, 3]),
      ...inspections('BR 21-0058 - JARDIM DANFER', [3, 1, 3, 3, 3]),
    ]),
  };
});
afterEach(() => vi.unstubAllGlobals());

describe('inspections panel', () => {
  it('checks the current month on opening and marks only the houses that did nothing', async () => {
    await open();
    await vi.waitFor(() => expect(qa('.results > li')).toHaveLength(3));
    expect(api.listInspections).toHaveBeenCalledWith('g12');
    expect(qa('.results > li').map((li) => li.dataset.situation)).toEqual(['missed', 'partial', 'ok']);
    expect(qa('.results input').map((b) => b.checked)).toEqual([true, false]);
    expect(q('.run').textContent.trim()).toBe('Preparar 1 apontamento');
    expect(q('.summary').textContent).toContain('30/12/2026 às 17:40');
    expect(q('.notice').hidden).toBe(true);
  });

  const onInspectionsScreen = () => history.replaceState({}, '', '/SIS/Programa.aspx?programa=MNT00201&f_inicio=S');

  it('photographs each chosen house, without the panel, and sends them to "Lançar apontamentos"', async () => {
    onInspectionsScreen();
    await open();
    await vi.waitFor(() => expect(qa('.results input')).toHaveLength(2));
    qa('.results input')[1].click();
    expect(q('.run').textContent.trim()).toBe('Capturar e preparar 2 apontamentos');
    const visibility = [];
    photo.grab.mockImplementation(async (name) => {
      visibility.push(q('.panel').style.visibility);
      return { name, type: 'image/jpeg', base64: PIXEL };
    });
    q('.run').click();
    expect(screen.start).toHaveBeenCalledOnce(); // right at the click
    await vi.waitFor(() => expect(shadow().querySelector('.panel.findings').hidden).toBe(false));
    expect(screen.start).toHaveBeenCalledOnce();
    expect(photo.stop).toHaveBeenCalledOnce();
    expect(visibility).toEqual(['hidden', 'hidden']);
    expect(q('.panel').style.visibility).toBe('');
    expect(links.save.mock.calls.map(([l]) => l.establishment)).toEqual([
      'BR 21-1656 - JARDIM JAÚ',
      'BR 21-0058 - JARDIM DANFER',
    ]);
    const batches = await storage.loadBatches();
    expect(batches.map((b) => [b.id, b.findings[0].evidence.name])).toEqual([
      ['BR 21-1656|12/2026', 'Inspecoes JARDIM JAÚ 12-2026.jpg'],
      ['BR 21-0058|12/2026', 'Inspecoes JARDIM DANFER 12-2026.jpg'],
    ]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps what was photographed when one house fails', async () => {
    onInspectionsScreen();
    links.shown.mockResolvedValueOnce(false);
    await open();
    await vi.waitFor(() => expect(qa('.results input')).toHaveLength(2));
    qa('.results input')[1].click();
    q('.run').click();
    await vi.waitFor(() => expect(q('.notice').textContent).toContain('JARDIM JAÚ: não consegui filtrar'));
    expect((await storage.loadBatches()).map((b) => b.id)).toEqual(['BR 21-0058|12/2026']);
    expect(photo.stop).toHaveBeenCalledOnce();
    expect(q('.run').disabled).toBe(false);
  });

  it('prepares nothing when the screen is not authorized', async () => {
    onInspectionsScreen();
    screen.start.mockRejectedValueOnce(new Error('a captura da tela não foi autorizada.'));
    await open();
    await vi.waitFor(() => expect(q('.run').disabled).toBe(false));
    q('.run').click();
    await vi.waitFor(() => expect(q('.notice').textContent).toContain('não foi autorizada'));
    expect(await storage.loadBatches()).toEqual([]);
  });

  it('goes to the inspections screen first, when elsewhere', async () => {
    await open();
    await vi.waitFor(() => expect(q('.run').disabled).toBe(false));
    q('.run').click();
    expect(navigate.mock.calls[0][0]).toMatch(/programa=MNT00201/);
    expect(screen.start).not.toHaveBeenCalled();
    onInspectionsScreen();
    await mount();
    await vi.waitFor(() => expect(q('.notice').textContent).toContain('Clique em Capturar'));
    expect(q('.panel').classList.contains('minimized')).toBe(false);
    expect(q('.run').textContent.trim()).toBe('Capturar e preparar 1 apontamento');
  });

  it('warns and marks nothing before the last days of the month', async () => {
    now = new Date(2026, 11, 18);
    await open();
    await vi.waitFor(() => expect(qa('.results > li')).toHaveLength(3));
    expect(q('.notice').textContent).toContain('ainda não terminou');
    expect(qa('.results input:checked')).toHaveLength(0);
    expect(q('.run').disabled).toBe(true);
  });

  it('checks another competence', async () => {
    await open();
    await vi.waitFor(() => expect(q('.competence').disabled).toBe(false));
    q('.competence').value = 'g11';
    q('.competence').dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(api.listInspections).toHaveBeenLastCalledWith('g11'));
  });

  it('shows the failure and lets the user try again', async () => {
    api.listCompetences.mockRejectedValueOnce(new Error('sessão expirada'));
    await open();
    await vi.waitFor(() => expect(q('.notice').textContent).toContain('sessão expirada'));
    expect(q('.run').disabled).toBe(true);
    q('.refresh').click();
    await vi.waitFor(() => expect(qa('.results > li')).toHaveLength(3));
    expect(q('.notice').hidden).toBe(true);
  });

  it('opens a prayer house in SIGA and comes back minimized, with the same choices', async () => {
    await open();
    await vi.waitFor(() => expect(qa('.open-siga')).toHaveLength(3));
    qa('.results input')[0].click(); // unmarks Jardim Jaú
    qa('.results input')[1].click(); // marks Jardim Danfer
    qa('.open-siga')[0].click();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledOnce());
    expect(navigate.mock.calls[0][0]).toMatch(/programa=MNT00201/);
    expect(links.save).toHaveBeenCalledWith({
      establishment: 'BR 21-1656 - JARDIM JAÚ',
      competence: '12/2026',
      at: now.getTime(),
    });

    await mount(); // the next page
    expect(q('.panel').hidden).toBe(false);
    expect(q('.panel').classList.contains('minimized')).toBe(true);
    await vi.waitFor(() => expect(qa('.results > li')).toHaveLength(3));
    expect(qa('.results input').map((b) => b.checked)).toEqual([false, true]);
    q('.minimize').click();
    expect(q('.panel').classList.contains('minimized')).toBe(false);

    await mount(); // any other page: it does not insist
    expect(q('.panel').hidden).toBe(true);
  });

  it('minimizes and expands, and always opens expanded', async () => {
    await open();
    q('.minimize').click();
    expect(q('.panel').classList.contains('minimized')).toBe(true);
    expect(q('.minimize').title).toBe('Expandir');
    q('.x').click();
    shadow().querySelector('[data-action="inspections"]').click();
    expect(q('.panel').classList.contains('minimized')).toBe(false);
  });
});
