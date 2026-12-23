// @ts-check
// SIGA API behind the "Verificação Conselho Fiscal" screen (the siga-front app).
// Uses the token SIGA itself keeps in localStorage and the open session for
// the PDF. Read-only: no request changes data.
import { FISCAL_REPORT } from '../../config.js';
import { SigaApiSessionError } from '../../domain/errors.js';
import { toRegisteredFinding } from '../../domain/findings.js';
import { reportQuery, toCompetence, toEstablishment, toVerification } from '../../domain/fiscal-report.js';

/** @typedef {import('../../domain/fiscal-report.js').Competence} Competence */
/** @typedef {import('../../domain/fiscal-report.js').Establishment} Establishment */
/** @typedef {import('../../domain/fiscal-report.js').Verification} Verification */

/**
 * @param {Object} [deps]
 * @param {typeof fetch} [deps.fetch]
 * @param {() => Pick<Storage, 'getItem'>} [deps.storage]  SIGA page localStorage
 * @param {() => string} [deps.origin]  SIGA origin (the PDF uses the session cookies)
 */
export function createVerificationApi({
  fetch: request = (...a) => globalThis.fetch(...a),
  storage = () => globalThis.localStorage,
  origin = () => globalThis.location.origin,
} = {}) {
  function token() {
    const value = storage().getItem(FISCAL_REPORT.TOKEN_KEY);
    if (!value) throw new SigaApiSessionError();
    return value;
  }

  /** @param {string} path */
  async function get(path) {
    const response = await request(FISCAL_REPORT.API_URL + path, {
      headers: { Authorization: `Bearer ${token()}` },
    });
    if (response.status === 401 || response.status === 403) throw new SigaApiSessionError();
    if (!response.ok) throw new Error(`O SIGA respondeu ${response.status} ao consultar ${path.split('?')[0]}.`);
    return response.json();
  }

  /** @returns {Promise<Competence[]>} */
  async function listCompetences() {
    return (await get('listar-competencias')).map(toCompetence);
  }

  /** @returns {Promise<Establishment[]>} */
  async function listEstablishments() {
    return (await get('lista-estabelecimentos'))
      .map(toEstablishment)
      .filter((/** @type {Establishment} */ e) => e.code && e.name);
  }

  /**
   * Verifications of an establishment in a competence (same filter as the screen).
   * @param {number} establishmentCode
   * @param {string} competenceCode
   * @returns {Promise<Verification[]>}
   */
  async function listVerifications(establishmentCode, competenceCode) {
    const query = new URLSearchParams({
      paginaAtual: '1',
      quantidadePorPagina: String(FISCAL_REPORT.PAGE_SIZE),
      pesquisaRapida: '',
      codigoTipoVerificacao: '',
      codigoEstabelecimento: String(establishmentCode),
      dataIni: '',
      dataFin: '',
      status: '',
      codigoCompetencia: competenceCode,
      codigoDepartamento: '',
    });
    const result = await get(`dados-tabela?${query}`);
    return (result?.dados ?? []).map(toVerification);
  }

  /**
   * @param {number} code
   * @returns {Promise<Verification>}
   */
  async function getVerification(code) {
    return toVerification(await get(`selecionar/${code}`));
  }

  /**
   * Findings already registered in a verification (same query as the screen).
   * @param {number} verificationCode
   * @returns {Promise<import('../../domain/findings.js').RegisteredFinding[]>}
   */
  async function listFindings(verificationCode) {
    const query = (/** @type {number} */ page) =>
      new URLSearchParams({
        paginaAtual: String(page),
        quantidadePorPagina: String(FISCAL_REPORT.PAGE_SIZE),
        pesquisaRapida: '',
        codigoVerificacao: String(verificationCode),
        codigoDepartamento: '',
        codigoGrupo: '',
        codigoSubGrupo: '',
        codigoItemVerificacao: '',
        reincidencia: '',
      });
    /** @type {any[]} */
    const rows = [];
    for (let page = 1; ; page += 1) {
      const result = await get(`dados-tabela-apontamento?${query(page)}`);
      const data = result?.dados ?? [];
      rows.push(...data);
      if (!data.length || rows.length >= (result?.totalLinhas ?? 0)) break;
    }
    return rows.map(toRegisteredFinding);
  }

  /**
   * PDF of the verification (Visualizar - Verificação › Imprimir › PDF).
   * @param {Verification} verification
   * @returns {Promise<Uint8Array>}
   */
  async function fetchReport(verification) {
    const url = `${origin()}${FISCAL_REPORT.REPORT_PATH}?${new URLSearchParams(reportQuery(verification))}`;
    const response = await request(url, { credentials: 'include' });
    const type = response.headers.get('content-type') || '';
    if (!response.ok || !/pdf/i.test(type)) {
      if (response.ok) throw new SigaApiSessionError();
      throw new Error(`O SIGA respondeu ${response.status} ao gerar o PDF.`);
    }
    return new Uint8Array(await response.arrayBuffer());
  }

  return { listCompetences, listEstablishments, listVerifications, getVerification, listFindings, fetchReport };
}

/** @typedef {ReturnType<typeof createVerificationApi>} VerificationApi */
