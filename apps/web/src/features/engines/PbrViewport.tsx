import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box3,
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PMREMGenerator,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Upload } from '@nexus-cad/icons';

interface PbrViewportProps { onLog?: (message: string, kind?: 'info' | 'error' | 'success') => void }

function disposeObject(object: Object3D | null): void {
  if (!object) return;
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    child.geometry.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.forEach((material) => material.dispose());
  });
}

export function PbrViewport({ onLog }: PbrViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const modelRef = useRef<Object3D | null>(null);
  const cameraRef = useRef<PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const mountedRef = useRef(true);
  const logRef = useRef(onLog);
  logRef.current = onLog;
  const [status, setStatus] = useState<'empty' | 'loading' | 'ready' | 'error'>('empty');
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');

  const log = useCallback((message: string, kind: 'info' | 'error' | 'success' = 'info') => logRef.current?.(message, kind), []);
  const clearModel = useCallback(() => {
    const scene = sceneRef.current;
    if (scene && modelRef.current) scene.remove(modelRef.current);
    disposeObject(modelRef.current);
    modelRef.current = null;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const container = containerRef.current;
    if (!container) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true });
    } catch (caught) {
      setStatus('error');
      setError(`WebGL indisponible : ${caught instanceof Error ? caught.message : 'erreur inconnue'}`);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.setClearColor(new Color('#030406'));
    container.appendChild(renderer.domElement);
    const scene = new Scene();
    scene.background = new Color('#030406');
    sceneRef.current = scene;
    const camera = new PerspectiveCamera(42, container.clientWidth / Math.max(1, container.clientHeight), 0.01, 10000);
    camera.position.set(4, 3, 6);
    cameraRef.current = camera;
    scene.add(new HemisphereLight(0xe5f2ff, 0x101820, 1.5));
    const light = new DirectionalLight(0xffffff, 3);
    light.position.set(4, 7, 5);
    scene.add(light);
    const grid = new GridHelper(20, 20, 0x344256, 0x151b26);
    grid.position.y = -1.01;
    scene.add(grid);
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const environmentTarget: WebGLRenderTarget = pmrem.fromScene(room, 0.04);
    scene.environment = environmentTarget.texture;
    room.dispose();
    pmrem.dispose();
    const controls = new OrbitControls(camera, renderer.domElement);
    controlsRef.current = controls;
    controls.enableDamping = true;
    controls.update();
    let frame = 0;
    const animate = () => {
      controls.update();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(animate);
    };
    animate();
    const resize = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    window.addEventListener('resize', resize);
    return () => {
      mountedRef.current = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      clearModel();
      controls.dispose();
      environmentTarget.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, [clearModel]);

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!extension || !['glb', 'gltf', 'obj', 'stl'].includes(extension)) {
      setError('Format non pris en charge. Utilisez GLB, GLTF, OBJ ou STL.');
      return;
    }
    clearModel();
    setStatus('loading');
    setError(null);
    setFileName(file.name);
    const url = URL.createObjectURL(file);
    try {
      let model: Object3D;
      if (extension === 'glb' || extension === 'gltf') {
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
        model = (await new GLTFLoader().loadAsync(url)).scene;
      } else if (extension === 'obj') {
        const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
        model = await new OBJLoader().loadAsync(url);
      } else {
        const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
        const geometry = await new STLLoader().loadAsync(url);
        model = new Mesh(geometry, new MeshStandardMaterial({ color: '#9bd3ff', metalness: 0.65, roughness: 0.28 }));
      }
      if (!mountedRef.current) {
        disposeObject(model);
        return;
      }
      model.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach((material, index) => {
          if (material instanceof MeshStandardMaterial) {
            material.metalness = Math.max(material.metalness, 0.25);
            material.roughness = Math.min(material.roughness, 0.8);
            material.needsUpdate = true;
          } else {
            const pbr = new MeshStandardMaterial({ color: '#9bd3ff', metalness: 0.65, roughness: 0.28 });
            if (Array.isArray(child.material)) child.material[index] = pbr;
            else child.material = pbr;
          }
        });
      });
      modelRef.current = model;
      sceneRef.current?.add(model);
      const box = new Box3().setFromObject(model);
      const center = box.getCenter(model.position.clone());
      const size = box.getSize(model.position.clone());
      const radius = Math.max(1, size.x, size.y, size.z);
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (camera && controls) {
        camera.position.set(center.x + radius * 1.5, center.y + radius * 1.1, center.z + radius * 1.8);
        controls.target.copy(center);
        camera.lookAt(center);
        controls.update();
      }
      setStatus('ready');
      log(`Modèle PBR importé : ${file.name}. Géométrie réelle chargée dans Three.js.`, 'success');
    } catch (caught) {
      if (!mountedRef.current) return;
      setStatus('error');
      setError(`Import ${extension.toUpperCase()} impossible : ${caught instanceof Error ? caught.message : 'erreur inconnue'}`);
      log(`Import PBR impossible : ${file.name}`, 'error');
    } finally {
      URL.revokeObjectURL(url);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return <div className="pbr-viewport"><div ref={containerRef} className="pbr-viewport-canvas" data-testid="unreal-pbr-viewport" /><div className="pbr-viewport-toolbar"><span>PBR / THREE.JS</span><input ref={fileInputRef} className="sr-only" type="file" accept=".glb,.gltf,.obj,.stl" onChange={(event) => void loadFile(event.target.files?.[0])} /><button type="button" onClick={() => fileInputRef.current?.click()}><Upload size={13} />Importer GLB / OBJ / STL</button></div>{status === 'empty' && <div className="pbr-viewport-empty"><strong>Aucun modèle importé</strong><p>Importez un fichier réel pour afficher un viewport PBR. Aucun cube de démonstration n’est généré.</p></div>}{status === 'loading' && <div className="pbr-viewport-empty" role="status">Chargement de {fileName}…</div>}{status === 'ready' && <div className="pbr-viewport-ready">{fileName} · PBR réel</div>}{error && <div className="pbr-viewport-error" role="alert">{error}</div>}</div>;
}
