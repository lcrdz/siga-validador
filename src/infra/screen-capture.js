// @ts-check
// Photographs the whole computer screen (with the system clock) as evidence.
// Chrome asks the user which screen to share; one authorization serves every
// photo until stop(). Nothing is recorded or sent anywhere.

const JPEG_QUALITY = 0.88;

/** Error with a message for the user. @param {any} e */
function explain(e) {
  if (e?.name === 'NotAllowedError')
    return /system/i.test(e.message)
      ? 'O macOS não deixou o Chrome capturar a tela. Libere em Ajustes do Sistema › Privacidade e Segurança › Gravação de Tela e abra o Chrome de novo.'
      : 'a captura da tela não foi autorizada.';
  return String(e?.message || e);
}

/**
 * @param {Object} [deps]
 * @param {() => MediaDevices} [deps.mediaDevices]
 * @param {Document} [deps.doc]
 * @param {number} [deps.settleMs]  for the last change on the page to reach the captured image
 * @param {number} [deps.maxWidth]
 */
export function createScreenCapture({
  mediaDevices = () => navigator.mediaDevices,
  doc = document,
  settleMs = 900,
  maxWidth = 2000,
} = {}) {
  /**
   * Must be the first thing done after the user's click: Chrome only opens
   * the screen picker then.
   */
  async function start() {
    /** @type {any} */
    const options = {
      video: { displaySurface: 'monitor' },
      audio: false,
      monitorTypeSurfaces: 'include',
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'exclude',
    };
    /** @type {MediaStream} */
    let stream;
    try {
      stream = await mediaDevices().getDisplayMedia(options);
    } catch (e) {
      throw new Error(explain(e), { cause: e });
    }
    const [track] = stream.getVideoTracks();
    const stop = () => stream.getTracks().forEach((t) => t.stop());
    // A window or a tab does not show the clock.
    if (track.getSettings().displaySurface !== 'monitor') {
      stop();
      throw new Error('escolha a opção "Tela inteira" na janela do Chrome, para o relógio aparecer.');
    }

    const video = doc.createElement('video');
    video.muted = true;
    video.srcObject = stream;
    try {
      await video.play();
    } catch (e) {
      stop();
      throw new Error('não consegui ler a imagem da tela.', { cause: e });
    }

    /**
     * @param {string} name
     * @returns {Promise<import('../domain/findings.js').Evidence>}
     */
    async function grab(name) {
      await new Promise((r) => setTimeout(r, settleMs));
      if (track.readyState !== 'live') throw new Error('o compartilhamento da tela foi interrompido.');
      const scale = Math.min(1, maxWidth / video.videoWidth);
      const canvas = doc.createElement('canvas');
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx || !canvas.width) throw new Error('não consegui ler a imagem da tela.');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return { name, type: 'image/jpeg', base64: canvas.toDataURL('image/jpeg', JPEG_QUALITY).split(',')[1] };
    }

    return { grab, stop };
  }

  return { start };
}

/** @typedef {ReturnType<typeof createScreenCapture>} ScreenCapture */
/** @typedef {Awaited<ReturnType<ScreenCapture['start']>>} ScreenSession */
