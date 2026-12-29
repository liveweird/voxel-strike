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
import { createScoutVehicle } from '../src/game/models/scout-vehicles.js';

const outputDirectory = resolve(process.argv[2] ?? '../../artifacts/model-exports');
await mkdir(outputDirectory, { recursive: true });
const aircraftOptions = { removeNoopRootNodes: false };

await exportModel('uaz-469', (scene) => {
  const materials = {
    olive: paint(scene, 'olive', Color3.FromHexString('#596244')),
    sand: paint(scene, 'sand', Color3.FromHexString('#b69b65')),
    dark: paint(scene, 'dark', Color3.FromHexString('#282c28')),
  };
  const scout = createScoutVehicle(scene, materials, 'uaz-469', 'uaz-469');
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
