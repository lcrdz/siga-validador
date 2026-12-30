// @ts-check
// Helpers to operate the ng-select fields of siga-front the way a person would.

/** @param {number} ms */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** @param {Element | null | undefined} el */
export const label = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();

/**
 * @param {{ timeoutMs: number, pollMs: number }} options
 */
export function createWaitFor({ timeoutMs, pollMs }) {
  /**
   * @template T
   * @param {() => T} read
   * @param {number} [limit]
   * @returns {Promise<T | null>} null on timeout
   */
  return async function waitFor(read, limit = timeoutMs) {
    const end = Date.now() + limit;
    for (;;) {
      const value = read();
      if (value) return value;
      if (Date.now() >= end) return null;
      await sleep(pollMs);
    }
  };
}

/** @param {Element | null | undefined} select */
export const selectedLabel = (select) => label(select?.querySelector('.ng-value-label'));

/** @param {Element} select @param {string} selector */
const press = (select, selector) =>
  select.querySelector(selector)?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

/**
 * Picks an option.
 * @param {Element | null | undefined} select
 * @param {(text: string) => boolean} matches
 * @param {{ doc: Document, waitFor: ReturnType<typeof createWaitFor> }} context
 * @returns {Promise<boolean>}
 */
export async function chooseOption(select, matches, { doc, waitFor }) {
  if (!select) return false;
  if (!doc.querySelector('ng-dropdown-panel')) press(select, '.ng-select-container');
  const option = await waitFor(
    () =>
      /** @type {HTMLElement | undefined} */ (
        [...doc.querySelectorAll('ng-dropdown-panel .ng-option')].find((o) => matches(label(o)))
      ),
  );
  if (!option) {
    press(select, '.ng-arrow-wrapper'); // closes the list
    return false;
  }
  option.click();
  return !!(await waitFor(() => matches(selectedLabel(select)), 2000));
}

/** Back to "* Todos *". @param {Element | null | undefined} select */
export function clearSelect(select) {
  if (select && selectedLabel(select)) press(select, '.ng-clear-wrapper');
}
