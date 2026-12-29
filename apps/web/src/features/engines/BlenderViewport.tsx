import { useEffect, useRef, useState } from 'react';
import type { CadBlueprint } from '@nexus-cad/unified-kernel';
import type { CadBuildResult } from '@nexus-cad/cad-kernel';
import {
  AxesHelper,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  GridHelper,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  Plane,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';

export type BlenderMode = 'object' | 'edit' | 'sculpt';
export type BlenderTool = 'move' | 'rotate' | 'scale';
export interface BlenderTransform {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

interface BlenderViewportProps {
  result: CadBuildResult | null;
  blueprint: CadBlueprint | null;
  mode: BlenderMode;
  tool: BlenderTool;
  transform: BlenderTransform;
  visible: boolean;
  material: CadBlueprint['material'];
  onTransformChange: (transform: BlenderTransform) => void;
  onMeshReady: (mesh: Mesh | null) => void;
  onMessage: (message: string) => void;
}

const identityTransform = (): BlenderTransform => ({
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
});

function disposeMesh(mesh: Mesh | null): void {
  if (!mesh) return;
  mesh.geometry.dispose();
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  materials.forEach((material) => material.dispose());
}

export function BlenderViewport({
  result,
  blueprint,
  mode,
  tool,
  transform,
  visible,
  material,
  onTransformChange,
  onMeshReady,
  onMessage,
}: BlenderViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const meshRef = useRef<Mesh | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);
  const orbitControlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<PerspectiveCamera | null>(null);
  const transformChangeRef = useRef(onTransformChange);
  const meshReadyRef = useRef(onMeshReady);
  const messageRef = useRef(onMessage);
  const modeRef = useRef(mode);
  const interactionRef = useRef<{
    mode: Exclude<BlenderMode, 'object'>;
    pointerId: number;
    vertexIndex?: number;
    plane?: Plane;
    normal?: Vector3;
  } | null>(null);
  modeRef.current = mode;
  transformChangeRef.current = onTransformChange;
  meshReadyRef.current = onMeshReady;
  messageRef.current = onMessage;
  const [renderError, setRenderError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await viewportRef.current?.requestFullscreen();
    } catch (error) {
      messageRef.current(`Plein écran indisponible : ${error instanceof Error ? error.message : 'erreur inconnue'}`);
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: false });
    } catch (error) {
      setRenderError(`WebGL indisponible : ${error instanceof Error ? error.message : 'erreur inconnue'}`);
      return;
    }
    setRenderError(null);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.setClearColor(new Color('#030406'));
    container.appendChild(renderer.domElement);

    const scene = new Scene();
    scene.background = new Color('#030406');
    sceneRef.current = scene;
    const camera = new PerspectiveCamera(42, container.clientWidth / Math.max(1, container.clientHeight), 0.01, 1000);
    camera.position.set(4, 3, 6);
    cameraRef.current = camera;
    scene.add(new HemisphereLight(0xd8eaff, 0x101820, 1.8));
    const keyLight = new DirectionalLight(0xffffff, 3.2);
    keyLight.position.set(4, 7, 5);
    scene.add(keyLight);
    const grid = new GridHelper(20, 20, 0x344256, 0x151b26);
    grid.position.y = -1.01;
    scene.add(grid);
    const axes = new AxesHelper(1.25);
    axes.position.y = -1;
    scene.add(axes);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.target.set(0, 0, 0);
    orbit.update();
    orbitControlsRef.current = orbit;
    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setMode('translate');
    transformControls.enabled = false;
    scene.add(transformControls.getHelper());
    transformControlsRef.current = transformControls;
    const objectChanged = () => {
      const mesh = meshRef.current;
      if (!mesh) return;
      transformChangeRef.current({
        position: [mesh.position.x, mesh.position.y, mesh.position.z],
        rotation: [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z],
        scale: [mesh.scale.x, mesh.scale.y, mesh.scale.z],
      });
    };
    transformControls.addEventListener('objectChange', objectChanged);

    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const setPointer = (event: PointerEvent) => {
      const bounds = renderer.domElement.getBoundingClientRect();
      pointer.set(((event.clientX - bounds.left) / Math.max(1, bounds.width)) * 2 - 1, -((event.clientY - bounds.top) / Math.max(1, bounds.height)) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
    };
    const hitMesh = () => {
      const mesh = meshRef.current;
      if (!mesh) return null;
      return raycaster.intersectObject(mesh, false)[0] ?? null;
    };
    const updateGeometry = (mesh: Mesh) => {
      mesh.geometry.computeVertexNormals();
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();
      mesh.geometry.getAttribute('position').needsUpdate = true;
    };
    const sculptAt = (worldPoint: Vector3, localNormal: Vector3) => {
      const mesh = meshRef.current;
      if (!mesh) return;
      const localPoint = mesh.worldToLocal(worldPoint.clone());
      const positions = mesh.geometry.getAttribute('position');
      const radius = Math.max(0.12, (mesh.geometry.boundingSphere?.radius ?? 1) * 0.2);
      const strength = Math.max(0.01, (mesh.geometry.boundingSphere?.radius ?? 1) * 0.045);
      const normal = localNormal.clone().normalize();
      for (let index = 0; index < positions.count; index += 1) {
        const vertex = new Vector3(positions.getX(index), positions.getY(index), positions.getZ(index));
        const distance = vertex.distanceTo(localPoint);
        if (distance > radius) continue;
        const falloff = 1 - distance / radius;
        positions.setXYZ(index, vertex.x + normal.x * strength * falloff, vertex.y + normal.y * strength * falloff, vertex.z + normal.z * strength * falloff);
      }
      updateGeometry(mesh);
    };
    const onPointerDown = (event: PointerEvent) => {
      const currentMode = modeRef.current;
      if (currentMode === 'object') return;
      const mesh = meshRef.current;
      if (!mesh) return;
      setPointer(event);
      const hit = hitMesh();
      if (!hit) return;
      event.preventDefault();
      event.stopPropagation();
      renderer.domElement.setPointerCapture(event.pointerId);
      if (currentMode === 'edit' && hit.face) {
        const localPoint = mesh.worldToLocal(hit.point.clone());
        const positions = mesh.geometry.getAttribute('position');
        let vertexIndex = 0;
        let nearest = Number.POSITIVE_INFINITY;
        for (let index = 0; index < positions.count; index += 1) {
          const distance = new Vector3(positions.getX(index), positions.getY(index), positions.getZ(index)).distanceToSquared(localPoint);
          if (distance < nearest) { nearest = distance; vertexIndex = index; }
        }
        const plane = new Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new Vector3()).negate(), hit.point);
        interactionRef.current = { mode: 'edit', pointerId: event.pointerId, vertexIndex, plane };
      } else if (currentMode === 'sculpt') {
        const normal = hit.face?.normal.clone() ?? new Vector3(0, 1, 0);
        interactionRef.current = { mode: 'sculpt', pointerId: event.pointerId, normal };
        sculptAt(hit.point, normal);
      }
    };
    const onPointerMove = (event: PointerEvent) => {
      const interaction = interactionRef.current;
      if (!interaction || interaction.pointerId !== event.pointerId) return;
      const mesh = meshRef.current;
      if (!mesh) return;
      event.preventDefault();
      setPointer(event);
      if (interaction.mode === 'edit' && interaction.plane && interaction.vertexIndex !== undefined) {
        const target = new Vector3();
        if (!raycaster.ray.intersectPlane(interaction.plane, target)) return;
        const localTarget = mesh.worldToLocal(target);
        const positions = mesh.geometry.getAttribute('position');
        positions.setXYZ(interaction.vertexIndex, localTarget.x, localTarget.y, localTarget.z);
        updateGeometry(mesh);
      } else if (interaction.mode === 'sculpt') {
        const hit = hitMesh();
        if (hit) sculptAt(hit.point, hit.face?.normal.clone() ?? interaction.normal ?? new Vector3(0, 1, 0));
      }
    };
    const onPointerUp = (event: PointerEvent) => {
      if (interactionRef.current?.pointerId !== event.pointerId) return;
      interactionRef.current = null;
      if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);

    let frame = 0;
    const animate = () => {
      orbit.update();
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
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      interactionRef.current = null;
      transformControls.removeEventListener('objectChange', objectChanged);
      transformControls.detach();
      transformControls.dispose();
      orbit.dispose();
      const currentMesh = meshRef.current;
      if (currentMesh) {
        scene.remove(currentMesh);
        disposeMesh(currentMesh);
      }
      meshRef.current = null;
      meshReadyRef.current(null);
      scene.traverse((object) => {
        if (object instanceof Mesh && object !== currentMesh) disposeMesh(object as Mesh);
      });
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
      transformControlsRef.current = null;
      orbitControlsRef.current = null;
      cameraRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    const controls = transformControlsRef.current;
    const camera = cameraRef.current;
    const orbit = orbitControlsRef.current;
    if (meshRef.current) {
      scene?.remove(meshRef.current);
      disposeMesh(meshRef.current);
      meshRef.current = null;
      meshReadyRef.current(null);
    }
    controls?.detach();
    if (!result || !blueprint || !scene || !camera || !orbit) return;
    try {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(result.mesh.positions, 3));
      geometry.setAttribute('normal', new Float32BufferAttribute(result.mesh.normals, 3));
      geometry.setIndex(result.mesh.indices);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const material = new MeshStandardMaterial({
        color: blueprint.material.albedo,
        metalness: blueprint.material.metalness,
        roughness: blueprint.material.roughness,
      });
      const mesh = new Mesh(geometry, material);
      mesh.name = 'JSCAD geometry';
      scene.add(mesh);
      meshRef.current = mesh;
      meshReadyRef.current(mesh);
      if (modeRef.current === 'object') controls?.attach(mesh);
      const box = geometry.boundingBox;
      const center = box?.getCenter(mesh.position.clone()) ?? mesh.position.clone();
      const size = box?.getSize(mesh.position.clone()) ?? mesh.position.clone().set(2, 2, 2);
      const radius = Math.max(1, size.x, size.y, size.z);
      camera.position.set(center.x + radius * 1.5, center.y + radius * 1.1, center.z + radius * 1.8);
      orbit.target.copy(center);
      camera.lookAt(center);
      orbit.update();
      transformChangeRef.current(identityTransform());
    } catch (error) {
      messageRef.current(`Viewport : ${error instanceof Error ? error.message : 'géométrie illisible'}`);
    }
  }, [result, blueprint]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.position.fromArray(transform.position);
    mesh.rotation.set(transform.rotation[0], transform.rotation[1], transform.rotation[2]);
    mesh.scale.fromArray(transform.scale);
  }, [transform]);

  useEffect(() => {
    const controls = transformControlsRef.current;
    if (!controls) return;
    controls.setMode(tool === 'move' ? 'translate' : tool === 'rotate' ? 'rotate' : 'scale');
    controls.enabled = Boolean(meshRef.current) && mode === 'object';
    if (mode === 'object' && meshRef.current) controls.attach(meshRef.current);
    else controls.detach();
    if (orbitControlsRef.current) orbitControlsRef.current.enabled = mode === 'object';
  }, [tool, mode, result]);

  useEffect(() => {
    if (meshRef.current) meshRef.current.visible = visible;
  }, [visible, result]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    materials.forEach((item) => {
      if (!(item instanceof MeshStandardMaterial)) return;
      item.color.set(material.albedo);
      item.metalness = material.metalness;
      item.roughness = material.roughness;
      item.needsUpdate = true;
    });
  }, [material, result]);

  return (
    <div ref={viewportRef} className="blender-viewport" aria-label="Viewport Three.js Blender">
      <div ref={containerRef} className="blender-viewport-canvas" data-testid="blender-viewport" />
      <button type="button" className="blender-fullscreen-button" onClick={() => void toggleFullscreen()}>{fullscreen ? 'Quitter le plein écran' : 'Plein écran'}</button>
      <div className="blender-viewport-hud"><span>{mode.toUpperCase()} MODE</span><span>{tool === 'move' ? 'G · MOVE' : tool === 'rotate' ? 'R · ROTATE' : 'S · SCALE'}</span></div>
      {!result && <div className="blender-viewport-empty"><BoxPlaceholder /><strong>Aucune géométrie compilée</strong><p>Écrivez un source JSCAD puis lancez Compiler pour créer le maillage réel.</p></div>}
      {mode === 'edit' && <div className="blender-sculpt-note">Edit : cliquez un sommet puis glissez pour le déplacer sur le plan de la caméra.</div>}
      {mode === 'sculpt' && <div className="blender-sculpt-note">Sculpt : glissez sur le maillage pour déformer les sommets et recalculer les normales.</div>}
      {renderError && <div className="blender-viewport-error" role="alert">{renderError}</div>}
    </div>
  );
}

function BoxPlaceholder() {
  return <span className="blender-empty-cube" aria-hidden="true">◇</span>;
}
