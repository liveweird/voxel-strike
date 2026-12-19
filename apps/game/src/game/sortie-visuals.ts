import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type {
  ProjectileSnapshot,
  SortieEvent,
  SortieSnapshot,
  ThreatSnapshot,
  WorldVector3,
} from '@voxel-strike/contracts';
import type { SortiePresentation } from './sortie-replay';
import { surfaceHeight } from '@voxel-strike/voxels';

const MAX_TRACERS = 28;
const MAX_IMPACT_FLASHES = 20;

export interface SortieVisuals {
  update(snapshot: SortieSnapshot, frameSeconds: number, timeSeconds: number): void;
  consumeEvents(events: readonly SortieEvent[]): void;
  dispose(): void;
}

interface TurretView {
  id: string;
  root: TransformNode;
  swivel: TransformNode;
  beam: Mesh;
  coil: Mesh;
  armoredParts: readonly Mesh[];
  x: number;
  z: number;
  groundY: number;
  destroyed: boolean;
  damageFlashSeconds: number;
}

interface ScoutView {
  id: string;
  root: TransformNode;
  swivel: TransformNode;
  beam: Mesh;
  coil: Mesh;
  armoredParts: readonly Mesh[];
  x: number;
  z: number;
  groundY: number;
  destroyed: boolean;
  damageFlashSeconds: number;
}

interface SupplyView {
  id: string;
  root: TransformNode;
  crate: TransformNode;
  ring: Mesh;
  x: number;
  z: number;
  groundY: number;
  collected: boolean;
}

interface ObjectiveView {
  id: string;
  type: 'rescue' | 'retrieve';
  root: TransformNode;
  subject: TransformNode;
  ring: Mesh;
  x: number;
  z: number;
  groundY: number;
  complete: boolean;
}

interface ExtractionView {
  root: TransformNode;
  ring: Mesh;
  beacon: Mesh;
  x: number;
  z: number;
  groundY: number;
}

interface ProjectileView {
  id: string;
  kind: ProjectileSnapshot['kind'];
  root: TransformNode;
  shadowMeshes: readonly AbstractMesh[];
}

interface TransientView {
  mesh: Mesh;
  remainingSeconds: number;
  durationSeconds: number;
}

interface VisualMaterials {
  olive: StandardMaterial;
  sand: StandardMaterial;
  dark: StandardMaterial;
  burned: StandardMaterial;
  hostile: StandardMaterial;
  hostileBeam: StandardMaterial;
  objective: StandardMaterial;
  rescue: StandardMaterial;
  supply: StandardMaterial;
  extraction: StandardMaterial;
  inactive: StandardMaterial;
  complete: StandardMaterial;
  rocket: StandardMaterial;
  rocketFlame: StandardMaterial;
  projectile: StandardMaterial;
  impact: StandardMaterial;
}

