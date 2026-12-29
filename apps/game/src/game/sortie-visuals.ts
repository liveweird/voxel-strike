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
import { isObjectiveAvailable, type AirfieldResponseSnapshot } from '@voxel-strike/simulation';
import type { SortiePresentation } from './sortie-replay';
import { setSegment } from './mesh-segment';
import { isMissileProjectile } from './missile-targeting';
import { surfaceHeight } from '@voxel-strike/voxels';
import { createScoutVehicle } from './models/scout-vehicles';
import type { UazAsset } from './models/uaz-asset';
import type { EnemyHelicopterAsset } from './models/enemy-helicopter-asset';
import { createAerialThreatView, type AerialThreatView } from './aerial-threat-view';
import { createGroundThreatView, type GroundThreatView } from './ground-threat-view';
import { GROUND_EQUIPMENT_PRESENTATION, type EquipmentPresentation } from './equipment-presentation';
import type { GroundEquipmentId } from '@voxel-strike/generation';

export interface SortieVisuals {
  readonly rocketPositions: ReadonlyMap<string, Readonly<WorldVector3>>;
  readonly aerialWreckPositions: ReadonlyMap<string, Readonly<WorldVector3>>;
  update(
    snapshot: SortieSnapshot,
    frameSeconds: number,
    timeSeconds: number,
    crashFrameSeconds?: number,
    airfieldResponse?: AirfieldResponseSnapshot,
  ): void;
  consumeEvents(
    events: readonly SortieEvent[],
    playerWeaponOrigin?: (weapon: 'cannon' | 'missile') => Readonly<WorldVector3>,
  ): readonly SortieEvent[];
  dispose(): void;
}

const MAX_PENDING_PROJECTILE_ORIGINS = 32;

interface ThreatView {
  kind: 'turret' | 'scout';
  id: string;
  root: TransformNode;
  swivel: TransformNode;
  beam: Mesh;
  coil: Mesh;
  armoredParts: readonly Mesh[];
  weaponHeight: number;
  x: number;
  z: number;
  groundY: number;
  destroyed: boolean;
  damageFlashSeconds: number;
}

interface WaveRaiderView {
  readonly root: TransformNode;
  readonly parts: readonly Mesh[];
  destroyed: boolean;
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
  readonly parachute?: TransformNode;
  readonly shadowMeshes: readonly AbstractMesh[];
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
  machineGun: StandardMaterial;
  autocannon: StandardMaterial;
  shell: StandardMaterial;
  mortar: StandardMaterial;
  impact: StandardMaterial;
}

