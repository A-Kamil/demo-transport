import { useState } from 'react';
import { checkDrivers, driverEntryToLines } from '../../domain/entry';
import { formatInt } from '../../domain/money';
import type { ActivityLine } from '../../domain/types';
import { today, useDemo } from '../../state/store';
import { Avatar, Button, CountInput, Notice, Panel } from '../ui';

/** Saisie par livreur : un nombre de livraisons chacun, sans magasin. Un champ vide ne change rien. */
export function DriverPanel({ date, firstId, onSubmit }: { date: string; firstId: string; onSubmit: (lines: ActivityLine[]) => void }) {
  const state = useDemo();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  // Le livreur demandé depuis une alerte passe en premier.
  const drivers = state.drivers.filter((d) => !d.archived).sort((a, b) => Number(b.id === firstId) - Number(a.id === firstId));
  const saved = new Map<string, number>();
  let stores = 0;
  for (const l of state.activity) {
    if (l.date !== date) continue;
    if (l.driverId) saved.set(l.driverId, (saved.get(l.driverId) ?? 0) + l.deliveries);
    if (l.storeId) stores += l.deliveries;
  }
  // Total de la journée une fois la saisie enregistrée : les champs vides gardent ce qui existe.
  const after = [...saved].reduce((a, [id, n]) => a + (counts[id] ? 0 : n), 0) + Object.values(counts).reduce((a, b) => a + b, 0);
  const submit = () => {
    const entry = { date, counts };
    const problem = checkDrivers(entry, today);
    setError(problem ?? '');
    if (!problem) onSubmit(driverEntryToLines(entry));
  };

  return (
    <Panel title="Livreurs">
      <p className="mb-4 text-muted">Combien de livraisons chacun a faites dans la journée. Sert à la paye et à l'activité. Un champ vide ne change rien.</p>
      <ul className="grid gap-x-8 md:grid-cols-2">
        {drivers.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 border-b border-line py-2">
            <span className="flex min-w-0 items-center gap-3"><Avatar name={d.name} /><span className="min-w-0"><span className="block font-semibold">{d.name}</span>
              {saved.has(d.id) && <span className="block text-sm text-muted">Déjà enregistré : {formatInt(saved.get(d.id)!)}</span>}</span></span>
            <CountInput className="max-w-24 text-xl! font-semibold" label={`Livraisons de ${d.name}`} value={counts[d.id] ?? 0} onChange={(n) => { setCounts((c) => ({ ...c, [d.id]: n })); setError(''); }} />
          </li>
        ))}
      </ul>
      {error && <div className="mt-4"><Notice tone="bad">{error}</Notice></div>}
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button variant="primary" onClick={submit}>Enregistrer les livreurs</Button>
        <p aria-live="polite"><strong>Total livreurs : {formatInt(after)}</strong><span className="text-muted">, magasins ce jour : {formatInt(stores)}</span></p>
      </div>
    </Panel>
  );
}
