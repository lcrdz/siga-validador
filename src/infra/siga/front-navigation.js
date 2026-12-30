// @ts-check
// Changes the screen of siga-front without reloading it. A reload inside SIGA's
// iframe loses the login: on startup the app replaces the token it received
// from SIGA with a cookie that does not exist there.

/**
 * The Angular router follows the address on "popstate", as in the Back button.
 * @param {string} path
 * @param {Window} [win]
 */
export function navigateInApp(path, win = window) {
  win.history.pushState(null, '', path);
  win.dispatchEvent(new PopStateEvent('popstate', { state: null }));
}
