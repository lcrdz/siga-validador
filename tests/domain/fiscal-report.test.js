// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  defaultCompetence,
  establishmentId,
  establishmentLabel,
  folderName,
  reportFileName,
  reportQuery,
  safeFileName,
  sortEstablishments,
  toCompetence,
  toEstablishment,
  toVerification,
} from '../../src/domain/fiscal-report.js';

const competence = (month, year) => ({ code: `C-${month}-${year}`, label: `${month}/${year}`, year, month });

describe('fiscal report rules', () => {
  it('maps the API items', () => {
    expect(toCompetence({ codigo: 'g', nomeExibicao: '10/2026', ano: 2026, mes: 10 })).toEqual({
      code: 'g',
      label: '10/2026',
      year: 2026,
      month: 10,
    });
    expect(
      toEstablishment({ codigo: 248653, nomeExibicao: 'BR 21-0256 - VILA CÍSPER', codigoTipoEstabelecimento: 5 }),
    ).toEqual({
      code: 248653,
      name: 'BR 21-0256 - VILA CÍSPER',
      type: 5,
    });
    expect(
      toVerification({
        codigo: 1033159,
        nomeTipoVerificacao: 'CONSELHO FISCAL | Aplicação MENSAL | CASA DE ORAÇÃO',
        codigoEstabelecimento: 248653,
        nomeEstabelecimento: 'BR 21-0256 - VILA CÍSPER',
        data: '2026-11-07T00:00:00',
        status: 3,
      }),
    ).toMatchObject({ code: 1033159, establishmentCode: 248653, date: '2026-11-07T00:00:00', status: 3 });
  });

  it('suggests the previous month, or the most recent competence', () => {
    const list = [competence(12, 2026), competence(11, 2026), competence(10, 2026)];
    expect(defaultCompetence(list, new Date(2026, 11, 8))?.label).toBe('11/2026');
    expect(defaultCompetence(list, new Date(2027, 0, 10))?.label).toBe('12/2026');
    expect(defaultCompetence(list, new Date(2027, 5, 10))?.label).toBe('12/2026');
    expect(defaultCompetence([], new Date())).toBeUndefined();
  });

  it('splits the establishment code from its name', () => {
    expect(establishmentLabel('BR 21-0791 - JARDIM KERALUX - ERMELINO MATARAZZO')).toBe(
      'JARDIM KERALUX - ERMELINO MATARAZZO',
    );
    expect(establishmentId('BR 21-0791 - JARDIM KERALUX')).toBe('BR 21-0791');
    expect(establishmentLabel('ADMINISTRAÇÃO')).toBe('ADMINISTRAÇÃO');
    expect(establishmentId('ADMINISTRAÇÃO')).toBe('');
  });

  it('lists the selected establishments first, then alphabetically', () => {
    const list = [
      { code: 1, name: 'BR 21-0001 - VILA SÍLVIA', type: 5 },
      { code: 2, name: 'BR 21-0002 - ARICANDUVA', type: 5 },
      { code: 3, name: 'BR 21-0003 - JARDIM VERÔNIA', type: 5 },
    ];
    expect(sortEstablishments(list, [1, 3]).map((e) => e.code)).toEqual([3, 1, 2]);
  });

  it('names the folder by competence and the file by prayer house', () => {
    expect(folderName(competence(10, 2026))).toBe('Conselho Fiscal 10-2026');
    const v = toVerification({ codigo: 7, nomeEstabelecimento: 'BR 21-0256 - VILA CÍSPER' });
    expect(reportFileName(v)).toBe('VILA CÍSPER.pdf');
    expect(reportFileName(v, { withCode: true })).toBe('VILA CÍSPER - 7.pdf');
    expect(safeFileName(' A/B: "C" ')).toBe('A-B- -C-');
    expect(reportFileName(toVerification({ codigo: 9, nomeEstabelecimento: '' }))).toBe('Verificacao 9.pdf');
  });

  it('builds the same query as the "Imprimir › PDF" button', () => {
    const v = toVerification({
      codigo: 1033159,
      nomeTipoVerificacao: 'CONSELHO FISCAL | Aplicação MENSAL | CASA DE ORAÇÃO',
      codigoEstabelecimento: 248653,
      nomeEstabelecimento: 'BR 21-0256 - VILA CÍSPER',
      data: '2026-11-07T00:00:00',
      status: 3,
    });
    expect(reportQuery(v)).toMatchObject({
      codigoVerificacao: '1033159',
      data: '2026-11-07T00:00:00',
      filtroLocalidade: 'BR 21-0256 - VILA CÍSPER',
      filtroCodigoEstabelecimento: '248653',
      filtroStatusVerificacao: '3',
      filtroGrupo: 'Todos',
      codigoGrupo: '',
    });
  });
});
