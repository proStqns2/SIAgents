export interface ScadDiffLine {
  type: 'context' | 'added' | 'removed';
  text: string;
  oldLine?: number;
  newLine?: number;
}

/** Small deterministic line diff for the HITL inspection panel. */
export function diffScad(before: string, after: string): ScadDiffLine[] {
  if (before === after) return after ? [{ type: 'context', text: after, oldLine: 1, newLine: 1 }] : [];
  const oldLines = before ? before.split('\n') : [];
  const newLines = after ? after.split('\n') : [];
  // Avoid quadratic work on a generated 200 KB model. The full before/after
  // remains available in Inspecter; this compact diff is only a summary.
  if (oldLines.length > 500 || newLines.length > 500) {
    return [
      ...oldLines.slice(0, 20).map((text, index) => ({ type: 'removed' as const, text, oldLine: index + 1 })),
      { type: 'context' as const, text: `… ${oldLines.length} lignes avant / ${newLines.length} lignes après …` },
      ...newLines.slice(0, 20).map((text, index) => ({ type: 'added' as const, text, newLine: index + 1 })),
    ];
  }
  const rows: number[][] = Array.from({ length: oldLines.length + 1 }, () => new Array<number>(newLines.length + 1).fill(0));
  for (let oldIndex = oldLines.length - 1; oldIndex >= 0; oldIndex -= 1) {
    for (let newIndex = newLines.length - 1; newIndex >= 0; newIndex -= 1) {
      rows[oldIndex]![newIndex] = oldLines[oldIndex] === newLines[newIndex]
        ? rows[oldIndex + 1]![newIndex + 1]! + 1
        : Math.max(rows[oldIndex + 1]![newIndex]!, rows[oldIndex]![newIndex + 1]!);
    }
  }
  const result: ScadDiffLine[] = [];
  let oldIndex = 0;
  let newIndex = 0;
  while (oldIndex < oldLines.length || newIndex < newLines.length) {
    if (oldIndex < oldLines.length && newIndex < newLines.length && oldLines[oldIndex] === newLines[newIndex]) {
      result.push({ type: 'context', text: oldLines[oldIndex]!, oldLine: oldIndex + 1, newLine: newIndex + 1 });
      oldIndex += 1;
      newIndex += 1;
    } else if (newIndex < newLines.length && (oldIndex === oldLines.length || rows[oldIndex]![newIndex + 1]! >= rows[oldIndex + 1]![newIndex]!)) {
      result.push({ type: 'added', text: newLines[newIndex]!, newLine: newIndex + 1 });
      newIndex += 1;
    } else if (oldIndex < oldLines.length) {
      result.push({ type: 'removed', text: oldLines[oldIndex]!, oldLine: oldIndex + 1 });
      oldIndex += 1;
    }
  }
  return result;
}
