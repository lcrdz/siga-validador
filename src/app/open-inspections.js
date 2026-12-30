// @ts-check
// Use case (inside siga-front): on the inspections screen, searches the prayer
// house the user clicked in the panel. Without a recent request does nothing.
import { INSPECTIONS } from '../config.js';

/**
 * @param {Object} deps
 * @param {string} deps.path
 * @param {Pick<import('../infra/storage/inspection-link.js').InspectionLinkStorage, 'take' | 'answer'>} deps.links
 * @param {(request: { establishment: string, competence: string }) => Promise<boolean>} deps.applyFilter
 * @param {() => number} [deps.now]
 * @returns {Promise<boolean>}
 */
export async function openInspections({ path, links, applyFilter, now = Date.now }) {
  if (!INSPECTIONS.LIST_ROUTE.test(path)) return false;
  const link = await links.take();
  if (!link || now() - link.at > INSPECTIONS.LINK_MAX_AGE_MS) return false;
  const ok = await applyFilter(link).catch(() => false);
  await links.answer(link, ok);
  return ok;
}
