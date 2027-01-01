import { findConflicts, issuedInvoicesFor, lostPrices } from '../domain/entry';
import { formatDate, formatMonth } from '../domain/dates';
import type { ActivityLine } from '../domain/types';
import { useDemo } from '../state/store';
import { Button, Modal, Notice } from './ui';

/** Demande l'accord avant de remplacer une saisie existante. Rien n'est jamais additionné. */
export function ConfirmEntry({ lines, onCancel, onConfirm }: { lines: ActivityLine[]; onCancel: () => void; onConfirm: () => void }) {
  const state = useDemo();
  const conflicts = findConflicts(state.activity, lines);
  const lost = lostPrices(state.activity, lines);
  const issued = issuedInvoicesFor(state, lines);
  const name = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? '';
  return (
    <Modal title={conflicts.length ? 'Des données existent déjà' : 'Mois déjà facturé'} onClose={onCancel}
      footer={<><Button onClick={onCancel}>Annuler</Button><Button variant="primary" onClick={onConfirm}>{conflicts.length ? 'Remplacer les données' : 'Enregistrer quand même'}</Button></>}>
      <div className="space-y-3">
        {conflicts.length > 0 && <>
          <p>La nouvelle saisie remplacera entièrement ces données. Elle ne s'y ajoutera pas.{lines.every((l) => !l.storeId) ? ' Les livraisons des magasins ne changent pas.' : lines.every((l) => !l.driverId) ? ' Les livraisons et la paye des livreurs ne changent pas.' : ''}</p>
          <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-2xl border border-line">
            {conflicts.map((c) => (
              <li key={c.key} className="px-3 py-2"><strong>{formatDate(c.date)}</strong>, {[name(state.stores, c.storeId), name(state.drivers, c.driverId)].filter(Boolean).join(', ')} : {c.deliveries} livraison{c.deliveries > 1 && 's'}</li>
            ))}
          </ul>
        </>}
        {lost.length > 0 && <Notice tone="warn">{lost.length > 1 ? `${lost.length} prix hors grille déjà saisis seront effacés` : 'Un prix hors grille déjà saisi sera effacé'} : il faudra le saisir de nouveau si besoin.</Notice>}
        {issued.map((i) => <Notice key={i.id} tone="warn">La facture {i.number} ({i.clientName}, {formatMonth(i.month)}) est déjà émise. Elle ne changera pas toute seule : elle sera signalée dans « À traiter ».</Notice>)}
      </div>
    </Modal>
  );
}
export const needsConfirmation = (state: Parameters<typeof issuedInvoicesFor>[0], lines: ActivityLine[]) =>
  findConflicts(state.activity, lines).length > 0 || issuedInvoicesFor(state, lines).length > 0;
