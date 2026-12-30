// Content script entry point: creates the real dependencies and mounts the UI.
import { createLauncher } from '../ui/launcher.js';
import { createPanel } from '../ui/panel.js';
import { createFindingsPanel } from '../ui/findings-panel.js';
import { createInspectionsPanel } from '../ui/inspections-panel.js';
import { createReportPanel } from '../ui/report-panel.js';
import { initContent } from '../content/init.js';
import { createValidator } from '../app/validate-entry.js';
import { createSigaClient } from '../infra/siga/client.js';
import { createVerificationApi } from '../infra/siga/verification-api.js';
import { createInspectionApi } from '../infra/siga/inspection-api.js';
import { createScreenCapture } from '../infra/screen-capture.js';
import { createInspectionLinkStorage } from '../infra/storage/inspection-link.js';
import { workMonth } from '../infra/siga/parsers.js';
import { createSefazClient } from '../infra/sefaz/client.js';
import { createConfigStorage } from '../infra/storage/config.js';
import { createReportPreferences } from '../infra/storage/report-preferences.js';
import { currentUser } from '../infra/siga/user.js';
import { createFindingsStorage } from '../infra/storage/findings.js';
import { saveViaExtension } from '../infra/downloads.js';
import { imagesFromFile } from '../infra/pdf/images.js';
import { readQr } from '../infra/qr/reader.js';

const siga = createSigaClient();
const verificationApi = createVerificationApi();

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
    api: verificationApi,
    user: () => currentUser(),
    preferences: (user) => createReportPreferences({ userKey: () => user.key }),
    save: saveViaExtension,
    openUrl: (url) => window.open(url, '_blank', 'noopener'),
  },
  inspections: {
    ui: createInspectionsPanel(),
    api: createInspectionApi(),
    screen: createScreenCapture(),
    links: createInspectionLinkStorage(),
  },
  findings: {
    ui: createFindingsPanel(),
    api: verificationApi,
    storage: createFindingsStorage(),
  },
});
