// Notice at the top of WhatsApp Web while the reports are being sent
// (Shadow DOM, so WhatsApp's CSS does not touch it).
import { esc } from '../infra/text.js';

const STYLES = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .bar {
    position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 2147483000;
    display: flex; align-items: center; gap: 12px; max-width: min(720px, calc(100vw - 24px));
    padding: 10px 12px 10px 16px; border-radius: 10px; border: 1px solid #e1e5eb;
    background: #fff; color: #2b3440; box-shadow: 0 8px 28px rgba(0,0,0,.22);
    font: 13px/1.4 "Open Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  .text { flex: 1; min-width: 0; }
  .title { font-weight: 700; }
  .detail { color: #6b7684; }
  .bar.error .detail { color: #c23b32; }
  .bar.warn .detail { color: #a86a00; }
  .bar.ok .detail { color: #1b8a4e; }
  .actions { display: flex; gap: 6px; flex: none; }
  button { font: inherit; font-weight: 600; cursor: pointer; border-radius: 6px; padding: 5px 10px; border: 1px solid #e1e5eb; background: #fff; color: #2b3440; }
  button.primary { border-color: #428bca; background: #428bca; color: #fff; }
  @media (prefers-color-scheme: dark) {
    .bar { background: #1c2128; color: #e6eaef; border-color: #353e49; }
    .detail { color: #9aa6b4; }
    button { background: #1c2128; color: #e6eaef; border-color: #353e49; }
    button.primary { background: #5b9be0; border-color: #5b9be0; color: #fff; }
  }
`;

/**
 * @typedef {Object} BannerAction
 * @property {string} label
 * @property {() => void} onClick
 * @property {boolean} [primary]
 */

/** @param {Document} [doc] */
export function createBanner(doc = document) {
  let shadow;

  function ensure() {
    if (shadow) return;
    const host = doc.createElement('div');
    host.id = 'siga-validador-whatsapp';
    shadow = host.attachShadow({ mode: 'open' });
    doc.documentElement.appendChild(host);
  }

  /**
   * @param {{ title: string, detail: string, tone?: 'info' | 'ok' | 'warn' | 'error', actions?: BannerAction[] }} content
   */
  function show({ title, detail, tone = 'info', actions = [] }) {
    ensure();
    shadow.innerHTML = `
      <style>${STYLES}</style>
      <div class="bar ${tone}" role="status">
        <div class="text"><div class="title">${esc(title)}</div><div class="detail">${esc(detail)}</div></div>
        <div class="actions">${actions
          .map(
            (a, i) =>
              `<button type="button" data-i="${i}" class="${a.primary ? 'primary' : ''}">${esc(a.label)}</button>`,
          )
          .join('')}</div>
      </div>`;
    shadow
      .querySelectorAll('button')
      .forEach((b) => b.addEventListener('click', () => actions[Number(b.dataset.i)].onClick()));
  }

  function remove() {
    doc.getElementById('siga-validador-whatsapp')?.remove();
    shadow = null;
  }

  return { show, remove };
}
