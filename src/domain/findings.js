// @ts-check
// Findings of the fiscal council ("apontamentos"): the file produced by the
// expense check skill, its validation and the comparison with what is already
// registered in SIGA. The file format is documented in docs/APONTAMENTOS.md.
import { establishmentId } from './fiscal-report.js';

export const FINDINGS_FORMAT = 'siga-apontamentos';
export const FINDINGS_VERSION = 1;

/** @typedef {'pending' | 'saved' | 'skipped'} FindingStatus */

/**
 * @typedef {Object} Evidence
 * @property {string} name
 * @property {string} type    MIME type
 * @property {string} base64
 */

/**
 * @typedef {Object} Finding
 * @property {string} id              unique inside the batch
 * @property {string} entry           SIGA entry number ("Nº lançamento")
 * @property {string} item            verification item code ("04.03"); empty = the user picks it
 * @property {boolean} recurrence
 * @property {string} documentDate    dd/mm/yyyy
 * @property {string} documentNumber
 * @property {string} note
 * @property {string} reviewHint      what the user should double-check before saving
 * @property {Evidence | null} evidence
 * @property {FindingStatus} status
 * @property {string} [source]        created by the extension itself; empty = from a file
 */

/**
 * One prayer house in one competence.
 * @typedef {Object} FindingsBatch
 * @property {string} id
 * @property {string} competence      "MM/YYYY"
 * @property {string} establishment   "BR 21-0256 - VILA CÍSPER"
 * @property {Finding[]} findings
 */

/**
 * Finding already registered in SIGA.
 * @typedef {Object} RegisteredFinding
 * @property {number} code
 * @property {string} item
 * @property {string} documentDate    dd/mm/yyyy
 * @property {string} documentNumber
 */

const EVIDENCE_TYPES = new Set(['image/jpeg', 'image/png', 'application/pdf']);

/** @param {unknown} v */
const str = (v) => (v == null ? '' : String(v).trim());

/**
 * "4.3" and "04.03" are the same item (SIGA shows both forms).
 * @param {unknown} code
 * @returns {string} "04.03", or '' when it is not an item code
 */
export function normalizeItem(code) {
  const m = /^(\d{1,2})\.(\d{1,2})$/.exec(str(code));
  return m ? `${m[1].padStart(2, '0')}.${m[2].padStart(2, '0')}` : '';
}

/** @param {string} s dd/mm/yyyy @returns {boolean} */
export function isDate(s) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (!m) return false;
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

/** "2026-11-21T00:00:00" → "21/11/2026" @param {unknown} iso */
export function dateFromIso(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(iso));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Numbers without leading zeros; other texts stay as they are. @param {string} n */
const documentKey = (n) =>
  str(n)
    .replace(/^0+(?=\d)/, '')
    .toUpperCase();

/**
 * @param {any} raw
 * @param {string} where  prefix of the error messages
 * @returns {Evidence | null}
 */
function parseEvidence(raw, where) {
  if (raw == null) return null;
  const evidence = { name: str(raw.nome), type: str(raw.tipo), base64: str(raw.base64) };
  if (!evidence.name || !evidence.base64) throw new Error(`${where}: evidência sem nome ou sem conteúdo.`);
  if (!EVIDENCE_TYPES.has(evidence.type))
    throw new Error(`${where}: evidência em formato não aceito (${evidence.type}).`);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(evidence.base64)) throw new Error(`${where}: evidência corrompida.`);
  return evidence;
}

/**
 * Reads and validates a findings file. Throws with a message for the user.
 * @param {string} text
 * @returns {FindingsBatch}
 */