/** Presentation-only Babylon adapter for one generated sortie. */
export function createSortieVisuals(
  scene: Scene,
  shadows: ShadowGenerator,
  generated: SortiePresentation,
  uazAsset?: UazAsset,
  enemyHelicopterAsset?: EnemyHelicopterAsset,
): SortieVisuals {
  const materials = createMaterials(scene);
  const shadowMeshes = new Set<AbstractMesh>();
  const threats = new Map<string, ThreatView>();
  const waveRaiders = new Map<string, WaveRaiderView>();
  const aerialThreats = new Map<string, AerialThreatView>();
  const authoredGroundThreats = new Map<string, GroundThreatView>();
  const aerialWreckPositions = new Map<string, Readonly<WorldVector3>>();
  const supplies = new Map<string, SupplyView>();
  const objectives = new Map<string, ObjectiveView>();
  const projectiles = new Map<string, ProjectileView>();
  const rocketPositions = new Map<string, Readonly<WorldVector3>>();
  const pendingProjectileOrigins = new Map<string, Readonly<WorldVector3>>();
  const completedObjectives = new Set<string>();
  const destroyedActors = new Set<string>();
  const collectedSupplies = new Set<string>();
  const authoredSupplyIds = new Set((generated.combat.supplies ?? []).map(({ id }) => id));
  const cargoSupplyIds = new Set((generated.combat.cargoDrops ?? []).map(({ supplyId }) => supplyId));
  const ammoDropId = generated.combat.ammoDrop?.id;
  const defense = generated.combat.defense;
  const waveThreatIds = new Set(defense?.waves.flatMap(({ threatIds }) => threatIds));
  let disposed = false;
  let sortieComplete = false;

  const registerShadow = <T extends AbstractMesh>(mesh: T): T => {
    shadows.addShadowCaster(mesh, false);
    shadowMeshes.add(mesh);
    return mesh;
  };

  for (const threat of generated.combat.threats ?? []) {
    if (defense && waveThreatIds.has(threat.id)) {
      const view = createWaveRaider(scene, materials, threat.id, threat.position, defense.position);
      for (const mesh of view.parts) registerShadow(mesh);
      waveRaiders.set(threat.id, view);
      continue;
    }
    if (threat.aerial) {
      const view = createAerialThreatView(
        scene,
        materials,
        threat,
        generated.mission.seed,
        (x, z) => surfaceHeight(generated.world, x, z),
        enemyHelicopterAsset,
      );
      for (const mesh of view.shadowMeshes) registerShadow(mesh);
      aerialThreats.set(threat.id, view);
      continue;
    }
    const equipment = generated.equipment?.[threat.id];
    if (equipment) {
      const roadRoute = generated.combat.roadRoutes?.find(({ id }) => id === threat.roadTravel?.routeId);
      const view = createGroundThreatView(
        scene,
        materials,
        threat,
        equipment,
        (x, z) => surfaceHeight(generated.world, x, z),
        roadRoute,
        uazAsset,
      );
      for (const mesh of view.shadowMeshes) registerShadow(mesh);
      authoredGroundThreats.set(threat.id, view);
      continue;
    }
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
        generated.mission.seed,
        threat.position.x,
        groundY,
        threat.position.z,
        heading,
        uazAsset,
      );
      for (const mesh of view.opaqueShadowMeshes) registerShadow(mesh);
      threats.set(threat.id, view);
      continue;
    }
    const view = createTurret(scene, materials, threat.id, threat.position.x, groundY, threat.position.z);
    for (const mesh of view.armoredParts) registerShadow(mesh);
    threats.set(threat.id, view);
  }

  for (const supply of generated.combat.supplies ?? []) {
    const groundY = queryGround(generated, supply.position.x, supply.position.z, supply.position.y);
    const view = createSupply(scene, materials, supply.id, supply.position.x, groundY, supply.position.z);
    for (const mesh of view.shadowMeshes) registerShadow(mesh);
    supplies.set(supply.id, view);
  }

  for (const objective of generated.mission.objectives) {
    if (objective.type !== 'rescue' && objective.type !== 'retrieve') continue;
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

  const relay = defense && createAlliedRelay(scene, materials, defense.position, generated);
  if (relay) for (const mesh of relay.parts) registerShadow(mesh);

  const extractionPosition = generated.mission.extractionPosition;
  const extraction = createExtraction(
    scene,
    materials,
    extractionPosition.x,
    queryGround(generated, extractionPosition.x, extractionPosition.z, extractionPosition.y),
    extractionPosition.z,
  );

  return {
    rocketPositions,
    aerialWreckPositions,
    update(
      snapshot: SortieSnapshot,
      frameSeconds: number,
      timeSeconds: number,
      crashFrameSeconds = frameSeconds,
      airfieldResponse?: AirfieldResponseSnapshot,
    ): void {
      if (disposed) return;
      const delta = Number.isFinite(frameSeconds) ? Math.min(Math.max(frameSeconds, 0), 0.1) : 0;
      const crashDelta = Number.isFinite(crashFrameSeconds)
        ? Math.min(Math.max(crashFrameSeconds, 0), 0.1)
        : 0;
      if (snapshot.status === 'succeeded') sortieComplete = true;
      const threatSnapshots = new Map(snapshot.combat.threats.map((threat) => [threat.id, threat]));
      for (const view of threats.values()) {
        const threat = threatSnapshots.get(view.id);
        if (!threat || destroyedActors.has(view.id) || threat.armor === 0) {
          setThreatDestroyed(view, materials);
        }
        updateThreat(view, threat, materials, generated, delta, timeSeconds);
      }

      for (const [id, view] of waveRaiders) {
        const threat = threatSnapshots.get(id);
        if (!threat) continue;
        const { position, radius } = threat;
        view.root.position.set(position.x, position.y - radius, position.z);
        view.root.setEnabled(true);
        if (threat.armor === 0 && !view.destroyed) {
          view.destroyed = true;
          view.root.rotation.z = 0.18;
          for (const mesh of view.parts) mesh.material = materials.burned;
        }
      }

      for (const view of aerialThreats.values()) {
        const threat = threatSnapshots.get(view.id);
        if (!threat) continue;
        view.update(threat, delta, crashDelta, timeSeconds, airfieldResponse);
        const wreckPosition = view.wreckPosition;
        if (wreckPosition) aerialWreckPositions.set(view.id, wreckPosition);
      }

      for (const view of authoredGroundThreats.values()) {
        const threat = threatSnapshots.get(view.id);
        if (threat) view.update(threat, delta, timeSeconds);
      }

      const defenseState = 'defense' in snapshot.combat ? snapshot.combat.defense : undefined;
      if (relay && defenseState) {
        relay.ring.material =
          defenseState.phase === 'held'
            ? materials.complete
            : defenseState.phase === 'lost'
              ? materials.inactive
              : materials.objective;
        relay.signal.material =
          defenseState.targetHealth <= defenseState.maximumTargetHealth / 4
            ? materials.hostile
            : materials.objective;
        if (defenseState.phase === 'lost') {
          for (const mesh of relay.parts) mesh.material = materials.burned;
        }
      }

      const supplySnapshots = new Map(snapshot.combat.supplies.map((supply) => [supply.id, supply]));
      const ammoDrop = 'ammoDrop' in snapshot.combat ? snapshot.combat.ammoDrop : undefined;
      if (ammoDrop && !supplies.has(ammoDrop.id)) {
        const groundY = queryGround(generated, ammoDrop.position.x, ammoDrop.position.z, ammoDrop.position.y);
        const view = createSupply(
          scene,
          materials,
          ammoDrop.id,
          ammoDrop.position.x,
          groundY,
          ammoDrop.position.z,
          true,
        );
        for (const mesh of view.shadowMeshes) registerShadow(mesh);
        supplies.set(ammoDrop.id, view);
      }
      for (const supply of snapshot.combat.supplies) {
        if (!cargoSupplyIds.has(supply.id) || supplies.has(supply.id)) continue;
        const groundY = queryGround(generated, supply.position.x, supply.position.z, supply.position.y);
        const view = createSupply(scene, materials, supply.id, supply.position.x, groundY, supply.position.z);
        for (const mesh of view.shadowMeshes) registerShadow(mesh);
        supplies.set(supply.id, view);
      }
      for (const view of supplies.values()) {
        const state = supplySnapshots.get(view.id);
        const isAmmoDrop = view.id === ammoDropId && ammoDrop?.id === view.id;
        if (!state && !authoredSupplyIds.has(view.id) && !isAmmoDrop) {
          for (const mesh of view.shadowMeshes) {
            shadows.removeShadowCaster(mesh);
            shadowMeshes.delete(mesh);
          }
          view.root.dispose(false);
          supplies.delete(view.id);
          continue;
        }
        if (isAmmoDrop) view.collected = ammoDrop.phase !== 'ready' && ammoDrop.phase !== 'descending';
        else if (state?.collected || collectedSupplies.has(view.id)) view.collected = true;
        if (state) {
          view.x = state.position.x;
          view.z = state.position.z;
          view.groundY = state.position.y;
        }
        if (isAmmoDrop) {
          view.x = ammoDrop.position.x;
          view.z = ammoDrop.position.z;
          view.groundY = ammoDrop.position.y;
        }
        view.groundY = queryGround(generated, view.x, view.z, view.groundY);
        view.root.position.x = view.x;
        view.root.position.z = view.z;
        const descentProgress =
          isAmmoDrop && ammoDrop.phase === 'descending' && ammoDrop.phaseEndsAtTick !== null
            ? Math.min(
                1,
                Math.max(
                  0,
                  (snapshot.combat.tick - ammoDrop.phaseStartedAtTick) /
                    Math.max(1, ammoDrop.phaseEndsAtTick - ammoDrop.phaseStartedAtTick),
                ),
              )
            : 1;
        const descentHeight = isAmmoDrop && ammoDrop.phase === 'descending' ? 22 * (1 - descentProgress) : 0;
        view.root.position.y = view.groundY + 0.06 + descentHeight;
        view.root.setEnabled(!isAmmoDrop || ammoDrop.phase === 'descending' || ammoDrop.phase === 'ready');
        view.crate.setEnabled(!view.collected);
        view.parachute?.setEnabled(isAmmoDrop && ammoDrop.phase === 'descending');
        view.ring.setEnabled(!isAmmoDrop || ammoDrop.phase === 'ready');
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
        const definition = generated.mission.objectives.find(({ id }) => id === view.id);
        const available = definition === undefined || isObjectiveAvailable(definition, snapshot.objectives);
        view.ring.material = view.complete
          ? materials.complete
          : available
            ? materials.objective
            : materials.inactive;
        const progress =
          state && state.requiredInteractionTicks > 0
            ? state.interactionTicks / state.requiredInteractionTicks
            : 0;
        view.ring.scaling.setAll(available ? 1 + Math.sin(timeSeconds * 3.4) * (0.025 + progress * 0.06) : 1);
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
        rocketPositions,
        pendingProjectileOrigins,
        generated.equipment,
        snapshot.combat.projectiles,
        delta,
      );
      pendingProjectileOrigins.clear();
    },

    consumeEvents(events, playerWeaponOrigin): readonly SortieEvent[] {
      if (disposed || events.length === 0) return events;
      return events.map((event) => {
        switch (event.type) {
          case 'impact':
            if (event.targetId) {
              const threat = threats.get(event.targetId);
              if (threat) threat.damageFlashSeconds = 0.18;
              aerialThreats.get(event.targetId)?.flashDamage();
              authoredGroundThreats.get(event.targetId)?.flashDamage();
            }
            break;
          case 'damage-applied': {
            const threat = threats.get(event.targetId);
            if (threat) threat.damageFlashSeconds = 0.18;
            aerialThreats.get(event.targetId)?.flashDamage();
            authoredGroundThreats.get(event.targetId)?.flashDamage();
            break;
          }
          case 'actor-destroyed': {
            destroyedActors.add(event.targetId);
            const threat = threats.get(event.targetId);
            if (threat) setThreatDestroyed(threat, materials);
            aerialThreats.get(event.targetId)?.markDestroyed();
            authoredGroundThreats.get(event.targetId)?.markDestroyed();
            break;
          }
          case 'supply-collected':
            if (event.supplyId !== ammoDropId) collectedSupplies.add(event.supplyId);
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
        if (event.type !== 'weapon-fired') return event;
        if (event.shooterId === generated.combat.playerId && playerWeaponOrigin) {
          const origin = playerWeaponOrigin(event.weapon === 'cannon' ? 'cannon' : 'missile');
          if (event.projectileId) setBoundedOrigin(pendingProjectileOrigins, event.projectileId, origin);
          return { ...event, origin };
        }
        if (event.weapon === 'cannon' || event.weapon === 'rocket' || !event.projectileId) return event;
        const view = aerialThreats.get(event.shooterId) ?? authoredGroundThreats.get(event.shooterId);
        if (!view) return event;
        const origin = view.muzzlePointAt(event.origin);
        setBoundedOrigin(pendingProjectileOrigins, event.projectileId, origin);
        return { ...event, origin };
      });
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const mesh of shadowMeshes) shadows.removeShadowCaster(mesh);
      for (const view of threats.values()) {
        view.beam.dispose();
        view.root.dispose(false);
      }
      for (const view of waveRaiders.values()) view.root.dispose(false);
      for (const view of aerialThreats.values()) view.dispose();
      for (const view of authoredGroundThreats.values()) view.dispose();
      for (const view of supplies.values()) view.root.dispose(false);
      for (const view of objectives.values()) view.root.dispose(false);
      relay?.root.dispose(false);
      extraction.root.dispose(false);
      for (const view of projectiles.values()) view.root.dispose(false);
      for (const material of Object.values(materials)) material.dispose();
      threats.clear();
      waveRaiders.clear();
      aerialThreats.clear();
      authoredGroundThreats.clear();
      aerialWreckPositions.clear();
      supplies.clear();
      objectives.clear();
      projectiles.clear();
      rocketPositions.clear();
      pendingProjectileOrigins.clear();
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
): ThreatView {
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
    kind: 'turret',
    id,
    root,
    swivel,
    beam,
    coil,
    armoredParts,
    weaponHeight: 1.05,
    x,
    z,
    groundY,
    destroyed: false,
    damageFlashSeconds: 0,
  };
}

function createScout(
  scene: Scene,
  materials: VisualMaterials,
  id: string,
  missionSeed: number,
  x: number,
  groundY: number,
  z: number,
  heading: number,
  uazAsset?: UazAsset,
): ThreatView & { opaqueShadowMeshes: readonly Mesh[] } {
  const variant = missionSeed % 2 === 0 ? 'btr-80' : 'uaz-469';
  const model = createScoutVehicle(scene, materials, id, variant, uazAsset);
  const { root, swivel, armoredParts } = model;
  root.position.set(x, groundY, z);
  root.rotation.y = heading;

  const coil = CreateCylinder(`scout-windup-${id}`, { height: 0.22, diameter: 0.28, tessellation: 8 }, scene);
  coil.parent = swivel;
  coil.position.copyFrom(model.windupPosition);
  coil.rotation.x = Math.PI / 2;
  coil.material = materials.hostile;
  coil.setEnabled(false);

  const beam = CreateBox(`scout-aim-${id}`, { width: 0.05, height: 0.04, depth: 1 }, scene);
  beam.material = materials.hostileBeam;
  beam.isPickable = false;
  beam.setEnabled(false);

  return {
    kind: 'scout',
    id,
    root,
    swivel,
    beam,
    coil,
    armoredParts,
    opaqueShadowMeshes: model.opaqueShadowMeshes,
    weaponHeight: model.weaponHeight,
    x,
    z,
    groundY,
    destroyed: false,
    damageFlashSeconds: 0,
  };
}

function updateThreat(
  view: ThreatView,
  snapshot: ThreatSnapshot | undefined,
  materials: VisualMaterials,
  generated: SortiePresentation,
  delta: number,
  timeSeconds: number,
): void {
  if (view.kind === 'scout' && snapshot) {
    const movementX = snapshot.position.x - view.x;
    const movementZ = snapshot.position.z - view.z;
    if (Math.hypot(movementX, movementZ) > 0.0001) {
      view.root.rotation.y = Math.atan2(movementX, movementZ);
    }
    view.x = snapshot.position.x;
    view.z = snapshot.position.z;
  }
  view.groundY = queryGround(generated, view.x, view.z, view.kind === 'scout' ? 0 : view.groundY);
  if (view.kind === 'scout') view.root.position.set(view.x, view.groundY, view.z);
  else view.root.position.y = view.groundY;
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
    view.swivel.rotation.y = Math.atan2(deltaX, deltaZ) - (view.kind === 'scout' ? view.root.rotation.y : 0);
    setSegment(view.beam, { x: view.x, y: view.groundY + view.weaponHeight, z: view.z }, target);
  }
  const windingUp = Boolean(target && snapshot && snapshot.windupTicksRemaining > 0);
  view.beam.setEnabled(windingUp);
  view.coil.setEnabled(windingUp || view.damageFlashSeconds > 0);
  const pulse = 1 + Math.sin(timeSeconds * (windingUp ? 13 : 20)) * 0.18;
  view.coil.scaling.setAll(view.damageFlashSeconds > 0 ? 1.35 : pulse);
  view.coil.material = view.damageFlashSeconds > 0 ? materials.impact : materials.hostile;
}

