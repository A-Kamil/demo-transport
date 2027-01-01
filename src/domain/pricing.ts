import { isSurchargeDay } from './dates';
import { shareOf } from './money';
import type { ActivityLine, Band, Cents, IsoDate, Mode, ParcelClass, Slot, TariffGrid } from './types';

/** Hors grille : aucun prix prévu, il se saisit à la main. */
export const OFF_GRID = 'hors';

export const MODES: { id: Mode; label: string }[] = [
  { id: 'pieton', label: 'Piéton' },
  { id: 'cargo', label: 'Cargo cycle' },
  { id: 'electrique', label: 'Véhicule électrique' },
  { id: 'thermique', label: 'Véhicule thermique' },
];
export const SLOTS: { id: Slot; label: string }[] = [
  { id: '1h', label: '1H' }, { id: '2h', label: '2H' }, { id: 'rdv', label: 'RDV 1H' }, { id: 'h3', label: 'H+3' },
];

interface BandRule { id: Band; label: string; mode: Mode; slots: Slot[]; overM: number; maxM: number; maxParcels?: number }
const rule = (id: Band, label: string, mode: Mode, slots: Slot[], overM: number, maxM: number, maxParcels?: number): BandRule =>
  ({ id, label, mode, slots, overM, maxM, maxParcels });
/** Toutes les tranches possibles, dans l'ordre d'affichage. Chaque grille tarifaire en utilise une partie. */
export const BANDS: BandRule[] = [
  rule('pieton', 'Piéton, 0 à 1 km, 5 bacs au plus', 'pieton', ['1h', '2h', 'rdv'], -1, 1000, 5),
  rule('cargo-1h', 'Cargo cycle 1H, 0 à 1 km', 'cargo', ['1h'], -1, 1000),
  rule('cargo-2h', 'Cargo cycle 2H, 0 à 2,5 km', 'cargo', ['2h'], -1, 2500),
  rule('cargo-rdv', 'Cargo cycle RDV 1H, 0 à 2,5 km', 'cargo', ['rdv'], -1, 2500),
  rule('elec-2h-5', 'Électrique 2H, 0 à 5 km', 'electrique', ['2h'], -1, 5000),
  rule('elec-2h-10', 'Électrique 2H, plus de 5 à 10 km', 'electrique', ['2h'], 5000, 10000),
  rule('elec-rdv-5', 'Électrique RDV 1H, 0 à 5 km', 'electrique', ['rdv'], -1, 5000),
  rule('elec-rdv-10', 'Électrique RDV 1H, plus de 5 à 10 km', 'electrique', ['rdv'], 5000, 10000),
  rule('cargo-h3', 'Cargo cycle H+3, 0 à 2,5 km', 'cargo', ['h3'], -1, 2500),
  rule('therm-h3-10', 'Thermique H+3, 0 à 10 km', 'thermique', ['h3'], -1, 10000),
  rule('therm-h3-15', 'Thermique H+3, plus de 10 à 15 km', 'thermique', ['h3'], 10000, 15000),
  rule('therm-h3-22', 'Thermique H+3, plus de 15 à 22 km', 'thermique', ['h3'], 15000, 22000),
  rule('elec-h3-10', 'Électrique H+3, 0 à 10 km', 'electrique', ['h3'], -1, 10000),
  rule('elec-h3-15', 'Électrique H+3, plus de 10 à 15 km', 'electrique', ['h3'], 10000, 15000),
  rule('elec-h3-22', 'Électrique H+3, plus de 15 à 22 km', 'electrique', ['h3'], 15000, 22000),
];
export const PARCEL_CLASSES: { id: ParcelClass; name: string; label: string }[] = [
  { id: 'simple', name: 'Simple', label: '1 à 8 bacs' },
  { id: 'volumineuse', name: 'Volumineuse', label: '9 à 12 bacs' },
  { id: 'lourde', name: 'Lourde', label: '13 à 20 bacs' },
];
export const MAX_PARCELS = 20;
export const bandLabel = (b: Band) => BANDS.find((x) => x.id === b)?.label ?? 'hors grille';
export const classLabel = (c: ParcelClass) => PARCEL_CLASSES.find((x) => x.id === c)!.label;
export const classOf = (parcels: number): ParcelClass => (parcels <= 8 ? 'simple' : parcels <= 12 ? 'volumineuse' : 'lourde');

type Delivery = TariffGrid['delivery'];
/** Tranches vendues dans cette grille. */
export const bandsOf = (delivery: Delivery) => BANDS.filter((b) => delivery[b.id]);

/** Tranche d'une commande, ou « hors » si la grille ne prévoit pas de prix pour elle. */
export function bandOf(delivery: Delivery | undefined, mode: Mode, slot: Slot, distanceM: number, parcels: number): Band {
  if (!delivery || parcels > MAX_PARCELS) return OFF_GRID;
  return bandsOf(delivery).find((b) => b.mode === mode && b.slots.includes(slot) && distanceM > b.overM && distanceM <= b.maxM
    && parcels <= (b.maxParcels ?? MAX_PARCELS) && delivery[b.id][classOf(parcels)] !== undefined)?.id ?? OFF_GRID;
}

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
  if (line.band === OFF_GRID) unitCents = line.manualCents ?? null;
  else if (line.band && line.parcelClass) {
    const base = grid.delivery[line.band]?.[line.parcelClass];
    if (base !== undefined) unitCents = surcharge ? shareOf(base, 10000 + grid.surchargeBp) : base;
  }
  const deliveryCents = (unitCents ?? 0) * line.deliveries;
  const prepCents = line.prepared * grid.preparationCents;
  return {
    status: line.band !== undefined && unitCents === null ? 'hors-grille' : 'ok',
    surcharge, unitCents, deliveryCents, prepUnitCents: grid.preparationCents, prepCents,
    totalCents: deliveryCents + prepCents,
  };
}
