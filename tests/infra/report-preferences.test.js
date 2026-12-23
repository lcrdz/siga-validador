import { describe, it, expect } from 'vitest';
import { createReportPreferences } from '../../src/infra/storage/report-preferences.js';
import { currentUser, headerName, tokenClaims } from '../../src/infra/siga/user.js';
import { DEFAULT_MESSAGE } from '../../src/domain/whatsapp.js';
import { fakeChrome } from '../helpers/fakes.js';

const jwt = (claims) =>
  `h.${btoa(JSON.stringify(claims)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.s`;

describe('report preferences', () => {
  it('starts empty: no prayer house comes pre-selected', async () => {
    const chrome = fakeChrome();
    const prefs = createReportPreferences({ userKey: () => 'id:1', area: () => chrome.storage.local });
    expect(await prefs.load()).toEqual({ establishments: [], phones: {}, message: DEFAULT_MESSAGE });
  });

  it('keeps each user apart and saves only what changed', async () => {
    const chrome = fakeChrome();
    const area = () => chrome.storage.local;
    const luiz = createReportPreferences({ userKey: () => 'id:1', area });
    const maria = createReportPreferences({ userKey: () => 'id:2', area });
    await luiz.save({ establishments: [248653, 248642] });
    await luiz.save({ phones: { 248653: '5511912345678' } });
    await luiz.save({ message: 'Oi {casa}' });
    expect(await luiz.load()).toEqual({
      establishments: [248653, 248642],
      phones: { 248653: '5511912345678' },
      message: 'Oi {casa}',
    });
    expect((await maria.load()).establishments).toEqual([]);
    expect([...chrome._local.keys()]).toEqual(['fiscalReport:id:1']);
  });

  it('only stores a message the user wrote, so the standard one can change', async () => {
    const chrome = fakeChrome();
    const prefs = createReportPreferences({ userKey: () => 'id:1', area: () => chrome.storage.local });
    await prefs.save({ establishments: [1] });
    expect(chrome._local.get('fiscalReport:id:1').message).toBe('');
    expect((await prefs.load()).message).toBe(DEFAULT_MESSAGE);

    // Saved by 0.3.0 together with the prayer houses.
    chrome._local.set('fiscalReport:id:1', {
      establishments: [1],
      phones: {},
      message:
        'Olá! Segue o relatório da verificação do Conselho Fiscal da casa de oração {casa}, competência {competencia}.',
    });
    expect((await prefs.load()).message).toBe(DEFAULT_MESSAGE);

    await prefs.save({ message: 'Minha mensagem {casa}' });
    expect((await prefs.load()).message).toBe('Minha mensagem {casa}');
  });

  it('falls back to empty preferences without storage', async () => {
    const prefs = createReportPreferences({
      userKey: () => 'x',
      area: () => {
        throw new Error('no storage');
      },
    });
    expect((await prefs.load()).establishments).toEqual([]);
    await expect(prefs.save({ establishments: [1] })).resolves.toBeUndefined();
  });
});

describe('SIGA user', () => {
  it('reads the user from the API token', () => {
    expect(tokenClaims(jwt({ sub: '42', name: 'Luiz' }))).toEqual({ sub: '42', name: 'Luiz' });
    expect(tokenClaims('not-a-jwt')).toBeNull();
    const storage = () => ({ getItem: () => jwt({ codigoUsuario: 1234, nome: 'LUIZ CARLOS' }) });
    expect(currentUser({ storage, doc: document })).toEqual({ key: 'id:1234', name: 'LUIZ CARLOS' });
  });

  it('falls back to the name in the header', () => {
    document.body.innerHTML = '<div>Bem-vindo, LUIZ CARLOS CARDOSO DE LIMA Sair</div>';
    expect(headerName(document)).toBe('LUIZ CARLOS CARDOSO DE LIMA');
    const storage = () => ({ getItem: () => null });
    expect(currentUser({ storage, doc: document })).toEqual({
      key: 'name:luiz carlos cardoso de lima',
      name: 'LUIZ CARLOS CARDOSO DE LIMA',
    });
    document.body.innerHTML = '';
    expect(currentUser({ storage, doc: document })).toEqual({ key: 'default', name: '' });
  });
});
