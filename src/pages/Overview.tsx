import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { RevenueChart } from '../components/RevenueChart';
import { Badge, Button, buttonClass, DateStepper, PageHeader, Panel, RateBadge, Segmented } from '../components/ui';
import {
  buildSeries, comparison, invoicesToIssue, lastActualDate, entriesToDo, mismatches, periodOf, ratePercent, shiftAnchor, totals, unpricedLines, type Granularity,
} from '../domain/activity';
import { addDays, formatDate, formatLong, formatMonth, monthOf } from '../domain/dates';
import { invoicesToCorrect } from '../domain/invoices';
import { formatCents, formatInt } from '../domain/money';
import { today, useDemo, useStats } from '../state/store';

function Delta({ now, before, points }: { now: number; before: number; points?: boolean }) {
  const v = points ? Math.round((now - before) * 100) : before ? Math.round(((now - before) / before) * 100) : null;
  if (v === null) return <span>Pas de comparaison</span>;
  return <span className="font-semibold">{v > 0 ? '+' : v < 0 ? '−' : '='}{v !== 0 && Math.abs(v)}{v !== 0 && (points ? ' pts' : ' %')}</span>;
}

export default function Overview() {
  const state = useDemo();
  const stats = useStats();
  const [granularity, setGranularity] = useState<Granularity>('jour');
  const [storeId, setStoreId] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);

  const last = lastActualDate(state.activity, today);
  const anchor = chosen ?? last;
  const period = periodOf(granularity, anchor);
  const { current, previous } = comparison(granularity, anchor, last);
  const future = period.from > last;
  const all = [...stats.values()];
  const sum = (p: { from: string; to: string }, id?: string) => totals(all, state.drivers, p.from, p.to, id);
  const now = sum(current, storeId);
  const before = sum(previous, storeId);

  const stores = state.stores.filter((s) => (!storeId || s.id === storeId) && (!s.archived || sum(current, s.id).deliveries > 0));
  const activeIds = state.stores.filter((s) => !s.archived).map((s) => s.id);
  const chartPeriod = granularity === 'jour' ? { from: addDays(anchor, -7), to: addDays(anchor, 7) } : period;
  const points = buildSeries(all, storeId ? [storeId] : state.stores.map((s) => s.id), activeIds, chartPeriod.from, chartPeriod.to, today);
  const done = points.reduce((a, p) => a + (p.actual?.revenueCents ?? 0), 0);
  const planned = points.reduce((a, p) => a + (p.forecast?.revenueCents ?? 0), 0);

  const title = granularity === 'jour' ? formatLong(anchor) : granularity === 'mois' ? formatMonth(monthOf(anchor)) : `du ${formatDate(period.from)} au ${formatDate(period.to)}`;
  const versus = previous.from === previous.to ? formatLong(previous.from) : `du ${formatDate(previous.from)} au ${formatDate(previous.to)}`;

  const { today: due, forgotten: missing } = entriesToDo(state, stats, today);
  const todo = due.length;
  const gaps = mismatches(all, addDays(today, -31), today);
  const unpriced = unpricedLines(state);
  const toIssue = invoicesToIssue(state, today);
  const toCorrect = useMemo(() => invoicesToCorrect(state), [state]);
  const clientName = (id: string) => state.clients.find((c) => c.id === id)?.name;

  const kpis = [
    { label: 'Livraisons', value: formatInt(now.deliveries), delta: <Delta now={now.deliveries} before={before.deliveries} /> },
    { label: 'Commandes préparées', value: formatInt(now.prepared), delta: <Delta now={now.prepared} before={before.prepared} /> },
    { label: "Chiffre d'affaires HT", value: formatCents(now.revenueCents), delta: <Delta now={now.revenueCents} before={before.revenueCents} /> },
    { label: "Taux d'activité moyen", value: now.rate === null ? '–' : `${ratePercent(now.rate)} %`, delta: now.rate !== null && before.rate !== null ? <Delta now={now.rate} before={before.rate} points /> : <span>Pas de comparaison</span> },
  ];

  return <>
    <PageHeader title="Vue globale">
      <Segmented label="Période" value={granularity} onChange={setGranularity} options={[{ id: 'jour', label: 'Jour' }, { id: 'semaine', label: 'Semaine' }, { id: 'mois', label: 'Mois' }]} />
      <select aria-label="Magasin" className="field max-sm:w-[calc(100vw-2rem)] sm:w-52" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
        <option value="">Tous les magasins</option>
        {state.stores.map((s) => <option key={s.id} value={s.id}>{s.name}{s.archived ? ' (archivé)' : ''}</option>)}
      </select>
    </PageHeader>

    <DateStepper title={title} previous={{ label: 'Précédent', onClick: () => setChosen(shiftAnchor(granularity, anchor, -1)) }}
      next={{ label: 'Suivant', onClick: () => setChosen(shiftAnchor(granularity, anchor, 1)) }}>
      {chosen && chosen !== last && <Button variant="quiet" onClick={() => setChosen(null)}>Revenir au dernier jour saisi</Button>}
    </DateStepper>

    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_17rem]">
      {/* Sous 1280 px, une seule colonne : « À traiter » passe juste après les chiffres clés. */}
      <div className="min-w-0 max-xl:contents xl:space-y-4">
        <Panel className="border-0 p-0!">
          {future ? <p className="py-4 text-muted">Période à venir : rien n'est encore réalisé. La prévision est dans le graphique.</p> : <>
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(145px,1fr))] gap-2">
              {kpis.map((k) => (
                <div key={k.label} className="rounded-[20px] bg-tile p-4 max-sm:px-3 first:bg-primary first:text-white"><dt className="text-[13px]">{k.label}</dt><dd className="figure mt-1.5 whitespace-nowrap">{k.value}</dd><dd className="mt-1 text-sm">{k.delta}</dd></div>
              ))}
            </dl>
            <p className="mt-4 text-sm text-muted">Écarts avec {versus}.</p>
          </>}
        </Panel>

        {!future && <div className="grid gap-4 max-xl:order-2 md:grid-cols-3">
          {stores.map((s) => {
            const t = sum(current, s.id), p = sum(previous, s.id);
            return (
              <Panel key={s.id}>
                <h2 className="text-lg font-semibold">{s.name}</h2>
                <p className="text-sm text-muted">{state.brands.find((b) => b.id === s.brandId)?.name}, payé par {clientName(s.clientId)}</p>
                {!t.deliveries ? <p className="mt-4 text-muted">Aucune saisie sur cette période.</p> : <div className="max-md:grid max-md:grid-flow-col max-md:grid-cols-2 max-md:grid-rows-[auto_auto] max-md:items-center max-md:gap-x-3">
                  <p className="mt-3 figure">{formatInt(t.deliveries)} <span className="text-sm font-normal tracking-normal text-muted">livraison{t.deliveries > 1 && 's'}</span></p>
                  <p className="text-sm"><Delta now={t.deliveries} before={p.deliveries} /></p>
                  <p className="mt-2 text-xl font-semibold max-md:mt-3">{formatCents(t.revenueCents)} <span className="text-sm font-normal text-muted">HT</span></p>
                  {t.rate !== null && <p className="mt-3 max-md:mt-1"><RateBadge rate={t.rate} /></p>}
                </div>}
              </Panel>
            );
          })}
        </div>}

        <Panel className="max-xl:order-2" title="Chiffre d'affaires par jour">
          <p className="mb-3 text-muted">
            {granularity === 'jour' && `Du ${formatDate(chartPeriod.from)} au ${formatDate(chartPeriod.to)}. `}
            Réalisé <strong className="text-ink">{formatCents(done)}</strong>{planned > 0 && <>, prévu <strong className="text-ink">{formatCents(planned)}</strong></>}
          </p>
          <RevenueChart points={points} />
        </Panel>
      </div>

      <Panel title="À traiter" className="self-start border-0 bg-page! max-xl:order-1 max-xl:w-full">
        {!todo && !missing.length && !gaps.length && !unpriced.length && !toIssue.length && !toCorrect.length ? <p className="text-muted">Tout est à jour.</p> : (
          <div className="space-y-5">
            {todo > 0 && <div>
              <p className="font-semibold">Aujourd'hui : {todo} livreur{todo > 1 && 's'} à saisir</p>
              <Link className={`${buttonClass()} mt-2 w-full`} to="/saisie">Saisir la journée</Link>
            </div>}
            {missing.length > 0 && <div>
              <p className="font-semibold"><Badge tone="warn" dot={false}>{missing.length}</Badge> saisie{missing.length > 1 && 's'} oubliée{missing.length > 1 && 's'}</p>
              <ul className="mt-2 space-y-1 text-sm">{(showAll ? missing : missing.slice(0, 5)).map((m) => (
                <li key={m.date + m.driver.id}><Link className="text-primary underline underline-offset-4 max-lg:inline-flex max-lg:min-h-11 max-lg:items-center" to={`/saisie?mode=tranche&date=${m.date}&livreur=${m.driver.id}`}>{formatDate(m.date)}, {m.driver.name}</Link></li>))}</ul>
              {!showAll && missing.length > 5 && <Button variant="quiet" className="px-0" onClick={() => setShowAll(true)}>Voir les {missing.length} saisies manquantes</Button>}
            </div>}
            {gaps.length > 0 && <div>
              <p className="font-semibold"><Badge tone="warn" dot={false}>{gaps.length}</Badge> jour{gaps.length > 1 && 's'} à vérifier</p>
              <p className="mt-1 text-sm text-muted">Livreurs et magasins n'ont pas le même total.</p>
              <ul className="mt-2 space-y-1 text-sm">{gaps.slice(0, 5).map((g) => (
                <li key={g.date}><Link className="text-primary underline underline-offset-4 max-lg:inline-flex max-lg:min-h-11 max-lg:items-center" to={`/bilan?date=${g.date}`}>{formatDate(g.date)} : {g.drivers} et {g.stores}</Link></li>))}</ul>
            </div>}
            {unpriced.length > 0 && <div>
              <p className="font-semibold"><Badge tone="warn" dot={false}>{unpriced.length}</Badge> hors grille, prix à saisir</p>
              <Link className={`${buttonClass()} mt-2 w-full`} to="/hors-grille">Saisir les prix</Link>
            </div>}
            {toCorrect.length > 0 && <div>
              <p className="font-semibold"><Badge tone="warn" dot={false}>{toCorrect.length}</Badge> facture{toCorrect.length > 1 && 's'} à revoir</p>
              <p className="mt-1 text-sm text-muted">L'activité a changé après l'émission.</p>
              <ul className="mt-2 space-y-2">{toCorrect.map((i) => (
                <li key={i.id}><Link className={`${buttonClass()} w-full py-1 text-center`} to={`/factures/${i.id}`}>{i.clientName}, {formatMonth(i.month)}</Link></li>))}</ul>
            </div>}
            {toIssue.length > 0 && <div>
              <p className="font-semibold"><Badge tone="warn" dot={false}>{toIssue.length}</Badge> facture{toIssue.length > 1 && 's'} à émettre</p>
              <ul className="mt-2 space-y-2">{toIssue.map((f) => (
                <li key={f.clientId + f.month}><Link className={`${buttonClass()} w-full py-1 text-center`} to={`/factures?client=${f.clientId}&mois=${f.month}`}>{clientName(f.clientId)}, {formatMonth(f.month)}</Link></li>))}</ul>
            </div>}
          </div>
        )}
      </Panel>
    </div>
  </>;
}
