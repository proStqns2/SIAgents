import type { MechanicalBlueprint, MechanicalLink } from '@nexus-cad/unified-kernel';

type Point2 = [number, number];
type Vec3 = [number, number, number];

function project(point: Vec3): Point2 {
  return [(point[0] - point[1]) * 0.8660254, (point[0] + point[1]) * 0.5 - point[2]];
}

function add(point: Vec3, axis: Vec3, amount: number): Vec3 {
  return [point[0] + axis[0] * amount, point[1] + axis[1] * amount, point[2] + axis[2] * amount];
}

function colorFor(link: MechanicalLink, blueprint: MechanicalBlueprint): string {
  const solid = blueprint.solids.find((item) => item.id === link.solidA);
  return blueprint.equivalenceClasses.find((item) => item.id === solid?.equivalenceClassId)?.color ?? '#8796a8';
}

export function MechanicalDrawing({ blueprint }: { blueprint: MechanicalBlueprint }) {
  const projected = blueprint.links.flatMap((link) => {
    const axisEnd = link.axis ? add(link.point, link.axis, 12) : link.point;
    return [project(link.point), project(axisEnd)];
  });
  const xs = projected.map((point) => point[0]);
  const ys = projected.map((point) => point[1]);
  const minX = xs.length ? Math.min(...xs) - 35 : -100;
  const maxX = xs.length ? Math.max(...xs) + 35 : 100;
  const minY = ys.length ? Math.min(...ys) - 35 : -80;
  const maxY = ys.length ? Math.max(...ys) + 35 : 80;
  const width = Math.max(200, maxX - minX);
  const height = Math.max(160, maxY - minY);
  return <div className="mechanical-drawing">
    <svg viewBox={`${minX} ${minY} ${width} ${height}`} role="img" aria-label="Schéma mécanique ISO 3952 non vérifié">
      <title>Schéma mécanique déterministe — Non vérifié ISO 3952</title>
      {blueprint.links.length === 0 && <text x="0" y="0" textAnchor="middle" fill="#8796a8">Aucune liaison à représenter</text>}
      {blueprint.links.map((link) => {
        const [x, y] = project(link.point);
        const color = colorFor(link, blueprint);
        const axisEnd = link.axis ? project(add(link.point, link.axis, 12)) : [x, y] as Point2;
        const unsupported = !['pivot', 'glissiere', 'pivot_glissant', 'helicoidale', 'rotule', 'encastrement'].includes(link.type);
        return <g key={link.id} data-link-id={link.id} data-unsupported={unsupported || undefined}>
          {link.axis && <line x1={x} y1={y} x2={axisEnd[0]} y2={axisEnd[1]} stroke={color} strokeWidth="1.5" strokeDasharray="5 4" />}
          {link.type === 'pivot' || link.type === 'rotule' || link.type === 'pivot_glissant' || link.type === 'helicoidale'
            ? <circle cx={x} cy={y} r="9" fill="none" stroke={color} strokeWidth="2" />
            : null}
          {link.type === 'glissiere' && <rect x={x - 10} y={y - 6} width="20" height="12" fill="none" stroke={color} strokeWidth="2" />}
          {link.type === 'encastrement' && <path d={`M ${x - 12} ${y - 12} h 24 v 24 h -24 Z M ${x - 12} ${y - 4} l 8 -8 M ${x - 12} ${y + 4} l 16 -16 M ${x - 4} ${y + 12} l 16 -16`} fill="none" stroke={color} strokeWidth="1.5" />}
          {unsupported && <text x={x + 12} y={y - 12} fill="#ff8f8f" fontSize="12">non supporté</text>}
          <text x={x + 13} y={y + 18} fill={color} fontSize="11">{link.id}{link.type === 'helicoidale' && link.pitch !== undefined ? ` · pas ${link.pitch}` : ''}</text>
        </g>;
      })}
    </svg>
    <p className="muted">Projection isométrique déterministe · symboles simplifiés · <strong>Non vérifié ISO 3952</strong></p>
  </div>;
}
