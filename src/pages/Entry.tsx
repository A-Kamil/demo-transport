import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ImportPanel } from '../components/entry/ImportPanel';
import { DriverPanel } from '../components/entry/DriverPanel';
import { StorePanel } from '../components/entry/StorePanel';
import { ConfirmEntry, needsConfirmation } from '../components/SaveEntry';
import { buttonClass, Field, Notice, PageHeader, Panel, Segmented } from '../components/ui';
import { formatDate, makeDate } from '../domain/dates';
import { applyEntry } from '../domain/entry';
import { formatInt } from '../domain/money';
import type { ActivityLine } from '../domain/types';
import { today, update, useDemo } from '../state/store';

type Mode = 'import' | 'tranche';
/** Au téléphone, on compte sur le terrain : la saisie rapide s'ouvre en premier. L'import reste à un toucher. */
const DEFAULT_MODE: Mode = window.matchMedia('(width < 40rem)').matches ? 'tranche' : 'import';

type Section = 'livreurs' | 'magasins';

/** Confirmation d'une saisie rapide, amenée à l'écran si elle n'y est pas. */
function Saved({ text, date }: { text: string; date: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: 'center' }); }, []);
  return <div ref={ref}><Notice tone="good">{text} <Link className="font-semibold underline" to={`/bilan?date=${date}`}>Voir le bilan</Link></Notice></div>;
}

export default function Entry() {
  const state = useDemo();
  const [params, setParams] = useSearchParams();
  const mode: Mode = params.get('mode') === 'tranche' ? 'tranche' : params.get('mode') === 'import' ? 'import' : DEFAULT_MODE;
  const asked = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.get('date') ?? '');
  const askedDate = asked && makeDate(Number(asked[1]), Number(asked[2]), Number(asked[3]));
  const [pending, setPending] = useState<ActivityLine[] | null>(null);
  const [saved, setSaved] = useState<{ deliveries: number; prepared: number; date: string } | null>(null);
  const [date, setDate] = useState(askedDate || today);
  /** Dernier enregistrement de la saisie rapide. « n » vide le formulaire enregistré, sans toucher à l'autre. */
  const [quick, setQuick] = useState<Record<Section, { n: number; text: string }>>({ livreurs: { n: 0, text: '' }, magasins: { n: 0, text: '' } });
  const done = useRef<HTMLDivElement>(null);
  useEffect(() => { if (saved) done.current?.focus(); }, [saved]);

  const save = (lines: ActivityLine[]) => {
    update((s) => applyEntry(s, lines));
    setPending(null);
    // Saisie rapide : on reste sur l'écran, pour enchaîner sur un autre magasin ou sur l'autre section.
    if (!lines.some((l) => l.driverId && l.storeId)) {
      const section: Section = lines[0].storeId ? 'magasins' : 'livreurs';
      const n = lines.reduce((a, l) => a + l.deliveries, 0);
      const who = lines[0].storeId ? state.stores.find((s) => s.id === lines[0].storeId)?.name : `${lines.length} livreur${lines.length > 1 ? 's' : ''}`;
      const text = `${who}, ${formatDate(lines[0].date)} : ${formatInt(n)} livraison${n > 1 ? 's' : ''} enregistrée${n > 1 ? 's' : ''}.`;
      return setQuick((q) => ({ ...q, [section]: { n: q[section].n + 1, text } }));
    }
    setSaved({
      deliveries: lines.reduce((a, l) => a + l.deliveries, 0),
      prepared: lines.reduce((a, l) => a + l.prepared, 0),
      date: lines.reduce((a, l) => (l.date > a ? l.date : a), ''),
    });
  };
  const submit = (lines: ActivityLine[]) => (needsConfirmation(state, lines) ? setPending(lines) : save(lines));

  if (saved) {
    return <>
      <PageHeader title="Saisie de l'activité" />
      <Panel>
        <div ref={done} tabIndex={-1} role="status" className="outline-none">
          <h2 className="text-xl font-semibold">Activité enregistrée</h2>
          <p className="mt-1 text-lg">{formatInt(saved.deliveries)} livraison{saved.deliveries > 1 && 's'}, {formatInt(saved.prepared)} commande{saved.prepared > 1 && 's'} préparée{saved.prepared > 1 && 's'}.</p>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          {state.profile === 'direction' && <Link className={buttonClass('primary')} to="/">Voir la vue globale</Link>}
          <Link className={buttonClass(state.profile === 'direction' ? 'secondary' : 'primary')} to={`/bilan?date=${saved.date}`}>Voir le bilan du {formatDate(saved.date)}</Link>
          <button type="button" className={buttonClass()} onClick={() => { setParams({ mode }, { replace: true }); setSaved(null); }}>Nouvelle saisie</button>
        </div>
      </Panel>
    </>;
  }

  return <>
    <PageHeader title="Saisie de l'activité" intro="Importez un fichier, ou saisissez vos totaux : d'un côté les livreurs, de l'autre les magasins." />
    <div className="mb-4">
      <Segmented<Mode> label="Mode de saisie" value={mode} options={[{ id: 'import', label: 'Option 1 : import Excel', short: 'Import Excel' }, { id: 'tranche', label: 'Option 2 : saisie rapide', short: 'Saisie rapide' }]}
        onChange={(m) => setParams((p) => { p.set('mode', m); return p; }, { replace: true })} />
    </div>
    {/* Les deux options restent montées : changer d'onglet ne perd pas la saisie en cours. */}
    <div hidden={mode !== 'import'}><ImportPanel onSubmit={submit} /></div>
    <div hidden={mode !== 'tranche'} className="space-y-4">
      <div className="max-w-60"><Field label="Date"><input type="date" className="field" max={today} value={date} onChange={(e) => { setDate(e.target.value); setQuick((q) => ({ livreurs: { ...q.livreurs, text: '' }, magasins: { ...q.magasins, text: '' } })); }} /></Field></div>
      {quick.livreurs.text && <Saved key={`sl${quick.livreurs.n}`} text={quick.livreurs.text} date={date} />}
      <DriverPanel key={`l${quick.livreurs.n}`} date={date} firstId={params.get('livreur') ?? ''} onSubmit={submit} />
      {quick.magasins.text && <Saved key={`sm${quick.magasins.n}`} text={quick.magasins.text} date={date} />}
      <StorePanel key={`m${quick.magasins.n}`} date={date} onSubmit={submit} />
    </div>
    {pending && <ConfirmEntry lines={pending} onCancel={() => setPending(null)} onConfirm={() => save(pending)} />}
  </>;
}
