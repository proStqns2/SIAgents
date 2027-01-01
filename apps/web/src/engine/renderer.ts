import { distance, translateEntity, type CadDocument, type Entity, type Vec2 } from '@nexus-cad/unified-kernel';
import type { ToolName } from '../store/document-store';
import type { ThemeName } from '../store/ui-store';
import { arcSamples, entityBBox } from '../lib/entities';
import type { SnapResult } from './snap';
import { gridSpacing, screenToWorld, worldToScreen, type ViewTransform } from './view';

export interface RenderState {
  document: CadDocument;
  view: ViewTransform;
  cursor: Vec2 | null;
  draft: Vec2[];
  snap: SnapResult | null;
  selectedIds: string[];
  theme: ThemeName;
  showGrid: boolean;
  polar: boolean;
  moveDelta: Vec2;
  activeTool: ToolName;
}

const DARK = {
  background: '#1B2028',
  grid: '#2A333F',
  majorGrid: '#354252',
  axis: '#53647A',
  crosshair: '#7290B3',
  selection: '#69B7FF',
  text: '#D7E2EF',
};
const BLUEPRINT = {
  background: '#EAF2F8',
  grid: '#C5D8E8',
  majorGrid: '#A9C4DA',
  axis: '#6E91AD',
  crosshair: '#4D83B5',
  selection: '#086FA8',
  text: '#183B56',
};

function line(ctx: CanvasRenderingContext2D, a: Vec2, b: Vec2, view: ViewTransform): void {
  const start = worldToScreen(a, view);
  const end = worldToScreen(b, view);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();
}

function pathPoints(ctx: CanvasRenderingContext2D, points: readonly Vec2[], view: ViewTransform, close = false): void {
  if (points.length === 0) return;
  const first = worldToScreen(points[0]!, view);
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (const point of points.slice(1)) {
    const screen = worldToScreen(point, view);
    ctx.lineTo(screen.x, screen.y);
  }
  if (close) ctx.closePath();
  ctx.stroke();
}

function drawGrid(ctx: CanvasRenderingContext2D, state: RenderState, colors: typeof DARK): void {
  const { view } = state;
  if (!state.showGrid) return;
  const spacing = gridSpacing(view);
  const topLeft = screenToWorld({ x: 0, y: 0 }, view);
  const bottomRight = screenToWorld({ x: view.width, y: view.height }, view);
  const minX = Math.floor(topLeft.x / spacing) * spacing;
  const maxX = bottomRight.x;
  const minY = bottomRight.y;
  const maxY = topLeft.y;
  ctx.lineWidth = 1;
  let verticalCount = 0;
  for (let x = minX; x <= maxX && verticalCount < 500; x += spacing, verticalCount += 1) {
    const major = Math.abs(Math.round(x / spacing) % 5) === 0;
    ctx.strokeStyle = major ? colors.majorGrid : colors.grid;
    line(ctx, { x, y: minY }, { x, y: maxY }, view);
  }
  let horizontalCount = 0;
  for (let y = minY; y <= maxY && horizontalCount < 500; y += spacing, horizontalCount += 1) {
    const major = Math.abs(Math.round(y / spacing) % 5) === 0;
    ctx.strokeStyle = major ? colors.majorGrid : colors.grid;
    line(ctx, { x: minX, y }, { x: maxX, y }, view);
  }
  ctx.strokeStyle = colors.axis;
  if (minX <= 0 && maxX >= 0) line(ctx, { x: 0, y: minY }, { x: 0, y: maxY }, view);
  if (minY <= 0 && maxY >= 0) line(ctx, { x: minX, y: 0 }, { x: maxX, y: 0 }, view);
}

