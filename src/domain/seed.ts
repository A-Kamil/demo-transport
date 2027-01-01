import { demo, type OrderMix } from '../config/demo';
import { addDays, addMonths, diffDays, holidayName, monthOf, monthStart, range, weekday, weekStart, formatDate, monthEnd } from './dates';
import { IMPORT_COLUMNS, type Cell } from './importer';
import { buildInvoiceLines, createDraft, issueInvoice, payInvoice } from './invoices';
import { bandOf, classOf, MODES, OFF_GRID, SLOTS } from './pricing';
import { splitDay } from './split';
import type { ActivityLine, DemoState, IsoDate, Mode, Shift, Slot, Store } from './types';

export const STATE_VERSION = 5;

/** État relu du navigateur, ou null s'il est absent, illisible ou d'une version précédente. */
export function parseSaved(raw: string | null): DemoState | null {
  try {
    const saved = JSON.parse(raw ?? 'null') as DemoState | null;
    return saved?.version === STATE_VERSION && Array.isArray(saved.activity)
      // Absent des démos enregistrées avant l'écran « Paye » : on complète au lieu de tout effacer.
      ? { ...saved, payPerDeliveryCents: saved.payPerDeliveryCents ?? demo.payPerDeliveryCents } : null;
  } catch { return null; }
}

/** Tirage pseudo-aléatoire à graine fixe (xmur3 puis mulberry32). */
export function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (r: () => number, a: number, b: number) => a + Math.floor(r() * (b - a + 1));

type DemoDriver = (typeof demo.drivers)[number];
/** Commande générée : le mode et le délai servent au fichier d'exemple, la ligne d'activité n'en garde que la tranche. */
interface Order { line: ActivityLine; mode: Mode; slot: Slot }

/** Part du travail qu'un livreur prend dans son magasin. */
function capacity(driver: DemoDriver, date: IsoDate, today: IsoDate): number {
  if (driver.pattern === 'faible') return 0.3;
  // Livreur en forte hausse : montée progressive sur les 35 derniers jours.
  if (driver.pattern === 'hausse') return 0.35 + 1.05 * Math.max(0, Math.min(1, 1 - diffDays(today, date) / 35));
  return 1;
}
/** Les renforts ne viennent que le vendredi et le samedi. */
const worksOn = (driver: DemoDriver, date: IsoDate) => driver.pattern !== 'renfort' || weekday(date) === 4 || weekday(date) === 5;

function drawOrder(mix: OrderMix[], r: () => number) {
  let pick = r() * mix.reduce((a, m) => a + m.share, 0);
  const m = mix.find((x) => (pick -= x.share) < 0) ?? mix[mix.length - 1];
  const size = r();
  const wanted = size < 0.82 ? between(r, 1, 8) : size < 0.94 ? between(r, 9, 12) : between(r, 13, 20);
  return { mode: m.mode, slot: m.slot, distanceM: between(r, m.from, m.to) * 100, parcels: wanted <= m.maxParcels ? wanted : between(r, 1, Math.min(8, m.maxParcels)) };
}

/** Livraisons de chaque magasin pour un jour. Si le total du jour est fixé dans demo.ts, il est respecté exactement. */
function storeCounts(date: IsoDate, stores: typeof demo.stores): Map<string, number> {
  const fixed = demo.dayVolumes[date];
  const scale = fixed === undefined ? demo.weekdayFactors[weekday(date)] : fixed / stores.reduce((a, s) => a + s.volume, 0);
  const counts = new Map(stores.map((s) => {
    const r = rng(`${demo.seed}|volume|${date}|${s.id}`);
    const spread = fixed === undefined ? 0.85 + 0.3 * r() : 0.94 + 0.12 * r();
    return [s.id, Math.floor(s.volume * scale * spread + r())];
  }));
  if (fixed === undefined) return counts;
  // L'arrondi se rattrape sur les plus gros magasins, une livraison à la fois.
  const bySize = [...stores].sort((a, b) => b.volume - a.volume).slice(0, 4);
  let gap = fixed - [...counts.values()].reduce((a, b) => a + b, 0);
  for (let i = 0; gap !== 0; i++) {
    const id = bySize[i % bySize.length].id;
    const step = Math.sign(gap);
    if (counts.get(id)! + step < 0) continue;
    counts.set(id, counts.get(id)! + step);
    gap -= step;
  }
  return counts;
}