/** Presentation-only Babylon adapter for one generated sortie. */
export function createSortieVisuals(
  scene: Scene,
  shadows: ShadowGenerator,
  generated: SortiePresentation,
): SortieVisuals {
  const materials = createMaterials(scene);
  const shadowMeshes = new Set<AbstractMesh>();
  const turrets = new Map<string, TurretView>();
  const scouts = new Map<string, ScoutView>();
  const supplies = new Map<string, SupplyView>();
  const objectives = new Map<string, ObjectiveView>();
  const projectiles = new Map<string, ProjectileView>();
  const completedObjectives = new Set<string>();
  const destroyedActors = new Set<string>();
  const collectedSupplies = new Set<string>();
  const tracers = createTracerPool(scene, materials.rocketFlame);
  const impacts = createImpactPool(scene, materials.impact);
  let tracerCursor = 0;
  let impactCursor = 0;
  let disposed = false;
  let sortieComplete = false;

  const registerShadow = <T extends AbstractMesh>(mesh: T): T => {
    shadows.addShadowCaster(mesh, false);
    shadowMeshes.add(mesh);
    return mesh;
  };

  for (const threat of generated.combat.threats ?? []) {
    const groundY = queryGround(
      generated,
      threat.position.x,
      threat.position.z,
      threat.position.y - threat.radius,
    );
    if (threat.patrol?.kind === 'scout-loop') {
      const firstDestination = threat.patrol.waypoints[1] ?? threat.patrol.waypoints[0];
      const heading = firstDestination
        ? Math.atan2(firstDestination.x - threat.position.x, firstDestination.z - threat.position.z)
        : 0;
      const view = createScout(
        scene,
        materials,
        threat.id,
        threat.position.x,
        groundY,
        threat.position.z,
        heading,
      );
      for (const mesh of view.armoredParts) registerShadow(mesh);
      scouts.set(threat.id, view);
      continue;
    }
    const view = createTurret(scene, materials, threat.id, threat.position.x, groundY, threat.position.z);
    for (const mesh of view.armoredParts) registerShadow(mesh);
    turrets.set(threat.id, view);
  }

  for (const supply of generated.combat.supplies ?? []) {
    const groundY = queryGround(generated, supply.position.x, supply.position.z, supply.position.y);
    const view = createSupply(scene, materials, supply.id, supply.position.x, groundY, supply.position.z);
    for (const mesh of view.crate.getChildMeshes()) registerShadow(mesh);
    supplies.set(supply.id, view);
  }

  for (const objective of generated.mission.objectives) {
    if (objective.type === 'destroy') continue;
    const position = objective.pickupPosition;
    const groundY = queryGround(generated, position.x, position.z, position.y);
    const view = createObjective(
      scene,
      materials,
      objective.id,
      objective.type,
      position.x,
      groundY,
      position.z,
    );
    for (const mesh of view.subject.getChildMeshes()) registerShadow(mesh);
    objectives.set(objective.id, view);
  }

  const extractionPosition = generated.mission.extractionPosition;
  const extraction = createExtraction(
    scene,
    materials,
    extractionPosition.x,
    queryGround(generated, extractionPosition.x, extractionPosition.z, extractionPosition.y),
    extractionPosition.z,
  );

  function activateTracer(origin: WorldVector3, direction: WorldVector3, length: number): void {
    const slot = tracers[tracerCursor % tracers.length];
    tracerCursor = (tracerCursor + 1) % tracers.length;
    if (!slot) return;
    const magnitude = Math.hypot(direction.x, direction.y, direction.z);
    if (magnitude <= 0.0001) return;
    const scale = length / magnitude;
    setSegment(slot.mesh, origin, {
      x: origin.x + direction.x * scale,
      y: origin.y + direction.y * scale,
      z: origin.z + direction.z * scale,
    });
    slot.durationSeconds = 0.09;
    slot.remainingSeconds = slot.durationSeconds;
    slot.mesh.setEnabled(true);
  }

  function activateImpact(position: WorldVector3): void {
    const slot = impacts[impactCursor % impacts.length];
    impactCursor = (impactCursor + 1) % impacts.length;
    if (!slot) return;
    slot.mesh.position.set(position.x, position.y, position.z);
    slot.mesh.scaling.setAll(0.35);
    slot.durationSeconds = 0.2;
    slot.remainingSeconds = slot.durationSeconds;
    slot.mesh.setEnabled(true);
  }

  return {
    update(snapshot: SortieSnapshot, frameSeconds: number, timeSeconds: number): void {
      if (disposed) return;
      const delta = Number.isFinite(frameSeconds) ? Math.min(Math.max(frameSeconds, 0), 0.1) : 0;
      if (snapshot.status === 'succeeded') sortieComplete = true;
      const threatSnapshots = new Map(snapshot.combat.threats.map((threat) => [threat.id, threat]));
      for (const view of turrets.values()) {
        const threat = threatSnapshots.get(view.id);
        if (!threat || destroyedActors.has(view.id) || threat.armor === 0) {
          setTurretDestroyed(view, materials);
        }
        updateTurret(view, threat, materials, generated, delta, timeSeconds);
      }
      for (const view of scouts.values()) {
        const threat = threatSnapshots.get(view.id);
        if (!threat || destroyedActors.has(view.id) || threat.armor === 0) {
          setScoutDestroyed(view, materials);
        }
        updateScout(view, threat, materials, generated, delta, timeSeconds);
      }

      const supplySnapshots = new Map(snapshot.combat.supplies.map((supply) => [supply.id, supply]));
      for (const view of supplies.values()) {
        const state = supplySnapshots.get(view.id);
        if (state?.collected || collectedSupplies.has(view.id)) view.collected = true;
        view.groundY = queryGround(generated, view.x, view.z, view.groundY);
        view.root.position.y = view.groundY + 0.06;
        view.crate.setEnabled(!view.collected);
        view.ring.material = view.collected ? materials.complete : materials.supply;
        const interactionPulse = state && state.interactionTicks > 0 ? 0.08 : 0.025;
        view.ring.scaling.setAll(1 + Math.sin(timeSeconds * 4.5) * interactionPulse);
      }

      const objectiveStates = new Map(snapshot.objectives.map((objective) => [objective.id, objective]));
      for (const view of objectives.values()) {
        const state = objectiveStates.get(view.id);
        if (state?.status === 'complete' || completedObjectives.has(view.id)) view.complete = true;
        view.groundY = queryGround(generated, view.x, view.z, view.groundY);
        view.root.position.y = view.groundY + 0.07;
        view.subject.setEnabled(!view.complete);
        view.ring.material = view.complete ? materials.complete : materials.objective;
        const progress =
          state && state.requiredInteractionTicks > 0
            ? state.interactionTicks / state.requiredInteractionTicks
            : 0;
        view.ring.scaling.setAll(1 + Math.sin(timeSeconds * 3.4) * (0.025 + progress * 0.06));
      }

      const allObjectivesComplete =
        snapshot.status === 'active' && snapshot.objectives.every(({ status }) => status === 'complete');
      extraction.groundY = queryGround(generated, extraction.x, extraction.z, extraction.groundY);
      extraction.root.position.y = extraction.groundY + 0.08;
      extraction.ring.material = sortieComplete
        ? materials.complete
        : allObjectivesComplete
          ? materials.extraction
          : materials.inactive;
      extraction.beacon.setEnabled(allObjectivesComplete && !sortieComplete);
      const extractionProgress =
        snapshot.requiredExtractionTicks > 0
          ? snapshot.extractionTicks / snapshot.requiredExtractionTicks
          : 0;
      extraction.ring.scaling.setAll(
        1 + Math.sin(timeSeconds * 2.8) * (allObjectivesComplete ? 0.04 + extractionProgress * 0.06 : 0.015),
      );

      syncProjectiles(
        scene,
        shadows,
        shadowMeshes,
        materials,
        projectiles,
        snapshot.combat.projectiles,
        delta,
      );
      updateTransientPool(tracers, delta, false);
      updateTransientPool(impacts, delta, true);
    },

    consumeEvents(events: readonly SortieEvent[]): void {
      if (disposed) return;
      for (const event of events) {
        switch (event.type) {
          case 'weapon-fired':
            if (event.weapon === 'cannon') activateTracer(event.origin, event.direction, 11);
            else if (event.weapon === 'enemy-round') activateTracer(event.origin, event.direction, 3.5);
            break;
          case 'impact':
            activateImpact(event.position);
            if (event.targetId) {
              const turret = turrets.get(event.targetId);
              if (turret) turret.damageFlashSeconds = 0.18;
              const scout = scouts.get(event.targetId);
              if (scout) scout.damageFlashSeconds = 0.18;
            }
            break;
          case 'damage-applied': {
            const turret = turrets.get(event.targetId);
            if (turret) turret.damageFlashSeconds = 0.18;
            const scout = scouts.get(event.targetId);
            if (scout) scout.damageFlashSeconds = 0.18;
            break;
          }
          case 'actor-destroyed': {
            destroyedActors.add(event.targetId);
            const turret = turrets.get(event.targetId);
            if (turret) setTurretDestroyed(turret, materials);
            const scout = scouts.get(event.targetId);
            if (scout) setScoutDestroyed(scout, materials);
            break;
          }
          case 'supply-collected':
            collectedSupplies.add(event.supplyId);
            break;
          case 'objective-completed':
            completedObjectives.add(event.objectiveId);
            break;
          case 'sortie-completed':
            sortieComplete = true;
            break;
          case 'sortie-failed':
            break;
        }
      }
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const mesh of shadowMeshes) shadows.removeShadowCaster(mesh);
      for (const view of turrets.values()) {
        view.beam.dispose();
        view.root.dispose(false);
      }
      for (const view of scouts.values()) {
        view.beam.dispose();
        view.root.dispose(false);
      }
      for (const view of supplies.values()) view.root.dispose(false);
      for (const view of objectives.values()) view.root.dispose(false);
      extraction.root.dispose(false);
      for (const view of projectiles.values()) view.root.dispose(false);
      for (const slot of tracers) slot.mesh.dispose();
      for (const slot of impacts) slot.mesh.dispose();
      for (const material of Object.values(materials)) material.dispose();
      turrets.clear();
      scouts.clear();
      supplies.clear();
      objectives.clear();
      projectiles.clear();
      shadowMeshes.clear();
    },
  };
}

