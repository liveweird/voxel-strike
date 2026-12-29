import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Scene } from '@babylonjs/core/scene.js';
import { GLTF2Export } from '@babylonjs/serializers/glTF/2.0/glTFSerializer.js';

import { createApacheModel } from '../src/game/models/apache.js';
import { createScoutVehicle } from '../src/game/models/scout-vehicles.js';

const outputDirectory = resolve(process.argv[2] ?? '../../artifacts/model-exports');
await mkdir(outputDirectory, { recursive: true });

await exportModel('uaz-469', (scene) => {
  const materials = {
    olive: paint(scene, 'olive', '#596244'),
    sand: paint(scene, 'sand', '#b69b65'),
    dark: paint(scene, 'dark', '#282c28'),
  };
  const scout = createScoutVehicle(scene, materials, 'uaz-469', 'uaz-469');
  const windupAnchor = new TransformNode('scout-windup-anchor-uaz-469', scene);
  windupAnchor.parent = scout.swivel;
  windupAnchor.position.copyFrom(scout.windupPosition);
});
await exportModel('apache', (scene) => {
  createApacheModel(scene);
  const rotorBlur = scene.getMaterialByName('helicopter-rotor-blur');
  if (rotorBlur instanceof StandardMaterial) rotorBlur.twoSidedLighting = true;
});

function paint(scene: Scene, name: string, color: string): PBRMaterial {
  const material = new PBRMaterial(name, scene);
  material.albedoColor = Color3.FromHexString(color).toLinearSpace(true);
  material.metallic = 0;
  material.roughness = 0.9;
  return material;
}

async function exportModel(name: string, create: (scene: Scene) => void): Promise<void> {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    create(scene);
    const fileName = `${name}.glb`;
    const { files } = await GLTF2Export.GLBAsync(scene, name);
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