function setThreatDestroyed(view: ThreatView, materials: VisualMaterials): void {
  if (view.destroyed) return;
  view.destroyed = true;
  view.beam.setEnabled(false);
  view.coil.setEnabled(false);
  if (view.kind === 'scout') {
    view.root.rotation.z = 0.16;
    view.swivel.rotation.z = 0.28;
  } else {
    view.swivel.rotation.z = 0.3;
    view.swivel.position.y = 0.48;
  }
  for (const mesh of view.armoredParts) mesh.material = materials.burned;
}

function createSupply(
  scene: Scene,
  materials: VisualMaterials,
  id: string,
  x: number,
  groundY: number,
  z: number,
  withParachute = false,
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
  let parachute: TransformNode | undefined;
  if (withParachute) {
    parachute = new TransformNode(`supply-parachute-${id}`, scene);
    parachute.parent = root;
    parachute.position.y = 4.2;
    const canopy = CreateSphere(`supply-canopy-${id}`, { diameter: 4.2, segments: 12 }, scene);
    canopy.parent = parachute;
    canopy.scaling.y = 0.22;
    canopy.material = materials.supply;
    for (const xOffset of [-1.25, 1.25]) {
      for (const zOffset of [-0.85, 0.85]) {
        const cord = CreateCylinder(
          `supply-cord-${id}-${xOffset}-${zOffset}`,
          { height: 3.4, diameter: 0.035, tessellation: 5 },
          scene,
        );
        cord.parent = parachute;
        cord.position.set(xOffset * 0.45, -1.72, zOffset * 0.45);
        cord.rotation.x = zOffset * 0.16;
        cord.rotation.z = -xOffset * 0.16;
        cord.material = materials.sand;
      }
    }
  }
  return {
    id,
    root,
    crate,
    ring,
    x,
    z,
    groundY,
    collected: false,
    ...(parachute ? { parachute } : {}),
    shadowMeshes: [...crate.getChildMeshes(), ...(parachute?.getChildMeshes() ?? [])],
  };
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

function createWaveRaider(
  scene: Scene,
  materials: VisualMaterials,
  id: string,
  spawn: Readonly<WorldVector3>,
  target: Readonly<WorldVector3>,
): WaveRaiderView {
  const root = new TransformNode(id, scene);
  root.rotation.y = Math.atan2(target.x - spawn.x, target.z - spawn.z);
  root.setEnabled(false);
  const hull = CreateBox(`${id}-hull`, { width: 0.86, height: 0.45, depth: 1.65 }, scene);
  hull.parent = root;
  hull.position.y = 0.49;
  hull.material = materials.olive;
  const cab = CreateBox(`${id}-cab`, { width: 0.76, height: 0.43, depth: 0.74 }, scene);
  cab.parent = root;
  cab.position.set(0, 0.83, -0.15);
  cab.material = materials.hostile;
  const tracks = [-0.5, 0.5].map((x, index) => {
    const track = CreateBox(`${id}-track-${index}`, { width: 0.25, height: 0.42, depth: 1.75 }, scene);
    track.parent = root;
    track.position.set(x, 0.24, 0);
    track.material = materials.dark;
    return track;
  });
  return { root, parts: [hull, cab, ...tracks], destroyed: false };
}

function createAlliedRelay(
  scene: Scene,
  materials: VisualMaterials,
  position: Readonly<WorldVector3>,
  generated: SortiePresentation,
): { root: TransformNode; ring: Mesh; signal: Mesh; parts: readonly Mesh[] } {
  const root = new TransformNode('allied-relay', scene);
  const ground = queryGround(generated, position.x, position.z, position.y);
  root.position.set(position.x, ground + 0.06, position.z);
  const ring = createRing(scene, 'allied-relay-ring', 5.2, 0.13, materials.objective);
  ring.parent = root;
  const base = CreateBox('allied-relay-cabinet', { width: 2.4, height: 1.15, depth: 1.65 }, scene);
  base.parent = root;
  base.position.y = 0.58;
  base.material = materials.dark;
  const signal = CreateBox('allied-relay-panel', { width: 2.48, height: 0.18, depth: 1.73 }, scene);
  signal.parent = root;
  signal.position.y = 1.1;
  signal.material = materials.objective;
  const mast = CreateCylinder('allied-relay-mast', { height: 1.8, diameter: 0.16, tessellation: 6 }, scene);
  mast.parent = root;
  mast.position.set(0.65, 1.85, 0);
  mast.material = materials.sand;
  return { root, ring, signal, parts: [base, signal, mast] };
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
  initialPosition: Readonly<WorldVector3> = projectile.position,
  enemyStyle: EquipmentPresentation['projectileStyle'] = 'round',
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
    const missile =
      isMissileProjectile(projectile.kind) || (projectile.kind === 'enemy-round' && enemyStyle === 'missile');
    if (missile) {
      const dimensions = missileDimensions(projectile.kind);
      const body = CreateCylinder(
        `enemy-missile-body-${projectile.id}`,
        { height: dimensions.length, diameter: dimensions.diameter, tessellation: 8 },
        scene,
      );
      body.parent = root;
      body.rotation.x = Math.PI / 2;
      body.material = materials.rocket;
      const nose = CreateCylinder(
        `enemy-missile-nose-${projectile.id}`,
        {
          height: dimensions.nose,
          diameterTop: 0,
          diameterBottom: dimensions.diameter,
          tessellation: 8,
        },
        scene,
      );
      nose.parent = root;
      nose.position.z = dimensions.length / 2 + dimensions.nose / 2;
      nose.rotation.x = Math.PI / 2;
      nose.material = materials.sand;
      const flame = CreateCylinder(
        `enemy-missile-flame-${projectile.id}`,
        {
          height: dimensions.flame,
          diameterTop: dimensions.diameter * 0.8,
          diameterBottom: 0,
          tessellation: 7,
        },
        scene,
      );
      flame.parent = root;
      flame.position.z = -(dimensions.length / 2 + dimensions.flame / 2);
      flame.rotation.x = Math.PI / 2;
      flame.material = materials.rocketFlame;
    } else if (projectile.kind === 'mortar') {
      const round = CreateSphere(`enemy-mortar-${projectile.id}`, { diameter: 0.3, segments: 7 }, scene);
      round.parent = root;
      round.scaling.z = 1.45;
      round.material = materials.mortar;
    } else {
      const diameter =
        projectile.kind === 'machine-gun' ? 0.1 : projectile.kind === 'autocannon' ? 0.17 : 0.24;
      const round = CreateSphere(`enemy-round-${projectile.id}`, { diameter, segments: 6 }, scene);
      round.parent = root;
      round.material =
        projectile.kind === 'machine-gun'
          ? materials.machineGun
          : projectile.kind === 'autocannon'
            ? materials.autocannon
            : projectile.kind === 'tank-shell'
              ? materials.shell
              : materials.projectile;
    }
    if (!missile && projectile.kind !== 'mortar') {
      const width =
        projectile.kind === 'machine-gun'
          ? 0.025
          : projectile.kind === 'autocannon'
            ? 0.05
            : projectile.kind === 'enemy-round'
              ? 0.06
              : 0.07;
      const depth =
        projectile.kind === 'machine-gun'
          ? 0.65
          : projectile.kind === 'autocannon'
            ? 1
            : projectile.kind === 'enemy-round'
              ? 0.85
              : 0.75;
      const tail = CreateBox(`enemy-round-tail-${projectile.id}`, { width, height: width, depth }, scene);
      tail.parent = root;
      tail.position.z = projectile.kind === 'enemy-round' ? -0.48 : -depth * 0.55;
      tail.material = projectile.kind === 'machine-gun' ? materials.machineGun : materials.hostileBeam;
    }
  }
  root.position.set(initialPosition.x, initialPosition.y, initialPosition.z);
  orientAlongVelocity(root, projectile.velocity);
  return { id: projectile.id, kind: projectile.kind, root, shadowMeshes };
}

