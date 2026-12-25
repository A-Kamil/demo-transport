import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router';
import { Button, buttonClass, CountInput, cx, Empty, Modal, MoneyInput, Notice, Panel } from '../components/ui';
import { demo } from '../config/demo';
import { formatDate, formatMonth, monthOf } from '../domain/dates';
import { activityGap, cancelPayment, canIssue, correctInvoice, deleteDraft, editDraft, invoiceTotals, issueInvoice, payInvoice, pendingCorrection, settleGap, syncDraft } from '../domain/invoices';
import { formatBp, formatCents, formatInt, parsePercent } from '../domain/money';
import type { InvoiceLine } from '../domain/types';
import { newId, today, update, useDemo } from '../state/store';
import { InvoiceStatusBadge } from './Invoices';

const DAY_TYPE = { normal: 'Jour normal', majore: 'Dimanche ou férié, majoré' };
type Ask = 'emettre' | 'payer' | 'annuler-paiement' | 'recalculer' | 'supprimer' | null;

function VatInput({ bp, onCommit }: { bp: number; onCommit: (bp: number) => void }) {
  const [text, setText] = useState(formatBp(bp).replace(/\s*%/, ''));
  const [bad, setBad] = useState(false);
  const commit = () => { const v = parsePercent(text); setBad(v === null); if (v !== null) onCommit(v); };
  return <>
    <input className="field w-20 text-right" inputMode="decimal" aria-label="Taux de TVA en pourcentage" aria-invalid={bad} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} /> %
    {bad && <span role="alert" className="block text-sm text-bad">Taux attendu entre 0 et 100</span>}
  </>;
}

/** Ligne telle qu'elle sera imprimée. Seul un prix manquant se saisit ici, sans passer par « Modifier ». */
function ReadLine({ line: l, onPrice, className }: { line: InvoiceLine; onPrice?: (cents: number) => void; className?: string }) {
  const missing = l.unitCents === null;
  const dayType = l.dayType && (l.dayType === 'majore' && l.activityId ? 'Dimanche ou férié' : DAY_TYPE[l.dayType]);
  return (
    <tr className={cx('print:break-inside-avoid', className)}>
      <td>{l.label}
        {dayType && <span className="text-sm text-muted max-sm:block print:text-[11px]"><span className="max-sm:hidden"> · </span>{dayType}</span>}
        <span className="block text-sm text-muted sm:hidden print:hidden">{formatInt(l.quantity)}{!missing && ` × ${formatCents(l.unitCents!)}`}</span>
        {missing && <span className="block text-sm font-semibold text-warn">Hors grille, prix à saisir</span>}
        {missing && onPrice && <span className="mt-1 block sm:hidden print:hidden"><MoneyInput label={`Prix unitaire, ${l.label}`} cents={null} onCommit={onPrice} /> €</span>}
      </td>
      <td className="num hidden sm:table-cell print:table-cell">{formatInt(l.quantity)}</td>
      <td className="num hidden sm:table-cell print:table-cell">
        {missing && onPrice && <span className="print:hidden"><MoneyInput label={`Prix unitaire, ${l.label}`} cents={null} onCommit={onPrice} /></span>}
        <span className={cx(missing && onPrice && 'hidden print:inline')}>{missing ? 'à saisir' : formatCents(l.unitCents!)}</span>
      </td>
      <td className="num font-semibold">{missing ? '–' : formatCents(l.quantity * l.unitCents!)}</td>
    </tr>
  );
}

