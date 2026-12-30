// @ts-check
// Use case: reads the inspections of a competence and tells the situation of
// every prayer house. Read-only.
import { groupByHouse } from '../domain/inspections.js';

/**
 * @param {Object} params
 * @param {Pick<import('../infra/siga/inspection-api.js').InspectionApi, 'listInspections'>} params.api
 * @param {{ code: string }} params.competence
 * @param {Date} params.today
 */
export async function checkInspections({ api, competence, today }) {
  return groupByHouse(await api.listInspections(competence.code), today);
}