function createTurret(
  scene: Scene,
  materials: VisualMaterials,
  id: string,
  x: number,
  groundY: number,
  z: number,
): TurretView {
  const root = new TransformNode(`turret-${id}`, scene);
  root.position.set(x, groundY, z);
  const armoredParts: Mesh[] = [];
  const base = CreateCylinder(
    `turret-base-${id}`,
    { height: 0.5, diameterTop: 1.8, diameterBottom: 2.35, tessellation: 8 },
    scene,
  );
  base.parent = root;
  base.position.y = 0.25;
  base.material = materials.sand;
  armoredParts.push(base);

  const swivel = new TransformNode(`turret-swivel-${id}`, scene);
  swivel.parent = root;
  swivel.position.y = 0.62;
  const housing = CreateSphere(`turret-housing-${id}`, { diameter: 1.55, segments: 6 }, scene);
  housing.parent = swivel;
  housing.scaling.set(1, 0.65, 1.05);
  housing.position.y = 0.35;
  housing.material = materials.olive;
  housing.convertToFlatShadedMesh();
  armoredParts.push(housing);

  const barrel = CreateCylinder(
    `turret-barrel-${id}`,
    { height: 2.1, diameter: 0.18, tessellation: 8 },
    scene,
  );
  barrel.parent = swivel;
  barrel.position.set(0, 0.38, 1.2);
  barrel.rotation.x = Math.PI / 2;
  barrel.material = materials.dark;
  armoredParts.push(barrel);

  const shield = CreateBox(`turret-shield-${id}`, { width: 1.25, height: 0.58, depth: 0.16 }, scene);
  shield.parent = swivel;
  shield.position.set(0, 0.32, 0.78);
  shield.material = materials.olive;
  armoredParts.push(shield);

  const coil = CreateCylinder(`turret-windup-${id}`, { height: 0.3, diameter: 0.34, tessellation: 8 }, scene);
  coil.parent = swivel;
  coil.position.set(0, 0.38, 0.96);
  coil.rotation.x = Math.PI / 2;
  coil.material = materials.hostile;
  coil.setEnabled(false);

  const beam = CreateBox(`turret-aim-${id}`, { width: 0.055, height: 0.045, depth: 1 }, scene);
  beam.material = materials.hostileBeam;
  beam.isPickable = false;
  beam.setEnabled(false);

  return {
    id,
    root,
    swivel,
    beam,
    coil,
    armoredParts,
    x,
    z,
    groundY,
    destroyed: false,
    damageFlashSeconds: 0,
  };
}

