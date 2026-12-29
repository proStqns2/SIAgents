export interface BlueprintDiffEntry {
  path: string;
  kind: 'added' | 'removed' | 'changed';
  before: unknown;
  after: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function compare(before: unknown, after: unknown, path: string, entries: BlueprintDiffEntry[]): void {
  if (JSON.stringify(before) === JSON.stringify(after)) return;
  if (isRecord(before) && isRecord(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of keys) {
      compare(before[key], after[key], path ? `${path}.${key}` : key, entries);
    }
    return;
  }
  if (Array.isArray(before) && Array.isArray(after)) {
    const length = Math.max(before.length, after.length);
    for (let index = 0; index < length; index += 1) {
      compare(before[index], after[index], `${path}.${index}`, entries);
    }
    return;
  }
  entries.push({
    path: path || 'root',
    kind: before === undefined ? 'added' : after === undefined ? 'removed' : 'changed',
    before,
    after,
  });
}

export function diffBlueprints(before: unknown, after: unknown): BlueprintDiffEntry[] {
  const entries: BlueprintDiffEntry[] = [];
  compare(before, after, '', entries);
  return entries;
}
