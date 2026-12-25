import { describe, expect, it } from 'vitest';
import * as A from './activity';
import * as D from './dates';
import { readRows } from './importer';
import { createInitialState, parseSaved, sampleRows, workedSunday } from './seed';
import type { ActivityLine } from './types';
import { TODAY, state, stats } from './fixtures';

describe('jeu de départ', () => {
  it('est identique à chaque réinitialisation', () => expect(createInitialState(TODAY)).toEqual(state));
  // Plusieurs dates : début de mois, dimanche, année bissextile, etc.
  it.each(['2026-12-25', '2027-01-01', '2027-03-01', '2027-05-02', '2028-02-29', '2027-08-31'])('tient ses promesses au %s', (today) => {
    const s = createInitialState(today);
    const st = [...A.buildStats(s).values()];
    expect(st.every((x) => x.deliveries >= 10 && x.deliveries <= 24)).toBe(true);
    expect(st.every((x) => x.date < today && x.date >= D.addDays(today, -90))).toBe(true);
    const prepared = st.reduce((a, x) => a + x.prepared, 0) / st.reduce((a, x) => a + x.deliveries, 0);
    expect(prepared).toBeGreaterThan(0.57);
    expect(prepared).toBeLessThan(0.63);
    expect(D.weekday(workedSunday(today))).toBe(6);
    expect(st.some((x) => x.date === workedSunday(today))).toBe(true);
    expect(A.invoicesToIssue(s, today)).toEqual([{ clientId: 'c3', month: D.addMonths(D.monthOf(today), -1) }]);
    expect(new Set(s.activity.map((l) => l.id)).size).toBe(s.activity.length);
    expect(readRows(sampleRows(today), s, today)).toMatchObject({ fatal: null, unpriced: 1, errors: [{}, {}] });
  });
  it('tient dans le stockage du navigateur', () => expect(JSON.stringify(state).length).toBeLessThan(3_000_000));
  it("abandonne un état d'une autre version ou illisible", () => {
    expect(parseSaved(JSON.stringify(state))).toEqual(state);
    expect([JSON.stringify({ ...state, version: 1 }), 'abc', null].map(parseSaved)).toEqual([null, null, null]);
  });
  it('sépare la journée en cours des oublis', () => {
    const s = createInitialState('2026-12-15');
    const { today, forgotten } = A.entriesToDo(s, A.buildStats(s), '2026-12-15');
    expect([today.length, forgotten.map((m) => m.driver.id)]).toEqual([6, ['l2']]);
  });
  it('montre une sous-activité, une hausse et une saisie manquante', () => {
    const own = (id: string, a: string, b: string) => A.totals([...stats.values()].filter((s) => s.driverId === id), state.drivers, a, b).rate!;
    expect(own('l4', '2026-12-01', '2026-12-24')).toBeLessThan(0.6);
    expect(own('l5', '2026-12-18', '2026-12-24')).toBeGreaterThan(own('l5', '2026-10-01', '2026-10-31') * 1.4);
    expect(A.missingEntries(state, stats, TODAY)).toMatchObject([{ driver: { id: 'l2' } }]);
    expect(A.unpricedLines(state)).toHaveLength(3);
  });
});

it('chaque ligne générée a une distance et des colis', () => {
  expect(state.activity.every((l: ActivityLine) => l.distanceM! > 0 && l.parcels! > 0)).toBe(true);
});
