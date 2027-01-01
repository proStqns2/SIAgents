import type { DoomDomain } from '@nexus-cad/unified-kernel';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRoute, createRoute, createRouter, Outlet, RouterProvider, useLocation } from '@tanstack/react-router';
import { lazy, StrictMode, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { AtelierRoute } from './features/engineering/AtelierRoute';
import { THEME_NAMES, useUiStore } from './store/ui-store';
import { parseDoomAgentDomain } from './features/robotics/doom-agent-catalog';
import './lib/sync';
import './styles.css';

// CADAM at `/` deliberately has no account provider. Historical routes load
// the existing auth provider only when they are actually visited.
const AuthProvider = lazy(() => import('./lib/auth').then((module) => ({ default: module.AuthProvider })));
const CadApp = lazy(() => import('./App').then((module) => ({ default: module.App })));
const Hub = lazy(() => import('./features/hub/Hub').then((module) => ({ default: module.Hub })));
const MechAgent = lazy(() => import('./features/mech-agent/MechAgentPage').then((module) => ({ default: module.MechAgentPage })));
const Workflow = lazy(() => import('./features/workflow/Workflow').then((module) => ({ default: module.Workflow })));
const Engines = lazy(() => import('./features/engines/Engines').then((module) => ({ default: module.Engines })));
const Blender = lazy(() => import('./features/engines/Blender').then((module) => ({ default: module.Blender })));
const Godot = lazy(() => import('./features/engines/Godot').then((module) => ({ default: module.Godot })));
const Unreal = lazy(() => import('./features/engines/Unreal').then((module) => ({ default: module.Unreal })));
const RobotBuilder = lazy(() => import('./features/robot-builder/RobotBuilder').then((module) => ({ default: module.RobotBuilder })));
const RoboticsIntro = lazy(() => import('./features/robotics/RoboticsIntro').then((module) => ({ default: module.RoboticsIntro })));
const DoomAgent = lazy(() => import('./features/robotics/DoomAgentPage').then((module) => ({ default: module.DoomAgentPage })));
const MechanicsLab = lazy(() => import('./labs/mechanics/MechanicsLab').then((module) => ({ default: module.MechanicsLab })));
const AuthPage = lazy(() => import('./features/account/AuthPage').then((module) => ({ default: module.AuthPage })));
const SettingsPage = lazy(() => import('./features/account/SettingsPage').then((module) => ({ default: module.SettingsPage })));

function CadAppRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement de l’atelier CAO…</div>}><CadApp /></Suspense>;
}
function HubRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement du Hub…</div>}><Hub /></Suspense>;
}
function CadamRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement de CADAM…</div>}><MechAgent cadam /></Suspense>;
}
function MechAgentRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement de MechAgent…</div>}><MechAgent /></Suspense>;
}
function WorkflowRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement du Workflow…</div>}><Workflow /></Suspense>;
}
function EnginesRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement des moteurs…</div>}><Engines /></Suspense>;
}
function BlenderRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement de l’atelier Blender…</div>}><Blender /></Suspense>;
}
function GodotRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement de l’atelier Godot…</div>}><Godot /></Suspense>;
}
function UnrealRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement de l’atelier Unreal…</div>}><Unreal /></Suspense>;
}
function RobotBuilderRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement de l’atelier Robot…</div>}><RobotBuilder /></Suspense>;
}
function RoboticsIntroRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement de Doom Solutions…</div>}><RoboticsIntro /></Suspense>;
}
function DoomAgentRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement de Doom Agent…</div>}><DoomAgent /></Suspense>;
}
function MechanicsLabRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement du laboratoire de mécanique…</div>}><MechanicsLab /></Suspense>;
}
function AuthRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement de la connexion…</div>}><AuthPage /></Suspense>;
}
function SettingsRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement des Paramètres…</div>}><SettingsPage /></Suspense>;
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});

function RootLayout() {
  const theme = useUiStore((state) => state.theme);
  const location = useLocation();
  const isCadam = location.pathname === '/';
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.remove(...THEME_NAMES.map((name) => `theme-${name}`));
    document.documentElement.classList.add(`theme-${theme}`);
  }, [theme]);
  return (
    <QueryClientProvider client={queryClient}>
      {isCadam ? <Outlet /> : (
        <Suspense fallback={<div className="viewport-loading">Chargement du compte…</div>}>
          <AuthProvider><Outlet /></AuthProvider>
        </Suspense>
      )}
    </QueryClientProvider>
  );
}

const rootRoute = createRootRoute({ component: RootLayout });
const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: CadamRoute });
const hubRoute = createRoute({ getParentRoute: () => rootRoute, path: '/hub', component: HubRoute });
const mechAgentRoute = createRoute({ getParentRoute: () => rootRoute, path: '/mech-agent', component: MechAgentRoute });
const cad2dRoute = createRoute({ getParentRoute: () => rootRoute, path: '/studio/cad-2d', component: CadAppRoute });
const atelierRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/studio/engineering',
  component: AtelierRoute,
  validateSearch: (search: Record<string, unknown>): { domain?: string } => ({
    domain: typeof search.domain === 'string' ? search.domain : undefined,
  }),
});
const robotBuilderRoute = createRoute({ getParentRoute: () => rootRoute, path: '/studio/robot-builder', component: RobotBuilderRoute });
const roboticsIntroRoute = createRoute({ getParentRoute: () => rootRoute, path: '/robotics', component: RoboticsIntroRoute });
const doomSolutionsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/doom-solutions', component: RoboticsIntroRoute });
const doomAgentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/doom-solutions/doom-agent',
  component: DoomAgentRoute,
  validateSearch: (search: Record<string, unknown>): { domain?: DoomDomain } => ({
    domain: parseDoomAgentDomain(search.domain),
  }),
});
const mechanicsLabRoute = createRoute({ getParentRoute: () => rootRoute, path: '/studio/mechanics-lab', component: MechanicsLabRoute });
const authRoute = createRoute({ getParentRoute: () => rootRoute, path: '/auth', component: AuthRoute });
const settingsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/settings', component: SettingsRoute });
const workflowRoute = createRoute({ getParentRoute: () => rootRoute, path: '/workflow', component: WorkflowRoute });
const enginesRoute = createRoute({ getParentRoute: () => rootRoute, path: '/engines', component: EnginesRoute });
const blenderRoute = createRoute({ getParentRoute: () => rootRoute, path: '/engines/blender', component: BlenderRoute });
const godotRoute = createRoute({ getParentRoute: () => rootRoute, path: '/engines/godot', component: GodotRoute });
const unrealRoute = createRoute({ getParentRoute: () => rootRoute, path: '/engines/unreal', component: UnrealRoute });
const routeTree = rootRoute.addChildren([indexRoute, hubRoute, mechAgentRoute, cad2dRoute, atelierRoute, robotBuilderRoute, roboticsIntroRoute, doomSolutionsRoute, doomAgentRoute, mechanicsLabRoute, authRoute, settingsRoute, workflowRoute, enginesRoute, blenderRoute, godotRoute, unrealRoute]);
const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register { router: typeof router }
}

const root = document.getElementById('root');
if (!root) throw new Error('Racine HTML introuvable');

createRoot(root).render(<StrictMode><RouterProvider router={router} /></StrictMode>);
