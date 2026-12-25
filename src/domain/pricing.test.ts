import { describe, expect, it } from 'vitest';
import * as D from './dates';
import * as M from './money';
import { bandOf, classOf, priceLine } from './pricing';
import type { TariffGrid } from './types';
import { grids, order } from './fixtures';

describe('tests obligatoires de la spécification', () => {
  it('Enseigne 1, lundi, 4,2 km, 12 colis, préparée : 12,50 €', () => {
    expect(D.weekday('2026-12-14')).toBe(0);
    expect(priceLine(order('2026-12-14', 4.2, 12, true), 'c1', grids).totalCents).toBe(1250);
  });
  it('la même un dimanche : 11,88 + 3,00 = 14,88 €', () => {
    const p = priceLine(order('2026-12-13', 4.2, 12, true), 'c1', grids);
    expect([p.deliveryCents, p.prepCents, p.totalCents]).toEqual([1188, 300, 1488]);
  });
  it('Intermédiaire, lundi, 3,0 km, 10 colis, non préparée : 5,00 €', () => {
    expect(priceLine(order('2026-12-14', 3, 10, false), 'c3', grids).totalCents).toBe(500);
  });
  it('10,1 km : hors grille', () => {
    expect(priceLine(order('2026-12-14', 10.1, 3, false), 'c1', grids)).toMatchObject({ status: 'hors-grille', unitCents: null });
  });
  it("nouvelle grille au 1er du mois : la veille garde l'ancien prix", () => {
    const next: TariffGrid = { ...structuredClone(grids[0]), id: 'n', startDate: '2027-02-01' };
    next.delivery.c1_10.d0_3 = 700;
    const all = [next, ...grids];
    expect(priceLine(order('2027-01-30', 2, 2, false), 'c1', all).totalCents).toBe(600);
    expect(priceLine(order('2027-02-01', 2, 2, false), 'c1', all).totalCents).toBe(700);
  });
});

describe('prix', () => {
  it('respecte les bornes de tranche', () => {
    expect([0, 3000, 3001, 6000, 6001, 10000, 10001].map(bandOf)).toEqual(['d0_3', 'd0_3', 'd3_6', 'd3_6', 'd6_10', 'd6_10', 'hors']);
    expect([classOf(10), classOf(11)]).toEqual(['c1_10', 'c11p']);
  });
  it('majore un jour férié, sans toucher à la préparation', () => {
    expect(priceLine(order('2026-12-25', 1, 1, true), 'c3', grids).totalCents).toBe(600 + 250);
  });
  it('signale une date sans tarif', () => expect(priceLine(order('2025-12-01', 1, 1, true), 'c1', grids).status).toBe('sans-tarif'));
  it('reprend le prix saisi à la main', () => {
    expect(priceLine({ ...order('2026-12-14', 12, 1, true), manualCents: 1500 }, 'c1', grids).totalCents).toBe(1800);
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
