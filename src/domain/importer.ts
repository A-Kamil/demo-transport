import { statKey } from './activity';
import { formatDate, makeDate } from './dates';
import { manualPrices, withManualPrice } from './entry';
import { bandOf, classOf, gridAt, MODES, priceLine, SLOTS, type Price } from './pricing';
import type { ActivityLine, DemoState, IsoDate, Mode, Slot } from './types';

export type Cell = string | number | boolean | Date | null | undefined;

export const IMPORT_COLUMNS = ['Date', 'Magasin', 'Livreur', 'N° de commande', 'Mode', 'Délai', 'Distance (km)', 'Bacs', 'Préparée (oui/non)'];

const FIELDS = {
  date: ['date', 'date de livraison'],
  store: ['magasin'],
  driver: ['livreur'],
  orderNo: ['n de commande', 'no de commande', 'numero de commande', 'n commande', 'commande'],
  mode: ['mode', 'mode de livraison', 'mode de transport'],
  slot: ['delai', 'delai de livraison', 'creneau'],
  distance: ['distance km', 'distance'],
  parcels: ['bacs', 'nombre de bacs', 'nb bacs', 'colis'],
  prepared: ['preparee oui non', 'preparee', 'prepare'],
} as const;
type Field = keyof typeof FIELDS;
const FIELD_LABEL: Record<Field, string> = {
  date: 'date', store: 'magasin', driver: 'livreur', orderNo: 'n° de commande', mode: 'mode', slot: 'délai', distance: 'distance (km)', parcels: 'bacs', prepared: 'préparée (oui/non)',
};

