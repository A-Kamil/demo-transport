/** Date au format AAAA-MM-JJ. */
export type IsoDate = string;
/** Mois au format AAAA-MM. */
export type Month = string;
/** Montant en centimes entiers. */
export type Cents = number;

export type Mode = 'pieton' | 'cargo' | 'electrique' | 'thermique';
/** Délai promis au client final. */
export type Slot = '1h' | '2h' | 'rdv' | 'h3';
/** Tranche tarifaire : un mode, un délai et une distance. Liste dans pricing.ts. */
export type Band = string;
export type ParcelClass = 'simple' | 'volumineuse' | 'lourde';
export type Profile = 'direction' | 'exploitant';

export interface Brand { id: string; name: string }
export interface Client { id: string; name: string; kind: 'direct' | 'intermediaire'; archived: boolean }
export interface OpeningHours { start: string; end: string }
export interface Store {
  id: string;
  name: string;
  brandId: string;
  /** Donneur d'ordre : celui qui paie. */
  clientId: string;
  archived: boolean;
  /** Index 0 = lundi, 6 = dimanche. null = fermé. */
  hours: (OpeningHours | null)[];
  inventory: { bacs: number; rolls: number; velos: number };
}
export interface Driver {
  id: string;
  name: string;
  storeId: string;
  dailyTarget: number;
  archived: boolean;
  /** Payé à ce livreur pour chaque livraison. Absent : montant de départ. */
  payPerDeliveryCents?: Cents;
}

export interface TariffGrid {
  id: string;
  clientId: string;
  startDate: IsoDate;
  /** Seules les tranches vendues à ce donneur d'ordre y figurent. Une case absente est hors grille. */
  delivery: Record<Band, Partial<Record<ParcelClass, Cents>>>;
  preparationCents: Cents;
  /** Majoration dimanche et férié, en points de base (2500 = 25 %). */
  surchargeBp: number;
}

export interface ActivityLine {
  id: string;
  date: IsoDate;
  /** Vide : livraisons saisies pour un livreur, sans magasin. Comptent pour la paye, pas pour le chiffre d'affaires. */
  storeId: string;
  /** Vide : livraisons saisies pour un magasin, sans livreur. Comptent pour le chiffre d'affaires, pas pour la paye. */
  driverId: string;
  origin: 'import' | 'saisie';
  /** Import seulement. */
  orderNo?: string;
  distanceM?: number;
  /** Nombre de bacs. */
  parcels?: number;
  /** Absent sur une ligne qui ne porte que des préparations. */
  band?: Band;
  parcelClass?: ParcelClass;
  deliveries: number;
  prepared: number;
  /** Prix unitaire saisi à la main pour une livraison hors grille. */
  manualCents?: Cents;
}

export type InvoiceStatus = 'brouillon' | 'emise' | 'payee';
export interface InvoiceLine {
  id: string;
  storeName: string;
  label: string;
  dayType: 'normal' | 'majore' | null;
  quantity: number;
  /** null : prix encore à saisir (hors grille). */
  unitCents: Cents | null;
  /** Lien vers la ligne d'activité hors grille. */
  activityId?: string;
}
export interface InvoiceBasis { key: string; htCents: Cents }
export interface Invoice {
  id: string;
  clientId: string;
  clientName: string;
  month: Month;
  status: InvoiceStatus;
  number: string | null;
  createdOn: IsoDate;
  issuedOn: IsoDate | null;
  paidOn: IsoDate | null;
  vatBp: number;
  lines: InvoiceLine[];
  /** Activité prise en compte par cette facture. Sert à repérer une saisie faite après coup. */
  basis: InvoiceBasis;
  replacesId: string | null;
  replacedById: string | null;
}

export interface Shift { id: string; date: IsoDate; storeId: string; driverId: string; start: string; end: string }
export type VehicleType = 'thermique' | 'electrique' | 'velo-cargo';
export interface Vehicle {
  id: string;
  name: string;
  type: VehicleType;
  storeId: string;
  readings: { date: IsoDate; km: number }[];
}

export interface DemoState {
  version: number;
  generatedOn: IsoDate;
  profile: Profile;
  brands: Brand[];
  clients: Client[];
  stores: Store[];
  drivers: Driver[];
  grids: TariffGrid[];
  /** Montant de départ par livraison, pour un livreur dont le montant n'a pas été saisi. */
  payPerDeliveryCents: Cents;
  activity: ActivityLine[];
  invoices: Invoice[];
  shifts: Shift[];
  vehicles: Vehicle[];
}
