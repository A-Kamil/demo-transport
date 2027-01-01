import { addDays, addMonths, formatDate, holidayName, monthEnd, monthOf, monthStart, range, weekday, weekStart } from './dates';
import { formatInt } from './money';
import { priceLine } from './pricing';
import type { ActivityLine, Cents, DemoState, Driver, IsoDate, Month } from './types';

export interface DayStat {
  date: IsoDate;
  storeId: string;
  driverId: string;
  deliveries: number;
  prepared: number;
  revenueCents: Cents;
  unpriced: number;
}
export const statKey = (date: IsoDate, storeId: string, driverId: string) => `${date}|${storeId}|${driverId}`;

/** Une ligne par date, magasin et livreur : la base de tous les totaux. */
export function buildStats(state: Pick<DemoState, 'activity' | 'stores' | 'grids'>): Map<string, DayStat> {
  const clientOf = new Map(state.stores.map((s) => [s.id, s.clientId]));
  const out = new Map<string, DayStat>();
  for (const l of state.activity) {
    const key = statKey(l.date, l.storeId, l.driverId);
    let s = out.get(key);
    if (!s) out.set(key, (s = { date: l.date, storeId: l.storeId, driverId: l.driverId, deliveries: 0, prepared: 0, revenueCents: 0, unpriced: 0 }));
    const p = priceLine(l, clientOf.get(l.storeId) ?? '', state.grids);
    s.deliveries += l.deliveries;
    s.prepared += l.prepared;
    s.revenueCents += p.totalCents;
    if (p.status === 'hors-grille') s.unpriced += l.deliveries;
  }
  return out;
}

export interface Totals { deliveries: number; prepared: number; revenueCents: Cents; targets: number; rate: number | null }

/** Livraisons d'un livreur sur la journée, tous magasins confondus. */
export const dayKey = (s: Pick<DayStat, 'date' | 'driverId'>) => `${s.date}|${s.driverId}`;
export function deliveriesPerDay(stats: Iterable<DayStat>): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of stats) out.set(dayKey(s), (out.get(dayKey(s)) ?? 0) + s.deliveries);
  return out;
}
/** Un livreur passé par plusieurs magasins n'a qu'un objectif : il se répartit selon ses livraisons dans chacun. */
export const targetShare = (s: DayStat, target: number, perDay: Map<string, number>): number => {
  const day = perDay.get(dayKey(s));
  return day ? (target * s.deliveries) / day : target;
};

