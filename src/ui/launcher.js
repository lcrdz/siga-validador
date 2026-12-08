// Launcher: one floating button on every SIGA page. Clicking it shows the
// actions (validate expenses, fiscal council report) stacked above it.
// Owns the Shadow DOM host where the panels are mounted too.
import { SIGA } from '../config.js';
import { esc } from '../infra/text.js';
import { STYLES } from './styles.js';
import { ICONS } from './icons.js';

/** Asks an instance of the extension already on the page (e.g. before an update) to leave. */
const TEARDOWN = 'siga-validador:teardown';

/**
 * @typedef {Object} LauncherAction
 * @property {string} id
 * @property {string} label
 * @property {string} icon  inline SVG
 * @property {() => void} onSelect
 */

/** @param {Document} [doc] */
export function createLauncher(doc = document) {
  let host, shadow, container, el;

  function mount() {
    doc.dispatchEvent(new CustomEvent(TEARDOWN));
    doc.getElementById(SIGA.HOST_ID)?.remove();

    host = doc.createElement('div');
    host.id = SIGA.HOST_ID;
    shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>${STYLES}</style>
      <div class="root">
        <div class="launcher">
          <div class="menu" id="sv-menu" role="menu" aria-label="Ferramentas do SIGA" hidden></div>
          <button class="fab" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="sv-menu" title="Ferramentas do SIGA">
            <span class="icon-open">${ICONS.tools}</span><span class="icon-close">${ICONS.close}</span><span>Ferramentas</span>
          </button>
        </div>
      </div>`;
    doc.documentElement.appendChild(host);

    container = shadow.querySelector('.root');
    el = {
      launcher: shadow.querySelector('.launcher'),
      menu: shadow.querySelector('.menu'),
      fab: shadow.querySelector('.fab'),
    };

    el.fab.addEventListener('click', toggle);
    el.launcher.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isExpanded()) {
        collapse();
        el.fab.focus();
      }
    });
    doc.addEventListener('click', onClickOutside, true);
    doc.addEventListener(TEARDOWN, teardown, { once: true });
  }

  function teardown() {
    doc.removeEventListener('click', onClickOutside, true);
    host?.remove();
  }

  /** @param {MouseEvent} e */
  function onClickOutside(e) {
    if (isExpanded() && !e.composedPath().includes(el.launcher)) collapse();
  }

  /** @param {LauncherAction} action */
  function addAction({ id, label, icon, onSelect }) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'fab-action';
    button.dataset.action = id;
    button.setAttribute('role', 'menuitem');
    button.innerHTML = `${icon}<span>${esc(label)}</span>`;
    button.addEventListener('click', () => {
      collapse();
      onSelect();
    });
    // The first action stays closest to the button.
    el.menu.prepend(button);
  }

  const isExpanded = () => !el.menu.hidden;

  function expand() {
    show();
    el.menu.hidden = false;
    el.fab.setAttribute('aria-expanded', 'true');
    el.menu.querySelector('.fab-action:last-child')?.focus();
  }

  function collapse() {
    el.menu.hidden = true;
    el.fab.setAttribute('aria-expanded', 'false');
  }

  function toggle() {
    if (isExpanded()) collapse();
    else expand();
  }

  // While a panel is open the launcher steps aside.
  function hide() {
    collapse();
    el.launcher.hidden = true;
  }

  function show() {
    el.launcher.hidden = false;
  }

  return {
    mount,
    addAction,
    expand,
    collapse,
    hide,
    show,
    isExpanded,
    /** Element inside the Shadow DOM where the panels are mounted. */
    get container() {
      return container;
    },
  };
}

/** @typedef {ReturnType<typeof createLauncher>} Launcher */
