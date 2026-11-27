import { lazy, Suspense } from 'react';
import { useStore, StoreProvider } from '@/lib/store';
import { useRoute } from '@/lib/nav';
import { sumQty } from '@/lib/data';
import { SidebarProvider } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/app-sidebar';
import { TabBar } from '@/components/tab-bar';
import { PullToRefresh } from '@/components/pull-to-refresh';
import { DashboardPage } from '@/pages/dashboard';
import { OrdersPage, NewOrderPage } from '@/pages/orders';
import { BulkUploadPage } from '@/pages/bulk-upload';
import { RoutesPage } from '@/pages/routes';
import { CostsPage } from '@/pages/costs';
import { ProductsPage, ProductPage } from '@/pages/products';
import { LocationPage, InventoryHistoryPage } from '@/pages/locations';
import { RecipesPage, RecipePage, IngredientsPage } from '@/pages/recipes';
import { SettingsPage, PartnersPage, AddressesPage, RecalcPage, HistoryPage, PeriodPage, StockAlertsPage } from '@/pages/settings';
import { Splash } from '@/components/splash';

// The reports carry their own fonts, photos and video, so they load only when opened.
const ReportsPage = lazy(() => import('@/pages/reports').then(m => ({ default: m.ReportsPage })));
const ReportPlayer = lazy(() => import('@/pages/reports').then(m => ({ default: m.ReportPlayer })));

function Screens({ route }) {
  const [tab, sub, id, ...rest] = route.split('/');
  switch (tab) {
    case 'orders':
      if (sub === 'new') return <NewOrderPage />;
      if (sub === 'bulk') return <BulkUploadPage />;
      if (sub === 'routes') return <RoutesPage />;
      return <OrdersPage />;
    case 'costs': return <CostsPage sub={sub} />;
    case 'reports':
      if (sub === 'all') return <ReportPlayer key="all" kind="all" />;
      if (sub === 'month' && id) return <ReportPlayer key={id} kind="month" month={id} />;
      // One point of sale: reports/place/<id> (its covers), …/all, …/month/<YYYY-MM>
      if (sub === 'place' && id) {
        if (rest[0] === 'all') return <ReportPlayer key={`place-${id}-all`} kind="place" place={id} />;
        if (rest[0] === 'month' && rest[1]) return <ReportPlayer key={`place-${id}-${rest[1]}`} kind="place" place={id} month={rest[1]} />;
        return <ReportsPage key={`place-${id}`} placeId={id} />;
      }
      return <ReportsPage />;
    case 'products':
      if (sub === 'locations' && id) return <LocationPage id={id} />;
      if (sub === 'history') return <InventoryHistoryPage />;
      if (sub === 'recipes') return id ? <RecipePage id={id} /> : <RecipesPage />;
      if (sub === 'ingredients') return <IngredientsPage />;
      return sub ? <ProductPage id={sub} /> : <ProductsPage />;
    case 'settings':
      if (sub === 'partners') return <PartnersPage />;
      if (sub === 'addresses') return <AddressesPage />;
      if (sub === 'alerts') return <StockAlertsPage />;
      if (sub === 'inventory') return <RecalcPage />;
      if (sub === 'history') return id ? <PeriodPage id={id} /> : <HistoryPage />;
      return <SettingsPage />;
    default: return <DashboardPage />;
  }
}

function Shell() {
  const route = useRoute();
  const { loading, stock } = useStore();
  // Reportes opens from Inicio (a point of sale's from Productos), so that tab stays lit.
  const tab = route.startsWith('reports/place') ? 'products' : route.startsWith('reports') ? 'dashboard' : route.split('/')[0];

  if (loading) {
    return <Splash />;
  }

  return (
    <SidebarProvider className="min-h-svh">
      <div className="sticky top-0 hidden h-svh shrink-0 md:block">
        <AppSidebar tab={tab} route={route} totalStock={sumQty(stock)} />
      </div>
      <div className="min-w-0 flex-1 pb-[calc(7.5rem+env(safe-area-inset-bottom))] md:pb-12">
        <Suspense fallback={null}><Screens route={route} /></Suspense>
      </div>
      <TabBar tab={tab} />
      <PullToRefresh />
    </SidebarProvider>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
