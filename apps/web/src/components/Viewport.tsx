import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import {
  clamp,
  distance,
  normalizeAngle,
  type Entity,
  type Vec2,
} from '@nexus-cad/unified-kernel';
import { useDocumentStore, type ToolName } from '../store/document-store';
import { useUiStore } from '../store/ui-store';
import { distanceToEntity } from '../lib/entities';
import {
  createArc,
  createCircle,
  createLine,
  createPoint,
  createRectangle,
  createText,
} from '../lib/entity-factory';
import { renderViewport } from '../engine/renderer';
import { CadToolbar } from './CadToolbar';
import { computeSnap, OSNAP_LABELS, OSNAP_MODES, type SnapResult } from '../engine/snap';
import { SpatialIndex } from '../engine/spatial-index';
import { fitView, gridSpacing, screenToWorld, worldToScreen, type ScreenPoint, type ViewTransform } from '../engine/view';

interface DragState {
  kind: 'pan' | 'zoom' | 'move';
  startScreen: ScreenPoint;
  startWorld: Vec2;
  startCenter: Vec2;
}

interface OsnapMenuState {
  x: number;
  y: number;
}

const DRAWING_TOOLS = new Set<ToolName>(['line', 'polyline', 'circle', 'arc', 'rect', 'point', 'text']);

function reportError(message: string): void {
  useDocumentStore.setState({ lastError: message });
}

function samePoint(a: Vec2, b: Vec2): boolean {
  return Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;
}

