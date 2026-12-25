import { useState, type FormEvent, type ReactNode } from 'react';
import { demo } from '../../config/demo';
import { normalize } from '../../domain/importer';
import { gridAt } from '../../domain/pricing';
import type { DemoState } from '../../domain/types';
import { newId, today, update, useDemo } from '../../state/store';
import { Badge, Button, CountInput, Empty, Field, Modal, Notice, Panel } from '../ui';

/** Même règle que l'import : accents, majuscules et ponctuation ne distinguent pas deux noms. */
function checkName(name: string, list: { name: string }[], what: string): string | null {
  if (!normalize(name)) return `Indiquez le nom ${what}.`;
  return list.some((x) => normalize(x.name) === normalize(name)) ? `Le nom « ${name.trim()} » est déjà utilisé.` : null;
}

function FormModal({ title, error, onSubmit, onClose, children }: { title: string; error: string | null; onSubmit: () => void; onClose: () => void; children: ReactNode }) {
  return (
    <Modal title={title} onClose={onClose} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" type="submit" form="add-form">Ajouter</Button></>}>
      <form id="add-form" noValidate className="space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>{children}{error && <Notice tone="bad">{error}</Notice>}</form>
    </Modal>
  );
}

const Status = ({ archived }: { archived: boolean }) => (archived ? <Badge>Archivé</Badge> : <Badge tone="good">Actif</Badge>);

type ListKey = 'stores' | 'clients' | 'drivers';
function setArchived(key: ListKey, id: string, archived: boolean) {
  update((s) => ({ ...s, [key]: s[key].map((x) => (x.id === id ? { ...x, archived } : x)) }) as DemoState);
}
function ArchiveButton({ list, item, refusal, onRefuse }: { list: ListKey; item: { id: string; name: string; archived: boolean }; refusal?: string | null; onRefuse?: (r: string | null) => void }) {
  return (
    <Button aria-label={`${item.archived ? 'Réactiver' : 'Archiver'} ${item.name}`} onClick={() => {
      onRefuse?.(refusal ?? null);
      if (!refusal) setArchived(list, item.id, !item.archived);
    }}>{item.archived ? 'Réactiver' : 'Archiver'}</Button>
  );
}

