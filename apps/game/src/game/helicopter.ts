import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { FlightSnapshot } from '@voxel-strike/contracts';

const MAX_BANK_RADIANS = 0.3;
const MAX_PITCH_RADIANS = 0.18;
const BANK_PER_LATERAL_SPEED = 0.04;
const PITCH_PER_FORWARD_SPEED = 0.02;
const ATTITUDE_RESPONSE_PER_SECOND = 4.5;

export interface HelicopterView {
  root: TransformNode;
  shadowMeshes: readonly AbstractMesh[];
  reset(snapshot: FlightSnapshot): void;
  update(snapshot: FlightSnapshot, deltaSeconds: number): void;
  dispose(): void;
}

/**
 * Creates an original, low-poly military-diorama helicopter. The model faces +Z at yaw zero;
 * its under-nose turret follows the snapshot's independent aim heading.
 */
export function createHelicopter(scene: Scene): HelicopterView {
  const root = new TransformNode('helicopter-root', scene);
  const attitude = new TransformNode('helicopter-attitude', scene);
  attitude.parent = root;
  const materials = createMaterials(scene);
  const shadowMeshes: AbstractMesh[] = [];

  const register = <T extends Mesh>(mesh: T, parent: TransformNode = attitude): T => {
    mesh.parent = parent;
    shadowMeshes.push(mesh);
    return mesh;
  };

  const body = register(CreateSphere('helicopter-fuselage', { diameter: 2, segments: 8 }, scene));
  body.scaling.set(1.05, 0.68, 1.48);
  body.position.set(0, 0.02, 0.34);
  body.material = materials.olive;
  body.convertToFlatShadedMesh();

  const cockpit = register(CreateSphere('helicopter-cockpit', { diameter: 1.5, segments: 6 }, scene));
  cockpit.scaling.set(0.82, 0.6, 0.9);
  cockpit.position.set(0, 0.18, 1.25);
  cockpit.material = materials.glass;
  cockpit.convertToFlatShadedMesh();

  const cockpitBrow = register(CreateBox('cockpit-brow', { width: 1.5, height: 0.14, depth: 0.32 }, scene));
  cockpitBrow.position.set(0, 0.72, 1.25);
  cockpitBrow.rotation.x = -0.12;
  cockpitBrow.material = materials.sand;

  const engineDeck = register(CreateBox('engine-deck', { width: 1.28, height: 0.38, depth: 1.25 }, scene));
  engineDeck.position.set(0, 0.72, -0.32);
  engineDeck.material = materials.olive;

  for (const side of [-1, 1]) {
    const intake = register(
      CreateBox(`engine-intake-${side}`, { width: 0.16, height: 0.28, depth: 0.54 }, scene),
    );
    intake.position.set(side * 0.66, 0.72, -0.2);
    intake.material = materials.dark;

    const armorPanel = register(
      CreateBox(`fuselage-panel-${side}`, { width: 0.08, height: 0.48, depth: 0.92 }, scene),
    );
    armorPanel.position.set(side * 1.02, 0.02, 0.26);
    armorPanel.rotation.z = side * -0.08;
    armorPanel.material = materials.sand;
  }

  const tailBoom = register(
    CreateCylinder(
      'tail-boom',
      { height: 3.2, diameterTop: 0.55, diameterBottom: 0.2, tessellation: 6 },
      scene,
    ),
  );
  tailBoom.position.set(0, 0.18, -2.02);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.material = materials.olive;

  const tailFin = register(CreateBox('tail-fin', { width: 0.14, height: 1.05, depth: 0.75 }, scene));
  tailFin.position.set(0, 0.62, -3.44);
  tailFin.rotation.x = -0.28;
  tailFin.material = materials.sand;

  const tailPlane = register(CreateBox('tail-plane', { width: 1.35, height: 0.1, depth: 0.55 }, scene));
  tailPlane.position.set(0, 0.28, -3.24);
  tailPlane.material = materials.olive;

  for (const side of [-1, 1]) {
    const stubWing = register(
      CreateBox(`stub-wing-${side}`, { width: 1.35, height: 0.12, depth: 0.62 }, scene),
    );
    stubWing.position.set(side * 1.0, -0.1, 0.2);
    stubWing.rotation.z = side * -0.1;
    stubWing.material = materials.olive;

    const weaponPod = register(
      CreateCylinder(`weapon-pod-${side}`, { height: 1.12, diameter: 0.3, tessellation: 8 }, scene),
    );
    weaponPod.position.set(side * 1.42, -0.32, 0.3);
    weaponPod.rotation.x = Math.PI / 2;
    weaponPod.material = materials.dark;

    const skid = register(
      CreateCylinder(`landing-skid-${side}`, { height: 3.05, diameter: 0.11, tessellation: 6 }, scene),
    );
    skid.position.set(side * 0.77, -0.88, 0.12);
    skid.rotation.x = Math.PI / 2;
    skid.material = materials.dark;

    for (const z of [-0.62, 0.76]) {
      const strut = register(
        CreateCylinder(
          `landing-strut-${side}-${z}`,
          { height: 0.78, diameter: 0.09, tessellation: 6 },
          scene,
        ),
      );
      strut.position.set(side * 0.62, -0.52, z);
      strut.rotation.z = side * -0.24;
      strut.material = materials.dark;
    }
  }

  const mast = register(
    CreateCylinder('main-rotor-mast', { height: 0.62, diameter: 0.18, tessellation: 8 }, scene),
  );
  mast.position.set(0, 1.02, -0.08);
  mast.material = materials.dark;

  const mainRotor = new TransformNode('main-rotor', scene);
  mainRotor.parent = attitude;
  mainRotor.position.set(0, 1.34, -0.08);
  const rotorHub = register(
    CreateCylinder('main-rotor-hub', { height: 0.16, diameter: 0.42, tessellation: 8 }, scene),
    mainRotor,
  );
  rotorHub.material = materials.sand;

  const rotorDisc = CreateDisc('main-rotor-blur', { radius: 2.48, tessellation: 48 }, scene);
  rotorDisc.parent = mainRotor;
  rotorDisc.position.y = -0.025;
  rotorDisc.rotation.x = Math.PI / 2;
  rotorDisc.material = materials.rotorBlur;
  rotorDisc.isPickable = false;

  const rotorEdge = CreateTorus(
    'main-rotor-edge',
    { diameter: 4.86, thickness: 0.025, tessellation: 48 },
    scene,
  );
  rotorEdge.parent = mainRotor;
  rotorEdge.position.y = -0.02;
  rotorEdge.material = materials.rotorEdge;
  rotorEdge.isPickable = false;

  for (let index = 0; index < 2; index += 1) {
    const sweep = CreateBox(`main-rotor-sweep-${index}`, { width: 4.66, height: 0.012, depth: 0.055 }, scene);
    sweep.parent = mainRotor;
    sweep.position.y = -0.005;
    sweep.rotation.y = (index * Math.PI) / 2 + Math.PI / 7;
    sweep.material = materials.rotorSweep;
    sweep.isPickable = false;
  }

  for (let index = 0; index < 4; index += 1) {
    const angle = (index * Math.PI) / 2;
    const blade = register(
      CreateBox(`main-rotor-blade-${index}`, { width: 2.35, height: 0.045, depth: 0.24 }, scene),
      mainRotor,
    );
    blade.position.set(Math.cos(angle) * 1.28, 0, -Math.sin(angle) * 1.28);
    blade.rotation.y = angle;
    blade.material = materials.rotor;
  }

  const tailRotor = new TransformNode('tail-rotor', scene);
  tailRotor.parent = attitude;
  tailRotor.position.set(0.14, 0.36, -3.52);
  const tailHub = register(
    CreateCylinder('tail-rotor-hub', { height: 0.28, diameter: 0.22, tessellation: 8 }, scene),
    tailRotor,
  );
  tailHub.rotation.z = Math.PI / 2;
  tailHub.material = materials.sand;

  const tailRotorDisc = CreateDisc('tail-rotor-blur', { radius: 0.92, tessellation: 32 }, scene);
  tailRotorDisc.parent = tailRotor;
  tailRotorDisc.position.x = 0.015;
  tailRotorDisc.rotation.y = Math.PI / 2;
  tailRotorDisc.material = materials.rotorBlur;
  tailRotorDisc.isPickable = false;
  for (let index = 0; index < 3; index += 1) {
    const angle = (index * Math.PI * 2) / 3;
    const blade = register(
      CreateBox(`tail-rotor-blade-${index}`, { width: 0.08, height: 0.92, depth: 0.07 }, scene),
      tailRotor,
    );
    blade.position.set(0, Math.cos(angle) * 0.46, Math.sin(angle) * 0.46);
    blade.rotation.x = angle;
    blade.material = materials.rotor;
  }

  const turret = new TransformNode('nose-turret', scene);
  turret.parent = attitude;
  turret.position.set(0, -0.62, 1.12);
  const turretPod = register(CreateSphere('nose-turret-pod', { diameter: 0.48, segments: 6 }, scene), turret);
  turretPod.material = materials.dark;
  turretPod.convertToFlatShadedMesh();
  const turretBarrel = register(
    CreateCylinder('nose-turret-barrel', { height: 0.82, diameter: 0.09, tessellation: 8 }, scene),
    turret,
  );
  turretBarrel.position.z = 0.46;
  turretBarrel.rotation.x = Math.PI / 2;
  turretBarrel.material = materials.dark;

  const accent = register(CreateBox('fuselage-accent', { width: 0.62, height: 0.08, depth: 0.34 }, scene));
  accent.position.set(0, 0.65, 0.22);
  accent.material = materials.orange;

  let rotorPhase = 0;
  let tailRotorPhase = 0;
  let visualBank = 0;
  let visualPitch = 0;
  let disposed = false;

  return {
    root,
    shadowMeshes,
    reset(snapshot: FlightSnapshot): void {
      if (disposed) return;
      root.position.set(snapshot.position.x, snapshot.position.y, snapshot.position.z);
      root.rotation.y = snapshot.yawRadians;
      const target = targetAttitude(snapshot);
      visualBank = target.bank;
      visualPitch = target.pitch;
      attitude.rotation.z = visualBank;
      attitude.rotation.x = visualPitch;
      turret.rotation.y = normalizeAngle(snapshot.aimRadians - snapshot.yawRadians);
      rotorPhase = 0;
      tailRotorPhase = 0;
      mainRotor.rotation.y = 0;
      tailRotor.rotation.x = 0;
    },
    update(snapshot: FlightSnapshot, deltaSeconds: number): void {
      if (disposed) return;
      const delta = Number.isFinite(deltaSeconds) ? Math.min(Math.max(deltaSeconds, 0), 0.1) : 0;
      root.position.set(snapshot.position.x, snapshot.position.y, snapshot.position.z);
      root.rotation.y = snapshot.yawRadians;

      const target = targetAttitude(snapshot);
      if (delta > 0) {
        const easing = 1 - Math.exp(-delta * ATTITUDE_RESPONSE_PER_SECOND);
        visualBank += (target.bank - visualBank) * easing;
        visualPitch += (target.pitch - visualPitch) * easing;
      }
      attitude.rotation.z = visualBank;
      attitude.rotation.x = visualPitch;

      turret.rotation.y = normalizeAngle(snapshot.aimRadians - snapshot.yawRadians);
      rotorPhase = (rotorPhase + delta * (snapshot.hoverActive ? 34 : 31)) % (Math.PI * 2);
      tailRotorPhase = (tailRotorPhase + delta * 68) % (Math.PI * 2);
      mainRotor.rotation.y = rotorPhase;
      tailRotor.rotation.x = tailRotorPhase;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      root.dispose(false);
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}

function targetAttitude(snapshot: FlightSnapshot): { bank: number; pitch: number } {
  const sinYaw = Math.sin(snapshot.yawRadians);
  const cosYaw = Math.cos(snapshot.yawRadians);
  const localLateral = snapshot.velocity.x * cosYaw - snapshot.velocity.z * sinYaw;
  const localForward = snapshot.velocity.x * sinYaw + snapshot.velocity.z * cosYaw;
  return {
    bank: clamp(-localLateral * BANK_PER_LATERAL_SPEED, -MAX_BANK_RADIANS, MAX_BANK_RADIANS),
    pitch: clamp(localForward * PITCH_PER_FORWARD_SPEED, -MAX_PITCH_RADIANS, MAX_PITCH_RADIANS),
  };
}

function createMaterials(
  scene: Scene,
): Record<
  'olive' | 'sand' | 'glass' | 'dark' | 'rotor' | 'rotorBlur' | 'rotorEdge' | 'rotorSweep' | 'orange',
  StandardMaterial
> {
  const create = (name: string, diffuse: string, specular: string): StandardMaterial => {
    const material = new StandardMaterial(name, scene);
    material.diffuseColor = Color3.FromHexString(diffuse);
    material.specularColor = Color3.FromHexString(specular);
    return material;
  };

  const glass = create('helicopter-glass', '#243638', '#758b81');
  glass.alpha = 0.94;

  const rotorBlur = create('helicopter-rotor-blur', '#74786d', '#000000');
  rotorBlur.alpha = 0.075;
  rotorBlur.disableLighting = true;
  rotorBlur.backFaceCulling = false;

  const rotorEdge = create('helicopter-rotor-edge', '#9a9b8e', '#000000');
  rotorEdge.alpha = 0.14;
  rotorEdge.disableLighting = true;

  const rotorSweep = create('helicopter-rotor-sweep', '#b4b2a1', '#000000');
  rotorSweep.alpha = 0.18;
  rotorSweep.disableLighting = true;

  return {
    olive: create('helicopter-olive', '#5b6545', '#252b1e'),
    sand: create('helicopter-sand', '#b29a66', '#3b3324'),
    glass,
    dark: create('helicopter-dark', '#272b28', '#555b55'),
    rotor: create('helicopter-rotor', '#34372f', '#11130f'),
    rotorBlur,
    rotorEdge,
    rotorSweep,
    orange: create('helicopter-accent', '#d27738', '#482415'),
  };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

function normalizeAngle(angle: number): number {
  const fullTurn = Math.PI * 2;
  return ((((angle + Math.PI) % fullTurn) + fullTurn) % fullTurn) - Math.PI;
}
