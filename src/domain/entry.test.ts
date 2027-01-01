import { describe, expect, it } from 'vitest';
import * as A from './activity';
import * as E from './entry';
import { parseCsv, readRows, toCsv } from './importer';
import { priceLine } from './pricing';
import { sampleRows } from './seed';
import { TODAY, state, stats, quick } from './fixtures';

describe('activité', () => {
  it('applique les seuils et ne trompe pas sur le pourcentage', () => {
    expect([0.599, 0.6, 0.849, 0.85].map(A.activityLevel)).toEqual(['faible', 'moyen', 'moyen', 'bon']);
    expect([0.599, 0.57, 0.29, 1.1].map(A.ratePercent)).toEqual([59, 57, 29, 110]);
  });
  it('compare à durée égale', () => {
    expect(A.comparison('mois', '2026-12-24', '2026-12-24').previous).toEqual({ from: '2026-11-01', to: '2026-11-24' });
    expect(A.comparison('mois', '2026-11-10', '2026-12-24').previous).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(A.comparison('semaine', '2026-12-24', '2026-12-24').previous).toEqual({ from: '2026-12-14', to: '2026-12-17' });
    expect(A.shiftAnchor('mois', '2026-12-31', -1)).toBe('2026-11-30');
  });
  it('prévoit la moyenne des 4 derniers mêmes jours', () => {
    const map = new Map([['2026-12-22|m1', 100], ['2026-12-15|m1', 200], ['2026-12-08|m1', 300], ['2026-12-01|m1', 401], ['2026-11-24|m1', 9999]]
      .map(([k, v]) => [k as string, { deliveries: 4, revenueCents: v as number }]));
    for (const d of ['2026-12-29', '2027-01-12']) expect(A.forecastStore(map, 'm1', d, TODAY)).toEqual({ deliveries: 4, revenueCents: 250 });
  });
  it("l'import du jour remplace la prévision par du réalisé", () => {
    const ids = state.stores.map((s) => s.id);
    expect(A.buildSeries(stats.values(), ids, ids, TODAY, TODAY, TODAY)[0]).toMatchObject({ actual: null });
    const after = E.applyEntry(state, readRows(sampleRows(TODAY), state, TODAY).valid.map((v) => v.line));
    expect(A.buildSeries(A.buildStats(after).values(), ids, ids, TODAY, TODAY, TODAY)[0]).toMatchObject({ forecast: null });
    expect(A.lastActualDate(after.activity, TODAY)).toBe(TODAY);
  });
  it('le rapport WhatsApp ne contient aucun montant', () => {
    const text = A.whatsappReport(state, stats, '2026-12-24', 'Client A');
    expect(text).toContain('Monoprix Reuilly');
    expect(text).not.toContain('€');
  });
});

