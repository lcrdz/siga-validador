// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  isDate,
  isRegistered,
  mergeBatch,
  normalizeItem,
  parseFindingsFile,
  pendingFindings,
  toRegisteredFinding,
  withStatus,
} from '../../src/domain/findings.js';
import { rawFile, rawFinding } from '../helpers/findings.js';

const parse = (extra) => parseFindingsFile(JSON.stringify(rawFile(extra)));

describe('findings file', () => {
  it('reads the prayer house, the competence and each finding', () => {
    const batch = parse();
    expect(batch).toMatchObject({
      id: 'BR 21-0256|11/2026',
      competence: '11/2026',
      establishment: 'BR 21-0256 - VILA CÍSPER',
    });
    expect(batch.findings[0]).toMatchObject({
      id: '154108|04.03|23662',
      item: '04.03',
      documentDate: '21/11/2026',
      documentNumber: '23662',
      recurrence: false,
      status: 'pending',
      evidence: { name: 'Evidencia_154108.png', type: 'image/png' },
    });
    expect(batch.findings[1].reviewHint).toBe('Confirme o item.');
  });

  it('accepts a prayer house without findings, a finding without item and one without evidence', () => {
    expect(parse({ apontamentos: [] }).findings).toEqual([]);
    const [f] = parse({ apontamentos: [rawFinding({ item: '', evidencia: null })] }).findings;
    expect(f).toMatchObject({ item: '', evidence: null });
  });

  it.each([
    ['texto', /JSON inválido/],
    [JSON.stringify({ a: 1 }), /não é um arquivo de apontamentos/],
    [JSON.stringify(rawFile({ versao: 2 })), /versão 2/],
    [JSON.stringify(rawFile({ competencia: '13/2026' })), /competência/],
    [JSON.stringify(rawFile({ casa: 'VILA CÍSPER' })), /sem o código/],
    [JSON.stringify(rawFile({ apontamentos: [rawFinding({ item: 'abc' })] })), /apontamento 1: item "abc"/],
    [JSON.stringify(rawFile({ apontamentos: [rawFinding({ dataDocumento: '31/02/2026' })] })), /data do documento/],
    [JSON.stringify(rawFile({ apontamentos: [rawFinding({ observacao: ' ' })] })), /observação vazia/],
    [JSON.stringify(rawFile({ apontamentos: [rawFinding(), rawFinding()] })), /apontamento 2: repetido/],
    [
      JSON.stringify(
        rawFile({ apontamentos: [rawFinding({ evidencia: { nome: 'a', tipo: 'text/html', base64: 'YQ==' } })] }),
      ),
      /formato não aceito/,
    ],
    [
      JSON.stringify(
        rawFile({ apontamentos: [rawFinding({ evidencia: { nome: 'a', tipo: 'image/png', base64: '"><x' } })] }),
      ),
      /corrompida/,
    ],
  ])('refuses an invalid file (%#)', (text, message) => {
    expect(() => parseFindingsFile(text)).toThrow(message);
  });

  it('normalizes items and checks dates', () => {
    expect(['4.3', '04.03', '1.90', '3.11', 'x', null].map(normalizeItem)).toEqual([
      '04.03',
      '04.03',
      '01.90',
      '03.11',
      '',
      '',
    ]);
    expect([isDate('29/02/2028'), isDate('29/02/2026'), isDate('2026-11-21')]).toEqual([true, false, false]);
  });
});

describe('findings state', () => {
  it('loading the same prayer house again replaces the data and keeps what was done', () => {
    const batch = parse();
    const done = withStatus([batch], batch.id, batch.findings[0].id, 'saved');
    const again = parse({ apontamentos: [rawFinding({ observacao: 'Texto novo.' })] });
    const [merged] = mergeBatch(done, again);
    expect(merged.findings).toHaveLength(1);
    expect(merged.findings[0]).toMatchObject({ note: 'Texto novo.', status: 'saved' });
    expect(pendingFindings(merged)).toEqual([]);
    expect(mergeBatch(done, parse({ casa: 'BR 21-0700 - VILA SÍLVIA' }))).toHaveLength(2);
  });

  it('recognizes a finding already registered in SIGA', () => {
    const [f] = parse().findings;
    const row = { codigo: 1816131, codigoAuxiliarItemVerificacao: '4.3', dataDocumento: '2026-11-21T00:00:00' };
    const registered = (numeroDocumento, extra) => toRegisteredFinding({ ...row, numeroDocumento, ...extra });
    expect(isRegistered(f, registered('0023662'))).toBe(true);
    expect(isRegistered(f, registered('23663'))).toBe(false);
    expect(isRegistered(f, registered('23662', { codigoAuxiliarItemVerificacao: '7.1' }))).toBe(false);
    const noNumber = { ...f, documentNumber: '' };
    expect(isRegistered(noNumber, registered(null))).toBe(true);
    expect(isRegistered(noNumber, registered(null, { dataDocumento: '2026-11-22T00:00:00' }))).toBe(false);
  });
});
