import { isSurchargeDay } from './dates';
import { shareOf } from './money';
import type { ActivityLine, Band, Cents, IsoDate, ParcelClass, TariffGrid } from './types';

export const BANDS: { id: Band; label: string }[] = [
  { id: 'd0_3', label: '0 à 3 km' },
  { id: 'd3_6', label: 'plus de 3 à 6 km' },
  { id: 'd6_10', label: 'plus de 6 à 10 km' },
];
export const PARCEL_CLASSES: { id: ParcelClass; label: string }[] = [
  { id: 'c1_10', label: '1 à 10 colis' },
  { id: 'c11p', label: '11 colis et plus' },
];
export const bandLabel = (b: Band | 'hors') => BANDS.find((x) => x.id === b)?.label ?? 'plus de 10 km';
export const classLabel = (c: ParcelClass) => PARCEL_CLASSES.find((x) => x.id === c)!.label;

export function bandOf(distanceM: number): Band | 'hors' {
  return distanceM <= 3000 ? 'd0_3' : distanceM <= 6000 ? 'd3_6' : distanceM <= 10000 ? 'd6_10' : 'hors';
}
export const classOf = (parcels: number): ParcelClass => (parcels <= 10 ? 'c1_10' : 'c11p');

/** Grille en vigueur à la date de la livraison : la plus récente déjà commencée. */
export function gridAt(grids: TariffGrid[], clientId: string, date: IsoDate): TariffGrid | null {
  let best: TariffGrid | null = null;
  for (const g of grids) {
    if (g.clientId === clientId && g.startDate <= date && (!best || g.startDate >= best.startDate)) best = g;
  }
  return best;
}

export interface Price {
  status: 'ok' | 'hors-grille' | 'sans-tarif';
  surcharge: boolean;
  /** Prix unitaire d'une livraison, majoration comprise. null s'il reste à saisir. */
  unitCents: Cents | null;
  deliveryCents: Cents;
  prepUnitCents: Cents;
  prepCents: Cents;
  totalCents: Cents;
}

type Priceable = Pick<ActivityLine, 'date' | 'band' | 'parcelClass' | 'deliveries' | 'prepared' | 'manualCents'>;

/** La majoration porte sur la livraison seulement. Un prix saisi à la main est repris tel quel. */
export function priceLine(line: Priceable, clientId: string, grids: TariffGrid[]): Price {
  const surcharge = isSurchargeDay(line.date);
  const grid = gridAt(grids, clientId, line.date);
  if (!grid) {
    return { status: 'sans-tarif', surcharge, unitCents: null, deliveryCents: 0, prepUnitCents: 0, prepCents: 0, totalCents: 0 };
  }
  let unitCents: Cents | null = null;
  if (line.band === 'hors') unitCents = line.manualCents ?? null;
  else if (line.band && line.parcelClass) {
    const base = grid.delivery[line.parcelClass][line.band];
    unitCents = surcharge ? shareOf(base, 10000 + grid.surchargeBp) : base;
  }
  const deliveryCents = (unitCents ?? 0) * line.deliveries;
  const prepCents = line.prepared * grid.preparationCents;
  return {
    status: line.band === 'hors' && unitCents === null ? 'hors-grille' : 'ok',
    surcharge, unitCents, deliveryCents, prepUnitCents: grid.preparationCents, prepCents,
    totalCents: deliveryCents + prepCents,
  };
}