function updateTurret(
  view: TurretView,
  snapshot: ThreatSnapshot | undefined,
  materials: VisualMaterials,
  generated: SortiePresentation,
  delta: number,
  timeSeconds: number,
): void {
  view.groundY = queryGround(generated, view.x, view.z, view.groundY);
  view.root.position.y = view.groundY;
  view.damageFlashSeconds = Math.max(0, view.damageFlashSeconds - delta);
  if (view.destroyed) {
    view.beam.setEnabled(false);
    view.coil.setEnabled(false);
    return;
  }

  const target = snapshot?.aimingAt;
  if (target) {
    const deltaX = target.x - view.x;
    const deltaZ = target.z - view.z;
    view.swivel.rotation.y = Math.atan2(deltaX, deltaZ);
    setSegment(view.beam, { x: view.x, y: view.groundY + 1.05, z: view.z }, target);
  }
  const windingUp = Boolean(target && snapshot && snapshot.windupTicksRemaining > 0);
  view.beam.setEnabled(windingUp);
  view.coil.setEnabled(windingUp || view.damageFlashSeconds > 0);
  const pulse = 1 + Math.sin(timeSeconds * (windingUp ? 13 : 20)) * 0.18;
  view.coil.scaling.setAll(view.damageFlashSeconds > 0 ? 1.35 : pulse);
  view.coil.material = view.damageFlashSeconds > 0 ? materials.impact : materials.hostile;
}

function setTurretDestroyed(view: TurretView, materials: VisualMaterials): void {
  if (view.destroyed) return;
  view.destroyed = true;
  view.beam.setEnabled(false);
  view.coil.setEnabled(false);
  view.swivel.rotation.z = 0.3;
  view.swivel.position.y = 0.48;
  for (const mesh of view.armoredParts) mesh.material = materials.burned;
}

