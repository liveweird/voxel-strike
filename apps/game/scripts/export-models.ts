import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import '@babylonjs/serializers/glTF/2.0/Extensions/KHR_materials_unlit.js';
import { GLTF2Export, type IExportOptions } from '@babylonjs/serializers/glTF/2.0/glTFSerializer.js';

import { createApacheModel } from '../src/game/models/apache.js';
import { createEnemyHelicopterModel } from '../src/game/models/enemy-helicopters.js';
import { createGroundEquipment, type GroundEquipmentModel } from '../src/game/models/ground-equipment.js';
import { createMortarTeam } from '../src/game/models/mortar-team.js';
import { createScoutVehicle } from '../src/game/models/scout-vehicles.js';
import { createShoulderFiredSoldier } from '../src/game/models/shoulder-fired-soldier.js';
import { createStrategicEquipment } from '../src/game/models/strategic-equipment.js';
import { exportSortieModels } from './export-sortie-models.js';

const outputDirectory = resolve(process.argv[2] ?? '../../artifacts/model-exports');
await mkdir(outputDirectory, { recursive: true });
const aircraftOptions = { removeNoopRootNodes: false };

await exportModel('uaz-469', (scene) => {
  const scout = createScoutVehicle(
    scene,
    { ...groundPaint(scene), ...vehicleTrim(scene), skin: crewSkin(scene) },
    'uaz-469',
    'uaz-469',
  );
  const windupAnchor = new TransformNode('scout-windup-anchor-uaz-469', scene);
  windupAnchor.parent = scout.swivel;
  windupAnchor.position.copyFrom(scout.windupPosition);
});
await exportModel(
  'apache',
  (scene) => {
    scene.useRightHandedSystem = true;
    createApacheModel(scene);
    convertAircraftMaterials(scene);
  },
  aircraftOptions,
);
for (const variant of ['mi-24', 'mi-28', 'ka-50'] as const) {
  await exportModel(
    variant,
    (scene) => {
      scene.useRightHandedSystem = true;
      createEnemyHelicopterModel(scene, variant.replace('-', ''), variant);
      convertAircraftMaterials(scene);
    },
    aircraftOptions,
  );
}

await exportGroundModel('btr-80', (scene, materials) => {
  const scout = createScoutVehicle(scene, { ...materials, ...vehicleTrim(scene) }, 'model', 'btr-80');
  const windup = new TransformNode('ground-windup', scene);
  windup.parent = scout.swivel;
  windup.position.copyFrom(scout.windupPosition);
  return {
    root: scout.root,
    swivel: scout.swivel,
    primaryWeaponAnchor: scout.weaponAnchor,
    recolorableParts: scout.armoredParts,
  };
});
for (const variant of ['igla', 'strela'] as const) {
  await exportGroundModel(variant, (scene, materials) => {
    const soldier = createShoulderFiredSoldier(
      scene,
      {
        ...materials,
        skin: crewSkin(scene),
        webbing: paint(scene, 'webbing', Color3.FromHexString('#46432f')),
        steel: paint(scene, 'steel', Color3.FromHexString('#565757')),
        ...(variant === 'igla'
          ? { glass: paint(scene, 'sight-glass', Color3.FromHexString('#41637c')) }
          : {}),
        tube: paint(scene, 'launcher', Color3.FromHexString(variant === 'igla' ? '#525437' : '#947e42')),
      },
      'model',
      variant,
    );
    return {
      root: soldier.root,
      swivel: soldier.root,
      primaryWeaponAnchor: soldier.weaponAnchor,
      recolorableParts: soldier.armoredParts,
    };
  });
}
await exportGroundModel('mortar-team', (scene, materials) => {
  const team = createMortarTeam(scene, materials, 'model');
  return {
    root: team.root,
    swivel: team.root,
    primaryWeaponAnchor: team.weaponAnchor,
    recolorableParts: team.recolorableParts,
  };
});
for (const variant of ['bmp-2', 't-72', 't-80', 'zsu-23-4', '2k22-tunguska-m'] as const) {
  await exportGroundModel(variant, (scene, materials) =>
    createGroundEquipment(scene, { ...materials, ...vehicleTrim(scene) }, 'model', variant),
  );
}
for (const variant of ['9k33-osa', '9k37-buk', 's-300ps', 'scud-b', 'bm-21-grad'] as const) {
  await exportGroundModel(variant, (scene, materials) => {
    if (variant === '9k37-buk') {
      const radome = paint(scene, 'radome', Color3.FromHexString('#bdae87'));
      return createStrategicEquipment(
        scene,
        { ...materials, ...vehicleTrim(scene), sand: radome },
        'model',
        variant,
      );
    }
    return createStrategicEquipment(scene, { ...materials, ...vehicleTrim(scene) }, 'model', variant);
  });
}
await exportSortieModels(exportModel);

