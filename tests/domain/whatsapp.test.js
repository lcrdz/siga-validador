// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { DEFAULT_MESSAGE, chatUrl, formatPhone, normalizePhone, renderMessage } from '../../src/domain/whatsapp.js';

describe('whatsapp rules', () => {
  it('normalizes Brazilian numbers with the country code', () => {
    expect(normalizePhone('(11) 91234-5678')).toBe('5511912345678');
    expect(normalizePhone('11 3456-7890')).toBe('551134567890');
    expect(normalizePhone('+55 11 91234-5678')).toBe('5511912345678');
    expect(normalizePhone('011 91234-5678')).toBe('5511912345678'); // long-distance prefix 0
    expect(normalizePhone('0055 11 91234 5678')).toBe('5511912345678');
    expect(normalizePhone('+1 415 555 0100')).toBe('14155550100');
    expect(normalizePhone('1234')).toBe('');
    expect(normalizePhone('')).toBe('');
  });

  it('formats for display', () => {
    expect(formatPhone('5511912345678')).toBe('+55 (11) 91234-5678');
    expect(formatPhone('551134567890')).toBe('+55 (11) 3456-7890');
    expect(formatPhone('351912345678')).toBe('+351912345678');
    expect(formatPhone('')).toBe('');
  });

  it('fills in the message', () => {
    const values = { casa: 'VILA CÍSPER', competencia: '10/2026', codigo: 'BR 21-0256' };
    expect(renderMessage('Relatório {casa} ({codigo}) — {competencia}', values)).toBe(
      'Relatório VILA CÍSPER (BR 21-0256) — 10/2026',
    );
    expect(renderMessage('', values)).toBe(renderMessage(DEFAULT_MESSAGE, values));
    expect(renderMessage(DEFAULT_MESSAGE, values)).toContain('VILA CÍSPER, competência 10/2026');
  });

  it('opens the chat of the number in WhatsApp Web', () => {
    expect(chatUrl('5511912345678')).toBe('https://web.whatsapp.com/send?phone=5511912345678');
  });
});
