/**
 * Seul fichier à modifier pour personnaliser la démo.
 * Tous les noms sont FICTIFS. Ne jamais y mettre un vrai nom de personne, d'entreprise ou d'enseigne.
 * Après une modification, cliquer sur « Réinitialiser la démo » dans l'interface.
 */
import type { Brand, Client, Driver, ParcelClass, Band, Vehicle } from '../domain/types';

/** Comportement du livreur dans les données générées. */
export type DriverPattern = 'normal' | 'faible' | 'hausse';

export const demo = {
  appName: 'Pilotage des livraisons',
  companyName: 'Client A',
  /** Couleur principale : boutons, liens. Le dégradé et le violet du graphique sont dans src/index.css. Éviter rouge, orange et vert : ils sont réservés aux statuts. */
  primaryColor: '#4d3cdf',

  /** Graine du tirage aléatoire : la changer donne un autre jeu de données. */
  seed: 'demo-transport-1',
  historyDays: 90,
  /** Figer la date du jour pour une répétition, par exemple '2026-12-15'. null = vraie date. */
  fixedToday: null as string | null,

  /** HYPOTHÈSE : objectif de livraisons par jour et par livreur. */
  defaultDailyTarget: 20,
  /** HYPOTHÈSE à confirmer avec le client : TVA en points de base (2000 = 20 %). */
  defaultVatBp: 2000,
  invoicePrefix: 'DEMO',

  brands: [
    { id: 'e1', name: 'Enseigne 1' },
    { id: 'e2', name: 'Enseigne 2' },
    { id: 'e3', name: 'Enseigne 3' },
  ] satisfies Brand[],

  clients: [
    { id: 'c1', name: 'Enseigne 1', kind: 'direct', archived: false },
    { id: 'c2', name: 'Enseigne 2', kind: 'direct', archived: false },
    { id: 'c3', name: 'Intermédiaire', kind: 'intermediaire', archived: false },
  ] satisfies Client[],

  stores: [
    { id: 'm1', name: 'Magasin 1', brandId: 'e1', clientId: 'c1' },
    { id: 'm2', name: 'Magasin 2', brandId: 'e2', clientId: 'c2' },
    { id: 'm3', name: 'Magasin 3', brandId: 'e3', clientId: 'c3' },
  ],

  drivers: [
    { id: 'l1', name: 'Livreur Alpha', storeId: 'm1', dailyTarget: 20, archived: false, pattern: 'normal' },
    { id: 'l2', name: 'Livreur Bravo', storeId: 'm1', dailyTarget: 20, archived: false, pattern: 'normal' },
    { id: 'l3', name: 'Livreur Charlie', storeId: 'm2', dailyTarget: 20, archived: false, pattern: 'normal' },
    { id: 'l4', name: 'Livreur Delta', storeId: 'm2', dailyTarget: 20, archived: false, pattern: 'faible' },
    { id: 'l5', name: 'Livreur Écho', storeId: 'm3', dailyTarget: 20, archived: false, pattern: 'hausse' },
    { id: 'l6', name: 'Livreur Foxtrot', storeId: 'm3', dailyTarget: 20, archived: false, pattern: 'hausse' },
  ] satisfies (Driver & { pattern: DriverPattern })[],

  /** TARIFS D'EXEMPLE (hypothèses), en centimes hors taxes. Majoration en points de base (2500 = 25 %). */
  tariffs: {
    c1: grid([600, 800, 1050], [750, 950, 1200], 300, 2500),
    c2: grid([650, 850, 1100], [800, 1000, 1250], 350, 2500),
    c3: grid([500, 650, 850], [600, 750, 950], 250, 2000),
  } as Record<string, DemoTariff>,

  openingHours: { start: '09:00', end: '20:00' },

  inventory: {
    m1: { bacs: 120, rolls: 14, velos: 1 },
    m2: { bacs: 95, rolls: 10, velos: 0 },
    m3: { bacs: 140, rolls: 18, velos: 2 },
  } as Record<string, { bacs: number; rolls: number; velos: number }>,

  vehicles: [
    { id: 'v1', name: 'Utilitaire 1', type: 'thermique', storeId: 'm1', km: 48210 },
    { id: 'v2', name: 'Utilitaire 2', type: 'electrique', storeId: 'm2', km: 21540 },
    { id: 'v3', name: 'Utilitaire 3', type: 'thermique', storeId: 'm3', km: 63875 },
    { id: 'v4', name: 'Vélo cargo 1', type: 'velo-cargo', storeId: 'm3', km: 2140 },
  ] satisfies (Omit<Vehicle, 'readings'> & { km: number })[],
};

export interface DemoTariff {
  delivery: Record<ParcelClass, Record<Band, number>>;
  preparationCents: number;
  surchargeBp: number;
}

function grid(
  small: [number, number, number],
  large: [number, number, number],
  preparationCents: number,
  surchargeBp: number,
): DemoTariff {
  const row = ([a, b, c]: [number, number, number]) => ({ d0_3: a, d3_6: b, d6_10: c });
  return { delivery: { c1_10: row(small), c11p: row(large) }, preparationCents, surchargeBp };
}