/** Ligne modifiable. Au téléphone, le libellé passe au-dessus et les champs tiennent dans la largeur. */
function EditLine({ line: l, onChange, onRemove }: { line: InvoiceLine; onChange: (change: Partial<InvoiceLine>) => void; onRemove: () => void }) {
  return (
    <tr className="max-sm:grid max-sm:grid-cols-[4.75rem_6.5rem_1fr] max-sm:items-center max-sm:gap-x-2 max-sm:gap-y-1 max-sm:border-b max-sm:border-line max-sm:py-3 max-sm:[&>td]:border-0 max-sm:[&>td]:p-0 print:hidden">
      <td className="max-sm:col-span-3 sm:min-w-60">
        <textarea rows={1} className="field field-sizing-content resize-none py-2" aria-label="Libellé" placeholder="Libellé de la ligne" value={l.label} onChange={(e) => onChange({ label: e.target.value.replace(/\n/g, ' ') })} />
        {l.dayType && <span className="block text-sm text-muted">{l.dayType === 'majore' && l.activityId ? 'Dimanche ou férié' : DAY_TYPE[l.dayType]}</span>}
        {l.unitCents === null && <span className="block text-sm font-semibold text-warn">Hors grille, prix à saisir</span>}
      </td>
      <td className="num"><CountInput className="sm:max-w-20" max={99999} label={`Quantité, ${l.label}`} value={l.quantity} onChange={(quantity) => onChange({ quantity })} /></td>
      <td className="num whitespace-normal!"><MoneyInput label={`Prix unitaire, ${l.label}`} cents={l.unitCents} onCommit={(unitCents) => onChange({ unitCents })} /></td>
      <td className="num font-semibold">{l.unitCents === null ? '–' : formatCents(l.quantity * l.unitCents)}</td>
      <td className="max-sm:col-span-3 max-sm:text-right"><Button variant="quiet" className="max-sm:px-1!" aria-label={`Retirer la ligne ${l.label}`} onClick={onRemove}>Retirer</Button></td>
    </tr>
  );
}