describe('import', () => {
  const head = ['Date', 'Magasin', 'Livreur', 'N° de commande', 'Mode', 'Délai', 'Distance (km)', 'Bacs', 'Préparée (oui/non)'];
  const read = (...rows: unknown[][]) => readRows([head, ...rows] as never, state, TODAY);
  it('accepte texte, nombres et dates Excel', () => {
    const r = read(['14/12/2026', 'monoprix daumesnil', 'LUCAS MOREAU', 'A1', 'cargo cycle', '2h', '2,2', '12', 'Oui'], [new Date(Date.UTC(2026, 11, 13)), 'Monoprix Daumesnil', 'Lucas Moreau', 7, 'Cargo cycle', '2H', 2.2, 12, true]);
    expect(r.errors).toEqual([]);
    expect(r.valid.map((v) => v.price.totalCents)).toEqual([1460, 1901]);
    expect(r.totalCents).toBe(3361);
  });
  it('explique chaque erreur avec le bon numéro de ligne', () => {
    const r = read(['32/12/2026', 'Magasin 9', 'X', 'A1', 'Avion', '9H', '-2', 0, 'peut-être'], [], ['26/12/2026', 'Monoprix Daumesnil', 'Lucas Moreau', 'A1', 'Piéton', '1H', '', 2.5, '']);
    expect(r.valid).toEqual([]);
    expect(r.errors.map((e) => [e.row, e.reasons.length])).toEqual([[2, 8], [4, 3]]);
    expect(r.errors[1].reasons).toContain('distance (km) : valeur manquante');
  });
  it('juge les doublons du fichier par magasin', () => {
    const row = (store: string, driver: string) => ['25/12/2026', store, driver, 'D-1', 'Cargo cycle', '2H', '2', 3, 'non'];
    expect(read(row('Monoprix Daumesnil', 'Lucas Moreau'), row('Monoprix Daumesnil', 'Sofiane Kaci')).errors[0].reasons[0]).toContain('déjà lu ligne 2');
    expect(read(row('Monoprix Daumesnil', 'Lucas Moreau'), row('Monoprix Picpus', 'Amadou Diallo')).errors).toEqual([]);
  });
  it('refuse une commande déjà enregistrée pour un autre livreur, sauf si sa journée est remplacée', () => {
    const row = (driver: string, no: string) => [TODAY.split('-').reverse().join('/'), 'Monoprix Daumesnil', driver, no, 'Cargo cycle', '2H', '2', 3, 'oui'];
    const s = E.applyEntry(state, read(row('Lucas Moreau', 'X-1')).valid.map((v) => v.line));
    const again = (...rows: unknown[][]) => readRows([head, ...rows] as never, s, TODAY);
    expect(again(row('Sofiane Kaci', 'X-1')).errors[0].reasons[0]).toContain('déjà enregistrée le 25/12/2026 pour Lucas Moreau');
    expect(again(row('Lucas Moreau', 'X-1')).errors).toEqual([]);
    expect(again(row('Sofiane Kaci', 'X-1'), row('Lucas Moreau', 'X-2')).errors).toEqual([]);
  });
  it('refuse en chaîne quand une journée finit par ne plus être remplacée', () => {
    const row = (driver: string, no: string) => ['25/12/2026', 'Monoprix Daumesnil', driver, no, 'Cargo cycle', '2H', '2', 3, 'oui'];
    const s = E.applyEntry(state, read(row('Lucas Moreau', 'X-1'), row('Amadou Diallo', 'Y-1')).valid.map((v) => v.line));
    // Y-1 est refusée, donc la journée d'Alpha reste : X-1 y est toujours et doit être refusée aussi.
    const r = readRows([head, row('Sofiane Kaci', 'X-1'), row('Lucas Moreau', 'Y-1')] as never, s, TODAY);
    expect([r.valid.length, r.errors.map((e) => e.row)]).toEqual([0, [2, 3]]);
    const cleared = E.removeEntry(E.removeEntry(s, TODAY, 'm1', 'l1'), TODAY, 'm1', 'l3');
    expect(readRows([head, row('Sofiane Kaci', 'X-1')] as never, cleared, TODAY).errors).toEqual([]);
  });
  it('garde un prix hors grille quand la même commande est réimportée', () => {
    const row = (km: string) => ['25/12/2026', 'Monoprix Daumesnil', 'Lucas Moreau', 'H-1', 'Véhicule électrique', '2H', km, 3, 'non'];
    let s = E.applyEntry(state, read(row('12')).valid.map((v) => v.line));
    s = { ...s, activity: s.activity.map((l) => (l.orderNo === 'H-1' ? { ...l, manualCents: 1800 } : l)) };
    const same = readRows([head, row('12')] as never, s, TODAY);
    expect([same.totalCents, same.unpriced]).toEqual([1800, 0]);
    expect(E.lostPrices(s.activity, same.valid.map((v) => v.line))).toEqual([]);
    const raw = { ...same.valid[0].line, manualCents: undefined };
    expect(E.applyEntry(s, [raw]).activity.find((l) => l.orderNo === 'H-1')!.manualCents).toBe(1800);
    const moved = readRows([head, row('13')] as never, s, TODAY);
    expect(moved.unpriced).toBe(1);
    expect(E.lostPrices(s.activity, moved.valid.map((v) => v.line))).toHaveLength(1);
  });
  it('refuse un fichier vide ou sans les colonnes', () => {
    expect(readRows([], state, TODAY).fatal).toContain('vide');
    expect(readRows([['Date', 'Bacs']], state, TODAY).fatal).toContain('magasin');
    expect(readRows([head], state, TODAY).fatal).toContain('titres');
  });
  it('relit un CSV français ou à virgules', () => {
    expect(parseCsv(toCsv([['a', 'b;c'], ['d "e"', 1]]))).toEqual([['a', 'b;c'], ['d "e"', '1']]);
    expect(parseCsv('a,b\r\n"1,5",2\r\n')).toEqual([['a', 'b'], ['1,5', '2']]);
    expect(readRows(parseCsv(toCsv(sampleRows(TODAY))), state, TODAY)).toEqual(readRows(sampleRows(TODAY), state, TODAY));
  });
});

