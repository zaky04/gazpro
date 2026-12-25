import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LockKeyhole, LogOut, Palette, Search, WifiOff, Wifi } from 'lucide-react';
import {
  IconAnalytics,
  IconCount,
  IconCustomers,
  IconHome,
  IconLedger,
  IconMore,
  IconPurchase,
  IconResults,
  IconRound,
  IconSale,
  IconSettings,
  IconStock,
  IconTeam,
  IconWarehouse,
  type NavIconProps,
} from './NavIcons';
import { LogoFull, LogoMark } from './Logo';
import { useCashBalance, useOnline, useSettings } from '../lib/hooks';
import { useAuth } from '../lib/auth-context';
import type { Permission } from '../lib/permissions';
import { formatLongDate, formatMoney } from '../lib/format';
import type { StoreLabels } from '../db/types';
import { cx } from '../lib/cx';
import { RoleBadge, initials } from './AuthGate';
import { UpdateBanner } from './UpdateBanner';
import { BackupReminder } from './DashboardNotices';
import { ErrorBoundary } from './ErrorBoundary';
import { ThemeModal } from './ThemePicker';
import { Modal } from './ui';
import { backClose } from '../lib/back-close';

function buildNav(labels: StoreLabels, simple: boolean): {
  to: string;
  label: string;
  short: string;
  icon: (props: NavIconProps) => ReactNode;
  permission: Permission;
  end?: boolean;
}[] {
  return [
    {
      to: '/',
      label: simple ? 'Accueil' : 'Tableau de bord',
      short: 'Accueil',
      icon: IconHome,
      permission: 'dashboard.view',
      end: true,
    },
    {
      to: '/vente',
      label: `Nouvelle ${labels.sale.toLowerCase()}`,
      short: labels.sale,
      icon: IconSale,
      permission: 'sale.create',
    },
    {
      to: '/livraisons',
      label: labels.deliveries,
      short: 'Tournée',
      icon: IconRound,
      permission: 'delivery.view',
    },
    {
      to: '/clients',
      label: simple ? labels.owedToMe : `${labels.customers} & ${labels.credit.toLowerCase()}`,
      short: labels.customers,
      icon: IconCustomers,
      permission: 'customer.view',
    },
    { to: '/stock', label: 'Stock', short: 'Stock', icon: IconStock, permission: 'stock.view' },
    {
      to: '/depots',
      label: `${labels.warehouses} & ${labels.transfers.toLowerCase()}`,
      short: labels.warehouses,
      icon: IconWarehouse,
      permission: 'stock.view',
    },
    {
      to: '/inventaire',
      label: labels.inventory,
      short: 'Comptage',
      icon: IconCount,
      permission: 'stock.adjust',
    },
    {
      to: '/achats',
      label: simple ? labels.simpleReceive : labels.purchase,
      short: simple ? labels.simpleReceive : labels.purchase,
      icon: IconPurchase,
      permission: 'purchase.manage',
    },
    {
      to: '/analyses',
      label: 'Analyses',
      short: 'Analyses',
      icon: IconAnalytics,
      permission: 'finance.view',
    },
    {
      to: '/resultats',
      label: 'Résultats',
      short: 'Résultats',
      icon: IconResults,
      permission: 'finance.view',
    },
    {
      to: '/comptabilite',
      label: 'Comptabilité',
      short: 'Compta',
      icon: IconLedger,
      permission: 'accounting.view',
    },
    {
      to: '/equipe',
      label: `Équipe & ${labels.commissions.toLowerCase()}`,
      short: 'Équipe',
      icon: IconTeam,
      permission: 'users.manage',
    },
    {
      to: '/parametres',
      label: 'Paramètres',
      short: 'Réglages',
      icon: IconSettings,
      permission: 'settings.view',
    },
  ];
}

