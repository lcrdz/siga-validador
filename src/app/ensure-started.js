// @ts-check
// Use case: a verification still "Pendente" is started ("Em andamento") before
// the findings are registered, like "Opções › Iniciar Verificação" in SIGA.
// The only change of data the extension makes in SIGA by itself.
import { establishmentId, VERIFICATION_STATUS } from '../domain/fiscal-report.js';
import { dateFromIso, isDate } from '../domain/findings.js';
import { formatDate } from '../domain/inspections.js';

/**
 * @typedef {Object} StartRequest
 * @property {number} code           verification
 * @property {string} establishment  prayer house it must belong to
 * @property {string} competence     "MM/YYYY"
 */

/**
 * The date of the verification, which the SIGA dialog suggests. A pending one
 * may have none (or one from before the competence, that SIGA refuses): then
 * the user would pick a date there, and today is used here.
 * @param {string} own  as SIGA returned it
 * @param {Date} competenceStart
 * @param {Date} today
 */
function startDate(own, competenceStart, today) {
  const label = isDate(own) ? own : dateFromIso(own);
  const [d, m, y] = label.split('/').map(Number);
  if (label && new Date(y, m - 1, d) >= competenceStart) return { value: own, label };
  if (today < competenceStart) throw new Error('A competência ainda não começou. A verificação não foi iniciada.');
  const [day, month, year] = formatDate(today).split('/');
  return { value: `${year}-${month}-${day}`, label: `${day}/${month}/${year}` }; // the format the SIGA dialog sends
}

/**
 * @param {Object} params
 * @param {Pick<import('../infra/siga/verification-api.js').VerificationApi, 'getVerification' | 'startVerification'>} params.api
 * @param {StartRequest} params.request
 * @param {Date} [params.today]
 * @returns {Promise<string | null>} start date (dd/mm/yyyy) when the verification was started now
 */
export async function ensureStarted({ api, request, today = new Date() }) {
  const { code, establishment, competence } = request;
  const verification = await api.getVerification(code);
  const status = Number(verification.status);
  if (status === VERIFICATION_STATUS.IN_PROGRESS) return null;
  if (status === VERIFICATION_STATUS.FINISHED)
    throw new Error('Esta verificação já está finalizada. Reabra no SIGA se precisar lançar.');
  if (status !== VERIFICATION_STATUS.PENDING)
    throw new Error('Não reconheci a situação desta verificação. Confira no SIGA.');
  if (verification.code !== code || establishmentId(verification.establishmentName) !== establishmentId(establishment))
    throw new Error(`A verificação ${code} não é de ${establishment}. Nada foi alterado.`);

  const [month, year] = competence.split('/').map(Number);
  const start = startDate(verification.date, new Date(year, month - 1, 1), today);
  await api.startVerification(code, start.value);
  if (Number((await api.getVerification(code)).status) !== VERIFICATION_STATUS.IN_PROGRESS)
    throw new Error('O SIGA não passou a verificação para "Em andamento". Inicie por lá e tente de novo.');
  return start.label;
}
