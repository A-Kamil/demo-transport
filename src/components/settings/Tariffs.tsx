import { useState, type FormEvent } from 'react';
import { demo } from '../../config/demo';
import { addMonths, formatDate, monthOf, monthStart } from '../../domain/dates';
import { centsToInput, formatBp, formatCents, parseEuros, parsePercent } from '../../domain/money';
import { bandsOf, gridAt, PARCEL_CLASSES } from '../../domain/pricing';
import { addGrid, checkNewGrid, gridStarting, removeFutureGrid, simulateGrid } from '../../domain/tariffs';
import type { Client, TariffGrid } from '../../domain/types';
import { newId, today, update, useDemo } from '../../state/store';
import { Badge, Button, Empty, Field, Modal, Notice, Panel } from '../ui';

/** Prix, avec l'ancien juste dessous quand il change. */
function Changed({ now, before, format }: { now: number; before?: number; format: (n: number) => string }) {
  if (before === undefined || before === now) return format(now);
  return <><strong className="text-primary">{format(now)}</strong><span className="block text-sm font-normal text-muted">au lieu de {format(before)}</span></>;
}

function GridTable({ grid, before }: { grid: TariffGrid; before?: TariffGrid | null }) {
  return <>
    <div className="overflow-x-auto"><table className="table-base max-sm:[&_td]:px-1.5 max-sm:[&_th]:px-1.5">
      <thead><tr><th scope="col">Prestation</th>{PARCEL_CLASSES.map((c) => <th key={c.id} scope="col" className="text-right!">{c.name}<span className="block font-normal">{c.label}</span></th>)}</tr></thead>
      <tbody>{bandsOf(grid.delivery).map((b) => (
        <tr key={b.id}><th scope="row">{b.label}</th>{PARCEL_CLASSES.map((c) => {
          const cents = grid.delivery[b.id][c.id];
          return <td key={c.id} className="num">{cents === undefined ? <span className="text-muted" title="Hors grille">–</span> : <Changed now={cents} before={before?.delivery[b.id]?.[c.id]} format={formatCents} />}</td>;
        })}</tr>
      ))}</tbody>
    </table></div>
    <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-1">
      <div className="flex gap-2"><dt className="text-muted">Préparation par commande</dt><dd className="font-semibold"><Changed now={grid.preparationCents} before={before?.preparationCents} format={formatCents} /></dd></div>
      <div className="flex gap-2"><dt className="text-muted">Majoration dimanche et férié</dt><dd className="font-semibold"><Changed now={grid.surchargeBp} before={before?.surchargeBp} format={formatBp} /></dd></div>
    </dl>
  </>;
}

const effectText = ({ beforeCents, afterCents }: { beforeCents: number; afterCents: number }) => {
  const d = afterCents - beforeCents;
  return `Avec ce tarif, les 28 derniers jours auraient donné ${formatCents(afterCents)} HT au lieu de ${formatCents(beforeCents)}${d ? ` (${d > 0 ? '+' : ''}${formatCents(d)})` : ', sans changement'}.`;
};

/** Cases qui ont un prix. Les autres sont hors grille et ne se modifient pas ici. */
const cellsOf = (g: TariffGrid) => bandsOf(g.delivery).flatMap((band) => PARCEL_CLASSES.flatMap((cls) => {
  const cents = g.delivery[band.id][cls.id];
  return cents === undefined ? [] : [{ key: `${band.id}|${cls.id}`, band, cls, cents }];
}));
const fields = (g: TariffGrid) => ({
  prices: Object.fromEntries(cellsOf(g).map((c) => [c.key, centsToInput(c.cents)])) as Record<string, string>,
  prep: centsToInput(g.preparationCents),
  surcharge: centsToInput(g.surchargeBp).replace(/,00$/, ''),
});

