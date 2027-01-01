# CADAM · application principale

CADAM / Adam.new est la route principale `/` de `apps/web` (`src/cadam-main.tsx` → `src/main.tsx`). Le routeur historique reste actif pour les routes MechAgent, Doom et d’ingénierie ; l’ancien Hub est accessible sur `/hub`. La route CADAM ne monte pas le provider d’authentification, tandis que les routes historiques chargent celui-ci à la demande.

## Chaîne de génération

1. L’utilisateur décrit un objet dans le panneau de prompt.
2. `POST /api/cadam/generate` appelle le prompt paramétrique dérivé de CADAM et le contrat `build_parametric_model` (`title`, `version`, `code`).
3. Le serveur valide la réponse avec Zod et retourne un artifact OpenSCAD brut, sans Markdown.
4. Le client applique l’artifact, compile OpenSCAD dans un Web Worker WASM, convertit le STL en géométrie Three.js et affiche l’aperçu.
5. Les paramètres Customizer, le code modifiable, les matériaux, les métriques et les exports STL binaire, SCAD et DXF sont disponibles dans les panneaux de droite.

La session CADAM est locale : elle ne demande pas de connexion Supabase, de compte ou de facturation. Les clés IA restent exclusivement côté serveur. Le code dérivé de Adam-CAD/CADAM est distribué sous GPLv3 ; la licence est conservée dans `apps/web/src/cadam/LICENSE`.

## Configuration serveur

Copier `.env.example` vers `.env` pour le développement local. Au moins un provider doit être configuré pour qu’un prompt puisse être généré :

| Provider | Variables serveur |
| --- | --- |
| Google Gemini | `GEMINI_API_KEY` ou `GOOGLE_API_KEY`, plus `GEMINI_MODEL` |
| OpenRouter | `OPENROUTER_API_KEY`, plus `OPENROUTER_MODEL` |
| Anthropic | `ANTHROPIC_API_KEY`, plus `ANTHROPIC_MODEL` |
| Arena AI | `ARENA_API_KEY` ou l’alias historique `Arena_API` ; `ARENA_MODEL` facultatif |

`provider=auto` essaie OpenRouter, Gemini, Arena puis Anthropic, uniquement après une erreur du provider précédent. Le sélecteur permet aussi de choisir un provider précis. Aucun secret n’est écrit dans le bundle Vite ou dans une URL.

## API

La requête utilise le contrat MechAgent existant (prompt, historique, image de référence facultative, code courant, paramètres et erreurs de réparation). La réponse CADAM est :

```json
{
  "artifact": { "title": "Équerre", "version": "v1", "code": "cube([20, 20, 5]); // CADAM" },
  "message": "Proposition OpenSCAD générée.",
  "providerUsed": "openrouter",
  "modelUsed": "provider/model"
}
```

La réponse strictement validée contient uniquement `artifact`, `message`, `providerUsed` et `modelUsed`.

Pour Vercel, `vercel.json` réécrit `/api/cadam/generate` vers le handler partagé `/api/ai/health?provider=cadam`, sans ajouter une treizième fonction serverless. Le routeur Fastify local expose le même chemin.

## Validation

```bash
pnpm --filter=@nexus-cad/unified-kernel build
pnpm --filter=@nexus-cad/web typecheck
pnpm --filter=@nexus-cad/web test
pnpm --filter=@nexus-cad/web build
pnpm --filter=@nexus-cad/api typecheck
pnpm --filter=@nexus-cad/api test
pnpm typecheck:serverless
```

Les tests utilisent des réponses providers mockées. Un appel réel avec les clés de l’utilisateur reste nécessaire pour valider la facturation, les quotas et la qualité géométrique des modèles générés. Une compilation OpenSCAD ne certifie pas l’imprimabilité, les tolérances ou la résistance mécanique.
