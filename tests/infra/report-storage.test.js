import { describe, it, expect, vi } from 'vitest';
import { createReportSelectionStorage } from '../../src/infra/storage/report-selection.js';
import { saveViaExtension } from '../../src/infra/downloads.js';
import { fakeChrome } from '../helpers/fakes.js';

describe('report selection storage', () => {
  it('starts with the four default prayer houses and remembers the choice', async () => {
    const chrome = fakeChrome();
    const storage = createReportSelectionStorage({ area: () => chrome.storage.local });
    expect(await storage.load()).toEqual([248653, 248642, 248628, 248643]);
    await storage.save([1, 2]);
    expect(await storage.load()).toEqual([1, 2]);
  });

  it('falls back to the defaults without storage', async () => {
    const storage = createReportSelectionStorage({
      area: () => {
        throw new Error('no storage');
      },
    });
    expect(await storage.load()).toHaveLength(4);
    await expect(storage.save([1])).resolves.toBeUndefined();
  });
});

describe('saveViaExtension', () => {
  it('sends the file in base64 to the service worker', async () => {
    const chrome = fakeChrome({ respond: () => ({ ok: true, payload: '1' }) });
    vi.stubGlobal('chrome', chrome);
    await saveViaExtension(new Uint8Array([37, 80, 68, 70]), 'Pasta/a.pdf');
    expect(chrome.runtime.sendMessage.mock.calls[0][0]).toEqual({
      type: 'download',
      filename: 'Pasta/a.pdf',
      mime: 'application/pdf',
      base64: 'JVBERg==',
    });
  });

  it('rejects with the service worker error', async () => {
    vi.stubGlobal('chrome', fakeChrome({ respond: () => ({ ok: false, error: 'Nome de arquivo não permitido' }) }));
    await expect(saveViaExtension(new Uint8Array([1]), '../a.pdf')).rejects.toThrow('Nome de arquivo não permitido');
  });
});
