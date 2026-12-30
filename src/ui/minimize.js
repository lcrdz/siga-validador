// Lets a side panel shrink to a small bar in the corner, so the SIGA page
// behind it can be read. Shared by every panel.
import { ICONS } from './icons.js';

/**
 * @param {HTMLElement} panel  `.panel` with a header (title and close button)
 */
export function makeMinimizable(panel) {
  const button = panel.ownerDocument.createElement('button');
  button.type = 'button';
  button.className = 'minimize';
  panel.querySelector('header .x').before(button);
  button.addEventListener('click', () => set(!isMinimized()));

  const isMinimized = () => panel.classList.contains('minimized');

  /** @param {boolean} minimized */
  function set(minimized) {
    panel.classList.toggle('minimized', minimized);
    button.innerHTML = minimized ? ICONS.expand : ICONS.minimize;
    button.title = minimized ? 'Expandir' : 'Minimizar';
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-expanded', String(!minimized));
  }
  set(false);
  return { set, isMinimized };
}