function createScout(
  scene: Scene,
  materials: VisualMaterials,
  id: string,
  x: number,
  groundY: number,
  z: number,
  heading: number,
): ScoutView {
  const root = new TransformNode(`scout-${id}`, scene);
  root.position.set(x, groundY, z);
  root.rotation.y = heading;
  const armoredParts: Mesh[] = [];

  const hull = CreateBox(`scout-hull-${id}`, { width: 2.4, height: 0.52, depth: 1.45 }, scene);
  hull.parent = root;
  hull.position.y = 0.56;
  hull.material = materials.olive;
  armoredParts.push(hull);

  const nose = CreateBox(`scout-nose-${id}`, { width: 1.9, height: 0.25, depth: 0.42 }, scene);
  nose.parent = root;
  nose.position.set(0, 0.72, 0.83);
  nose.material = materials.sand;
  armoredParts.push(nose);

  const cabin = CreateBox(`scout-cabin-${id}`, { width: 1.45, height: 0.58, depth: 0.82 }, scene);
  cabin.parent = root;
  cabin.position.set(0, 1.02, -0.12);
  cabin.material = materials.dark;
  armoredParts.push(cabin);

  for (const side of [-1, 1] as const) {
    for (const longitudinal of [-1, 1] as const) {
      const wheel = CreateCylinder(
        `scout-wheel-${id}-${side}-${longitudinal}`,
        { height: 0.3, diameter: 0.68, tessellation: 10 },
        scene,
      );
      wheel.parent = root;
      wheel.position.set(side * 1.14, 0.38, longitudinal * 0.48);
      wheel.rotation.z = Math.PI / 2;
      wheel.material = materials.dark;
      armoredParts.push(wheel);
    }
  }

  const swivel = new TransformNode(`scout-swivel-${id}`, scene);
  swivel.parent = root;
  swivel.position.y = 1.34;
  const housing = CreateCylinder(
    `scout-turret-${id}`,
    { height: 0.42, diameterTop: 0.78, diameterBottom: 1.02, tessellation: 8 },
    scene,
  );
  housing.parent = swivel;
  housing.position.y = 0.18;
  housing.material = materials.olive;
  armoredParts.push(housing);

  const barrel = CreateCylinder(
    `scout-barrel-${id}`,
    { height: 1.35, diameter: 0.13, tessellation: 7 },
    scene,
  );
  barrel.parent = swivel;
  barrel.position.set(0, 0.27, 0.83);
  barrel.rotation.x = Math.PI / 2;
  barrel.material = materials.dark;
  armoredParts.push(barrel);

  const coil = CreateCylinder(`scout-windup-${id}`, { height: 0.22, diameter: 0.28, tessellation: 8 }, scene);
  coil.parent = swivel;
  coil.position.set(0, 0.28, 0.58);
  coil.rotation.x = Math.PI / 2;
  coil.material = materials.hostile;
  coil.setEnabled(false);

  const beam = CreateBox(`scout-aim-${id}`, { width: 0.05, height: 0.04, depth: 1 }, scene);
  beam.material = materials.hostileBeam;
  beam.isPickable = false;
  beam.setEnabled(false);

  return {
    id,
    root,
    swivel,
    beam,
    coil,
    armoredParts,
    x,
    z,
    groundY,
    destroyed: false,
    damageFlashSeconds: 0,
  };
}

function updateScout(
  view: ScoutView,
  snapshot: ThreatSnapshot | undefined,
  materials: VisualMaterials,
  generated: SortiePresentation,
  delta: number,
  timeSeconds: number,
): void {
  if (snapshot) {
    const movementX = snapshot.position.x - view.x;
    const movementZ = snapshot.position.z - view.z;
    if (Math.hypot(movementX, movementZ) > 0.0001) {
      view.root.rotation.y = Math.atan2(movementX, movementZ);
    }
    view.x = snapshot.position.x;
    view.z = snapshot.position.z;
  }
  view.groundY = queryGround(generated, view.x, view.z, 0);
  view.root.position.set(view.x, view.groundY, view.z);
  view.damageFlashSeconds = Math.max(0, view.damageFlashSeconds - delta);
  if (view.destroyed) {
    view.beam.setEnabled(false);
    view.coil.setEnabled(false);
    return;
  }

  const target = snapshot?.aimingAt;
  if (target) {
    const deltaX = target.x - view.x;
    const deltaZ = target.z - view.z;
    view.swivel.rotation.y = Math.atan2(deltaX, deltaZ) - view.root.rotation.y;
    setSegment(view.beam, { x: view.x, y: view.groundY + 1.6, z: view.z }, target);
  }
  const windingUp = Boolean(target && snapshot && snapshot.windupTicksRemaining > 0);
  view.beam.setEnabled(windingUp);
  view.coil.setEnabled(windingUp || view.damageFlashSeconds > 0);
  const pulse = 1 + Math.sin(timeSeconds * (windingUp ? 13 : 20)) * 0.18;
  view.coil.scaling.setAll(view.damageFlashSeconds > 0 ? 1.35 : pulse);
  view.coil.material = view.damageFlashSeconds > 0 ? materials.impact : materials.hostile;
}

