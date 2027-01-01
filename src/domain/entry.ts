import { statKey } from './activity';
import { formatDate, monthOf } from './dates';
import type { ActivityLine, Band, DemoState, Invoice, IsoDate, ParcelClass } from './types';

/** Saisie par magasin. « driverId » vide : le livreur n'est pas précisé. */
export interface QuickEntry {
  date: IsoDate;
  storeId: string;
  driverId: string;
  /** Clé : « tranche|nombre de bacs ». */
  quantities: Record<string, number>;
  prepared: number;
}
export const cellKey = (band: Band, cls: ParcelClass) => `${band}|${cls}`;

export function quickToLines(e: QuickEntry): ActivityLine[] {
  const base = { date: e.date, storeId: e.storeId, driverId: e.driverId, origin: 'saisie' as const };
  const id = (k: string) => `s-${statKey(e.date, e.storeId, e.driverId)}-${k}`;
  const lines: ActivityLine[] = Object.entries(e.quantities).filter(([, q]) => q > 0).map(([k, q]) => {
    const [band, parcelClass] = k.split('|') as [Band, ParcelClass];
    return { ...base, id: id(k), band, parcelClass, deliveries: q, prepared: 0 };
  });
  if (e.prepared > 0) lines.push({ ...base, id: id('prep'), deliveries: 0, prepared: e.prepared });
  return lines;
}

export function checkQuick(e: QuickEntry, today: IsoDate): string | null {
  if (!e.date) return 'Choisissez une date.';
  if (e.date > today) return `La date ne peut pas dépasser aujourd'hui (${formatDate(today)}).`;
  if (!e.storeId) return 'Choisissez un magasin.';
  const all = [...Object.values(e.quantities), e.prepared];
  if (all.some((q) => !Number.isInteger(q) || q < 0 || q > 999)) return 'Les quantités doivent être des nombres entiers entre 0 et 999.';
  const deliveries = Object.values(e.quantities).reduce((a, b) => a + b, 0);
  if (!deliveries) return 'Saisissez au moins une livraison.';
  if (e.prepared > deliveries) return `Commandes préparées (${e.prepared}) : ce nombre dépasse celui des livraisons (${deliveries}).`;
  return null;
}

/** Livraisons du jour par livreur, sans magasin. Clé : livreur. */
export interface DriverEntry { date: IsoDate; counts: Record<string, number> }
export function driverEntryToLines(e: DriverEntry): ActivityLine[] {
  return Object.entries(e.counts).filter(([, n]) => n > 0).map(([driverId, n]) => driverOnly(e.date, driverId, n));
}
const driverOnly = (date: IsoDate, driverId: string, deliveries: number): ActivityLine =>
  ({ id: `s-${statKey(date, '', driverId)}-livreur`, date, storeId: '', driverId, origin: 'saisie', deliveries, prepared: 0 });

export function checkDrivers(e: DriverEntry, today: IsoDate): string | null {
  if (!e.date) return 'Choisissez une date.';
  if (e.date > today) return `La date ne peut pas dépasser aujourd'hui (${formatDate(today)}).`;
  const all = Object.values(e.counts);
  if (all.some((n) => !Number.isInteger(n) || n < 0 || n > 999)) return 'Les quantités doivent être des nombres entiers entre 0 et 999.';
  return all.some((n) => n > 0) ? null : 'Saisissez les livraisons d\'au moins un livreur.';
}

type Side = 'livreur' | 'magasin' | 'tout';
/**
 * Ce qu'une nouvelle saisie remplace dans une ligne existante.
 * Une saisie par livreur ne remplace que le côté livreur, une saisie par magasin que le côté magasin :
 * l'autre côté est gardé. Un import, qui connaît les deux, remplace aussi les saisies faites d'un seul côté.
 */
export function replacedSide(incoming: ActivityLine[]): (old: ActivityLine) => Side | null {
  const keys = new Set(incoming.map((l) => statKey(l.date, l.storeId, l.driverId)));
  const both = incoming.filter((l) => l.storeId && l.driverId);
  const oneSided = new Set(both.flatMap((l) => [statKey(l.date, l.storeId, ''), statKey(l.date, '', l.driverId)]));
  return (old) => {
    const own = statKey(old.date, old.storeId, old.driverId);
    if (keys.has(own) || oneSided.has(own)) return 'tout';
    if (!old.storeId || !old.driverId) return null;
    const driver = keys.has(statKey(old.date, '', old.driverId)), store = keys.has(statKey(old.date, old.storeId, ''));
    return driver && store ? 'tout' : driver ? 'livreur' : store ? 'magasin' : null;
  };
}

export interface Conflict { key: string; date: IsoDate; storeId: string; driverId: string; deliveries: number }

