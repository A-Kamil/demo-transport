import { useState } from 'react';
import { Badge, Button, cx, DateStepper, Empty, Field, Modal, Notice, PageHeader, Panel } from '../components/ui';
import { demo } from '../config/demo';
import { addDays, formatDate, formatLong, formatShort, holidayName, range, WEEKDAYS, weekday, weekStart } from '../domain/dates';
import { checkShift, uncovered } from '../domain/operations';
import type { OpeningHours, Shift, Store } from '../domain/types';
import { newId, today, update, useDemo } from '../state/store';

const span = (h: OpeningHours) => `${h.start} à ${h.end}`;

/** « lundi à samedi 09:00 à 20:00, dimanche fermé » : regroupe les jours identiques qui se suivent. */
function hoursSummary(hours: Store['hours']): string {
  const groups: { from: number; to: number; text: string }[] = [];
  hours.forEach((h, i) => {
    const text = h ? span(h) : 'fermé';
    const prev = groups[groups.length - 1];
    if (prev?.text === text) prev.to = i;
    else groups.push({ from: i, to: i, text });
  });
  return groups.map((g) => `${WEEKDAYS[g.from]}${g.to > g.from ? ` à ${WEEKDAYS[g.to]}` : ''} ${g.text}`).join(', ');
}

export default function Planning() {
  const state = useDemo();
  const [monday, setMonday] = useState(weekStart(today));
  /** Au téléphone, un seul jour à la fois (0 = lundi). */
  const [shownDay, setShownDay] = useState(weekday(today));
  const [editing, setEditing] = useState<{ shift: Shift; isNew: boolean } | null>(null);
  /** Magasins sans livreur habituel que l'on veut quand même planifier. */
  const [opened, setOpened] = useState<string[]>([]);
  const [hoursOf, setHoursOf] = useState<Store | null>(null);

  const days = range(monday, addDays(monday, 6));
  const inWeek = (s: Shift, start: string) => s.date >= start && s.date <= addDays(start, 6);
  const week = state.shifts.filter((s) => inWeek(s, monday));
  const stores = state.stores.filter((s) => !s.archived);
  /** Magasins sans livreur habituel ni créneau cette semaine : pas d'alerte de couverture pour eux. */
  const shared = stores.filter((s) => !state.drivers.some((d) => !d.archived && d.storeId === s.id) && !week.some((x) => x.storeId === s.id) && !opened.includes(s.id));
  const usable = (s: Shift) => stores.some((x) => x.id === s.storeId) && state.drivers.some((d) => d.id === s.driverId && !d.archived);
  const previous = state.shifts.filter((s) => inWeek(s, addDays(monday, -7)) && usable(s));
  const isEmpty = !week.some((s) => stores.some((x) => x.id === s.storeId));

  const copyPrevious = () => {
    const base = newId('p');
    update((s) => ({ ...s, shifts: [...s.shifts, ...previous.map((p, i) => ({ ...p, id: `${base}-${i}`, date: addDays(p.date, 7) }))] }));
  };
  const add = (storeId: string, date: string, driverId = '') => setEditing({
    isNew: true, shift: { id: newId('p'), date, storeId, driverId, ...(state.stores.find((s) => s.id === storeId)?.hours[weekday(date)] ?? demo.openingHours) },
  });

  return <>
    <PageHeader title="Planning" />
    <DateStepper title={<>Du {formatDate(monday)} au {formatDate(days[6])}</>} previous={{ label: 'Semaine précédente', onClick: () => setMonday(addDays(monday, -7)) }}
      next={{ label: 'Semaine suivante', onClick: () => setMonday(addDays(monday, 7)) }}>
      {monday !== weekStart(today) && <Button variant="quiet" onClick={() => { setMonday(weekStart(today)); setShownDay(weekday(today)); }}>Cette semaine</Button>}
    </DateStepper>

    {stores.length > 0 && <div role="group" aria-label="Jour affiché" className="sticky top-0 z-10 -mx-4 mb-4 grid grid-cols-7 gap-1 bg-white px-4 py-2 sm:hidden">
      {days.map((date, i) => {
        const gap = stores.some((s) => !shared.includes(s) && uncovered(s.hours[i], week.filter((x) => x.storeId === s.id && x.date === date)).length > 0);
        return <button key={date} type="button" aria-pressed={i === shownDay} aria-label={`${formatLong(date)}${gap ? ', personne prévu sur une partie de la journée' : ''}`} onClick={() => setShownDay(i)}
          className={cx('relative flex min-h-13 flex-col items-center justify-center rounded-xl text-[13px]', i === shownDay ? 'bg-primary text-white' : date === today ? 'bg-primary-soft text-primary' : 'bg-page text-ink')}>
          <span className="first-letter:uppercase">{WEEKDAYS[i].slice(0, 3)}</span><span className="text-base leading-tight font-semibold">{Number(date.slice(8))}</span>
          {gap && <span className="absolute top-1 right-1 size-2.5 rounded-full border-2 border-white bg-warn" />}
        </button>;
      })}
    </div>}

    {!stores.length && <Panel><Empty title="Aucun magasin actif" /></Panel>}
    {stores.length > 0 && isEmpty && <div className="mb-4"><Panel><Empty title="Aucun créneau prévu cette semaine">
      {previous.length ? <Button variant="primary" onClick={copyPrevious}>Copier la semaine précédente</Button> : <p>Ajoutez les créneaux dans la grille ci-dessous.</p>}
    </Empty></Panel></div>}

    <div className="space-y-4">
      {shared.length > 0 && <Panel title="Magasins sans livreur habituel">
        <p className="text-muted">Ils sont desservis par les livreurs des autres magasins. Choisissez-en un pour lui prévoir ses propres créneaux.</p>
        <div className="mt-2 flex flex-wrap gap-2">{shared.map((s) => <Button key={s.id} aria-label={`Planifier ${s.name}`} onClick={() => setOpened([...opened, s.id])}>{s.name}</Button>)}</div>
      </Panel>}
      {stores.filter((s) => !shared.includes(s)).map((store) => {
        const own = week.filter((s) => s.storeId === store.id);
        const drivers = state.drivers.filter((d) => (!d.archived && d.storeId === store.id) || own.some((s) => s.driverId === d.id));
        const gaps = days.flatMap((date) => {
          const g = uncovered(store.hours[weekday(date)], own.filter((s) => s.date === date));
          return g.length ? [{ date, text: g.map(span).join(' et ') }] : [];
        });
        const shiftButton = (s: Shift, withName: boolean) => {
          const name = state.drivers.find((d) => d.id === s.driverId)?.name ?? '';
          return <button key={s.id} type="button" aria-label={`Modifier : ${name}, ${formatLong(s.date)}, ${span(s)}`} onClick={() => setEditing({ shift: s, isNew: false })}
            className="block min-h-10 w-full rounded-[10px] bg-primary-soft px-2 py-1 text-left font-semibold text-primary-dark hover:underline">
            {withName && <span className="mr-2 text-ink">{name}</span>}<span className="whitespace-nowrap">{s.start} – {s.end}</span></button>;
        };
        const heading = (date: string) => <>{WEEKDAYS[weekday(date)]} {formatShort(date)}{date === today && ' (aujourd\u2019hui)'}{holidayName(date) && <span className="block text-xs font-normal">{holidayName(date)}, férié</span>}</>;
        return (
          <Panel key={store.id} title={store.name} aside={<Button variant="quiet" onClick={() => setHoursOf(store)}>Modifier les horaires</Button>}>
            <p className="mb-3 text-muted">Ouverture : {hoursSummary(store.hours)}.</p>
            {gaps.length === 0 ? <p className="mb-4"><Badge tone="good">Ouverture couverte toute la semaine</Badge></p> : (
              <div className="mb-4"><Notice tone="warn"><p className="font-semibold">Personne n'est prévu :</p>
                <ul>{gaps.map((g) => <li key={g.date}><span className="inline-block first-letter:uppercase">{formatLong(g.date)}</span>, de {g.text}</li>)}</ul></Notice></div>
            )}

            <div className="hidden overflow-x-auto xl:block">
              <table className="table-base table-fixed">
                <thead><tr><th className="w-36">Livreur</th>{days.map((d) => <th key={d} className="px-1.5! align-top first-letter:uppercase">{heading(d)}</th>)}</tr></thead>
                <tbody>
                  {drivers.map((d) => (
                    <tr key={d.id}><th scope="row" className="text-ink!">{d.name}</th>
                      {days.map((date) => {
                        const cell = own.filter((s) => s.date === date && s.driverId === d.id);
                        return <td key={date} className="space-y-1 px-1.5! align-top text-sm">
                          {cell.map((s) => shiftButton(s, false))}
                          {!cell.length && <button type="button" aria-label={`Ajouter un créneau : ${d.name}, ${formatLong(date)}`} onClick={() => add(store.id, date, d.id)}
                            className="min-h-10 w-full rounded-[10px] border border-dashed border-line text-muted hover:border-primary hover:text-primary">{store.hours[weekday(date)] ? 'Ajouter' : 'Fermé'}</button>}
                        </td>;
                      })}</tr>
                  ))}
                  <tr><th scope="row">Renfort</th>{days.map((date) => <td key={date} className="px-1.5!"><button type="button" aria-label={`Ajouter un renfort, ${formatLong(date)}`} className="min-h-10 w-full rounded-[10px] text-sm text-primary hover:underline" onClick={() => add(store.id, date)}>Ajouter</button></td>)}</tr>
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-line xl:hidden">
              {days.map((date) => {
                const cell = own.filter((s) => s.date === date).sort((a, b) => a.start.localeCompare(b.start));
                return <li key={date} className={cx('py-3', weekday(date) !== shownDay && 'max-sm:hidden')}>
                  <div className="mb-1 flex items-center justify-between gap-2"><p className="font-semibold first-letter:uppercase">{heading(date)}</p>
                    <Button variant="quiet" aria-label={`Ajouter un créneau, ${formatLong(date)}`} onClick={() => add(store.id, date)}>Ajouter</Button></div>
                  <div className="space-y-1">{cell.length ? cell.map((s) => shiftButton(s, true)) : <p className="text-muted">{store.hours[weekday(date)] ? 'Aucun livreur prévu' : 'Fermé'}</p>}</div>
                </li>;
              })}
            </ul>
          </Panel>
        );
      })}
    </div>

    {editing && <ShiftForm initial={editing.shift} isNew={editing.isNew} onClose={() => setEditing(null)} />}
    {hoursOf && <HoursForm store={hoursOf} onClose={() => setHoursOf(null)} />}
  </>;
}

