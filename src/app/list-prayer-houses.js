// @ts-check
// Use case: only the prayer houses among the establishments of the user. SIGA
// also lists the sector (SET, DR, PIA, SEC) and annexes (parking lots,
// garages, land...), some of them with a BR code. The preventive maintenance
// inspections exist only for the prayer houses, so they tell which ones to keep.
import { establishmentId } from '../domain/fiscal-report.js';
import { isWeekly } from '../domain/inspections.js';

/** @typedef {import('../domain/fiscal-report.js').Establishment} Establishment */

/**
 * One establishment per BR code: the one with the known name or, without it,
 * the shortest (annexes add to the name of the prayer house).
 * @param {Establishment[]} establishments
 * @param {Map<string, string>} [known]  BR code → name; empty = every BR code is accepted
 * @returns {Establishment[]}
 */
export function onlyPrayerHouses(establishments, known = new Map()) {
  /** @type {Map<string, Establishment>} */
  const chosen = new Map();
  for (const e of establishments) {
    const id = establishmentId(e.name);
    if (!id || (known.size && !known.has(id))) continue;
    const current = chosen.get(id);
    const name = known.get(id);
    const better = !current || (current.name !== name && (e.name === name || e.name.length < current.name.length));
    if (better) chosen.set(id, e);
  }
  return [...chosen.values()];
}

/**
 * @param {Object} params
 * @param {Pick<import('../infra/siga/verification-api.js').VerificationApi, 'listEstablishments'>} params.api
 * @param {import('../infra/siga/inspection-api.js').InspectionApi} params.inspections
 * @param {{ year: number, month: number }} params.month  a closed month, with the inspections of every prayer house
 * @returns {Promise<Establishment[]>}
 */
export async function listPrayerHouses({ api, inspections, month }) {
  /** @returns {Promise<Map<string, string>>} */
  async function known() {
    const competence = (await inspections.listCompetences()).find(
      (c) => c.year === month.year && c.month === month.month,
    );
    const list = competence ? await inspections.listInspections(competence.code) : [];
    return new Map(list.filter(isWeekly).map((i) => [establishmentId(i.establishment), i.establishment]));
  }
  // Without the inspections the report still works, with a less precise list.
  const [establishments, names] = await Promise.all([api.listEstablishments(), known().catch(() => new Map())]);
  names.delete(''); // the sector has inspections too
  return onlyPrayerHouses(establishments, names);
}
