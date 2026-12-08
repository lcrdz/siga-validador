// @ts-check
// Use case: downloads the fiscal council report (PDF) of each chosen prayer
// house for a competence, all in the same folder inside Downloads.
import { folderName, reportFileName } from '../domain/fiscal-report.js';

/** @typedef {import('../domain/fiscal-report.js').Competence} Competence */
/** @typedef {import('../domain/fiscal-report.js').Establishment} Establishment */
/** @typedef {import('../domain/fiscal-report.js').ReportStatus} ReportStatus */

/**
 * @typedef {Object} ReportProgress
 * @property {number} code      establishment code
 * @property {ReportStatus} status
 * @property {string[]} [files] saved files (relative to Downloads)
 * @property {string} [message]
 */

/**
 * @typedef {Object} SavedReport
 * @property {Establishment} establishment
 * @property {import('../domain/fiscal-report.js').Verification} verification
 */

/**
 * @typedef {Object} ReportSummary
 * @property {string} folder
 * @property {number} ok     prayer houses with every report saved
 * @property {number} none   prayer houses without a verification in the competence
 * @property {number} error
 * @property {number} files
 */

/**
 * @param {Object} params
 * @param {Pick<import('../infra/siga/verification-api.js').VerificationApi, 'listVerifications' | 'getVerification' | 'fetchReport'>} params.api
 * @param {(bytes: Uint8Array, filename: string, context: SavedReport) => Promise<void>} params.save
 * @param {Competence} params.competence
 * @param {Establishment[]} params.establishments
 * @param {(p: ReportProgress) => void} [params.onProgress]
 * @returns {Promise<ReportSummary>}
 */
export async function exportFiscalReports({ api, save, competence, establishments, onProgress = () => {} }) {
  const folder = folderName(competence);
  /** @type {ReportSummary} */
  const summary = { folder, ok: 0, none: 0, error: 0, files: 0 };

  for (const establishment of establishments) {
    const { code } = establishment;
    onProgress({ code, status: 'searching' });
    try {
      const found = await api.listVerifications(code, competence.code);
      if (!found.length) {
        summary.none += 1;
        onProgress({ code, status: 'none' });
        continue;
      }
      /** @type {string[]} */
      const files = [];
      for (const item of found) {
        onProgress({ code, status: 'downloading' });
        const verification = await api.getVerification(item.code);
        const bytes = await api.fetchReport(verification);
        const filename = `${folder}/${reportFileName(verification, { withCode: found.length > 1 })}`;
        await save(bytes, filename, { establishment, verification });
        files.push(filename);
      }
      summary.ok += 1;
      summary.files += files.length;
      onProgress({ code, status: 'ok', files });
    } catch (e) {
      summary.error += 1;
      onProgress({ code, status: 'error', message: String(/** @type {Error} */ (e)?.message || e) });
    }
  }
  return summary;
}
