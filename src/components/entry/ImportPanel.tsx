import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDate } from '../../domain/dates';
import { IMPORT_COLUMNS, readRows, toCsv, type Cell } from '../../domain/importer';
import { formatCents, formatInt } from '../../domain/money';
import { bandLabel, OFF_GRID } from '../../domain/pricing';
import { sampleRows } from '../../domain/seed';
import type { ActivityLine } from '../../domain/types';
import { today, useDemo } from '../../state/store';
import { Badge, Button, cx, Notice, Panel } from '../ui';
import { readFile } from './readFile';

const PREVIEW = 10;

export function ImportPanel({ onSubmit }: { onSubmit: (lines: ActivityLine[]) => void }) {
  const state = useDemo();
  const money = state.profile === 'direction';
  const input = useRef<HTMLInputElement>(null);
  const job = useRef(0);
  const [file, setFile] = useState<{ name: string; rows: Cell[][] } | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [over, setOver] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const result = useMemo(() => (file ? readRows(file.rows, state, today) : null), [file, state]);

  const ready = !!result && !result.fatal;
  const preview = useRef<HTMLDivElement>(null);
  // Le résultat doit se voir tout de suite : on y amène l'écran et le lecteur d'écran.
  useEffect(() => {
    if (!ready) return;
    preview.current?.focus({ preventScroll: true });
    preview.current?.scrollIntoView({ block: 'start' });
  }, [ready, file]);

  const show = (name: string, rows: Cell[][]) => { job.current++; setReading(false); setError(''); setShowAll(false); setFile({ name, rows }); };
  const open = async (f: File | undefined) => {
    if (!f) return;
    const mine = ++job.current;
    setFile(null); setError(''); setReading(true);
    try {
      const rows = await readFile(f);
      if (mine === job.current) show(f.name, rows);
    } catch (e) {
      if (mine === job.current) { setError((e as Error).message); setReading(false); }
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(sampleRows(today))], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `exemple-activite-${today}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const storeName = (id: string) => state.stores.find((s) => s.id === id)?.name;
  const driverName = (id: string) => state.drivers.find((d) => d.id === id)?.name;
  const rows = result ? (showAll ? result.valid : result.valid.slice(0, PREVIEW)) : [];

  return (
    // Le dépôt marche dans tout ce panneau, aperçu compris. Ailleurs, App.tsx empêche le navigateur d'ouvrir le fichier.
    <div className="min-h-[60dvh] space-y-4"
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files[0]); }}>
      <input ref={input} type="file" accept=".xlsx,.csv" className="hidden" aria-label="Fichier d'activité" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} />
      {!ready && <Panel title="Import Excel, détail par commande">
        <div
          className={cx('rounded-[20px] border-2 border-dashed px-4 py-8 text-center', over ? 'border-primary bg-primary-soft' : 'border-edge bg-page')}>
          <p className="text-lg font-semibold">Déposez votre fichier ici</p>
          <p className="mt-1 text-muted">Excel (.xlsx) ou CSV, une ligne par commande</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button variant="primary" onClick={() => show("Fichier d'exemple", sampleRows(today))}>Utiliser le fichier d'exemple</Button>
            <Button onClick={() => input.current?.click()}>Choisir un fichier</Button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-muted">
          <p>Colonnes attendues : {IMPORT_COLUMNS.join(', ')}.</p>
          <Button variant="quiet" className="text-sm" onClick={download}>Télécharger l'exemple (CSV)</Button>
        </div>
      </Panel>}

      {reading && <Notice>Lecture du fichier…</Notice>}
      {error && <Notice tone="bad">{error}</Notice>}
      {result?.fatal && <Notice tone="bad">{file!.name} : {result.fatal}</Notice>}

      {result && ready && (
        <div ref={preview} tabIndex={-1} className="outline-none"><Panel title="Aperçu avant validation" aside={<span className="text-sm break-all text-muted">{file!.name}</span>}>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div><dt className="text-sm text-muted">Lignes correctes</dt><dd className="figure">{formatInt(result.valid.length)}</dd></div>
            <div><dt className="text-sm text-muted">Lignes en erreur</dt><dd className={cx('figure', result.errors.length > 0 && 'text-bad')}>{formatInt(result.errors.length)}</dd></div>
            <div><dt className="text-sm text-muted">Hors grille</dt><dd className="figure">{formatInt(result.unpriced)}</dd></div>
            {money
              ? <div><dt className="text-sm text-muted">Total calculé HT</dt><dd className="figure whitespace-nowrap">{formatCents(result.totalCents)}</dd></div>
              : <div><dt className="text-sm text-muted">Commandes préparées</dt><dd className="figure">{formatInt(result.valid.reduce((a, v) => a + v.line.prepared, 0))}</dd></div>}
          </dl>
          {money && result.unpriced > 0 && <p className="mt-2 text-sm text-muted">Le total ne compte pas encore le prix des livraisons hors grille.</p>}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Button variant="primary" disabled={!result.valid.length} onClick={() => onSubmit(result.valid.map((v) => v.line))}>
              Valider l'import ({formatInt(result.valid.length)} ligne{result.valid.length > 1 && 's'})
            </Button>
            <Button onClick={() => input.current?.click()}>Choisir un autre fichier</Button>
            <Button onClick={() => setFile(null)}>Annuler</Button>
            {result.errors.length > 0 && <p className="text-sm text-muted">Les raisons des erreurs sont sous le tableau.</p>}
          </div>

          {rows.length > 0 && <>
            <ul className="mt-4 divide-y divide-line border-y border-line sm:hidden">{rows.map(({ row, line, price }) => (
              <li key={row} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0"><p className="font-semibold">{line.orderNo}</p><p className="text-sm text-muted">{driverName(line.driverId)}, {String(line.distanceM! / 1000).replace('.', ',')} km, {line.parcels} bac{line.parcels! > 1 && 's'}{line.prepared ? ', préparée' : ''}{money && price.surcharge && line.band !== OFF_GRID ? ', majorée' : ''}</p></div>
                {price.status === 'hors-grille' ? <Badge tone="warn">Hors grille</Badge> : money && <p className="font-semibold whitespace-nowrap">{formatCents(price.totalCents)}</p>}
              </li>))}</ul>
            <div className="mt-4 hidden overflow-x-auto sm:block">
              <table className="table-base">
                <thead><tr><th>Date</th><th>Magasin</th><th>Livreur</th><th>Commande</th><th>Prestation</th><th className="num">Distance</th><th className="num">Bacs</th><th>Préparée</th>
                  {money ? <><th className="num">Livraison</th><th className="num">Préparation</th><th className="num">Total HT</th></> : <th>Remarque</th>}</tr></thead>
                <tbody>{rows.map(({ row, line, price }) => (
                  <tr key={row} className="whitespace-nowrap">
                    <td>{formatDate(line.date)}</td><td>{storeName(line.storeId)}</td><td>{driverName(line.driverId)}</td><td>{line.orderNo}</td><td className="min-w-44 whitespace-normal">{line.band === OFF_GRID ? '–' : bandLabel(line.band!)}</td>
                    <td className="num">{String(line.distanceM! / 1000).replace('.', ',')} km</td><td className="num">{line.parcels}</td><td>{line.prepared ? 'Oui' : 'Non'}</td>
                    {!money ? <td>{price.status === 'hors-grille' && <Badge tone="warn">Hors grille</Badge>}</td>
                      : price.status === 'hors-grille' ? <td className="num" colSpan={3}><Badge tone="warn">Hors grille, prix à saisir</Badge></td>
                        : <><td className="num">{formatCents(price.deliveryCents)}{price.surcharge && <span className="block text-xs text-muted">majorée</span>}</td><td className="num">{price.prepCents ? formatCents(price.prepCents) : '–'}</td><td className="num font-semibold">{formatCents(price.totalCents)}</td></>}
                  </tr>))}</tbody>
              </table>
            </div>
            {result.valid.length > rows.length && <Button className="mt-3" onClick={() => setShowAll(true)}>Afficher les {formatInt(result.valid.length)} lignes</Button>}
          </>}

          {result.errors.length > 0 && (
            <div className="mt-5">
              <h3 className="font-semibold">Lignes en erreur, non importées</h3>
              <ul className="mt-2 max-h-60 divide-y divide-line overflow-y-auto rounded-2xl border border-line">
                {result.errors.map((e) => <li key={e.row} className="px-3 py-2"><strong>Ligne {e.row}</strong> : {e.reasons.join(' ; ')}</li>)}
              </ul>
            </div>
          )}
        </Panel></div>
      )}
    </div>
  );
}
