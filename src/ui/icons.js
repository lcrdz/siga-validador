// Icons (inline SVG, stroke inherits the text color).
const svg = (body) =>
  `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = Object.freeze({
  chevron: svg('<path d="M4.5 6.5 8 10l3.5-3.5"/>'),
  check: svg('<path d="M3 8.5l3.2 3L13 4.5"/>'),
  invoice: svg('<path d="M4 1.8h5.2L12 4.6v9.6H4z"/><path d="M9 1.8v3h3M6 8h4M6 10.5h4"/>'),
  external: svg('<path d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M12 9.5v4H2.5V4h4"/>'),
  siga: svg('<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M5 6h6M5 8.5h6M5 11h3.5"/>'),
  report: svg('<path d="M3.5 1.8h6L12.5 4.8v9.4h-9z"/><path d="M9.3 1.8v3.2h3.2M5.8 8.2h4.4M5.8 10.7h4.4"/>'),
  findings: svg('<path d="M3.5 14.2V2M3.5 2.8h8.6l-1.9 2.9 1.9 2.9H3.5"/>'),
  inspections: svg('<path d="M3 3.2h10v11H3zM6 1.8h4v2.6H6z"/><path d="M5.6 9.4l1.7 1.7 3.2-3.6"/>'),
  tools: svg(
    '<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>',
  ),
  close: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
  minimize: svg('<path d="M3.5 12h9"/>'),
  expand: svg('<path d="M3.5 9.5V12.5H6.5M12.5 6.5V3.5H9.5M3.5 12.5 7 9M12.5 3.5 9 7"/>'),
  chat: svg('<path d="M2.5 7.6a5.5 5.3 0 1 1 2.6 4.5L2.5 13l.8-2.4a5.2 5.2 0 0 1-.8-3z"/>'),
  edit: svg('<path d="M10.5 2.8l2.7 2.7L6 12.7H3.3V10z"/>'),
  download: svg('<path d="M8 2.5v8M4.8 7.5 8 10.7l3.2-3.2M3 13.5h10"/>'),
  config: svg(
    '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>',
  ),
});