/** Les champs restent en texte : rien n'est enregistré tant qu'un montant est illisible. */
function NewVersion({ client, source, onClose, onSaved }: { client: Client; source: TariffGrid; onClose: () => void; onSaved: (message: string) => void }) {
  const state = useDemo();
  const nextMonth = monthStart(addMonths(monthOf(today), 1));
  const [start, setStart] = useState(source.startDate === today ? today : nextMonth);
  /** On part de la grille qui s'appliquerait à la date choisie : rouvrir un tarif à venir garde ses prix. */
  const pricesAt = (date: string) => fields(gridAt(state.grids, client.id, date) ?? source);
  const cells = cellsOf(source);
  const [{ prices, prep, surcharge }, setValues] = useState(() => pricesAt(start));
  const [touched, setTouched] = useState(false);
  const edit = (v: Partial<ReturnType<typeof fields>>) => { setTouched(true); setValues((old) => ({ ...old, ...v })); };
  const [error, setError] = useState<string | null>(null);

  /** La grille saisie, ou la raison pour laquelle elle n'est pas lisible. */
  const read = (): TariffGrid | string => {
    const delivery: TariffGrid['delivery'] = {};
    for (const { key, band, cls } of cells) {
      const v = parseEuros(prices[key]);
      if (v === null) return `Prix illisible : ${band.label}, ${cls.label}. Montant attendu, par exemple 9,50.`;
      (delivery[band.id] ??= {})[cls.id] = v;
    }
    const preparationCents = parseEuros(prep);
    if (preparationCents === null) return 'Prix de préparation illisible. Montant attendu, par exemple 3,00.';
    const surchargeBp = parsePercent(surcharge);
    if (surchargeBp === null) return 'Majoration illisible. Pourcentage attendu entre 0 et 100, par exemple 25.';
    return { id: '', clientId: client.id, startDate: start, delivery, preparationCents, surchargeBp };
  };
  const grid = read();
  const effect = typeof grid === 'string' ? null : simulateGrid(state, grid, today);
  const existing = gridStarting(state, client.id, start);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = checkNewGrid(start, today);
    if (problem) return setError(problem);
    if (typeof grid === 'string') return setError(grid);
    update((s) => addGrid(s, { ...grid, id: newId('g-') }));
    onSaved(`Tarif enregistré, à partir du ${formatDate(start)}. ${effect && effect.beforeCents ? effectText(effect) : ''}`);
  };

  return (
    <Modal wide title={`Nouveau tarif : ${client.name}`} onClose={onClose}
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" type="submit" form="new-grid">Enregistrer le tarif</Button></>}>
      <form id="new-grid" onSubmit={submit} onChange={() => setError(null)} noValidate className="space-y-4">
        <p>Le nouveau prix s'applique aux livraisons faites à partir de la date de début. Les livraisons passées gardent leur prix.</p>
        <div className="max-w-60"><Field label="Date de début"><input type="date" className="field" min={today} value={start} onChange={(e) => { setStart(e.target.value); if (!touched && e.target.value) setValues(pricesAt(e.target.value)); }} /></Field></div>
        <p className="text-muted">Prix par livraison HT (€).</p>
        {bandsOf(source.delivery).map((b) => (
          <fieldset key={b.id}>
            <legend className="mb-2 font-semibold">{b.label}</legend>
            <div className="grid gap-3 sm:grid-cols-3">{cells.filter((c) => c.band.id === b.id).map(({ key, cls }) => (
              <Field key={key} label={`${cls.name}, ${cls.label}`}><input className="field text-right" inputMode="decimal" aria-invalid={parseEuros(prices[key]) === null}
                aria-label={`${b.label}, ${cls.label}`} value={prices[key]} onChange={(e) => edit({ prices: { ...prices, [key]: e.target.value } })} /></Field>
            ))}</div>
          </fieldset>
        ))}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Préparation par commande HT (€)"><input className="field text-right" inputMode="decimal" aria-invalid={parseEuros(prep) === null} value={prep} onChange={(e) => edit({ prep: e.target.value })} /></Field>
          <Field label="Majoration dimanche et férié (%)" hint="Sur la livraison seulement, pas sur la préparation."><input className="field text-right" inputMode="decimal" aria-invalid={parsePercent(surcharge) === null} value={surcharge} onChange={(e) => edit({ surcharge: e.target.value })} /></Field>
        </div>
        {existing && start >= today && <Notice tone="warn">Un tarif commence déjà le {formatDate(start)}. Il sera remplacé par les prix affichés ici.</Notice>}
        {effect && effect.beforeCents > 0 && <Notice><strong className="text-ink">{effectText(effect)}</strong> C'est une simulation : les montants passés ne changent pas.</Notice>}
        {error && <Notice tone="bad">{error}</Notice>}
      </form>
    </Modal>
  );
}

