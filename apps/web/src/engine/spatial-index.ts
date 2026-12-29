import { intersects, type BBox, type Entity } from '@nexus-cad/unified-kernel';
import { entityBBox } from '../lib/entities';

/**
 * Index spatial à grille uniforme. Les entités qui occupent trop de cellules
 * sont conservées dans une liste séparée et testées par leur boîte englobante :
 * aucune entité longue ne disparaît des résultats de sélection.
 */
export class SpatialIndex {
  private cells = new Map<string, Entity[]>();
  private oversized: Entity[] = [];
  private entities = new Set<Entity>();
  private cellSize: number;
  private readonly preferredCellSize: number;
  private readonly maxCellsPerEntity = 4096;

  constructor(entities: readonly Entity[], targetCellSize = 16) {
    this.preferredCellSize = targetCellSize;
    this.cellSize = targetCellSize;
    this.rebuild(entities);
  }

  private key(ix: number, iy: number): string {
    return `${ix}:${iy}`;
  }

  private cellRange(box: BBox): { minX: number; minY: number; maxX: number; maxY: number } {
    return {
      minX: Math.floor(box.minX / this.cellSize),
      minY: Math.floor(box.minY / this.cellSize),
      maxX: Math.floor(box.maxX / this.cellSize),
      maxY: Math.floor(box.maxY / this.cellSize),
    };
  }

  rebuild(entities: readonly Entity[]): void {
    this.cells.clear();
    this.oversized = [];
    this.entities.clear();
    if (entities.length === 0) {
      this.cellSize = this.preferredCellSize;
      return;
    }
    this.cellSize = Math.max(0.5, this.preferredCellSize);
    for (const entity of entities) this.insert(entity);
  }

  insert(entity: Entity): void {
    this.entities.add(entity);
    const range = this.cellRange(entityBBox(entity));
    const spanX = range.maxX - range.minX + 1;
    const spanY = range.maxY - range.minY + 1;
    if (spanX * spanY > this.maxCellsPerEntity) {
      this.oversized.push(entity);
      return;
    }
    for (let ix = range.minX; ix <= range.maxX; ix += 1) {
      for (let iy = range.minY; iy <= range.maxY; iy += 1) {
        this.push(this.key(ix, iy), entity);
      }
    }
  }

  private push(key: string, entity: Entity): void {
    const bucket = this.cells.get(key);
    if (bucket) bucket.push(entity);
    else this.cells.set(key, [entity]);
  }

  queryRadius(point: { x: number; y: number }, radius: number): Entity[] {
    return this.queryBox({
      minX: point.x - radius,
      minY: point.y - radius,
      maxX: point.x + radius,
      maxY: point.y + radius,
    });
  }

  queryBox(box: BBox): Entity[] {
    const result = new Set<Entity>();
    for (const entity of this.oversized) {
      if (intersects(entityBBox(entity), box)) result.add(entity);
    }
    const range = this.cellRange(box);
    for (let ix = range.minX; ix <= range.maxX; ix += 1) {
      for (let iy = range.minY; iy <= range.maxY; iy += 1) {
        const bucket = this.cells.get(this.key(ix, iy));
        if (!bucket) continue;
        for (const entity of bucket) result.add(entity);
      }
    }
    return [...result];
  }

  get size(): number {
    return this.entities.size;
  }
}
