import { monthOf } from './dates';
import { shareOf } from './money';
import { BANDS, bandLabel, classLabel, PARCEL_CLASSES, priceLine } from './pricing';
import type { Cents, DemoState, Invoice, InvoiceBasis, InvoiceLine, IsoDate, Month } from './types';

/** Lignes calculées depuis l'activité, groupées par magasin, tranche, type de jour et prix unitaire. */
export function buildInvoiceLines(state: DemoState, clientId: string, month: Month): InvoiceLine[] {
  const groups = new Map<string, InvoiceLine & { sort: string }>();
  const add = (key: string, sort: string, line: Omit<InvoiceLine, 'id'>) => {
    const g = groups.get(key);
    if (g) g.quantity += line.quantity;
    else groups.set(key, { ...line, id: key, sort });
  };
  state.stores.forEach((store, si) => {
    if (store.clientId !== clientId) return;
    for (const l of state.activity) {
      if (l.storeId !== store.id || monthOf(l.date) !== month) continue;
      const p = priceLine(l, clientId, state.grids);
      const dayType = p.surcharge ? 'majore' : 'normal';
      const s = String(si).padStart(3, '0');
      if (l.band === 'hors') {
        const distance = l.distanceM ? ` (${String(l.distanceM / 1000).replace('.', ',')} km${l.orderNo ? `, ${l.orderNo}` : ''})` : '';
        add(`h-${l.id}`, `${s}-2-${l.date}`, { storeName: store.name, label: `Livraison hors grille${distance}`, dayType, quantity: l.deliveries, unitCents: p.unitCents, activityId: l.id });
      } else if (l.band && l.parcelClass) {
        const b = BANDS.findIndex((x) => x.id === l.band), c = PARCEL_CLASSES.findIndex((x) => x.id === l.parcelClass);
        add(`${store.id}-${dayType}-${l.band}-${l.parcelClass}-${p.unitCents}`, `${s}-${p.surcharge ? 1 : 0}-${String(b).padStart(2, '0')}${c}-${p.unitCents}`,
          { storeName: store.name, label: `Livraison ${bandLabel(l.band)}, ${classLabel(l.parcelClass)}`, dayType, quantity: l.deliveries, unitCents: p.unitCents });
      }
      if (l.prepared) {
        add(`${store.id}-prep-${p.prepUnitCents}`, `${s}-3-${p.prepUnitCents}`,
          { storeName: store.name, label: 'Préparation de commande', dayType: null, quantity: l.prepared, unitCents: p.prepUnitCents });
      }
    }
  });
  return [...groups.values()].sort((a, b) => a.sort.localeCompare(b.sort)).map(({ sort: _sort, ...l }) => l);
}

export interface InvoiceTotals { htCents: Cents; vatCents: Cents; ttcCents: Cents; missingPrices: number }
export function invoiceTotals(inv: Pick<Invoice, 'lines' | 'vatBp'>): InvoiceTotals {
  const htCents = inv.lines.reduce((a, l) => a + l.quantity * (l.unitCents ?? 0), 0);
  const vatCents = shareOf(htCents, inv.vatBp);
  return { htCents, vatCents, ttcCents: htCents + vatCents, missingPrices: inv.lines.filter((l) => l.unitCents === null).length };
}

const basisOf = (lines: InvoiceLine[]): InvoiceBasis => ({
  // Triée : réimporter la même journée change l'ordre des lignes, pas la facture.
  key: lines.map((l) => `${l.id}:${l.quantity}:${l.unitCents}`).sort().join(';'),
  htCents: invoiceTotals({ lines, vatBp: 0 }).htCents,
});

export interface ActivityGap { invoicedCents: Cents; actualCents: Cents }
/**
 * L'activité a-t-elle changé depuis que la facture a été calculée ? On compare à l'activité prise en compte,
 * pas aux lignes : une retouche volontaire du brouillon n'est pas un écart.
 */
