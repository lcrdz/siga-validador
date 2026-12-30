// Filling the findings in the verification screen: storage, form, helper card
// and the flow together, on an imitation of siga-front.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createFindingsRunner } from '../../src/app/run-findings.js';
import { createFindingForm } from '../../src/infra/siga/finding-form.js';
import { createFindingsStorage } from '../../src/infra/storage/findings.js';
import { createFindingCard } from '../../src/ui/finding-card.js';
import { parseFindingsFile } from '../../src/domain/findings.js';
import { fakeChrome } from '../helpers/fakes.js';
import { rawFile, rawFinding } from '../helpers/findings.js';
import { installVerificationPage } from '../helpers/verification-page.js';

const FORM = '/ver/ver002/ver00203/1033160';
const vila = () => parseFindingsFile(JSON.stringify(rawFile()));
const silvia = () => parseFindingsFile(JSON.stringify(rawFile({ casa: 'BR 21-0700 - VILA SÍLVIA' })));

let path, navigate, ensureStarted, storage, runner;

async function setup({ batches = [vila()], run = {} } = {}) {
  storage = createFindingsStorage();
  await storage.saveBatches(batches);
  await storage.saveRun({
    batchId: batches[0].id,
    verificationCode: 1033160,
    verifications: { [batches[0].id]: 1033160 },
    goTo: null,
    ...run,
  });
  const ui = createFindingCard();
  runner = createFindingsRunner({
    storage,
    form: createFindingForm({ timeoutMs: 400, confirmTimeoutMs: 200, pollMs: 5 }),
    ui,
    path: () => path,
    navigate,
    ensureStarted,
    now: () => 1_000_000,
  });
  ui.mount({ refill: runner.retry, mark: runner.mark, openBatch: runner.openBatch, finish: runner.finish });
}

const card = () => document.getElementById('siga-validador-apontamentos')?.shadowRoot.querySelector('.card');
const state = (s) => vi.waitFor(() => expect(card()?.dataset.state).toBe(s));
const act = (name) => card().querySelector(`[data-do="${name}"]`).click();
const press = (name) =>
  [...document.querySelectorAll('app-ver00204 .modal-footer button')].find((b) => b.textContent === name).click();
const field = (name) => document.querySelector(`app-ver00204 [formcontrolname="${name}"]`);
const statuses = async () => (await storage.loadBatches())[0].findings.map((f) => f.status);

