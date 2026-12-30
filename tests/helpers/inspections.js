// Inspections of 12/2026: four weekly ones and the monthly one.
export const DECEMBER = { code: 'g12', label: '12/2026', year: 2026, month: 12 };
const DATES = ['06/12/2026', '13/12/2026', '20/12/2026', '27/12/2026', '01/12/2026'];

let next = 1;
export const inspections = (establishment, statuses) =>
  statuses.map((status, i) => ({
    code: next++,
    establishment,
    type: i === 4 ? 'Inspeção Visual Mensal' : 'Inspeção Semanal',
    date: DATES[i],
    status,
  }));
