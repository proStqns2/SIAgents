import { Bounds, OrbitControls } from '@react-three/drei';
import { Canvas, useLoader } from '@react-three/fiber';
import { Suspense, useEffect, useState } from 'react';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { JobArtifact } from '@nexus-cad/unified-kernel';
import { WebGLBoundary } from '../../components/WebGLBoundary';
import { artifactBytes } from './ArtifactDownloads';

function Model({ url }: { url: string }) {
  const gltf = useLoader(GLTFLoader, url);
  return <Bounds fit clip observe margin={1.25}><primitive object={gltf.scene} /></Bounds>;
}

export function GlbViewport({ artifact, png }: { artifact: JobArtifact; png?: JobArtifact }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const blob = new Blob([artifactBytes(artifact)], { type: artifact.mimeType });
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => { URL.revokeObjectURL(next); setUrl(null); };
  }, [artifact]);

  return <div className="job-glb-viewport" data-testid="job-glb-viewport">
    {!url ? <p role="status">Préparation du GLB réel…</p> : <WebGLBoundary fallback={(message, retry) => <div className="job-glb-fallback" role="status">
      <p>{message} L’aperçu 2D ci-dessous provient du même maillage compilé.</p>
      {png && <img src={`data:image/png;base64,${png.dataBase64}`} alt="Aperçu 2D du GLB compilé" />}
      <button type="button" className="button button-secondary" onClick={retry}>Réessayer WebGL</button>
    </div>}>
      <Canvas camera={{ position: [180, 140, 180], fov: 45, near: 0.1, far: 100_000 }}>
        <ambientLight intensity={1.4} />
        <directionalLight position={[100, 180, 120]} intensity={2.5} />
        <Suspense fallback={null}><Model url={url} /></Suspense>
        <OrbitControls makeDefault />
      </Canvas>
    </WebGLBoundary>}
  </div>;
}
