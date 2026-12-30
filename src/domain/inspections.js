// @ts-check
// Preventive maintenance inspections (Manut Preventiva › Inspeção): decides
// which prayer houses left the inspections of the month undone and builds the
// finding for them. Pure rules.
import { dateFromIso, isDate } from './findings.js';
import { establishmentId, safeFileName, establishmentLabel } from './fiscal-report.js';

/** Item "Não realizou a Inspeção Semanal ou Mensal no prazo estabelecido". */
export const INSPECTION_ITEM = '23.01';
/** Mark of the findings created here (a file from the skill never replaces them). */
export const INSPECTION_SOURCE = 'inspections';
/** Only this type is checked; the monthly one is seen in the closing. */
const WEEKLY = /^inspe[cç][aã]o semanal$/i;
/** An inspection open for up to this many days is not late. */
export const TOLERANCE_DAYS = 7;
/** The routine runs on the last days of the month. */
const LAST_DAYS = 3;

/** `codigoStatusChecklist` in SIGA. */
export const INSPECTION_STATUS = Object.freeze({ PENDING: 1, IN_PROGRESS: 2, FINISHED: 3, SCHEDULED: 4 });

/** @type {Record<number, string>} */
const STATUS_LABEL = { 1: 'Pendente', 2: 'Em andamento', 3: 'Finalizado', 4: 'Programado' };

/** @param {number} status */
export const statusLabel = (status) => STATUS_LABEL[status] ?? `Status ${status}`;

/**
 * @typedef {Object} Inspection
 * @property {number} code
 * @property {string} establishment  "BR 21-1656 - JARDIM JAÚ"
 * @property {string} type           "Inspeção Semanal"
 * @property {string} date           dd/mm/yyyy, when it should be done
 * @property {number} status
 */

/**
 * - `missed`: late inspections and none finished in the month
 * - `partial`: late inspections, but part was finished (the user decides)
 * - `ok`: nothing late
 * @typedef {'missed' | 'partial' | 'ok'} Situation
 */

/**
 * @typedef {Object} HouseInspections
 * @property {string} id             "BR 21-1656"
 * @property {string} establishment
 * @property {Situation} situation
 * @property {Inspection[]} inspections  weekly ones, by date
 * @property {Inspection[]} late         not finished, past the tolerance
 */

/** @param {string} date dd/mm/yyyy @returns {Date} */
const toDate = (date) => {
  const [d, m, y] = date.split('/').map(Number);
  return new Date(y, m - 1, d);
};

