import { useState } from 'react';
import { Link } from 'react-router';
import { Badge, buttonClass, Empty, MoneyInput, Notice, PageHeader, Panel } from '../components/ui';
import { unpricedLines } from '../domain/activity';
import { formatDate } from '../domain/dates';
import { setManualPrice } from '../domain/invoices';
import { formatCents } from '../domain/money';
import { update, useDemo } from '../state/store';

export default function OffGrid() {
  const state = useDemo();
  const [saved, setSaved] = useState<string | null>(null);
  const lines = unpricedLines(state);
  const name = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? '';

  return <>
    <PageHeader title="Livraisons hors grille" intro="Quand la grille du donneur d'ordre ne prévoit pas le mode, le délai, la distance ou le nombre de bacs, il n'y a pas de prix automatique. Saisissez le prix HT d'une livraison : il est repris tel quel, sans majoration de dimanche ou de jour férié. La préparation s'ajoute à part." />
    <div className="space-y-4">
      {saved && <Notice tone="good">{saved}</Notice>}
      <Panel>
        {!lines.length ? <Empty title="Aucun prix à saisir"><p className="mb-4">Toutes les livraisons hors grille ont un prix.</p><Link className={buttonClass('primary')} to="/">Retour à la vue globale</Link></Empty> : (
          <ul className="divide-y divide-line">{lines.map((l) => {
            const what = l.orderNo ? `Commande ${l.orderNo}` : `${l.deliveries} livraison${l.deliveries > 1 ? 's' : ''} saisie${l.deliveries > 1 ? 's' : ''} par tranche`;
            return (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0">
                <div>
                  <p className="font-semibold">{what} <Badge tone="warn">Hors grille, prix à saisir</Badge></p>
                  <p className="text-muted">{[formatDate(l.date), name(state.stores, l.storeId), name(state.drivers, l.driverId)].filter(Boolean).join(', ')}{l.distanceM !== undefined && `, ${String(l.distanceM / 1000).replace('.', ',')} km`}{l.parcels !== undefined && `, ${l.parcels} bac${l.parcels > 1 ? 's' : ''}`}</p>
                </div>
                <div className="flex items-center gap-2"><span className="text-sm font-semibold">Prix HT{l.deliveries > 1 && ' par livraison'}</span>
                  <MoneyInput label={`Prix HT, ${what}`} cents={null} onCommit={(c) => { update((s) => setManualPrice(s, l.id, c)); setSaved(`${what} : prix de ${formatCents(c)} enregistré.`); }} /> €</div>
              </li>
            );
          })}</ul>
        )}
      </Panel>
    </div>
  </>;
}