/** Journée de toute l'équipe. Ne dépend que de la date et des livreurs présents, donc stable d'une réinitialisation à l'autre. */
function dayOrders(date: IsoDate, today: IsoDate, drivers: DemoDriver[], stores = demo.stores): Order[] {
  const load = new Map(drivers.map((d) => [d.id, 0]));
  const orders: Order[] = [];
  const exact = demo.exactDays?.find((d) => d.date === date);
  const plan = exact && splitDay(exact.drivers, exact.stores, (id) => demo.drivers.find((d) => d.id === id)?.storeId);
  const counts = plan ? new Map(stores.map((s) => [s.id, plan.get(s.id)?.length ?? 0])) : storeCounts(date, stores);
  const give = (team: DemoDriver[], count: number) => {
    const cost = (d: DemoDriver) => (load.get(d.id)! + count) / capacity(d, date, today);
    const best = team.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    load.set(best.id, load.get(best.id)! + count);
    return best;
  };
  // D'abord les magasins qui ont leurs livreurs, puis les autres, confiés aux moins chargés.
  const teamOf = (storeId: string) => drivers.filter((d) => d.storeId === storeId);
  for (const store of [...stores].sort((a, b) => Number(!teamOf(a.id).length) - Number(!teamOf(b.id).length))) {
    const r = rng(`${demo.seed}|${date}|${store.id}`);
    const count = counts.get(store.id)!;
    const own = teamOf(store.id);
    // Hors de son magasin, un livreur prend une tournée entière plutôt qu'une commande isolée.
    const batch = own.length ? 1 : 7;
    let driver: DemoDriver | null = null;
    for (let i = 0; i < count; i++) {
      if (plan) driver = demo.drivers.find((d) => d.id === plan.get(store.id)![i])!;
      else if (!driver || i % batch === 0) driver = give(own.length ? own : drivers, Math.min(batch, count - i));
      const { mode, slot, distanceM, parcels } = drawOrder(demo.mixes[store.clientId], r);
      const orderNo = `C${date.slice(2).replace(/-/g, '')}-${store.id.slice(1)}${String(i + 1).padStart(2, '0')}`;
      orders.push({ mode, slot, line: {
        id: `i-${date}-${store.id}-${driver.id}-${orderNo}`, date, storeId: store.id, driverId: driver.id, origin: 'import', orderNo,
        distanceM, parcels, band: bandOf(demo.tariffs[store.clientId].delivery, mode, slot, distanceM, parcels), parcelClass: classOf(parcels), deliveries: 1, prepared: 0,
      } });
    }
  }
  return orders;
}

/** Dimanche travaillé du mois précédent, visible sur la facture à émettre : celui fixé dans demo.ts, sinon le dernier du mois. */
export function workedSunday(today: IsoDate): IsoDate {
  const month = addMonths(monthOf(today), -1);
  const fixed = Object.keys(demo.dayVolumes).find((d) => monthOf(d) === month && weekday(d) === 6);
  if (fixed) return fixed;
  const end = monthEnd(month);
  return addDays(end, -((weekday(end) + 1) % 7));
}

/** Magasins ouverts le dimanche travaillé. */
const SUNDAY_STORES = ['m4', 'm5'];

function seedActivity(today: IsoDate): ActivityLine[] {
  // Données exactes : rien d'autre que les jours du fichier.
  if (demo.exactDays) return demo.exactDays.filter((d) => d.date < today).flatMap((d) => dayOrders(d.date, today, demo.drivers).map((o) => o.line));
  const days = range(addDays(today, -demo.historyDays), addDays(today, -1));
  const sunday = workedSunday(today);
  const workdays = days.filter((d) => weekday(d) !== 6 && !holidayName(d));
  const gap = workdays[workdays.length - 2];
  const lines: ActivityLine[] = [];
  for (const date of days) {
    const sundayShift = date === sunday || (weekday(date) === 6 && demo.dayVolumes[date] !== undefined);
    if (!sundayShift && !workdays.includes(date)) continue;
    const drivers = demo.drivers.filter((d) => (sundayShift ? SUNDAY_STORES.includes(d.storeId) && d.pattern !== 'renfort' : worksOn(d, date))
      && !(date === gap && d.id === 'l2')); // saisie manquante visible
    const stores = sundayShift ? demo.stores.filter((s) => SUNDAY_STORES.includes(s.id)) : demo.stores;
    lines.push(...dayOrders(date, today, drivers, stores).map((o) => o.line));
  }
  // Trois livraisons hors grille récentes, seulement dans le mois en cours (les mois passés sont facturés).
  const recent = workdays.slice(-4).filter((d) => d >= monthStart(monthOf(today)));
  ([['m1', 10400], ['m2', 11200], ['m1', 12700]] as const).forEach(([storeId, distanceM], i) => {
    const line = lines.find((l) => l.date === recent[i] && l.storeId === storeId);
    if (line) Object.assign(line, { distanceM, band: OFF_GRID });
  });
  return lines;
}

