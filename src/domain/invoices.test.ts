import { describe, expect, it } from 'vitest';
import * as A from './activity';
import * as E from './entry';
import * as I from './invoices';
import * as O from './operations';
import { addGrid, checkNewGrid, removeFutureGrid, simulateGrid } from './tariffs';
import type { TariffGrid } from './types';
import { TODAY, state, stats } from './fixtures';

describe('factures', () => {
  const sumActivity = (s: typeof state, clientId: string, month: string) =>
    [...A.buildStats(s).values()].filter((x) => s.stores.find((m) => m.id === x.storeId)!.clientId === clientId && x.date.startsWith(month)).reduce((a, x) => a + x.revenueCents, 0);
  const draft = I.createDraft(state, 'c1', '2026-11', TODAY, 2000);
  const inv = draft.state.invoices.find((i) => i.id === draft.id)!;

  it("facture tous les magasins du donneur d'ordre, pour le montant exact de l'activité", () => {
    expect(inv).toMatchObject({ clientName: 'Monoprix', status: 'brouillon', number: null });
    expect(new Set(inv.lines.map((l) => l.storeName))).toEqual(new Set(state.stores.filter((m) => m.clientId === 'c1').map((m) => m.name)));
    expect(I.invoiceTotals(inv).htCents).toBe(sumActivity(state, 'c1', '2026-11'));
    expect(inv.lines.some((l) => l.dayType === 'majore')).toBe(true);
  });
  it('numérote sans trou', () => {
    const issued = I.issueInvoice(draft.state, draft.id, TODAY, 'DEMO');
    const numbers = issued.invoices.map((i) => Number(i.number!.slice(-4)));
    expect(numbers).toEqual(numbers.map((_, i) => i + 1));
  });
  it('corrige par une rectificative et protège la facture émise', () => {
    let s = I.issueInvoice(draft.state, draft.id, TODAY, 'DEMO');
    expect(I.editDraft(s, draft.id, { vatBp: 0 })).toEqual(s);
    expect(I.deleteDraft(s, draft.id)).toEqual(s);
    const c = I.correctInvoice(s, draft.id, TODAY);
    expect(c.state.invoices.find((i) => i.id === draft.id)!.replacedById).toBeNull();
    s = I.issueInvoice(I.editDraft(c.state, c.id, { vatBp: 1000 }), c.id, TODAY, 'DEMO');
    const [old, neu] = [draft.id, c.id].map((id) => s.invoices.find((i) => i.id === id)!);
    expect(old).toMatchObject({ replacedById: c.id, vatBp: 2000 });
    expect(neu).toMatchObject({ replacesId: draft.id, status: 'emise' });
    expect(neu.number).not.toBe(old.number);
    expect(I.payInvoice(s, old.id, TODAY)).toEqual(s);
  });
  it('bloque un hors grille sans prix, puis le débloque', () => {
    const d = I.createDraft(state, 'c1', '2026-12', TODAY, 2000);
    const get = (s: typeof state) => s.invoices.find((i) => i.id === d.id)!;
    expect(I.canIssue(get(d.state))).toContain('hors grille');
    const s = get(d.state).lines.filter((l) => l.unitCents === null).reduce((a, l) => I.setManualPrice(a, l.activityId!, 1500), d.state);
    expect(I.canIssue(get(s))).toBeNull();
    expect(I.invoiceTotals(get(s)).htCents).toBe(sumActivity(s, 'c1', '2026-12'));
  });
  it("signale une activité saisie après le calcul et refuse d'émettre un montant périmé", () => {
    const late = E.quickToLines({ date: '2026-11-22', storeId: 'm3', driverId: 'l5', quantities: { 'cargo-2h|simple': 50 }, prepared: 0 });
    const get = (s: typeof state, id = draft.id) => s.invoices.find((i) => i.id === id)!;
    expect(I.activityGap(draft.state, inv)).toBeNull();
    // Dimanche : 50 x 9,80 € majorés de 35 % = 661,50 €
    const s = E.applyEntry(draft.state, late);
    const gap = I.activityGap(s, inv)!;
    expect(gap.actualCents - gap.invoicedCents).toBe(66150);
    expect(I.issueInvoice(s, draft.id, TODAY, 'DEMO')).toBe(s);
    const fixed = I.issueInvoice(I.syncDraft(s, draft.id), draft.id, TODAY, 'DEMO');
    expect(get(fixed).status).toBe('emise');
    expect(I.invoiceTotals(get(fixed)).htCents).toBe(sumActivity(s, 'c1', '2026-11'));
    // Garder ses lignes reste possible, mais c'est un choix explicite.
    const kept = I.syncDraft(s, draft.id, true);
    expect([I.activityGap(kept, get(kept)), get(kept).lines]).toEqual([null, inv.lines]);
  });
  it('réclame une correction quand la facture est déjà émise', () => {
    const late = E.quickToLines({ date: '2026-11-22', storeId: 'm3', driverId: 'l5', quantities: { 'cargo-2h|simple': 50 }, prepared: 0 });
    const issued = I.issueInvoice(draft.state, draft.id, TODAY, 'DEMO');
    expect(I.invoicesToCorrect(issued)).toEqual([]);
    const s = E.applyEntry(issued, late);
    expect(I.invoicesToCorrect(s).map((i) => i.id)).toEqual([draft.id]);
    const c = I.correctInvoice(s, draft.id, TODAY);
    const done = I.issueInvoice(I.syncDraft(c.state, c.id), c.id, TODAY, 'DEMO');
    expect(I.invoicesToCorrect(done)).toEqual([]);
  });
  it('une retouche volontaire ou un prix hors grille ne passe pas pour un écart', () => {
    const edited = I.editDraft(draft.state, draft.id, { lines: inv.lines.slice(1) });
    expect(I.activityGap(edited, edited.invoices.find((i) => i.id === draft.id)!)).toBeNull();
    const d = I.createDraft(state, 'c1', '2026-12', TODAY, 2000);
    const s = I.setManualPrice(d.state, d.state.invoices.find((i) => i.id === d.id)!.lines.find((l) => l.activityId)!.activityId!, 1500);
    expect(I.activityGap(s, s.invoices.find((i) => i.id === d.id)!)).toBeNull();
  });
  it('un prix hors grille du brouillon ne touche à l’activité qu’à l’émission', () => {
    const d = I.createDraft(state, 'c1', '2026-12', TODAY, 2000);
    const lines = d.state.invoices.find((i) => i.id === d.id)!.lines.map((l) => (l.activityId ? { ...l, unitCents: 2000 } : l));
    const priced = I.editDraft(d.state, d.id, { lines });
    expect(I.deleteDraft(priced, d.id).activity).toEqual(state.activity);
    const issued = I.issueInvoice(priced, d.id, TODAY, 'DEMO');
    const inv1 = issued.invoices.find((i) => i.id === d.id)!;
    expect(inv1.status).toBe('emise');
    expect(I.activityGap(issued, inv1)).toBeNull();
    expect(I.invoiceTotals(inv1).htCents).toBe(sumActivity(issued, 'c1', '2026-12'));
  });
  it("n'alerte pas quand seul l'ordre des lignes change", () => {
    // Deux hors grille du même jour : rien d'autre que l'ordre de saisie ne les départage.
    const far = (driverId: string) => ({ ...E.quickToLines({ date: '2026-12-22', storeId: 'm1', driverId, quantities: { 'hors|simple': 1 }, prepared: 0 })[0], manualCents: 1500 });
    const two = { ...state, activity: [...state.activity, far('l1'), far('l2')] };
    const d = I.createDraft(two, 'c1', '2026-12', TODAY, 2000);
    const shuffled = { ...d.state, activity: [...d.state.activity].reverse() };
    expect(I.activityGap(shuffled, shuffled.invoices.find((i) => i.id === d.id)!)).toBeNull();
  });
  it('un prix hors grille saisi ne masque pas un écart déjà présent', () => {
    const d = I.createDraft(state, 'c1', '2026-12', TODAY, 2000);
    const get = (s: typeof state) => s.invoices.find((i) => i.id === d.id)!;
    const s = E.removeEntry(d.state, '2026-12-01', 'm1', 'l1');
    expect(I.activityGap(s, get(s))).not.toBeNull();
    const priced = I.setManualPrice(s, get(s).lines.find((l) => l.activityId)!.activityId!, 1500);
    expect(I.activityGap(priced, get(priced))).not.toBeNull();
  });
  it('recalculer garde les prix hors grille du brouillon, qui ne sont plus réclamés', () => {
    const d = I.createDraft(state, 'c1', '2026-12', TODAY, 2000);
    const get = (s: typeof state) => s.invoices.find((i) => i.id === d.id)!;
    const s = I.editDraft(d.state, d.id, { lines: get(d.state).lines.map((l) => (l.activityId ? { ...l, unitCents: 2100 } : l)) });
    expect([A.unpricedLines(state).length, A.unpricedLines(s).length]).toEqual([3, 0]);
    const again = get(I.syncDraft(s, d.id)).lines.filter((l) => l.activityId);
    expect(again.map((l) => l.unitCents)).toEqual([2100, 2100, 2100]);
  });
  it("solde l'écart d'une facture payée sans toucher à ses lignes", () => {
    const paid = state.invoices.find((i) => i.clientId === 'c2' && i.month === '2026-10')!;
    const day = state.activity.find((l) => l.date.startsWith('2026-10') && state.stores.find((m) => m.id === l.storeId)!.clientId === 'c2')!;
    const s = E.removeEntry(state, day.date, day.storeId, day.driverId);
    expect(I.invoicesToCorrect(s).map((i) => i.id)).toEqual([paid.id]);
    const done = I.settleGap(s, paid.id);
    expect(I.invoicesToCorrect(done)).toEqual([]);
    expect(done.invoices.find((i) => i.id === paid.id)!.lines).toEqual(paid.lines);
  });
  it('annule un paiement cliqué par erreur, sans rien changer d’autre', () => {
    const issued = I.issueInvoice(draft.state, draft.id, TODAY, 'DEMO');
    expect(I.cancelPayment(I.payInvoice(issued, draft.id, TODAY), draft.id)).toEqual(issued);
    expect(I.cancelPayment(issued, draft.id)).toEqual(issued);
  });
  it('refuse le paiement pendant une correction', () => {
    const issued = I.issueInvoice(draft.state, draft.id, TODAY, 'DEMO');
    const c = I.correctInvoice(issued, draft.id, TODAY);
    expect(I.payInvoice(c.state, draft.id, TODAY)).toBe(c.state);
    const paid = I.payInvoice(I.deleteDraft(c.state, c.id), draft.id, TODAY);
    expect(paid.invoices.find((i) => i.id === draft.id)!.status).toBe('payee');
  });
  it('corrige un tarif qui commence le jour même et simule son effet', () => {
    const wrong: TariffGrid = { ...structuredClone(state.grids[0]), id: 'x', startDate: TODAY, preparationCents: 9900 };
    const s = addGrid(addGrid(state, wrong), { ...wrong, id: 'y', preparationCents: 300 });
    expect(s.grids.filter((g) => g.startDate === TODAY).map((g) => g.id)).toEqual(['y']);
    expect(s.grids).toHaveLength(3);
    // Le jeu de départ n'a aucune préparation : on en ajoute pour mesurer l'effet du prix.
    const ready = { ...state, activity: state.activity.map((l) => ({ ...l, prepared: 1 })) };
    const same = simulateGrid(ready, state.grids[0], TODAY);
    expect(same.afterCents).toBe(same.beforeCents);
    const prepared = [...A.buildStats(ready).values()].filter((x) => Number(x.storeId.slice(1)) <= 5 && x.date >= '2026-11-27').reduce((a, x) => a + x.prepared, 0);
    const up = simulateGrid(ready, s.grids[2], TODAY);
    expect(up.afterCents - up.beforeCents).toBe(prepared * 100);
    // La journée en cours, incomplète, n'entre pas dans la simulation.
    const withToday = E.applyEntry(ready, E.quickToLines({ date: TODAY, storeId: 'm3', driverId: 'l5', quantities: { 'cargo-2h|simple': 9 }, prepared: 0 }));
    expect(simulateGrid(withToday, s.grids[2], TODAY)).toEqual(up);
  });
  it('un nouveau tarif ne touche ni les mois passés ni les factures', () => {
    const g: TariffGrid = { ...structuredClone(state.grids[0]), id: 'x', startDate: TODAY, preparationCents: 9900 };
    expect(checkNewGrid('2026-12-24', TODAY)).toContain('gardent leur prix');
    expect(checkNewGrid(TODAY, TODAY)).toBeNull();
    const s = addGrid(state, g);
    expect(A.buildStats(s)).toEqual(stats);
    expect(I.buildInvoiceLines(s, 'c1', '2026-11')).toEqual(inv.lines);
    expect(removeFutureGrid(s, 'x', TODAY)).toEqual(s);
  });
});

