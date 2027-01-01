import { describe, expect, it } from 'vitest';
import * as D from './dates';
import * as M from './money';
import { bandOf, classOf, priceLine } from './pricing';
import type { Mode, Slot, TariffGrid } from './types';
import { grids, order } from './fixtures';

const cargo = (date: string, km = 2, bacs = 3, prepared = false) => order(date, 'c1', 'cargo', '2h', km, bacs, prepared);

describe('tarifs', () => {
  it('Monoprix, lundi, cargo 2H, 2 km, 10 bacs, préparée : 12,60 + 2,00', () => {
    expect(D.weekday('2026-12-14')).toBe(0);
    expect(priceLine(cargo('2026-12-14', 2, 10, true), 'c1', grids).totalCents).toBe(1460);
  });
  it('la même un dimanche : 35 % de plus sur la livraison seulement', () => {
    const p = priceLine(cargo('2026-12-13', 2, 10, true), 'c1', grids);
    expect([p.deliveryCents, p.prepCents, p.totalCents]).toEqual([1701, 200, 1901]);
  });
  it('Naturalia, H+3 : le prix dépend du mode et de la distance', () => {
    const price = (mode: 'thermique' | 'electrique', km: number, bacs: number) => priceLine(order('2026-12-14', 'c2', mode, 'h3', km, bacs, false), 'c2', grids).unitCents;
    expect([price('thermique', 10, 8), price('thermique', 10.1, 8), price('electrique', 22, 20), price('electrique', 22.1, 20)]).toEqual([1050, 1590, 5390, null]);
  });
  it("nouvelle grille au 1er du mois : la veille garde l'ancien prix", () => {
    const next: TariffGrid = { ...structuredClone(grids[0]), id: 'n', startDate: '2027-02-01' };
    next.delivery['cargo-2h'].simple = 1100;
    const all = [next, ...grids];
    expect(priceLine(cargo('2027-01-30'), 'c1', all).totalCents).toBe(980);
    expect(priceLine(cargo('2027-02-01'), 'c1', all).totalCents).toBe(1100);
  });
});

describe('prix', () => {
  const band = (mode: Mode, slot: Slot, m: number, bacs = 1, client = 'c1') => bandOf(grids.find((g) => g.clientId === client)!.delivery, mode, slot, m, bacs);
  it('respecte les bornes de distance et de bacs', () => {
    expect([0, 2500, 2501].map((m) => band('cargo', '2h', m))).toEqual(['cargo-2h', 'cargo-2h', 'hors']);
    expect([5000, 5001, 10000, 10001].map((m) => band('electrique', '2h', m))).toEqual(['elec-2h-5', 'elec-2h-10', 'elec-2h-10', 'hors']);
    expect([8, 9, 12, 13].map(classOf)).toEqual(['simple', 'volumineuse', 'volumineuse', 'lourde']);
  });
  it('met hors grille ce que la grille ne vend pas', () => {
    expect([band('pieton', '1h', 500, 5), band('pieton', '1h', 500, 6)]).toEqual(['pieton', 'hors']);
    expect([band('cargo', '2h', 500, 12), band('cargo', '2h', 500, 13)]).toEqual(['cargo-2h', 'hors']);
    expect([band('electrique', '2h', 500, 20), band('electrique', '2h', 500, 21)]).toEqual(['elec-2h-5', 'hors']);
    expect([band('thermique', '2h', 500), band('pieton', 'h3', 500, 1, 'c2')]).toEqual(['hors', 'hors']);
  });
  it('majore un jour férié, sans toucher à la préparation', () => {
    expect(priceLine(cargo('2026-12-25', 1, 1, true), 'c1', grids).totalCents).toBe(1323 + 200);
  });
  it('signale une date sans tarif', () => expect(priceLine(cargo('2025-12-01'), 'c1', grids).status).toBe('sans-tarif'));
  it('reprend le prix saisi à la main', () => {
    expect(priceLine(cargo('2026-12-14', 12), 'c1', grids)).toMatchObject({ status: 'hors-grille', unitCents: null });
    expect(priceLine({ ...cargo('2026-12-13', 12, 1, true), manualCents: 1500 }, 'c1', grids).totalCents).toBe(1700);
  });
});

describe('argent', () => {
  it('formate en français', () => expect(M.formatCents(123450)).toBe('1\u00a0234,50\u00a0€'));
  it('lit les saisies', () => {
    expect(['9,5', '9.50 €', '1 234,50', '0', 'abc', '-3', '1,234', ''].map(M.parseEuros)).toEqual([950, 950, 123450, 0, null, null, null, null]);
    expect(M.parsePercent('5,5 %')).toBe(550);
    expect(M.formatBp(550)).toBe('5,5\u00a0%');
  });
  it('arrondit le demi-centime vers le haut', () => expect([M.shareOf(950, 12500), M.shareOf(1, 5000), M.shareOf(1, 4999)]).toEqual([1188, 1, 0]));
});

describe('dates', () => {
  it('calcule Pâques', () => expect([2024, 2025, 2026, 2027].map(D.easter)).toEqual(['2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28']));
  it('compte 11 jours fériés en 2026', () => {
    const days = D.range('2026-01-01', '2026-12-31').filter(D.holidayName);
    expect(days).toEqual(['2026-01-01', '2026-04-06', '2026-05-01', '2026-05-08', '2026-05-14', '2026-05-25', '2026-07-14', '2026-08-15', '2026-11-01', '2026-11-11', '2026-12-25']);
  });
  it('refuse une date impossible et passe les années', () => {
    expect(D.makeDate(2026, 2, 30)).toBeNull();
    expect([D.addMonths('2026-01', -1), D.addMonths('2026-12', 1), D.monthEnd('2028-02')]).toEqual(['2025-12', '2027-01', '2028-02-29']);
  });
});
