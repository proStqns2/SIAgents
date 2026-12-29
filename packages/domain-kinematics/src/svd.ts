export interface SvdRankResult {
  rank: number;
  tolerance: number;
  singularValues: number[];
}

function assertMatrix(matrix: number[][]): void {
  if (matrix.some((row) => row.length !== matrix[0]?.length || row.some((value) => !Number.isFinite(value)))) {
    throw new Error('La matrice SVD doit être rectangulaire et finie.');
  }
}

/**
 * Valeurs singulières par diagonalisation jacobienne de AᵀA.
 * Petites matrices de torseurs uniquement ; le tri est déterministe.
 */
export function singularValues(matrix: number[][]): number[] {
  assertMatrix(matrix);
  const rowCount = matrix.length;
  const columnCount = matrix[0]?.length ?? 0;
  if (rowCount === 0 || columnCount === 0) return [];
  const gram = Array.from({ length: columnCount }, () => Array.from({ length: columnCount }, () => 0));
  for (let i = 0; i < columnCount; i += 1) {
    for (let j = i; j < columnCount; j += 1) {
      let value = 0;
      for (let row = 0; row < rowCount; row += 1) value += (matrix[row]?.[i] ?? 0) * (matrix[row]?.[j] ?? 0);
      gram[i]![j] = value;
      gram[j]![i] = value;
    }
  }
  const maxIterations = Math.max(50, columnCount * columnCount * 100);
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    let p = 0;
    let q = 1;
    let largest = 0;
    for (let i = 0; i < columnCount; i += 1) {
      for (let j = i + 1; j < columnCount; j += 1) {
        const value = Math.abs(gram[i]?.[j] ?? 0);
        if (value > largest) { largest = value; p = i; q = j; }
      }
    }
    const diagonalScale = Math.max(1, ...gram.map((row) => Math.max(...row.map(Math.abs))));
    if (largest <= 1e-14 * diagonalScale || columnCount < 2) break;
    const app = gram[p]?.[p] ?? 0;
    const aqq = gram[q]?.[q] ?? 0;
    const apq = gram[p]?.[q] ?? 0;
    const tau = (aqq - app) / (2 * apq);
    const t = (tau >= 0 ? 1 : -1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;
    for (let k = 0; k < columnCount; k += 1) {
      if (k === p || k === q) continue;
      const gkp = gram[k]?.[p] ?? 0;
      const gkq = gram[k]?.[q] ?? 0;
      const nextP = c * gkp - s * gkq;
      const nextQ = s * gkp + c * gkq;
      gram[k]![p] = nextP;
      gram[p]![k] = nextP;
      gram[k]![q] = nextQ;
      gram[q]![k] = nextQ;
    }
    gram[p]![p] = c * c * app - 2 * s * c * apq + s * s * aqq;
    gram[q]![q] = s * s * app + 2 * s * c * apq + c * c * aqq;
    gram[p]![q] = 0;
    gram[q]![p] = 0;
  }
  return gram.map((row, index) => Math.sqrt(Math.max(0, row[index] ?? 0)))
    .sort((a, b) => b - a);
}

/** Rang numérique SVD avec tolérance relative au plus grand value singulier. */
export function svdRank(matrix: number[][], tolerance = 1e-9): SvdRankResult {
  if (!Number.isFinite(tolerance) || tolerance <= 0) throw new Error('La tolérance SVD doit être strictement positive.');
  const values = singularValues(matrix);
  const largest = values[0] ?? 0;
  const threshold = tolerance * Math.max(1, largest) * Math.max(matrix.length, matrix[0]?.length ?? 0);
  return {
    rank: values.filter((value) => value > threshold).length,
    tolerance: threshold,
    singularValues: values,
  };
}
