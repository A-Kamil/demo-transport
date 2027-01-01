import { useSyncExternalStore } from 'react';
import { demo } from '../config/demo';
import { buildStats, type DayStat } from '../domain/activity';
import { localToday } from '../domain/dates';
import { createInitialState, parseSaved } from '../domain/seed';
import type { DemoState } from '../domain/types';

/** Les données exactes ont leur propre enregistrement, séparé de la démo. */
const KEY = demo.exactDays ? 'demo-transport-exact' : 'demo-transport';
export const today = demo.fixedToday ?? localToday();

/** Vrai si une démo enregistrée a dû être abandonnée : l'écran le dit au lieu de perdre les saisies en silence. */
export let restarted = false;
function load(): DemoState {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* stockage bloqué : on repart du jeu de départ */ }
  const saved = parseSaved(raw);
  restarted = raw !== null && !saved;
  return saved ?? createInitialState(today);
}

let state = load();
let saveFailed = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function save() {
  clearTimeout(timer);
  timer = undefined;
  let failed = false;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { failed = true; }
  if (failed !== saveFailed) { saveFailed = failed; notify(); }
}
/** Enregistrement groupé : la frappe reste fluide, et rien n'est perdu à la fermeture. */
window.addEventListener('pagehide', () => { if (timer) save(); });

export function update(fn: (s: DemoState) => DemoState): void {
  state = fn(state);
  clearTimeout(timer);
  timer = setTimeout(save, 250);
  notify();
}
export const resetDemo = () => update((s) => ({ ...createInitialState(today), profile: s.profile }));
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useDemo = () => useSyncExternalStore(subscribe, () => state);
export const useSaveFailed = () => useSyncExternalStore(subscribe, () => saveFailed);

let cache: { a: unknown; g: unknown; s: unknown; stats: Map<string, DayStat> } | null = null;
/** Totaux recalculés seulement quand l'activité, les tarifs ou les magasins changent. */
export function useStats(): Map<string, DayStat> {
  const s = useDemo();
  if (!cache || cache.a !== s.activity || cache.g !== s.grids || cache.s !== s.stores) {
    cache = { a: s.activity, g: s.grids, s: s.stores, stats: buildStats(s) };
  }
  return cache.stats;
}
