// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { listPrayerHouses } from '../../src/app/list-prayer-houses.js';

const ARAGUAIA = 'BR 21-1652 - VILA ARAGUAIA';
const month = { year: 2026, month: 11 };
const api = (...names) => ({ listEstablishments: async () => names.map((name, code) => ({ code, name, type: 5 })) });
const inspections = (...names) => ({
  listCompetences: async () => [{ code: 'm11', label: '11/2026', ...month }],
  listInspections: async () =>
    names.map((establishment, code) => ({
      code,
      establishment,
      type: 'Inspeção Semanal',
      date: '01/11/2026',
      status: 3,
    })),
});
const names = async (params) => (await listPrayerHouses({ month, ...params })).map((e) => e.name);

describe('listPrayerHouses', () => {
  it('keeps one Vila Araguaia, whatever the annexes are called', async () => {
    const list = api(
      `${ARAGUAIA} - ESTACIONAMENTO`,
      'BR 21-1652-02 - GARAGEM',
      ARAGUAIA,
      'BR 21-9002 - VILA ARAGUAIA',
      'EST - VILA ARAGUAIA',
      'PIA - SETOR SALETE',
      'SET - SALETE - SP',
    );
    expect(await names({ api: list, inspections: inspections(ARAGUAIA, 'SET - SALETE - SP') })).toEqual([ARAGUAIA]);
  });

  it('still removes what it can when the inspections are not available', async () => {
    const list = api(`${ARAGUAIA} - GARAGEM`, ARAGUAIA, 'DR - SETOR SALETE', 'BR 21-0098 - PENHA');
    const broken = {
      listCompetences: async () => {
        throw new Error('403');
      },
    };
    expect(await names({ api: list, inspections: broken })).toEqual([ARAGUAIA, 'BR 21-0098 - PENHA']);
    expect(await names({ api: list, inspections: inspections() })).toEqual([ARAGUAIA, 'BR 21-0098 - PENHA']);
  });
});
