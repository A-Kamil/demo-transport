import { addDays, formatDate } from './dates';
import { priceLine } from './pricing';
import type { Cents, DemoState, IsoDate, TariffGrid } from './types';

/** Une nouvelle grille ne peut pas commencer dans le passé : c'est ce qui protège les mois écoulés. */
export function checkNewGrid(startDate: IsoDate, today: IsoDate): string | null {
  if (!startDate) return 'Choisissez une date de début.';
  if (startDate < today) return `La date de début doit être le ${formatDate(today)} ou après : les livraisons passées gardent leur prix.`;
  return null;
}

export const gridStarting = (state: DemoState, clientId: string, date: IsoDate): TariffGrid | undefined =>
  state.grids.find((g) => g.clientId === clientId && g.startDate === date);

/** Une grille qui commence le même jour est remplacée : c'est ainsi qu'on corrige une erreur de saisie. */
export const addGrid = (state: DemoState, grid: TariffGrid): DemoState =>
  ({ ...state, grids: [...state.grids.filter((g) => g.clientId !== grid.clientId || g.startDate !== grid.startDate), grid] });

/** Ce que les 28 derniers jours auraient rapporté avec cette grille. Simulation : rien n'est modifié. */
export function simulateGrid(state: DemoState, grid: TariffGrid, today: IsoDate): { beforeCents: Cents; afterCents: Cents } {
  const from = addDays(today, -28);
  const stores = new Set(state.stores.filter((s) => s.clientId === grid.clientId).map((s) => s.id));
  const only = [{ ...grid, startDate: from }];
  let beforeCents = 0, afterCents = 0;
  for (const l of state.activity) {
    if (l.date < from || l.date >= today || !stores.has(l.storeId)) continue;
    beforeCents += priceLine(l, grid.clientId, state.grids).totalCents;
    afterCents += priceLine(l, grid.clientId, only).totalCents;
  }
  return { beforeCents, afterCents };
}

/** Seule une grille pas encore commencée peut être retirée. */
export function removeFutureGrid(state: DemoState, id: string, today: IsoDate): DemoState {
  return { ...state, grids: state.grids.filter((g) => g.id !== id || g.startDate <= today) };
}
