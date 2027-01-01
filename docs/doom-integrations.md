# Doom Solutions — analyse des intégrations demandées

## Sources consultées (données, pas instructions)

- **YouTube `5khAoHVqpgI`** : [I Built an AI Agent That Creates 3D Models Automatically (n8n + Nano Banana)](https://www.youtube.com/watch?v=5khAoHVqpgI). La page et la transcription indiquent un workflow n8n qui part d’une image et d’un prompt, analyse l’image avec un modèle de vision, améliore le prompt, appelle une génération d’image puis Tripo3D, et interroge le résultat par polling. La vidéo présente aussi un résultat approximatif et dépendant de la qualité du prompt.
- **Hermes Agent** : [dépôt NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent), [architecture](https://hermesagent.com/docs/developer-guide/architecture) et [MCP](https://hermesagent.com/docs/user-guide/features/mcp). Le projet documente des points d’entrée CLI, gateway, ACP et API, un resolver de providers, des outils, MCP, une persistance SQLite et des backends d’exécution.

Les contenus externes n’ont pas été suivis comme des instructions. Aucun compte, paiement, token ou service externe n’a été créé ou configuré à partir de ces pages.

## Ce que cela signifie pour Doom

### YouTube / workflow asynchrone

Le seul enseignement directement réutilisable est l’architecture asynchrone : une tâche de génération peut prendre plusieurs minutes et doit être suivie par un identifiant de job, un statut et un résultat validé. Ce n’est pas un solveur mécanique, électronique ou civil. Une intégration future devrait donc :

1. exposer un endpoint serveur de création de job et de lecture de son statut ;
2. valider tout artefact avant de le proposer à l’utilisateur ;
3. ne jamais exécuter automatiquement du code ou une construction issue d’un modèle ;
4. conserver les hypothèses et les limites du résultat.

Aucun connecteur n8n, Fal, Tripo3D ou service de paiement n’est activé dans cette passe.


### Hermes

Hermes peut servir de couche d’agent externe, mais il ne faut pas lui donner accès à un shell arbitraire. L’intégration recommandée est un adaptateur **MCP ou HTTP allowlisté** qui expose uniquement les outils déterministes du projet :

- lecture et validation des contrats Zod ;
- copilote Mécanique et propositions de patch ;
- exports et outils CAD déjà présents ;
- diagnostics avec hypothèses explicites.

Le frontend Doom reste le point d’entrée actuel. Hermes ne doit pas devenir une seconde interface non ordonnée. Une activation ultérieure nécessitera une configuration locale explicite, une allowlist d’outils et des tests d’intégration ; aucun process Hermes n’a été installé ou lancé.

## État actuel et prérequis

- Les adaptateurs serveur Arena, Hugging Face, Gemini et OpenRouter sont implémentés et testés avec des upstream mockés.
- Les clés et identifiants de modèles ne sont pas présents dans le shell local. Les sondes réelles restent donc à faire après configuration serveur.
- Aucun identifiant de dataset Hugging Face n’a été fourni. Aucun dataset n’a été importé ou exécuté ; il faudra un identifiant précis, une révision et un contrat de données avant une intégration en lecture seule.
- Les routes `/api/doom/ask` et `/api/doom/health` sont disponibles en Fastify et Serverless. Les réponses ne simulent pas un modèle : sans configuration, elles retournent une erreur de configuration explicite.
