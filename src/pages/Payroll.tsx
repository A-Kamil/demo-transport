import { useState } from 'react';
import { Avatar, Badge, DateStepper, MoneyInput, Notice, PageHeader, Panel } from '../components/ui';
import { lastActualDate } from '../domain/activity';
import { addMonths, formatMonth, monthOf } from '../domain/dates';
import { formatCents, formatInt } from '../domain/money';
import { payroll } from '../domain/payroll';
import { today, update, useDemo } from '../state/store';

export default function Payroll() {
  const state = useDemo();
  const [month, setMonth] = useState(() => monthOf(lastActualDate(state.activity, today)));
  const rows = payroll(state, month);
  const deliveries = rows.reduce((a, r) => a + r.deliveries, 0);
  const total = rows.reduce((a, r) => a + r.payCents, 0);
  const rate = state.payPerDeliveryCents;

  return <>
    <PageHeader title="Paye des livreurs" intro="Ce que vous devez à chaque livreur : ses livraisons du mois, multipliées par un montant unique." />
    <DateStepper title={formatMonth(month)} previous={{ label: 'Mois précédent', onClick: () => setMonth(addMonths(month, -1)) }}
      next={{ label: 'Mois suivant', disabled: month >= monthOf(today), onClick: () => setMonth(addMonths(month, 1)) }}>
      {month === monthOf(today) && <Badge tone="warn">Mois en cours, montants provisoires</Badge>}
    </DateStepper>

    <div className="space-y-4">
      <dl className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-[20px] bg-primary p-4 text-white"><dt className="text-[13px]">Total à payer</dt><dd className="figure mt-1.5 whitespace-nowrap">{formatCents(total)}</dd></div>
        <div className="rounded-[20px] bg-tile p-4"><dt className="text-[13px]">Livraisons réalisées</dt><dd className="figure mt-1.5">{formatInt(deliveries)}</dd></div>
        <div className="rounded-[20px] bg-tile p-4"><dt className="text-[13px]">Montant par livraison</dt>
          <dd className="mt-1.5 flex items-center gap-2 font-semibold"><MoneyInput label="Montant payé par livraison" cents={rate} onCommit={(c) => update((s) => ({ ...s, payPerDeliveryCents: c }))} /> €</dd></div>
      </dl>

      <Panel title="À payer par livreur">
        {!deliveries && <div className="mb-3"><Notice>Aucune livraison saisie ce mois-ci.</Notice></div>}
        <div className="overflow-x-auto"><table className="table-base max-sm:[&_td]:px-1.5 max-sm:[&_th]:px-1.5">
          <thead><tr><th>Livreur</th><th className="num max-sm:hidden">Jours travaillés</th><th className="num">Livraisons</th><th className="num">À payer</th></tr></thead>
          <tbody>{rows.map(({ driver, days, deliveries: n, payCents }) => (
            <tr key={driver.id}>
              <td><span className="flex items-center gap-3"><Avatar name={driver.name} /><span className="font-semibold">{driver.name}{driver.archived && <span className="block text-sm font-normal text-muted">Archivé</span>}</span></span></td>
              <td className="num max-sm:hidden">{days}</td><td className="num">{formatInt(n)}</td><td className="num text-lg font-semibold whitespace-nowrap">{formatCents(payCents)}</td>
            </tr>))}</tbody>
          <tfoot><tr className="text-lg font-semibold"><td>Total</td><td className="max-sm:hidden" /><td className="num">{formatInt(deliveries)}</td><td className="num whitespace-nowrap">{formatCents(total)}</td></tr></tfoot>
        </table></div>
        <p className="mt-3 text-sm text-muted">À payer = livraisons × {formatCents(rate)}. Même somme quels que soient la distance, le nombre de bacs, le magasin ou le jour. Changer le montant recalcule tous les mois. Charges et cotisations non comprises.</p>
      </Panel>
    </div>
  </>;
}
