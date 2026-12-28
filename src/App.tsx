import { useEffect, useRef, useState, type ReactNode } from 'react';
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
import Planning from './pages/Planning';
import Settings from './pages/Settings';

const NAV: { to: string; label: string; icon: IconName; management?: boolean }[] = [
  { to: '/', label: 'Vue globale', icon: 'overview', management: true },
  { to: '/saisie', label: 'Saisie', icon: 'entry' },
  { to: '/bilan', label: 'Bilan du jour', icon: 'daily' },
  { to: '/factures', label: 'Factures', icon: 'invoices', management: true },
  { to: '/tarifs', label: 'Tarifs et magasins', icon: 'settings', management: true },
  { to: '/planning', label: 'Planning', icon: 'planning' },
  { to: '/inventaire', label: 'Inventaire', icon: 'inventory' },
];

/** Démonstration des profils. Ce n'est pas un contrôle d'accès : tout est dans le navigateur. */
function Management({ children }: { children: ReactNode }) {
  if (useDemo().profile === 'direction') return children;
  return <Panel><Empty title="Écran réservé à la Direction"><Link className={buttonClass('primary')} to="/bilan">Aller au bilan du jour</Link></Empty></Panel>;
}

export default function App() {
  const state = useDemo();
  const saveFailed = useSaveFailed();
  const [asking, setAsking] = useState(false);
  const [session, setSession] = useState(0);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const management = state.profile === 'direction';
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    // Au téléphone, le menu défile : l'écran en cours doit y rester visible.
    const tab = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (tab) nav.current!.scrollLeft = tab.offsetLeft - (nav.current!.clientWidth - tab.offsetWidth) / 2;
  }, [pathname]);
  // Un fichier lâché hors de la zone d'import ferait quitter la démo : le navigateur l'ouvrirait à la place.
  useEffect(() => {
    const stay = (e: DragEvent) => e.preventDefault();
    window.addEventListener('dragover', stay);
    window.addEventListener('drop', stay);
    return () => { window.removeEventListener('dragover', stay); window.removeEventListener('drop', stay); };
  }, []);

  return (
    <div className="app-bar min-h-dvh lg:grid lg:grid-cols-[216px_minmax(0,1fr)] print:block print:min-h-0">
      <header className="flex flex-wrap items-center justify-between gap-x-3 px-3 pt-2 text-white lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:flex-nowrap lg:items-stretch lg:justify-start lg:overflow-y-auto lg:pt-5 lg:pb-3 print:hidden">
        <div className="min-w-0 px-1 lg:px-3 lg:pb-5">
          <p className="font-title text-2xl leading-none font-extrabold tracking-tight">{demo.companyName}</p>
          <p className="mt-1 text-[13px]"><span className="max-lg:hidden">{demo.appName}<br /></span>Données de démonstration</p>
        </div>
        <nav ref={nav} aria-label="Écrans" className="relative overflow-x-auto py-2 max-lg:order-last max-lg:w-full lg:-mr-3 lg:shrink-0 lg:overflow-visible lg:py-0">
          <ul className="flex gap-0.5 lg:flex-col">
            {NAV.filter((n) => management || !n.management).map((n) => (
              <li key={n.to} className="shrink-0"><NavLink to={n.to} end={n.to === '/'} className={({ isActive }) => cx(
                'flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium whitespace-nowrap max-lg:-outline-offset-4', isActive ? 'onglet-actif bg-(--fond-page) text-primary lg:rounded-r-none' : 'text-white hover:bg-white/12 lg:mr-3')}><Icon name={n.icon} />{n.label}</NavLink></li>
            ))}
          </ul>
        </nav>
        <div className="account text-ink lg:mt-auto lg:rounded-2xl lg:bg-white lg:p-3">
          <label className="block text-[13px] font-medium"><span className="mb-1.5 block max-lg:sr-only">Voir en tant que</span>
            <select className="field font-medium max-lg:w-auto" value={state.profile} onChange={(e) => {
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

      <div className="min-w-0 rounded-t-[28px] bg-(--fond-page) p-4 max-lg:min-h-[calc(100dvh-7rem)] sm:p-6 lg:my-2 lg:mr-2 lg:rounded-[28px] print:m-0 print:p-0">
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
          <Route path="/tarifs" element={<Management><Settings /></Management>} />
          <Route path="/planning" element={<Planning />} />
          <Route path="/inventaire" element={<Inventory />} />
          <Route path="*" element={<Panel><Empty title="Cette page n'existe pas"><Link className={buttonClass('primary')} to="/">Retour à l'accueil</Link></Empty></Panel>} />
        </Routes>
      </main>
      <footer className="pt-6 text-center lg:hidden print:hidden"><Button variant="quiet" onClick={() => setAsking(true)}>Réinitialiser la démo</Button></footer>
      </div>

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