function syncProjectiles(
  scene: Scene,
  shadows: ShadowGenerator,
  registeredShadows: Set<AbstractMesh>,
  materials: VisualMaterials,
  views: Map<string, ProjectileView>,
  rocketPositions: Map<string, Readonly<WorldVector3>>,
  pendingProjectileOrigins: ReadonlyMap<string, Readonly<WorldVector3>>,
  equipmentByActor: Readonly<Record<string, GroundEquipmentId>> | undefined,
  snapshots: readonly ProjectileSnapshot[],
  delta: number,
): void {
  const activeIds = new Set<string>();
  for (const projectile of snapshots) {
    activeIds.add(projectile.id);
    let view = views.get(projectile.id);
    let created = false;
    if (!view) {
      const initialPosition = pendingProjectileOrigins.get(projectile.id);
      const equipment = equipmentByActor?.[projectile.ownerId];
      const style = equipment ? GROUND_EQUIPMENT_PRESENTATION[equipment].projectileStyle : 'round';
      view = createProjectile(scene, materials, projectile, initialPosition, style);
      views.set(projectile.id, view);
      created = true;
      if (projectile.kind === 'rocket' || isMissileProjectile(projectile.kind)) {
        rocketPositions.set(projectile.id, view.root.position);
      }
      for (const mesh of view.shadowMeshes) {
        shadows.addShadowCaster(mesh, false);
        registeredShadows.add(mesh);
      }
    }
    if (!created) {
      const easing = 1 - Math.exp(-delta * 28);
      view.root.position.x += (projectile.position.x - view.root.position.x) * easing;
      view.root.position.y += (projectile.position.y - view.root.position.y) * easing;
      view.root.position.z += (projectile.position.z - view.root.position.z) * easing;
    }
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
    rocketPositions.delete(id);
  }
}

