// Filter of the inspections screen, on an imitation of siga-front (MNT00201).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createInspectionFilter } from '../../src/infra/siga/inspection-filter.js';
import { createInspectionLinkStorage } from '../../src/infra/storage/inspection-link.js';
import { openInspections } from '../../src/app/open-inspections.js';
import { fakeChrome } from '../helpers/fakes.js';

const OPTIONS = {
  estabelecimento: ['SET - SALETE - SP', 'BR 21-0011 - CANGAÍBA', 'BR 21-1656 - JARDIM JAÚ'],
  tipoChecklist: ['Inspeção Semanal', 'Inspeção Visual Mensal'],
  codigoCompetencia: ['12/2026', '11/2026'],
  status: ['Pendente', 'Finalizado'],
};
let searched, answers;
const showRows = (f) => {
  document.querySelector('app-tabela').textContent = `Nº 1 ${f.estabelecimento} ${f.tipoChecklist} 06/12/2026`;
};

function installPage(values = {}) {
  searched = [];
  answers = true;
  document.body.innerHTML =
    '<app-mnt00201><button>Novo</button><button class="f"><i></i> Filtros</button><app-tabela></app-tabela></app-mnt00201>';
  const current = { estabelecimento: 'SET - SALETE - SP', codigoCompetencia: '11/2026', ...values };
  document.querySelector('.f').addEventListener('click', () => {
    const modal = document.createElement('ngb-modal-window');
    modal.innerHTML = `${Object.keys(OPTIONS)
      .map(
        (name) => `<ng-select name="${name}"><div class="ng-select-container"><span class="ng-value-label"></span>
          <span class="ng-clear-wrapper"></span><span class="ng-arrow-wrapper"></span></div></ng-select>`,
      )
      .join('')}<button> Consultar </button><button>Cancelar</button>`;
    document.body.append(modal);
    for (const ng of modal.querySelectorAll('ng-select')) {
      const name = ng.getAttribute('name');
      const value = ng.querySelector('.ng-value-label');
      value.textContent = current[name] ?? '';
      ng.querySelector('.ng-clear-wrapper').addEventListener('mousedown', (e) => {
        e.stopPropagation();
        value.textContent = current[name] = '';
      });
      ng.querySelector('.ng-select-container').addEventListener('mousedown', () => {
        const old = document.querySelector('ng-dropdown-panel');
        if (old) return old.remove();
        const panel = document.createElement('ng-dropdown-panel');
        for (const text of OPTIONS[name]) {
          const option = document.createElement('div');
          option.className = 'ng-option';
          option.textContent = text;
          option.addEventListener('click', () => {
            value.textContent = current[name] = text;
            panel.remove();
          });
          panel.append(option);
        }
        document.body.append(panel);
      });
    }
    modal.querySelector('button').addEventListener('click', () => {
      searched.push({ ...current });
      modal.remove();
      if (answers) setTimeout(() => showRows(current), 10);
    });
  });
}
const apply = createInspectionFilter({ timeoutMs: 100, pollMs: 2 });
const request = { establishment: 'BR 21-1656 - JARDIM JAÚ', competence: '12/2026' };

describe('inspection filter', () => {
  it('chooses the prayer house, the weekly type and the month, for any status', async () => {
    installPage({ status: 'Finalizado' });
    expect(await apply(request)).toBe(true);
    expect(searched).toEqual([
      {
        estabelecimento: 'BR 21-1656 - JARDIM JAÚ',
        tipoChecklist: 'Inspeção Semanal',
        codigoCompetencia: '12/2026',
        status: '',
      },
    ]);
  });

  it('only confirms when the table shows the prayer house', async () => {
    installPage();
    answers = false;
    showRows({ estabelecimento: 'BR 21-0011 - CANGAÍBA', tipoChecklist: 'Inspeção Semanal' });
    expect(await apply(request)).toBe(false);
  });

  it('leaves the filter open when the prayer house is not there', async () => {
    installPage();
    expect(await apply({ ...request, establishment: 'BR 21-9999 - OUTRA' })).toBe(false);
    expect(searched).toEqual([]);
    expect(document.querySelector('ngb-modal-window')).not.toBeNull();
  });
});

describe('openInspections', () => {
  const path = '/mnt/mnt002/mnt00201';
  const applyFilter = vi.fn(async () => true);
  let links;
  beforeEach(() => {
    vi.stubGlobal('chrome', fakeChrome());
    applyFilter.mockClear();
    links = createInspectionLinkStorage();
  });

  it('uses each request once, only on the inspections screen', async () => {
    await links.save({ ...request, at: 1000 });
    expect(await openInspections({ path: '/ver/ver002/ver00201', links, applyFilter, now: () => 1001 })).toBe(false);
    expect(await openInspections({ path, links, applyFilter, now: () => 1001 })).toBe(true);
    expect(await openInspections({ path, links, applyFilter, now: () => 1002 })).toBe(false);
    expect(applyFilter).toHaveBeenCalledOnce();
    expect(await links.shown({ ...request, at: 1000 }, 0)).toBe(true);
    expect(await links.shown({ ...request, at: 2000 }, 0)).toBe(false); // another request
  });

  it('answers that it failed when the filter breaks', async () => {
    await links.save({ ...request, at: 5 });
    applyFilter.mockRejectedValueOnce(new Error('x'));
    expect(await openInspections({ path, links, applyFilter, now: () => 6 })).toBe(false);
    expect(await links.shown({ ...request, at: 5 }, 0)).toBe(false);
  });

  it('ignores an old request', async () => {
    await links.save({ ...request, at: 0 });
    expect(await openInspections({ path, links, applyFilter, now: () => 10 * 60 * 1000 })).toBe(false);
    expect(applyFilter).not.toHaveBeenCalled();
  });
});