export function Layout() {
  const settings = useSettings();
  const cash = useCashBalance();
  const online = useOnline();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, can, logout, lock, roleLabel } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [fullMenu, setFullMenu] = useState(false);

  // Ctrl + K (Cmd + K) : recherche générale.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      navigate('/recherche');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    setMenuOpen(false);
    setMoreOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    document.title = settings.storeName
      ? `${settings.storeName} · Gestion`
      : 'Gestion de magasin';
  }, [settings.storeName]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  const visibleNav = buildNav(settings.labels, settings.simpleMode).filter((item) => can(item.permission));
  const mobilePrimary = visibleNav.filter((item) => item.to !== '/parametres');
  // Mode simple : l'accueil et la vente seulement ; le reste passe dans « Menu ».
  // Le livreur, qui n'a pas d'accueil à tuiles, garde sa navigation.
  const simple = settings.simpleMode && can('dashboard.view');
  const primaryCount = simple ? 2 : 5;
  const mobileNav = mobilePrimary.slice(0, primaryCount);
  const mobileMore = mobilePrimary.slice(primaryCount);
  const mobileOverflow = [...mobileMore];
  const settingsNav = visibleNav.find((item) => item.to === '/parametres');
  if (settingsNav && !mobileOverflow.some((item) => item.to === '/parametres')) {
    mobileOverflow.push(settingsNav);
  }
  const showMore = mobileOverflow.length > 0;

  return (
    <div className="min-h-dvh bg-paper">
      {/* Barre latérale (PC) */}
      <aside className="tone-solid fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-brand-950 bg-brand-950 lg:flex">
        <div className="flex h-16 shrink-0 items-center border-b border-white/10 px-4">
          <LogoFull
            name={settings.storeName}
            subtitle={settings.labels.warehouse}
            tone="light"
          />
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-5 thin-scrollbar">
          <NavLink
            to="/recherche"
            className="mb-4 flex h-9 items-center gap-2.5 rounded-[4px] border border-white/15 px-2.5 text-[13px] font-medium text-white/70 hover:bg-white/[0.06] hover:text-white"
          >
            <Search className="size-4" /> Rechercher
          </NavLink>
          <p className="px-2.5 pb-2 text-[12px] font-semibold uppercase tracking-[0.18em] text-white/55">
            Navigation
          </p>
          <nav className="space-y-0.5">
            {(simple && !fullMenu ? visibleNav.slice(0, 2) : visibleNav).map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cx(
                      'relative flex h-9 items-center gap-2.5 rounded-[4px] px-2.5 text-[13px] font-medium transition-colors',
                      isActive
                        ? 'bg-white/[0.08] text-paper'
                        : 'text-white/60 hover:bg-white/[0.05] hover:text-white',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive ? (
                        <span className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-clay-400" />
                      ) : null}
                      <Icon
                        className={cx(
                          'size-4 shrink-0',
                          isActive ? 'text-clay-300' : 'text-white/35',
                        )}
                      />
                      {item.label}
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
          {simple ? (
            <button
              type="button"
              onClick={() => setFullMenu((open) => !open)}
              aria-expanded={fullMenu}
              className="mt-2 flex h-9 w-full items-center gap-2.5 rounded-[4px] px-2.5 text-[13px] font-medium text-white/60 hover:bg-white/[0.05] hover:text-white"
            >
              <IconMore className="size-4 text-white/35" />
              {fullMenu ? 'Réduire le menu' : 'Tout le menu'}
            </button>
          ) : null}
        </div>

        <div className="shrink-0 space-y-2.5 border-t border-white/10 p-3">
          {can('finance.view') ? (
            <div className="rounded-[4px] border border-white/10 bg-white/[0.04] px-3 py-2.5">
              <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-white/55">
                {settings.labels.cash}
              </p>
              <p className="figure mt-1 text-[18px] leading-none text-paper">{formatMoney(cash)}</p>
            </div>
          ) : null}

          <p className="flex items-center gap-1.5 px-1 text-[12px] text-white/55">
            {online ? (
              <Wifi className="size-3.5 text-white/35" />
            ) : (
              <WifiOff className="size-3.5 text-clay-400" />
            )}
            {online ? 'En ligne · données locales' : 'Mode hors ligne'}
          </p>

          {user ? (
            <div className="flex items-center gap-2 border-t border-white/10 pt-3 pointer-coarse:flex-wrap">
              <span className="grid size-8 shrink-0 place-items-center rounded-[4px] bg-white/10 text-[12px] font-semibold text-white/80">
                {initials(user.name)}
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-[12.5px] font-semibold text-paper/90">{user.name}</p>
                <p className="truncate text-[12px] text-white/55">{roleLabel}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2 pointer-coarse:w-full pointer-coarse:justify-end">
                <button
                  type="button"
                  onClick={() => setThemeOpen(true)}
                  className="grid size-7 shrink-0 place-items-center rounded-[4px] text-white/55 transition hover:bg-white/10 hover:text-paper"
                  title="Apparence"
                  aria-label="Apparence"
                >
                  <Palette className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={lock}
                  className="grid size-7 shrink-0 place-items-center rounded-[4px] text-white/55 transition hover:bg-white/10 hover:text-paper"
                  title="Verrouiller l’écran"
                  aria-label="Verrouiller l’écran"
                >
                  <LockKeyhole className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="grid size-7 shrink-0 place-items-center rounded-[4px] text-white/55 transition hover:bg-white/10 hover:text-paper"
                  title="Changer d’utilisateur"
                  aria-label="Changer d’utilisateur"
                >
                  <LogOut className="size-3.5" />
                </button>
              </div>
            </div>
          ) : null}

          <p className="px-1 text-[12px] uppercase tracking-[0.1em] text-white/55">
            Données locales · cet appareil
          </p>
        </div>
      </aside>

      {/* En-tête mobile */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-surface pt-[env(safe-area-inset-top)] lg:hidden">
        <div className="flex h-14 items-center gap-2.5 px-3">
          <LogoMark className="size-7 shrink-0" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate font-serif text-[16px] font-medium leading-none text-slate-900">
              {settings.storeName}
            </p>
            <p className="mt-1 truncate text-[12px] uppercase tracking-[0.1em] text-slate-500">
              {formatLongDate()}
            </p>
          </div>
          <NavLink
            to="/recherche"
            className="grid size-8 place-items-center rounded-[4px] text-slate-600 pointer-coarse:size-11"
            aria-label="Rechercher"
            title="Rechercher"
          >
            <Search className="size-[18px]" />
          </NavLink>
          <span
            className={cx('grid size-8 place-items-center', online ? 'text-slate-400' : 'text-clay-600')}
            title={online ? 'En ligne' : 'Hors ligne'}
          >
            {online ? <Wifi className="size-4" /> : <WifiOff className="size-4" />}
          </span>
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="grid size-8 place-items-center rounded-[4px] border border-slate-300 bg-surface text-[12px] font-semibold text-slate-700"
              aria-label="Mon compte"
              aria-expanded={menuOpen}
            >
              {user ? initials(user.name) : '?'}
            </button>
            {menuOpen && user ? (
              <div className="absolute right-0 top-full z-50 mt-2 w-56 rounded-[5px] border border-slate-200 bg-surface p-1.5 shadow-[0_16px_40px_-12px_rgba(30,37,45,0.3)]">
                <div className="border-b border-slate-100 px-2.5 pb-2.5 pt-1.5">
                  <p className="truncate text-[12.5px] font-semibold text-slate-800">{user.name}</p>
                  <RoleBadge role={user.role} label={roleLabel} className="mt-1" />
                </div>
                {can('settings.view') ? (
                  <NavLink
                    to="/parametres"
                    className="mt-1 flex items-center gap-2 rounded-[3px] px-2.5 py-2 text-[12px] font-medium text-slate-600 hover:bg-slate-100"
                  >
                    <IconSettings className="size-4" /> Paramètres
                  </NavLink>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setThemeOpen(true);
                  }}
                  className="mt-0.5 flex w-full items-center gap-2 rounded-[3px] px-2.5 py-2 text-left text-[12px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Palette className="size-4" /> Apparence
                </button>
                <button
                  type="button"
                  onClick={lock}
                  className="mt-0.5 flex w-full items-center gap-2 rounded-[3px] px-2.5 py-2 text-left text-[12px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  <LockKeyhole className="size-4" /> Verrouiller l’écran
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="mt-0.5 flex w-full items-center gap-2 rounded-[3px] px-2.5 py-2 text-left text-[12px] font-medium text-red-600 hover:bg-red-50"
                >
                  <LogOut className="size-4" /> Changer d’utilisateur
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* Contenu */}
      <main className="pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-60">
        <div className="mx-auto w-full max-w-[1400px] px-4 py-5 sm:px-5 lg:px-7 lg:py-7">
          <UpdateBanner />
          {/* L'accueil et le tableau de bord affichent déjà leur propre rappel. */}
          {!['/', '/tableau', '/demarrage'].includes(location.pathname) && !(simple && ['/vente', '/encaisser', '/recevoir', '/fermer'].includes(location.pathname)) ? (
            <BackupReminder onlyUrgent />
          ) : null}
          <Suspense
            fallback={
              <div className="grid min-h-[55vh] place-items-center">
                <div className="flex flex-col items-center gap-3 text-slate-400">
                  <span
                    className="size-6 animate-spin rounded-full border-2 border-slate-200 border-t-brand-600"
                    aria-hidden
                  />
                  <span className="text-[12px] font-medium">Chargement…</span>
                </div>
              </div>
            }
          >
            <ErrorBoundary scope="page" resetKey={location.pathname}>
              <Outlet />
            </ErrorBoundary>
          </Suspense>
        </div>
      </main>

      {/* Navigation mobile */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="relative mx-auto flex max-w-md items-stretch justify-around px-1">
          {mobileNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cx(
                    'relative flex flex-1 flex-col items-center gap-1 pb-2 pt-2.5 text-[12px] font-medium transition-colors',
                    isActive ? 'text-brand-800' : 'text-slate-500',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span className="absolute top-0 h-[2px] w-8 rounded-full bg-clay-500" />
                    ) : null}
                    <Icon className="size-[18px]" />
                    {item.short}
                  </>
                )}
              </NavLink>
            );
          })}

          {showMore ? (
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              className={cx(
                'relative flex flex-1 flex-col items-center gap-1 pb-2 pt-2.5 text-[12px] font-medium transition-colors',
                mobileOverflow.some((item) => item.to === location.pathname) ? 'text-brand-800' : 'text-slate-500',
              )}
            >
              <IconMore className="size-[20px]" />
              {simple ? 'Menu' : 'Plus'}
            </button>
          ) : null}
        </div>
      </nav>
      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="Menu" autoFocusField={false}>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {mobileOverflow.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={(event) => {
                  // Ctrl, Cmd ou Maj : le navigateur ouvre un autre onglet ou une autre fenêtre.
                  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                  event.preventDefault();
                  // La page choisie prend la place de la fenêtre dans l'historique. Déjà affichée :
                  // on ferme seulement, pour ne pas l'y mettre deux fois.
                  if (item.to !== location.pathname) navigate(item.to, { replace: backClose().onGuard() });
                  setMoreOpen(false);
                }}
                className={({ isActive }) =>
                  cx(
                    'flex min-h-[76px] flex-col items-center justify-center gap-2 rounded-md border px-1.5 py-3 text-center text-[12.5px] font-medium leading-tight [overflow-wrap:anywhere]',
                    isActive ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-200 text-slate-700',
                  )
                }
              >
                <Icon className="size-6 text-brand-700" />
                {item.label}
              </NavLink>
            );
          })}
        </div>
      </Modal>
      <ThemeModal open={themeOpen} onClose={() => setThemeOpen(false)} />
    </div>
  );
}
