import type { JobArtifact, JobResult } from '@nexus-cad/unified-kernel';
import { artifactBytes } from './ArtifactDownloads';
import { GlbViewport } from './GlbViewport';

function download(artifact: JobArtifact): void {
  const url = URL.createObjectURL(new Blob([artifactBytes(artifact)], { type: artifact.mimeType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `siagents.${artifact.format}`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function JobResultPanel({ result }: { result: JobResult }) {
  const glb = result.artifacts.find((artifact) => artifact.format === 'glb');
  const png = result.artifacts.find((artifact) => artifact.format === 'png');
  return <section className="job-result-panel" aria-label="Résultat du job de génération" data-testid="job-result-panel">
    <div className="panel-heading"><div><p className="eyebrow">Job SSE · code-first · compilation validée</p><h2>{result.blueprint?.title ?? 'Résultat du job'}</h2></div><span className={`status-badge ${result.status === 'succeeded' ? 'status-success' : 'status-error'}`}>{result.status}</span></div>
    <p className="muted">jobId <code>{result.jobId}</code> · moteur {result.engine} · {result.metrics.cacheHit ? 'cache hit SHA-256' : 'compilation initiale'}</p>
    {result.status === 'failed' && result.error && <p className="inline-error" role="alert">{result.error.code} : {result.error.message}</p>}
    {result.status === 'succeeded' && <>
      <div className="job-metrics" aria-label="Métriques du maillage">
        <span>Triangles <strong>{result.metrics.triangles}</strong></span>
        <span>Volume <strong>{result.metrics.volumeMm3 == null ? 'Non vérifié' : `${result.metrics.volumeMm3.toFixed(2)} mm³`}</strong></span>
        <span>Manifold <strong>{result.metrics.manifold == null ? 'Non vérifié' : result.metrics.manifold ? 'Oui' : 'Non'}</strong></span>
        <span>Réparations <strong>{result.metrics.repairAttempts}/3</strong></span>
        <span>Durée <strong>{result.metrics.durationMs.toFixed(0)} ms</strong></span>
      </div>
      {glb && <GlbViewport artifact={glb} png={png} />}
      <div className="toolbar" aria-label="Téléchargements du job">{result.artifacts.map((artifact) => <button key={artifact.format} type="button" className="button button-secondary" onClick={() => download(artifact)}>Télécharger {artifact.format.toUpperCase()}</button>)}</div>
      <details className="job-source"><summary>Inspecter le source paramétrique et les logs</summary><pre>{result.sourceCode}</pre><pre>{result.logs.join('\n')}</pre></details>
    </>}
  </section>;
}
