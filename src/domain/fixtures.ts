/** Données communes aux tests. */
import { demo } from '../config/demo';
import { buildStats } from './activity';
import type { QuickEntry } from './entry';
import { bandOf, classOf } from './pricing';
import { createInitialState } from './seed';
import type { Mode, Slot, TariffGrid } from './types';

export const TODAY = '2026-12-25';
export const state = createInitialState(TODAY);
export const stats = buildStats(state);
export const grids: TariffGrid[] = demo.clients.map((c) => ({ id: c.id, clientId: c.id, startDate: '2026-01-01', ...demo.tariffs[c.id] }));
export const order = (date: string, clientId: string, mode: Mode, slot: Slot, km: number, parcels: number, prepared: boolean) => ({
  date, band: bandOf(demo.tariffs[clientId].delivery, mode, slot, Math.round(km * 1000), parcels), parcelClass: classOf(parcels), deliveries: 1, prepared: prepared ? 1 : 0,
});
export const quick = (over: Partial<QuickEntry> = {}): QuickEntry =>
  ({ date: '2026-12-21', storeId: 'm1', driverId: 'l1', quantities: { 'cargo-2h|simple': 3 }, prepared: 2, ...over });