export function activityGap(state: DemoState, inv: Invoice): ActivityGap | null {
  if (inv.replacedById) return null;
  const now = basisOf(buildInvoiceLines(state, inv.clientId, inv.month));
  return now.key === inv.basis.key ? null : { invoicedCents: inv.basis.htCents, actualCents: now.htCents };
}
/** Factures émises ou payées dont l'activité a changé depuis. */
export const invoicesToCorrect = (state: DemoState): Invoice[] =>
  state.invoices.filter((i) => i.status !== 'brouillon' && activityGap(state, i) !== null);

/** Solde l'écart d'une facture payée, réglé avec le client en dehors de la démo. Les lignes ne changent pas. */
export const settleGap = (state: DemoState, id: string): DemoState =>
  patch(state, id, (i) => (i.status === 'payee' ? { ...i, basis: basisOf(buildInvoiceLines(state, i.clientId, i.month)) } : i));

/** Aligne un brouillon sur l'activité : lignes refaites (prix hors grille gardés), ou gardées telles quelles en connaissance de cause. */
export function syncDraft(state: DemoState, id: string, keepLines = false): DemoState {
  return patch(state, id, (i) => {
    if (i.status !== 'brouillon') return i;
    const typed = new Map(i.lines.filter((l) => l.activityId).map((l) => [l.activityId!, l.unitCents]));
    const lines = buildInvoiceLines(state, i.clientId, i.month);
    return { ...i, basis: basisOf(lines), lines: keepLines ? i.lines : lines.map((l) => ({ ...l, unitCents: (l.activityId ? typed.get(l.activityId) : null) ?? l.unitCents })) };
  });
}

const nextId = (state: DemoState) => `f${state.invoices.reduce((a, i) => Math.max(a, Number(i.id.slice(1))), 0) + 1}`;
const patch = (state: DemoState, id: string, fn: (i: Invoice) => Invoice): DemoState =>
  ({ ...state, invoices: state.invoices.map((i) => (i.id === id ? fn(i) : i)) });

/** Facture qui compte pour ce donneur d'ordre et ce mois : un brouillon d'abord, sinon l'émise non remplacée. */
export function currentInvoice(state: DemoState, clientId: string, month: Month): Invoice | null {
  const own = state.invoices.filter((i) => i.clientId === clientId && i.month === month && !i.replacedById);
  return own.find((i) => i.status === 'brouillon') ?? own[0] ?? null;
}

export function createDraft(state: DemoState, clientId: string, month: Month, today: IsoDate, vatBp: number): { state: DemoState; id: string } {
  const existing = currentInvoice(state, clientId, month);
  if (existing) return { state, id: existing.id };
  const id = nextId(state);
  const client = state.clients.find((c) => c.id === clientId)!;
  const lines = buildInvoiceLines(state, clientId, month);
  const inv: Invoice = {
    id, clientId, clientName: client.name, month, status: 'brouillon', number: null, createdOn: today, issuedOn: null, paidOn: null,
    vatBp, lines, basis: basisOf(lines), replacesId: null, replacedById: null,
  };
  return { state: { ...state, invoices: [...state.invoices, inv] }, id };
}

/** Modifie un brouillon. Une facture émise ou payée est rendue telle quelle. */
export function editDraft(state: DemoState, id: string, change: Partial<Pick<Invoice, 'lines' | 'vatBp'>>): DemoState {
  return patch(state, id, (i) => (i.status === 'brouillon' ? { ...i, ...change } : i));
}

/** Prix d'une livraison hors grille : reporté dans l'activité et dans les brouillons qui la contiennent. */
export function setManualPrice(state: DemoState, activityId: string, cents: Cents): DemoState {
  const drafts = state.invoices.filter((i) => i.status === 'brouillon' && i.lines.some((l) => l.activityId === activityId));
  const upToDate = drafts.filter((i) => !activityGap(state, i));
  const next: DemoState = {
    ...state,
    activity: state.activity.map((l) => (l.id === activityId && l.band === 'hors' ? { ...l, manualCents: cents } : l)),
    invoices: state.invoices.map((i) => (i.status !== 'brouillon' ? i : { ...i, lines: i.lines.map((l) => (l.activityId === activityId ? { ...l, unitCents: cents } : l)) })),
  };
  return upToDate.reduce((s, i) => syncDraft(s, i.id, true), next);
}