/** Saisies déjà présentes que la nouvelle va remplacer. */
export function findConflicts(activity: ActivityLine[], incoming: ActivityLine[]): Conflict[] {
  const sideOf = replacedSide(incoming);
  const keys = new Set(incoming.map((l) => statKey(l.date, l.storeId, l.driverId)));
  const out = new Map<string, Conflict>();
  const add = (l: ActivityLine, storeId: string, driverId: string) => {
    const key = statKey(l.date, storeId, driverId);
    const c = out.get(key) ?? { key, date: l.date, storeId, driverId, deliveries: 0 };
    c.deliveries += l.deliveries;
    out.set(key, c);
  };
  for (const l of activity) {
    if (!sideOf(l)) continue;
    const driver = keys.has(statKey(l.date, '', l.driverId)), store = keys.has(statKey(l.date, l.storeId, ''));
    if (l.driverId && driver) add(l, '', l.driverId);
    if (l.storeId && store) add(l, l.storeId, '');
    if (!(l.driverId && driver) && !(l.storeId && store)) add(l, l.storeId, l.driverId);
  }
  return [...out.values()];
}

const priceKey = (l: ActivityLine) => `${l.storeId}|${l.orderNo}|${l.distanceM}`;
/** Prix hors grille déjà saisis, par commande et distance. En saisie rapide rien n'identifie la livraison : le prix est redemandé. */
export const manualPrices = (activity: ActivityLine[]): Map<string, number> =>
  new Map(activity.filter((l) => l.orderNo && l.manualCents !== undefined).map((l) => [priceKey(l), l.manualCents!]));
export function withManualPrice(line: ActivityLine, prices: Map<string, number>): ActivityLine {
  const cents = line.orderNo && line.band === 'hors' && line.manualCents === undefined ? prices.get(priceKey(line)) : undefined;
  return cents === undefined ? line : { ...line, manualCents: cents };
}
/** Prix hors grille qui seraient effacés : la commande n'est plus là, ou sa distance a changé. */
export function lostPrices(activity: ActivityLine[], incoming: ActivityLine[]): ActivityLine[] {
  const sideOf = replacedSide(incoming);
  const kept = new Set(incoming.filter((l) => l.orderNo).map(priceKey));
  return activity.filter((l) => { const side = sideOf(l); return l.manualCents !== undefined && (side === 'tout' || side === 'magasin') && !kept.has(priceKey(l)); });
}

/** Remplace toujours, n'additionne jamais : l'écran doit avoir demandé l'accord avant. */
export function applyEntry(state: DemoState, incoming: ActivityLine[]): DemoState {
  const sideOf = replacedSide(incoming);
  const prices = manualPrices(state.activity);
  const kept: ActivityLine[] = [];
  /** Livraisons dont le magasin est ressaisi : le livreur garde son compte. */
  const orphans = new Map<string, ActivityLine>();
  for (const l of state.activity) {
    const side = sideOf(l);
    if (!side) kept.push(l);
    else if (side === 'livreur') kept.push({ ...l, driverId: '' });
    else if (side === 'magasin' && l.deliveries) {
      const key = statKey(l.date, '', l.driverId);
      orphans.set(key, driverOnly(l.date, l.driverId, (orphans.get(key)?.deliveries ?? 0) + l.deliveries));
    }
  }
  const merged = kept.map((l) => {
    const extra = l.storeId ? undefined : orphans.get(statKey(l.date, '', l.driverId));
    if (!extra) return l;
    orphans.delete(statKey(l.date, '', l.driverId));
    return { ...l, deliveries: l.deliveries + extra.deliveries };
  });
  return { ...state, activity: [...merged, ...orphans.values(), ...incoming.map((l) => withManualPrice(l, prices))] };
}

/** Efface la journée d'un livreur dans un magasin (ou d'un seul des deux, si l'autre est vide), pour rattraper une saisie à la mauvaise date ou au mauvais livreur. */
export function removeEntry(state: DemoState, date: IsoDate, storeId: string, driverId: string): DemoState {
  const key = statKey(date, storeId, driverId);
  return { ...state, activity: state.activity.filter((l) => statKey(l.date, l.storeId, l.driverId) !== key) };
}

/** Factures déjà émises que cette saisie ne modifiera pas. */
export function issuedInvoicesFor(state: DemoState, incoming: ActivityLine[]): Invoice[] {
  const clientOf = new Map(state.stores.map((s) => [s.id, s.clientId]));
  const keys = new Set(incoming.map((l) => `${monthOf(l.date)}|${clientOf.get(l.storeId)}`));
  return state.invoices.filter((i) => i.status !== 'brouillon' && !i.replacedById && keys.has(`${i.month}|${i.clientId}`));
}
