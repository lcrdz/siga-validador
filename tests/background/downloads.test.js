// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { createDownloader, isSafeFilename } from '../../src/background/downloads.js';
import { injectIntoOpenTabs } from '../../src/background/inject.js';
import { downloadRequest } from '../../src/infra/messages.js';

describe('downloads', () => {
  it('saves the PDF in the subfolder of Downloads, replacing the previous one', async () => {
    const download = vi.fn(async () => 42);
    const save = createDownloader({ downloads: () => ({ download }) });
    const r = await save(downloadRequest('Conselho Fiscal 10-2026/VILA CÍSPER.pdf', 'JVBERi0='));
    expect(r).toEqual({ ok: true, payload: '42' });
    expect(download).toHaveBeenCalledWith({
      url: 'data:application/pdf;base64,JVBERi0=',
      filename: 'Conselho Fiscal 10-2026/VILA CÍSPER.pdf',
      conflictAction: 'overwrite',
      saveAs: false,
    });
  });

  it('only accepts PDF paths inside Downloads', async () => {
    expect(isSafeFilename('Pasta/arquivo.pdf')).toBe(true);
    for (const bad of ['', '/etc/x.pdf', '../x.pdf', 'a/../x.pdf', 'a\\x.pdf', 'a//x.pdf', 'x.exe']) {
      expect(isSafeFilename(bad), bad).toBe(false);
    }
    const download = vi.fn();
    const r = await createDownloader({ downloads: () => ({ download }) })(downloadRequest('../x.pdf', 'AA=='));
    expect(r.ok).toBe(false);
    expect(download).not.toHaveBeenCalled();
  });
});

describe('injectIntoOpenTabs', () => {
  it('puts the bridge and the content script into the SIGA tabs already open', async () => {
    const query = vi.fn(async () => [{ id: 1 }, { id: 2 }, {}]);
    const executeScript = vi.fn(async ({ target }) => {
      if (target.tabId === 2) throw new Error('discarded tab');
    });
    const n = await injectIntoOpenTabs({ tabs: () => ({ query }), scripting: () => ({ executeScript }) });
    expect(n).toBe(1);
    expect(query).toHaveBeenCalledWith({ url: 'https://siga.congregacao.org.br/*' });
    expect(executeScript.mock.calls.slice(0, 2).map((c) => c[0])).toEqual([
      { target: { tabId: 1 }, files: ['bridge.js'], world: 'MAIN' },
      { target: { tabId: 1 }, files: ['content.js'] },
    ]);
  });
});
