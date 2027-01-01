import { expect, it } from 'vitest';
import { applyEntry, quickToLines } from './entry';
import { createInitialState, parseSaved } from './seed';
import { payroll } from './payroll';
import type { ActivityLine } from './types';

const TODAY = '2027-01-01';
const state = createInitialState(TODAY);
const sum = (rows: ReturnType<typeof payroll>, key: 'deliveries' | 'payCents') => rows.reduce((a, r) => a + r[key], 0);
const line = (p: Partial<ActivityLine>): ActivityLine =>
  ({ id: 'x', date: '2026-12-01', storeId: 'm1', driverId: 'l1', origin: 'saisie', band: 'cargo-2h', parcelClass: 'simple', deliveries: 1, prepared: 0, ...p });

it('paie 4,50 € par livraison, sans en oublier', () => {
  const rows = payroll(state, '2026-12');
  expect([sum(rows, 'deliveries'), sum(rows, 'payCents')]).toEqual([2545, 2545 * 450]);
  for (const r of rows) {
    const own = state.activity.filter((l) => l.driverId === r.driver.id && l.date.startsWith('2026-12'));
    expect([r.deliveries, r.days]).toEqual([own.length, new Set(own.map((l) => l.date)).size]);
  }
});
it('donne la même somme pour toute livraison : distance, magasin, dimanche ou hors grille', () => {
  const activity = [line({}), line({ band: 'elec-2h-10', parcelClass: 'lourde' }), line({ date: '2026-12-20', storeId: 'm8' }), line({ band: 'hors' }), line({ date: '2026-11-30' }), line({ deliveries: 0, prepared: 5, band: undefined })];
  expect(payroll({ ...state, activity }, '2026-12')[0]).toMatchObject({ deliveries: 4, days: 2, payCents: 1800 });
});
it('applique à chaque livreur son propre montant', () => {
  const before = payroll(state, '2026-12');
  const drivers = state.drivers.map((d) => (d.id === 'l1' ? { ...d, payPerDeliveryCents: 525 } : d.id === 'l2' ? { ...d, payPerDeliveryCents: 0 } : d));
  const after = payroll({ ...state, drivers }, '2026-12');
  expect([after[0].payCents, after[1].payCents]).toEqual([before[0].deliveries * 525, 0]);
  expect(after.slice(2)).toEqual(before.slice(2));
});
it('suit les saisies et garde un livreur archivé qui a livré', () => {
  const entry = quickToLines({ date: TODAY, storeId: 'm1', driverId: 'l1', quantities: { 'cargo-2h|simple': 3 }, prepared: 0 });
  const after = applyEntry(state, entry);
  const archived = { ...after, drivers: after.drivers.map((d) => ({ ...d, archived: true })) };
  expect(payroll(after, '2027-01')).toHaveLength(10);
  expect(payroll(archived, '2027-01')).toMatchObject([{ driver: { id: 'l1' }, payCents: 1350 }]);
});
it("complète une démo enregistrée avant l'ajout de la paye, sans perdre ses saisies", () => {
  const { payPerDeliveryCents: _pay, ...old } = state;
  expect(parseSaved(JSON.stringify(old))).toEqual(state);
});
