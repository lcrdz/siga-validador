// @ts-check
// Extension constants: URLs, query pacing and cache lifetime.

export const SIGA = Object.freeze({
  EXPENSES_PAGE: 'https://siga.congregacao.org.br/TES/TES00801.aspx?f_inicio=S',
  /** Page where the panel is mounted (Tesouraria › Despesa › Consulta). */
  EXPENSES_ROUTE: /\/TES\/TES00801\.aspx$/i,
  /** Origin of expense attachments in SIGA's GED. */
  ATTACHMENT_ORIGIN: 'TES.Despesa',
  /** How long to wait for the bridge (bridge.js) before reading the visible table. */
  BRIDGE_TIMEOUT_MS: 2000,
  /** Pages where the content script runs (also used to inject it into tabs already open). */
  MATCH: 'https://siga.congregacao.org.br/*',
  /** Element that hosts the extension UI (Shadow DOM). */
  HOST_ID: 'siga-validador',
  /** sessionStorage flag: open the validator after navigating to the expenses page. */
  OPEN_VALIDATOR_KEY: 'siga-validador:open-validator',
});

export const SIGA_API = Object.freeze({
  /** localStorage key where SIGA keeps the API token (shared with siga-front). */
  TOKEN_KEY: 'ccbsiga-token-api',
});

export const INSPECTIONS = Object.freeze({
  /** SIGA API used by the "Manut Preventiva › Inspeção" screen (siga-front). */
  API_URL: 'https://siga-api.congregacao.org.br/api/mnt/mnt002/',
  /** A month has about 5 to 7 inspections per prayer house. */
  PAGE_SIZE: 100,
  /** SIGA page that opens siga-front on the inspections. */
  PAGE: 'https://siga.congregacao.org.br/SIS/Programa.aspx?programa=MNT00201&f_inicio=S',
  /** Query of the page above. */
  PAGE_QUERY: /[?&]programa=MNT00201(&|$)/i,
  /** How long to wait for siga-front to show a prayer house. */
  SHOW_TIMEOUT_MS: 40000,
  /** siga-front: the inspections screen. */
  LIST_ROUTE: /^\/mnt\/mnt002\/mnt00201\/?$/i,
  /** A request to open a prayer house older than this is ignored. */
  LINK_MAX_AGE_MS: 2 * 60 * 1000,
  /** sessionStorage: brings the panel back after going to the inspections screen. */
  RESUME_KEY: 'siga-validador:inspections',
});

export const FISCAL_REPORT = Object.freeze({
  /** SIGA API used by the "Verificação Conselho Fiscal" screen (siga-front). */
  API_URL: 'https://siga-api.congregacao.org.br/api/ver/ver002/',
  /** Page that generates the PDF of "Visualizar - Verificação › Imprimir › PDF". */
  REPORT_PATH: '/ver/VER00207.aspx',
  /** Verifications per page when listing (one per prayer house is the usual). */
  PAGE_SIZE: 50,
});

export const FINDINGS = Object.freeze({
  /** SIGA page that opens siga-front (with a fresh login) on the verification list. */
  VERIFICATIONS_PAGE: 'https://siga.congregacao.org.br/SIS/Programa.aspx?programa=VER00201&f_inicio=S',
  /** Path of the page above. */
  VERIFICATIONS_ROUTE: /\/SIS\/Programa\.aspx$/i,
  /** siga-front: verification list and the findings of one verification. */
  LIST_ROUTE: /^\/ver\/ver002\/ver00201\/?$/i,
  FORM_ROUTE: /^\/ver\/ver002\/ver00203\/(\d+)\/?$/i,
  LIST_PATH: '/ver/ver002/ver00201',
  /** @param {number} code */
  formPath: (code) => `/ver/ver002/ver00203/${code}?visualizacao=false`,
  /** Origin of siga-front. */
  FRONT_ORIGIN: 'https://siga-front.congregacao.org.br',
  /** A request to open a verification older than this is ignored. */
  GO_TO_MAX_AGE_MS: 2 * 60 * 1000,
  /** Element that hosts the helper card inside siga-front (Shadow DOM). */
  HOST_ID: 'siga-validador-apontamentos',
});

export const VALIDATION = Object.freeze({
  /** Entries validated at the same time (SEFAZ queries still go one at a time). */
  CONCURRENCY: 4,
});

export const SEFAZ = Object.freeze({
  /** SEFAZ query URLs (go through the queue and block detection). */
  URLS: [/^https:\/\/www\.nfce\.fazenda\.sp\.gov\.br\//i],
  /** Minimum interval between queries, plus random jitter. */
  INTERVAL_MS: 1500,
  JITTER_MS: 700,
  /** Pause after the firewall blocks. */
  BLOCK_PAUSE_MS: 15 * 60 * 1000,
  /** An authorized NFC-e never changes: the result is cached by access key. */
  CACHE_TTL_MS: 60 * 24 * 60 * 60 * 1000,
});

/** URLs the service worker agrees to fetch for the content script. */
export const ALLOWED_URLS = Object.freeze([...SEFAZ.URLS, /^https:\/\/[a-z0-9-]+\.blob\.core\.windows\.net\//i]);

/** Headers the service worker forwards (used by the SIGA viewer on Azure Blob). */
export const ALLOWED_HEADERS = Object.freeze(new Set(['authorization', 'x-ms-date', 'x-ms-version']));
