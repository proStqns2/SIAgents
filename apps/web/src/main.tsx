import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router';
import { lazy, StrictMode, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AtelierRoute } from './features/engineering/AtelierRoute';
import { useUiStore } from './store/ui-store';
import './lib/sync';
import './styles.css';

const Hub = lazy(() => import('./features/hub/Hub').then((module) => ({ default: module.Hub })));
const Workflow = lazy(() => import('./features/workflow/Workflow').then((module) => ({ default: module.Workflow })));

function HubRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement du Hub…</div>}><Hub /></Suspense>;
}

function WorkflowRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement du Workflow…</div>}><Workflow /></Suspense>;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
  },
});

function RootLayout() {
  const theme = useUiStore((state) => state.theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.remove('theme-dark', 'theme-blueprint');
    document.documentElement.classList.add(`theme-${theme}`);
  }, [theme]);
  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
    </QueryClientProvider>
  );
}

const rootRoute = createRootRoute({ component: RootLayout });
const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: HubRoute });
const cad2dRoute = createRoute({ getParentRoute: () => rootRoute, path: '/studio/cad-2d', component: App });
const atelierRoute = createRoute({ getParentRoute: () => rootRoute, path: '/studio/engineering', component: AtelierRoute });
const workflowRoute = createRoute({ getParentRoute: () => rootRoute, path: '/workflow', component: WorkflowRoute });
const routeTree = rootRoute.addChildren([indexRoute, cad2dRoute, atelierRoute, workflowRoute]);
const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register { router: typeof router }
}

const root = document.getElementById('root');
if (!root) throw new Error('Racine HTML introuvable');

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