beforeEach(() => {
  vi.stubGlobal('chrome', fakeChrome());
  // jsdom has no DataTransfer and only accepts its own FileList.
  vi.stubGlobal(
    'DataTransfer',
    class {
      files = [];
      items = { add: (f) => this.files.push(f) };
    },
  );
  Object.defineProperty(HTMLInputElement.prototype, 'files', {
    configurable: true,
    get() {
      return this._files ?? [];
    },
    set(v) {
      this._files = v;
    },
  });
  path = FORM;
  navigate = vi.fn();
  ensureStarted = vi.fn(async () => null);
});
afterEach(async () => {
  await runner?.finish();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('opening the verification', () => {
  it('goes from the list to the verification only right after the user asks', async () => {
    await setup({ run: { goTo: 1_000_000 - 5000 } });
    path = '/ver/ver002/ver00201';
    await runner.onPage();
    expect(navigate).toHaveBeenCalledWith('/ver/ver002/ver00203/1033160?visualizacao=false');

    navigate.mockClear();
    await storage.saveRun({ ...(await storage.loadRun()), goTo: 1_000_000 - 10 * 60 * 1000 });
    await runner.onPage();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('starts a pending verification before opening it, and says so', async () => {
    const order = [];
    ensureStarted.mockImplementation(async () => (order.push('start'), '30/12/2026'));
    navigate.mockImplementation(() => order.push('open'));
    await setup({ run: { goTo: 1_000_000 } });
    path = '/ver/ver002/ver00201';
    await runner.onPage();
    expect(order).toEqual(['start', 'open']);
    expect(ensureStarted).toHaveBeenCalledWith({
      code: 1033160,
      establishment: 'BR 21-0256 - VILA CÍSPER',
      competence: '11/2026',
    });
    installVerificationPage();
    path = FORM;
    runner.onPage();
    await state('review');
    expect(card().textContent).toContain('passou para "Em andamento", com início em 30/12/2026');
  });

  it('does not open the verification when it cannot be started, and lets the user try again', async () => {
    ensureStarted.mockRejectedValueOnce(new Error('já está finalizada'));
    await setup({ run: { goTo: 1_000_000 } });
    path = '/ver/ver002/ver00201';
    await runner.onPage();
    await state('failed');
    expect(card().textContent).toContain('já está finalizada');
    expect(navigate).not.toHaveBeenCalled();
    act('refill');
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledOnce());
  });

  it('stays out of the way without a run or in another verification', async () => {
    const page = installVerificationPage();
    await setup();
    path = '/ver/ver002/ver00203/999';
    await runner.onPage();
    await storage.saveRun(null);
    path = FORM;
    await runner.onPage();
    expect(card()).toBeFalsy();
    expect(page.opened).toBe(0);
  });

  it('refuses to fill the verification of another prayer house', async () => {
    const page = installVerificationPage({ establishment: 'BR 21-0700 - VILA SÍLVIA' });
    await setup();
    await runner.onPage();
    await state('failed');
    expect(card().textContent).toContain('Esta verificação é de BR 21-0700 - VILA SÍLVIA');
    expect(page.opened).toBe(0);
  });
});

describe('filling', () => {
  it('fills everything, never saves by itself and moves on after each save', async () => {
    const page = installVerificationPage({ registered: 3 });
    await setup();
    const running = runner.onPage();
    await state('review');
    expect(field('dataDocumento').value).toBe('21/11/2026');
    expect(field('numeroDocumento').value).toBe('23662');
    expect(field('observacao').value).toMatch(/^Despesa lançada como \[3027/);
    await new Promise((r) => setTimeout(r, 60));
    expect(page.saved).toEqual([]);

    press('Salvar e Novo');
    await vi.waitFor(() => expect(card().textContent).toContain('Confirme o item.'));
    expect(field('numeroDocumento').value).toBe('180481');
    press('Salvar e Fechar');
    await state('done');
    await running;

    expect(
      page.saved.map((s) => [s.item.slice(0, 5), s.recurrence, s.date, s.number, s.files.map((f) => f.name)]),
    ).toEqual([
      ['04.03', 'Não', '21/11/2026', '23662', ['Evidencia_154108.png']],
      ['07.01', 'Não', '27/11/2026', '180481', ['Evidencia_156236.png']],
    ]);
    expect(await statuses()).toEqual(['saved', 'saved']);
  });

  it('closing without saving keeps it pending and offers to open again', async () => {
    const page = installVerificationPage();
    await setup();
    runner.onPage();
    await state('review');
    press('Cancelar');
    await state('cancelled');
    expect(await statuses()).toEqual(['pending', 'pending']);
    act('refill');
    await state('review');
    expect(page.opened).toBe(2);
  });

  it('a save that SIGA refuses is not taken as saved, even if the form is closed later', async () => {
    const page = installVerificationPage({ saveWorks: false });
    await setup();
    runner.onPage();
    await state('review');
    press('Salvar e Fechar');
    await new Promise((r) => setTimeout(r, 40));
    expect(card().dataset.state).toBe('review');
    press('Cancelar');
    await state('cancelled');
    expect(page.saved).toEqual([]);
    expect(await statuses()).toEqual(['pending', 'pending']);
  });

  it('asks when the new row does not show up after saving', async () => {
    const page = installVerificationPage();
    page.refreshList = false;
    await setup();
    runner.onPage();
    await state('review');
    press('Salvar e Fechar');
    await state('unconfirmed');
    expect(await statuses()).toEqual(['pending', 'pending']);
    act('saved');
    await vi.waitFor(async () => expect(await statuses()).toEqual(['saved', 'pending']));
  });

  it('skipping starts the next one on a clean form, without the attachment of the previous one', async () => {
    const page = installVerificationPage();
    await setup();
    runner.onPage();
    await state('review');
    act('skip');
    await vi.waitFor(() => expect(field('numeroDocumento')?.value).toBe('180481'));
    await state('review');
    press('Salvar e Fechar');
    await state('done');
    expect(page.saved[0].files.map((f) => f.name)).toEqual(['Evidencia_156236.png']);
    expect(await statuses()).toEqual(['skipped', 'saved']);
  });

  it('tells what is left to do by hand', async () => {
    installVerificationPage();
    const batch = parseFindingsFile(
      JSON.stringify(rawFile({ apontamentos: [rawFinding({ item: '99.99', reincidencia: true })] })),
    );
    await setup({ batches: [batch] });
    runner.onPage();
    await state('review');
    expect(card().textContent).toContain('Não achei o item 99.99');
    expect(document.querySelector('ng-select[name="reincidencia"] .ng-value-label').textContent).toBe('Sim');
    expect(document.querySelector('ng-dropdown-panel')).toBeNull();
  });

  it('offers the next prayer house when one is finished', async () => {
    installVerificationPage();
    const [a, b] = [vila(), silvia()];
    a.findings = a.findings.map((f) => ({ ...f, status: 'saved' }));
    await setup({ batches: [a, b], run: { verifications: { [a.id]: 1033160, [b.id]: 1033171 } } });
    await runner.onPage();
    await state('done');
    expect(card().textContent).toContain('Abrir VILA SÍLVIA');
    // "Salvar e Novo" leaves an empty form of the finished verification open.
    document.querySelector('.new').click();
    act('next');
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/ver/ver002/ver00201'));
    expect(document.querySelector('app-ver00204')).toBeNull();
    expect(await storage.loadRun()).toMatchObject({ batchId: b.id, verificationCode: 1033171 });

    // The next verification only opens after the previous screen is gone.
    navigate.mockClear();
    path = '/ver/ver002/ver00201';
    const opening = runner.onPage();
    await new Promise((r) => setTimeout(r, 30));
    expect(navigate).not.toHaveBeenCalled();
    document.querySelector('app-ver00203').remove();
    await opening;
    expect(navigate).toHaveBeenCalledWith('/ver/ver002/ver00203/1033171?visualizacao=false');
  });
});