/** @param {Date} d @returns {string} dd/mm/yyyy */
export const formatDate = (d) =>
  `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

/** @param {Date} d */
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/**
 * @param {any} raw  row of `dados-tabela` (mnt002)
 * @returns {Inspection}
 */
export function toInspection(raw) {
  const date = String(raw?.data ?? '').trim();
  const inspection = {
    code: Number(raw?.id ?? raw?.codigo),
    establishment: String(raw?.nomeCasaOracao ?? '').trim(),
    type: String(raw?.nome ?? '').trim(),
    date: isDate(date) ? date : dateFromIso(date),
    status: Number(raw?.codigoStatusChecklist),
  };
  // Without these fields the result would silently look fine.
  if (!inspection.establishment || !inspection.date || !STATUS_LABEL[inspection.status])
    throw new Error('O SIGA devolveu as inspeções num formato que a extensão não conhece.');
  return inspection;
}

/** @param {{ type: string }} inspection */
export const isWeekly = ({ type }) => WEEKLY.test(type.normalize('NFC'));

/**
 * @param {Inspection[]} inspections
 * @param {Date} today
 * @returns {{ situation: Situation, late: Inspection[] }}
 */
export function classify(inspections, today) {
  const day = startOfDay(today).getTime();
  const late = inspections.filter(
    (i) =>
      i.status !== INSPECTION_STATUS.FINISHED &&
      Math.round((day - toDate(i.date).getTime()) / 86400000) > TOLERANCE_DAYS,
  );
  if (!late.length) return { situation: 'ok', late };
  const anyFinished = inspections.some((i) => i.status === INSPECTION_STATUS.FINISHED);
  return { situation: anyFinished ? 'partial' : 'missed', late };
}

/** @type {Record<Situation, number>} */
const ORDER = { missed: 0, partial: 1, ok: 2 };

/**
 * One entry per prayer house ("BR 21-0256 - ...") with weekly inspections, the
 * ones that need attention first. Everything else SIGA lists (SET, DR, PIA...)
 * is left out.
 * @param {Inspection[]} inspections
 * @param {Date} today
 * @returns {HouseInspections[]}
 */
export function groupByHouse(inspections, today) {
  /** @type {Map<string, Inspection[]>} */
  const houses = new Map();
  for (const i of inspections.filter(isWeekly)) {
    const id = establishmentId(i.establishment);
    if (id) houses.set(id, [...(houses.get(id) ?? []), i]);
  }
  return [...houses]
    .map(([id, list]) => {
      const sorted = list.sort((a, b) => toDate(a.date).getTime() - toDate(b.date).getTime());
      return { id, establishment: sorted[0].establishment, inspections: sorted, ...classify(sorted, today) };
    })
    .sort(
      (a, b) =>
        ORDER[a.situation] - ORDER[b.situation] ||
        establishmentLabel(a.establishment).localeCompare(establishmentLabel(b.establishment), 'pt-BR'),
    );
}

/**
 * The current month: the prayer houses fill everything in for the closing, so
 * a delay is only visible before that.
 * @template {{ year: number, month: number }} C
 * @param {C[]} competences
 * @param {Date} today
 * @returns {C | undefined}
 */
export function currentCompetence(competences, today) {
  return competences.find((c) => c.year === today.getFullYear() && c.month === today.getMonth() + 1) ?? competences[0];
}

/**
 * @param {{ year: number, month: number }} competence
 * @param {Date} today
 * @returns {boolean} true before the last days of the competence
 */
export function isEarly({ year, month }, today) {
  const lastDay = new Date(year, month, 0);
  return startOfDay(today) < new Date(year, month - 1, lastDay.getDate() - LAST_DAYS + 1);
}

/**
 * @param {HouseInspections} house
 * @param {{ year: number, month: number, label: string }} competence
 * @param {Date} checkedAt
 * @param {import('./findings.js').Evidence} evidence
 * @returns {import('./findings.js').FindingsBatch}
 */
export function toFindingsBatch(house, competence, checkedAt, evidence) {
  const lastDay = new Date(competence.year, competence.month, 0);
  const documentDate = formatDate(startOfDay(checkedAt) < lastDay ? checkedAt : lastDay);
  return {
    id: `${house.id}|${competence.label}`,
    competence: competence.label,
    establishment: house.establishment,
    findings: [
      {
        id: `|${INSPECTION_ITEM}|`,
        source: INSPECTION_SOURCE,
        entry: '',
        item: INSPECTION_ITEM,
        recurrence: false,
        documentDate,
        documentNumber: '',
        note:
          `Conforme verificação realizada em ${formatDate(checkedAt)}, existiam inspeções semanais "pendentes" e/ou ` +
          `"em andamento" que já deveriam ter sido concluídas: ${house.late.map((i) => i.date.slice(0, 5)).join(', ')}.`,
        reviewHint:
          'Confira se a evidência mostra a casa certa e o relógio, a Data Documento, a Reincidência e se este item já não foi lançado para a casa.',
        evidence,
        status: 'pending',
      },
    ],
  };
}

/** @param {HouseInspections} house @param {{ label: string }} competence */
export const evidenceName = (house, competence) =>
  `${safeFileName(`Inspecoes ${establishmentLabel(house.establishment)} ${competence.label}`)}.jpg`;
