# Export Godot 4 HTML5/WASM

Aucun export Godot n’est inclus dans le bundle Vercel. Pour activer le viewport Godot :

1. Produisez un export **Web** avec Godot 4 et ses templates d’export.
2. Copiez le contenu de l’export dans `apps/web/public/engines/godot/` ; le point d’entrée doit être `index.html` et les fichiers `.wasm`, `.pck` et `.js` doivent suivre.
3. Mettez `manifest.json` à jour :

```json
{
  "available": true,
  "entry": "/engines/godot/index.html"
}
```

Ou définissez une URL HTTP(S) publique dans `NEXT_PUBLIC_GODOT_WEB_URL`. Le chemin `/engines/godot/index.html` est servi par le même site ; ne passez pas une URL `localhost` au navigateur.

Commande d’export type, à adapter au projet et au preset Web :

```bash
godot --headless --path /chemin/vers/projet --export-release "Web" /chemin/vers/export/index.html
```

Le manifest initial est volontairement `available: false`. Le site ne simule ni le runtime Godot ni un export WASM.