export interface Mismatch { date: IsoDate; drivers: number; stores: number }
/** Jours saisis séparément par livreur et par magasin, et dont les deux totaux diffèrent. */
export function mismatches(stats: Iterable<DayStat>, from: IsoDate, to: IsoDate): Mismatch[] {
  const days = new Map<string, Mismatch>();
  for (const s of stats) {
    if (s.date < from || s.date > to) continue;
    const d = days.get(s.date) ?? { date: s.date, drivers: 0, stores: 0 };
    if (s.driverId) d.drivers += s.deliveries;
    if (s.storeId) d.stores += s.deliveries;
    days.set(s.date, d);
  }
  return [...days.values()].filter((d) => d.drivers !== d.stores).sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Livraisons, préparations et chiffre d'affaires viennent des magasins ; le taux d'activité vient des livreurs.
 * Passer toutes les statistiques du jour, même pour un seul magasin : l'objectif se répartit entre magasins.
 */
export function totals(stats: Iterable<DayStat>, drivers: Driver[], from: IsoDate, to: IsoDate, storeId?: string | null): Totals {
  const target = new Map(drivers.map((d) => [d.id, d.dailyTarget]));
  const inPeriod = [...stats].filter((s) => s.date >= from && s.date <= to);
  const perDay = deliveriesPerDay(inPeriod);
  const t = { deliveries: 0, prepared: 0, revenueCents: 0, targets: 0 };
  let byDrivers = 0;
  for (const s of inPeriod) {
    if (storeId && s.storeId !== storeId) continue;
    if (s.storeId) {
      t.deliveries += s.deliveries;
      t.prepared += s.prepared;
      t.revenueCents += s.revenueCents;
    }
    if (!s.driverId) continue;
    byDrivers += s.deliveries;
    t.targets += targetShare(s, target.get(s.driverId) ?? 0, perDay);
  }
  // Magasin saisi en partie sans livreur : un taux calculé sur quelques livreurs seulement serait trompeur.
  if (storeId && byDrivers !== t.deliveries) return { ...t, targets: 0, rate: null };
  return { ...t, rate: t.targets ? byDrivers / t.targets : null };
}

export type Level = 'faible' | 'moyen' | 'bon';
export function activityLevel(rate: number): Level {
  return rate < 0.6 ? 'faible' : rate < 0.85 ? 'moyen' : 'bon';
}
export const LEVEL_LABEL: Record<Level, string> = { faible: 'Faible', moyen: 'À surveiller', bon: 'Bon' };
/** Arrondi vers le bas : 59,9 % ne doit pas s'afficher « 60 % » en rouge. */
export const ratePercent = (rate: number): number => Math.floor(rate * 100 + 1e-9);

export type Granularity = 'jour' | 'semaine' | 'mois';
export interface Period { from: IsoDate; to: IsoDate }
export function periodOf(g: Granularity, anchor: IsoDate): Period {
  if (g === 'jour') return { from: anchor, to: anchor };
  if (g === 'semaine') return { from: weekStart(anchor), to: addDays(weekStart(anchor), 6) };
  return { from: monthStart(monthOf(anchor)), to: monthEnd(monthOf(anchor)) };
}
export function shiftAnchor(g: Granularity, anchor: IsoDate, n: number): IsoDate {
  if (g !== 'mois') return addDays(anchor, g === 'jour' ? n : 7 * n);
  const m = addMonths(monthOf(anchor), n);
  const wanted = `${m}-${anchor.slice(8)}`;
  return wanted > monthEnd(m) ? monthEnd(m) : wanted;
}

/**
 * Période de comparaison, limitée au même nombre de jours écoulés : un mois entamé se compare
 * au début du mois précédent. Un jour se compare au même jour de la semaine précédente.
 */
export function comparison(g: Granularity, anchor: IsoDate, lastActual: IsoDate): { current: Period; previous: Period } {
  const p = periodOf(g, anchor);
  const current = { from: p.from, to: p.to < lastActual ? p.to : lastActual };
  if (g !== 'mois') return { current, previous: { from: addDays(p.from, -7), to: addDays(current.to, -7) } };
  const m = addMonths(monthOf(anchor), -1);
  if (current.to === p.to) return { current, previous: { from: monthStart(m), to: monthEnd(m) } };
  const to = `${m}-${current.to.slice(8)}`;
  return { current, previous: { from: monthStart(m), to: to > monthEnd(m) ? monthEnd(m) : to } };
}

/** Dernier jour qui porte une activité, sans dépasser aujourd'hui. */
export function lastActualDate(activity: ActivityLine[], today: IsoDate): IsoDate {
  let last = '';
  for (const l of activity) if (l.date <= today && l.date > last) last = l.date;
  return last || today;
}

export interface Forecast { deliveries: number; revenueCents: Cents }

/** Moyenne des 4 derniers mêmes jours de la semaine déjà écoulés, pour un magasin. */
export function forecastStore(byStoreDay: Map<string, Forecast>, storeId: string, date: IsoDate, today: IsoDate): Forecast {
  let d = addDays(date, -7);
  while (d >= today) d = addDays(d, -7);
  let deliveries = 0, revenue = 0;
  for (let i = 0; i < 4; i++, d = addDays(d, -7)) {
    const s = byStoreDay.get(`${d}|${storeId}`);
    deliveries += s?.deliveries ?? 0;
    revenue += s?.revenueCents ?? 0;
  }
  return { deliveries: deliveries / 4, revenueCents: Math.round(revenue / 4) };
}

export interface SeriesPoint { date: IsoDate; actual: Forecast | null; forecast: Forecast | null }

/** Un jour porte soit du réalisé, soit du prévu, jamais les deux. */
export function buildSeries(stats: Iterable<DayStat>, storeIds: string[], activeIds: string[], from: IsoDate, to: IsoDate, today: IsoDate): SeriesPoint[] {
  const byStoreDay = new Map<string, Forecast>();
  for (const s of stats) {
    const k = `${s.date}|${s.storeId}`;
    const cur = byStoreDay.get(k) ?? { deliveries: 0, revenueCents: 0 };
    byStoreDay.set(k, { deliveries: cur.deliveries + s.deliveries, revenueCents: cur.revenueCents + s.revenueCents });
  }
  const add = (a: Forecast, b?: Forecast) => ({ deliveries: a.deliveries + (b?.deliveries ?? 0), revenueCents: a.revenueCents + (b?.revenueCents ?? 0) });
  return range(from, to).map((date) => {
    const zero = { deliveries: 0, revenueCents: 0 };
    const hasData = storeIds.some((id) => byStoreDay.has(`${date}|${id}`));
    if (date < today || hasData) {
      return { date, actual: storeIds.reduce((a, id) => add(a, byStoreDay.get(`${date}|${id}`)), zero), forecast: null };
    }
    const ids = storeIds.filter((id) => activeIds.includes(id));
    return { date, actual: null, forecast: ids.reduce((a, id) => add(a, forecastStore(byStoreDay, id, date, today)), zero) };
  });
}

/** Le livreur est-il attendu ce jour-là ? Un jour sans aucun créneau au planning, tous le sont. */
export function expectedOn(state: Pick<DemoState, 'shifts'>): (driverId: string, date: IsoDate) => boolean {
  const planned = new Set(state.shifts.flatMap((s) => [s.date, `${s.date}|${s.driverId}`]));
  return (driverId, date) => !planned.has(date) || planned.has(`${date}|${driverId}`);
}

/**
 * Jours ouvrés (lundi à samedi, hors fériés) des 14 derniers jours sans aucune saisie, pour les livreurs attendus.
 */
export function missingEntries(state: DemoState, stats: Map<string, DayStat>, today: IsoDate): { date: IsoDate; driver: Driver }[] {
  const seen = new Set([...stats.values()].map((s) => `${s.date}|${s.driverId}`));
  const expected = expectedOn(state);
  const openStores = new Set(state.stores.filter((s) => !s.archived).map((s) => s.id));
  const drivers = state.drivers.filter((d) => !d.archived && openStores.has(d.storeId));
  return range(addDays(today, -13), today)
    .filter((d) => weekday(d) !== 6 && !holidayName(d))
    .flatMap((date) => drivers.filter((d) => !seen.has(`${date}|${d.id}`) && expected(d.id, date)).map((driver) => ({ date, driver })))
    .reverse();
}

/** La journée en cours n'est pas un oubli : elle est comptée à part. */
export function entriesToDo(state: DemoState, stats: Map<string, DayStat>, today: IsoDate) {
  const all = missingEntries(state, stats, today);
  return { today: all.filter((m) => m.date === today), forgotten: all.filter((m) => m.date < today) };
}

/** Livraisons hors grille sans prix, ni dans l'activité ni dans un brouillon de facture. */
export function unpricedLines(state: DemoState): ActivityLine[] {
  const inDraft = new Set(state.invoices.filter((i) => i.status === 'brouillon').flatMap((i) => i.lines.filter((l) => l.activityId && l.unitCents !== null).map((l) => l.activityId)));
  return state.activity.filter((l) => l.band === 'hors' && l.manualCents === undefined && !inDraft.has(l.id)).sort((a, b) => b.date.localeCompare(a.date));
}

export interface InvoiceToIssue { clientId: string; month: Month }
/** Mois terminés avec de l'activité et sans facture émise. */
export function invoicesToIssue(state: DemoState, today: IsoDate): InvoiceToIssue[] {
  const clientOf = new Map(state.stores.map((s) => [s.id, s.clientId]));
  const found = new Set<string>();
  for (const l of state.activity) if (l.storeId && monthOf(l.date) < monthOf(today)) found.add(`${monthOf(l.date)}|${clientOf.get(l.storeId)}`);
  for (const i of state.invoices) if (i.status !== 'brouillon') found.delete(`${i.month}|${i.clientId}`);
  return [...found].sort().map((k) => ({ month: k.slice(0, 7), clientId: k.slice(8) }));
}

/** Message court, sans aucun montant : il peut circuler dans un groupe. */
export function whatsappReport(state: DemoState, stats: Map<string, DayStat>, date: IsoDate, companyName: string): string {
  const all = totals(stats.values(), state.drivers, date, date);
  const lines = [`Bilan du ${formatDate(date)} - ${companyName}`];
  if (!all.deliveries && !all.prepared && all.rate === null) return `${lines[0]}\nAucune activité saisie.`;
  lines.push(`${formatInt(all.deliveries)} livraisons, ${formatInt(all.prepared)} préparations`);
  if (all.rate !== null) lines.push(`Activité moyenne : ${ratePercent(all.rate)} %`);
  const perDay = deliveriesPerDay(stats.values());
  for (const store of state.stores) {
    const own = [...stats.values()].filter((s) => s.date === date && s.storeId === store.id);
    if (!own.length) { if (!store.archived) lines.push('', `${store.name} : pas de saisie`); continue; }
    const t = totals(stats.values(), state.drivers, date, date, store.id);
    lines.push('', `${store.name} : ${t.deliveries} livraisons, ${t.prepared} préparations`);
  }
  const active = state.drivers.filter((d) => perDay.has(dayKey({ date, driverId: d.id })));
  if (active.length) lines.push('', 'Livreurs :');
  for (const d of active) {
    const n = perDay.get(dayKey({ date, driverId: d.id }))!;
    lines.push(`- ${d.name} : ${n} (${ratePercent(n / d.dailyTarget)} %)`);
  }
  return lines.join('\n');
}
