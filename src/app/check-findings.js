// @ts-check
// Use case: finds the SIGA verification of each batch and marks the findings
// already registered there, so nothing is registered twice. Read-only.
import { establishmentId } from '../domain/fiscal-report.js';
import { isRegistered, withStatus } from '../domain/findings.js';

/** @typedef {import('../domain/findings.js').FindingsBatch} FindingsBatch */

/**
 * @typedef {Object} BatchTarget
 * @property {'ready' | 'none' | 'error'} status
 * @property {number[]} verifications  codes found (more than one = the user picks)
 * @property {string} [message]
 */

/**
 * @param {Object} params
 * @param {Pick<import('../infra/siga/verification-api.js').VerificationApi, 'listCompetences' | 'listEstablishments' | 'listVerifications' | 'listFindings'>} params.api
 * @param {FindingsBatch[]} params.batches
 * @returns {Promise<{ batches: FindingsBatch[], targets: Record<string, BatchTarget> }>}
 */
export async function checkFindings({ api, batches }) {
  const [competences, establishments] = await Promise.all([api.listCompetences(), api.listEstablishments()]);
  /** @type {Record<string, BatchTarget>} */
  const targets = {};
  let checked = batches;

  for (const batch of batches) {
    try {
      const competence = competences.find((c) => c.label === batch.competence);
      const house = establishments.find((e) => establishmentId(e.name) === establishmentId(batch.establishment));
      if (!house) {
        targets[batch.id] = {
          status: 'none',
          verifications: [],
          message: 'Casa de oração não encontrada no seu acesso.',
        };
        continue;
      }
      const verifications = competence ? await api.listVerifications(house.code, competence.code) : [];
      if (!verifications.length) {
        targets[batch.id] = {
          status: 'none',
          verifications: [],
          message: `Nenhuma verificação aberta para ${batch.competence}. Crie em "Nova Verificação" e recarregue.`,
        };
        continue;
      }
      for (const v of verifications) {
        for (const registered of await api.listFindings(v.code)) {
          for (const f of batch.findings) {
            if (isRegistered(f, registered)) checked = withStatus(checked, batch.id, f.id, 'saved');
          }
        }
      }
      targets[batch.id] = { status: 'ready', verifications: verifications.map((v) => v.code) };
    } catch (e) {
      targets[batch.id] = {
        status: 'error',
        verifications: [],
        message: String(/** @type {Error} */ (e)?.message || e),
      };
    }
  }
  return { batches: checked, targets };
}
