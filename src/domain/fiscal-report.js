// @ts-check
// Fiscal council report (Verificação Conselho Fiscal): pure rules to pick the
// competence, name the files and build the report query.

/**
 * @typedef {Object} Competence
 * @property {string} code   SIGA id (GUID)
 * @property {string} label  "MM/YYYY"
 * @property {number} year
 * @property {number} month
 */

/**
 * @typedef {Object} Establishment
 * @property {number} code
 * @property {string} name   "BR 21-0256 - VILA CÍSPER"
 * @property {number | null} type
 */

/**
 * @typedef {Object} Verification
 * @property {number} code
 * @property {string} typeName
 * @property {number} establishmentCode
 * @property {string} establishmentName
 * @property {string} date
 * @property {number | string} status
 */

/** `status` of a verification in SIGA. */
export const VERIFICATION_STATUS = Object.freeze({ PENDING: 1, IN_PROGRESS: 2, FINISHED: 3 });

/** @typedef {'pending' | 'searching' | 'downloading' | 'ok' | 'none' | 'error'} ReportStatus */

/**
 * @param {any} raw  item of `listar-competencias`
 * @returns {Competence}
 */
export function toCompetence(raw) {
  const month = Number(raw?.mes) || 0;
  const year = Number(raw?.ano) || 0;
  return {
    code: String(raw?.codigo ?? ''),
    label: String(raw?.nomeExibicao || `${String(month).padStart(2, '0')}/${year}`),
    year,
    month,
  };
}

/**
 * @param {any} raw  item of `lista-estabelecimentos`
 * @returns {Establishment}
 */
export function toEstablishment(raw) {
  return {
    code: Number(raw?.codigo),
    name: String(raw?.nomeExibicao ?? '').trim(),
    type: raw?.codigoTipoEstabelecimento ?? null,
  };
}

/**
 * @param {any} raw  item of `dados-tabela` or `selecionar/{code}`
 * @returns {Verification}
 */
export function toVerification(raw) {
  return {
    code: Number(raw?.codigo),
    typeName: String(raw?.nomeTipoVerificacao ?? ''),
    establishmentCode: Number(raw?.codigoEstabelecimento),
    establishmentName: String(raw?.nomeEstabelecimento ?? ''),
    date: String(raw?.data ?? ''),
    status: raw?.status ?? '',
  };
}

/**
 * Previous month (the monthly routine looks at the month that just closed);
 * falls back to the most recent competence.
 * @param {Competence[]} competences
 * @param {Date} [today]
 * @returns {Competence | undefined}
 */
export function defaultCompetence(competences, today = new Date()) {
  const previous = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  return (
    competences.find((c) => c.year === previous.getFullYear() && c.month === previous.getMonth() + 1) ??
    [...competences].sort((a, b) => b.year - a.year || b.month - a.month)[0]
  );
}

const CODE_PREFIX = /^\s*(BR\s*\d{2}-\d{4})\s*-\s*/i;

/** "BR 21-0256 - VILA CÍSPER" → "VILA CÍSPER" @param {string} name */
export const establishmentLabel = (name) => name.replace(CODE_PREFIX, '').trim() || name.trim();

/** "BR 21-0256 - VILA CÍSPER" → "BR 21-0256" @param {string} name */
export const establishmentId = (name) => CODE_PREFIX.exec(name)?.[1].replace(/\s+/, ' ') ?? '';

/**
 * Selected establishments first, then alphabetical.
 * @param {Establishment[]} list
 * @param {Iterable<number>} selected
 * @returns {Establishment[]}
 */
export function sortEstablishments(list, selected) {
  const chosen = new Set(selected);
  return [...list].sort(
    (a, b) =>
      Number(chosen.has(b.code)) - Number(chosen.has(a.code)) ||
      establishmentLabel(a.name).localeCompare(establishmentLabel(b.name), 'pt-BR'),
  );
}

/** Removes characters that are not allowed in file names. @param {string} s */
export const safeFileName = (s) =>
  s
    // eslint-disable-next-line no-control-regex -- control characters are not allowed in file names
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '');

/**
 * Folder inside Downloads where the month's reports go.
 * @param {Competence} competence
 */
export const folderName = (competence) =>
  `Conselho Fiscal ${String(competence.month).padStart(2, '0')}-${competence.year}`;

/**
 * @param {Verification} verification
 * @param {{ withCode?: boolean }} [options]  adds the verification number (more than one in the month)
 */
export function reportFileName(verification, { withCode = false } = {}) {
  const base = safeFileName(establishmentLabel(verification.establishmentName)) || `Verificacao ${verification.code}`;
  return `${base}${withCode ? ` - ${verification.code}` : ''}.pdf`;
}

/**
 * Query of the PDF report, the same one the "Imprimir › PDF" button of
 * "Visualizar - Verificação" sends (no group/subgroup/item filter = everything).
 * @param {Verification} v
 * @returns {Record<string, string>}
 */
export function reportQuery(v) {
  return {
    codigoVerificacao: String(v.code),
    codigoDepartamento: '',
    codigoGrupo: '',
    data: v.date,
    codigoSubGrupo: '',
    reincidencia: '',
    codigoItemVerificacao: '',
    FiltroItemVerificacao: 'Todos',
    filtroTipoVerificacao: v.typeName,
    filtroLocalidade: v.establishmentName,
    filtroGrupo: 'Todos',
    filtroStatusVerificacao: String(v.status),
    filtroReincidencia: 'Todos',
    filtrosubgrupo: 'Todos',
    filtroCodigoEstabelecimento: String(v.establishmentCode),
    filtroDepartamento: 'Todos',
  };
}
