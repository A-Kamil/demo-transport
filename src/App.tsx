import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router';
import { Icon, type IconName } from './components/icons';
import { Button, buttonClass, cx, Empty, Modal, Notice, Panel } from './components/ui';
import { demo } from './config/demo';
import { formatDate } from './domain/dates';
import type { Profile } from './domain/types';
import { resetDemo, restarted, today, update, useDemo, useSaveFailed } from './state/store';
import Daily from './pages/Daily';
import Entry from './pages/Entry';
import Inventory from './pages/Inventory';
import InvoiceDetail from './pages/InvoiceDetail';
import Invoices from './pages/Invoices';
import OffGrid from './pages/OffGrid';
import Overview from './pages/Overview';
import Payroll from './pages/Payroll';
import Planning from './pages/Planning';
import Settings from './pages/Settings';

type NavItem = { to: string; label: string; short?: string; icon: IconName; management?: boolean };
const NAV: NavItem[] = [
  { to: '/', label: 'Vue globale', icon: 'overview', management: true },
  { to: '/saisie', label: 'Saisie', icon: 'entry' },
  { to: '/bilan', label: 'Bilan du jour', short: 'Bilan', icon: 'daily' },
  { to: '/factures', label: 'Factures', icon: 'invoices', management: true },
  { to: '/paye', label: 'Paye', icon: 'payroll', management: true },
  { to: '/tarifs', label: 'Tarifs et magasins', icon: 'settings', management: true },
  { to: '/planning', label: 'Planning', icon: 'planning' },
  { to: '/inventaire', label: 'Inventaire', icon: 'inventory' },
];

/** Démonstration des profils. Ce n'est pas un contrôle d'accès : tout est dans le navigateur. */
function Management({ children }: { children: ReactNode }) {
  if (useDemo().profile === 'direction') return children;
  return <Panel><Empty title="Écran réservé à la Direction"><Link className={buttonClass('primary')} to="/bilan">Aller au bilan du jour</Link></Empty></Panel>;
}

/** Menu du bas (téléphone et tablette) : cinq cases au plus, le reste dans « Plus ». */
function BottomNav({ items }: { items: NavItem[] }) {
  const { pathname } = useLocation();
  const [more, setMore] = useState(false);
  const shown = items.length > 5 ? items.slice(0, 4) : items;
  const rest = items.slice(shown.length);
  const inRest = rest.some((n) => pathname.startsWith(n.to));
  const box = 'flex h-16 w-full flex-col items-center justify-center gap-0.5 text-xs font-medium -outline-offset-4';
  const pill = (on: boolean) => cx('grid h-7 w-14 place-items-center rounded-full', on && 'bg-primary-soft');
  return <>
    <nav aria-label="Écrans" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
      <ul className="mx-auto flex max-w-xl">
        {shown.map((n) => <li key={n.to} className="min-w-0 flex-1"><NavLink to={n.to} end={n.to === '/'} className={({ isActive }) => cx(box, isActive ? 'text-primary' : 'text-muted')}>
          {({ isActive }) => <><span className={pill(isActive)}><Icon name={n.icon} size={22} /></span>{n.short ?? n.label}</>}</NavLink></li>)}
        {rest.length > 0 && <li className="min-w-0 flex-1"><button type="button" aria-haspopup="dialog" className={cx(box, inRest ? 'text-primary' : 'text-muted')} onClick={() => setMore(true)}>
          <span className={pill(inRest)}><Icon name="more" size={22} /></span>Plus</button></li>}
      </ul>
    </nav>
    {more && <Modal title="Plus d'écrans" onClose={() => setMore(false)}>
      <ul className="space-y-1">{rest.map((n) => <li key={n.to}><NavLink to={n.to} onClick={() => setMore(false)}
        className={({ isActive }) => cx('flex min-h-14 items-center gap-4 rounded-2xl px-4 text-base font-medium', isActive ? 'bg-primary-soft text-primary' : 'text-ink hover:bg-page')}><Icon name={n.icon} size={22} />{n.label}</NavLink></li>)}</ul>
    </Modal>}
  </>;
}