function AddStore({ onClose }: { onClose: () => void }) {
  const state = useDemo();
  const clients = state.clients.filter((c) => !c.archived);
  const [name, setName] = useState('');
  const [brandId, setBrandId] = useState(state.brands[0]?.id ?? '');
  const [brandName, setBrandName] = useState('');
  const [clientId, setClientId] = useState(clients[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const problem = checkName(name, state.stores, 'du magasin') ?? (brandId ? null : checkName(brandName, state.brands, "de l'enseigne")) ?? (clientId ? null : "Choisissez un donneur d'ordre actif.");
    if (problem) return setError(problem);
    const brand = brandId ? null : { id: newId('e'), name: brandName.trim() };
    update((s) => ({
      ...s, brands: brand ? [...s.brands, brand] : s.brands,
      stores: [...s.stores, {
        id: newId('m'), name: name.trim(), brandId: brand?.id ?? brandId, clientId, archived: false,
        hours: Array.from({ length: 7 }, (_, i) => (i === 6 ? null : { ...demo.openingHours })), inventory: { bacs: 0, rolls: 0, velos: 0 },
      }],
    }));
    onClose();
  };
  return (
    <FormModal title="Ajouter un magasin" error={error} onSubmit={submit} onClose={onClose}>
      <Field label="Nom du magasin"><input className="field" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Enseigne"><select className="field" value={brandId} onChange={(e) => setBrandId(e.target.value)}>{state.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}<option value="">Nouvelle enseigne</option></select></Field>
      {!brandId && <Field label="Nom de la nouvelle enseigne"><input className="field" value={brandName} onChange={(e) => setBrandName(e.target.value)} /></Field>}
      <Field label="Donneur d'ordre" hint="Celui qui paie. Ce n'est pas toujours l'enseigne."><select className="field" value={clientId} onChange={(e) => setClientId(e.target.value)}>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
    </FormModal>
  );
}

export function Stores() {
  const state = useDemo();
  const [adding, setAdding] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  return (
    <Panel title="Magasins" aside={<Button variant="primary" onClick={() => setAdding(true)}>Ajouter un magasin</Button>}>
      <p className="mb-3 text-muted">Un magasin archivé n'accepte plus de saisie. Son historique et ses factures sont conservés.</p>
      {refused && <div className="mb-3"><Notice tone="bad">{refused}</Notice></div>}
      {!state.stores.length ? <Empty title="Aucun magasin" /> : <ul className="divide-y divide-line border-t border-line">{state.stores.map((s) => {
        const client = state.clients.find((c) => c.id === s.clientId);
        return (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div><p className="font-semibold">{s.name} <Status archived={s.archived} /></p><p className="text-muted">{state.brands.find((b) => b.id === s.brandId)?.name}, payé par {client?.name}</p></div>
            <ArchiveButton list="stores" item={s} onRefuse={setRefused} refusal={s.archived && client?.archived ? `Réactivez d'abord le donneur d'ordre ${client.name}.` : null} />
          </li>
        );
      })}</ul>}
      {adding && <AddStore onClose={() => setAdding(false)} />}
    </Panel>
  );
}

function AddClient({ onClose }: { onClose: () => void }) {
  const state = useDemo();
  const models = state.clients.filter((c) => gridAt(state.grids, c.id, today));
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'direct' | 'intermediaire'>('direct');
  const [modelId, setModelId] = useState(models[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const problem = checkName(name, state.clients, "du donneur d'ordre");
    if (problem) return setError(problem);
    const model = gridAt(state.grids, modelId, today);
    if (!model) return setError('Choisissez un tarif de départ.');
    const id = newId('c');
    update((s) => ({
      ...s, clients: [...s.clients, { id, name: name.trim(), kind, archived: false }],
      grids: [...s.grids, { ...structuredClone(model), id: newId('g-'), clientId: id, startDate: today }],
    }));
    onClose();
  };
  return (
    <FormModal title="Ajouter un donneur d'ordre" error={error} onSubmit={submit} onClose={onClose}>
      <Field label="Nom du donneur d'ordre"><input className="field" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Type"><select className="field" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="direct">Direct (l'enseigne paie)</option><option value="intermediaire">Intermédiaire (sous-traitance)</option></select></Field>
      <Field label="Tarif de départ copié de" hint="Il commence aujourd'hui. Vous pourrez le modifier dans l'onglet Tarifs."><select className="field" value={modelId} onChange={(e) => setModelId(e.target.value)}>{models.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
    </FormModal>
  );
}

export function Clients() {
  const state = useDemo();
  const [adding, setAdding] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  return (
    <Panel title="Donneurs d'ordre" aside={<Button variant="primary" onClick={() => setAdding(true)}>Ajouter un donneur d'ordre</Button>}>
      <p className="mb-3 text-muted">Le donneur d'ordre est celui qui reçoit la facture. L'archiver conserve ses tarifs et ses factures.</p>
      {refused && <div className="mb-3"><Notice tone="bad">{refused}</Notice></div>}
      <ul className="divide-y divide-line border-t border-line">{state.clients.map((c) => {
        const active = state.stores.filter((s) => s.clientId === c.id && !s.archived).map((s) => s.name);
        return (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div><p className="font-semibold">{c.name} <Status archived={c.archived} /></p>
              <p className="text-muted">{c.kind === 'direct' ? 'Direct' : 'Intermédiaire (sous-traitance)'}, {active.length ? `paie pour ${active.join(', ')}` : 'aucun magasin actif'}</p></div>
            <ArchiveButton list="clients" item={c} onRefuse={setRefused}
              refusal={!c.archived && active.length ? `${c.name} ne peut pas être archivé : il paie encore pour ${active.join(', ')}. Archivez d'abord ${active.length > 1 ? 'ces magasins' : 'ce magasin'}.` : null} />
          </li>
        );
      })}</ul>
      {adding && <AddClient onClose={() => setAdding(false)} />}
    </Panel>
  );
}

function AddDriver({ onClose }: { onClose: () => void }) {
  const state = useDemo();
  const stores = state.stores.filter((s) => !s.archived);
  const [name, setName] = useState('');
  const [storeId, setStoreId] = useState(stores[0]?.id ?? '');
  const [target, setTarget] = useState(demo.defaultDailyTarget);
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const problem = checkName(name, state.drivers, 'du livreur') ?? (storeId ? null : 'Choisissez un magasin actif.') ?? (target >= 1 ? null : "L'objectif doit être compris entre 1 et 99.");
    if (problem) return setError(problem);
    update((s) => ({ ...s, drivers: [...s.drivers, { id: newId('l'), name: name.trim(), storeId, dailyTarget: target, archived: false }] }));
    onClose();
  };
  return (
    <FormModal title="Ajouter un livreur" error={error} onSubmit={submit} onClose={onClose}>
      <Field label="Nom du livreur" hint="Démonstration : utilisez un nom fictif."><input className="field" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Magasin habituel"><select className="field" value={storeId} onChange={(e) => setStoreId(e.target.value)}>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <Field label="Objectif de livraisons par jour"><CountInput label="Objectif de livraisons par jour" max={99} value={target} onChange={setTarget} /></Field>
    </FormModal>
  );
}

/** L'objectif n'est enregistré qu'à la sortie du champ : un champ vidé ne vaut jamais 0. */
function TargetInput({ id, name, value }: { id: string; name: string; value: number }) {
  const [draft, setDraft] = useState<number | null>(null);
  return (
    <span className="block w-24" onBlur={() => {
      if (draft) update((s) => ({ ...s, drivers: s.drivers.map((d) => (d.id === id ? { ...d, dailyTarget: draft } : d)) }));
      setDraft(null);
    }}><CountInput label={`Objectif par jour de ${name}`} max={99} value={draft ?? value} onChange={setDraft} /></span>
  );
}

export function Drivers() {
  const state = useDemo();
  const [adding, setAdding] = useState(false);
  return (
    <Panel title="Livreurs" aside={<Button variant="primary" onClick={() => setAdding(true)}>Ajouter un livreur</Button>}>
      <p className="mb-3 text-muted">L'objectif sert au taux d'activité : livraisons faites divisées par l'objectif du jour. Le changer recalcule aussi les taux des jours passés.</p>
      <ul className="divide-y divide-line border-t border-line">{state.drivers.map((d) => (
        <li key={d.id} className="flex flex-wrap items-end justify-between gap-3 py-3">
          <p className="min-w-44 self-center font-semibold">{d.name} <Status archived={d.archived} /></p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-44"><Field label="Magasin habituel"><select className="field" aria-label={`Magasin habituel de ${d.name}`} value={d.storeId}
              onChange={(e) => { const storeId = e.target.value; update((s) => ({ ...s, drivers: s.drivers.map((x) => (x.id === d.id ? { ...x, storeId } : x)) })); }}>
              {state.stores.filter((s) => !s.archived || s.id === d.storeId).map((s) => <option key={s.id} value={s.id}>{s.name}{s.archived ? ' (archivé)' : ''}</option>)}
            </select></Field></div>
            <Field label="Objectif par jour"><TargetInput id={d.id} name={d.name} value={d.dailyTarget} /></Field>
            <ArchiveButton list="drivers" item={d} />
          </div>
        </li>
      ))}</ul>
      {adding && <AddDriver onClose={() => setAdding(false)} />}
    </Panel>
  );
}