function drawEntity(
  ctx: CanvasRenderingContext2D,
  original: Entity,
  state: RenderState,
  colors: typeof DARK,
): void {
  const selected = state.selectedIds.includes(original.id);
  const entity = selected && (state.moveDelta.x !== 0 || state.moveDelta.y !== 0)
    ? translateEntity(original, state.moveDelta)
    : original;
  const layer = state.document.layers.find((item) => item.id === entity.layerId);
  if (layer && !layer.visible) return;
  const color = layer?.color ?? entity.color;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1, Math.min(4, entity.lineWeight * 2));
  ctx.setLineDash(entity.lineStyle === 'dashed' ? [8, 5] : entity.lineStyle === 'dashdot' ? [12, 4, 2, 4] : entity.lineStyle === 'dotted' ? [2, 4] : []);
  if (selected) {
    ctx.save();
    ctx.strokeStyle = colors.selection;
    ctx.lineWidth += 3;
    ctx.setLineDash([]);
    drawEntityPath(ctx, entity, state.view);
    ctx.restore();
  }
  drawEntityPath(ctx, entity, state.view);
  if (selected) {
    const box = entityBBox(entity);
    const a = worldToScreen({ x: box.minX, y: box.maxY }, state.view);
    const b = worldToScreen({ x: box.maxX, y: box.minY }, state.view);
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = colors.selection;
    ctx.lineWidth = 1;
    ctx.strokeRect(a.x - 3, a.y - 3, b.x - a.x + 6, b.y - a.y + 6);
  }
  ctx.restore();
}

