// @ts-check
// SIGA API behind "Manut Preventiva › Inspeção" (siga-front, MNT00201). Read-only.
import { INSPECTIONS } from '../../config.js';
import { toCompetence } from '../../domain/fiscal-report.js';
import { toInspection } from '../../domain/inspections.js';
import { createSigaApiClient } from './api-client.js';

/** @typedef {import('../../domain/fiscal-report.js').Competence} Competence */
/** @typedef {import('../../domain/inspections.js').Inspection} Inspection */

/** @param {Omit<Parameters<typeof createSigaApiClient>[0], 'baseUrl'>} [deps] */
export function createInspectionApi(deps = {}) {
  const { get } = createSigaApiClient({ ...deps, baseUrl: INSPECTIONS.API_URL });

  /** @returns {Promise<Competence[]>} */
  async function listCompetences() {
    return (await get('listar-competencias')).map(toCompetence);
  }

  /**
   * Inspections of every prayer house in a competence, all pages.
   * @param {string} competenceCode
   * @returns {Promise<Inspection[]>}
   */
  async function listInspections(competenceCode) {
    /** @type {Map<number, Inspection>} */
    const found = new Map();
    for (let page = 1; ; page += 1) {
      const query = new URLSearchParams({
        paginaAtual: String(page),
        quantidadePorPagina: String(INSPECTIONS.PAGE_SIZE),
        pesquisaRapida: '',
        codigoTipoChecklist: '',
        codigoEstabelecimento: '',
        dataIni: '',
        dataFin: '',
        status: '',
        codigoCompetencia: competenceCode,
        codigoDepartamento: '',
      });
      const result = await get(`dados-tabela?${query}`);
      const before = found.size;
      for (const row of result?.dados ?? []) {
        const inspection = toInspection(row);
        found.set(inspection.code, inspection);
      }
      const total = Number(result?.totalLinhas ?? 0);
      if (found.size >= total) return [...found.values()];
      // A short list would hide prayer houses: better to fail than to show it.
      if (found.size === before)
        throw new Error(`O SIGA informou ${total} inspeções, mas só devolveu ${found.size}. Tente de novo.`);
    }
  }

  return { listCompetences, listInspections };
}

/** @typedef {ReturnType<typeof createInspectionApi>} InspectionApi */
