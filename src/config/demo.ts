/**
 * Seul fichier à modifier pour personnaliser la démo.
 * Les livraisons, magasins et tarifs affichés viennent de publie.json, qui remplace les valeurs ci-dessous. Les tests, eux, utilisent celles d'ici.
 * Ne jamais mettre un vrai nom de personne dans ces deux fichiers : le site est public.
 * Après une modification, cliquer sur « Réinitialiser la démo » dans l'interface.
 */
import publie from './publie.json';
import type { Brand, Client, Driver, Mode, Slot, TariffGrid, Vehicle } from '../domain/types';

/** Comportement du livreur dans les données générées. « renfort » : vendredi et samedi seulement. */
export type DriverPattern = 'normal' | 'faible' | 'hausse' | 'renfort';
/** Répartition des commandes d'un donneur d'ordre : part, mode, délai, distances possibles (en centaines de mètres). */
export interface OrderMix { share: number; mode: Mode; slot: Slot; from: number; to: number; maxParcels: number }

/** Données exactes d'un mois : livraisons de chaque jour par livreur et par magasin. */
export interface ExactDay { date: string; drivers: Record<string, number>; stores: Record<string, number> }
interface LocalData { companyName: string; drivers: (Driver & { pattern: DriverPattern })[]; tariffs: Record<string, DemoTariff>; exactDays: ExactDay[] }
/**
 * Mêmes données avec les vrais noms, gardées hors de Git dans src/config/local/donnees.json et lues par « npm run dev » seulement.
 * Le site publié et les tests ne les contiennent jamais.
 */
const local: LocalData | undefined = import.meta.env.MODE === 'development'
  ? Object.values(import.meta.glob<LocalData>('./local/donnees.json', { eager: true, import: 'default' }))[0] : undefined;

