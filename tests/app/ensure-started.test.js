// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { ensureStarted } from '../../src/app/ensure-started.js';

const HOUSE = 'BR 21-1656 - JARDIM JAÚ';
const TODAY = new Date(2026, 11, 30, 19, 31);
const request = { code: 77, establishment: HOUSE, competence: '12/2026' };

function siga({ works = true, ...initial }) {
  const v = { code: 77, status: 1, date: '2026-12-30T00:00:00', establishmentName: HOUSE, ...initial };
  return {
    getVerification: vi.fn(async () => ({ ...v })),
    startVerification: vi.fn(async () => {
      if (works) v.status = 2;
    }),
  };
}

describe('ensureStarted', () => {
  it('starts a pending verification with its own date', async () => {
    const api = siga({});
    expect(await ensureStarted({ api, request, today: TODAY })).toBe('30/12/2026');
    expect(api.startVerification).toHaveBeenCalledExactlyOnceWith(77, '2026-12-30T00:00:00');
  });

  it.each([
    ['no date', ''],
    ['a date from before the competence', '2026-11-30T00:00:00'],
  ])('uses today when it has %s', async (_name, date) => {
    const api = siga({ date });
    expect(await ensureStarted({ api, request, today: TODAY })).toBe('30/12/2026');
    expect(api.startVerification).toHaveBeenCalledExactlyOnceWith(77, '2026-12-30');
  });

  it('does not start a competence that has not begun', async () => {
    const api = siga({ date: '' });
    const january = { ...request, competence: '01/2027' };
    await expect(ensureStarted({ api, request: january, today: TODAY })).rejects.toThrow(/ainda não começou/);
    expect(api.startVerification).not.toHaveBeenCalled();
  });

  it('leaves one in progress as it is', async () => {
    const api = siga({ status: 2 });
    expect(await ensureStarted({ api, request, today: TODAY })).toBeNull();
    expect(api.startVerification).not.toHaveBeenCalled();
  });

  it.each([
    ['finished', { status: 3 }, /finalizada/],
    ['unknown situation', { status: '' }, /Não reconheci/],
    ['another prayer house', { establishmentName: 'BR 21-0098 - PENHA' }, /não é de/],
  ])('changes nothing: %s', async (_name, initial, message) => {
    const api = siga(initial);
    await expect(ensureStarted({ api, request, today: TODAY })).rejects.toThrow(message);
    expect(api.startVerification).not.toHaveBeenCalled();
  });

  it('checks that SIGA really changed it', async () => {
    await expect(ensureStarted({ api: siga({ works: false }), request, today: TODAY })).rejects.toThrow(/não passou/);
  });
});
