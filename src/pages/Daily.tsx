import { Fragment, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Avatar, Button, buttonClass, CountInput, cx, DateStepper, Empty, Field, Modal, Notice, PageHeader, Panel, RateBadge } from '../components/ui';
import { demo } from '../config/demo';
import { dayKey, deliveriesPerDay, expectedOn, lastActualDate, mismatches, statKey, targetShare, totals, whatsappReport, type DayStat } from '../domain/activity';
import { addDays, formatDate, formatLong, holidayName } from '../domain/dates';
import { issuedInvoicesFor, removeEntry } from '../domain/entry';
import { formatCents, formatInt } from '../domain/money';
import { bandLabel, classLabel, OFF_GRID, priceLine } from '../domain/pricing';
import type { Driver, Store } from '../domain/types';
import { today, update, useDemo, useStats } from '../state/store';

/** Date de l'adresse, si elle est lisible et pas dans le futur. */
function readParam(v: string | null): string | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v > today) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
}
type Row = { driver: Driver | null; stat: DayStat | null };
const km = (m: number) => `${String(m / 1000).replace('.', ',')} km`;

export default function Daily() {
  const state = useDemo();
  const stats = useStats();
  const [params, setParams] = useSearchParams();
  const [detail, setDetail] = useState<{ storeId: string; driverId: string } | null>(null);
  const [report, setReport] = useState(false);

  const last = lastActualDate(state.activity, today);
  const date = readParam(params.get('date')) ?? last;
  const go = (d: string) => { if (d && d <= today) setParams({ date: d }, { replace: true }); };

  const day = [...stats.values()].filter((s) => s.date === date);
  const perDay = deliveriesPerDay(day);
  const expected = expectedOn(state);
  const hasEntry = new Set(day.map((s) => s.driverId));
  const groups = state.stores.map((store) => {
    const rows: Row[] = [];
    const alone = stats.get(statKey(date, store.id, '')) ?? null;
    if (alone) rows.push({ driver: null, stat: alone });
    for (const driver of state.drivers) {
      const stat = stats.get(statKey(date, store.id, driver.id)) ?? null;
      if (stat) rows.push({ driver, stat });
      // Un livreur déjà saisi dans un autre magasin ce jour-là n'est pas « sans saisie » ici.
      else if (!store.archived && !driver.archived && driver.storeId === store.id && !hasEntry.has(driver.id) && expected(driver.id, date)) rows.push({ driver, stat: null });
    }
    return { store: store as Store | null, rows, total: totals(day, state.drivers, date, date, store.id) };
  }).filter((g) => g.rows.length);
  // Livreurs saisis sans magasin : un groupe à part, compté pour la paye seulement.
  const alone = state.drivers.flatMap((driver): Row[] => { const stat = stats.get(statKey(date, '', driver.id)); return stat ? [{ driver, stat }] : []; });
  if (alone.length) groups.push({ store: null, rows: alone, total: { ...totals(alone.map((x) => x.stat!), state.drivers, date, date), deliveries: alone.reduce((a, x) => a + x.stat!.deliveries, 0) } });
  const gap = mismatches(day, date, date)[0];
  const all = totals(day, state.drivers, date, date);
  const holiday = holidayName(date);
  const open = detail && { driver: state.drivers.find((d) => d.id === detail.driverId), store: state.stores.find((s) => s.id === detail.storeId) };

  return <>
    <PageHeader title="Bilan du jour">
      <Button variant="primary" disabled={!day.length} onClick={() => setReport(true)}>Rapport WhatsApp</Button>
    </PageHeader>

    <DateStepper title={<>{formatLong(date)}{holiday && `, férié (${holiday})`}</>} previous={{ label: 'Jour précédent', onClick: () => go(addDays(date, -1)) }}
      next={{ label: 'Jour suivant', disabled: date >= today, onClick: () => go(addDays(date, 1)) }}>
      <input type="date" aria-label="Date du bilan" className="field w-auto" max={today} value={date} onChange={(e) => go(e.target.value)} />
      {date !== last && <Button variant="quiet" onClick={() => go(last)}>Dernier jour saisi</Button>}
    </DateStepper>

    {gap && <div className="mb-4"><Notice tone="warn"><strong>Les deux saisies ne concordent pas.</strong> Livreurs : {formatInt(gap.drivers)} livraisons. Magasins : {formatInt(gap.stores)} livraisons. <Link className="font-semibold underline" to={`/saisie?mode=tranche&date=${date}`}>Compléter la saisie</Link></Notice></div>}
    <Panel>
      {!day.length ? (
        <Empty title={`Aucune activité saisie le ${formatDate(date)}`}>
          <Link className={buttonClass('primary')} to={`/saisie?date=${date}`}>Saisir l'activité</Link>
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="table-base max-sm:[&_span]:whitespace-normal max-sm:[&_td]:px-1.5 max-sm:[&_th]:px-1.5">
            <thead><tr><th>Livreur</th><th className="num"><span className="sm:hidden">Livr.</span><span className="hidden sm:inline">Livraisons</span></th><th className="num"><span className="sm:hidden">Prép.</span><span className="hidden sm:inline">Préparations</span></th><th className="num hidden sm:table-cell">Objectif</th><th>Activité</th></tr></thead>
            <tbody>
              {groups.map(({ store, rows, total }) => (
                <Fragment key={store?.id ?? 'livreurs'}>
                  <tr className="bg-page font-semibold">
                    <th scope="rowgroup" className="text-base! text-ink!">{store?.name ?? 'Livreurs saisis sans magasin'}</th>
                    <td className="num">{total.deliveries ? formatInt(total.deliveries) : '–'}</td>
                    <td className="num">{total.deliveries ? formatInt(total.prepared) : '–'}</td>
                    <td className="num hidden sm:table-cell">{total.targets ? formatInt(total.targets) : '–'}</td>
                    <td>{total.rate !== null && <RateBadge rate={total.rate} />}</td>
                  </tr>
                  {rows.map(({ driver, stat }) => (
                    <tr key={driver?.id ?? 'magasin'}>
                      <td><span className="flex items-center gap-3">{driver && <Avatar name={driver.name} />}{stat
                        ? <button type="button" className="min-h-10 text-left font-semibold text-primary underline underline-offset-4" onClick={() => setDetail({ storeId: store?.id ?? '', driverId: driver?.id ?? '' })}>{driver?.name ?? 'Saisie du magasin, sans livreur'}</button>
                        : driver?.name}</span></td>
                      {stat ? <>
                        <td className="num text-lg font-semibold">{stat.deliveries}</td><td className="num">{stat.prepared}</td>
                        <td className="num hidden sm:table-cell">{driver ? formatInt(targetShare(stat, driver.dailyTarget, perDay)) : '–'}</td><td>{driver && <RateBadge rate={perDay.get(dayKey(stat))! / driver.dailyTarget} />}</td>
                      </> : <>
                        <td className="num">–</td><td className="num">–</td><td className="num hidden sm:table-cell">{driver?.dailyTarget}</td>
                        <td>Pas de saisie<br className="sm:hidden" /> <Link className="font-semibold text-primary underline underline-offset-4" to={`/saisie?mode=tranche&date=${date}&livreur=${driver?.id}`}>Saisir</Link></td>
                      </>}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
            <tfoot><tr className="text-lg font-semibold"><td>Total{alone.length > 0 && ' des magasins'}</td><td className="num">{formatInt(all.deliveries)}</td><td className="num">{formatInt(all.prepared)}</td><td className="num hidden sm:table-cell">{formatInt(all.targets)}</td><td>{all.rate !== null && <RateBadge rate={all.rate} />}</td></tr></tfoot>
          </table>
        </div>
      )}
      {day.length > 0 && <p className="mt-3 text-sm text-muted">Activité = livraisons du livreur dans la journée ÷ son objectif. S'il passe par plusieurs magasins, son objectif est réparti entre eux. Faible sous 60 %, à surveiller de 60 à moins de 85 %, bon à partir de 85 %.</p>}
    </Panel>

    {open && (open.driver || open.store) && <DayDetail driver={open.driver} store={open.store} date={date} onClose={() => setDetail(null)} />}
    {report && <Report text={whatsappReport(state, stats, date, demo.companyName)} onClose={() => setReport(false)} />}
  </>;
}

/** Journée d'un livreur dans un magasin, ou d'un seul des deux quand la saisie est séparée. */
function DayDetail({ driver, store, date, onClose }: { driver?: Driver; store?: Store; date: string; onClose: () => void }) {
  const state = useDemo();
  const money = state.profile === 'direction';
  const [target, setTarget] = useState(driver?.dailyTarget ?? 0);
  const [removing, setRemoving] = useState(false);
  const priced = state.activity
    .filter((l) => l.date === date && l.storeId === (store?.id ?? '') && l.driverId === (driver?.id ?? ''))
    .map((line) => ({ line, price: priceLine(line, store?.clientId ?? '', state.grids) }));
  const orders = priced.filter((x) => x.line.origin === 'import');
  const slices = priced.filter((x) => x.line.origin === 'saisie');
  const deliveries = priced.reduce((a, x) => a + x.line.deliveries, 0);
  const dayTotal = state.activity.reduce((a, l) => a + (l.date === date && l.driverId === driver?.id ? l.deliveries : 0), 0);
  const missing = priced.some((x) => x.price.status === 'hors-grille');
  const amount = (p: (typeof priced)[number]['price']) => (p.status === 'hors-grille' ? 'Hors grille, prix à saisir' : p.status === 'sans-tarif' ? 'Aucun tarif' : formatCents(p.totalCents));

  const who = [driver?.name, store?.name].filter(Boolean).join(', ');
  const issued = issuedInvoicesFor(state, priced.map((x) => x.line));

  return (
    <Modal wide title={`${who}, ${formatDate(date)}`} onClose={onClose} footer={removing
      ? <><Button onClick={() => setRemoving(false)}>Garder la saisie</Button><Button variant="danger" onClick={() => { update((s) => removeEntry(s, date, store?.id ?? '', driver?.id ?? '')); onClose(); }}>Confirmer la suppression</Button></>
      : <Button variant="danger" onClick={() => setRemoving(true)}>Supprimer cette saisie</Button>}>
      {removing && <div className="mb-4"><Notice tone="warn">Les {deliveries} livraisons ({who}) du {formatDate(date)} seront effacées, prix hors grille compris.{issued.length > 0 && ` La facture ${issued[0].number} est déjà émise : elle ne changera pas toute seule.`}</Notice></div>}
      <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <p><span className="block text-sm text-muted">Livraisons</span><span className="figure">{deliveries}</span></p>
        {driver && <p className="pb-1"><RateBadge rate={dayTotal / driver.dailyTarget} />{dayTotal !== deliveries && <span className="block text-sm text-muted">{dayTotal} livraisons sur la journée, tous magasins</span>}</p>}
        {money && store && <p><span className="block text-sm text-muted">Total HT{missing && ', hors prix à saisir'}</span><span className="figure">{formatCents(priced.reduce((a, x) => a + x.price.totalCents, 0))}</span></p>}
        {driver && <div className="w-44"><Field label="Objectif par jour">
          <CountInput label="Objectif par jour" max={99} value={target} onChange={(n) => {
            setTarget(n);
            if (n >= 1) update((s) => ({ ...s, drivers: s.drivers.map((d) => (d.id === driver.id ? { ...d, dailyTarget: n } : d)) }));
          }} />
        </Field></div>}
      </div>
      {driver && target < 1 && <div className="mb-3"><Notice tone="bad">L'objectif doit être compris entre 1 et 99. L'ancien ({driver.dailyTarget}) est conservé.</Notice></div>}
      {driver && <p className="mb-3 text-sm text-muted">L'objectif s'applique à toutes les journées de ce livreur, passées comprises.</p>}
      {!store && <Notice>Saisie par livreur, sans magasin : ces livraisons comptent pour la paye et l'activité, pas pour le chiffre d'affaires.</Notice>}

      {orders.length > 0 && <div className="overflow-x-auto"><table className="table-base max-sm:[&_td]:px-1 max-sm:[&_th]:px-1">
        <thead><tr><th>N° de commande</th><th>Prestation</th><th className="num">Distance</th><th className="num">Bacs</th><th>Préparée</th>{money && <th className="num">Prix HT</th>}</tr></thead>
        <tbody>{orders.map(({ line: l, price }) => (
          <tr key={l.id}><td>{l.orderNo}</td><td>{l.band === OFF_GRID ? '–' : bandLabel(l.band!)}</td><td className="num">{km(l.distanceM ?? 0)}</td><td className="num">{l.parcels}</td><td>{l.prepared ? 'Oui' : 'Non'}</td>
            {money && <td className={cx('num', price.status !== 'ok' && 'font-semibold text-warn')}>{amount(price)}</td>}</tr>))}</tbody>
      </table></div>}

      {store && slices.length > 0 && <>
        <div className="mb-3"><Notice>Saisie rapide par tranche : le détail de chaque commande n'est pas conservé.</Notice></div>
        <div className="overflow-x-auto"><table className="table-base max-sm:[&_td]:px-1 max-sm:[&_th]:px-1">
          <thead><tr><th>Tranche</th><th className="num">Quantité</th>{money && <th className="num">Total HT</th>}</tr></thead>
          <tbody>{slices.map(({ line: l, price }) => (
            <tr key={l.id}><td>{l.band && l.parcelClass ? `${bandLabel(l.band).replace(/^h/, 'H')}, ${classLabel(l.parcelClass)}` : 'Commandes préparées'}</td><td className="num">{l.deliveries || l.prepared}</td>
              {money && <td className={cx('num', price.status !== 'ok' && 'font-semibold text-warn')}>{amount(price)}</td>}</tr>))}</tbody>
        </table></div>
      </>}
    </Modal>
  );
}

function Report({ text, onClose }: { text: string; onClose: () => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [result, setResult] = useState<'copie' | 'echec' | null>(null);
  const copy = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      // Presse-papiers absent hors HTTPS (téléphone sur le réseau local) : copie de la sélection.
      area.current?.focus();
      area.current?.select();
      ok = document.execCommand('copy');
    }
    setResult(ok ? 'copie' : 'echec');
  };
  return (
    <Modal title="Rapport WhatsApp" onClose={onClose} footer={<>
      <Button onClick={() => void copy()}>Copier</Button>
      <a className={buttonClass('primary')} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">Ouvrir dans WhatsApp</a></>}>
      <textarea ref={area} readOnly aria-label="Aperçu du message" className="field py-3 leading-relaxed" rows={Math.min(18, text.split('\n').length + 1)} value={text} />
      <p className="my-3 text-sm text-muted">Aucun message n'est envoyé automatiquement : vous choisissez le destinataire dans WhatsApp.</p>
      {result === 'copie' && <Notice tone="good">Message copié.</Notice>}
      {result === 'echec' && <Notice tone="bad">Copie impossible. Sélectionnez le texte et copiez-le à la main.</Notice>}
    </Modal>
  );
}
