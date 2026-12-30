// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createVerificationApi } from '../../src/infra/siga/verification-api.js';
import { SigaApiSessionError } from '../../src/domain/errors.js';
import { response, fakeFetch } from '../helpers/fakes.js';

const API = 'https://siga-api.congregacao.org.br/api/ver/ver002/';
const json = (body, status = 200) => response(JSON.stringify(body), { status, type: 'application/json' });
const storage =
  (token = 'TOKEN') =>
  () => ({ getItem: () => token });
const origin = () => 'https://siga.congregacao.org.br';

describe('verification API', () => {
  it('sends the SIGA token and maps competences and establishments', async () => {
    const fetch = fakeFetch([
      [/listar-competencias$/, json([{ codigo: 'g1', nomeExibicao: '11/2026', ano: 2026, mes: 11 }])],
      [
        /lista-estabelecimentos$/,
        json([
          { codigo: 248653, nomeExibicao: 'BR 21-0256 - VILA CÍSPER', codigoTipoEstabelecimento: 5 },
          { codigo: null, nomeExibicao: '' },
        ]),
      ],
    ]);
    const api = createVerificationApi({ fetch, storage: storage(), origin });
    expect(await api.listCompetences()).toEqual([{ code: 'g1', label: '11/2026', year: 2026, month: 11 }]);
    expect(await api.listEstablishments()).toEqual([{ code: 248653, name: 'BR 21-0256 - VILA CÍSPER', type: 5 }]);
    expect(fetch.mock.calls[0][0]).toBe(`${API}listar-competencias`);
    expect(fetch.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer TOKEN' });
  });

  it('filters the verifications by establishment and competence', async () => {
    const fetch = fakeFetch([
      [/dados-tabela\?/, json({ dados: [{ codigo: 1033159, nomeEstabelecimento: 'BR 21-0256 - VILA CÍSPER' }] })],
    ]);
    const api = createVerificationApi({ fetch, storage: storage(), origin });
    const list = await api.listVerifications(248653, 'g1');
    expect(list.map((v) => v.code)).toEqual([1033159]);
    const url = new URL(fetch.mock.calls[0][0]);
    expect(url.searchParams.get('codigoEstabelecimento')).toBe('248653');
    expect(url.searchParams.get('codigoCompetencia')).toBe('g1');
    expect(url.searchParams.get('status')).toBe('');
  });

  it('lists every registered finding of a verification, page by page', async () => {
    const row = (n) => ({
      codigo: n,
      codigoAuxiliarItemVerificacao: '4.3',
      dataDocumento: '2026-11-21T00:00:00',
      numeroDocumento: String(n),
    });
    const fetch = fakeFetch([
      [/dados-tabela-apontamento\?paginaAtual=1&/, json({ dados: [row(1)], totalLinhas: 2 })],
      [/dados-tabela-apontamento\?paginaAtual=2&/, json({ dados: [row(2)], totalLinhas: 2 })],
    ]);
    const api = createVerificationApi({ fetch, storage: storage(), origin });
    expect(await api.listFindings(1033160)).toEqual([
      { code: 1, item: '04.03', documentDate: '21/11/2026', documentNumber: '1' },
      { code: 2, item: '04.03', documentDate: '21/11/2026', documentNumber: '2' },
    ]);
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('codigoVerificacao')).toBe('1033160');
  });

  it('starts a verification like the SIGA dialog', async () => {
    const fetch = fakeFetch([[/iniciar-verificacao/, response('')]]);
    await createVerificationApi({ fetch, storage: storage(), origin }).startVerification(77, '2026-12-30T00:00:00');
    const [address, options] = fetch.mock.calls[0];
    const url = new URL(address);
    expect(url.origin + url.pathname).toBe(`${API}iniciar-verificacao`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      codigoVerificacao: '77',
      dataInicio: '2026-12-30T00:00:00',
    });
    expect(options.method).toBe('PUT');
    expect(options.headers.Authorization).toBe('Bearer TOKEN');
  });

  it('downloads the PDF with the session cookies', async () => {
    const pdf = new TextEncoder().encode('%PDF-1.4');
    const fetch = fakeFetch([[/VER00207\.aspx\?/, response(pdf, { type: 'application/pdf' })]]);
    const api = createVerificationApi({ fetch, storage: storage(), origin });
    const bytes = await api.fetchReport({
      code: 1,
      typeName: 'T',
      establishmentCode: 2,
      establishmentName: 'N',
      date: 'D',
      status: 3,
    });
    expect(bytes).toEqual(pdf);
    expect(fetch.mock.calls[0][0]).toMatch(
      /^https:\/\/siga\.congregacao\.org\.br\/ver\/VER00207\.aspx\?codigoVerificacao=1&/,
    );
    expect(fetch.mock.calls[0][1]).toEqual({ credentials: 'include' });
  });

  it('reports an expired session (no token, 401 or an HTML page instead of the PDF)', async () => {
    const noToken = createVerificationApi({ fetch: fakeFetch([]), storage: storage(null), origin });
    await expect(noToken.listCompetences()).rejects.toBeInstanceOf(SigaApiSessionError);

    const unauthorized = createVerificationApi({
      fetch: fakeFetch([[/./, json({}, 401)]]),
      storage: storage(),
      origin,
    });
    await expect(unauthorized.listCompetences()).rejects.toBeInstanceOf(SigaApiSessionError);

    const login = createVerificationApi({
      fetch: fakeFetch([[/./, response('<html>login</html>')]]),
      storage: storage(),
      origin,
    });
    await expect(login.fetchReport({ code: 1 })).rejects.toBeInstanceOf(SigaApiSessionError);
  });

  it('reports other API errors with the status', async () => {
    const api = createVerificationApi({ fetch: fakeFetch([[/./, json({}, 500)]]), storage: storage(), origin });
    await expect(api.getVerification(1)).rejects.toThrow('O SIGA respondeu 500 ao consultar selecionar/1.');
  });
});
