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
import { commandSuggestions, resolveCommand } from './command-registry';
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
  return result('rejected', `Bientôt — ${commandName} n’est pas encore connecté.`, [], started);
}

/** Exécute une commande CLI sans jamais simuler une opération indisponible. */
export function executeCommand(input: string): CommandResult {
  const started = now();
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
  const layer = activeLayer();

  switch (command.name) {
    case 'LINE': {
      if (args.length === 0) {
        store.setTool('line');
        return result('ok', 'LINE : cliquez le point de départ, puis le point d’arrivée.', [], started);
      }
      if (args.length !== 2) return result('error', command.usage, [], started);
      const start = point(args[0]);
      const end = point(args[1]);
      if (!start || !end) return result('error', 'Coordonnées attendues au format x,y.', [], started);
      return addCreated(createLine(layer, start, end), started);
    }
    case 'POLYLINE': {
      if (args.length === 0) {
        store.setTool('polyline');
        return result('ok', 'POLYLINE : cliquez les sommets ; Entrée ou clic droit pour terminer.', [], started);
      }
      const points = args.map(point);
      if (points.length < 2 || points.some((value) => value === null)) {
        return result('error', 'POLYLINE attend au moins deux points x,y.', [], started);
      }
      return addCreated(
        createPolyline(layer, points as Vec2[]),
        started,
      );
    }
    case 'CIRCLE': {
      if (args.length === 0) {
        store.setTool('circle');
        return result('ok', 'CIRCLE : cliquez le centre, puis un point du rayon.', [], started);
      }
      if (args.length !== 2) return result('error', command.usage, [], started);
      const center = point(args[0]);
      const radius = number(args[1]);
      if (!center || radius === null || radius <= 0) {
        return result('error', 'CIRCLE attend un centre x,y et un rayon positif.', [], started);
      }
      return addCreated(createCircle(layer, center, radius), started);
    }
    case 'RECT': {
      if (args.length === 0) {
        store.setTool('rect');
        return result('ok', 'RECT : cliquez deux coins opposés.', [], started);
      }
      if (args.length !== 2) return result('error', command.usage, [], started);
      const start = point(args[0]);
      const end = point(args[1]);
      if (!start || !end) return result('error', 'RECT attend deux coins x,y.', [], started);
      return addCreated(createRectangle(layer, start, end), started);
    }
    case 'ARC': {
      if (args.length === 0) {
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
        createArc(layer, center, radius, (startAngle * Math.PI) / 180, (endAngle * Math.PI) / 180),
        started,
      );
    }
    case 'POINT': {
      if (args.length === 0) {
        store.setTool('point');
        return result('ok', 'POINT : cliquez pour placer un point.', [], started);
      }
      const position = point(args[0]);
      if (!position || args.length !== 1) return result('error', command.usage, [], started);
      return addCreated(createPoint(layer, position), started);
    }
    case 'TEXT': {
      if (args.length === 0) {
        store.setTool('text');
        return result('ok', 'TEXT : saisissez le contenu dans le viewport, puis cliquez.', [], started);
      }
      const position = point(args[0]);
      const content = args.slice(1).join(' ');
      if (!position || !content) return result('error', command.usage, [], started);
      return addCreated(createText(layer, position, content), started);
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
