// @ts-check
// WhatsApp: phone numbers and the message that goes with each report.

export const DEFAULT_MESSAGE = `A paz de Deus!

Encaminho, para conhecimento, o relatório de verificações da casa de oração: {casa} referente à competência {competencia}, elaborado pelo Conselho Fiscal.

Peço, por gentileza, que verifique os apontamentos constantes no relatório e dê ciência do seu conteúdo ao respectivo Diácono da Casa de Oração.

Desde já, agradeço pela atenção e colaboração.`;

/** Placeholders accepted in the message. */
export const MESSAGE_FIELDS = Object.freeze(['{casa}', '{competencia}', '{codigo}']);

/**
 * Digits with the country code. Numbers typed without it (DDD + number) are
 * Brazilian and get 55; with "+" or "00" in front they are kept as they are.
 * "(11) 91234-5678" → "5511912345678". Returns '' when it can't be a phone.
 * @param {string} input
 */
export function normalizePhone(input) {
  const raw = String(input ?? '').trim();
  let digits = raw.replace(/\D/g, '');
  // "+" or "00" in front: the country code is already there.
  const international = raw.startsWith('+') || digits.startsWith('00');
  digits = digits.replace(/^0+/, '');
  if (!international && (digits.length === 10 || digits.length === 11)) digits = `55${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : '';
}

/** "5511912345678" → "+55 (11) 91234-5678" @param {string} phone */
export function formatPhone(phone) {
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(phone);
  return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : phone ? `+${phone}` : '';
}

/** Connecting words kept in lower case inside names. */
const PARTICLES = new Set(['a', 'as', 'o', 'os', 'e', 'de', 'da', 'das', 'do', 'dos', 'em', 'na', 'nas', 'no', 'nos']);
const ROMAN = /^(i{1,3}|iv|v|vi{0,3}|ix|x{1,3})$/;

/**
 * Name as it is written, not in capitals: "JARDIM KERALUX - ERMELINO
 * MATARAZZO" → "Jardim Keralux - Ermelino Matarazzo", "VILA DOS REMÉDIOS II"
 * → "Vila dos Remédios II".
 * @param {string} name
 */
export function titleCase(name) {
  let first = true;
  return String(name ?? '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[\p{L}\p{N}]+/gu, (word) => {
      const isFirst = first;
      first = false;
      if (ROMAN.test(word)) return word.toLocaleUpperCase('pt-BR');
      if (!isFirst && PARTICLES.has(word)) return word;
      return word.charAt(0).toLocaleUpperCase('pt-BR') + word.slice(1);
    });
}

/**
 * @param {string} template
 * @param {{ casa: string, competencia: string, codigo: string }} values
 */
export function renderMessage(template, values) {
  return (template || DEFAULT_MESSAGE)
    .replace(/\{(casa|competencia|codigo)\}/g, (_, /** @type {keyof typeof values} */ k) => values[k] ?? '')
    .trim();
}

/**
 * Official WhatsApp link: opens the chat with the message already written
 * (the app or WhatsApp Web asks before sending anything).
 * @param {string} phone
 * @param {string} text
 */
export const whatsappLink = (phone, text) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
