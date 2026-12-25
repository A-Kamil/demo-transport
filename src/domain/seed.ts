import { demo, type DriverPattern } from '../config/demo';
import { addDays, addMonths, diffDays, holidayName, monthOf, monthStart, range, weekday, weekStart, formatDate, monthEnd } from './dates';
import { IMPORT_COLUMNS, type Cell } from './importer';
import { createDraft, issueInvoice, payInvoice } from './invoices';
import { bandOf, classOf } from './pricing';
import type { ActivityLine, DemoState, IsoDate, Shift, Store } from './types';

export const STATE_VERSION = 3;

/** État relu du navigateur, ou null s'il est absent, illisible ou d'une version précédente. */
export function parseSaved(raw: string | null): DemoState | null {
  try {
    const saved = JSON.parse(raw ?? 'null') as DemoState | null;
    return saved?.version === STATE_VERSION && Array.isArray(saved.activity) ? saved : null;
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

function volume(pattern: DriverPattern, r: () => number, date: IsoDate, today: IsoDate): number {
  if (pattern === 'faible') return between(r, 10, 11); // sous 60 % de l'objectif : toujours rouge
  if (pattern === 'normal') return between(r, 15, 21);
  // Magasin en forte hausse : montée progressive sur les 35 derniers jours.
  const progress = Math.max(0, Math.min(1, 1 - diffDays(today, date) / 35));
  return Math.min(24, between(r, 11, 14) + Math.round(progress * 10));
}

/** Journée d'un livreur. Dépend de la date et du livreur, donc stable d'une réinitialisation à l'autre. */
function dayLines(driver: (typeof demo.drivers)[number], date: IsoDate, today: IsoDate): ActivityLine[] {
  const r = rng(`${demo.seed}|${date}|${driver.id}`);
  const count = volume(driver.pattern, r, date, today);
  return Array.from({ length: count }, (_, i) => {
    const zone = r();
    const km10 = zone < 0.4 ? between(r, 5, 30) : zone < 0.78 ? between(r, 31, 60) : between(r, 61, 100);
    const parcels = r() < 0.75 ? between(r, 1, 10) : between(r, 11, 22);
    const orderNo = `C${date.slice(2).replace(/-/g, '')}-${driver.id.slice(1)}${String(i + 1).padStart(2, '0')}`;
    return {
      id: `i-${date}-${driver.storeId}-${driver.id}-${orderNo}`, date, storeId: driver.storeId, driverId: driver.id, origin: 'import' as const, orderNo,
      distanceM: km10 * 100, parcels, band: bandOf(km10 * 100), parcelClass: classOf(parcels), deliveries: 1, prepared: r() < 0.6 ? 1 : 0,
    };
  });
}

/** Dernier dimanche du mois précédent : le dimanche travaillé, visible sur la facture à émettre. */
export function workedSunday(today: IsoDate): IsoDate {
  const end = monthEnd(addMonths(monthOf(today), -1));
  return addDays(end, -((weekday(end) + 1) % 7));
}

function seedActivity(today: IsoDate): ActivityLine[] {
  const days = range(addDays(today, -demo.historyDays), addDays(today, -1));
  const sunday = workedSunday(today);
  const workdays = days.filter((d) => weekday(d) !== 6 && !holidayName(d));
  const gap = workdays[workdays.length - 2];
  const lines: ActivityLine[] = [];
  for (const date of days) {
    const sundayShift = date === sunday;
    if (!sundayShift && !workdays.includes(date)) continue;
    for (const driver of demo.drivers) {
      if (sundayShift && driver.storeId === 'm2') continue;
      if (date === gap && driver.id === 'l2') continue; // saisie manquante visible
      lines.push(...dayLines(driver, date, today));
    }
  }
  // Trois livraisons hors grille récentes, seulement dans le mois en cours (les mois passés sont facturés).
  const recent = workdays.slice(-4).filter((d) => d >= monthStart(monthOf(today)));
  ([['l1', 10400], ['l3', 11200], ['l1', 12700]] as const).forEach(([driverId, distanceM], i) => {
    const line = lines.find((l) => l.date === recent[i] && l.driverId === driverId);
    if (line) Object.assign(line, { distanceM, band: bandOf(distanceM) });
  });
  return lines;
}

function seedShifts(today: IsoDate, stores: Store[]): Shift[] {
  const monday = weekStart(today);
  const shifts: Shift[] = [];
  for (const date of range(monday, addDays(monday, 13))) {
    if (weekday(date) === 6) continue;
    for (const store of stores) {
      demo.drivers.filter((d) => d.storeId === store.id).forEach((d, i) => {
        // Deux absences prévues, pour montrer l'alerte de couverture.
        if (d.id === 'l4' && date === addDays(monday, 5)) return;
        if (d.id === 'l5' && date === addDays(monday, 9)) return;
        shifts.push({ id: `p-${date}-${d.id}`, date, storeId: store.id, driverId: d.id, ...(i % 2 ? { start: '14:00', end: '20:00' } : { start: '09:00', end: '15:00' }) });
      });
    }
  }
  return shifts;
}

export function createInitialState(today: IsoDate): DemoState {
  const historyStart = addDays(today, -demo.historyDays);
  const stores: Store[] = demo.stores.map((s) => ({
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
    activity: seedActivity(today),
    invoices: [],
    shifts: seedShifts(today, stores),
    vehicles: demo.vehicles.map(({ km, ...v }) => ({
      ...v, readings: [{ date: addDays(today, -21), km: km - (v.type === 'velo-cargo' ? 160 : 940) }, { date: addDays(today, -7), km }],
    })),
  };
  // Mois terminés : tout est payé, sauf le dernier (une facture émise, une payée, une à émettre).
  const lastMonth = addMonths(monthOf(today), -1);
  for (let m = monthOf(historyStart); m <= lastMonth; m = addMonths(m, 1)) {
    for (const c of demo.clients) {
      if (m === lastMonth && c.kind === 'intermediaire') continue;
      const { state: drafted, id } = createDraft(state, c.id, m, today, demo.defaultVatBp);
      const wanted = addDays(monthStart(addMonths(m, 1)), 1);
      state = issueInvoice(drafted, id, wanted < today ? wanted : today, demo.invoicePrefix);
      if (m < lastMonth || c.id === 'c2') {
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
  const lines = demo.drivers.flatMap((d) => dayLines(d, today, today));
  const rows: Cell[][] = lines.map((l, i) => [
    formatDate(today), name(demo.stores, l.storeId), name(demo.drivers, l.driverId), l.orderNo!,
    String((i === 7 ? 10400 : l.distanceM!) / 1000).replace('.', ','), l.parcels!, l.prepared ? 'oui' : 'non',
  ]);
  rows.splice(4, 0, [formatDate(today), 'Magasin 9', demo.drivers[0].name, 'C-ERREUR-1', '2,4', 3, 'oui']);
  rows.splice(12, 0, [formatDate(today), demo.stores[0].name, demo.drivers[0].name, 'C-ERREUR-2', 'inconnue', 5, 'non']);
  return [IMPORT_COLUMNS, ...rows];
}
