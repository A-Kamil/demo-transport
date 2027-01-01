import { useState } from 'react';
import { holidayName, isSurchargeDay } from '../../domain/dates';
import { cellKey, checkQuick, quickToLines, type QuickEntry } from '../../domain/entry';
import { formatCents, formatInt } from '../../domain/money';
import { bandsOf, gridAt, OFF_GRID, PARCEL_CLASSES, priceLine } from '../../domain/pricing';
import type { ActivityLine } from '../../domain/types';
import { today, useDemo } from '../../state/store';
import { Button, CountInput, Field, Notice, Panel } from '../ui';

export function QuickPanel({ initialDate, initialDriverId, onSubmit }: { initialDate: string; initialDriverId: string; onSubmit: (lines: ActivityLine[]) => void }) {
  const state = useDemo();
  const money = state.profile === 'direction';
  const stores = state.stores.filter((s) => !s.archived);
  const drivers = state.drivers.filter((d) => !d.archived);
  const [entry, setEntry] = useState<QuickEntry>(() => {
    const driver = drivers.find((d) => d.id === initialDriverId);
    const storeId = stores.some((s) => s.id === driver?.storeId) ? driver!.storeId : '';
    return { date: initialDate, storeId, driverId: driver?.id ?? '', quantities: {}, prepared: 0 };
  });
  const [error, setError] = useState('');
  const change = (p: Partial<QuickEntry>) => { setEntry((e) => ({ ...e, ...p })); setError(''); };

  const store = stores.find((s) => s.id === entry.storeId);
  const deliveries = Object.values(entry.quantities).reduce((a, b) => a + b, 0);
  const far = PARCEL_CLASSES.reduce((a, c) => a + (entry.quantities[cellKey(OFF_GRID, c.id)] ?? 0), 0);
  const delivery = store && entry.date ? gridAt(state.grids, store.clientId, entry.date)?.delivery : undefined;
  const rows = [...(delivery ? bandsOf(delivery) : []), { id: OFF_GRID, label: 'Hors grille' }];
  /** Les tranches dépendent du donneur d'ordre : en changer vide le tableau. */
  const keepFor = (storeId: string) => (stores.find((s) => s.id === storeId)?.clientId === store?.clientId ? {} : { quantities: {} });
  const prices = store && entry.date ? quickToLines(entry).map((l) => priceLine(l, store.clientId, state.grids)) : [];
  const noTariff = prices.some((p) => p.status === 'sans-tarif');
  const total = prices.reduce((a, p) => a + p.totalCents, 0);
  const prep = prices.reduce((a, p) => a + p.prepCents, 0);
  const surcharge = entry.date !== '' && isSurchargeDay(entry.date);

  const submit = () => {
    const problem = checkQuick(entry, today) ?? (noTariff ? 'Aucun tarif en vigueur à cette date pour ce magasin.' : null);
    setError(problem ?? '');
    if (!problem) onSubmit(quickToLines(entry));
  };
  const own = drivers.filter((d) => d.storeId === entry.storeId);
  const others = drivers.filter((d) => d.storeId !== entry.storeId);
  const option = (d: { id: string; name: string }) => <option key={d.id} value={d.id}>{d.name}</option>;

  return (
    <Panel title="Saisie rapide par tranche">
      <p className="mb-4 text-muted">Dans ce mode, le détail de chaque commande n'est pas conservé.</p>
      <div className="grid grid-cols-2 gap-4 max-sm:gap-3 max-sm:*:first:col-span-2 sm:grid-cols-3">
        <Field label="Date"><input type="date" className="field" max={today} value={entry.date} onChange={(e) => change({ date: e.target.value })} /></Field>
        <Field label="Magasin">
          <select className="field" value={entry.storeId} onChange={(e) => {
            const storeId = e.target.value;
            change({ storeId, ...keepFor(storeId), driverId: drivers.find((d) => d.id === entry.driverId)?.storeId === storeId ? entry.driverId : '' });
          }}><option value="">Choisir…</option>{stores.map(option)}</select>
        </Field>
        <Field label="Livreur">
          <select className="field" value={entry.driverId} onChange={(e) => {
            const d = drivers.find((x) => x.id === e.target.value);
            change({ driverId: e.target.value, ...(!entry.storeId && d && stores.some((s) => s.id === d.storeId) ? { storeId: d.storeId, ...keepFor(d.storeId) } : {}) });
          }}>
            <option value="">Choisir…</option>
            {own.length ? <><optgroup label="Magasin habituel">{own.map(option)}</optgroup><optgroup label="Autres livreurs">{others.map(option)}</optgroup></> : drivers.map(option)}
          </select>
        </Field>
      </div>

      <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div>
          {!store ? <p className="text-muted">Choisissez un magasin : les prestations proposées dépendent de son donneur d'ordre.</p> : <table className="table-base max-sm:[&_td]:px-1 max-sm:[&_th]:px-1">
            <caption className="mb-1 text-left text-sm font-semibold">Nombre de livraisons</caption>
            <thead><tr><th>Prestation</th>{PARCEL_CLASSES.map((c) => <th key={c.id} className="text-right!">{c.label}</th>)}</tr></thead>
            <tbody>{rows.map((b) => (
              <tr key={b.id}>
                <th scope="row" className="text-base! text-ink!"><span className="block">{b.label}</span>{b.id === OFF_GRID && <span className="block text-sm font-normal text-muted">Prix à saisir</span>}</th>
                {PARCEL_CLASSES.map((c) => { const k = cellKey(b.id, c.id); return b.id !== OFF_GRID && delivery?.[b.id]?.[c.id] === undefined ? <td key={c.id} className="num text-muted">–</td> : (
                  <td key={c.id}><CountInput className="ml-auto block max-w-28 text-xl! font-semibold" label={`${b.label}, ${c.label}`} value={entry.quantities[k] ?? 0} onChange={(n) => change({ quantities: { ...entry.quantities, [k]: n } })} /></td>); })}
              </tr>))}</tbody>
          </table>}
          <div className="mt-4 flex items-center justify-between gap-4 px-3">
            <span className="font-semibold">Commandes préparées</span>
            <CountInput className="max-w-28 text-xl! font-semibold" label="Commandes préparées" value={entry.prepared} onChange={(prepared) => change({ prepared })} />
          </div>
          <Button variant="quiet" className="mt-2 px-3 sm:hidden" onClick={() => change({ quantities: {}, prepared: 0 })}>Vider le tableau</Button>
        </div>

        <div className="self-start max-sm:w-full rounded-3xl bg-page p-5" aria-live="polite">
          <p className="text-sm text-muted">Total des livraisons</p>
          <p className="figure">{formatInt(deliveries)}</p>
          {money && <>
            <p className="mt-3 text-sm text-muted">Montant HT</p>
            {store ? <>
              <p className="figure whitespace-nowrap">{formatCents(total)}</p>
              <p className="mt-1 text-sm text-muted">Livraisons {formatCents(total - prep)}, préparation {formatCents(prep)}</p>
            </> : <p className="text-muted">Choisissez un magasin pour voir le montant.</p>}
            {surcharge && <p className="mt-2 text-sm">Majoration {holidayName(entry.date) ? `jour férié (${holidayName(entry.date)})` : 'dimanche'} appliquée aux livraisons.</p>}
          </>}
          {far > 0 && <p className="mt-2 text-sm font-semibold text-warn">{far} livraison{far > 1 && 's'} hors grille, prix à saisir{!money && ' par la Direction'}.</p>}
        </div>
      </div>

      {error && <div className="mt-4"><Notice tone="bad">{error}</Notice></div>}
      {/* Au téléphone, le total et l'enregistrement restent visibles au-dessus du menu pendant la saisie. */}
      <div className="mt-5 flex flex-wrap items-center gap-2 max-sm:sticky max-sm:bottom-(--menu-bas) max-sm:-mx-4 max-sm:-mb-4 max-sm:rounded-b-3xl max-sm:border-t max-sm:border-line max-sm:bg-white max-sm:px-4 max-sm:py-3">
        <p className="mr-auto leading-tight sm:hidden" aria-hidden="true"><span className="block font-semibold">{formatInt(deliveries)} livraison{deliveries > 1 && 's'}</span>{money && store && <span className="text-muted">{formatCents(total)} HT</span>}</p>
        <Button variant="primary" onClick={submit}>Enregistrer<span className="max-sm:sr-only"> la saisie</span></Button>
        <Button className="max-sm:hidden" onClick={() => change({ quantities: {}, prepared: 0 })}>Vider le tableau</Button>
      </div>
    </Panel>
  );
}