function setBoundedOrigin(
  origins: Map<string, Readonly<WorldVector3>>,
  projectileId: string,
  origin: Readonly<WorldVector3>,
): void {
  if (!origins.has(projectileId) && origins.size >= MAX_PENDING_PROJECTILE_ORIGINS) {
    const oldest = origins.keys().next().value;
    if (oldest !== undefined) origins.delete(oldest);
  }
  origins.set(projectileId, origin);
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

function orientAlongVelocity(root: TransformNode, velocity: WorldVector3): void {
  const horizontal = Math.hypot(velocity.x, velocity.z);
  if (horizontal === 0 && velocity.y === 0) return;
  root.rotation.set(-Math.atan2(velocity.y, horizontal), Math.atan2(velocity.x, velocity.z), 0);
}

function missileDimensions(kind: ProjectileSnapshot['kind']): {
  readonly length: number;
  readonly diameter: number;
  readonly nose: number;
  readonly flame: number;
} {
  if (kind === 'enemy-round') return { length: 0.64, diameter: 0.16, nose: 0.22, flame: 0.25 };
  if (kind === 'sam') return { length: 1.05, diameter: 0.2, nose: 0.28, flame: 0.36 };
  if (kind === 'air-to-air-missile') return { length: 0.82, diameter: 0.15, nose: 0.23, flame: 0.3 };
  if (kind === 'air-to-ground-missile') return { length: 0.98, diameter: 0.22, nose: 0.25, flame: 0.34 };
  if (kind === 'air-to-ground-rocket') return { length: 0.67, diameter: 0.12, nose: 0.13, flame: 0.22 };
  return { length: 0.62, diameter: 0.13, nose: 0.2, flame: 0.24 };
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
    machineGun: create('sortie-machine-gun', '#ffd690', '#ffb24c'),
    autocannon: create('sortie-autocannon', '#ffad45', '#ff6b22'),
    shell: create('sortie-tank-shell', '#d9d4bd', '#ffcf68'),
    mortar: create('sortie-mortar-round', '#64665d', '#ff9340'),
    impact: create('sortie-impact', '#ffd17a', '#ff9d38', 0.82),
  };
}
