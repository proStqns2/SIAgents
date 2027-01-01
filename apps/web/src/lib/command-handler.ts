import {
  CommandResultSchema,
  type CommandResult,
  type CommandStatus,
  type Entity,
  type Layer,
  type Vec2,
} from '@nexus-cad/unified-kernel';
import { useDocumentStore } from '../store/document-store';
import { useUiStore } from '../store/ui-store';
import { downloadDocument } from './persistence';
import { commandHelpText, commandSuggestions, resolveCommand } from './command-registry';
import {
  createArc,
  createCircle,
  createLine,
  createPoint,
  createPolyline,
  createRectangle,
  createText,
} from './entity-factory';

function now(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now();
}

function result(
  status: CommandStatus,
  message: string,
  affectedIds: string[] = [],
  started: number,
): CommandResult {
  return CommandResultSchema.parse({
    status,
    message,
    affectedIds,
    elapsedMs: Math.max(0, now() - started),
  });
}

function point(value: string | undefined): Vec2 | null {
  if (!value) return null;
  const match = value.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const x = Number(match[1]);
  const y = Number(match[2]);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function number(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function activeLayer(): Layer {
  const document = useDocumentStore.getState().document;
  const layer = document.layers.find((item) => item.id === document.activeLayerId);
  if (!layer) throw new Error('Aucun calque actif');
  return layer;
}

function addCreated(entity: Entity, started: number): CommandResult {
  const ok = useDocumentStore.getState().addEntity(entity);
  if (!ok) {
    return result('error', useDocumentStore.getState().lastError ?? 'Entité refusée', [], started);
  }
  return result('ok', `${entity.kind.toUpperCase()} créé sur ${activeLayer().code}`, [entity.id], started);
}

function unavailable(commandName: string, started: number): CommandResult {
  return result('rejected', `Non connecté — ${commandName} nécessite une implémentation géométrique spécifique.`, [], started);
}

function openEngineering(
  ui: ReturnType<typeof useUiStore.getState>,
  domain: 'cad3d' | 'mechanical' | 'electronics' | 'multi',
  message: string,
  started: number,
): CommandResult {
  ui.requestEngineering(domain);
  return result('ok', message, [], started);
}

/** Exécute une commande CLI sans jamais simuler une opération indisponible. */
export function executeCommand(input: string): CommandResult {
  const started = now();
  try {
    return executeCommandInternal(input, started);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'erreur inconnue';
    return result('error', `Commande « ${input.trim()} » impossible : ${detail}`, [], started);
  }
}

function executeCommandInternal(input: string, started: number): CommandResult {
  const resolved = resolveCommand(input);
  if (!resolved) {
    const token = input.trim().split(/\s+/)[0]?.toUpperCase() ?? '';
    const suggestions = commandSuggestions(token, 3).map((command) => command.name).join(', ');
    return result(
      'error',
      `Commande inconnue « ${input.trim()} ».${suggestions ? ` Suggestions : ${suggestions}.` : ''}`,
      [],
      started,
    );
  }
  const { command, args } = resolved;
  if (!command.available) return unavailable(command.name, started);

  const store = useDocumentStore.getState();
  const ui = useUiStore.getState();

  switch (command.name) {
    case 'LINE': {
      if (args.length === 0) {
        activeLayer();
        store.setTool('line');
        return result('ok', 'LINE : cliquez le point de départ, puis le point d’arrivée.', [], started);
      }
      if (args.length !== 2) return result('error', command.usage, [], started);
      const start = point(args[0]);
      const end = point(args[1]);
      if (!start || !end) return result('error', 'Coordonnées attendues au format x,y.', [], started);
      return addCreated(createLine(activeLayer(), start, end), started);
    }
    case 'POLYLINE': {
      if (args.length === 0) {
        activeLayer();
        store.setTool('polyline');
        return result('ok', 'POLYLINE : cliquez les sommets ; Entrée ou clic droit pour terminer.', [], started);
      }
      const points = args.map(point);
      if (points.length < 2 || points.some((value) => value === null)) {
        return result('error', 'POLYLINE attend au moins deux points x,y.', [], started);
      }
      return addCreated(
        createPolyline(activeLayer(), points as Vec2[]),
        started,
      );
    }
    case 'CIRCLE': {
      if (args.length === 0) {
        activeLayer();
        store.setTool('circle');
        return result('ok', 'CIRCLE : cliquez le centre, puis un point du rayon.', [], started);
      }
      if (args.length !== 2) return result('error', command.usage, [], started);
      const center = point(args[0]);
      const radius = number(args[1]);
      if (!center || radius === null || radius <= 0) {
        return result('error', 'CIRCLE attend un centre x,y et un rayon positif.', [], started);
      }
      return addCreated(createCircle(activeLayer(), center, radius), started);
    }
    case 'RECT': {
      if (args.length === 0) {
        activeLayer();
        store.setTool('rect');
        return result('ok', 'RECT : cliquez deux coins opposés.', [], started);
      }
      if (args.length !== 2) return result('error', command.usage, [], started);
      const start = point(args[0]);
      const end = point(args[1]);
      if (!start || !end) return result('error', 'RECT attend deux coins x,y.', [], started);
      return addCreated(createRectangle(activeLayer(), start, end), started);
    }
    case 'ARC': {
      if (args.length === 0) {
        activeLayer();
        store.setTool('arc');
        return result('ok', 'ARC : centre, point de départ, puis point de fin.', [], started);
      }
      if (args.length !== 4) return result('error', command.usage, [], started);
      const center = point(args[0]);
      const radius = number(args[1]);
      const startAngle = number(args[2]);
      const endAngle = number(args[3]);
      if (!center || radius === null || radius <= 0 || startAngle === null || endAngle === null) {
        return result('error', 'ARC attend centre x,y, rayon et deux angles en degrés.', [], started);
      }
      return addCreated(
        createArc(activeLayer(), center, radius, (startAngle * Math.PI) / 180, (endAngle * Math.PI) / 180),
        started,
      );
    }
    case 'POINT': {
      if (args.length === 0) {
        activeLayer();
        store.setTool('point');
        return result('ok', 'POINT : cliquez pour placer un point.', [], started);
      }
      const position = point(args[0]);
      if (!position || args.length !== 1) return result('error', command.usage, [], started);
      return addCreated(createPoint(activeLayer(), position), started);
    }
    case 'TEXT': {
      if (args.length === 0) {
        activeLayer();
        store.setTool('text');
        return result('ok', 'TEXT : saisissez le contenu dans le viewport, puis cliquez.', [], started);
      }
      const position = point(args[0]);
      const content = args.slice(1).join(' ');
      if (!position || !content) return result('error', command.usage, [], started);
      return addCreated(createText(activeLayer(), position, content), started);
    }
    case 'MOVE': {
      if (args.length === 0) {
        store.setTool('move');
        return result('ok', 'MOVE : sélectionnez une entité puis glissez-la.', [], started);
      }
      const dx = number(args[0]);
      const dy = number(args[1]);
      if (args.length !== 2 || dx === null || dy === null) {
        return result('error', 'MOVE dx dy ou M puis glisser.', [], started);
      }
      const ids = store.selectedEntityIds;
      if (ids.length === 0) return result('error', 'MOVE : sélectionnez d’abord une entité.', [], started);
      const ok = store.moveSelected(dx, dy);
      return ok
        ? result('ok', `Déplacement de ${ids.length} entité(s).`, ids, started)
        : result('error', store.lastError ?? 'Déplacement refusé', [], started);
    }
    case 'COPY': {
      if (args.length > 2) return result('error', command.usage, [], started);
      const dx = args[0] === undefined ? 10 : number(args[0]);
      const dy = args[1] === undefined ? 0 : number(args[1]);
      if (dx === null || dy === null) {
        return result('error', 'COPY attend des décalages numériques, par exemple COPY 10 0.', [], started);
      }
      if (dx === 0 && dy === 0) return result('error', 'COPY attend un décalage non nul.', [], started);
      const ok = store.copySelected(dx, dy);
      const next = useDocumentStore.getState();
      return ok
        ? result('ok', `Copie de ${next.selectedEntityIds.length} entité(s).`, next.selectedEntityIds, started)
        : result('error', next.lastError ?? 'Copie refusée', [], started);
    }
    case 'ROTATE': {
      if (args.length > 1) return result('error', command.usage, [], started);
      const angle = args[0] === undefined ? 15 : number(args[0]);
      if (angle === null) return result('error', 'ROTATE attend un angle numérique en degrés.', [], started);
      const ok = store.rotateSelected((angle * Math.PI) / 180);
      return ok
        ? result('ok', `Rotation de ${angle}° appliquée à la sélection.`, store.selectedEntityIds, started)
        : result('error', store.lastError ?? 'Rotation refusée', [], started);
    }
    case 'SCALE': {
      if (args.length > 1) return result('error', command.usage, [], started);
      const factor = args[0] === undefined ? 2 : number(args[0]);
      if (factor === null || factor <= 0) {
        return result('error', 'SCALE attend un facteur numérique strictement positif.', [], started);
      }
      const ok = store.scaleSelected(factor);
      return ok
        ? result('ok', `Mise à l’échelle ×${factor} appliquée.`, store.selectedEntityIds, started)
        : result('error', store.lastError ?? 'Mise à l’échelle refusée', [], started);
    }
    case 'MIRROR': {
      if (args.length > 1) return result('error', command.usage, [], started);
      const axis = (args[0] ?? 'x').toLowerCase();
      if (axis !== 'x' && axis !== 'y') return result('error', 'MIRROR attend x ou y.', [], started);
      const ok = store.mirrorSelected(axis);
      return ok
        ? result('ok', `Symétrie ${axis.toUpperCase()} appliquée.`, store.selectedEntityIds, started)
        : result('error', store.lastError ?? 'Symétrie refusée', [], started);
    }
    case 'OFFSET': {
      if (args.length !== 1) return result('error', command.usage, [], started);
      const distance = number(args[0]);
      if (distance === null || Math.abs(distance) < 1e-8) return result('error', 'OFFSET attend une distance non nulle.', [], started);
      const ok = store.offsetSelected(distance);
      const next = useDocumentStore.getState();
      return ok
        ? result('ok', `Offset de ${distance} appliqué à ${next.selectedEntityIds.length} entité(s).`, next.selectedEntityIds, started)
        : result('error', next.lastError ?? 'Offset refusé', [], started);
    }
    case 'TRIM': {
      if (args.length > 1) return result('error', command.usage, [], started);
      const keep = args[0] === undefined ? undefined : point(args[0]) ?? undefined;
      if (args[0] !== undefined && !keep) return result('error', 'TRIM attend un point keep au format x,y.', [], started);
      const ok = store.trimSelected(keep);
      const next = useDocumentStore.getState();
      return ok
        ? result('ok', 'TRIM : segment rogné.', next.selectedEntityIds, started)
        : result('error', next.lastError ?? 'TRIM refusé', [], started);
    }
    case 'EXTEND': {
      if (args.length !== 0) return result('error', command.usage, [], started);
      const ok = store.extendSelected();
      const next = useDocumentStore.getState();
      return ok
        ? result('ok', 'EXTEND : ligne prolongée jusqu’à la référence.', next.selectedEntityIds, started)
        : result('error', next.lastError ?? 'EXTEND refusé', [], started);
    }
    case 'FILLET': {
      if (args.length !== 1) return result('error', command.usage, [], started);
      const radius = number(args[0]);
      if (radius === null || radius <= 0) return result('error', 'FILLET attend un rayon strictement positif.', [], started);
      const ok = store.filletSelected(radius);
      const next = useDocumentStore.getState();
      return ok
        ? result('ok', `Raccord de rayon ${radius} créé.`, next.selectedEntityIds, started)
        : result('error', next.lastError ?? 'FILLET refusé', [], started);
    }
    case 'CHAMFER': {
      if (args.length !== 1) return result('error', command.usage, [], started);
      const distance = number(args[0]);
      if (distance === null || distance <= 0) return result('error', 'CHAMFER attend une distance strictement positive.', [], started);
      const ok = store.chamferSelected(distance);
      const next = useDocumentStore.getState();
      return ok
        ? result('ok', `Biseau de ${distance} créé.`, next.selectedEntityIds, started)
        : result('error', next.lastError ?? 'CHAMFER refusé', [], started);
    }
    case 'BLOCK': {
      const name = args.join(' ').trim() || `BLOC_${store.document.blocks.length + 1}`;
      const ok = store.createBlockFromSelection(name);
      return ok
        ? result('ok', `Bloc « ${name} » créé depuis la sélection.`, store.selectedEntityIds, started)
        : result('error', store.lastError ?? 'Création de bloc refusée', [], started);
    }
    case 'INSERT': {
      const query = args.join(' ').trim().toLowerCase();
      const block = query
        ? store.document.blocks.find((item) => item.id.toLowerCase() === query || item.name.toLowerCase() === query)
        : undefined;
      if (!block) {
        ui.setDrawerMode('blocks');
        return result(
          query ? 'error' : 'ok',
          query ? `Bloc « ${args.join(' ')} » introuvable. Bibliothèque ouverte.` : 'Bibliothèque de blocs ouverte.',
          [],
          started,
        );
      }
      const ok = store.insertBlock(block.id, { x: block.basePoint.x + 10, y: block.basePoint.y });
      const next = useDocumentStore.getState();
      return ok
        ? result('ok', `Instance de « ${block.name} » insérée.`, next.selectedEntityIds, started)
        : result('error', next.lastError ?? 'Insertion refusée', [], started);
    }
    case 'ERASE': {
      const ids = store.selectedEntityIds;
      const ok = store.deleteSelected();
      return ok
        ? result('ok', `${ids.length} entité(s) effacée(s).`, ids, started)
        : result('error', store.lastError ?? 'Effacement refusé', [], started);
    }
    case 'UNDO': {
      if (store.past.length === 0) return result('error', 'Aucune transaction à annuler.', [], started);
      store.undo();
      return result('ok', 'Transaction annulée.', [], started);
    }
    case 'REDO': {
      if (store.future.length === 0) return result('error', 'Aucune transaction à rétablir.', [], started);
      store.redo();
      return result('ok', 'Transaction rétablie.', [], started);
    }
    case 'HELP':
      return result('ok', commandHelpText(), [], started);
    case 'FIT':
      ui.requestZoomExtents();
      return result('ok', 'Vue ajustée sur les limites du document.', [], started);
    case 'CLEAR': {
      const locked = store.document.entities.find((entity) =>
        store.document.layers.find((layer) => layer.id === entity.layerId)?.locked);
      if (locked) return result('error', 'CLEAR refusé : un calque contient des entités verrouillées.', [], started);
      if (store.document.entities.length === 0) return result('ok', 'Le document est déjà vide.', [], started);
      const count = store.document.entities.length;
      const ok = store.commit('Effacement du document', (draft) => { draft.entities = []; });
      if (!ok) return result('error', store.lastError ?? 'Effacement du document refusé.', [], started);
      store.select([]);
      return result('ok', `${count} entité(s) effacée(s). Le document est maintenant vide.`, [], started);
    }
    case 'SOLVE':
      return openEngineering(ui, 'multi', 'Atelier ouvert : analyses mécaniques et multi-domaines disponibles.', started);
    case 'SIMULATE':
      return openEngineering(ui, 'multi', 'Atelier ouvert : simulations et analyses multi-domaines.', started);
    case 'EXTRUDE':
    case 'REVOLVE':
    case 'SWEEP':
    case 'LOFT':
      return openEngineering(ui, 'cad3d', `${command.name} : ouvrez l’Atelier CAD 3D pour définir le blueprint et valider le résultat.`, started);
    case 'GEN3D':
    case 'AI':
      return openEngineering(ui, 'cad3d', `${command.name} : Atelier IA ouvert avec inspection HITL obligatoire.`, started);
    case 'EXPORT': {
      const outcome = downloadDocument(store.document);
      return outcome.ok
        ? result('ok', outcome.message, [], started)
        : result('error', outcome.message, [], started);
    }
    case 'IMPORT':
      ui.setDrawerMode('xrefs');
      return result('ok', 'Importeur JSON local ouvert.', [], started);
    case 'LAYER':
      ui.setDrawerMode('layers');
      return result('ok', 'Gestionnaire de calques ouvert.', [], started);
    case 'PROPERTIES':
      ui.setDrawerMode('properties');
      return result('ok', 'Panneau de propriétés ouvert.', [], started);
    case 'PAN':
      store.setTool('pan');
      return result('ok', 'PAN actif : glissez pour déplacer la vue.', [], started);
    case 'ZOOM':
      if (args[0]?.toUpperCase() === 'EXTENTS') {
        ui.requestZoomExtents();
        return result('ok', 'Zoom sur les limites du document.', [], started);
      }
      store.setTool('zoom');
      return result('ok', 'ZOOM actif : tracez un cadre ou utilisez la molette.', [], started);
    case 'REGEN':
      ui.requestRender();
      return result('ok', 'Viewport régénéré depuis le document validé.', [], started);
    default:
      return unavailable(command.name, started);
  }
}