describe('planning et véhicules', () => {
  const h = { start: '09:00', end: '20:00' };
  it('trouve les plages non couvertes', () => {
    expect(O.uncovered(h, [{ start: '14:00', end: '20:00' }, { start: '09:00', end: '15:00' }])).toEqual([]);
    expect(O.uncovered(h, [{ start: '10:00', end: '12:00' }, { start: '14:00', end: '19:30' }])).toEqual([{ start: '09:00', end: '10:00' }, { start: '12:00', end: '14:00' }, { start: '19:30', end: '20:00' }]);
    expect(O.uncovered(h, [])).toEqual([h]);
    expect(O.uncovered(null, [])).toEqual([]);
    expect(O.uncovered(h, [{ start: '20:30', end: '22:00' }])).toEqual([h]);
  });
  it('refuse un créneau qui chevauche ou un relevé en baisse', () => {
    const s = state.shifts[0];
    expect(O.checkShift({ ...s, id: 'z', start: '10:00', end: '11:00' }, state.shifts)).toContain('déjà prévu');
    expect(O.checkShift({ ...s, start: '10:00', end: '09:00' }, [])).toContain('après');
    const v = state.vehicles[0];
    expect(O.checkReading(v, TODAY, 21539, TODAY)).toContain('refusé');
    expect(O.checkReading(v, TODAY, 21540, TODAY)).toBeNull();
  });
});
