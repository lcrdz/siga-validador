// @ts-check
// Use case: for each prayer house, shows its inspections on the SIGA screen
// and photographs the computer screen. A failure does not stop the others.
import { evidenceName } from '../domain/inspections.js';

/** @typedef {import('../domain/inspections.js').HouseInspections} HouseInspections */

/**
 * @param {Object} params
 * @param {HouseInspections[]} params.houses
 * @param {{ label: string }} params.competence
 * @param {(house: HouseInspections) => Promise<boolean>} params.show  true when the screen shows the prayer house
 * @param {Pick<import('../infra/screen-capture.js').ScreenSession, 'grab'>} params.screen
 * @param {(house: HouseInspections, evidence: import('../domain/findings.js').Evidence) => Promise<void>} params.onEvidence
 * @returns {Promise<{ house: HouseInspections, message: string }[]>} failures
 */
export async function collectEvidence({ houses, competence, show, screen, onEvidence }) {
  const failures = [];
  for (const house of houses) {
    try {
      if (!(await show(house))) throw new Error('não consegui filtrar a casa na tela do SIGA.');
      await onEvidence(house, await screen.grab(evidenceName(house, competence)));
    } catch (e) {
      failures.push({ house, message: String(/** @type {Error} */ (e)?.message || e) });
    }
  }
  return failures;
}
