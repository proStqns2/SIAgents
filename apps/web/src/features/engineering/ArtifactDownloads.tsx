import type { EngineeringArtifact, EngineeringArtifactResult } from '@nexus-cad/unified-kernel';

interface ArtifactDownloadsProps {
  result: EngineeringArtifactResult;
  onError?: (message: string) => void;
}

export function artifactBytes(artifact: Pick<EngineeringArtifact, 'dataBase64'>): Uint8Array {
  const binary = atob(artifact.dataBase64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function download(artifact: EngineeringArtifact): void {
  const bytes = artifactBytes(artifact);
  const url = URL.createObjectURL(new Blob([bytes], { type: artifact.mimeType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `nexuscad.${artifact.format}`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function ArtifactDownloads({ result, onError }: ArtifactDownloadsProps) {
  const png = result.artifacts.find((artifact) => artifact.format === 'png');
  return <section className="hitl-panel artifact-panel" aria-label="Artefacts générés après acceptation" data-testid="engineering-artifacts">
    <div className="panel-heading"><div><p className="eyebrow">Pipeline serveur · posthitl</p><h2>Modèle et image prêts</h2></div><span className="status-badge status-success">Accepté</span></div>
    <p className="muted">Fichiers calculés depuis le maillage JSCAD validé · SHA-256 {result.blueprintDigest.slice(0, 12)}… · {result.triangleCount} triangles.</p>
    {png && <img className="artifact-preview" src={`data:image/png;base64,${png.dataBase64}`} alt="Aperçu PNG du modèle accepté" />}
    <div className="toolbar">{result.artifacts.map((artifact) => <button
      type="button"
      className="button button-secondary"
      key={artifact.format}
      onClick={() => {
        try { download(artifact); } catch (error) { onError?.(error instanceof Error ? error.message : 'Téléchargement impossible.'); }
      }}
    >Télécharger {artifact.format.toUpperCase()}</button>)}</div>
  </section>;
}
