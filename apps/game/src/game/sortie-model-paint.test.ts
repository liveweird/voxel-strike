import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { expect, it } from 'vitest';

import { SortieModelLibrary } from './sortie-model-library';
import { glbBytes } from './sortie-model-test-helpers';
import { createSortieRuntimeFromDescriptor, type SortiePresentation } from './sortie-replay';
import { latestSortieDescriptor } from './sortie-rules';
import { createSortieVisuals, type SortieVisuals } from './sortie-visuals';

it('paints installed enemies for the sortie biome and reuses their original model downloads', async () => {
  const { generated } = createSortieRuntimeFromDescriptor(latestSortieDescriptor(42, 'relaxed', '1.8.0'));
  const threats = generated.combat.threats ?? [];
  const [ground, turret] = threats.filter((threat) => !threat.aerial && !threat.patrol);
  const air = threats.find((threat) => threat.aerial);
  if (!ground || !turret || !air) throw new Error('Expected ground, legacy turret, and aerial fixtures.');

  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const shadows = new ShadowGenerator(
    32,
    new DirectionalLight('paint-fixture', new Vector3(0, -1, 0), scene),
  );
  const requests: string[] = [];
  const models = new SortieModelLibrary(scene, (id) => {
    requests.push(id);
    return glbBytes(id);
  });
  const fixtures = [
    { root: `scout-${ground.id}`, material: 'olive' },
    { root: `turret-${turret.id}`, material: 'olive' },
    { root: `enemy-${air.id}-root`, material: 'enemy-mi24-olive' },
  ];
  const paintColors = () =>
    fixtures.map(({ root, material }) => {
      const meshes = scene.getTransformNodeByName(root)?.getChildMeshes();
      const paint = meshes?.find((mesh) => mesh.material?.name === material)?.material;
      if (!(paint instanceof PBRMaterial)) throw new Error(`Missing ${material} on ${root}.`);
      return paint.albedoColor.clone();
    });

  let visuals: SortieVisuals | undefined;
  let previousColors: Color3[] | undefined;
  try {
    for (const [biome, hex] of [
      ['desert', '#ad9059'],
      ['forest', '#4d6244'],
      ['arctic', '#c7d1d1'],
      ['desert', '#ad9059'],
    ] as const) {
      const next: SortiePresentation = {
        ...generated,
        mission: { ...generated.mission, biome },
        equipment: { [ground.id]: 'uaz-469' },
      };
      await models.prepare(next);
      if (previousColors) expect(paintColors()).toEqual(previousColors);
      visuals?.dispose();
      visuals = createSortieVisuals(scene, shadows, next, models);
      previousColors = paintColors();
      const expected = Color3.FromHexString(hex).toLinearSpace(true);
      for (const color of previousColors) expect(color, biome).toEqual(expected);
    }

    expect(requests).toEqual(expect.arrayContaining(['uaz-469', 'legacy-turret', 'mi-24']));
    expect(new Set(requests).size).toBe(requests.length);
  } finally {
    visuals?.dispose();
    models.dispose();
    scene.dispose();
    engine.dispose();
  }
});
