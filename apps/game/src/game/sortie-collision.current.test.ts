import { CONTRACT_FORMAT_VERSION, type FlightInput } from '@voxel-strike/contracts';
import {
  DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  generateSortie,
} from '@voxel-strike/generation';
import { createCombatSession, stepFlightWithImpact } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';

import { flightInput } from './sortie-collision.test-helper';
import { latestSortieDescriptor, resolveSortieRules } from './sortie-rules';
import { SortieTerrain } from './sortie-terrain';

const GENERATORS = [
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
] as const;

// Isolate flight collision from hostile projectiles while keeping the generated
// camp's actual occupancy, materials and current combat flight configuration.
describe.each(GENERATORS)('current camp collision calibration %s', (generatorVersion) => {
  it('clears the warehouse in cruise and reports a physical wall impact at low clearance', () => {
    const generated = generateSortie(43, generatorVersion);
    const terrain = new SortieTerrain(generated.world, generated.structures);
    const warehouse = generated.structures.find(({ id }) => id === 'warehouse-hammer')!;
    const size = generated.world.voxelSize;
    const centerX =
      ((Math.min(...warehouse.cells.map(({ x }) => x)) + Math.max(...warehouse.cells.map(({ x }) => x)) + 1) *
        size) /
      2;
    const wallZ = (Math.max(...warehouse.cells.map(({ z }) => z)) + 1) * size;
    const config = resolveSortieRules(latestSortieDescriptor(43, 'relaxed', generatorVersion)).combat;
    const makeSession = () =>
      createCombatSession(
        {
          ...generated.combat,
          flightSpawn: {
            ...generated.combat.flightSpawn,
            position: { x: centerX, y: 0, z: wallZ + 6 },
          },
          threats: [],
          supplies: [],
        },
        terrain,
        config,
      );
    const step = (session: ReturnType<typeof makeSession>, input: FlightInput) =>
      session.step({
        formatVersion: CONTRACT_FORMAT_VERSION,
        type: 'sortie-input',
        playerId: generated.combat.playerId,
        tick: session.getSnapshot().tick + 1,
        input: { flight: input, aimPoint: null },
      });
    const towardWall = flightInput({ x: 0, z: -1 });
    const cruise = makeSession();
    for (let tick = 0; tick < 100; tick += 1) step(cruise, towardWall);
    expect(cruise.getSnapshot().resources.armor).toBe(100);
    expect(cruise.getSnapshot().flight.position.z).toBeLessThan(wallZ - 4);
    expect(cruise.getSnapshot().flight.velocity.z).toBeLessThan(-12);

    const lowApproach = makeSession();
    const stationaryHover = { ...flightInput({ x: 0, z: 0 }), hover: true };
    for (let tick = 0; tick < 120; tick += 1) step(lowApproach, stationaryHover);
    expect(lowApproach.getSnapshot().flight.hoverActive).toBe(true);
    for (let tick = 0; tick < 90 && lowApproach.getSnapshot().flight.position.z > wallZ + 3.6; tick += 1) {
      step(lowApproach, { ...towardWall, hover: true });
    }
    expect(lowApproach.getSnapshot().flight.position.z).toBeLessThanOrEqual(wallZ + 3.6);
    for (let tick = 0; tick < 90; tick += 1) step(lowApproach, towardWall);
    expect(lowApproach.getSnapshot().resources.armor).toBe(100);
    expect(lowApproach.getSnapshot().flight.position.z).toBeLessThan(wallZ - 4);
    expect(lowApproach.getSnapshot().flight.velocity.z).toBeLessThan(-12);

    // A close low-altitude run-up with sufficient inward momentum to reach
    // the back wall before altitude guidance can climb. Its initial collision
    // box is entirely outside the structure and above the prepared ground.
    const wallBaseY = Math.min(...warehouse.cells.map(({ y }) => y)) * size;
    const initial = makeSession().getSnapshot().flight;
    const runUp = {
      ...initial,
      position: { x: centerX, y: wallBaseY + 2.5, z: wallZ + 2.7 },
      velocity: { x: 0, y: 0, z: -12 },
      hoverActive: true,
    };
    const contact = stepFlightWithImpact(runUp, towardWall, terrain, config.flight);
    expect(contact.impact).toBeDefined();
    expect(contact.impact!.normal.z).toBe(1);
    expect(contact.impact!.speed).toBeGreaterThan(config.collisionDamage!.minimumSpeed);
    expect(contact.snapshot.velocity.z).toBeGreaterThan(0);
    expect(contact.snapshot.position.z).toBeGreaterThanOrEqual(wallZ + 2.59);
  }, 120_000);
});