const base = {
  appName: 'Pilotage des livraisons',
  companyName: 'Client A',
  /** Couleur principale : boutons, liens. Le dégradé et le violet du graphique sont dans src/index.css. Éviter rouge, orange et vert : ils sont réservés aux statuts. */
  primaryColor: '#4d3cdf',

  /** Graine du tirage aléatoire : la changer donne un autre jeu de données. */
  seed: 'demo-transport-2',
  historyDays: 90,
  /** Figer la date du jour pour une répétition, par exemple '2026-12-15'. null = vraie date. */
  fixedToday: null as string | null,

  /** HYPOTHÈSE : objectif de livraisons par jour et par livreur. */
  defaultDailyTarget: 12,
  /** HYPOTHÈSE à confirmer avec le client : TVA en points de base (2000 = 20 %). */
  defaultVatBp: 2000,
  /** Montant de départ payé par livraison, en centimes. Se saisit ensuite pour chaque livreur dans l'écran « Paye ». */
  payPerDeliveryCents: 450,
  invoicePrefix: 'DEMO',

  brands: [
    { id: 'e1', name: 'Monoprix' },
    { id: 'e2', name: 'Naturalia' },
  ] satisfies Brand[],

  clients: [
    { id: 'c1', name: 'Monoprix', kind: 'direct', archived: false },
    { id: 'c2', name: 'Naturalia', kind: 'direct', archived: false },
  ] satisfies Client[],

  /** volume : livraisons d'un jour moyen (hypothèse). Un magasin sans livreur habituel est desservi par ceux des autres. */
  stores: [
    { id: 'm1', name: 'Monoprix Daumesnil', brandId: 'e1', clientId: 'c1', volume: 13 },
    { id: 'm2', name: 'Monoprix Picpus', brandId: 'e1', clientId: 'c1', volume: 20.5 },
    { id: 'm3', name: 'Monoprix Reuilly', brandId: 'e1', clientId: 'c1', volume: 6.5 },
    { id: 'm4', name: 'Monoprix Roquette', brandId: 'e1', clientId: 'c1', volume: 23.5 },
    { id: 'm5', name: 'Monoprix Saint Antoine', brandId: 'e1', clientId: 'c1', volume: 28 },
    { id: 'm6', name: 'Naturalia Aligre', brandId: 'e2', clientId: 'c2', volume: 0.2 },
    { id: 'm7', name: 'Naturalia Bagnolet', brandId: 'e2', clientId: 'c2', volume: 0.1 },
    { id: 'm8', name: 'Naturalia Bizot', brandId: 'e2', clientId: 'c2', volume: 1 },
    { id: 'm9', name: 'Naturalia Crozatier', brandId: 'e2', clientId: 'c2', volume: 0.4 },
    { id: 'm10', name: 'Naturalia Ledru Rollin', brandId: 'e2', clientId: 'c2', volume: 0.5 },
    { id: 'm11', name: 'Naturalia Voltaire', brandId: 'e2', clientId: 'c2', volume: 0.4 },
  ],
  /** Poids de chaque jour, du lundi au dimanche : forte activité le vendredi et le samedi (hypothèse). */
  weekdayFactors: [0.95, 0.75, 0.75, 0.9, 1.4, 1.65, 0.3],
  /** Livraisons par jour, tous magasins : ces jours-là remplacent le calcul ci-dessus. Un dimanche présent ici est travaillé. */
  dayVolumes: {
    '2026-12-01': 70, '2026-12-02': 66, '2026-12-03': 72, '2026-12-04': 113, '2026-12-05': 183, '2026-12-07': 85,
    '2026-12-08': 70, '2026-12-09': 69, '2026-12-10': 86, '2026-12-11': 145, '2026-12-12': 190, '2026-12-14': 86,
    '2026-12-15': 68, '2026-12-16': 69, '2026-12-17': 87, '2026-12-18': 145, '2026-12-19': 125, '2026-12-20': 2,
    '2026-12-21': 91, '2026-12-22': 90, '2026-12-23': 100, '2026-12-24': 48, '2026-12-26': 76, '2026-12-28': 94,
    '2026-12-29': 90, '2026-12-30': 139, '2026-12-31': 86,
  } as Record<string, number>,

  /** Noms inventés. */
  drivers: [
    { id: 'l1', name: 'Lucas Moreau', storeId: 'm1', dailyTarget: 12, archived: false, pattern: 'normal' },
    { id: 'l2', name: 'Sofiane Kaci', storeId: 'm1', dailyTarget: 12, archived: false, pattern: 'normal' },
    { id: 'l3', name: 'Amadou Diallo', storeId: 'm2', dailyTarget: 12, archived: false, pattern: 'normal' },
    { id: 'l4', name: 'Thomas Leroy', storeId: 'm2', dailyTarget: 12, archived: false, pattern: 'faible' },
    { id: 'l5', name: 'Karim Benali', storeId: 'm4', dailyTarget: 12, archived: false, pattern: 'hausse' },
    { id: 'l6', name: 'Julien Petit', storeId: 'm4', dailyTarget: 12, archived: false, pattern: 'normal' },
    { id: 'l7', name: 'Mehdi Haddad', storeId: 'm5', dailyTarget: 12, archived: false, pattern: 'normal' },
    { id: 'l8', name: 'Ibrahima Sow', storeId: 'm5', dailyTarget: 12, archived: false, pattern: 'normal' },
    { id: 'l9', name: 'Yanis Amrani', storeId: 'm5', dailyTarget: 12, archived: false, pattern: 'renfort' },
    { id: 'l10', name: 'Nicolas Fabre', storeId: 'm4', dailyTarget: 12, archived: false, pattern: 'renfort' },
  ] as (Driver & { pattern: DriverPattern })[],

  /**
   * TARIFS D'EXEMPLE (hypothèses), sans lien avec les tarifs réels des enseignes. En centimes hors taxes.
   * Ordre : 1 à 8 bacs, 9 à 12 bacs, 13 à 20 bacs. Une case absente est hors grille. Majoration en points de base (3500 = 35 %).
   */
  tariffs: {
    c1: {
      delivery: {
        pieton: prices(790),
        'cargo-1h': prices(1250), 'cargo-2h': prices(980, 1260), 'cargo-rdv': prices(1120),
        'elec-2h-5': prices(1090, 1390, 2150), 'elec-2h-10': prices(1820, 2280, 3490),
        'elec-rdv-5': prices(1190), 'elec-rdv-10': prices(1990),
      },
      preparationCents: 200, surchargeBp: 3500,
    },
    c2: {
      delivery: {
        'cargo-h3': prices(1050, 1320),
        'therm-h3-10': prices(1050, 1320, 2060), 'therm-h3-15': prices(1590, 2010, 3190), 'therm-h3-22': prices(2550, 3240, 5020),
        'elec-h3-10': prices(1190, 1470, 2240), 'elec-h3-15': prices(1760, 2180, 3350), 'elec-h3-22': prices(2960, 3630, 5390),
      },
      preparationCents: 200, surchargeBp: 3500,
    },
  } as Record<string, DemoTariff>,

  /** HYPOTHÈSE : répartition des modes, délais et distances. */
  mixes: {
    c1: [
      { share: 0.12, mode: 'pieton', slot: '2h', from: 2, to: 10, maxParcels: 5 },
      { share: 0.1, mode: 'cargo', slot: '1h', from: 3, to: 10, maxParcels: 8 },
      { share: 0.38, mode: 'cargo', slot: '2h', from: 3, to: 25, maxParcels: 12 },
      { share: 0.12, mode: 'cargo', slot: 'rdv', from: 3, to: 25, maxParcels: 8 },
      { share: 0.16, mode: 'electrique', slot: '2h', from: 15, to: 50, maxParcels: 20 },
      { share: 0.04, mode: 'electrique', slot: '2h', from: 51, to: 90, maxParcels: 20 },
      { share: 0.08, mode: 'electrique', slot: 'rdv', from: 15, to: 70, maxParcels: 8 },
    ],
    c2: [
      { share: 0.5, mode: 'cargo', slot: 'h3', from: 4, to: 25, maxParcels: 12 },
      { share: 0.25, mode: 'electrique', slot: 'h3', from: 15, to: 95, maxParcels: 20 },
      { share: 0.17, mode: 'thermique', slot: 'h3', from: 20, to: 100, maxParcels: 20 },
      { share: 0.08, mode: 'thermique', slot: 'h3', from: 101, to: 210, maxParcels: 20 },
    ],
  } as Record<string, OrderMix[]>,

  openingHours: { start: '09:00', end: '20:00' },

  inventory: {
    m1: { bacs: 80, rolls: 8, velos: 1 }, m2: { bacs: 130, rolls: 12, velos: 2 }, m3: { bacs: 55, rolls: 5, velos: 0 },
    m4: { bacs: 125, rolls: 12, velos: 2 }, m5: { bacs: 150, rolls: 16, velos: 2 },
    m6: { bacs: 12, rolls: 1, velos: 0 }, m7: { bacs: 10, rolls: 1, velos: 0 }, m8: { bacs: 18, rolls: 2, velos: 0 },
    m9: { bacs: 14, rolls: 1, velos: 0 }, m10: { bacs: 15, rolls: 1, velos: 0 }, m11: { bacs: 12, rolls: 1, velos: 0 },
  } as Record<string, { bacs: number; rolls: number; velos: number }>,

  vehicles: [
    { id: 'v1', name: 'Utilitaire électrique 1', type: 'electrique', storeId: 'm2', km: 21540 },
    { id: 'v2', name: 'Utilitaire électrique 2', type: 'electrique', storeId: 'm5', km: 17890 },
    { id: 'v3', name: 'Utilitaire thermique 1', type: 'thermique', storeId: 'm1', km: 63875 },
    { id: 'v4', name: 'Vélo cargo 1', type: 'velo-cargo', storeId: 'm2', km: 3120 },
    { id: 'v5', name: 'Vélo cargo 2', type: 'velo-cargo', storeId: 'm4', km: 2460 },
    { id: 'v6', name: 'Vélo cargo 3', type: 'velo-cargo', storeId: 'm5', km: 2140 },
  ] satisfies (Omit<Vehicle, 'readings'> & { km: number })[],
};

export const demo = { ...base, exactDays: undefined as ExactDay[] | undefined,
  ...(import.meta.env.MODE === 'test' ? {} : (publie as unknown as LocalData)), ...local, isLocal: local !== undefined };

export type DemoTariff = Pick<TariffGrid, 'delivery' | 'preparationCents' | 'surchargeBp'>;

function prices(simple: number, volumineuse?: number, lourde?: number): DemoTariff['delivery'][string] {
  return { simple, ...(volumineuse !== undefined && { volumineuse }), ...(lourde !== undefined && { lourde }) };
}