function drawEntityPath(ctx: CanvasRenderingContext2D, entity: Entity, view: ViewTransform): void {
  switch (entity.kind) {
    case 'line':
      line(ctx, entity.start, entity.end, view);
      break;
    case 'polyline':
      pathPoints(ctx, entity.points, view, entity.closed);
      break;
    case 'circle': {
      const center = worldToScreen(entity.center, view);
      ctx.beginPath();
      ctx.arc(center.x, center.y, entity.radius * view.scale, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'arc':
      pathPoints(ctx, arcSamples(entity), view);
      break;
    case 'point': {
      const point = worldToScreen(entity.position, view);
      ctx.beginPath();
      ctx.moveTo(point.x - 5, point.y);
      ctx.lineTo(point.x + 5, point.y);
      ctx.moveTo(point.x, point.y - 5);
      ctx.lineTo(point.x, point.y + 5);
      ctx.stroke();
      break;
    }
    case 'text': {
      const point = worldToScreen(entity.position, view);
      ctx.save();
      ctx.translate(point.x, point.y);
      ctx.rotate(-entity.rotation);
      ctx.font = `${Math.max(10, entity.height * view.scale)}px monospace`;
      ctx.fillText(entity.content, 0, 0);
      ctx.restore();
      break;
    }
  }
}

function drawPolarGuides(ctx: CanvasRenderingContext2D, state: RenderState, colors: typeof DARK): void {
  const anchor = state.draft[0];
  if (!state.polar || !anchor || !state.cursor) return;
  if (!['line', 'polyline', 'rect', 'circle', 'arc'].includes(state.activeTool)) return;
  const radius = Math.hypot(state.view.width, state.view.height) / state.view.scale;
  ctx.save();
  ctx.strokeStyle = colors.crosshair;
  ctx.globalAlpha = 0.2;
  ctx.setLineDash([2, 6]);
  for (let index = 0; index < 24; index += 1) {
    const angle = (index * Math.PI) / 12;
    line(ctx, anchor, {
      x: anchor.x + Math.cos(angle) * radius,
      y: anchor.y + Math.sin(angle) * radius,
    }, state.view);
  }
  ctx.restore();
}

function drawDraft(ctx: CanvasRenderingContext2D, state: RenderState, colors: typeof DARK): void {
  const { draft, cursor, activeTool, view } = state;
  if (!cursor || draft.length === 0) return;
  ctx.save();
  ctx.strokeStyle = colors.selection;
  ctx.fillStyle = colors.selection;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  if (activeTool === 'rect') {
    const start = draft[0]!;
    pathPoints(ctx, [start, { x: cursor.x, y: start.y }, cursor, { x: start.x, y: cursor.y }], view, true);
  } else if (activeTool === 'circle' || (activeTool === 'arc' && draft.length === 1)) {
    const center = worldToScreen(draft[0]!, view);
    ctx.beginPath();
    ctx.arc(center.x, center.y, distance(cursor, draft[0]!) * view.scale, 0, Math.PI * 2);
    ctx.stroke();
  } else if (activeTool === 'arc' && draft.length >= 2) {
    const center = draft[0]!;
    const radius = distance(cursor, center);
    const startAngle = Math.atan2(draft[1]!.y - center.y, draft[1]!.x - center.x);
    const endAngle = Math.atan2(cursor.y - center.y, cursor.x - center.x);
    const samples: Vec2[] = [];
    const sweep = ((endAngle - startAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    for (let i = 0; i <= 48; i += 1) {
      const angle = startAngle + (sweep * i) / 48;
      samples.push({ x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) });
    }
    pathPoints(ctx, samples, view);
  } else {
    pathPoints(ctx, [...draft, cursor], view);
  }
  ctx.setLineDash([]);
  for (const point of draft) {
    const screen = worldToScreen(point, view);
    ctx.fillRect(screen.x - 3, screen.y - 3, 6, 6);
  }
  ctx.restore();
}

function drawSnapMarker(ctx: CanvasRenderingContext2D, snap: SnapResult, view: ViewTransform, color: string): void {
  const point = worldToScreen(snap.point, view);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  const size = 6;
  switch (snap.marker) {
    case 'endpoint':
    case 'node':
      ctx.strokeRect(point.x - size, point.y - size, size * 2, size * 2);
      break;
    case 'midpoint':
      ctx.beginPath();
      ctx.moveTo(point.x, point.y - size);
      ctx.lineTo(point.x + size, point.y + size);
      ctx.lineTo(point.x - size, point.y + size);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'intersection':
    case 'parallel':
      ctx.beginPath();
      ctx.moveTo(point.x - size, point.y - size);
      ctx.lineTo(point.x + size, point.y + size);
      ctx.moveTo(point.x + size, point.y - size);
      ctx.lineTo(point.x - size, point.y + size);
      ctx.stroke();
      break;
    case 'center':
    case 'quadrant':
    case 'tangent':
      ctx.beginPath();
      ctx.arc(point.x, point.y, size, 0, Math.PI * 2);
      ctx.stroke();
      break;
    default:
      ctx.beginPath();
      ctx.arc(point.x, point.y, 3, 0, Math.PI * 2);
      ctx.fill();
  }
  ctx.restore();
}

function drawCrosshair(ctx: CanvasRenderingContext2D, state: RenderState, colors: typeof DARK): void {
  if (!state.cursor) return;
  const point = worldToScreen(state.cursor, state.view);
  ctx.save();
  ctx.strokeStyle = colors.crosshair;
  ctx.globalAlpha = 0.32;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, point.y);
  ctx.lineTo(state.view.width, point.y);
  ctx.moveTo(point.x, 0);
  ctx.lineTo(point.x, state.view.height);
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (state.activeTool === 'select' || state.activeTool === 'move') {
    ctx.strokeRect(point.x - 7, point.y - 7, 14, 14);
  }
  ctx.restore();
}

/** Rendu Canvas pur : aucune géométrie n’est générée par un modèle IA. */
export function renderViewport(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const colors = state.theme === 'blueprint' || state.theme === 'cathedral' ? BLUEPRINT : DARK;
  ctx.clearRect(0, 0, state.view.width, state.view.height);
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, state.view.width, state.view.height);
  drawGrid(ctx, state, colors);
  for (const entity of state.document.entities) drawEntity(ctx, entity, state, colors);
  drawPolarGuides(ctx, state, colors);
  drawDraft(ctx, state, colors);
  drawCrosshair(ctx, state, colors);
  if (state.snap) drawSnapMarker(ctx, state.snap, state.view, colors.selection);
  ctx.fillStyle = colors.text;
}
