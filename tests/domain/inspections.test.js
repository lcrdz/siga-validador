// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  classify,
  currentCompetence,
  evidenceName,
  groupByHouse,
  isEarly,
  toFindingsBatch,
  toInspection,
} from '../../src/domain/inspections.js';
import { mergeBatch, parseFindingsFile } from '../../src/domain/findings.js';
import { rawFile } from '../helpers/findings.js';
import { inspections, DECEMBER } from '../helpers/inspections.js';

const TODAY = new Date(2026, 11, 30, 17, 40);
const JAU = 'BR 21-1656 - JARDIM JAÚ';
const evidence = { name: 'e.png', type: 'image/png', base64: 'AA==' };

describe('inspections', () => {
  it('maps the SIGA row, with either date format', () => {
    const raw = { id: 32886, nomeCasaOracao: JAU, nome: 'Inspeção Semanal', codigoStatusChecklist: 1 };
    const expected = { code: 32886, establishment: JAU, type: 'Inspeção Semanal', date: '06/12/2026', status: 1 };
    expect(toInspection({ ...raw, data: '2026-12-06T00:00:00' })).toEqual(expected);
    expect(toInspection({ ...raw, data: '06/12/2026' })).toEqual(expected);
  });

  it.each([{ data: null }, { codigoStatusChecklist: 9 }, { nomeCasaOracao: '' }])(
    'refuses an unknown row instead of ignoring it (%o)',
    (change) => {
      const raw = { id: 1, nomeCasaOracao: JAU, nome: 'x', data: '2026-12-06', codigoStatusChecklist: 1, ...change };
      expect(() => toInspection(raw)).toThrow(/formato/);
    },
  );

  // weekly ones on 06, 13, 20 and 27; today is the 30th
  it.each([
    ['nothing finished', [1, 1, 1, 1], 'missed', 3],
    ['in progress is still open', [2, 2, 1, 1], 'missed', 3],
    ['only the last one is open, for 3 days', [3, 3, 3, 1], 'ok', 0],
    ['an old one is open', [3, 1, 3, 3], 'partial', 1],
    ['everything finished', [3, 3, 3, 3], 'ok', 0],
  ])('%s', (_name, statuses, situation, late) => {
    const result = classify(inspections(JAU, statuses), TODAY);
    expect(result.situation).toBe(situation);
    expect(result.late).toHaveLength(late);
  });

  it('counts the delay by day: 7 days is not late, 8 is', () => {
    const [first] = inspections(JAU, [1]);
    expect(classify([first], new Date(2026, 11, 13, 23, 59)).situation).toBe('ok');
    expect(classify([first], new Date(2026, 11, 14, 0, 1)).situation).toBe('missed');
    expect(classify([first], new Date(2026, 11, 5)).situation).toBe('ok'); // not due yet
  });

  it('groups by prayer house, worst first, and only those with a BR code', () => {
    const open = [1, 1, 1, 1];
    const list = groupByHouse(
      [
        ...inspections('BR 21-0011 - CANGAÍBA', [3, 3, 3, 3]),
        ...['SET - SALETE - SP', 'DR - SETOR SALETE', 'PIA - SETOR SALETE', 'ESTACIONAMENTO', 'EBI', 'TERRENO'].flatMap(
          (name) => inspections(name, open),
        ),
        ...inspections(JAU, open),
      ],
      TODAY,
    );
    expect(list.map((h) => [h.id, h.situation])).toEqual([
      ['BR 21-1656', 'missed'],
      ['BR 21-0011', 'ok'],
    ]);
  });

  it('ignores the monthly inspection', () => {
    const [house, ...others] = groupByHouse(inspections(JAU, [3, 3, 3, 3, 1]), TODAY);
    expect(others).toEqual([]);
    expect(house.situation).toBe('ok');
    expect(house.inspections.map((i) => i.type)).toEqual(Array(4).fill('Inspeção Semanal'));
  });

  it('starts on the current month and warns before its last days', () => {
    const november = { code: 'g11', label: '11/2026', year: 2026, month: 11 };
    expect(currentCompetence([november, DECEMBER], TODAY)).toBe(DECEMBER);
    expect(currentCompetence([november], TODAY)).toBe(november);
    expect(isEarly(DECEMBER, new Date(2026, 11, 28, 23))).toBe(true);
    expect(isEarly(DECEMBER, new Date(2026, 11, 29))).toBe(false);
    expect(isEarly(november, TODAY)).toBe(false);
  });

  describe('finding', () => {
    const [house] = groupByHouse(inspections(JAU, [1, 1, 1, 1, 1]), TODAY);
    const batch = toFindingsBatch(house, DECEMBER, TODAY, evidence);

    it('uses item 23.01, with the open dates and the evidence', () => {
      expect(batch).toMatchObject({ id: 'BR 21-1656|12/2026', competence: '12/2026', establishment: JAU });
      expect(batch.findings).toHaveLength(1);
      expect(batch.findings[0]).toMatchObject({
        item: '23.01',
        documentDate: '30/12/2026',
        status: 'pending',
        evidence,
      });
      expect(batch.findings[0].note).toContain('realizada em 30/12/2026');
      expect(batch.findings[0].note).toContain('concluídas: 06/12, 13/12, 20/12.');
      expect(evidenceName(house, DECEMBER)).toBe('Inspecoes JARDIM JAÚ 12-2026.jpg');
    });

    it('never dates the document after the competence', () => {
      const late = toFindingsBatch(house, DECEMBER, new Date(2027, 0, 1), evidence);
      expect(late.findings[0].documentDate).toBe('31/12/2026');
    });

    it('lives together with the findings of a file, whichever comes first', () => {
      const file = parseFindingsFile(JSON.stringify(rawFile({ casa: JAU, competencia: '12/2026' })));
      const items = (batches) => batches[0].findings.map((f) => f.item).sort();
      expect(items(mergeBatch([file], batch))).toEqual(['04.03', '07.01', '23.01']);
      expect(items(mergeBatch([batch], file))).toEqual(['04.03', '07.01', '23.01']);
      expect(items(mergeBatch(mergeBatch([file], batch), batch))).toEqual(['04.03', '07.01', '23.01']);
      const empty = { ...file, findings: [] };
      expect(items(mergeBatch(mergeBatch([file], batch), empty))).toEqual(['23.01']);
    });
  });
});
