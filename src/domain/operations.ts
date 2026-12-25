import { formatDate } from './dates';
import { formatInt } from './money';
import type { IsoDate, OpeningHours, Shift, Vehicle } from './types';

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Plages d'ouverture sans aucun livreur. */
export function uncovered(hours: OpeningHours | null, shifts: Pick<Shift, 'start' | 'end'>[]): OpeningHours[] {
  if (!hours) return [];
  const gaps: OpeningHours[] = [];
  const end = toMin(hours.end);
  let cursor = toMin(hours.start);
  for (const s of [...shifts].sort((a, b) => a.start.localeCompare(b.start))) {
    const from = toMin(s.start);
    if (from >= end) break;
    if (from > cursor) gaps.push({ start: toTime(cursor), end: toTime(from) });
    cursor = Math.max(cursor, toMin(s.end));
  }
  if (cursor < end) gaps.push({ start: toTime(cursor), end: toTime(end) });
  return gaps;
}

export function checkShift(shift: Shift, all: Shift[]): string | null {
  if (!shift.driverId) return 'Choisissez un livreur.';
  if (!shift.start || !shift.end) return 'Indiquez le début et la fin.';
  if (shift.end <= shift.start) return "L'heure de fin doit être après l'heure de début.";
  const clash = all.find((s) => s.id !== shift.id && s.driverId === shift.driverId && s.date === shift.date && s.start < shift.end && shift.start < s.end);
  return clash ? `Ce livreur est déjà prévu de ${clash.start} à ${clash.end} ce jour-là.` : null;
}

export function checkReading(vehicle: Vehicle, date: IsoDate, km: number, today: IsoDate): string | null {
  if (!date || date > today) return "La date du relevé ne peut pas dépasser aujourd'hui.";
  if (!Number.isInteger(km) || km < 0 || km > 9_999_999) return 'Le relevé doit être un nombre entier de kilomètres.';
  const last = vehicle.readings[vehicle.readings.length - 1];
  if (!last) return null;
  if (date < last.date) return `Le dernier relevé date du ${formatDate(last.date)} : choisissez cette date ou une date plus récente.`;
  return km < last.km ? `Relevé refusé : ${formatInt(km)} km est inférieur au relevé précédent (${formatInt(last.km)} km le ${formatDate(last.date)}).` : null;
}
