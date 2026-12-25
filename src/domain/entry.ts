import { statKey } from './activity';
import { formatDate, monthOf } from './dates';
import type { ActivityLine, Band, DemoState, Invoice, IsoDate, ParcelClass } from './types';

export interface QuickEntry {
  date: IsoDate;
  storeId: string;
  driverId: string;
  /** Clé : « tranche|classe de colis ». */
  quantities: Record<string, number>;
  prepared: number;
}
export const cellKey = (band: Band | 'hors', cls: ParcelClass) => `${band}|${cls}`;

export function quickToLines(e: QuickEntry): ActivityLine[] {
  const base = { date: e.date, storeId: e.storeId, driverId: e.driverId, origin: 'saisie' as const };
  const id = (k: string) => `s-${statKey(e.date, e.storeId, e.driverId)}-${k}`;
  const lines: ActivityLine[] = Object.entries(e.quantities).filter(([, q]) => q > 0).map(([k, q]) => {
    const [band, parcelClass] = k.split('|') as [Band | 'hors', ParcelClass];
    return { ...base, id: id(k), band, parcelClass, deliveries: q, prepared: 0 };
  });
  if (e.prepared > 0) lines.push({ ...base, id: id('prep'), deliveries: 0, prepared: e.prepared });
  return lines;
}

export function checkQuick(e: QuickEntry, today: IsoDate): string | null {
  if (!e.date) return 'Choisissez une date.';
  if (e.date > today) return `La date ne peut pas dépasser aujourd'hui (${formatDate(today)}).`;
  if (!e.storeId) return 'Choisissez un magasin.';
  if (!e.driverId) return 'Choisissez un livreur.';
  const all = [...Object.values(e.quantities), e.prepared];
  if (all.some((q) => !Number.isInteger(q) || q < 0 || q > 999)) return 'Les quantités doivent être des nombres entiers entre 0 et 999.';
  const deliveries = Object.values(e.quantities).reduce((a, b) => a + b, 0);
  if (!deliveries) return 'Saisissez au moins une livraison.';
  if (e.prepared > deliveries) return `Commandes préparées (${e.prepared}) : ce nombre dépasse celui des livraisons (${deliveries}).`;
  return null;
}

export interface Conflict { key: string; date: IsoDate; storeId: string; driverId: string; deliveries: number }

/** Saisies déjà présentes pour la même date, le même magasin et le même livreur. */
export function findConflicts(activity: ActivityLine[], incoming: ActivityLine[]): Conflict[] {
  const keys = new Set(incoming.map((l) => statKey(l.date, l.storeId, l.driverId)));
  const out = new Map<string, Conflict>();
  for (const l of activity) {
    const key = statKey(l.date, l.storeId, l.driverId);
    if (!keys.has(key)) continue;
    const c = out.get(key) ?? { key, date: l.date, storeId: l.storeId, driverId: l.driverId, deliveries: 0 };
    c.deliveries += l.deliveries;
    out.set(key, c);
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
  const groups = new Set(incoming.map((l) => statKey(l.date, l.storeId, l.driverId)));
  const kept = new Set(incoming.filter((l) => l.orderNo).map(priceKey));
  return activity.filter((l) => l.manualCents !== undefined && groups.has(statKey(l.date, l.storeId, l.driverId)) && !kept.has(priceKey(l)));
}

/** Remplace toujours, n'additionne jamais : l'écran doit avoir demandé l'accord avant. */
export function applyEntry(state: DemoState, incoming: ActivityLine[]): DemoState {
  const keys = new Set(incoming.map((l) => statKey(l.date, l.storeId, l.driverId)));
  const prices = manualPrices(state.activity);
  return { ...state, activity: [...state.activity.filter((l) => !keys.has(statKey(l.date, l.storeId, l.driverId))), ...incoming.map((l) => withManualPrice(l, prices))] };
}

/** Efface la journée d'un livreur dans un magasin, pour rattraper une saisie à la mauvaise date ou au mauvais livreur. */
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
