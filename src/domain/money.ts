import type { Cents } from './types';

const NBSP = '\u00a0';

/** 123450 -> « 1 234,50 € », sans passer par un nombre à virgule. */
export function formatCents(cents: Cents): string {
  const abs = Math.abs(cents);
  const rest = String(abs % 100).padStart(2, '0');
  return `${cents < 0 ? '-' : ''}${formatInt(Math.floor(abs / 100))},${rest}${NBSP}€`;
}

export function formatInt(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

/** « 9,5 », « 9.50 € », « 1 234,50 » -> centimes. null si illisible ou négatif. */
export function parseEuros(input: string): Cents | null {
  const clean = input.replace(/[\s\u00a0\u202f€]/g, '');
  const m = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(clean);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** Pour préremplir un champ : 950 -> « 9,50 ». */
export function centsToInput(cents: Cents): string {
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
}

/** « 25 », « 5,5 » -> points de base. null si illisible ou au-delà de 100 %. */
export function parsePercent(input: string): number | null {
  const bp = parseEuros(input.replace('%', ''));
  return bp === null || bp > 10000 ? null : bp;
}

export function formatBp(bp: number): string {
  const rest = bp % 100;
  return `${Math.floor(bp / 100)}${rest ? `,${String(rest).padStart(2, '0').replace(/0$/, '')}` : ''}${NBSP}%`;
}

/** Part d'un montant, arrondie au centime le plus proche, demi-centime vers le haut. */
export function shareOf(cents: Cents, bp: number): Cents {
  return Math.floor((cents * bp + 5000) / 10000);
}
