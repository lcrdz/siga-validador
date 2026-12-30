// @ts-check
// Fills the filter of "Manut Preventiva › Inspeção" (siga-front, MNT00201) with
// a prayer house and a competence. It only searches: nothing is changed in SIGA.
import { establishmentId } from '../../domain/fiscal-report.js';
import { isWeekly } from '../../domain/inspections.js';
import { chooseOption, clearSelect, createWaitFor, label, selectedLabel } from './ng-select.js';

/**
 * @param {Object} [deps]
 * @param {Document} [deps.doc]
 * @param {number} [deps.timeoutMs]
 * @param {number} [deps.pollMs]
 */
export function createInspectionFilter({ doc = document, timeoutMs = 20000, pollMs = 150 } = {}) {
  const waitFor = createWaitFor({ timeoutMs, pollMs });
  const modal = () => doc.querySelector('ngb-modal-window');
  /** @param {ParentNode | null} root @param {RegExp} text */
  const button = (root, text) => [...(root?.querySelectorAll('button') ?? [])].find((b) => text.test(label(b)));

  /** The table lists this prayer house only, with nothing but weekly inspections. @param {string} id */
  const listed = (id) => {
    const text = label(doc.querySelector('app-mnt00201 app-tabela'));
    const houses = new Set(text.match(/BR \d{2}-\d{4}/gi) ?? []);
    return !modal() && houses.size === 1 && houses.has(id) && !/mensal/i.test(text);
  };

  /**
   * On failure the filter stays open, for the user to complete it.
   * @param {{ establishment: string, competence: string }} request
   * @returns {Promise<boolean>} true when the table shows the prayer house
   */
  return async function apply({ establishment, competence }) {
    const open = await waitFor(() => button(doc.querySelector('app-mnt00201'), /^filtros/i));
    if (!open) return false;
    if (!modal()) open.click();
    const dialog = await waitFor(modal);
    if (!dialog) return false;
    /** @param {string} name */
    const field = (name) => dialog.querySelector(`ng-select[name="${name}"]`);
    /** @param {string} name @param {(text: string) => boolean} matches */
    const choose = async (name, matches) =>
      matches(selectedLabel(field(name))) || (await chooseOption(field(name), matches, { doc, waitFor }));

    const id = establishmentId(establishment);
    const filled =
      (await choose('estabelecimento', (text) => !!id && establishmentId(text) === id)) &&
      (await choose('tipoChecklist', (text) => isWeekly({ type: text }))) &&
      (await choose('codigoCompetencia', (text) => text === competence));
    if (!filled) return false;
    clearSelect(field('status'));

    const search = button(dialog, /^consultar$/i);
    if (!search) return false;
    search.click();
    return !!(await waitFor(() => listed(id)));
  };
}
