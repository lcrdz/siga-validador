// Content script entry point: creates the real dependencies and mounts the UI.
import { createLauncher } from '../ui/launcher.js';
import { createPanel } from '../ui/panel.js';
import { createReportPanel } from '../ui/report-panel.js';
import { initContent } from '../content/init.js';
import { createValidator } from '../app/validate-entry.js';
import { createSigaClient } from '../infra/siga/client.js';
import { createVerificationApi } from '../infra/siga/verification-api.js';
import { workMonth } from '../infra/siga/parsers.js';
import { createSefazClient } from '../infra/sefaz/client.js';
import { createConfigStorage } from '../infra/storage/config.js';
import { createReportPreferences } from '../infra/storage/report-preferences.js';
import { currentUser } from '../infra/siga/user.js';
import { saveViaExtension } from '../infra/downloads.js';
import { MESSAGE, sendToExtension } from '../infra/messages.js';
import { imagesFromFile } from '../infra/pdf/images.js';
import { readQr } from '../infra/qr/reader.js';

const siga = createSigaClient();

initContent({
  launcher: createLauncher(),
  validator: {
    ui: createPanel(),
    siga,
    validate: createValidator({ siga, imagesFromFile, readQr, sefaz: createSefazClient() }),
    config: createConfigStorage(),
    workMonth: () => workMonth(document.body.innerText),
  },
  report: {
    ui: createReportPanel(),
    api: createVerificationApi(),
    user: () => currentUser(),
    preferences: (user) => createReportPreferences({ userKey: () => user.key }),
    save: saveViaExtension,
    sendWhatsapp: async (items) => {
      const r = await sendToExtension({ type: MESSAGE.WHATSAPP_START, items });
      if (!r?.ok) throw new Error(r?.error || 'Não consegui abrir o WhatsApp Web.');
    },
  },
});
