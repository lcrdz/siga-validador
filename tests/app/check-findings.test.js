// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { checkFindings } from '../../src/app/check-findings.js';
import { parseFindingsFile } from '../../src/domain/findings.js';
import { rawFile } from '../helpers/findings.js';

const batch = parseFindingsFile(JSON.stringify(rawFile()));
const makeApi = (extra = {}) => ({
  listCompetences: async () => [{ code: 'g11', label: '11/2026', year: 2026, month: 11 }],
  listEstablishments: async () => [{ code: 248653, name: 'BR 21-0256 - VILA CÍSPER', type: 5 }],
  listVerifications: vi.fn(async () => [{ code: 1033160 }]),
  listFindings: vi.fn(async () => [{ code: 1, item: '04.03', documentDate: '21/11/2026', documentNumber: '23662' }]),
  ...extra,
});

describe('checkFindings', () => {
  it('finds the verification and marks what is already in SIGA', async () => {
    const api = makeApi();
    const { batches, targets } = await checkFindings({ api, batches: [batch] });
    expect(api.listVerifications).toHaveBeenCalledWith(248653, 'g11');
    expect(targets[batch.id]).toEqual({ status: 'ready', verifications: [1033160] });
    expect(batches[0].findings.map((f) => f.status)).toEqual(['saved', 'pending']);
  });

  it('explains when there is no verification or the prayer house is unknown', async () => {
    const none = await checkFindings({ api: makeApi({ listVerifications: async () => [] }), batches: [batch] });
    expect(none.targets[batch.id]).toMatchObject({
      status: 'none',
      message: expect.stringMatching(/Nova Verificação/),
    });
    const unknown = await checkFindings({ api: makeApi({ listEstablishments: async () => [] }), batches: [batch] });
    expect(unknown.targets[batch.id].message).toMatch(/não encontrada/);
  });

  it('one prayer house failing does not stop the others', async () => {
    const other = { ...batch, id: 'x' };
    const listFindings = vi.fn().mockRejectedValueOnce(new Error('500')).mockResolvedValue([]);
    const { targets } = await checkFindings({ api: makeApi({ listFindings }), batches: [batch, other] });
    expect(targets[batch.id]).toMatchObject({ status: 'error', message: '500' });
    expect(targets.x.status).toBe('ready');
  });
});