function setScoutDestroyed(view: ScoutView, materials: VisualMaterials): void {
  if (view.destroyed) return;
  view.destroyed = true;
  view.beam.setEnabled(false);
  view.coil.setEnabled(false);
  view.root.rotation.z = 0.16;
  view.swivel.rotation.z = 0.28;
  for (const mesh of view.armoredParts) mesh.material = materials.burned;
}

function createSupply(
  scene: Scene,
  materials: VisualMaterials,
  id: string,
  x: number,
  groundY: number,
  z: number,
): SupplyView {
  const root = new TransformNode(`supply-${id}`, scene);
  root.position.set(x, groundY + 0.06, z);
  const ring = createRing(scene, `supply-ring-${id}`, 4.4, 0.16, materials.supply);
  ring.parent = root;
  const crate = new TransformNode(`supply-crate-${id}`, scene);
  crate.parent = root;
  crate.position.y = 0.55;
  const box = CreateBox(`supply-box-${id}`, { width: 1.7, height: 1.05, depth: 1.25 }, scene);
  box.parent = crate;
  box.material = materials.olive;
  const bandX = CreateBox(`supply-band-x-${id}`, { width: 1.82, height: 0.14, depth: 1.34 }, scene);
  bandX.parent = crate;
  bandX.material = materials.supply;
  const bandZ = CreateBox(`supply-band-z-${id}`, { width: 0.18, height: 1.14, depth: 1.34 }, scene);
  bandZ.parent = crate;
  bandZ.material = materials.supply;
  return { id, root, crate, ring, x, z, groundY, collected: false };
}

function createObjective(
  scene: Scene,
  materials: VisualMaterials,
  id: string,
  type: 'rescue' | 'retrieve',
  x: number,
  groundY: number,
  z: number,
): ObjectiveView {
  const root = new TransformNode(`objective-${id}`, scene);
  root.position.set(x, groundY + 0.07, z);
  const ring = createRing(scene, `objective-ring-${id}`, 6.6, 0.19, materials.objective);
  ring.parent = root;
  const subject = new TransformNode(`objective-subject-${id}`, scene);
  subject.parent = root;

  if (type === 'rescue') {
    const body = CreateCylinder(
      `rescue-body-${id}`,
      { height: 1.05, diameterTop: 0.48, diameterBottom: 0.68, tessellation: 7 },
      scene,
    );
    body.parent = subject;
    body.position.y = 0.58;
    body.material = materials.rescue;
    const head = CreateSphere(`rescue-head-${id}`, { diameter: 0.4, segments: 6 }, scene);
    head.parent = subject;
    head.position.y = 1.34;
    head.material = materials.sand;
  } else {
    const fieldCase = CreateBox(`retrieve-case-${id}`, { width: 1.05, height: 0.48, depth: 0.76 }, scene);
    fieldCase.parent = subject;
    fieldCase.position.y = 0.3;
    fieldCase.material = materials.dark;
    const stripe = CreateBox(`retrieve-stripe-${id}`, { width: 1.1, height: 0.08, depth: 0.8 }, scene);
    stripe.parent = subject;
    stripe.position.y = 0.54;
    stripe.material = materials.objective;
  }
  return { id, type, root, subject, ring, x, z, groundY, complete: false };
}