function ClientTariff({ client }: { client: Client }) {
  const state = useDemo();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState('');
  const versions = state.grids.filter((g) => g.clientId === client.id).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const current = gridAt(state.grids, client.id, today);
  const source = current ?? versions[0];
  const upcoming = versions.filter((g) => g.startDate > today).reverse();
  /** Le tarif que cette version remplace. */
  const previous = (g: TariffGrid) => versions[versions.indexOf(g) + 1];
  return (
    <Panel title={client.name} aside={source && <Button onClick={() => setEditing(true)}>Modifier le tarif</Button>}>
      {saved && <div className="mb-3"><Notice tone="good">{saved}</Notice></div>}
      {current ? <><p className="mb-2 text-muted">Prix par livraison hors taxes, en vigueur depuis le {formatDate(current.startDate)}</p><GridTable grid={current} before={current.startDate === today ? previous(current) : null} /></> : <p className="text-muted">Aucun tarif en vigueur aujourd'hui.</p>}
      {upcoming.map((g) => (
        <div key={g.id} className="mt-5 rounded-[20px] border-2 border-primary p-3 sm:p-4">
          <h3 className="mb-2 text-lg font-semibold">Nouveaux prix à partir du {formatDate(g.startDate)}</h3>
          <GridTable grid={g} before={previous(g)} />
          <Button variant="danger" className="mt-3" onClick={() => { update((s) => removeFutureGrid(s, g.id, today)); setSaved(''); }}>Retirer ce tarif à venir</Button>
        </div>
      ))}
      <h3 className="mt-5 mb-1 font-semibold">Historique des tarifs</h3>
      <ul className="divide-y divide-line border-y border-line">
        {versions.map((g, i) => {
          const next = versions[i - 1];
          const status = g.id === current?.id ? 'En vigueur' : g.startDate > today ? 'À venir' : 'Remplacée';
          return (
            <li key={g.id} className="py-1"><details>
              <summary className="min-h-10 py-2"><span className="mr-2">{next ? `Du ${formatDate(g.startDate)} jusqu'au ${formatDate(next.startDate)} (non compris)` : `À partir du ${formatDate(g.startDate)}`}</span><Badge tone={status === 'En vigueur' ? 'good' : 'neutral'}>{status}</Badge></summary>
              <div className="pb-3"><GridTable grid={g} /></div>
            </details></li>
          );
        })}
      </ul>
      {editing && source && <NewVersion client={client} source={source} onClose={() => setEditing(false)} onSaved={(m) => { setSaved(m); setEditing(false); }} />}
    </Panel>
  );
}

export function Tariffs() {
  const { clients } = useDemo();
  const active = clients.filter((c) => !c.archived);
  return (
    <div className="space-y-4">
      <p className="flex flex-wrap items-center gap-2">{!demo.exactDays && <Badge tone="warn">Tarifs fictifs</Badge>}<span className="text-muted">{!demo.exactDays && 'Sans lien avec les tarifs réels des enseignes. '}Un tiret signale une case hors grille. Modifier un tarif ne change jamais le prix des livraisons passées.</span></p>
      {active.length ? active.map((c) => <ClientTariff key={c.id} client={c} />) : <Panel><Empty title="Aucun donneur d'ordre actif">Ajoutez ou réactivez un donneur d'ordre pour voir ses tarifs.</Empty></Panel>}
    </div>
  );
}
