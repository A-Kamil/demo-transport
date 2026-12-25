/** Données communes aux tests. */
import { demo } from '../config/demo';
import { buildStats } from './activity';
import type { QuickEntry } from './entry';
import { bandOf, classOf } from './pricing';
import { createInitialState } from './seed';
import type { TariffGrid } from './types';

export const TODAY = '2026-12-25';
export const state = createInitialState(TODAY);
export const stats = buildStats(state);
export const grids: TariffGrid[] = demo.clients.map((c) => ({ id: c.id, clientId: c.id, startDate: '2026-01-01', ...demo.tariffs[c.id] }));
export const order = (date: string, km: number, parcels: number, prepared: boolean) => ({
  date, band: bandOf(Math.round(km * 1000)), parcelClass: classOf(parcels), deliveries: 1, prepared: prepared ? 1 : 0,
});
export const quick = (over: Partial<QuickEntry> = {}): QuickEntry =>
  ({ date: '2026-12-21', storeId: 'm1', driverId: 'l1', quantities: { 'd0_3|c1_10': 3 }, prepared: 2, ...over });