function createExtraction(
  scene: Scene,
  materials: VisualMaterials,
  x: number,
  groundY: number,
  z: number,
): ExtractionView {
  const root = new TransformNode('sortie-extraction', scene);
  root.position.set(x, groundY + 0.08, z);
  const ring = createRing(scene, 'extraction-ring', 8.5, 0.24, materials.inactive);
  ring.parent = root;
  const crossA = CreateBox('extraction-cross-a', { width: 5.2, height: 0.06, depth: 0.25 }, scene);
  crossA.parent = root;
  crossA.position.y = 0.04;
  crossA.material = materials.inactive;
  const crossB = crossA.clone('extraction-cross-b');
  crossB.parent = root;
  crossB.rotation.y = Math.PI / 2;
  const beacon = CreateCylinder(
    'extraction-beacon',
    { height: 12, diameterTop: 0.8, diameterBottom: 6.5, tessellation: 20 },
    scene,
  );
  beacon.parent = root;
  beacon.position.y = 6;
  beacon.material = materials.extraction;
  beacon.isPickable = false;
  beacon.setEnabled(false);
  return { root, ring, beacon, x, z, groundY };
}

function createProjectile(
  scene: Scene,
  materials: VisualMaterials,
  projectile: ProjectileSnapshot,
): ProjectileView {
  const root = new TransformNode(`projectile-${projectile.id}`, scene);
  const shadowMeshes: AbstractMesh[] = [];
  if (projectile.kind === 'rocket') {
    const body = CreateCylinder(
      `rocket-body-${projectile.id}`,
      { height: 1.15, diameter: 0.2, tessellation: 8 },
      scene,
    );
    body.parent = root;
    body.rotation.x = Math.PI / 2;
    body.material = materials.rocket;
    shadowMeshes.push(body);
    const nose = CreateCylinder(
      `rocket-nose-${projectile.id}`,
      { height: 0.34, diameterTop: 0, diameterBottom: 0.2, tessellation: 8 },
      scene,
    );
    nose.parent = root;
    nose.position.z = 0.72;
    nose.rotation.x = Math.PI / 2;
    nose.material = materials.sand;
    shadowMeshes.push(nose);
    const flame = CreateCylinder(
      `rocket-flame-${projectile.id}`,
      { height: 0.48, diameterTop: 0.17, diameterBottom: 0, tessellation: 7 },
      scene,
    );
    flame.parent = root;
    flame.position.z = -0.78;
    flame.rotation.x = Math.PI / 2;
    flame.material = materials.rocketFlame;
  } else {
    const round = CreateSphere(`enemy-round-${projectile.id}`, { diameter: 0.24, segments: 6 }, scene);
    round.parent = root;
    round.material = materials.projectile;
    const tail = CreateBox(
      `enemy-round-tail-${projectile.id}`,
      { width: 0.06, height: 0.06, depth: 0.85 },
      scene,
    );
    tail.parent = root;
    tail.position.z = -0.48;
    tail.material = materials.hostileBeam;
  }
  root.position.set(projectile.position.x, projectile.position.y, projectile.position.z);
  orientAlongVelocity(root, projectile.velocity);
  return { id: projectile.id, kind: projectile.kind, root, shadowMeshes };
}

function syncProjectiles(
  scene: Scene,
  shadows: ShadowGenerator,
  registeredShadows: Set<AbstractMesh>,
  materials: VisualMaterials,
  views: Map<string, ProjectileView>,
  snapshots: readonly ProjectileSnapshot[],
  delta: number,
): void {
  const activeIds = new Set<string>();
  for (const projectile of snapshots) {
    activeIds.add(projectile.id);
    let view = views.get(projectile.id);
    if (!view) {
      view = createProjectile(scene, materials, projectile);
      views.set(projectile.id, view);
      for (const mesh of view.shadowMeshes) {
        shadows.addShadowCaster(mesh, false);
        registeredShadows.add(mesh);
      }
    }
    const easing = 1 - Math.exp(-delta * 28);
    view.root.position.x += (projectile.position.x - view.root.position.x) * easing;
    view.root.position.y += (projectile.position.y - view.root.position.y) * easing;
    view.root.position.z += (projectile.position.z - view.root.position.z) * easing;
    orientAlongVelocity(view.root, projectile.velocity);
  }

  for (const [id, view] of views) {
    if (activeIds.has(id)) continue;
    for (const mesh of view.shadowMeshes) {
      shadows.removeShadowCaster(mesh);
      registeredShadows.delete(mesh);
    }
    view.root.dispose(false);
    views.delete(id);
  }
}

