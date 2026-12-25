import { lazy, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ToastProvider } from './components/Toast';
import { DialogProvider } from './components/Dialog';
import { AuthGate } from './components/AuthGate';
import { AuthProvider, useAuth } from './lib/auth-context';
import type { Permission } from './lib/permissions';
import { useLiveQuery } from 'dexie-react-hooks';
import { getSettings } from './db/db';

/**
 * Les pages sont chargées à la demande : le premier écran reste léger et
 * chaque module (vente, comptabilité…) est téléchargé à la première visite.
 * Le service worker précache ensuite tous les chunks pour l'usage hors ligne.
 */
const DashboardPage = lazy(() =>
  import('./pages/Dashboard').then((m) => ({ default: m.DashboardPage })),
);
const ResultsPage = lazy(() =>
  import('./pages/Results').then((m) => ({ default: m.ResultsPage })),
);
const SalePage = lazy(() => import('./pages/Sale').then((m) => ({ default: m.SalePage })));
const DeliveriesPage = lazy(() =>
  import('./pages/Deliveries').then((m) => ({ default: m.DeliveriesPage })),
);
const StockPage = lazy(() => import('./pages/Stock').then((m) => ({ default: m.StockPage })));
const InventoryPage = lazy(() =>
  import('./pages/Inventory').then((m) => ({ default: m.InventoryPage })),
);
const WarehousesPage = lazy(() =>
  import('./pages/Warehouses').then((m) => ({ default: m.WarehousesPage })),
);
const PurchasesPage = lazy(() =>
  import('./pages/Purchases').then((m) => ({ default: m.PurchasesPage })),
);
const AnalyticsPage = lazy(() =>
  import('./pages/Analytics').then((m) => ({ default: m.AnalyticsPage })),
);
const AccountingPage = lazy(() =>
  import('./pages/Accounting').then((m) => ({ default: m.AccountingPage })),
);
const CustomersPage = lazy(() =>
  import('./pages/Customers').then((m) => ({ default: m.CustomersPage })),
);
const TeamPage = lazy(() => import('./pages/Team').then((m) => ({ default: m.TeamPage })));
const SettingsPage = lazy(() =>
  import('./pages/Settings').then((m) => ({ default: m.SettingsPage })),
);
const SearchPage = lazy(() => import('./pages/Search').then((m) => ({ default: m.SearchPage })));
const SetupPage = lazy(() => import('./pages/Setup').then((m) => ({ default: m.SetupPage })));
const SimpleHomePage = lazy(() =>
  import('./pages/simple/SimpleHome').then((m) => ({ default: m.SimpleHomePage })),
);
const SimpleCollectPage = lazy(() =>
  import('./pages/simple/SimpleCollect').then((m) => ({ default: m.SimpleCollectPage })),
);
const SimpleReceivePage = lazy(() =>
  import('./pages/simple/SimpleReceive').then((m) => ({ default: m.SimpleReceivePage })),
);
const SimpleClosePage = lazy(() =>
  import('./pages/simple/SimpleClose').then((m) => ({ default: m.SimpleClosePage })),
);

function RequirePermission({
  permission,
  children,
}: {
  permission: Permission;
  children: ReactNode;
}) {
  const { can } = useAuth();
  if (!can(permission)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

/** Le livreur n’a pas accès au tableau de bord : il ouvre directement sa tournée. */
function HomePage() {
  const { can } = useAuth();
  // Tant que les réglages ne sont pas lus, rien : pas de tableau de bord qui clignote avant les tuiles.
  const settings = useLiveQuery(() => getSettings(), []);
  if (!settings) return null;
  if (!can('dashboard.view')) {
    if (can('delivery.view')) return <Navigate to="/livraisons" replace />;
    return (
      <p className="p-6 text-center text-[14px] text-slate-600">
        Votre compte n’a pas d’écran d’accueil. Choisissez une rubrique dans le menu ou demandez au
        responsable de revoir vos droits.
      </p>
    );
  }
  return settings.simpleMode ? <SimpleHomePage /> : <DashboardPage />;
}

export function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <ToastProvider>
          <DialogProvider>
          <AuthGate>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<HomePage />} />
                {/* Chaque résultat est filtré selon les droits de la session. */}
                <Route path="recherche" element={<SearchPage />} />
                <Route
                  path="tableau"
                  element={
                    <RequirePermission permission="dashboard.view">
                      <DashboardPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="demarrage"
                  element={
                    <RequirePermission permission="catalog.manage">
                      <SetupPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="encaisser"
                  element={
                    <RequirePermission permission="credit.use">
                      <SimpleCollectPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="recevoir"
                  element={
                    <RequirePermission permission="purchase.manage">
                      <SimpleReceivePage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="fermer"
                  element={
                    <RequirePermission permission="cash.manage">
                      <SimpleClosePage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="vente"
                  element={
                    <RequirePermission permission="sale.create">
                      <SalePage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="livraisons"
                  element={
                    <RequirePermission permission="delivery.view">
                      <DeliveriesPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="stock"
                  element={
                    <RequirePermission permission="stock.view">
                      <StockPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="inventaire"
                  element={
                    <RequirePermission permission="stock.adjust">
                      <InventoryPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="depots"
                  element={
                    <RequirePermission permission="stock.view">
                      <WarehousesPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="achats"
                  element={
                    <RequirePermission permission="purchase.manage">
                      <PurchasesPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="clients"
                  element={
                    <RequirePermission permission="customer.view">
                      <CustomersPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="analyses"
                  element={
                    <RequirePermission permission="finance.view">
                      <AnalyticsPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="resultats"
                  element={
                    <RequirePermission permission="finance.view">
                      <ResultsPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="comptabilite"
                  element={
                    <RequirePermission permission="accounting.view">
                      <AccountingPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="equipe"
                  element={
                    <RequirePermission permission="users.manage">
                      <TeamPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="parametres"
                  element={
                    <RequirePermission permission="settings.view">
                      <SettingsPage />
                    </RequirePermission>
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </AuthGate>
          </DialogProvider>
        </ToastProvider>
      </HashRouter>
    </AuthProvider>
  );
}
