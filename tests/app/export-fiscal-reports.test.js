// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { exportFiscalReports } from '../../src/app/export-fiscal-reports.js';

const competence = { code: 'g10', label: '10/2026', year: 2026, month: 10 };
const house = (code, name) => ({ code, name, type: 5 });
const verification = (code, establishmentCode, establishmentName) => ({
  code,
  typeName: 'CF',
  establishmentCode,
  establishmentName,
  date: '2026-11-07T00:00:00',
  status: 3,
});

describe('exportFiscalReports', () => {
  it('saves one PDF per prayer house in the competence folder and reports progress', async () => {
    const names = { 1: 'BR 21-0256 - VILA CÍSPER', 2: 'BR 21-0700 - VILA SÍLVIA', 3: 'BR 21-0019 - JARDIM VERÔNIA' };
    const api = {
      listVerifications: vi.fn(async (code) => {
        if (code === 2) return [];
        if (code === 3) return [verification(31, 3, names[3]), verification(32, 3, names[3])];
        return [verification(11, 1, names[1])];
      }),
      getVerification: vi.fn(async (code) => verification(code, Math.floor(code / 10), names[Math.floor(code / 10)])),
      fetchReport: vi.fn(async (v) => new Uint8Array([v.code])),
    };
    const save = vi.fn(async () => {});
    const progress = [];

    const summary = await exportFiscalReports({
      api,
      save,
      competence,
      establishments: [house(1, names[1]), house(2, names[2]), house(3, names[3])],
      onProgress: (p) => progress.push(`${p.code}:${p.status}`),
    });

    expect(api.listVerifications).toHaveBeenCalledWith(1, 'g10');
    expect(save.mock.calls.map((c) => c[1])).toEqual([
      'Conselho Fiscal 10-2026/VILA CÍSPER.pdf',
      'Conselho Fiscal 10-2026/JARDIM VERÔNIA - 31.pdf',
      'Conselho Fiscal 10-2026/JARDIM VERÔNIA - 32.pdf',
    ]);
    expect(save.mock.calls[0][0]).toEqual(new Uint8Array([11]));
    expect(summary).toEqual({ folder: 'Conselho Fiscal 10-2026', ok: 2, none: 1, error: 0, files: 3 });
    expect(progress).toEqual([
      '1:searching',
      '1:downloading',
      '1:ok',
      '2:searching',
      '2:none',
      '3:searching',
      '3:downloading',
      '3:downloading',
      '3:ok',
    ]);
  });

  it('keeps going when one prayer house fails', async () => {
    const api = {
      listVerifications: vi.fn(async (code) => [verification(code * 10, code, `BR 21-000${code} - CASA ${code}`)]),
      getVerification: vi.fn(async (code) =>
        verification(code, code / 10, `BR 21-000${code / 10} - CASA ${code / 10}`),
      ),
      fetchReport: vi.fn(async (v) => {
        if (v.code === 10) throw new Error('A sessão do SIGA expirou.');
        return new Uint8Array([1]);
      }),
    };
    const save = vi.fn(async () => {});
    const errors = [];
    const summary = await exportFiscalReports({
      api,
      save,
      competence,
      establishments: [house(1, 'BR 21-0001 - CASA 1'), house(2, 'BR 21-0002 - CASA 2')],
      onProgress: (p) => p.status === 'error' && errors.push(p.message),
    });
    expect(errors).toEqual(['A sessão do SIGA expirou.']);
    expect(save).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({ ok: 1, error: 1, files: 1 });
  });
});