function ShiftForm({ initial, isNew, onClose }: { initial: Shift; isNew: boolean; onClose: () => void }) {
  const state = useDemo();
  const [shift, setShift] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const change = (p: Partial<Shift>) => { setShift({ ...shift, ...p }); setError(null); };
  const save = () => {
    const problem = checkShift(shift, state.shifts);
    if (problem) return setError(problem);
    update((s) => ({ ...s, shifts: isNew ? [...s.shifts, shift] : s.shifts.map((x) => (x.id === shift.id ? shift : x)) }));
    onClose();
  };
  return (
    <Modal title={isNew ? 'Ajouter un créneau' : 'Modifier le créneau'} onClose={onClose} footer={<>
      {!isNew && <Button variant="danger" className="mr-auto" onClick={() => { update((s) => ({ ...s, shifts: s.shifts.filter((x) => x.id !== shift.id) })); onClose(); }}>Retirer</Button>}
      <Button onClick={onClose}>Annuler</Button><Button variant="primary" onClick={save}>Enregistrer</Button></>}>
      <div className="space-y-4">
        <p className="font-semibold first-letter:uppercase">{formatLong(shift.date)}, {state.stores.find((s) => s.id === shift.storeId)?.name}</p>
        <Field label="Livreur">
          <select className="field" value={shift.driverId} onChange={(e) => change({ driverId: e.target.value })}>
            <option value="">Choisir un livreur</option>
            {state.drivers.filter((d) => !d.archived || d.id === initial.driverId).map((d) => <option key={d.id} value={d.id}>{d.name}{d.storeId !== shift.storeId ? ` (${state.stores.find((s) => s.id === d.storeId)?.name ?? 'autre magasin'})` : ''}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Début"><input type="time" className="field" value={shift.start} onChange={(e) => change({ start: e.target.value })} /></Field>
          <Field label="Fin"><input type="time" className="field" value={shift.end} onChange={(e) => change({ end: e.target.value })} /></Field>
        </div>
        {error && <Notice tone="bad">{error}</Notice>}
      </div>
    </Modal>
  );
}

function HoursForm({ store, onClose }: { store: Store; onClose: () => void }) {
  const [hours, setHours] = useState(store.hours);
  const [error, setError] = useState<string | null>(null);
  const set = (i: number, h: OpeningHours | null) => { setHours(hours.map((x, j) => (j === i ? h : x))); setError(null); };
  const save = () => {
    const bad = hours.findIndex((h) => h && (!h.start || !h.end || h.end <= h.start));
    if (bad >= 0) return setError(`Horaires du ${WEEKDAYS[bad]} : la fermeture doit être après l'ouverture.`);
    update((s) => ({ ...s, stores: s.stores.map((x) => (x.id === store.id ? { ...x, hours } : x)) }));
    onClose();
  };
  return (
    <Modal title={`Horaires d'ouverture, ${store.name}`} onClose={onClose} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" onClick={save}>Enregistrer</Button></>}>
      <ul className="divide-y divide-line">
        {hours.map((h, i) => (
          <li key={WEEKDAYS[i]} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <label className="flex min-h-11 w-32 items-center gap-2 font-semibold"><input type="checkbox" className="size-5 accent-primary" checked={h !== null} onChange={(e) => set(i, e.target.checked ? { ...demo.openingHours } : null)} /><span className="first-letter:uppercase">{WEEKDAYS[i]}</span></label>
            {h ? <span className="flex items-center gap-2">
              <input type="time" aria-label={`Ouverture ${WEEKDAYS[i]}`} className="field w-36 px-2 max-sm:w-32" value={h.start} onChange={(e) => set(i, { ...h, start: e.target.value })} />à
              <input type="time" aria-label={`Fermeture ${WEEKDAYS[i]}`} className="field w-36 px-2 max-sm:w-32" value={h.end} onChange={(e) => set(i, { ...h, end: e.target.value })} />
            </span> : <span className="text-muted">Fermé</span>}
          </li>
        ))}
      </ul>
      <p className="my-3 text-sm text-muted">Ces horaires s'appliquent à toutes les semaines du planning.</p>
      {error && <Notice tone="bad">{error}</Notice>}
    </Modal>
  );
}
