import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import type { ArcRotateCameraPointersInput } from '@babylonjs/core/Cameras/Inputs/arcRotateCameraPointersInput.js';
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';

import type { ModelPaint } from './game/models/model-paint';
import { FiringPreview } from './model-viewer-firing';
import { createHitVolumeOverlay, createMuzzleMarkers, hitVolumeCorners } from './model-viewer-hit-volumes';
import { loadViewerAsset, type ViewerAsset, type ViewerModelId } from './model-viewer-models';

export { VIEWER_MODELS, type ViewerModelId } from './model-viewer-models';
export type { ModelPaint as ViewerPaint } from './game/models/model-paint';
export type ViewerView = 'front' | 'side' | 'top' | 'reset';

const ZOOM_MIN = 60;
const ZOOM_MAX = 320;
const POLE_CLEARANCE = 0.025;
const VIEWPORT_FILL = 0.84;
const VIEW_ANGLES: Readonly<Record<ViewerView, readonly [alpha: number, beta: number]>> = {
  reset: [Math.PI / 3, Math.PI / 2.85],
  front: [Math.PI / 2, Math.PI / 2],
  side: [0, Math.PI / 2],
  top: [Math.PI / 2, POLE_CLEARANCE],
};

interface ModelViewer {
  readonly preview: FiringPreview | undefined;
  selectModel(id: ViewerModelId): Promise<boolean>;
  setPaint(paint: ModelPaint): void;
  setHitVolumes(visible: boolean): void;
  setMuzzles(visible: boolean): void;
  setView(view: ViewerView): void;
  setZoom(percent: number): void;
  dispose(): void;
}

interface DisplayedModel {
  preview: FiringPreview;
  hitBoxes: readonly Vector3[][];
  overlay?: TransformNode;
  muzzles: readonly TransformNode[];
  markers?: readonly TransformNode[];
  asset: ViewerAsset;
  root: TransformNode;
  corners: readonly Vector3[];
}

