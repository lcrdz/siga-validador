import { describe, it, expect, vi } from 'vitest';
import { createScreenCapture } from '../../src/infra/screen-capture.js';

function setup({ surface = 'monitor', width = 4000 } = {}) {
  const track = { stop: vi.fn(), readyState: 'live', getSettings: () => ({ displaySurface: surface }) };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const drawImage = vi.fn();
  const canvas = { getContext: () => ({ drawImage }), toDataURL: () => 'data:image/jpeg;base64,QUJD' };
  const video = { play: vi.fn(async () => {}), videoWidth: width, videoHeight: width / 2 };
  const doc = { createElement: (tag) => (tag === 'video' ? video : canvas) };
  const getDisplayMedia = vi.fn(async () => stream);
  const capture = createScreenCapture({ mediaDevices: () => ({ getDisplayMedia }), doc, settleMs: 0 });
  return { capture, track, canvas, getDisplayMedia };
}

describe('screen capture', () => {
  it('photographs the whole screen, as many times as needed with one authorization', async () => {
    const { capture, canvas, track, getDisplayMedia } = setup();
    const session = await capture.start();
    expect(await session.grab('a.jpg')).toEqual({ name: 'a.jpg', type: 'image/jpeg', base64: 'QUJD' });
    expect((await session.grab('b.jpg')).name).toBe('b.jpg');
    expect([canvas.width, canvas.height]).toEqual([2000, 1000]);
    expect(getDisplayMedia).toHaveBeenCalledOnce();
    session.stop();
    expect(track.stop).toHaveBeenCalled();
  });

  it('refuses a window or a tab, which do not show the clock', async () => {
    const { capture, track } = setup({ surface: 'window' });
    await expect(capture.start()).rejects.toThrow(/Tela inteira/);
    expect(track.stop).toHaveBeenCalled();
  });

  it.each([
    ['Permission denied by system', /Gravação de Tela/],
    ['Permission denied', /não foi autorizada/],
  ])('explains "%s"', async (text, message) => {
    const { capture, getDisplayMedia } = setup();
    getDisplayMedia.mockRejectedValueOnce(Object.assign(new Error(text), { name: 'NotAllowedError' }));
    await expect(capture.start()).rejects.toThrow(message);
  });

  it('fails if the user stops sharing halfway', async () => {
    const { capture, track } = setup();
    const session = await capture.start();
    track.readyState = 'ended';
    await expect(session.grab('a.jpg')).rejects.toThrow(/interrompido/);
  });
});