export default function InvoiceDetail() {
  const { id = '' } = useParams();
  const state = useDemo();
  const navigate = useNavigate();
  const [ask, setAsk] = useState<Ask>(null);
  /** Facture en cours de modification, et facture qui vient d'être émise : l'écran reste monté d'une facture à l'autre. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [issuedId, setIssuedId] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const table = useRef<HTMLDivElement>(null);
  const issuedNotice = useRef<HTMLDivElement>(null);
  useEffect(() => { if (issuedId) { window.scrollTo(0, 0); issuedNotice.current?.focus({ preventScroll: true }); } }, [issuedId]);
  const inv = state.invoices.find((i) => i.id === id);
  const gap = useMemo(() => (inv ? activityGap(state, inv) : null), [state.activity, state.grids, state.stores, inv?.basis, inv?.replacedById]);
  if (!inv) return <Panel><Empty title="Facture introuvable"><Link className={buttonClass('primary')} to="/factures">Voir les factures</Link></Empty></Panel>;

  const draft = inv.status === 'brouillon';
  const editing = draft && editingId === inv.id;
  const t = invoiceTotals(inv);
  const replaces = state.invoices.find((i) => i.id === inv.replacesId);
  const replacedBy = state.invoices.find((i) => i.id === inv.replacedById);
  const pending = pendingCorrection(state, inv.id);
  const incomplete = inv.lines.some((l) => !l.label.trim() || !l.quantity) ? 'Chaque ligne doit avoir un libellé et une quantité.' : null;
  const blocked = draft ? canIssue(inv) ?? incomplete : null;
  const groups = [...new Set(inv.lines.map((l) => l.storeName))];
  const brandOf = (storeName: string) => state.brands.find((b) => b.id === state.stores.find((s) => s.name === storeName)?.brandId)?.name;

  const setLines = (lines: InvoiceLine[]) => update((s) => editDraft(s, id, { lines }));
  const setLine = (lineId: string, change: Partial<InvoiceLine>) => setLines(inv.lines.map((l) => (l.id === lineId ? { ...l, ...change } : l)));
  const close = () => setAsk(null);
  // « Modifier » amène directement aux lignes, « Terminer » ramène au total.
  const startEditing = () => { flushSync(() => setEditingId(inv.id)); table.current?.focus({ preventScroll: true }); table.current?.scrollIntoView({ block: 'start' }); };
  const stopEditing = () => { flushSync(() => setEditingId(null)); window.scrollTo(0, 0); toggle.current?.focus({ preventScroll: true }); };
  // Seules les livraisons ont un type de jour ; une ligne ajoutée à la main n'a pas de magasin.
  const count = (keep: (l: InvoiceLine) => boolean) => formatInt(inv.lines.filter(keep).reduce((a, l) => a + l.quantity, 0));
  const worked = groups.filter(Boolean).map((g) => (brandOf(g) ? `${g} (${brandOf(g)})` : g)).join(', ');
  const figures = [
    { label: 'Total TTC', value: formatCents(t.ttcCents) }, { label: 'Total HT', value: formatCents(t.htCents) },
    { label: 'Livraisons', value: count((l) => l.dayType !== null) }, { label: 'Commandes préparées', value: count((l) => l.dayType === null && l.storeName !== '') },
  ];

  return <>
    <Link className={cx(buttonClass('quiet'), 'mb-1 px-0! print:hidden')} to="/factures">Toutes les factures</Link>
    <Panel className="mb-4 print:hidden">
      <div className="grid gap-x-6 gap-y-4 md:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <p className="text-sm text-muted">Facturé à</p>
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="page-title">{inv.clientName}</span> <InvoiceStatusBadge invoice={inv} /></h1>
          <p className="mt-1 text-muted">Activité de {formatMonth(inv.month)}{worked && `, ${worked}`}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:order-last md:col-span-2 md:grid-cols-4">
          {figures.map((f) => <div key={f.label}><dt className="text-sm text-muted">{f.label}</dt><dd className="figure whitespace-nowrap">{f.value}</dd></div>)}
        </dl>
        <div className="flex flex-wrap content-start gap-2 md:justify-end">
          {draft && !editing && <button ref={toggle} type="button" className={cx(buttonClass(), 'max-sm:flex-1')} onClick={startEditing}>Modifier</button>}
          <Button variant={inv.status === 'emise' && !inv.replacedById ? 'primary' : 'secondary'} className="max-sm:flex-1" onClick={() => window.print()}>Imprimer</Button>
          {draft && !editing && <Button variant={gap ? 'secondary' : 'primary'} className="max-sm:w-full" disabled={!!blocked || !!gap} onClick={() => setAsk('emettre')}>Émettre la facture</Button>}
          {inv.status === 'emise' && !inv.replacedById && <>
            <Button className="max-sm:flex-1" onClick={() => { const r = correctInvoice(state, id, today); update(() => r.state); setEditingId(r.id); navigate(`/factures/${r.id}`); }}>{pending ? 'Reprendre la correction' : 'Corriger'}</Button>
            <Button className="max-sm:w-full" disabled={!!pending} onClick={() => setAsk('payer')}>Marquer payée</Button>
          </>}
          {inv.status === 'payee' && <Button className="max-sm:flex-1" onClick={() => setAsk('annuler-paiement')}>Annuler le paiement</Button>}
        </div>
      </div>
    </Panel>

    <div className="mb-4 space-y-3 empty:hidden print:hidden">
      {issuedId === inv.id && inv.status === 'emise' && !inv.replacedById && <div ref={issuedNotice} tabIndex={-1} className="outline-none"><Notice tone="good">Facture n° {inv.number} émise. Elle est prête à imprimer.</Notice></div>}
      {gap && <Notice tone="warn">
        <p className="font-semibold">L'activité a changé depuis le calcul de cette facture.</p>
        <p>Pris en compte : {formatCents(gap.invoicedCents)} HT. Aujourd'hui : {formatCents(gap.actualCents)} HT, soit {gap.actualCents >= gap.invoicedCents ? '+' : ''}{formatCents(gap.actualCents - gap.invoicedCents)}.</p>
        {draft && <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setAsk('recalculer')}>Recalculer la facture</Button>
          <Button onClick={() => update((s) => syncDraft(s, id, true))}>Garder mes lignes</Button>
        </div>}
        {inv.status === 'emise' && <p className="mt-1">Cliquez sur « {pending ? 'Reprendre la correction' : 'Corriger'} » pour préparer une facture rectificative.</p>}
        {inv.status === 'payee' && <div className="mt-1"><p>Elle est déjà payée : l'écart est à régler directement avec le client.</p><Button className="mt-2" onClick={() => update((s) => settleGap(s, id))}>Écart réglé, ne plus signaler</Button></div>}
      </Notice>}
      {blocked && <Notice tone="warn">{blocked}</Notice>}
      {draft && !gap && inv.month >= monthOf(today) && <Notice tone="warn">Le mois de {formatMonth(inv.month)} n'est pas terminé. L'activité saisie d'ici là devra y être ajoutée.</Notice>}
      {pending && <Notice>Une correction est en préparation. Cette facture reste valable tant que la rectificative n'est pas émise. Pour la marquer payée, émettez ou supprimez d'abord la correction.</Notice>}
      {replacedBy && <Notice>Cette facture est annulée et remplacée par la facture <Link className="font-semibold underline" to={`/factures/${replacedBy.id}`}>{replacedBy.number}</Link>.</Notice>}
    </div>

    <article className="mx-auto max-w-5xl rounded-3xl border border-line bg-white p-4 sm:p-8 print:max-w-none print:border-0 print:p-0">
      <p className="mb-6 border-2 border-ink px-3 py-2 text-center font-semibold">DÉMONSTRATION, document sans valeur</p>
      <div className="flex flex-wrap justify-between gap-6">
        <div>
          <h2 className="text-2xl font-semibold">{inv.replacesId ? 'Facture rectificative' : 'Facture'}{inv.number ? ` n° ${inv.number}` : ''}</h2>
          {draft && <p className="font-semibold text-muted">Brouillon, le numéro sera donné à l'émission</p>}
          {replaces && <p className="mt-1 font-semibold">Annule et remplace la facture n° {replaces.number}</p>}
          <p className="mt-2">Activité de {formatMonth(inv.month)}</p>
          {inv.issuedOn && <p>Émise le {formatDate(inv.issuedOn)}</p>}
          {inv.paidOn && <p>Payée le {formatDate(inv.paidOn)}</p>}
          <p className="mt-3 text-muted">Émetteur : {demo.companyName}</p>
        </div>
        <div className="min-w-56 self-start rounded-[20px] bg-page p-4 print:bg-white">
          <p className="text-sm text-muted">Facturé à</p>
          <p className="text-xl font-semibold">{inv.clientName}</p>
        </div>
      </div>

      <div ref={table} tabIndex={-1} className="relative mt-6 overflow-x-auto outline-none print:overflow-visible">
        <table className={cx('table-base print:text-xs print:[&_td]:px-1.5 print:[&_td]:py-1 print:[&_th]:px-1.5', editing ? 'max-sm:block max-sm:[&>tbody]:block' : 'max-sm:[&_td]:px-1.5 max-sm:[&_th]:px-1.5')}>
          <thead className={cx(editing && 'max-sm:hidden')}>
            <tr className="hidden print:table-row"><td colSpan={4} className="text-center text-xs font-semibold">DÉMONSTRATION, document sans valeur</td></tr>
            <tr><th>Désignation</th><th className="num hidden sm:table-cell print:table-cell">Quantité</th><th className="num hidden sm:table-cell print:table-cell">Prix unitaire HT</th><th className="num">Total HT</th>{editing && <th className="print:hidden"><span className="sr-only">Retirer</span></th>}</tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const lines = inv.lines.filter((l) => l.storeName === g);
              return (
                <Fragment key={g}>
                  <tr className={cx('bg-page print:break-after-avoid', editing && 'max-sm:flex max-sm:justify-between')}>
                    <td className="font-semibold">{g || 'Autres lignes'}{brandOf(g) && <span className="font-normal text-muted">, {brandOf(g)}</span>}</td>
                    <td className="hidden sm:table-cell print:table-cell" /><td className="hidden sm:table-cell print:table-cell" />
                    <td className="num font-semibold">{formatCents(lines.reduce((a, l) => a + l.quantity * (l.unitCents ?? 0), 0))}</td>{editing && <td className="max-sm:hidden print:hidden" />}
                  </tr>
                  {lines.map((l) => (
                    <Fragment key={l.id}>
                      {editing && <EditLine line={l} onChange={(change) => setLine(l.id, change)} onRemove={() => setLines(inv.lines.filter((x) => x.id !== l.id))} />}
                      <ReadLine line={l} className={editing ? 'hidden print:table-row' : undefined} onPrice={draft && !editing ? (unitCents) => setLine(l.id, { unitCents }) : undefined} />
                    </Fragment>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {!inv.lines.length && <Empty title="Aucune ligne">Ajoutez une ligne ou recalculez depuis l'activité.</Empty>}
      </div>
      {editing && <Button className="mt-3 print:hidden" onClick={() => setLines([...inv.lines, { id: newId('l'), storeName: '', label: '', dayType: null, quantity: 1, unitCents: 0 }])}>Ajouter une ligne</Button>}

      <dl className="mt-6 ml-auto grid max-w-sm grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2 print:break-inside-avoid">
        <dt>Total HT</dt><dd className="text-right font-semibold">{formatCents(t.htCents)}</dd>
        <dt>TVA {editing && <span className="print:hidden"><VatInput key={inv.id} bp={inv.vatBp} onCommit={(vatBp) => update((s) => editDraft(s, id, { vatBp }))} /></span>}
          <span className={cx(editing && 'hidden print:inline')}>{formatBp(inv.vatBp)}</span></dt><dd className="text-right font-semibold">{formatCents(t.vatCents)}</dd>
        <dt className="border-t-2 border-ink pt-2 text-lg font-semibold">Total TTC</dt><dd className="border-t-2 border-ink pt-2 text-right text-xl font-semibold">{formatCents(t.ttcCents)}</dd>
      </dl>
      <p className="hidden pt-4 text-right text-xs font-semibold print:block print:break-before-avoid">DÉMONSTRATION, document sans valeur</p>
      {draft && <p className="mt-3 text-right text-sm text-muted print:hidden">Taux de TVA d'exemple, à confirmer.</p>}
    </article>

    {editing && <div className="sticky bottom-0 z-10 mx-auto mt-4 flex max-w-5xl items-center justify-between gap-3 rounded-t-3xl border border-line bg-white px-5 py-3 shadow-float print:hidden">
      <p aria-live="polite"><span className="block text-sm text-muted">Total TTC</span><span className="figure">{formatCents(t.ttcCents)}</span></p>
      <Button variant="primary" onClick={stopEditing}>Terminer</Button>
    </div>}
    {draft && <div className="mx-auto mt-4 flex max-w-5xl flex-wrap justify-end gap-2 print:hidden">
      <Button onClick={() => setAsk('recalculer')}>Recalculer depuis l'activité</Button>
      <Button variant="danger" onClick={() => setAsk('supprimer')}>Supprimer le brouillon</Button>
    </div>}

    {ask === 'emettre' && (
      <Modal title="Émettre la facture ?" onClose={close} footer={<><Button onClick={close}>Annuler</Button><Button variant="primary" onClick={() => { update((s) => issueInvoice(s, id, today, demo.invoicePrefix)); close(); setIssuedId(id); }}>Émettre</Button></>}>
        <p><strong>{inv.clientName}</strong>, {formatMonth(inv.month)} : <strong>{formatCents(t.ttcCents)}</strong> TTC.</p>
        <p className="mt-2">Elle recevra un numéro et ne pourra plus être modifiée. Pour la changer, il faudra faire une facture rectificative.</p>
        {replaces && <p className="mt-2">La facture {replaces.number} sera annulée et remplacée.</p>}
      </Modal>
    )}
    {ask === 'payer' && (
      <Modal title="Marquer la facture payée ?" onClose={close} footer={<><Button onClick={close}>Annuler</Button><Button variant="primary" onClick={() => { update((s) => payInvoice(s, id, today)); close(); }}>Confirmer le paiement</Button></>}>
        <p><strong>{inv.clientName}</strong>, facture {inv.number} : <strong>{formatCents(t.ttcCents)}</strong> TTC, payée le {formatDate(today)}.</p>
        <p className="mt-2">En cas d'erreur, vous pourrez annuler le paiement depuis la facture.</p>
      </Modal>
    )}
    {ask === 'annuler-paiement' && (
      <Modal title="Annuler le paiement ?" onClose={close} footer={<><Button onClick={close}>Garder le paiement</Button><Button variant="primary" onClick={() => { update((s) => cancelPayment(s, id)); close(); }}>Annuler le paiement</Button></>}>
        <p>La facture {inv.number} redevient « Émise ». Son numéro et ses montants ne changent pas.</p>
      </Modal>
    )}
    {ask === 'recalculer' && (
      <Modal title="Recalculer depuis l'activité ?" onClose={close} footer={<><Button onClick={close}>Annuler</Button><Button variant="primary" onClick={() => { update((s) => syncDraft(s, id)); close(); }}>Recalculer</Button></>}>
        <p>Les lignes seront refaites à partir de l'activité et des tarifs. Vos changements sur les lignes de ce brouillon seront perdus, sauf les prix hors grille, qui sont gardés.</p>
      </Modal>
    )}
    {ask === 'supprimer' && (
      <Modal title="Supprimer ce brouillon ?" onClose={close} footer={<><Button onClick={close}>Annuler</Button><Button variant="danger" onClick={() => { navigate('/factures'); update((s) => deleteDraft(s, id)); }}>Supprimer</Button></>}>
        <p>L'activité saisie n'est pas touchée. Vous pourrez générer la facture de nouveau.</p>
      </Modal>
    )}
  </>;
}