export default function App() {
  const state = useDemo();
  const saveFailed = useSaveFailed();
  const [asking, setAsking] = useState(false);
  const [session, setSession] = useState(0);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const management = state.profile === 'direction';
  const items = NAV.filter((n) => management || !n.management);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  // Un fichier lâché hors de la zone d'import ferait quitter la démo : le navigateur l'ouvrirait à la place.
  useEffect(() => {
    const stay = (e: DragEvent) => e.preventDefault();
    window.addEventListener('dragover', stay);
    window.addEventListener('drop', stay);
    return () => { window.removeEventListener('dragover', stay); window.removeEventListener('drop', stay); };
  }, []);

  return (
    <div className="app-bar min-h-dvh lg:grid lg:grid-cols-[216px_minmax(0,1fr)] print:block print:min-h-0">
      <header className="flex flex-wrap items-center justify-between gap-x-3 px-3 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 text-white lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:flex-nowrap lg:items-stretch lg:justify-start lg:overflow-y-auto lg:pt-5 lg:pb-3 print:hidden">
        <div className="min-w-0 px-1 lg:px-3 lg:pb-5">
          <p className="font-title text-2xl leading-none font-extrabold tracking-tight">{demo.companyName}</p>
          <p className="mt-1 text-[13px]"><span className="max-lg:hidden">{demo.appName}<br /></span>{demo.isLocal ? 'Données du fichier, usage local' : 'Démonstration, noms inventés'}</p>
        </div>
        <nav aria-label="Écrans" className="-mr-3 shrink-0 max-lg:hidden">
          <ul className="flex flex-col gap-0.5">
            {items.map((n) => (
              <li key={n.to} className="shrink-0"><NavLink to={n.to} end={n.to === '/'} className={({ isActive }) => cx(
                'flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium whitespace-nowrap', isActive ? 'onglet-actif rounded-r-none bg-(--fond-page) text-primary' : 'mr-3 text-white hover:bg-white/12')}><Icon name={n.icon} />{n.label}</NavLink></li>
            ))}
          </ul>
        </nav>
        <div className="account text-ink lg:mt-auto lg:rounded-2xl lg:bg-white lg:p-3">
          <label className="block text-[13px] font-medium"><span className="mb-1.5 block max-lg:sr-only">Voir en tant que</span>
            <select className="field font-medium max-lg:w-36" value={state.profile} onChange={(e) => {
              const profile = e.target.value as Profile;
              update((s) => ({ ...s, profile }));
              if (profile === 'exploitant' && pathname === '/') navigate('/bilan');
            }}>
              <option value="direction">Direction</option>
              <option value="exploitant">Exploitant</option>
            </select>
          </label>
          <Button variant="quiet" className="w-full max-lg:hidden" onClick={() => setAsking(true)}>Réinitialiser la démo</Button>
        </div>
      </header>

      <div className="min-w-0 rounded-t-[28px] bg-(--fond-page) p-4 max-lg:min-h-[calc(100dvh-3.75rem)] max-lg:pb-[calc(var(--menu-bas)+1rem)]! sm:p-6 lg:my-2 lg:mr-2 lg:rounded-[28px] print:m-0 print:p-0">
      <main key={session} className="mx-auto max-w-7xl print:max-w-none">
        <div className="space-y-3 not-empty:mb-5 print:hidden">
          {state.generatedOn !== today && <Notice tone="warn">Cette démo a été préparée le {formatDate(state.generatedOn)}. Réinitialisez-la pour la recaler sur aujourd'hui.</Notice>}
          {restarted && session === 0 && <Notice tone="warn">La démo a été mise à jour : elle est repartie de son jeu de départ. Vos essais précédents n'ont pas été gardés.</Notice>}
          {saveFailed && <Notice tone="bad">Le navigateur refuse d'enregistrer : vos changements seront perdus à la fermeture de la page.</Notice>}
        </div>
        <Routes>
          <Route path="/" element={management ? <Overview /> : <Navigate to="/bilan" replace />} />
          <Route path="/saisie" element={<Entry />} />
          <Route path="/bilan" element={<Daily />} />
          <Route path="/hors-grille" element={<Management><OffGrid /></Management>} />
          <Route path="/factures" element={<Management><Invoices /></Management>} />
          <Route path="/factures/:id" element={<Management><InvoiceDetail /></Management>} />
          <Route path="/paye" element={<Management><Payroll /></Management>} />
          <Route path="/tarifs" element={<Management><Settings /></Management>} />
          <Route path="/planning" element={<Planning />} />
          <Route path="/inventaire" element={<Inventory />} />
          <Route path="*" element={<Panel><Empty title="Cette page n'existe pas"><Link className={buttonClass('primary')} to="/">Retour à l'accueil</Link></Empty></Panel>} />
        </Routes>
      </main>
      <footer className="pt-6 text-center lg:hidden print:hidden"><Button variant="quiet" onClick={() => setAsking(true)}>Réinitialiser la démo</Button></footer>
      </div>

      <BottomNav items={items} />

      {asking && (
        <Modal title="Réinitialiser la démo ?" onClose={() => setAsking(false)} footer={<>
          <Button onClick={() => setAsking(false)}>Annuler</Button>
          <Button variant="danger" onClick={() => { resetDemo(); setSession((n) => n + 1); setAsking(false); navigate(management ? '/' : '/bilan'); }}>Réinitialiser</Button></>}>
          <p>Toutes vos saisies, factures et modifications seront effacées. La démo revient à son jeu de départ.</p>
        </Modal>
      )}
    </div>
  );
}
