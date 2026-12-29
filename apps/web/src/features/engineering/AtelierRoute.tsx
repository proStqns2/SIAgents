import { lazy, Suspense } from 'react';

const Atelier = lazy(() => import('./Atelier').then((module) => ({ default: module.Atelier })));

export function AtelierRoute() {
  return <Suspense fallback={<div className="viewport-loading">Chargement de l’atelier…</div>}><Atelier /></Suspense>;
}
