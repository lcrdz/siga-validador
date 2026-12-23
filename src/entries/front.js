// Entry point for siga-front, the app SIGA shows inside an iframe on the
// "Verificação Conselho Fiscal" screen: fills the findings loaded in the panel.
import { createFindingsRunner } from '../app/run-findings.js';
import { createFindingForm } from '../infra/siga/finding-form.js';
import { navigateInApp } from '../infra/siga/front-navigation.js';
import { createFindingsStorage } from '../infra/storage/findings.js';
import { createFindingCard } from '../ui/finding-card.js';

const ui = createFindingCard();
const runner = createFindingsRunner({
  storage: createFindingsStorage(),
  form: createFindingForm(),
  ui,
  path: () => location.pathname,
  navigate: (path) => navigateInApp(path),
});
ui.mount({ refill: runner.fillNext, mark: runner.mark, openBatch: runner.openBatch, finish: runner.finish });

// siga-front changes screens without reloading, so the address is watched.
let last = '';
setInterval(() => {
  if (location.pathname === last) return;
  last = location.pathname;
  runner.onPage().catch(() => {}); // the extension was updated: a reload brings it back
}, 300);