export function createModelViewer(
  canvas: HTMLCanvasElement,
  onZoomChange: (zoom: number) => void,
  onFiringChange: (preview: FiringPreview) => void,
): ModelViewer {
  const engine = new Engine(canvas, true, { alpha: true });
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.clearColor = new Color4(0, 0, 0, 0);
  addStudioLights(scene);

  const [alpha, beta] = VIEW_ANGLES.reset;
  const camera = new ArcRotateCamera('inspection-camera', alpha, beta, 8, Vector3.Zero(), scene);
  camera.lowerBetaLimit = POLE_CLEARANCE;
  camera.upperBetaLimit = Math.PI - POLE_CLEARANCE;
  camera.minZ = 0.03;
  camera.panningSensibility = 0;
  camera.wheelDeltaPercentage = 0.04;
  const pointers = camera.inputs.attached.pointers as ArcRotateCameraPointersInput;
  pointers.multiTouchPanAndZoom = false;
  pointers.multiTouchPanning = false;
  pointers.pinchZoom = false;
  camera.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
  camera.attachControl(canvas, false);

  let active: DisplayedModel | undefined;
  let currentRequest = 0;
  let disposed = false;
  let paint: ModelPaint = 'original';
  let fittedRadius = camera.radius;
  let fittedView: ViewerView = 'reset';
  let reportedZoom = 100;
  let pinchDistance: number | undefined;

  const getZoom = () => (100 * fittedRadius) / camera.radius;

  function reportZoom(): void {
    const zoom = Math.round(getZoom());
    if (zoom === reportedZoom) return;
    reportedZoom = zoom;
    onZoomChange(zoom);
  }

  function setZoom(percent: number): void {
    const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, percent));
    camera.inertialRadiusOffset = 0;
    camera.radius = (100 * fittedRadius) / zoom;
    reportZoom();
  }

  function updateFit(corners: readonly Vector3[], zoom: number): void {
    const [orbit, inclination] = VIEW_ANGLES[fittedView];
    fittedRadius = fitDistance(corners, orbit, inclination, camera.fov, engine.getAspectRatio(camera));
    camera.lowerRadiusLimit = (100 * fittedRadius) / ZOOM_MAX;
    camera.upperRadiusLimit = (100 * fittedRadius) / ZOOM_MIN;
    setZoom(zoom);
  }

  function setView(view: ViewerView): void {
    const zoom = view === 'reset' ? 100 : getZoom();
    fittedView = view;
    camera.inertialAlphaOffset = 0;
    camera.inertialBetaOffset = 0;
    [camera.alpha, camera.beta] = VIEW_ANGLES[view];
    if (active) updateFit(active.corners, zoom);
  }

  function onCameraKey(event: KeyboardEvent): void {
    const orbitStep = Math.PI / 18;
    switch (event.key) {
      case 'ArrowLeft':
        camera.alpha -= orbitStep;
        break;
      case 'ArrowRight':
        camera.alpha += orbitStep;
        break;
      case 'ArrowUp':
        camera.beta = Math.max(POLE_CLEARANCE, camera.beta - orbitStep);
        break;
      case 'ArrowDown':
        camera.beta = Math.min(Math.PI - POLE_CLEARANCE, camera.beta + orbitStep);
        break;
      case '+':
      case '=':
        setZoom(getZoom() + 15);
        break;
      case '-':
        setZoom(getZoom() - 15);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  function onPinch(event: TouchEvent): void {
    if (event.targetTouches.length !== 2) {
      pinchDistance = undefined;
      return;
    }

    const first = event.targetTouches[0]!;
    const second = event.targetTouches[1]!;
    const distance = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
    if (event.type === 'touchmove' && pinchDistance !== undefined && pinchDistance > 0) {
      setZoom((getZoom() * distance) / pinchDistance);
    }
    pinchDistance = distance;
    event.preventDefault();
  }

  const resizeObserver = new ResizeObserver(() => {
    const zoom = getZoom();
    engine.resize();
    if (active) updateFit(active.corners, zoom);
  });
  resizeObserver.observe(canvas);
  canvas.addEventListener('keydown', onCameraKey);
  const pinchEvents = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;
  for (const event of pinchEvents) canvas.addEventListener(event, onPinch, { passive: false });
  engine.runRenderLoop(() => {
    const unitsPerPixel = (2 * Math.tan(camera.fov / 2)) / Math.max(1, canvas.clientHeight);
    active?.preview.update(engine.getDeltaTime() / 1000, camera.position, unitsPerPixel);
    // Keep the crosshairs readable across the roster and throughout zoom.
    if (active?.markers && active.markers[0]?.isEnabled()) {
      const primary = active.preview.weapons[0]!;
      for (const [index, marker] of active.markers.entries()) {
        const pixel = unitsPerPixel * Vector3.Distance(camera.position, marker.position);
        // A full-size crosshair would cover the adjacent mouths on a rocket pod.
        const pod =
          active.markers.length > 6 && (primary.kind === 'rocket' || index >= primary.muzzles.length);
        marker.scaling.setAll(pod ? Math.max(2 * pixel, Math.min(7 * pixel, 0.028)) : 9 * pixel);
      }
    }
    scene.render();
    reportZoom();
  });

  return {
    get preview() {
      return active?.preview;
    },
    async selectModel(id) {
      const request = ++currentRequest;
      active?.preview.dispose();
      let asset: ViewerAsset | undefined;
      let root: TransformNode | undefined;
      try {
        asset = await loadViewerAsset(scene, id);
        if (disposed || request !== currentRequest) {
          asset.dispose();
          return false;
        }

        const model = asset.instantiate();
        root = model.root;
        const meshes = root
          .getChildMeshes()
          .filter((mesh) => mesh.isEnabled() && mesh.getTotalVertices() > 0);
        const { target, corners } = measureModel(meshes);
        // Fit both layers up front so toggling the lines never shifts the camera.
        const hitBoxes = hitVolumeCorners(id);
        for (const point of hitBoxes.flat()) corners.push(point.subtract(target));
        asset.applyPaint(paint);

        disposeModel(active);
        const preview = new FiringPreview(model.weapons, onFiringChange);
        active = { asset, ...model, corners, hitBoxes, preview };
        camera.setTarget(target);
        setView('reset');
        return true;
      } catch (error) {
        root?.dispose();
        asset?.dispose();
        if (disposed || request !== currentRequest) return false;
        throw error;
      }
    },
    setPaint(selection) {
      paint = selection;
      active?.asset.applyPaint(paint);
    },
    setHitVolumes(visible) {
      if (!active) return;
      if (visible) active.overlay ??= createHitVolumeOverlay(active.root, active.hitBoxes);
      active.overlay?.setEnabled(visible);
    },
    setMuzzles(visible) {
      if (!active) return;
      if (visible) active.markers ??= createMuzzleMarkers(active.root, active.muzzles);
      for (const marker of active.markers ?? []) marker.setEnabled(visible);
    },
    setView,
    setZoom,
    dispose() {
      if (disposed) return;
      disposed = true;
      resizeObserver.disconnect();
      canvas.removeEventListener('keydown', onCameraKey);
      for (const event of pinchEvents) canvas.removeEventListener(event, onPinch);
      engine.stopRenderLoop();
      disposeModel(active);
      scene.dispose();
      engine.dispose();
    },
  };
}

function measureModel(meshes: readonly AbstractMesh[]): { target: Vector3; corners: Vector3[] } {
  if (meshes.length === 0) throw new Error('The model has no visible geometry.');
  let minimum = new Vector3(Infinity, Infinity, Infinity);
  let maximum = new Vector3(-Infinity, -Infinity, -Infinity);
  const boxes = meshes.map((mesh) => {
    mesh.computeWorldMatrix(true);
    const box = mesh.getBoundingInfo().boundingBox;
    minimum = Vector3.Minimize(minimum, box.minimumWorld);
    maximum = Vector3.Maximize(maximum, box.maximumWorld);
    return box;
  });
  const target = Vector3.Center(minimum, maximum);
  return { target, corners: boxes.flatMap((box) => box.vectorsWorld.map((point) => point.subtract(target))) };
}

function fitDistance(
  corners: readonly Vector3[],
  orbit: number,
  inclination: number,
  fov: number,
  aspect: number,
): number {
  const cosOrbit = Math.cos(orbit);
  const sinOrbit = Math.sin(orbit);
  const sinInclination = Math.sin(inclination);
  const towardCamera = new Vector3(
    cosOrbit * sinInclination,
    Math.cos(inclination),
    sinOrbit * sinInclination,
  );
  const sideways = new Vector3(sinOrbit, 0, -cosOrbit);
  const up = Vector3.Cross(towardCamera, sideways);
  const halfHeightPerUnit = VIEWPORT_FILL * Math.tan(fov / 2);
  const halfWidthPerUnit = halfHeightPerUnit * Math.max(0.01, aspect);
  let distance = 0.1;
  for (const corner of corners) {
    const depth = Vector3.Dot(corner, towardCamera);
    const widthDistance = Math.abs(Vector3.Dot(corner, sideways)) / halfWidthPerUnit;
    const heightDistance = Math.abs(Vector3.Dot(corner, up)) / halfHeightPerUnit;
    // The corner must be in front of the camera and within both sides of its padded frustum.
    distance = Math.max(distance, depth + Math.max(widthDistance, heightDistance, 0.06));
  }
  return distance;
}

function addStudioLights(scene: Scene): void {
  const ambient = new HemisphericLight('inspection-fill', new Vector3(0, 1, 0), scene);
  ambient.intensity = 0.85;
  ambient.groundColor = new Color3(0.46, 0.46, 0.46);
  const key = new DirectionalLight('inspection-key', new Vector3(-0.65, -1, -0.5), scene);
  key.intensity = 1.65;
  const rim = new DirectionalLight('inspection-rim', new Vector3(0.3, -0.4, 0.75), scene);
  rim.intensity = 0.6;
}

function disposeModel(model: DisplayedModel | undefined): void {
  model?.preview.dispose();
  model?.root.dispose();
  model?.asset.dispose();
}
