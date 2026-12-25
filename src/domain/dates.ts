import type { IsoDate, Month } from './types';

const DAY = 86_400_000;
export const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** Les calculs se font en UTC pour ne jamais dépendre du changement d'heure. */
const toMs = (d: IsoDate) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
const fromMs = (ms: number): IsoDate => new Date(ms).toISOString().slice(0, 10);

export function makeDate(y: number, m: number, d: number): IsoDate | null {
  if (y < 2000 || y > 2100) return null;
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const back = new Date(Date.UTC(y, m - 1, d));
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? iso : null;
}

export const addDays = (d: IsoDate, n: number): IsoDate => fromMs(toMs(d) + n * DAY);
export const diffDays = (a: IsoDate, b: IsoDate): number => Math.round((toMs(a) - toMs(b)) / DAY);
/** 0 = lundi, 6 = dimanche. */
export const weekday = (d: IsoDate): number => (new Date(toMs(d)).getUTCDay() + 6) % 7;
export const weekStart = (d: IsoDate): IsoDate => addDays(d, -weekday(d));
export const monthOf = (d: IsoDate): Month => d.slice(0, 7);
export const monthStart = (m: Month): IsoDate => `${m}-01`;
export function addMonths(m: Month, n: number): Month {
  const total = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}
export const monthEnd = (m: Month): IsoDate => addDays(monthStart(addMonths(m, 1)), -1);

export function range(start: IsoDate, end: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

export const formatDate = (d: IsoDate): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
export const formatShort = (d: IsoDate): string => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const formatLong = (d: IsoDate): string => `${WEEKDAYS[weekday(d)]} ${formatDate(d)}`;
export const formatMonth = (m: Month): string => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

export function localToday(now = new Date()): IsoDate {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Dimanche de Pâques, algorithme grégorien anonyme (Meeus). */
export function easter(y: number): IsoDate {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return `${y}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}

/**
 * Les 11 jours fériés du cas général. Source lue le 25/12/2026 :
 * https://www.service-public.gouv.fr/particuliers/vosdroits/F2405
 * Les deux jours propres à l'Alsace-Moselle ne sont pas pris en compte.
 */
export function holidayName(d: IsoDate): string | null {
  const fixed: Record<string, string> = {
    '01-01': "Jour de l'An", '05-01': '1er mai', '05-08': 'Victoire 1945', '07-14': 'Fête nationale',
    '08-15': 'Assomption', '11-01': 'Toussaint', '11-11': 'Armistice 1918', '12-25': 'Noël',
  };
  if (fixed[d.slice(5)]) return fixed[d.slice(5)];
  const delta = diffDays(d, easter(Number(d.slice(0, 4))));
  return delta === 1 ? 'Lundi de Pâques' : delta === 39 ? 'Ascension' : delta === 50 ? 'Lundi de Pentecôte' : null;
}

/** Appelé pour chaque ligne d'activité : le résultat est gardé en mémoire. */
const surchargeCache = new Map<IsoDate, boolean>();
export function isSurchargeDay(d: IsoDate): boolean {
  let v = surchargeCache.get(d);
  if (v === undefined) surchargeCache.set(d, (v = weekday(d) === 6 || holidayName(d) !== null));
  return v;
}
