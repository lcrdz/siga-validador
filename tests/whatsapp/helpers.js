export const normalizeText = (s) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();