function createTracerPool(scene: Scene, material: StandardMaterial): TransientView[] {
  return Array.from({ length: MAX_TRACERS }, (_, index) => {
    const mesh = CreateBox(`combat-tracer-${index}`, { width: 0.045, height: 0.045, depth: 1 }, scene);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.setEnabled(false);
    return { mesh, remainingSeconds: 0, durationSeconds: 0.09 };
  });
}

function createImpactPool(scene: Scene, material: StandardMaterial): TransientView[] {
  return Array.from({ length: MAX_IMPACT_FLASHES }, (_, index) => {
    const mesh = CreateSphere(`combat-impact-${index}`, { diameter: 1, segments: 6 }, scene);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.setEnabled(false);
    return { mesh, remainingSeconds: 0, durationSeconds: 0.2 };
  });
}

function updateTransientPool(pool: readonly TransientView[], delta: number, expand: boolean): void {
  for (const slot of pool) {
    if (slot.remainingSeconds <= 0) continue;
    slot.remainingSeconds = Math.max(0, slot.remainingSeconds - delta);
    if (slot.remainingSeconds === 0) {
      slot.mesh.setEnabled(false);
      continue;
    }
    if (expand) {
      const progress = 1 - slot.remainingSeconds / slot.durationSeconds;
      slot.mesh.scaling.setAll(0.35 + progress * 1.5);
    }
  }
}

function createRing(
  scene: Scene,
  name: string,
  diameter: number,
  thickness: number,
  material: StandardMaterial,
): Mesh {
  const ring = CreateTorus(name, { diameter, thickness, tessellation: 36 }, scene);
  ring.material = material;
  ring.isPickable = false;
  return ring;
}

function setSegment(mesh: Mesh, start: WorldVector3, end: WorldVector3): void {
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;
  const deltaZ = end.z - start.z;
  const horizontal = Math.hypot(deltaX, deltaZ);
  const length = Math.hypot(horizontal, deltaY);
  mesh.position.set((start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2);
  mesh.rotation.set(-Math.atan2(deltaY, horizontal), Math.atan2(deltaX, deltaZ), 0);
  mesh.scaling.z = Math.max(0.001, length);
}

function orientAlongVelocity(root: TransformNode, velocity: WorldVector3): void {
  const horizontal = Math.hypot(velocity.x, velocity.z);
  if (horizontal === 0 && velocity.y === 0) return;
  root.rotation.set(-Math.atan2(velocity.y, horizontal), Math.atan2(velocity.x, velocity.z), 0);
}

function queryGround(generated: SortiePresentation, x: number, z: number, fallback: number): number {
  return surfaceHeight(generated.world, x, z) ?? fallback;
}

function createMaterials(scene: Scene): VisualMaterials {
  const create = (name: string, diffuse: string, emissive = '#000000', alpha = 1): StandardMaterial => {
    const material = new StandardMaterial(name, scene);
    material.diffuseColor = Color3.FromHexString(diffuse);
    material.specularColor = Color3.FromHexString('#25241d');
    material.emissiveColor = Color3.FromHexString(emissive);
    material.alpha = alpha;
    if (alpha < 1) material.backFaceCulling = false;
    return material;
  };
  return {
    olive: create('sortie-olive', '#596244'),
    sand: create('sortie-sand', '#b69b65'),
    dark: create('sortie-dark', '#282c28'),
    burned: create('sortie-burned', '#24211e', '#150b05'),
    hostile: create('sortie-hostile', '#b9412f', '#d65730'),
    hostileBeam: create('sortie-hostile-beam', '#f05b38', '#ff6938', 0.72),
    objective: create('sortie-objective', '#2e8e9b', '#42b9c3'),
    rescue: create('sortie-rescue', '#d8a34d', '#714315'),
    supply: create('sortie-supply', '#5a9e77', '#65c391'),
    extraction: create('sortie-extraction-active', '#86aa64', '#93cb70', 0.34),
    inactive: create('sortie-inactive', '#5b5c51', '#25261f', 0.62),
    complete: create('sortie-complete', '#8ebf70', '#7ec85c'),
    rocket: create('sortie-rocket', '#65704d'),
    rocketFlame: create('sortie-rocket-flame', '#f0a238', '#ff7b28'),
    projectile: create('sortie-enemy-round', '#e55538', '#ff5d38'),
    impact: create('sortie-impact', '#ffd17a', '#ff9d38', 0.82),
  };
}
