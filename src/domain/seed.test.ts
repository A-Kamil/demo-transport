import { describe, expect, it } from 'vitest';
import { demo } from '../config/demo';
import * as A from './activity';
import * as D from './dates';
import { readRows } from './importer';
import { createInitialState, parseSaved, sampleRows, workedSunday } from './seed';
import type { ActivityLine } from './types';
import { TODAY, state, stats } from './fixtures';

describe('jeu de départ', () => {
  it('ressemble à un mois réel : pic le vendredi et le samedi, petits volumes chez Naturalia', () => {
    const december = [...stats.values()].filter((x) => x.date >= '2026-12-01' && x.date <= '2026-12-24');
    const sum = (f: (x: A.DayStat) => boolean) => december.filter(f).reduce((a, x) => a + x.deliveries, 0);
    expect(sum((x) => x.date === '2026-12-19')).toBeGreaterThan(1.6 * sum((x) => x.date === '2026-12-16'));
    expect(sum((x) => Number(x.storeId.slice(1)) >= 6)).toBeLessThan(0.1 * sum(() => true));
    expect(new Set(december.map((x) => x.storeId)).size).toBe(11);
  });
  it('respecte exactement les totaux fixés par jour, dimanche travaillé compris', () => {
    const s = createInitialState('2027-01-01');
    const perDay: Record<string, number> = {};
    for (const x of A.buildStats(s).values()) if (x.date >= '2026-12-01') perDay[x.date] = (perDay[x.date] ?? 0) + x.deliveries;
    expect(perDay).toEqual(demo.dayVolumes);
    expect(Object.values(perDay).reduce((a, b) => a + b, 0)).toBe(2545);
    expect(workedSunday('2027-01-01')).toBe('2026-12-20');
  });
  it("répartit l'objectif d'un livreur entre ses magasins", () => {
    const row = (storeId: string, deliveries: number) => ({ date: TODAY, storeId, driverId: 'l1', deliveries, prepared: 0, revenueCents: 0, unpriced: 0 });
    const rows = [row('m1', 9), row('m6', 3)];
    expect(A.totals(rows, state.drivers, TODAY, TODAY)).toMatchObject({ targets: 12, rate: 1 });
    expect(A.totals(rows, state.drivers, TODAY, TODAY, 'm6')).toMatchObject({ targets: 3, rate: 1 });
  });
  it('est identique à chaque réinitialisation', () => expect(createInitialState(TODAY)).toEqual(state));
  // Plusieurs dates : début de mois, dimanche, année bissextile, etc.
  it.each(['2026-12-25', '2027-01-01', '2027-03-01', '2027-05-02', '2028-02-29', '2027-08-31'])('tient ses promesses au %s', (today) => {
    const s = createInitialState(today);
    const st = [...A.buildStats(s).values()];
    const perDay = [...A.deliveriesPerDay(st).values()];
    expect(Math.max(...perDay)).toBeLessThan(45);
    // Chaque commande générée a un prix, sauf les trois hors grille voulues.
    expect(s.activity.filter((l) => l.band === 'hors').length).toBeLessThanOrEqual(3);
    expect(st.every((x) => x.date < today && x.date >= D.addDays(today, -90))).toBe(true);
    expect(s.activity.every((l) => l.prepared === 0)).toBe(true);
    expect(D.weekday(workedSunday(today))).toBe(6);
    expect(st.some((x) => x.date === workedSunday(today))).toBe(true);
    expect(A.invoicesToIssue(s, today)).toEqual([{ clientId: 'c1', month: D.addMonths(D.monthOf(today), -1) }]);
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
    expect([today.length, forgotten.map((m) => m.driver.id)]).toEqual([8, ['l2']]);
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
