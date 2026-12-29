/** Le chemin Stockage doit être projet/membre/fichier, sans traversée. */
export function isAssetPathForProject(path: string, projectId: string): boolean {
  const segments = path.split('/');
  return segments.length === 3
    && segments[0] === projectId
    && Boolean(segments[1])
    && Boolean(segments[2]);
}