describe('saisie rapide', () => {
  it('même prix que le détail par commande', () => {
    const lines = E.quickToLines(quick());
    expect(lines.reduce((a, l) => a + priceLine(l, 'c1', state.grids).totalCents, 0)).toBe(3 * 980 + 2 * 200);
  });
  it('contrôle les quantités', () => {
    expect(E.checkQuick(quick(), TODAY)).toBeNull();
    expect(E.checkQuick(quick({ prepared: 4 }), TODAY)).toContain('dépasse');
    expect(E.checkQuick(quick({ quantities: {}, prepared: 0 }), TODAY)).toContain('au moins une');
    expect(E.checkQuick(quick({ date: '2026-12-26' }), TODAY)).toContain('aujourd');
  });
  it('redemande le prix hors grille, au lieu de reprendre un ancien prix en silence', () => {
    const far = (n: number) => E.quickToLines(quick({ date: TODAY, quantities: { 'hors|simple': n }, prepared: 0 }));
    let s = E.applyEntry(state, far(1));
    s = { ...s, activity: s.activity.map((l) => (l.date === TODAY ? { ...l, manualCents: 1800 } : l)) };
    expect(E.lostPrices(s.activity, far(5))).toHaveLength(1);
    expect(E.applyEntry(s, far(5)).activity.find((l) => l.date === TODAY)).toMatchObject({ deliveries: 5 });
    expect(E.applyEntry(s, far(5)).activity.find((l) => l.date === TODAY)!.manualCents).toBeUndefined();
  });
  it('détecte le doublon et remplace sans additionner', () => {
    const lines = E.quickToLines(quick());
    expect(E.findConflicts(state.activity, lines)).toHaveLength(1);
    const after = E.applyEntry(state, lines);
    expect(A.buildStats(after).get(A.statKey('2026-12-21', 'm1', 'l1'))).toMatchObject({ deliveries: 3, prepared: 2 });
    expect(E.findConflicts(state.activity, E.quickToLines(quick({ date: TODAY })))).toEqual([]);
  });
});

