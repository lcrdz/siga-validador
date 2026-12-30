// Entry point for siga-front, the app SIGA shows inside an iframe on the
// "Verificação Conselho Fiscal" screen: fills the findings loaded in the panel.
// On the "Inspeção" screen, searches the prayer house clicked in the panel.
import { openInspections } from '../app/open-inspections.js';
import { createFindingsRunner } from '../app/run-findings.js';
import { createFindingForm } from '../infra/siga/finding-form.js';
import { navigateInApp } from '../infra/siga/front-navigation.js';
import { createInspectionFilter } from '../infra/siga/inspection-filter.js';
import { createInspectionLinkStorage, INSPECTION_LINK_KEY } from '../infra/storage/inspection-link.js';
import { createFindingsStorage } from '../infra/storage/findings.js';
import { ensureStartedViaPage } from '../infra/messages.js';
import { createFindingCard } from '../ui/finding-card.js';

const ui = createFindingCard();
const runner = createFindingsRunner({
  storage: createFindingsStorage(),
  form: createFindingForm(),
  ui,
  path: () => location.pathname,
  navigate: (path) => navigateInApp(path),
  ensureStarted: ensureStartedViaPage,
});
ui.mount({ refill: runner.retry, mark: runner.mark, openBatch: runner.openBatch, finish: runner.finish });

const links = createInspectionLinkStorage();
const applyFilter = createInspectionFilter();

// Requests made with the screen already open (one after the other, for the
// evidence). Only the tab the user is looking at answers.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[INSPECTION_LINK_KEY]?.newValue || document.hidden) return;
  openInspections({ path: location.pathname, links, applyFilter }).catch(() => {});
});

// siga-front changes screens without reloading, so the address is watched.
let last = '';
setInterval(() => {
  if (location.pathname === last) return;
  last = location.pathname;
  openInspections({ path: last, links, applyFilter }).catch(() => {});
  runner.onPage().catch(() => {}); // the extension was updated: a reload brings it back
}, 300);
