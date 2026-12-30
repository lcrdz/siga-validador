// @ts-check
// Requests to the SIGA API with the token SIGA itself keeps in localStorage.
import { SIGA_API } from '../../config.js';
import { SigaApiSessionError } from '../../domain/errors.js';

/**
 * @param {Object} deps
 * @param {string} deps.baseUrl
 * @param {typeof fetch} [deps.fetch]
 * @param {() => Pick<Storage, 'getItem'>} [deps.storage]  SIGA page localStorage
 */
export function createSigaApiClient({
  baseUrl,
  fetch: request = (...a) => globalThis.fetch(...a),
  storage = () => globalThis.localStorage,
}) {
  /** @param {string} path @param {RequestInit} [options] */
  async function send(path, options = {}) {
    const token = storage().getItem(SIGA_API.TOKEN_KEY);
    if (!token) throw new SigaApiSessionError();
    const response = await request(baseUrl + path, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, ...options.headers },
    });
    if (response.status === 401 || response.status === 403) throw new SigaApiSessionError();
    if (!response.ok)
      throw new Error(
        `O SIGA respondeu ${response.status} ao ${options.method ? 'alterar' : 'consultar'} ${path.split('?')[0]}.`,
      );
    return response;
  }

  return {
    /** @param {string} path @returns {Promise<any>} */
    get: async (path) => (await send(path)).json(),
    /** Changes data in SIGA. @param {string} path @param {unknown} body @returns {Promise<void>} */
    put: async (path, body) => {
      await send(path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    },
  };
}
