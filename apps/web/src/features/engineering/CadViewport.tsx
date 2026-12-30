import { useEffect, useRef, useState } from 'react';
import type { CadBlueprint } from '@nexus-cad/unified-kernel';
import { CadWorkerClient } from '@nexus-cad/cad-kernel/client';
import type { CadArtifact, CadBuildResult, CadFormat } from '@nexus-cad/cad-kernel';
import {
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
  Vector3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import './CadViewport.css';

interface CadViewportProps {
  blueprint: CadBlueprint;
  onError: (message: string) => void;
  onReady?: (result: CadBuildResult) => void;
}

function download(artifact: CadArtifact): void {
  const blob = typeof artifact.data === 'string'
    ? new Blob([artifact.data], { type: artifact.mimeType })
    : artifact.data instanceof ArrayBuffer
      ? new Blob([artifact.data], { type: artifact.mimeType })
      : new Blob([artifact.data], { type: artifact.mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `nexuscad.${artifact.format}`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function CadViewport({ blueprint, onError, onReady }: CadViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const errorCallback = useRef(onError);
  const readyCallback = useRef(onReady);
  errorCallback.current = onError;
  readyCallback.current = onReady;
  const [run, setRun] = useState(0);
  const [result, setResult] = useState<CadBuildResult | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let client: CadWorkerClient | null = null;
    let renderer: WebGLRenderer | null = null;
    let scene: Scene | null = null;
    let controls: OrbitControls | null = null;
    let frame = 0;
    let resize = (): void => undefined;
    const container = containerRef.current;
    if (!container) return;
    setStatus('loading');
    setError(null);
    setResult(null);

    const fail = (message: string): void => {
      if (disposed) return;
      setStatus('error');
      setError(message);
      errorCallback.current(message);
    };

    const renderMesh = (build: CadBuildResult): void => {
      if (disposed || !container) return;
      try {
        renderer = new WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(container.clientWidth, container.clientHeight);
        renderer.outputColorSpace = SRGBColorSpace;
        renderer.setClearColor(new Color('#111923'));
        container.appendChild(renderer.domElement);
        const currentScene = new Scene();
        scene = currentScene;
        currentScene.background = new Color('#111923');
        const camera = new PerspectiveCamera(45, container.clientWidth / Math.max(1, container.clientHeight), 0.01, 100000);
        currentScene.add(new HemisphereLight(0xffffff, 0x263447, 2));
        const light = new DirectionalLight(0xffffff, 3);
        light.position.set(4, 6, 8);
        currentScene.add(light);
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute(build.mesh.positions, 3));
        geometry.setAttribute('normal', new Float32BufferAttribute(build.mesh.normals, 3));
        geometry.setIndex(build.mesh.indices);
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        const material = new MeshStandardMaterial({
          color: blueprint.material.albedo,
          metalness: blueprint.material.metalness,
          roughness: blueprint.material.roughness,
        });
        const mesh = new Mesh(geometry, material);
        currentScene.add(mesh);
        const box = geometry.boundingBox;
        const center = box?.getCenter(new Vector3()) ?? new Vector3();
        const size = box?.getSize(new Vector3()) ?? new Vector3(2, 2, 2);
        const radius = Math.max(1, size.x, size.y, size.z);
        camera.position.set(center.x + radius * 1.5, center.y + radius * 1.2, center.z + radius * 1.8);
        camera.lookAt(center.x, center.y, center.z);
        controls = new OrbitControls(camera, renderer.domElement);
        controls.target.set(center.x, center.y, center.z);
        controls.update();
        const animate = (): void => {
          if (disposed || !renderer) return;
          controls?.update();
          renderer.render(currentScene, camera);
          frame = requestAnimationFrame(animate);
        };
        animate();
        resize = () => {
          if (!renderer || !container) return;
          renderer.setSize(container.clientWidth, container.clientHeight);
          camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
          camera.updateProjectionMatrix();
        };
        window.addEventListener('resize', resize);
        setResult(build);
        setStatus('ready');
        readyCallback.current?.(build);
      } catch (caught) {
        fail(`Rendu Three.js impossible : ${caught instanceof Error ? caught.message : 'WebGL indisponible'}.`);
      }
    };

    const runWorker = async (): Promise<void> => {
      try {
        client = new CadWorkerClient();
        const build = await client.execute({ blueprint }, ['stl', 'obj', 'glb', 'jscad'], 5_000);
        if (!disposed) renderMesh(build);
      } catch (caught) {
        fail(`CAD worker : ${caught instanceof Error ? caught.message : 'erreur inconnue'}.`);
      }
    };
    void runWorker();

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      client?.dispose();
      controls?.dispose();
      scene?.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      });
      if (renderer) {
        renderer.dispose();
        renderer.domElement.remove();
      }
    };
  }, [blueprint, run]);

  return <section className="cad-viewport" aria-label="Viewport CAD 3D">
    <div className="cad3d-toolbar" aria-label="Exécution et exports CAD 3D">
      <button type="button" className="button button-secondary" onClick={() => setRun((value) => value + 1)} disabled={status === 'loading'}>Recalculer</button>
      {(['stl', 'obj', 'glb', 'jscad'] as CadFormat[]).map((format) => <button key={format} type="button" className="button button-secondary" disabled={!result} onClick={() => {
        const artifact = result?.artifacts.find((item) => item.format === format);
        if (artifact) download(artifact);
      }}>Exporter {format.toUpperCase()}</button>)}
    </div>
    <div ref={containerRef} className="cad-canvas" data-testid="cad-canvas" />
    {status === 'loading' && <p className="cad-status" role="status">Exécution JSCAD dans le worker…</p>}
    {status === 'error' && <p className="cad-status inline-error" role="alert">{error}</p>}
    {status === 'ready' && result && <p className="cad-status" role="status">{result.triangleCount} triangles · bounds réels · exports prêts</p>}
  </section>;
}
