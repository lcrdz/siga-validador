// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createInspectionApi } from '../../src/infra/siga/inspection-api.js';
import { SigaApiSessionError } from '../../src/domain/errors.js';
import { response, fakeFetch } from '../helpers/fakes.js';

const json = (body, status = 200) => response(JSON.stringify(body), { status, type: 'application/json' });
const storage = () => ({ getItem: () => 'TOKEN' });
const row = (id) => ({
  id,
  nomeCasaOracao: 'BR 21-1656 - JARDIM JAÚ',
  nome: 'Inspeção Semanal',
  data: '2026-12-06T00:00:00',
  codigoStatusChecklist: 1,
});

describe('inspection API', () => {
  it('lists the inspections of every prayer house, page by page, only with GET', async () => {
    const fetch = fakeFetch([
      [/paginaAtual=1&/, json({ dados: [row(1), row(2)], totalLinhas: 3 })],
      [/paginaAtual=2&/, json({ dados: [row(3)], totalLinhas: 3 })],
    ]);
    const list = await createInspectionApi({ fetch, storage }).listInspections('g12');
    expect(list.map((i) => i.code)).toEqual([1, 2, 3]);
    const url = new URL(fetch.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://siga-api.congregacao.org.br/api/mnt/mnt002/dados-tabela');
    expect(url.searchParams.get('codigoCompetencia')).toBe('g12');
    expect(url.searchParams.get('codigoEstabelecimento')).toBe('');
    for (const [, options] of fetch.mock.calls) {
      expect(options).toEqual({ headers: { Authorization: 'Bearer TOKEN' } });
    }
  });

  it('fails when SIGA returns fewer rows than it announced', async () => {
    const fetch = fakeFetch([[/dados-tabela/, json({ dados: [row(1)], totalLinhas: 9 })]]);
    await expect(createInspectionApi({ fetch, storage }).listInspections('g12')).rejects.toThrow(/9 inspeções.*1/);
  });

  it('accepts a month without inspections and reports an expired session', async () => {
    const none = fakeFetch([[/dados-tabela/, json({ dados: [], totalLinhas: 0 })]]);
    expect(await createInspectionApi({ fetch: none, storage }).listInspections('g12')).toEqual([]);
    const expired = fakeFetch([[/listar-competencias/, json({}, 401)]]);
    await expect(createInspectionApi({ fetch: expired, storage }).listCompetences()).rejects.toThrow(
      SigaApiSessionError,
    );
  });
});
