# ADR 0007 — Jobs CAO locaux, SSE et aperçus compilés

## Décision

Le pipeline de génération CAD est implémenté dans le service Fastify local. Il accepte une requête Zod, produit une IR déterministe ou un blueprint IA, compile le source JSCAD dans le worker isolé, calcule les métriques et exporte STL, GLB, JSCAD, SVG et PNG. Le cache est local, LRU et indexé par SHA-256 canonique du prompt, du domaine, de l’IR, du moteur et de sa version.

La file est explicitement `memory-local` avec `persistent: false`. Les états, les abonnements SSE et les artefacts disparaissent avec le processus. Ils ne sont ni Redis/BullMQ, ni Supabase, ni une file serverless.

## Routes locales

- `POST /api/jobs/generate` retourne `202` et les URLs de statut/SSE.
- `GET /api/jobs/:id` retourne l’état terminal ou courant.
- `GET /api/jobs/:id/stream` émet les événements `status` et `result`.
- `GET /api/jobs/:id/artifacts/:format` vérifie le SHA-256 avant de retourner les octets.

L’atelier affiche le GLB réellement compilé dans `GlbViewport`, avec le PNG du même maillage en repli WebGL. La proposition reste en HITL : accepter, rejeter ou inspecter le JSON avant de modifier le document actif.

## Limite Vercel explicite

Il n’existe actuellement **pas d’handler serverless `/api/jobs*`**. Une fonction Vercel ne peut pas conserver la file mémoire, ses abonnements SSE et ses artefacts entre invocations de manière fiable. Les routes jobs ne sont donc pas annoncées comme disponibles sur Vercel et aucun déploiement des jobs n’est revendiqué. Le support serverless demandera une file externe persistante et un stockage d’artefacts explicite.

Les migrations Supabase et le microservice Python ne sont pas appliqués par cette ADR. Le provider IA réel n’est pas validé par les smokes déterministes.

## Validation locale

Les smokes ont vérifié un boîtier aluminium `120 × 80 × 40 mm` avec quatre trous M4 : compilation GLB valide, métriques manifold, exports non vides, SSE `status` puis `result`, et second job avec `cacheHit: true`. Les tests CAD et unified-kernel restent verts ; les résultats Web/API complets sont consignés dans le compte rendu de session.