export function canIssue(inv: Invoice): string | null {
  if (inv.status !== 'brouillon') return 'Cette facture est déjà émise.';
  if (!inv.lines.length) return 'La facture est vide.';
  const n = invoiceTotals(inv).missingPrices;
  return n ? `${n} livraison${n > 1 ? 's' : ''} hors grille sans prix : saisissez le prix avant d'émettre.` : null;
}

/** Le numéro n'est attribué qu'à l'émission, pour une suite sans trou. */
export function issueInvoice(state: DemoState, id: string, date: IsoDate, prefix: string): DemoState {
  const inv = state.invoices.find((i) => i.id === id);
  if (!inv || canIssue(inv) || activityGap(state, inv)) return state;
  // Les prix hors grille du brouillon n'entrent dans l'activité qu'ici : supprimer un brouillon ne laisse aucune trace.
  const prices = new Map(inv.lines.filter((l) => l.activityId).map((l) => [l.activityId!, l.unitCents!]));
  const priced = prices.size === 0 ? state : syncDraft({
    ...state, activity: state.activity.map((l) => (l.band === 'hors' && prices.has(l.id) ? { ...l, manualCents: prices.get(l.id)! } : l)),
  }, id, true);
  const head = `${prefix}-${date.slice(0, 4)}-`;
  const last = state.invoices.reduce((a, i) => (i.number?.startsWith(head) ? Math.max(a, Number(i.number.slice(head.length))) : a), 0);
  const issued = patch(priced, id, (i) => ({ ...i, status: 'emise', number: head + String(last + 1).padStart(4, '0'), issuedOn: date }));
  return inv.replacesId ? patch(issued, inv.replacesId, (i) => ({ ...i, replacedById: id })) : issued;
}

export const pendingCorrection = (state: DemoState, id: string): Invoice | undefined =>
  state.invoices.find((i) => i.replacesId === id && i.status === 'brouillon');

/** Pas de paiement pendant une correction : la rectificative réclamerait la somme une seconde fois. */
export const payInvoice = (state: DemoState, id: string, date: IsoDate): DemoState =>
  pendingCorrection(state, id) ? state : patch(state, id, (i) => (i.status === 'emise' && !i.replacedById ? { ...i, status: 'payee', paidOn: date } : i));

/** Rattrape un « Marquer payée » cliqué par erreur : la facture redevient émise, rien d'autre ne change. */
export const cancelPayment = (state: DemoState, id: string): DemoState =>
  patch(state, id, (i) => (i.status === 'payee' ? { ...i, status: 'emise', paidOn: null } : i));

/** Prépare une facture rectificative. L'originale reste valable tant que la nouvelle n'est pas émise. */
export function correctInvoice(state: DemoState, id: string, today: IsoDate): { state: DemoState; id: string } {
  const src = state.invoices.find((i) => i.id === id);
  if (!src || src.status !== 'emise' || src.replacedById) return { state, id };
  const pending = state.invoices.find((i) => i.replacesId === id);
  if (pending) return { state, id: pending.id };
  const newId = nextId(state);
  const inv: Invoice = { ...structuredClone(src), id: newId, status: 'brouillon', number: null, createdOn: today, issuedOn: null, replacesId: id };
  return { state: { ...state, invoices: [...state.invoices, inv] }, id: newId };
}

export const deleteDraft = (state: DemoState, id: string): DemoState =>
  ({ ...state, invoices: state.invoices.filter((i) => i.id !== id || i.status !== 'brouillon') });
