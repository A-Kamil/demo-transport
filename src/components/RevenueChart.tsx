import { Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { SeriesPoint } from '../domain/activity';
import { formatLong, formatShort } from '../domain/dates';
import { formatCents, formatInt } from '../domain/money';
import { InfoTip } from './ui';

/** Un jour montre soit du réalisé (barre pleine), soit du prévu (contour pointillé). */
export function RevenueChart({ points }: { points: SeriesPoint[] }) {
  const data = points.map((p) => ({ ...p, label: formatShort(p.date), done: p.actual?.revenueCents, planned: p.forecast?.revenueCents }));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        <span className="flex items-center gap-2"><span className="size-3.5 rounded-sm bg-accent" />Réalisé</span>
        <span className="flex items-center gap-2"><span className="size-3.5 rounded-sm border-[1.5px] border-dashed border-accent bg-primary-soft" />Prévu</span>
        <span className="ml-auto"><InfoTip label="Comment est calculé le prévu ?">Pour chaque magasin et chaque jour à venir : moyenne des 4 derniers mêmes jours de la semaine. Par exemple, mardi prochain est la moyenne des 4 derniers mardis.</InfoTip></span>
      </div>
      <div className="h-64" role="img" aria-label="Chiffre d'affaires par jour, réalisé et prévu. Les valeurs sont dans le tableau sous le graphique.">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--color-line)' }} tick={{ fill: 'var(--color-muted)', fontSize: 12 }} minTickGap={12} />
            <YAxis width={64} tickLine={false} axisLine={false} tick={{ fill: 'var(--color-muted)', fontSize: 12 }} tickFormatter={(v: number) => `${formatInt(v / 100)} €`} />
            <Tooltip cursor={{ fill: 'var(--color-page)' }} content={({ active, payload }) => {
              const p = active ? (payload?.[0]?.payload as SeriesPoint | undefined) : undefined;
              if (!p) return null;
              const v = p.actual ?? p.forecast!;
              return <div className="rounded-xl border border-line bg-white px-3 py-2 text-sm shadow-float"><p className="text-muted">{formatLong(p.date)}</p><p className="text-base font-semibold">{formatCents(v.revenueCents)}</p><p>{p.actual ? 'Réalisé' : 'Prévu'}, {formatInt(v.deliveries)} livraisons</p></div>;
            }} />
            <Bar dataKey="done" stackId="d" fill="var(--color-accent)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            <Bar dataKey="planned" stackId="d" fill="var(--color-primary-soft)" stroke="var(--color-accent)" strokeWidth={1.5} strokeDasharray="4 3" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2"><summary className="text-sm font-semibold text-primary">Voir les valeurs en tableau</summary>
        <div className="mt-2 max-h-72 overflow-auto"><table className="table-base">
          <thead><tr><th>Jour</th><th>Type</th><th className="num">Livraisons</th><th className="num">Chiffre d'affaires HT</th></tr></thead>
          <tbody>{points.map((p) => { const v = p.actual ?? p.forecast!; return <tr key={p.date}><td>{formatLong(p.date)}</td><td>{p.actual ? 'Réalisé' : 'Prévu'}</td><td className="num">{formatInt(v.deliveries)}</td><td className="num">{formatCents(v.revenueCents)}</td></tr>; })}</tbody>
        </table></div>
      </details>
    </div>
  );
}
