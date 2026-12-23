// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_MESSAGE,
  formatPhone,
  normalizePhone,
  renderMessage,
  titleCase,
  whatsappLink,
} from '../../src/domain/whatsapp.js';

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

  it('writes the prayer house name without capitals', () => {
    expect(titleCase('VILA CÍSPER')).toBe('Vila Císper');
    expect(titleCase('JARDIM KERALUX - ERMELINO MATARAZZO')).toBe('Jardim Keralux - Ermelino Matarazzo');
    expect(titleCase('VILA DOS REMÉDIOS II')).toBe('Vila dos Remédios II');
    expect(titleCase('PARQUE DO CARMO E JARDIM DA SAÚDE')).toBe('Parque do Carmo e Jardim da Saúde');
    expect(titleCase('DE VILLA')).toBe('De Villa');
    expect(titleCase('')).toBe('');
  });

  it('fills in the message', () => {
    const values = { casa: 'VILA CÍSPER', competencia: '10/2026', codigo: 'BR 21-0256' };
    expect(renderMessage('Relatório {casa} ({codigo}) — {competencia}', values)).toBe(
      'Relatório VILA CÍSPER (BR 21-0256) — 10/2026',
    );
    expect(renderMessage('', values)).toBe(renderMessage(DEFAULT_MESSAGE, values));
    const standard = renderMessage(DEFAULT_MESSAGE, values);
    expect(standard.startsWith('A paz de Deus!\n\nEncaminho')).toBe(true);
    expect(standard).toContain(
      'relatório de verificações da casa de oração: VILA CÍSPER referente à competência 10/2026',
    );
    expect(standard.endsWith('Desde já, agradeço pela atenção e colaboração.')).toBe(true);
  });

  it('builds the official link with the message written', () => {
    expect(whatsappLink('5511912345678', 'A paz de Deus!\n\nSegue o relatório & mais')).toBe(
      'https://wa.me/5511912345678?text=A%20paz%20de%20Deus!%0A%0ASegue%20o%20relat%C3%B3rio%20%26%20mais',
    );
  });
});
