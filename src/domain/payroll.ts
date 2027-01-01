import { monthOf } from './dates';
import type { ActivityLine, Cents, DemoState, Driver, Month } from './types';

export interface PayRow { driver: Driver; days: number; deliveries: number; rateCents: Cents; payCents: Cents }

/**
 * Paye du mois : livraisons réalisées x montant du livreur, quels que soient la distance, le mode ou le jour.
 * Un livreur actif sans livraison reste visible, à zéro. Un livreur archivé n'apparaît que s'il a livré.
 */
export function payroll(state: Pick<DemoState, 'activity' | 'drivers' | 'payPerDeliveryCents'>, month: Month): PayRow[] {
  const done = new Map<string, { days: Set<string>; deliveries: number }>();
  for (const l of state.activity as ActivityLine[]) {
    if (!l.deliveries || monthOf(l.date) !== month) continue;
    let d = done.get(l.driverId);
    if (!d) done.set(l.driverId, (d = { days: new Set(), deliveries: 0 }));
    d.days.add(l.date);
    d.deliveries += l.deliveries;
  }
  return state.drivers.filter((d) => !d.archived || done.has(d.id)).map((driver) => {
    const d = done.get(driver.id);
    const deliveries = d?.deliveries ?? 0;
    const rateCents = driver.payPerDeliveryCents ?? state.payPerDeliveryCents;
    return { driver, days: d?.days.size ?? 0, deliveries, rateCents, payCents: deliveries * rateCents };
  });
}
