# Déploiement et rollback

## Vercel

- `vercel.json` fixe `pnpm install --frozen-lockfile`, `pnpm build` et `apps/web/dist` comme sortie.
- Région préférée : `cdg1`, avec `fra1` en alternative documentée.
- Les fonctions IA ont `maxDuration: 60` et `memory: 1024` dans la configuration.
- Les variables IA, Supabase et GPU restent côté serveur.
- Les en-têtes CSP, HSTS, nosniff, anti-framing, Referrer-Policy, Permissions-Policy et noindex des previews sont configurés.
- La configuration JSON est présente, mais son validation par une build Vercel réelle n’a pas été faite.

## Services hors Vercel

- `services/python-science` : FastAPI + PyVista + OpenSCAD natif, à déployer sur une plateforme GPU externalisée via `GPU_WORKER_URL` et authentifié par `GPU_WORKER_TOKEN`.
- Supabase : PostgreSQL, RLS et Storage, non configurés pour ce dépôt à ce stade.
- Cloudflare Worker : collaboration Yjs, non implémenté — **bientôt**.

## Canari et rollback

`/api/version` expose le SHA, la branche, la date et l’environnement. Les valeurs inconnues sont marquées `Non vérifié`, jamais inventées. Le pied de page affiche le même identifiant de build.

Un redémarrage local a validé `GET /api/version` en HTTP 200, directement sur Fastify et via le proxy Vite. Un canari en mode production local a retourné le SHA Git `46593bb7e4fb795d2da9f8523a3080a10ee0e248` avec `env:"production"`. Les 35 parcours Playwright aux cinq largeurs ont également été exécutés sur le bundle de production local avec un Chromium temporaire. Cela ne constitue pas une preuve de déploiement Vercel.

Le projet Vercel `siagents`, lié à `proStqns2/SIAgents`, a été identifié. Son déploiement initial sur le commit de base échoue car le projet était configuré en Next.js alors que le dépôt utilise Vite. La mise à jour des paramètres via le connecteur a été refusée (`409`) ; le build sera tenté avec les settings du commit et `vercel.json`. Aucun déploiement ou rollback n’est encore revendiqué. Le test chronométré du rollback en moins de deux minutes reste **Non vérifié**.

## Ce qui ne marche pas encore

- Build et canari Vercel de production : **Non vérifié**.
- En-têtes CSP/HSTS effectifs sur le domaine de production : **Non vérifié**.
- Rollback en moins de deux minutes : **Non vérifié**.
- Services Python/GPU, Supabase et collaboration : **bientôt** / non configurés.
