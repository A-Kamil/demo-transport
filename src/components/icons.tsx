/** Icônes du menu : trait simple, même dessin que la direction artistique. Toujours à côté d'un mot, sauf les flèches au téléphone (le mot reste lu par les lecteurs d'écran). */
const PATHS = {
  overview: <path d="M3 15.500V9M9 15.500v-13M15 15.500V6" strokeWidth="3" />,
  entry: <path d="M3 15h3l8.500-8.500-3-3L3 12zM10 5l3 3" />,
  daily: <><rect x="3" y="3.500" width="12" height="12.500" rx="3" /><path d="M7 2h4v3H7zM6.300 10.500l2 2 3.500-4" /></>,
  invoices: <path d="M4 2.500h7l3 3v10H4zM7 8.500h4M7 11.800h4" />,
  payroll: <><rect x="2" y="4.500" width="14" height="9" rx="2" /><circle cx="9" cy="9" r="2" /><path d="M4.800 9h.01M13.200 9h.01" /></>,
  settings: <><path d="M2.500 5.500h13M2.500 12.500h13" /><circle cx="6" cy="5.500" r="1.800" fill="currentColor" /><circle cx="12" cy="12.500" r="1.800" fill="currentColor" /></>,
  planning: <><rect x="2.500" y="3.500" width="13" height="12" rx="3" /><path d="M2.500 7.500h13M6 2v3M12 2v3" /></>,
  more: <path d="M4 9h.01M9 9h.01M14 9h.01" strokeWidth="3" />,
  previous: <path d="m11 3.500-5.500 5.500 5.500 5.500" />,
  next: <path d="m7 3.500 5.500 5.500-5.500 5.500" />,
  inventory: <path d="M2.500 5.500 9 2.500l6.500 3v7L9 15.500l-6.500-3zM2.500 5.500 9 8.500l6.500-3M9 8.500v7" />,
};
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg className="shrink-0" width={size} height={size} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>;
}