export const normalize = (v: Cell): string =>
  String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Lecture CSV : séparateur « ; », « , » ou tabulation, guillemets doublés acceptés. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\ufeff/, '');
  const head = src.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].reduce((a, b) => (head.split(b).length > head.split(a).length ? b : a));
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export const toCsv = (rows: Cell[][]): string =>
  '\ufeff' + rows.map((r) => r.map((c) => (/[;"\n\r]/.test(String(c ?? '')) ? `"${String(c).replace(/"/g, '""')}"` : String(c ?? ''))).join(';')).join('\r\n');

function readDate(v: Cell): IsoDate | null {
  // read-excel-file rend les cellules de date en heure UTC.
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : makeDate(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  const s = String(v ?? '').trim();
  const fr = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (fr) return makeDate(Number(fr[3]), Number(fr[2]), Number(fr[1]));
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return iso ? makeDate(Number(iso[1]), Number(iso[2]), Number(iso[3])) : null;
}

/** Kilomètres -> mètres entiers. */
function readDistance(v: Cell): number | null {
  const m = /^(\d{1,4}(?:[.,]\d+)?)\s*(?:km)?$/i.exec(String(v ?? '').trim());
  return m ? Math.round(Number(m[1].replace(',', '.')) * 1000) : null;
}

function readBool(v: Cell): boolean | null {
  const s = normalize(v);
  if (['oui', 'o', 'true', 'vrai', '1', 'x'].includes(s)) return true;
  return ['non', 'n', 'false', 'faux', '0', ''].includes(s) ? false : null;
}

const MODE_ALIASES: Record<string, Mode> = { velo: 'cargo', 'velo cargo': 'cargo', electrique: 'electrique', thermique: 'thermique' };
const SLOT_ALIASES: Record<string, Slot> = { rdv: 'rdv' };
const readMode = (v: Cell): Mode | null => MODES.find((m) => normalize(m.label) === normalize(v))?.id ?? MODE_ALIASES[normalize(v)] ?? null;
const readSlot = (v: Cell): Slot | null => SLOTS.find((s) => normalize(s.label) === normalize(v))?.id ?? SLOT_ALIASES[normalize(v)] ?? null;

export interface ValidRow { row: number; line: ActivityLine; price: Price }
export interface RowError { row: number; reasons: string[] }
export interface ImportResult { fatal: string | null; valid: ValidRow[]; errors: RowError[]; totalCents: number; unpriced: number }

const failed = (fatal: string): ImportResult => ({ fatal, valid: [], errors: [], totalCents: 0, unpriced: 0 });

/**
 * Refuse une commande déjà enregistrée ailleurs, pour ne pas la facturer deux fois.
 * Une journée que ce fichier remplace ne compte pas : ses anciennes lignes vont disparaître.
 */
function rejectAlreadySaved(out: ImportResult, state: Pick<DemoState, 'drivers' | 'activity'>): void {
  const wanted = new Set(out.valid.map((v) => `${v.line.storeId}|${v.line.orderNo}`));
  const saved = state.activity.filter((l) => l.orderNo && wanted.has(`${l.storeId}|${l.orderNo}`));
  // Refuser une ligne peut vider une journée, qui n'est alors plus remplacée : on recommence jusqu'à stabilité.
  for (let changed = true; changed; ) {
    const replaced = new Set(out.valid.map((v) => statKey(v.line.date, v.line.storeId, v.line.driverId)));
    const elsewhere = new Map(saved.filter((l) => !replaced.has(statKey(l.date, l.storeId, l.driverId))).map((l) => [`${l.storeId}|${l.orderNo}`, l]));
    const before = out.valid.length;
    out.valid = out.valid.filter((v) => {
      const old = elsewhere.get(`${v.line.storeId}|${v.line.orderNo}`);
      if (old) out.errors.push({ row: v.row, reasons: [`Commande « ${old.orderNo} » déjà enregistrée le ${formatDate(old.date)} pour ${state.drivers.find((d) => d.id === old.driverId)?.name}. Si c'était une erreur, supprimez d'abord cette saisie dans le bilan du jour`] });
      return !old;
    });
    changed = out.valid.length !== before;
  }
  out.errors.sort((a, b) => a.row - b.row);
}

export function readRows(rows: Cell[][], state: Pick<DemoState, 'stores' | 'drivers' | 'grids' | 'activity'>, today: IsoDate): ImportResult {
  const headerIndex = rows.findIndex((r) => r.some((c) => normalize(c) !== ''));
  if (headerIndex < 0) return failed('Le fichier est vide.');
  const header = rows[headerIndex].map(normalize);
  const col = {} as Record<Field, number>;
  const missing: string[] = [];
  for (const f of Object.keys(FIELDS) as Field[]) {
    col[f] = header.findIndex((h) => (FIELDS[f] as readonly string[]).includes(h));
    if (col[f] < 0) missing.push(FIELD_LABEL[f]);
  }
  if (missing.length) return failed(`Colonnes introuvables : ${missing.join(', ')}. La première ligne doit contenir les titres des colonnes.`);

  const stores = new Map(state.stores.filter((s) => !s.archived).map((s) => [normalize(s.name), s]));
  const drivers = new Map(state.drivers.filter((d) => !d.archived).map((d) => [normalize(d.name), d]));
  const seen = new Map<string, number>();
  const prices = manualPrices(state.activity);
  const out: ImportResult = { fatal: null, valid: [], errors: [], totalCents: 0, unpriced: 0 };

  rows.slice(headerIndex + 1).forEach((r, i) => {
    if (r.every((c) => normalize(c) === '')) return;
    const row = headerIndex + 2 + i;
    const get = (f: Field) => r[col[f]];
    const shown = (f: Field) => { const v = get(f); return v instanceof Date ? 'date invalide' : String(v ?? '').trim(); };
    const reasons: string[] = [];
    const need = (f: Field, message: string) => reasons.push(shown(f) ? message : `${FIELD_LABEL[f]} : valeur manquante`);

    const date = readDate(get('date'));
    if (!date) need('date', `Date illisible : « ${shown('date')} » (attendu JJ/MM/AAAA)`);
    else if (date > today) reasons.push(`Date dans le futur : ${formatDate(date)}`);
    const store = stores.get(normalize(get('store')));
    if (!store) need('store', `Magasin inconnu : « ${shown('store')} »`);
    const driver = drivers.get(normalize(get('driver')));
    if (!driver) need('driver', `Livreur inconnu : « ${shown('driver')} »`);
    const orderNo = shown('orderNo');
    if (!orderNo) need('orderNo', '');
    else {
      // Deux enseignes peuvent utiliser le même numéro : le doublon se juge par magasin.
      const key = `${store?.id}|${orderNo}`;
      if (seen.has(key)) reasons.push(`N° de commande en double : « ${orderNo} », déjà lu ligne ${seen.get(key)}`);
      else seen.set(key, row);
    }
    const mode = readMode(get('mode'));
    if (!mode) need('mode', `Mode inconnu : « ${shown('mode')} » (attendu ${MODES.map((m) => m.label).join(', ')})`);
    const slot = readSlot(get('slot'));
    if (!slot) need('slot', `Délai inconnu : « ${shown('slot')} » (attendu ${SLOTS.map((s) => s.label).join(', ')})`);
    const distanceM = readDistance(get('distance'));
    if (distanceM === null) need('distance', `Distance illisible : « ${shown('distance')} »`);
    const parcels = /^\d{1,4}$/.test(shown('parcels')) ? Number(shown('parcels')) : 0;
    if (parcels < 1) need('parcels', `Nombre de bacs invalide : « ${shown('parcels')} » (entier à partir de 1)`);
    const prepared = readBool(get('prepared'));
    if (prepared === null) reasons.push(`Préparée : « ${shown('prepared')} » non reconnu (attendu oui ou non)`);

    if (reasons.length || !date || !store || !driver || !mode || !slot || distanceM === null) {
      out.errors.push({ row, reasons });
      return;
    }
    const line = withManualPrice({
      id: `i-${date}-${store.id}-${driver.id}-${orderNo}`, date, storeId: store.id, driverId: driver.id, origin: 'import', orderNo,
      distanceM, parcels, band: bandOf(gridAt(state.grids, store.clientId, date)?.delivery, mode, slot, distanceM, parcels), parcelClass: classOf(parcels), deliveries: 1, prepared: prepared ? 1 : 0,
    }, prices);
    const price = priceLine(line, store.clientId, state.grids);
    if (price.status === 'sans-tarif') {
      out.errors.push({ row, reasons: [`Aucun tarif en vigueur le ${formatDate(date)} pour ${store.name}`] });
      return;
    }
    out.valid.push({ row, line, price });
  });
  rejectAlreadySaved(out, state);
  out.totalCents = out.valid.reduce((a, v) => a + v.price.totalCents, 0);
  out.unpriced = out.valid.filter((v) => v.price.status === 'hors-grille').length;
  if (!out.valid.length && !out.errors.length) return failed('Le fichier ne contient que la ligne de titres.');
  return out;
}
