// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { createWhatsappQueue } from '../../src/background/whatsapp-queue.js';
import { fakeChrome } from '../helpers/fakes.js';

const item = (id, phone = '5511912345678') => ({
  id,
  code: Number(id),
  label: `CASA ${id}`,
  phone,
  filename: `CASA ${id}.pdf`,
  base64: 'JVBERg==',
  caption: `Relatório ${id}`,
});

function setup({ openTabs = [] } = {}) {
  const chrome = fakeChrome();
  let nextId = 100;
  const tabs = {
    get: vi.fn(async (id) =>
      id === 100 || openTabs.some((t) => t.id === id) ? { id, windowId: 1 } : Promise.reject(new Error('no tab')),
    ),
    query: vi.fn(async () => openTabs),
    update: vi.fn(async (id, props) => ({ id, windowId: 1, ...props })),
    create: vi.fn(async (props) => ({ id: nextId++, windowId: 1, ...props })),
    sendMessage: vi.fn(async () => {}),
  };
  const windows = { update: vi.fn(async () => {}) };
  const queue = createWhatsappQueue({
    session: () => chrome.storage.session,
    tabs: () => tabs,
    windows: () => windows,
  });
  const statuses = () => tabs.sendMessage.mock.calls.map(([tab, m]) => `${tab}:${m.id ?? '-'}:${m.status}`);
  return { queue, tabs, windows, statuses };
}

describe('WhatsApp queue', () => {
  it('opens one chat at a time and moves on when the user sends', async () => {
    const { queue, tabs, statuses } = setup();
    await queue.start([item('1'), item('2', '5511900000000')], 7);
    expect(tabs.create).toHaveBeenCalledWith({
      url: 'https://web.whatsapp.com/send?phone=5511912345678',
      active: true,
    });

    expect(await queue.current(999)).toBeNull(); // another tab
    expect(await queue.current(100)).toMatchObject({ index: 0, total: 2, item: { id: '1' } });

    await queue.report(100, { id: '1', status: 'ready' });
    expect((await queue.current(100)).item.id).toBe('1'); // still waiting for the user
    await queue.report(100, { id: '1', status: 'done' });
    expect(tabs.update).toHaveBeenCalledWith(100, {
      url: 'https://web.whatsapp.com/send?phone=5511900000000',
      active: true,
    });
    expect((await queue.current(100)).item.id).toBe('2');

    await queue.report(100, { id: '2', status: 'skipped' });
    expect(await queue.current(100)).toBeNull();
    expect(statuses()).toEqual(['7:1:opening', '7:1:ready', '7:1:done', '7:2:opening', '7:2:skipped', '7:-:finished']);
  });

  it('reuses a WhatsApp Web tab already open', async () => {
    const { queue, tabs } = setup({ openTabs: [{ id: 55, windowId: 1 }] });
    await queue.start([item('1')], 7);
    expect(tabs.create).not.toHaveBeenCalled();
    expect(tabs.update).toHaveBeenCalledWith(55, {
      url: 'https://web.whatsapp.com/send?phone=5511912345678',
      active: true,
    });
  });

  it('ignores reports about another item and stops when asked', async () => {
    const { queue, statuses } = setup();
    await queue.start([item('1'), item('2')], 7);
    expect(await queue.report(100, { id: '2', status: 'done' })).toBe(false);
    expect(await queue.cancel(100)).toBe(true);
    expect(await queue.current(100)).toBeNull();
    expect(statuses().at(-1)).toBe('7:-:cancelled');
  });

  it('refuses an empty or too big queue', async () => {
    const { queue } = setup();
    await expect(queue.start([], 7)).rejects.toThrow('Nenhum relatório');
    await expect(queue.start([{ ...item('1'), base64: 'A'.repeat(9 * 1024 * 1024) }], 7)).rejects.toThrow(
      'grandes demais',
    );
  });
});
