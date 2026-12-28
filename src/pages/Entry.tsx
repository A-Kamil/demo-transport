import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ImportPanel } from '../components/entry/ImportPanel';
import { QuickPanel } from '../components/entry/QuickPanel';
import { ConfirmEntry, needsConfirmation } from '../components/SaveEntry';
import { buttonClass, PageHeader, Panel, Segmented } from '../components/ui';
import { formatDate, makeDate } from '../domain/dates';
import { applyEntry } from '../domain/entry';
import { formatInt } from '../domain/money';
import type { ActivityLine } from '../domain/types';
import { today, update, useDemo } from '../state/store';

type Mode = 'import' | 'tranche';
/** Au téléphone, on compte sur le terrain : la saisie par tranche s'ouvre en premier. L'import reste à un toucher. */
const DEFAULT_MODE: Mode = window.matchMedia('(width < 40rem)').matches ? 'tranche' : 'import';

export default function Entry() {
  const state = useDemo();
  const [params, setParams] = useSearchParams();
  const mode: Mode = params.get('mode') === 'tranche' ? 'tranche' : params.get('mode') === 'import' ? 'import' : DEFAULT_MODE;
  const asked = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.get('date') ?? '');
  const askedDate = asked && makeDate(Number(asked[1]), Number(asked[2]), Number(asked[3]));
  const [pending, setPending] = useState<ActivityLine[] | null>(null);
  const [saved, setSaved] = useState<{ deliveries: number; prepared: number; date: string } | null>(null);
  const done = useRef<HTMLDivElement>(null);
  useEffect(() => { if (saved) done.current?.focus(); }, [saved]);

  const save = (lines: ActivityLine[]) => {
    update((s) => applyEntry(s, lines));
    setPending(null);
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
    <PageHeader title="Saisie de l'activité" intro="Deux façons de faire, au choix. Les deux alimentent les mêmes bilans et les mêmes factures." />
    <div className="mb-4">
      <Segmented<Mode> label="Mode de saisie" value={mode} options={[{ id: 'import', label: 'Option 1 : import Excel', short: 'Import Excel' }, { id: 'tranche', label: 'Option 2 : saisie par tranche', short: 'Saisie par tranche' }]}
        onChange={(m) => setParams((p) => { p.set('mode', m); return p; }, { replace: true })} />
    </div>
    {/* Les deux options restent montées : changer d'onglet ne perd pas la saisie en cours. */}
    <div hidden={mode !== 'import'}><ImportPanel onSubmit={submit} /></div>
    <div hidden={mode !== 'tranche'}><QuickPanel initialDate={askedDate || today} initialDriverId={params.get('livreur') ?? ''} onSubmit={submit} /></div>
    {pending && <ConfirmEntry lines={pending} onCancel={() => setPending(null)} onConfirm={() => save(pending)} />}
  </>;
}
