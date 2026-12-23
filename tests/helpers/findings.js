// Findings file as the skill writes it.
export const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export const rawFinding = (extra = {}) => ({
  lancamento: '154108',
  item: '04.03',
  reincidencia: false,
  dataDocumento: '21/11/2026',
  numeroDocumento: '23662',
  observacao:
    'Despesa lançada como [3027 - Alimentação e Refeição] porém os itens da NF não se enquadram nessa natureza.',
  conferir: '',
  evidencia: { nome: 'Evidencia_154108.png', tipo: 'image/png', base64: PIXEL },
  ...extra,
});

export const rawFile = (extra = {}) => ({
  formato: 'siga-apontamentos',
  versao: 1,
  competencia: '11/2026',
  casa: 'BR 21-0256 - VILA CÍSPER',
  apontamentos: [
    rawFinding(),
    rawFinding({
      lancamento: '156236',
      item: '07.01',
      dataDocumento: '27/11/2026',
      numeroDocumento: '180481',
      observacao: 'Data divergente.',
      conferir: 'Confirme o item.',
      evidencia: { nome: 'Evidencia_156236.png', tipo: 'image/png', base64: PIXEL },
    }),
  ],
  ...extra,
});
