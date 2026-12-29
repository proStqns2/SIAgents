import { z } from 'zod';

export const Vec2Schema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

export const LineStyleSchema = z.enum(['solid', 'dashed', 'dashdot', 'dotted']);
export type LineStyle = z.infer<typeof LineStyleSchema>;

const EntityBase = {
  id: z.string().min(1),
  layerId: z.string().min(1),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  lineWeight: z.number().min(0.05).max(2.0),
  lineStyle: LineStyleSchema,
};

export const LineEntitySchema = z.object({
  ...EntityBase,
  kind: z.literal('line'),
  start: Vec2Schema,
  end: Vec2Schema,
});

export const PolylineEntitySchema = z.object({
  ...EntityBase,
  kind: z.literal('polyline'),
  points: z.array(Vec2Schema).min(2),
  closed: z.boolean(),
});

export const CircleEntitySchema = z.object({
  ...EntityBase,
  kind: z.literal('circle'),
  center: Vec2Schema,
  radius: z.number().positive().finite(),
});

export const ArcEntitySchema = z.object({
  ...EntityBase,
  kind: z.literal('arc'),
  center: Vec2Schema,
  radius: z.number().positive().finite(),
  /** Angles en radians, sens trigonométrique. */
  startAngle: z.number().finite(),
  endAngle: z.number().finite(),
});

export const PointEntitySchema = z.object({
  ...EntityBase,
  kind: z.literal('point'),
  position: Vec2Schema,
});

export const TextEntitySchema = z.object({
  ...EntityBase,
  kind: z.literal('text'),
  position: Vec2Schema,
  content: z.string().min(1).max(512),
  height: z.number().positive().finite(),
  rotation: z.number().finite(),
});

export const EntitySchema = z.discriminatedUnion('kind', [
  LineEntitySchema,
  PolylineEntitySchema,
  CircleEntitySchema,
  ArcEntitySchema,
  PointEntitySchema,
  TextEntitySchema,
]);

export type LineEntity = z.infer<typeof LineEntitySchema>;
export type PolylineEntity = z.infer<typeof PolylineEntitySchema>;
export type CircleEntity = z.infer<typeof CircleEntitySchema>;
export type ArcEntity = z.infer<typeof ArcEntitySchema>;
export type PointEntity = z.infer<typeof PointEntitySchema>;
export type TextEntity = z.infer<typeof TextEntitySchema>;
export type Entity = z.infer<typeof EntitySchema>;
export type EntityKind = Entity['kind'];
