import { parseCsv, type Cell } from '../../domain/importer';

const MAX_BYTES = 5 * 1024 * 1024;

/** Lit le fichier dans le navigateur. Lève une erreur au message lisible par l'utilisateur. */
export async function readFile(file: File): Promise<Cell[][]> {
  const ext = file.name.toLowerCase().split('.').pop();
  if (ext === 'xls') throw new Error("L'ancien format .xls n'est pas accepté. Dans Excel, enregistrez le fichier au format .xlsx, puis recommencez.");
  if (ext !== 'xlsx' && ext !== 'csv') throw new Error('Format non accepté. Choisissez un fichier .xlsx ou .csv.');
  if (file.size > MAX_BYTES) throw new Error('Fichier trop lourd : 5 Mo au maximum. Découpez-le par semaine ou par mois.');
  if (file.size === 0) throw new Error('Le fichier est vide.');
  if (ext === 'csv') {
    const bytes = await file.arrayBuffer();
    // Excel en français enregistre souvent ses CSV en windows-1252, pas en UTF-8.
    try { return parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { return parseCsv(new TextDecoder('windows-1252').decode(bytes)); }
  }
  try {
    const { readSheet } = await import('read-excel-file/browser');
    return (await readSheet(file)) as Cell[][];
  } catch {
    throw new Error("Ce fichier Excel n'a pas pu être lu. Vérifiez qu'il s'ouvre dans Excel et qu'il n'est pas protégé par un mot de passe.");
  }
}
