import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Badge, Button, buttonClass, Empty, Field, Notice, PageHeader, Panel, type Tone } from '../components/ui';
import { demo } from '../config/demo';
import { invoicesToIssue } from '../domain/activity';
import { addMonths, formatDate, formatMonth, monthOf } from '../domain/dates';
import { createDraft, currentInvoice, invoiceTotals } from '../domain/invoices';
import { formatCents } from '../domain/money';
import type { Invoice } from '../domain/types';
import { today, update, useDemo } from '../state/store';

export function InvoiceStatusBadge({ invoice }: { invoice: Invoice }) {
  const [tone, label]: [Tone, string] = invoice.replacedById ? ['neutral', 'Remplacée']
    : invoice.status === 'brouillon' ? ['neutral', 'Brouillon']
    : invoice.status === 'emise' ? ['warn', 'Émise, à payer'] : ['good', 'Payée'];
  return <Badge tone={tone}>{label}</Badge>;
}

export default function Invoices() {
  const state = useDemo();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const toIssue = invoicesToIssue(state, today);
  const [clientId, setClientId] = useState(params.get('client') ?? toIssue[0]?.clientId ?? state.clients.find((c) => !c.archived)?.id ?? '');
  const [month, setMonth] = useState(params.get('mois') ?? toIssue[0]?.month ?? addMonths(monthOf(today), -1));

  const months = [...new Set([...state.activity.map((l) => monthOf(l.date)), month])].sort().reverse();
  const storeIds = new Set(state.stores.filter((s) => s.clientId === clientId).map((s) => s.id));
  const hasActivity = state.activity.some((l) => storeIds.has(l.storeId) && monthOf(l.date) === month);
  const client = state.clients.find((c) => c.id === clientId);
  const existing = client ? currentInvoice(state, clientId, month) : null;

  const generate = () => {
    const { state: next, id } = createDraft(state, clientId, month, today, demo.defaultVatBp);
    update(() => next);
    navigate(`/factures/${id}`);
  };
  const sorted = [...state.invoices].sort((a, b) =>
    Number(b.status === 'brouillon') - Number(a.status === 'brouillon') || (b.number ?? '').localeCompare(a.number ?? ''));

  return <>
    <PageHeader title="Factures" intro="Choisissez qui paie et le mois. La facture se remplit toute seule depuis l'activité." />
    <div className="space-y-4">
      <Panel title="Préparer une facture">
        <div className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]">
          <Field label="Donneur d'ordre (celui qui paie)">
            <select className="field" value={clientId} onChange={(e) => setClientId(e.target.value)}>
              {!client && <option value={clientId}>Choisir</option>}
              {state.clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.archived ? ' (archivé)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Mois">
            <select className="field" value={month} onChange={(e) => setMonth(e.target.value)}>
              {months.map((m) => <option key={m} value={m}>{formatMonth(m)}{m === monthOf(today) ? ' (en cours)' : ''}</option>)}
            </select>
          </Field>
          {existing
            ? <Link className={buttonClass('primary')} to={`/factures/${existing.id}`}>{existing.status === 'brouillon' ? 'Reprendre le brouillon' : 'Ouvrir la facture'}</Link>
            : <Button variant="primary" disabled={!client || !hasActivity} onClick={generate}>Générer la facture</Button>}
        </div>
        <div className="mt-4 space-y-3 empty:hidden">
          {existing && <Notice>{existing.status === 'brouillon'
            ? 'Un brouillon existe déjà pour ce mois.'
            : existing.status === 'payee' ? `La facture ${existing.number} est déjà payée pour ce mois. Elle ne peut plus être modifiée.`
            : `La facture ${existing.number} est déjà émise pour ce mois. Pour la changer, ouvrez-la puis choisissez « Corriger ».`}</Notice>}
          {!existing && !hasActivity && <Notice>Aucune activité à facturer pour ce donneur d'ordre sur ce mois.</Notice>}
          {!existing && hasActivity && month === monthOf(today) && <Notice tone="warn">Ce mois n'est pas terminé : la facture ne contiendra que l'activité déjà saisie.</Notice>}
        </div>
      </Panel>

      <Panel title="Toutes les factures">
        {!sorted.length ? <Empty title="Aucune facture">Générez la première avec le formulaire ci-dessus.</Empty> : (
          <><ul className="divide-y divide-line sm:hidden">{sorted.map((i) => (
            <li key={i.id}><Link className="flex items-center justify-between gap-3 py-3" to={`/factures/${i.id}`}>
              <span className="min-w-0"><span className="block font-semibold text-primary underline underline-offset-4">{i.clientName}</span>
                <span className="block text-sm text-muted">{formatMonth(i.month)}</span>
                <span className="block text-sm text-muted">{i.number ?? 'Sans numéro'}{i.replacesId && ', rectificative'}</span></span>
              <span className="text-right"><span className="mb-1 block font-semibold whitespace-nowrap">{formatCents(invoiceTotals(i).ttcCents)} <span className="text-sm font-normal text-muted">TTC</span></span><InvoiceStatusBadge invoice={i} /></span>
            </Link></li>))}</ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="table-base max-xl:[&_td]:px-2 max-xl:[&_th]:px-2">
              <thead><tr><th>Numéro</th><th>Donneur d'ordre</th><th>Mois</th><th className="max-sm:hidden">Émise le</th><th className="num">Total TTC</th><th>Statut</th></tr></thead>
              <tbody>{sorted.map((i) => (
                <tr key={i.id}>
                  <td className="whitespace-nowrap"><Link className="inline-flex min-h-8 items-center font-semibold text-primary underline underline-offset-4" to={`/factures/${i.id}`}>{i.number ?? 'Sans numéro'}</Link>
                    {i.replacesId && <span className="block text-sm text-muted">Rectificative</span>}</td>
                  <td>{i.clientName}</td>
                  <td className="whitespace-nowrap">{formatMonth(i.month)}</td>
                  <td className="max-sm:hidden">{i.issuedOn ? formatDate(i.issuedOn) : '–'}</td>
                  <td className="num">{formatCents(invoiceTotals(i).ttcCents)}</td>
                  <td><InvoiceStatusBadge invoice={i} /></td>
                </tr>))}</tbody>
            </table>
          </div></>
        )}
      </Panel>
    </div>
  </>;
}
