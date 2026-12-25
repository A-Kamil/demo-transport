import { useState } from 'react';
import { Badge, Button, CountInput, Empty, Field, Modal, Notice, PageHeader, Panel } from '../components/ui';
import { formatDate } from '../domain/dates';
import { formatInt } from '../domain/money';
import { checkReading } from '../domain/operations';
import type { Store, Vehicle, VehicleType } from '../domain/types';
import { newId, today, update, useDemo } from '../state/store';

const ITEMS = [{ id: 'bacs', label: 'Bacs' }, { id: 'rolls', label: 'Rolls' }, { id: 'velos', label: 'Vélos' }] as const;
const TYPES: Record<VehicleType, string> = { thermique: 'Thermique', electrique: 'Électrique', 'velo-cargo': 'Vélo cargo' };
/** « 48 210 » -> 48210. NaN si ce n'est pas un nombre entier positif. */
const readKm = (t: string) => { const c = t.replace(/[\s\u00a0\u202f]/g, ''); return /^\d+$/.test(c) ? Number(c) : NaN; };

export default function Inventory() {
  const state = useDemo();
  const [reading, setReading] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const stores = state.stores.filter((s) => !s.archived);
  const setCount = (store: Store, item: keyof Store['inventory'], n: number) =>
    update((s) => ({ ...s, stores: s.stores.map((x) => (x.id === store.id ? { ...x, inventory: { ...x.inventory, [item]: n } } : x)) }));
  const vehicle = state.vehicles.find((v) => v.id === reading);

  return <>
    <PageHeader title="Inventaire et véhicules" />
    {!stores.length && <Panel><Empty title="Aucun magasin actif" /></Panel>}
    <div className="grid gap-4 md:grid-cols-3">
      {stores.map((store) => (
        <Panel key={store.id} title={store.name}>
          <ul className="space-y-3">
            {ITEMS.map(({ id, label }) => {
              const n = store.inventory[id];
              return <li key={id} className="flex items-center justify-between gap-2">
                <span className="font-semibold">{label}</span>
                <span className="flex items-center gap-1">
                  <Button className="w-11 px-0! text-xl" aria-label={`Retirer 1, ${label}, ${store.name}`} disabled={n === 0} onClick={() => setCount(store, id, n - 1)}>−</Button>
                  <CountInput className="w-16 text-center! text-lg font-semibold" max={9999} label={`${label}, ${store.name}`} value={n} onChange={(v) => setCount(store, id, v)} />
                  <Button className="w-11 px-0! text-xl" aria-label={`Ajouter 1, ${label}, ${store.name}`} disabled={n >= 9999} onClick={() => setCount(store, id, n + 1)}>+</Button>
                </span>
              </li>;
            })}
          </ul>
        </Panel>
      ))}
    </div>

    <Panel className="mt-4" title="Véhicules" aside={<Button disabled={!stores.length} onClick={() => setAdding(true)}>Ajouter un véhicule</Button>}>
      {!state.vehicles.length ? <Empty title="Aucun véhicule">Ajoutez le premier avec le bouton ci-dessus.</Empty> : (
        <ul className="divide-y divide-line">
          {state.vehicles.map((v) => {
            const last = v.readings[v.readings.length - 1];
            return <li key={v.id} className="grid items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[1fr_1fr_auto]">
              <div><p className="font-semibold">{v.name} <Badge dot={false}>{TYPES[v.type]}</Badge></p><p className="text-sm text-muted">{state.stores.find((s) => s.id === v.storeId)?.name}</p></div>
              <div>{last ? <><p className="text-xl font-semibold">{formatInt(last.km)} km</p><p className="text-sm text-muted">Relevé du {formatDate(last.date)}</p></> : <p className="text-muted">Aucun relevé</p>}</div>
              <Button aria-label={`Nouveau relevé, ${v.name}`} onClick={() => setReading(v.id)}>Nouveau relevé</Button>
            </li>;
          })}
        </ul>
      )}
    </Panel>

    {vehicle && <ReadingForm vehicle={vehicle} onClose={() => setReading(null)} />}
    {adding && <VehicleForm stores={stores} onClose={() => setAdding(false)} />}
  </>;
}

function ReadingForm({ vehicle, onClose }: { vehicle: Vehicle; onClose: () => void }) {
  const [date, setDate] = useState(today);
  const [km, setKm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const value = readKm(km);
    const problem = checkReading(vehicle, date, value, today);
    if (problem) return setError(problem);
    update((s) => ({ ...s, vehicles: s.vehicles.map((v) => (v.id === vehicle.id ? { ...v, readings: [...v.readings, { date, km: value }] } : v)) }));
    onClose();
  };
  return (
    <Modal title={`Nouveau relevé, ${vehicle.name}`} onClose={onClose} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" onClick={save}>Enregistrer</Button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><input type="date" className="field" max={today} value={date} onChange={(e) => { setDate(e.target.value); setError(null); }} /></Field>
          <Field label="Kilométrage"><input inputMode="numeric" className="field text-right" value={km} aria-invalid={error !== null} onChange={(e) => { setKm(e.target.value); setError(null); }} onKeyDown={(e) => e.key === 'Enter' && save()} /></Field>
        </div>
        {error && <Notice tone="bad">{error}</Notice>}
        <div><h3 className="font-semibold">Relevés précédents</h3>
          {!vehicle.readings.length ? <p className="text-muted">Aucun relevé.</p> : <ul className="mt-1 divide-y divide-line">{[...vehicle.readings].reverse().map((r, i) => <li key={i} className="flex justify-between py-2"><span>{formatDate(r.date)}</span><span>{formatInt(r.km)} km</span></li>)}</ul>}
        </div>
      </div>
    </Modal>
  );
}

function VehicleForm({ stores, onClose }: { stores: Store[]; onClose: () => void }) {
  const state = useDemo();
  const [name, setName] = useState('');
  const [type, setType] = useState<VehicleType>('thermique');
  const [storeId, setStoreId] = useState(stores[0].id);
  const [km, setKm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const clean = name.trim();
    if (!clean) return setError('Donnez un nom au véhicule.');
    if (state.vehicles.some((v) => v.name.toLowerCase() === clean.toLowerCase())) return setError('Un véhicule porte déjà ce nom.');
    const vehicle: Vehicle = { id: newId('v'), name: clean, type, storeId, readings: [] };
    const value = readKm(km);
    const problem = checkReading(vehicle, today, value, today);
    if (problem) return setError(problem);
    update((s) => ({ ...s, vehicles: [...s.vehicles, { ...vehicle, readings: [{ date: today, km: value }] }] }));
    onClose();
  };
  return (
    <Modal title="Ajouter un véhicule" onClose={onClose} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" onClick={save}>Ajouter</Button></>}>
      <div className="space-y-4">
        <Field label="Nom"><input className="field" maxLength={40} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><select className="field" value={type} onChange={(e) => setType(e.target.value as VehicleType)}>{Object.entries(TYPES).map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></Field>
          <Field label="Magasin"><select className="field" value={storeId} onChange={(e) => setStoreId(e.target.value)}>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        </div>
        <Field label="Kilométrage actuel"><input inputMode="numeric" className="field text-right" value={km} onChange={(e) => { setKm(e.target.value); setError(null); }} /></Field>
        {error && <Notice tone="bad">{error}</Notice>}
      </div>
    </Modal>
  );
}
