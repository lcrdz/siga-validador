// Imitation of the siga-front screen "Visualizar - Verificação" (VER00203) with
// the "Não conformidade" form (VER00204): same elements, names and behavior the
// extension depends on (ng-select opening on mousedown, form cleared by "Salvar
// e Novo", attachments kept in the form until it is saved). Self-contained, so
// it also runs inside a real page.
export function installVerificationPage({
  doc = document,
  establishment = 'BR 21-0256 - VILA CÍSPER',
  items = [
    '04.01 - Ausência de documento legal',
    '04.03 - Natureza da despesa não pertinente',
    '07.01 - Norma interna',
  ],
  registered = 0,
  loadDelayMs = 20,
  saveWorks = true,
} = {}) {
  const page = { saved: [], opened: 0, saveWorks, refreshList: true };
  doc.body.innerHTML = `
    <app-ver00203>
      <button type="button">Voltar</button><button type="button" class="new"><i></i> Não conformidade</button>
      <input name="localidade" disabled>
      <div class="count"></div>
      <button type="button">Salvar e Novo</button>
    </app-ver00203>`;
  const renderCount = () => {
    const n = registered + page.saved.length;
    doc.querySelector('.count').textContent = `Mostrando de ${n ? 1 : 0} até ${n} de ${n} registros`;
  };
  renderCount();
  // Kept here: when it fires, the document may already belong to another test.
  const place = doc.querySelector('[name="localidade"]');
  setTimeout(() => (place.value = establishment), loadDelayMs);

  const select = (name, value = '') => `
    <ng-select formcontrolname="${name}" name="${name}">
      <div class="ng-select-container"><div class="ng-value-container"><span class="ng-value-label">${value}</span></div>
      <span class="ng-arrow-wrapper"></span></div>
    </ng-select>`;

  function open() {
    page.opened += 1;
    let files = [];
    const modal = doc.createElement('ngb-modal-window');
    modal.innerHTML = `<app-ver00204>
      <div class="modal-header"><button type="button" class="btn-close"></button></div>
      ${select('codigoItemVerificacao')}${select('reincidencia', 'Não')}
      <input id="dataDocumento" formcontrolname="dataDocumento"><input formcontrolname="numeroDocumento">
      <textarea formcontrolname="observacao"></textarea>
      <app-c-arquivos><a class="nav-link">Arquivos</a><a class="nav-link">Anexar</a><div class="tab"></div></app-c-arquivos>
      <div class="modal-footer"><button type="button">Salvar e Novo</button><button type="button">Salvar e Fechar</button>
      <button type="button">Cancelar</button></div></app-ver00204>`;
    doc.body.appendChild(modal);
    const q = (s) => modal.querySelector(s);

    let itemsLoaded = false;
    setTimeout(() => (itemsLoaded = true), loadDelayMs);
    for (const ng of modal.querySelectorAll('ng-select')) {
      ng.querySelector('.ng-select-container').addEventListener('mousedown', () => {
        const old = doc.querySelector('ng-dropdown-panel');
        if (old) return old.remove();
        const panel = doc.createElement('ng-dropdown-panel');
        doc.body.appendChild(panel);
        const fill = () => {
          if (ng.getAttribute('name') !== 'reincidencia' && !itemsLoaded) return void setTimeout(fill, 5);
          for (const text of ng.getAttribute('name') === 'reincidencia' ? ['Sim', 'Não'] : items) {
            const option = doc.createElement('div');
            option.className = 'ng-option';
            option.textContent = text;
            option.addEventListener('click', () => {
              ng.querySelector('.ng-value-label').textContent = text;
              panel.remove();
            });
            panel.appendChild(option);
          }
        };
        fill();
      });
    }

    const renderFiles = () => {
      if (q('.files-list'))
        q('.files-list').innerHTML = files.map((f) => `<div class="single-file">${f.name}</div>`).join('');
    };
    modal.querySelectorAll('.nav-link')[1].addEventListener('click', () => {
      q('.tab').innerHTML = '<div class="files-list"></div><input type="file" multiple>';
      renderFiles();
      q('input[type="file"]').addEventListener('change', (e) => {
        files.push(...e.target.files);
        renderFiles();
      });
    });

    const save = (again) => () => {
      if (!page.saveWorks) return; // SIGA shows an error and keeps the form
      const value = (name) => q(`[formcontrolname="${name}"]`).value;
      page.saved.push({
        item: q('ng-select[name="codigoItemVerificacao"] .ng-value-label').textContent,
        recurrence: q('ng-select[name="reincidencia"] .ng-value-label').textContent,
        date: value('dataDocumento'),
        number: value('numeroDocumento'),
        note: value('observacao'),
        files: files.map((f) => ({ name: f.name, type: f.type, size: f.size })),
      });
      if (again) {
        for (const f of modal.querySelectorAll('input:not([type="file"]), textarea')) f.value = '';
        q('.ng-value-label').textContent = '';
        files = [];
        renderFiles();
      } else modal.remove();
      if (page.refreshList) setTimeout(renderCount, 10);
    };
    const [saveNew, saveClose, cancel] = modal.querySelectorAll('.modal-footer button');
    saveNew.addEventListener('click', save(true));
    saveClose.addEventListener('click', save(false));
    cancel.addEventListener('click', () => modal.remove());
    q('.btn-close').addEventListener('click', () => modal.remove());
  }
  doc.querySelector('.new').addEventListener('click', open);
  return page;
}