/** De tout l'historique à la semaine prochaine. Sert aussi à repérer les saisies oubliées. */
function seedShifts(today: IsoDate): Shift[] {
  const monday = weekStart(today);
  const shifts: Shift[] = [];
  // Données exactes : un créneau par jour réellement travaillé. Les heures sont une hypothèse.
  if (demo.exactDays) {
    return demo.exactDays.filter((d) => d.date < today).flatMap(({ date, drivers }) => demo.drivers.filter((d) => drivers[d.id]).map((d) =>
      ({ id: `p-${date}-${d.id}`, date, storeId: d.storeId, driverId: d.id, ...demo.openingHours })));
  }
  for (const date of range(weekStart(addDays(today, -demo.historyDays)), addDays(monday, 13))) {
    if (weekday(date) === 6) continue;
    const perStore = new Map<string, number>();
    for (const d of demo.drivers) {
      const rank = perStore.get(d.storeId) ?? 0;
      perStore.set(d.storeId, rank + 1);
      if (!worksOn(d, date)) continue;
      // Deux absences prévues la semaine prochaine, pour montrer l'alerte de couverture.
      if ((d.id === 'l4' && date === addDays(monday, 8)) || (d.id === 'l5' && date === addDays(monday, 11))) continue;
      const hours = d.pattern === 'renfort' ? { start: '11:00', end: '18:00' } : rank % 2 ? { start: '14:00', end: '20:00' } : { start: '09:00', end: '15:00' };
      shifts.push({ id: `p-${date}-${d.id}`, date, storeId: d.storeId, driverId: d.id, ...hours });
    }
  }
  return shifts;
}

export function createInitialState(today: IsoDate): DemoState {
  const historyStart = addDays(today, -demo.historyDays);
  const stores: Store[] = demo.stores.map(({ volume: _volume, ...s }) => ({
    ...s, archived: false, inventory: { ...demo.inventory[s.id] },
    hours: Array.from({ length: 7 }, (_, i) => (i === 6 ? null : { ...demo.openingHours })),
  }));
  let state: DemoState = {
    version: STATE_VERSION, generatedOn: today, profile: 'direction',
    brands: demo.brands.map((b) => ({ ...b })),
    clients: demo.clients.map((c) => ({ ...c })),
    stores,
    drivers: demo.drivers.map(({ pattern: _pattern, ...d }) => d),
    grids: demo.clients.map((c) => ({ id: `g-${c.id}-0`, clientId: c.id, startDate: monthStart(monthOf(historyStart)), ...structuredClone(demo.tariffs[c.id]) })),
    payPerDeliveryCents: demo.payPerDeliveryCents,
    activity: seedActivity(today),
    invoices: [],
    shifts: seedShifts(today),
    vehicles: demo.vehicles.map(({ km, ...v }) => ({
      ...v, readings: [{ date: addDays(today, -21), km: km - (v.type === 'velo-cargo' ? 160 : 940) }, { date: addDays(today, -7), km }],
    })),
  };
  // Données exactes : aucune facture inventée, elles restent à émettre.
  if (demo.exactDays) return state;
  // Mois terminés : tout est payé, sauf le dernier (une facture émise, une à émettre).
  const lastMonth = addMonths(monthOf(today), -1);
  for (let m = monthOf(historyStart); m <= lastMonth; m = addMonths(m, 1)) {
    for (const c of demo.clients) {
      if ((m === lastMonth && c.id === 'c1') || !buildInvoiceLines(state, c.id, m).length) continue;
      const { state: drafted, id } = createDraft(state, c.id, m, today, demo.defaultVatBp);
      const wanted = addDays(monthStart(addMonths(m, 1)), 1);
      state = issueInvoice(drafted, id, wanted < today ? wanted : today, demo.invoicePrefix);
      if (m < lastMonth) {
        const paid = addDays(wanted, 12);
        state = payInvoice(state, id, paid < today ? paid : today);
      }
    }
  }
  return state;
}

/** Fichier d'exemple : la journée d'aujourd'hui (lendemain du dernier jour généré), avec deux erreurs et un hors grille. */
export function sampleRows(today: IsoDate): Cell[][] {
  const name = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)!.name;
  const label = (list: { id: string; label: string }[], id: string) => list.find((x) => x.id === id)!.label;
  const team = demo.drivers.filter((d) => worksOn(d, today));
  const rows: Cell[][] = dayOrders(today, today, team).map(({ line: l, mode, slot }, i) => [
    formatDate(today), name(demo.stores, l.storeId), name(demo.drivers, l.driverId), l.orderNo!, label(MODES, mode), label(SLOTS, slot),
    String((i === 7 ? 24000 : l.distanceM!) / 1000).replace('.', ','), l.parcels!, l.prepared ? 'oui' : 'non',
  ]);
  rows.splice(4, 0, [formatDate(today), 'Magasin inconnu', demo.drivers[0].name, 'C-ERREUR-1', 'Cargo cycle', '2H', '2,4', 3, 'oui']);
  rows.splice(12, 0, [formatDate(today), demo.stores[0].name, demo.drivers[0].name, 'C-ERREUR-2', 'Cargo cycle', '2H', 'inconnue', 5, 'non']);
  return [IMPORT_COLUMNS, ...rows];
}
