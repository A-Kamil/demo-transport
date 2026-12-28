import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { activityLevel, LEVEL_LABEL, ratePercent } from '../domain/activity';
import { centsToInput, parseEuros } from '../domain/money';
import { Icon } from './icons';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';
export const buttonClass = (variant: Variant = 'secondary') => cx(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-medium disabled:opacity-50',
  variant !== 'quiet' && 'px-4',
  variant === 'primary' && 'bg-primary text-white hover:bg-primary-dark',
  variant === 'secondary' && 'border border-edge bg-white text-ink hover:bg-primary-soft',
  variant === 'quiet' && 'text-primary underline underline-offset-4 hover:text-primary-dark',
  variant === 'danger' && 'border border-bad bg-white text-bad hover:bg-bad-soft',
);
export function Button({ variant, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={cx(buttonClass(variant), className)} {...p} />;
}

export function PageHeader({ title, intro, children }: { title: string; intro?: string; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
      <div><h1 className="page-title">{title}</h1>{intro && <p className="mt-2 max-w-[65ch] text-muted">{intro}</p>}</div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Panel({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('min-w-0 rounded-3xl border border-line bg-white p-4 sm:p-5', className)}>
      {title && <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold tracking-tight">{title}</h2>{aside}</div>}
      {children}
    </section>
  );
}

/** Initiales d'un nom, en décor : le nom est toujours écrit à côté. */
export function Avatar({ name }: { name: string }) {
  return <span aria-hidden="true" className="inline-grid size-[34px] shrink-0 place-items-center rounded-[10px] bg-avatar text-[13px] font-semibold text-night max-sm:hidden">{name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>;
}

export type Tone = 'good' | 'warn' | 'bad' | 'neutral';
const TONES: Record<Tone, string> = {
  good: 'bg-good-soft text-good', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad', neutral: 'bg-primary-soft text-primary',
};
export function Badge({ tone = 'neutral', dot = true, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return <span className={cx('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[13px] leading-tight font-medium whitespace-nowrap', TONES[tone])}>{dot && <span aria-hidden="true" className="size-[7px] shrink-0 rounded-full bg-current" />}<span>{children}</span></span>;
}
export function RateBadge({ rate }: { rate: number }) {
  const level = activityLevel(rate);
  return <Badge tone={level === 'bon' ? 'good' : level === 'moyen' ? 'warn' : 'bad'}>{ratePercent(rate)}&nbsp;% {LEVEL_LABEL[level]}</Badge>;
}
export function Notice({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <div role={tone === 'bad' ? 'alert' : 'status'} className={cx('rounded-2xl px-4 py-3', tone === 'neutral' ? 'bg-primary-soft text-ink' : TONES[tone])}>{children}</div>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="px-4 py-10 text-center"><p className="text-lg font-semibold">{title}</p>{children && <div className="mt-2 text-muted">{children}</div>}</div>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-[13px] font-medium">{label}</span>{children}{hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}</label>;
}

/** Choix exclusif entre quelques options (période, onglets). */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string; short?: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-0.5 rounded-2xl border border-line bg-white p-1 max-sm:flex max-sm:w-full">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}
          className={cx('min-h-11 rounded-xl px-4 text-sm font-medium max-sm:grow max-sm:px-2', o.id === value ? 'bg-primary-soft text-primary inset-ring inset-ring-primary' : 'text-ink hover:bg-page')}>{o.short ? <><span className="sm:hidden">{o.short}</span><span className="max-sm:hidden">{o.label}</span></> : o.label}</button>
      ))}
    </div>
  );
}

/** Avancer ou reculer dans le temps. Au téléphone : une seule ligne, une flèche de chaque côté de la date. */
export function DateStepper({ title, previous, next, children }: { title: ReactNode; previous: StepProps; next: StepProps; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 max-sm:grid max-sm:grid-cols-[2.75rem_minmax(0,1fr)_2.75rem]">
      <Step icon="previous" {...previous} />
      <Step icon="next" className="max-sm:order-2" {...next} />
      <p className="px-2 text-lg font-semibold first-letter:uppercase max-sm:order-1 max-sm:px-0 max-sm:text-center max-sm:text-base max-sm:leading-tight">{title}</p>
      {children && <div className="flex flex-wrap items-center gap-2 empty:hidden max-sm:order-3 max-sm:col-span-3 max-sm:justify-center">{children}</div>}
    </div>
  );
}
type StepProps = { label: string; onClick: () => void; disabled?: boolean };
function Step({ icon, label, className, ...p }: StepProps & { icon: 'previous' | 'next'; className?: string }) {
  return <Button className={cx('max-sm:px-0', className)} {...p}><span className="sm:hidden"><Icon name={icon} /></span><span className="max-sm:sr-only">{label}</span></Button>;
}

/** Fenêtre au centre sur ordinateur, feuille qui part du bas au téléphone : les boutons restent sous le pouce. */
export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={cx('m-auto max-h-[90dvh] w-[calc(100%-2rem)] flex-col rounded-[28px] bg-white p-0 shadow-float text-ink open:flex max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none', wide ? 'max-w-3xl' : 'max-w-lg')}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-3 max-sm:px-4">
        <h2 id={id} className="text-lg font-semibold tracking-tight">{title}</h2>
        <Button variant="quiet" onClick={onClose}>Fermer</Button>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-6 py-4 max-sm:px-4 max-sm:last:pb-[calc(1rem+env(safe-area-inset-bottom))]">{children}</div>
      {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-6 py-4 max-sm:px-4 max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:*:grow">{footer}</div>}
    </dialog>
  );
}

/** Infobulle au survol, au clavier et au toucher. */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="relative inline-block" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" aria-expanded={open} aria-describedby={open ? id : undefined} onClick={() => setOpen(true)} onBlur={() => setOpen(false)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)} className="min-h-8 text-sm font-semibold text-primary underline decoration-dotted max-sm:min-h-11 underline-offset-4">{label}</button>
      {open && <span id={id} role="tooltip" className="absolute top-full right-0 z-20 w-72 max-w-[80vw] rounded-xl bg-ink p-3 text-sm font-normal text-white">{children}</span>}
    </span>
  );
}

/** Champ de montant : la valeur n'est transmise que si elle est lisible. */
export function MoneyInput({ cents, onCommit, label, className }: { cents: number | null; onCommit: (c: number) => void; label: string; className?: string }) {
  const [text, setText] = useState(cents === null ? '' : centsToInput(cents));
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(cents === null ? '' : centsToInput(cents)); setBad(false); }, [cents]);
  const commit = () => {
    if (!text.trim() && cents === null) return setBad(false);
    const v = parseEuros(text);
    setBad(v === null);
    if (v !== null) { setText(centsToInput(v)); if (v !== cents) onCommit(v); }
  };
  return (
    <span className="inline-block">
      <input className={cx('field text-right', className ?? 'max-w-28')} inputMode="decimal" aria-label={label} aria-invalid={bad} value={text} placeholder="0,00"
        onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
      {bad && <span role="alert" className="block text-sm text-bad">Montant attendu, par ex. 9,50</span>}
    </span>
  );
}

/** Entier positif. Un champ vide vaut 0. */
export function CountInput({ value, onChange, label, max = 999, className }: { value: number; onChange: (n: number) => void; label: string; max?: number; className?: string }) {
  return (
    <input className={cx('field text-right', className)} inputMode="numeric" aria-label={label} value={value === 0 ? '' : value} placeholder="0"
      onFocus={(e) => e.target.select()} onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')); if (n <= max) onChange(n); }} />
  );
}
