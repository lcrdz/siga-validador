// @ts-check
// Who is logged in to SIGA, to keep the preferences of each user apart.
import { FISCAL_REPORT } from '../../config.js';

const ID_CLAIMS = ['codigoUsuario', 'CodigoUsuario', 'idUsuario', 'nameid', 'sub', 'login', 'email', 'unique_name'];
const NAME_CLAIMS = ['nome', 'Nome', 'name', 'unique_name', 'given_name'];

/**
 * @typedef {Object} SigaUser
 * @property {string} key   stable identifier used in the storage key
 * @property {string} name  shown in the panel ("" when unknown)
 */

/**
 * Claims of a JWT (without validating it: it only tells the users apart).
 * @param {string | null} token
 * @returns {Record<string, unknown> | null}
 */
export function tokenClaims(token) {
  const part = token?.split('.')[1];
  if (!part) return null;
  try {
    const b64 = part
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(part.length / 4) * 4, '=');
    const json = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    const claims = JSON.parse(json);
    return claims && typeof claims === 'object' ? claims : null;
  } catch {
    return null;
  }
}

/** @param {Record<string, unknown> | null} claims @param {string[]} keys */
const firstClaim = (claims, keys) => {
  for (const k of keys) {
    const v = claims?.[k];
    if (typeof v === 'string' || typeof v === 'number') {
      const s = String(v).trim();
      if (s) return s;
    }
  }
  return '';
};

/**
 * Name in SIGA's header ("Bem-vindo, LUIZ CARLOS…").
 * @param {Document} doc
 */
export function headerName(doc) {
  const text = (doc.body?.innerText || doc.body?.textContent || '').replace(/\s+/g, ' ');
  return /Bem-vind[oa],?\s+([A-ZÀ-Ú][A-ZÀ-Ú .'-]{2,80}?)\s+Sair\b/.exec(text)?.[1].trim() ?? '';
}

/**
 * @param {Object} [deps]
 * @param {() => Pick<Storage, 'getItem'>} [deps.storage]
 * @param {Document} [deps.doc]
 * @returns {SigaUser}
 */
export function currentUser({ storage = () => globalThis.localStorage, doc = globalThis.document } = {}) {
  let claims = null;
  try {
    claims = tokenClaims(storage().getItem(FISCAL_REPORT.TOKEN_KEY));
  } catch {
    /* no localStorage */
  }
  const id = firstClaim(claims, ID_CLAIMS);
  const name = firstClaim(claims, NAME_CLAIMS) || headerName(doc);
  if (id) return { key: `id:${id.toLowerCase()}`, name };
  if (name) return { key: `name:${name.toLowerCase()}`, name };
  return { key: 'default', name: '' };
}