export function parseFindingsFile(text) {
  /** @type {any} */
  let raw;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('não é um arquivo de apontamentos (JSON inválido).');
  }
  if (raw?.formato !== FINDINGS_FORMAT) throw new Error('não é um arquivo de apontamentos.');
  if (raw.versao !== FINDINGS_VERSION) throw new Error(`versão ${raw.versao} do arquivo não é aceita pela extensão.`);

  const competence = str(raw.competencia);
  if (!/^(0[1-9]|1[0-2])\/\d{4}$/.test(competence)) throw new Error('competência ausente ou fora do formato MM/AAAA.');
  const establishment = str(raw.casa);
  const houseId = establishmentId(establishment);
  if (!houseId) throw new Error('casa de oração sem o código (esperado "BR 21-0256 - NOME").');
  if (!Array.isArray(raw.apontamentos)) throw new Error('lista de apontamentos ausente.');

  /** @type {Set<string>} */
  const ids = new Set();
  const findings = raw.apontamentos.map((/** @type {any} */ a, /** @type {number} */ i) => {
    const where = `apontamento ${i + 1}`;
    const item = normalizeItem(a?.item);
    if (str(a?.item) && !item) throw new Error(`${where}: item "${str(a.item)}" fora do formato 00.00.`);
    const documentDate = str(a?.dataDocumento);
    if (!isDate(documentDate)) throw new Error(`${where}: data do documento inválida (${documentDate || 'vazia'}).`);
    const note = str(a?.observacao);
    if (!note) throw new Error(`${where}: observação vazia.`);
    const entry = str(a?.lancamento);
    const documentNumber = str(a?.numeroDocumento);
    const id = [entry, item, documentKey(documentNumber)].join('|');
    if (ids.has(id))
      throw new Error(`${where}: repetido no arquivo (lançamento ${entry}, item ${item || 'em branco'}).`);
    ids.add(id);
    /** @type {Finding} */
    const finding = {
      id,
      entry,
      item,
      recurrence: a?.reincidencia === true,
      documentDate,
      documentNumber,
      note,
      reviewHint: str(a?.conferir),
      evidence: parseEvidence(a?.evidencia, where),
      status: 'pending',
    };
    return finding;
  });

  return { id: `${houseId}|${competence}`, competence, establishment, findings };
}

/**
 * Adds a batch, replacing the findings of the same source (file or extension)
 * for the same prayer house and competence. What was already saved or skipped
 * keeps its status.
 * @param {FindingsBatch[]} batches
 * @param {FindingsBatch} batch
 * @returns {FindingsBatch[]}
 */
export function mergeBatch(batches, batch) {
  const previous = batches.find((b) => b.id === batch.id);
  const status = new Map(previous?.findings.map((f) => [f.id, f.status]));
  const sources = new Set(batch.findings.map((f) => f.source));
  // An empty file still replaces what came from the previous one.
  if (!batch.findings.length) sources.add(undefined);
  const ids = new Set(batch.findings.map((f) => f.id));
  const others = previous?.findings.filter((f) => !sources.has(f.source) && !ids.has(f.id)) ?? [];
  const merged = {
    ...batch,
    findings: [...others, ...batch.findings.map((f) => ({ ...f, status: status.get(f.id) ?? f.status }))],
  };
  return previous ? batches.map((b) => (b.id === batch.id ? merged : b)) : [...batches, merged];
}

/**
 * @param {FindingsBatch[]} batches
 * @param {string} batchId
 * @param {string} findingId
 * @param {FindingStatus} status
 * @returns {FindingsBatch[]}
 */
export function withStatus(batches, batchId, findingId, status) {
  return batches.map((b) =>
    b.id === batchId ? { ...b, findings: b.findings.map((f) => (f.id === findingId ? { ...f, status } : f)) } : b,
  );
}

/** @param {FindingsBatch} batch */
export const pendingFindings = (batch) => batch.findings.filter((f) => f.status === 'pending');

/**
 * @param {any} raw  row of `dados-tabela-apontamento`
 * @returns {RegisteredFinding}
 */
export function toRegisteredFinding(raw) {
  return {
    code: Number(raw?.codigo),
    item: normalizeItem(raw?.codigoAuxiliarItemVerificacao),
    documentDate: dateFromIso(raw?.dataDocumento),
    documentNumber: str(raw?.numeroDocumento),
  };
}

/**
 * Same item and same document. Without a document number, the date decides.
 * @param {Finding} finding
 * @param {RegisteredFinding} registered
 */
export function isRegistered(finding, registered) {
  if (!finding.item || finding.item !== registered.item) return false;
  const number = documentKey(finding.documentNumber);
  if (number !== documentKey(registered.documentNumber)) return false;
  return !!number || finding.documentDate === registered.documentDate;
}