describe('saisie séparée livreurs / magasins', () => {
  const D = '2026-12-21';
  const sum = (s: typeof state, f: (l: (typeof state.activity)[number]) => boolean) => s.activity.filter((l) => l.date === D && f(l)).reduce((a, l) => a + l.deliveries, 0);
  const pay = (s: typeof state) => Object.fromEntries(s.drivers.map((d) => [d.id, sum(s, (l) => l.driverId === d.id)]));
  const shops = (s: typeof state) => Object.fromEntries(s.stores.map((m) => [m.id, sum(s, (l) => l.storeId === m.id)]));
  const revenue = (s: typeof state) => [...A.buildStats(s).values()].filter((x) => x.date === D).reduce((a, x) => a + x.revenueCents, 0);
  const drivers = (counts: Record<string, number>) => E.driverEntryToLines({ date: D, counts });
  const store = (storeId: string, n: number) => E.quickToLines(quick({ date: D, storeId, driverId: '', quantities: { 'cargo-2h|simple': n }, prepared: 0 }));

  it('la saisie des livreurs ne change ni les magasins ni le chiffre d’affaires', () => {
    const s = E.applyEntry(state, drivers({ l1: 50, l3: 7, l4: 0 }));
    expect(pay(s)).toEqual({ ...pay(state), l1: 50, l3: 7 });
    expect([shops(s), revenue(s)]).toEqual([shops(state), revenue(state)]);
  });
  it('la saisie d’un magasin ne change pas les livreurs', () => {
    const s = E.applyEntry(state, store('m1', 4));
    expect(shops(s)).toEqual({ ...shops(state), m1: 4 });
    expect(pay(s)).toEqual(pay(state));
    expect(A.totals(A.buildStats(s).values(), s.drivers, D, D, 'm1')).toMatchObject({ deliveries: 4, revenueCents: 4 * 980, rate: null });
  });
  it('donne le même résultat dans les deux ordres, et ressaisir n’additionne jamais', () => {
    const a = E.applyEntry(E.applyEntry(state, drivers({ l1: 9 })), store('m1', 4));
    const b = E.applyEntry(E.applyEntry(state, store('m1', 4)), drivers({ l1: 9 }));
    const again = E.applyEntry(E.applyEntry(a, store('m1', 4)), drivers({ l1: 9 }));
    for (const s of [b, again]) expect([pay(s), shops(s), revenue(s)]).toEqual([pay(a), shops(a), revenue(a)]);
    for (const s of [a, b, again]) expect(new Set(s.activity.map((l) => l.id)).size).toBe(s.activity.length);
  });
  it('ne donne pas de taux à un magasin en partie sans livreur, mais garde celui de la journée', () => {
    const s = E.applyEntry(state, drivers({ l1: 9 }));
    const t = (id?: string) => A.totals(A.buildStats(s).values(), s.drivers, D, D, id).rate;
    expect(t('m1')).toBeNull();
    expect(t()).not.toBeNull();
  });
  it('annonce ce qui sera remplacé, d’un seul côté', () => {
    expect(E.findConflicts(state.activity, drivers({ l1: 9 }))).toMatchObject([{ storeId: '', driverId: 'l1', deliveries: pay(state).l1 }]);
    expect(E.findConflicts(state.activity, store('m1', 4))).toMatchObject([{ storeId: 'm1', driverId: '', deliveries: shops(state).m1 }]);
  });
  it('signale un écart entre les deux totaux, puis plus rien quand ils concordent', () => {
    expect(A.mismatches(stats.values(), D, D)).toEqual([]);
    const one = E.applyEntry(state, E.driverEntryToLines({ date: TODAY, counts: { l1: 5, l2: 3 } }));
    expect(A.mismatches(A.buildStats(one).values(), TODAY, TODAY)).toEqual([{ date: TODAY, drivers: 8, stores: 0 }]);
    const both = E.applyEntry(one, E.quickToLines(quick({ date: TODAY, driverId: '', quantities: { 'cargo-2h|simple': 8 }, prepared: 0 })));
    expect(A.mismatches(A.buildStats(both).values(), TODAY, TODAY)).toEqual([]);
    expect(A.totals(A.buildStats(both).values(), both.drivers, TODAY, TODAY)).toMatchObject({ deliveries: 8, targets: 24 });
  });
  it('un import du même jour remplace les saisies séparées, sans double compte', () => {
    const rows = sampleRows(TODAY);
    const clean = E.applyEntry(state, readRows(rows, state, TODAY).valid.map((v) => v.line));
    const typed = E.applyEntry(clean, [...E.driverEntryToLines({ date: TODAY, counts: Object.fromEntries(state.drivers.map((d) => [d.id, 5])) }), ...state.stores.flatMap((m) => E.quickToLines(quick({ date: TODAY, storeId: m.id, driverId: '', quantities: { 'hors|simple': 2 }, prepared: 0 })))]);
    const back = readRows(rows, typed, TODAY);
    expect(back.errors).toHaveLength(2);
    const after = E.applyEntry(typed, back.valid.map((v) => v.line)).activity.filter((l) => l.date === TODAY && l.storeId && l.driverId);
    expect(after.length).toBe(back.valid.length);
  });
  it('ne réclame pas de facture pour des livraisons sans magasin', () => {
    const s = E.applyEntry(state, E.driverEntryToLines({ date: '2026-11-29', counts: { l1: 3 } }));
    expect(A.invoicesToIssue(s, TODAY)).toEqual(A.invoicesToIssue(state, TODAY));
  });
  it('contrôle la saisie des livreurs', () => {
    expect(E.checkDrivers({ date: TODAY, counts: { l1: 3 } }, TODAY)).toBeNull();
    expect(E.checkDrivers({ date: TODAY, counts: {} }, TODAY)).toContain('au moins un');
    expect(E.checkDrivers({ date: '2026-12-26', counts: { l1: 1 } }, TODAY)).toContain('aujourd');
  });
});
