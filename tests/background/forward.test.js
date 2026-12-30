// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { forwardToPage } from '../../src/background/forward.js';

const sender = { tab: { id: 5 }, origin: 'https://siga-front.congregacao.org.br' };
let sendMessage;
beforeEach(() => {
  sendMessage = vi.fn(async () => ({ ok: true }));
  vi.stubGlobal('chrome', { tabs: { sendMessage } });
});
afterEach(() => vi.unstubAllGlobals());

describe('forwardToPage', () => {
  it('reaches the SIGA page of the same tab, waiting for its script', async () => {
    sendMessage.mockRejectedValueOnce(new Error('Could not establish connection. Receiving end does not exist.'));
    expect(await forwardToPage({ a: 1 }, sender, { waitMs: 0 })).toEqual({ ok: true });
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage).toHaveBeenLastCalledWith(5, { a: 1 }, { frameId: 0 });
  });

  it('does not repeat after any other failure, nor accept other origins', async () => {
    sendMessage.mockRejectedValueOnce(new Error('The message port closed before a response was received.'));
    await expect(forwardToPage({}, sender, { waitMs: 0 })).rejects.toThrow(/port closed/);
    expect(sendMessage).toHaveBeenCalledOnce();
    await expect(forwardToPage({}, { ...sender, origin: 'https://example.com' })).rejects.toThrow(/fora da tela/);
    expect(sendMessage).toHaveBeenCalledOnce();
  });
});
