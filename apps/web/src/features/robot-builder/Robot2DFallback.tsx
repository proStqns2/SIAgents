import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import { Maximize2, Minus, Plus, RotateCcw } from 'lucide-react';
import { useRobotStore } from './robot-store';
import type { PhysicsSnapshot, RobotPart, RobotProject, Vec3 } from './robot-types';

interface Robot2DFallbackProps {
  project: RobotProject;
  snapshot: PhysicsSnapshot | null;
  reason: string;
  onRetry: () => void;
}

interface ViewState {
  scale: number;
  x: number;
  y: number;
}

const INITIAL_VIEW: ViewState = { scale: 1, x: 400, y: 250 };

function partPosition(part: RobotPart, snapshot: PhysicsSnapshot | null): Vec3 {
  return snapshot?.parts.find((item) => item.id === part.id)?.position ?? part.position;
}

/** Projection orthographique simplifiée, mais calculée depuis les vraies pièces. */
function PartShape2D({ part, position, selected, onSelect }: {
  part: RobotPart;
  position: Vec3;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const [x, y, z] = position;
  const width = Math.max(0.05, Math.abs(part.dimensions[0] ?? 1));
  const height = Math.max(0.05, Math.abs(part.dimensions[1] ?? 1));
  const depth = Math.max(0.05, Math.abs(part.dimensions[2] ?? 1));
  const screenX = 400 + (x - z) * 34;
  const screenY = 250 - y * 34 + (x + z) * 10;
  const shapeWidth = Math.max(12, Math.min(150, (width + depth) * 17));
  const shapeHeight = Math.max(10, Math.min(120, height * 34));
  const isRound = ['sphere', 'ball-caster', 'half-sphere', 'cylinder', 'robot-wheel', 'mecanum-wheel-a', 'mecanum-wheel-b', 'spur-gear'].includes(part.shape);
  const select = (): void => onSelect(part.id);
  const onKeyDown = (event: KeyboardEvent<SVGGElement>): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      select();
    }
  };
  return <g
    role="button"
    tabIndex={0}
    aria-label={`Sélectionner ${part.name}`}
    aria-pressed={selected}
    className={`robot-2d-part ${selected ? 'is-selected' : ''}`}
    transform={`translate(${screenX} ${screenY})`}
    onClick={(event) => { event.stopPropagation(); select(); }}
    onKeyDown={onKeyDown}
  >
    {isRound
      ? <ellipse rx={shapeWidth / 2} ry={Math.max(6, shapeHeight / 2)} fill={part.color} stroke={selected ? '#8bd3ff' : '#d5e2ec'} strokeWidth={selected ? 3 : 1.5} />
      : <rect x={-shapeWidth / 2} y={-shapeHeight / 2} width={shapeWidth} height={shapeHeight} rx={4} fill={part.color} stroke={selected ? '#8bd3ff' : '#d5e2ec'} strokeWidth={selected ? 3 : 1.5} />}
    <text x={0} y={-shapeHeight / 2 - 9} textAnchor="middle" className="robot-2d-part-label">{part.name}</text>
  </g>;
}

export function Robot2DFallback({ project, snapshot, reason, onRetry }: Robot2DFallbackProps) {
  const selectedPartId = useRobotStore((state) => state.selectedPartId);
  const selectPart = useRobotStore((state) => state.selectPart);
  const [view, setView] = useState<ViewState>(INITIAL_VIEW);
  const drag = useRef<{ pointerId: number; x: number; y: number; view: ViewState } | null>(null);
  const parts = useMemo(() => project.parts.map((part) => ({
    part,
    position: partPosition(part, snapshot),
  })), [project.parts, snapshot]);
  const selected = project.parts.find((part) => part.id === selectedPartId);

  const startPan = (event: PointerEvent<SVGSVGElement>): void => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, view };
  };
  const movePan = (event: PointerEvent<SVGSVGElement>): void => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    setView({ ...current.view, x: current.view.x + event.clientX - current.x, y: current.view.y + event.clientY - current.y });
  };
  const endPan = (event: PointerEvent<SVGSVGElement>): void => {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const zoom = (event: WheelEvent<SVGSVGElement>): void => {
    event.preventDefault();
    setView((current) => ({ ...current, scale: Math.max(0.35, Math.min(3, current.scale * (event.deltaY > 0 ? 0.9 : 1.1))) }));
  };
  const updateView = (next: ViewState): void => setView(next);

  return <div className="robot-2d-fallback" data-testid="robot-2d-fallback">
    <div className="robot-2d-fallback-notice" role="status">
      <strong>WebGL indisponible — mode 2D interactif</strong>
      <span>{reason} Les pièces et la sélection restent utilisables.</span>
      <button type="button" onClick={onRetry}>Réessayer WebGL</button>
    </div>
    <div className="robot-2d-fallback-controls" aria-label="Contrôles du viewport 2D">
      <button type="button" onClick={() => updateView({ ...view, scale: Math.min(3, view.scale * 1.2) })} aria-label="Zoom avant"><Plus size={14} /></button>
      <button type="button" onClick={() => updateView({ ...view, scale: Math.max(0.35, view.scale / 1.2) })} aria-label="Zoom arrière"><Minus size={14} /></button>
      <button type="button" onClick={() => setView(INITIAL_VIEW)} aria-label="Recentrer la vue"><Maximize2 size={14} /></button>
      <button type="button" onClick={() => { setView(INITIAL_VIEW); selectPart(null); }} aria-label="Réinitialiser la sélection"><RotateCcw size={14} /></button>
      <span>Molette : zoom · glisser : déplacer · clic : sélectionner</span>
    </div>
    <svg
      className="robot-2d-canvas"
      viewBox="0 0 800 500"
      role="img"
      aria-label="Aperçu 2D interactif des pièces du robot"
      onWheel={zoom}
      onPointerDown={startPan}
      onPointerMove={movePan}
      onPointerUp={endPan}
      onPointerCancel={endPan}
    >
      <defs>
        <pattern id="robot-2d-grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1b2833" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="800" height="500" fill="#05080d" />
      <rect width="800" height="500" fill="url(#robot-2d-grid)" />
      <g transform={`translate(${view.x} ${view.y}) scale(${view.scale}) translate(-400 -250)`}>
        {parts.length === 0 && <text x="400" y="250" textAnchor="middle" className="robot-2d-empty">Aucun élément dans le projet.</text>}
        {parts.map(({ part, position }) => <PartShape2D
          key={part.id}
          part={part}
          position={position}
          selected={selectedPartId === part.id}
          onSelect={selectPart}
        />)}
      </g>
    </svg>
    <div className="robot-2d-selection" aria-live="polite">
      {selected ? <><strong>{selected.name}</strong><span>{selected.dimensions.map((value) => value.toFixed(2)).join(' × ')} · position {selected.position.map((value) => value.toFixed(2)).join(', ')}</span></> : <span>{project.parts.length} pièce(s) · sélectionnez une forme dans l’aperçu</span>}
    </div>
  </div>;
}