export function Viewport() {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const document = useDocumentStore((state) => state.document);
  const activeTool = useDocumentStore((state) => state.activeTool);
  const selectedEntityIds = useDocumentStore((state) => state.selectedEntityIds);
  const setTool = useDocumentStore((state) => state.setTool);
  const select = useDocumentStore((state) => state.select);
  const addEntity = useDocumentStore((state) => state.addEntity);
  const moveSelected = useDocumentStore((state) => state.moveSelected);
  const deleteSelected = useDocumentStore((state) => state.deleteSelected);
  const undo = useDocumentStore((state) => state.undo);
  const redo = useDocumentStore((state) => state.redo);
  const theme = useUiStore((state) => state.theme);
  const status = useUiStore((state) => state.status);
  const activeOsnaps = useUiStore((state) => state.activeOsnaps);
  const toggleOsnap = useUiStore((state) => state.toggleOsnap);
  const toggleStatus = useUiStore((state) => state.toggleStatus);
  const parallelReferenceId = useUiStore((state) => state.parallelReferenceId);
  const setParallelReference = useUiStore((state) => state.setParallelReference);
  const setCursorStore = useUiStore((state) => state.setCursor);
  const zoomRequest = useUiStore((state) => state.zoomRequest);
  const renderRequest = useUiStore((state) => state.renderRequest);
  const requestZoomExtents = useUiStore((state) => state.requestZoomExtents);

  const [view, setView] = useState<ViewTransform>({ center: { x: 0, y: 0 }, scale: 4, width: 800, height: 600 });
  const viewRef = useRef(view);
  const [cursor, setCursor] = useState<Vec2 | null>(null);
  const [snap, setSnap] = useState<SnapResult | null>(null);
  const [draft, setDraftState] = useState<Vec2[]>([]);
  const draftRef = useRef<Vec2[]>([]);
  const [moveDelta, setMoveDeltaState] = useState<Vec2>({ x: 0, y: 0 });
  const moveDeltaRef = useRef<Vec2>({ x: 0, y: 0 });
  const dragRef = useRef<DragState | null>(null);
  const [zoomRectangle, setZoomRectangle] = useState<{ start: ScreenPoint; current: ScreenPoint } | null>(null);
  const [osnapMenu, setOsnapMenu] = useState<OsnapMenuState | null>(null);
  const [textValue, setTextValue] = useState('');
  const [dynamicEditing, setDynamicEditing] = useState(false);
  const [dynamicDistance, setDynamicDistance] = useState('0.000');
  const [dynamicAngle, setDynamicAngle] = useState('0.0');

  const updateView = (next: ViewTransform) => {
    viewRef.current = next;
    setView(next);
  };
  const updateDraft = (points: Vec2[]) => {
    draftRef.current = points;
    setDraftState(points);
  };
  const updateMoveDelta = (delta: Vec2) => {
    moveDeltaRef.current = delta;
    setMoveDeltaState(delta);
  };

  const visibleEntities = useMemo(() => {
    const visibleLayers = new Set(document.layers.filter((layer) => layer.visible).map((layer) => layer.id));
    return document.entities.filter((entity) => visibleLayers.has(entity.layerId));
  }, [document.entities, document.layers]);
  const spatialIndex = useMemo(() => new SpatialIndex(visibleEntities), [visibleEntities]);
  const osnapSet = useMemo(() => new Set(activeOsnaps), [activeOsnaps]);
  const parallelReference = document.entities.find((entity) => entity.id === parallelReferenceId);

  const pointerPosition = (event: ReactPointerEvent<HTMLCanvasElement> | ReactWheelEvent<HTMLCanvasElement>): ScreenPoint => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const constrainPoint = (raw: Vec2, anchor: Vec2 | undefined): Vec2 => {
    let point = raw;
    if (status.snap) {
      const spacing = gridSpacing(viewRef.current);
      point = { x: Math.round(point.x / spacing) * spacing, y: Math.round(point.y / spacing) * spacing };
    }
    if (!anchor) return point;
    const delta = { x: point.x - anchor.x, y: point.y - anchor.y };
    if (status.ortho || status.otrack) {
      if (Math.abs(delta.x) >= Math.abs(delta.y)) point = { x: point.x, y: anchor.y };
      else point = { x: anchor.x, y: point.y };
    } else if (status.polar) {
      const length = Math.hypot(delta.x, delta.y);
      if (length > 0) {
        const increment = Math.PI / 12;
        const angle = Math.round(Math.atan2(delta.y, delta.x) / increment) * increment;
        point = { x: anchor.x + Math.cos(angle) * length, y: anchor.y + Math.sin(angle) * length };
      }
    }
    return point;
  };

  const resolvePoint = (raw: Vec2, anchor?: Vec2): { point: Vec2; snap: SnapResult | null } => {
    let snapResult: SnapResult | null = null;
    let point = raw;
    if (status.osnap && activeOsnaps.length > 0) {
      snapResult = computeSnap(raw, visibleEntities, osnapSet, viewRef.current.scale, {
        index: spatialIndex,
        parallelFrom: anchor ?? draftRef.current[0],
        parallelReference,
      });
      if (snapResult) point = snapResult.point;
    }
    if (!snapResult) point = constrainPoint(point, anchor);
    return { point, snap: snapResult };
  };

  const activeLayer = document.layers.find((layer) => layer.id === document.activeLayerId);

  const pickEntity = (point: Vec2): Entity | null => {
    const radius = 12 / viewRef.current.scale;
    let best: { entity: Entity; distance: number } | null = null;
    for (const entity of spatialIndex.queryRadius(point, radius)) {
      const layer = document.layers.find((item) => item.id === entity.layerId);
      if (layer?.locked) continue;
      const entityDistance = distanceToEntity(point, entity);
      if (entityDistance <= radius && (!best || entityDistance < best.distance)) best = { entity, distance: entityDistance };
    }
    return best?.entity ?? null;
  };

  const handleDrawingPoint = (point: Vec2) => {
    if (!activeLayer) {
      reportError('Aucun calque actif.');
      return;
    }
    const points = draftRef.current;
    const anchor = points[0];
    if (activeTool === 'point') {
      addEntity(createPoint(activeLayer, point));
      return;
    }
    if (activeTool === 'text') {
      if (!textValue.trim()) {
        reportError('Saisissez d’abord le contenu du texte.');
        return;
      }
      addEntity(createText(activeLayer, point, textValue.trim()));
      setTextValue('');
      return;
    }
    if (!anchor) {
      updateDraft([point]);
      return;
    }
    if (activeTool === 'polyline') {
      if (!samePoint(points[points.length - 1]!, point)) updateDraft([...points, point]);
      return;
    }
    if (activeTool === 'line') {
      addEntity(createLine(activeLayer, anchor, point));
      updateDraft([]);
      return;
    }
    if (activeTool === 'rect') {
      addEntity(createRectangle(activeLayer, anchor, point));
      updateDraft([]);
      return;
    }
    if (activeTool === 'circle') {
      const radius = distance(anchor, point);
      if (radius <= 0) {
        reportError('Le rayon du cercle doit être strictement positif.');
        return;
      }
      addEntity(createCircle(activeLayer, anchor, radius));
      updateDraft([]);
      return;
    }
    if (activeTool === 'arc') {
      if (points.length === 1) {
        if (distance(anchor, point) <= 0) {
          reportError('Le point de départ de l’arc doit être distinct du centre.');
          return;
        }
        updateDraft([anchor, point]);
        return;
      }
      const start = points[1]!;
      const radius = distance(anchor, start);
      const startAngle = Math.atan2(start.y - anchor.y, start.x - anchor.x);
      const endAngle = Math.atan2(point.y - anchor.y, point.x - anchor.x);
      if (distance(anchor, point) <= 0) {
        reportError('Le point de fin de l’arc doit être distinct du centre.');
        return;
      }
      addEntity(createArc(activeLayer, anchor, radius, startAngle, endAngle));
      updateDraft([]);
    }
  };

  // Dimensionnement haute densité du canvas.
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const resize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      updateView({ ...viewRef.current, width, height });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const ratio = window.devicePixelRatio || 1;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    renderViewport(context, {
      document,
      view,
      cursor,
      draft,
      snap,
      selectedIds: selectedEntityIds,
      theme,
      showGrid: status.grid,
      polar: status.polar,
      moveDelta,
      activeTool,
    });
  }, [document, view, cursor, draft, snap, selectedEntityIds, theme, status.grid, status.polar, moveDelta, activeTool, renderRequest]);

  const lastZoomRequest = useRef(0);
  useEffect(() => {
    if (zoomRequest !== lastZoomRequest.current) {
      lastZoomRequest.current = zoomRequest;
      updateView(fitView(document.entities, viewRef.current.width, viewRef.current.height));
    }
  }, [zoomRequest, document.entities]);

  const anchor = draft[0];
  const dynamicTarget = cursor ?? anchor;
  useEffect(() => {
    if (dynamicEditing || !anchor || !dynamicTarget) return;
    setDynamicDistance(distance(anchor, dynamicTarget).toFixed(3));
    setDynamicAngle((normalizeAngle(Math.atan2(dynamicTarget.y - anchor.y, dynamicTarget.x - anchor.x)) * 180 / Math.PI).toFixed(1));
  }, [anchor, dynamicTarget, dynamicEditing]);

  const applyDynamicPoint = () => {
    if (!anchor) return;
    const length = Number(dynamicDistance);
    const angle = Number(dynamicAngle);
    if (!Number.isFinite(length) || !Number.isFinite(angle) || length < 0) {
      reportError('Dynamic Input : distance et angle doivent être des nombres valides.');
      return;
    }
    const radians = (angle * Math.PI) / 180;
    handleDrawingPoint({ x: anchor.x + Math.cos(radians) * length, y: anchor.y + Math.sin(radians) * length });
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const screen = pointerPosition(event);
    const raw = screenToWorld(screen, viewRef.current);
    const drag = dragRef.current;
    if (drag?.kind === 'pan') {
      updateView({
        ...viewRef.current,
        center: {
          x: drag.startCenter.x - (screen.x - drag.startScreen.x) / viewRef.current.scale,
          y: drag.startCenter.y + (screen.y - drag.startScreen.y) / viewRef.current.scale,
        },
      });
      return;
    }
    if (drag?.kind === 'zoom') {
      setZoomRectangle({ start: drag.startScreen, current: screen });
      return;
    }
    if (drag?.kind === 'move') {
      const delta = { x: raw.x - drag.startWorld.x, y: raw.y - drag.startWorld.y };
      if (status.ortho) {
        if (Math.abs(delta.x) >= Math.abs(delta.y)) delta.y = 0;
        else delta.x = 0;
      } else if (status.polar) {
        const length = Math.hypot(delta.x, delta.y);
        const increment = Math.PI / 12;
        const angle = Math.round(Math.atan2(delta.y, delta.x) / increment) * increment;
        delta.x = Math.cos(angle) * length;
        delta.y = Math.sin(angle) * length;
      }
      updateMoveDelta(delta);
      return;
    }
    const resolved = resolvePoint(raw, draftRef.current[0]);
    setCursor(resolved.point);
    setCursorStore(resolved.point);
    setSnap(resolved.snap);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.focus();
    const screen = pointerPosition(event);
    const raw = screenToWorld(screen, viewRef.current);
    const resolved = resolvePoint(raw, draftRef.current[0]);
    setCursor(resolved.point);
    setCursorStore(resolved.point);
    setSnap(resolved.snap);
    setOsnapMenu(null);

    if (activeTool === 'pan') {
      dragRef.current = { kind: 'pan', startScreen: screen, startWorld: raw, startCenter: viewRef.current.center };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (activeTool === 'zoom') {
      dragRef.current = { kind: 'zoom', startScreen: screen, startWorld: raw, startCenter: viewRef.current.center };
      setZoomRectangle({ start: screen, current: screen });
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (activeTool === 'move') {
      const hit = pickEntity(raw);
      const ids = hit ? (selectedEntityIds.includes(hit.id) ? selectedEntityIds : [hit.id]) : selectedEntityIds;
      if (hit) {
        select(ids);
        setParallelReference(hit.id);
      }
      if (ids.length === 0) {
        reportError('MOVE : sélectionnez d’abord une entité.');
        return;
      }
      dragRef.current = { kind: 'move', startScreen: screen, startWorld: raw, startCenter: viewRef.current.center };
      updateMoveDelta({ x: 0, y: 0 });
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (activeTool === 'select') {
      const hit = pickEntity(raw);
      if (hit) {
        const ids = event.ctrlKey || event.metaKey
          ? selectedEntityIds.includes(hit.id)
            ? selectedEntityIds.filter((id) => id !== hit.id)
            : [...selectedEntityIds, hit.id]
          : [hit.id];
        select(ids);
        setParallelReference(hit.id);
      } else {
        select([]);
        setParallelReference(null);
      }
      return;
    }
    if (DRAWING_TOOLS.has(activeTool)) handleDrawingPoint(resolved.point);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === 'zoom') {
      const current = pointerPosition(event);
      const rectangle = { start: drag.startScreen, current };
      const a = screenToWorld(rectangle.start, viewRef.current);
      const b = screenToWorld(rectangle.current, viewRef.current);
      const worldWidth = Math.abs(a.x - b.x);
      const worldHeight = Math.abs(a.y - b.y);
      if (worldWidth > 0.001 && worldHeight > 0.001) {
        updateView({
          ...viewRef.current,
          center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          scale: clamp(Math.min(viewRef.current.width / worldWidth, viewRef.current.height / worldHeight) * 0.8, 0.05, 1000),
        });
      }
      setZoomRectangle(null);
    }
    if (drag.kind === 'move') {
      const delta = moveDeltaRef.current;
      if (delta.x !== 0 || delta.y !== 0) moveSelected(delta.x, delta.y);
      updateMoveDelta({ x: 0, y: 0 });
    }
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const onWheel = (event: ReactWheelEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const screen = pointerPosition(event);
    const current = viewRef.current;
    const before = screenToWorld(screen, current);
    const scale = clamp(current.scale * Math.exp(-event.deltaY * 0.001), 0.05, 1000);
    updateView({
      ...current,
      scale,
      center: {
        x: before.x - (screen.x - current.width / 2) / scale,
        y: before.y + (screen.y - current.height / 2) / scale,
      },
    });
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
    if (event.key === 'Escape') {
      updateDraft([]);
      setOsnapMenu(null);
      setZoomRectangle(null);
      dragRef.current = null;
      return;
    }
    if (event.key === 'Enter' && activeTool === 'polyline' && draftRef.current.length >= 2) {
      updateDraft([]);
      return;
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && activeTool === 'select') {
      event.preventDefault();
      deleteSelected();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      redo();
      return;
    }
    const shortcuts: Record<string, ToolName> = { l: 'line', c: 'circle', r: 'rect', m: 'move', p: 'pan', v: 'select' };
    const tool = shortcuts[event.key.toLowerCase()];
    if (tool && !event.ctrlKey && !event.metaKey) setTool(tool);
  };

  const cursorScreen = cursor ? worldToScreen(cursor, view) : null;
  const showDynamicInput = cursorScreen && ['line', 'polyline', 'rect', 'circle', 'arc'].includes(activeTool);
  const zoomStyle = zoomRectangle ? {
    left: Math.min(zoomRectangle.start.x, zoomRectangle.current.x),
    top: Math.min(zoomRectangle.start.y, zoomRectangle.current.y),
    width: Math.abs(zoomRectangle.current.x - zoomRectangle.start.x),
    height: Math.abs(zoomRectangle.current.y - zoomRectangle.start.y),
  } : undefined;

  return (
    <main className="viewport" ref={containerRef} aria-label="Viewport CAO 2D">
      <div className="viewport-toolbar">
        <div className="mode-switch">
          <button type="button" className={status.ortho ? 'active' : ''} onClick={() => toggleStatus('ortho')} aria-pressed={status.ortho}>2D · {status.ortho ? 'Ortho' : 'Libre'}</button>
          <button type="button" onClick={() => void navigate({ to: '/studio/engineering', search: { domain: 'cad3d' } })}>3D Lab</button>
        </div>
        <div className="viewport-actions">
          {activeTool === 'text' && <input className="text-input" value={textValue} onChange={(event) => setTextValue(event.target.value)} placeholder="Contenu du texte…" aria-label="Contenu du texte" />}
          <button type="button" className="small-button" onClick={requestZoomExtents}>Zoom extents</button>
          <span className="viewport-tool-label">{activeTool.toUpperCase()}</span>
        </div>
      </div>
      <CadToolbar />
      <canvas
        ref={canvasRef}
        className="cad-canvas"
        tabIndex={0}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onKeyDown={onKeyDown}
        onDoubleClick={() => { if (activeTool === 'polyline' && draftRef.current.length >= 2) updateDraft([]); }}
        onContextMenu={(event) => {
          event.preventDefault();
          if (activeTool === 'polyline' && draftRef.current.length >= 2) {
            updateDraft([]);
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          setOsnapMenu({ x: event.clientX - rect.left, y: event.clientY - rect.top });
        }}
      />
      {document.entities.length === 0 && draft.length === 0 && (
        <div className="viewport-empty">
          <strong>Document vierge</strong>
          <span>Choisissez LINE ou CIRCLE, puis cliquez dans le viewport. Aucun exemple factice n’est injecté.</span>
        </div>
      )}
      {showDynamicInput && (
        <div className="dynamic-input" style={{ left: Math.min(cursorScreen.x + 18, Math.max(8, view.width - 230)), top: Math.min(cursorScreen.y + 18, Math.max(8, view.height - 100)) }}>
          <span>DYNAMIC INPUT</span>
          <label>Distance<input value={dynamicDistance} onFocus={() => setDynamicEditing(true)} onBlur={() => setDynamicEditing(false)} onChange={(event) => setDynamicDistance(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') applyDynamicPoint(); }} /></label>
          <label>Angle °<input value={dynamicAngle} onFocus={() => setDynamicEditing(true)} onBlur={() => setDynamicEditing(false)} onChange={(event) => setDynamicAngle(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') applyDynamicPoint(); }} /></label>
          <small>Tab pour changer de champ · Entrée pour valider</small>
        </div>
      )}
      {zoomStyle && <div className="zoom-rectangle" style={zoomStyle} />}
      {osnapMenu && (
        <div className="osnap-menu" style={{ left: Math.min(osnapMenu.x, view.width - 250), top: Math.min(osnapMenu.y, view.height - 360) }}>
          <div className="osnap-menu-title"><strong>OSNAP</strong><button type="button" onClick={() => setOsnapMenu(null)}>×</button></div>
          {OSNAP_MODES.map((mode) => (
            <label key={mode}>
              <input type="checkbox" checked={activeOsnaps.includes(mode)} onChange={() => toggleOsnap(mode)} />
              <span>{OSNAP_LABELS[mode]}</span>
              {mode === 'parallel' && <small>référence : sélection</small>}
            </label>
          ))}
        </div>
      )}
      <div className="view-cube" aria-label="Navigation dans le document">
        <span>3D</span>
        <div><button type="button" onClick={() => void navigate({ to: '/studio/engineering', search: { domain: 'cad3d' } })}>Atelier</button><button type="button" onClick={requestZoomExtents}>Fit</button></div>
      </div>
      <div className="viewport-hint">Clic droit : OSNAP · Molette : zoom · Échap : annuler</div>
    </main>
  );
}