type GroundExportRig = Pick<
  GroundEquipmentModel,
  'root' | 'swivel' | 'primaryWeaponAnchor' | 'recolorableParts'
> &
  Partial<Pick<GroundEquipmentModel, 'weaponAnchors'>>;

async function exportGroundModel(
  name: string,
  create: (scene: Scene, materials: ReturnType<typeof groundPaint>) => GroundExportRig,
): Promise<void> {
  await exportModel(
    name,
    (scene) => {
      scene.useRightHandedSystem = true;
      const { root, swivel, primaryWeaponAnchor, weaponAnchors, recolorableParts } = create(
        scene,
        groundPaint(scene),
      );
      root.name += ':ground-root';
      if (swivel !== root) swivel.name += ':ground-swivel';
      primaryWeaponAnchor.name += ':ground-muzzle';
      for (const [index, node] of (weaponAnchors ?? []).entries()) {
        if (index > 0) node.name += `:ground-muzzle-${index + 1}`;
      }
      for (const part of recolorableParts) part.name = `wreck-${part.name}`;
    },
    { removeNoopRootNodes: false },
  );
}

function crewSkin(scene: Scene) {
  return paint(scene, 'skin', Color3.FromHexString('#d79b6c'));
}

function vehicleTrim(scene: Scene) {
  return {
    glass: paint(scene, 'windscreen', Color3.FromHexString('#354f62')),
    steel: paint(scene, 'steel', Color3.FromHexString('#565757')),
    lamp: paint(scene, 'headlamp', Color3.FromHexString('#e5dfc7')),
    amber: paint(scene, 'marker', Color3.FromHexString('#ed912d')),
  };
}

function groundPaint(scene: Scene) {
  return {
    olive: paint(scene, 'olive', Color3.FromHexString('#596244')),
    sand: paint(scene, 'sand', Color3.FromHexString('#b69b65')),
    dark: paint(scene, 'dark', Color3.FromHexString('#282c28')),
  };
}

function convertAircraftMaterials(scene: Scene): void {
  for (const standard of scene.materials.filter((material) => material instanceof StandardMaterial)) {
    const material = paint(scene, standard.name, standard.diffuseColor);
    material.alpha = standard.alpha;
    material.transparencyMode = standard.alpha < 1 ? Material.MATERIAL_ALPHABLEND : Material.MATERIAL_OPAQUE;
    material.backFaceCulling = standard.backFaceCulling;
    material.twoSidedLighting = !standard.backFaceCulling;
    material.unlit = standard.disableLighting;
    for (const mesh of scene.meshes) {
      if (mesh.material === standard) mesh.material = material;
    }
    standard.dispose();
  }
}

function paint(scene: Scene, name: string, color: Color3): PBRMaterial {
  const material = new PBRMaterial(name, scene);
  material.albedoColor = color.toLinearSpace(true);
  material.metallic = 0;
  material.roughness = 0.9;
  return material;
}

async function exportModel(
  name: string,
  create: (scene: Scene) => void,
  options?: IExportOptions,
): Promise<void> {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    create(scene);
    const fileName = `${name}.glb`;
    const { files } = await GLTF2Export.GLBAsync(scene, name, options);
    const glb = files[fileName];
    if (!(glb instanceof Blob)) throw new Error(`The exporter did not produce ${fileName}.`);
    const destination = resolve(outputDirectory, fileName);
    await writeFile(destination, new Uint8Array(await glb.arrayBuffer()));
    console.log(`Wrote ${destination}`);
  } finally {
    scene.dispose();
    engine.dispose();
  }
}
