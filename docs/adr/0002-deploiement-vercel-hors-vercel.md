# ADR 0002 — Vercel pour le web, services scientifiques externalisés

## Contexte

Le CSP, les workers WASM et les conversions natives ne doivent pas alourdir le déploiement Vercel.

## Décision

Vercel héberge le frontend et les routes serverless légères. Le service Python scientifique et les workers GPU restent externalisés via `GPU_WORKER_URL` et `GPU_WORKER_TOKEN`.

## Conséquences

- Aucun secret dans `vercel.json` ou dans le bundle client.
- Les en-têtes de sécurité sont appliqués à toutes les routes.
- Le rollback et les métriques réelles doivent être testés avant de clôturer le Lot 6.
