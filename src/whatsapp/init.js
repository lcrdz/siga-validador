// WhatsApp Web side of sending the reports: asks the service worker which
// report belongs to this chat, prepares it and waits for the user to send it.
import { WHATSAPP } from '../config.js';
import { MESSAGE, sendToExtension } from '../infra/messages.js';
import { base64ToBytes } from '../infra/bytes.js';
import { prepareChat, waitFor } from './attach.js';
import { createBanner } from '../ui/whatsapp-banner.js';

/**
 * @param {Object} [deps]
 * @param {Document} [deps.doc]
 * @param {(msg: unknown) => Promise<any>} [deps.send]
 * @param {ReturnType<typeof createBanner>} [deps.banner]
 * @param {{ chatTimeoutMs: number, previewTimeoutMs: number, typingSettleMs?: number, sentTimeoutMs?: number }} [deps.timeouts]
 * @returns {Promise<string>} what happened (for the tests)
 */
export async function initWhatsapp({
  doc = document,
  send = sendToExtension,
  banner = createBanner(doc),
  timeouts = { chatTimeoutMs: WHATSAPP.CHAT_TIMEOUT_MS, previewTimeoutMs: WHATSAPP.PREVIEW_TIMEOUT_MS },
} = {}) {
  let job;
  try {
    job = await send({ type: MESSAGE.WHATSAPP_CURRENT });
  } catch {
    return 'idle';
  }
  if (!job?.item) return 'idle';

  const { item, index, total } = job;
  const title = `SIGA · Relatório ${index + 1} de ${total}: ${item.label}`;
  const report = (status, message) => send({ type: MESSAGE.WHATSAPP_REPORT, id: item.id, status, message });
  const stop = () => {
    banner.remove();
    send({ type: MESSAGE.WHATSAPP_CANCEL });
  };
  const skip = { label: 'Pular', onClick: () => report('skipped') };
  const cancel = { label: 'Parar envios', onClick: stop };

  banner.show({ title, detail: 'Abrindo a conversa e anexando o PDF…', actions: [skip, cancel] });

  const file = new File([base64ToBytes(item.base64)], item.filename, { type: 'application/pdf' });
  const result = await prepareChat(doc, { file, caption: item.caption }, timeouts);

  if (result.status === 'failed') {
    banner.show({
      title,
      detail: result.message,
      tone: 'error',
      actions: [{ label: 'Continuar', primary: true, onClick: () => report('failed', result.message) }, cancel],
    });
    return 'failed';
  }

  if (result.status === 'manual') {
    await report('manual', result.message);
    banner.show({
      title,
      detail: `${result.message} Depois clique em Próxima.`,
      tone: 'warn',
      actions: [{ label: 'Próxima', primary: true, onClick: () => report('done') }, skip, cancel],
    });
    return 'manual';
  }

  await report('ready');
  banner.show({
    title,
    detail: 'Confira o PDF e a mensagem e clique em enviar no WhatsApp.',
    tone: 'ok',
    actions: [skip, cancel],
  });
  // The preview closes when the user sends (or discards) it.
  await waitFor(() => !result.caption.isConnected, {
    timeout: timeouts.sentTimeoutMs ?? 24 * 60 * 60 * 1000,
    interval: 400,
  });
  banner.show({
    title,
    detail: index + 1 < total ? 'Pronto. Abrindo a próxima conversa…' : 'Pronto. Todos os relatórios foram preparados.',
    tone: 'ok',
  });
  await report('done');
  if (index + 1 >= total) setTimeout(() => banner.remove(), 4000);
  return 'done';
}
