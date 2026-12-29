import { describe, expect, it } from 'vitest';

import flightCommand from '../examples/flight-command.json';
import flightInput from '../examples/flight-input.json';
import flightSnapshot from '../examples/flight-snapshot.json';
import material from '../examples/material.json';
import mission from '../examples/mission.json';
import objectiveCompleted from '../examples/objective-completed.json';
import voxelChunkChanged from '../examples/voxel-chunk-changed.json';
import { ContractValidationError, assertContract, validateContract } from '../src/validation.js';

describe('contract examples', () => {
  it.each([
    ['FlightInput', flightInput],
    ['FlightCommand', flightCommand],
    ['FlightSnapshot', flightSnapshot],
    ['MaterialDefinition', material],
    ['MissionDefinition', mission],
    ['GameEvent', voxelChunkChanged],
    ['GameEvent', objectiveCompleted],
  ] as const)('accepts the %s example', (contract, example) => {
    expect(validateContract(contract, example)).toBe(true);
  });
});

describe('contract boundary validation', () => {
  it('rejects unknown fields instead of silently accepting drift', () => {
    expect(validateContract('FlightInput', { ...flightInput, boost: true })).toBe(false);
  });

  it('rejects input vector components outside the normalized range', () => {
    expect(
      validateContract('FlightInput', {
        ...flightInput,
        move: { x: 1.01, z: 0 },
      }),
    ).toBe(false);
  });

  it('rejects non-finite runtime numbers', () => {
    expect(
      validateContract('FlightSnapshot', {
        ...flightSnapshot,
        velocity: { x: Number.POSITIVE_INFINITY, y: 0, z: 0 },
      }),
    ).toBe(false);
  });

  it('rejects unsupported serialized contract versions', () => {
    expect(
      validateContract('FlightCommand', {
        ...flightCommand,
        formatVersion: '2.0.0',
      }),
    ).toBe(false);
  });

  it('rejects material identifiers reserved for empty voxels', () => {
    expect(validateContract('MaterialDefinition', { ...material, id: 0 })).toBe(false);
  });

  it('rejects malformed mission objective variants', () => {
    expect(
      validateContract('MissionDefinition', {
        ...mission,
        objectives: [{ id: 'unknown-task', type: 'escort', targetId: 'convoy' }],
      }),
    ).toBe(false);
  });

  it('accepts biome identities for forest and Arctic tundra and rejects unknown biomes', () => {
    expect(validateContract('MissionDefinition', { ...mission, biome: 'forest' })).toBe(true);
    expect(validateContract('MissionDefinition', { ...mission, biome: 'arctic' })).toBe(true);
    expect(validateContract('MissionDefinition', { ...mission, biome: 'tundra' })).toBe(false);
  });

  it('rejects missions without an authored or seeded source', () => {
    const missionWithoutSource: Partial<typeof mission> = { ...mission };
    delete missionWithoutSource.source;

    expect(validateContract('MissionDefinition', missionWithoutSource)).toBe(false);
  });

  it('requires a stable generator identity and version for a seeded mission', () => {
    expect(
      validateContract('MissionDefinition', {
        ...mission,
        source: { type: 'seeded', generatorId: 'desert-sortie-generator' },
      }),
    ).toBe(false);
    expect(
      validateContract('MissionDefinition', {
        ...mission,
        source: {
          type: 'seeded',
          generatorId: 'desert-sortie-generator',
          generatorVersion: '1.0.0-rc.01',
        },
      }),
    ).toBe(false);
  });

  it('accepts a SemVer prerelease and build identifier for a seeded mission', () => {
    expect(
      validateContract('MissionDefinition', {
        ...mission,
        source: {
          type: 'seeded',
          generatorId: 'desert-sortie-generator',
          generatorVersion: '1.0.0-rc.1+build.5',
        },
      }),
    ).toBe(true);
  });

  it('accepts a versioned authored mission source', () => {
    expect(
      validateContract('MissionDefinition', {
        ...mission,
        source: { type: 'authored', contentId: 'first-sortie', contentVersion: '1.0.0' },
      }),
    ).toBe(true);
  });

  it('rejects a destroy objective requiring more targets than it declares', () => {
    const impossibleMission = {
      ...mission,
      objectives: [{ id: 'destroy-radar', type: 'destroy', targetIds: ['radar-north'], requiredCount: 2 }],
    };

    expect(validateContract('MissionDefinition', impossibleMission)).toBe(false);
    expect(() => assertContract('MissionDefinition', impossibleMission)).toThrow(/requiredCount/);
  });

  it('accepts a bounded voxel-destruction objective', () => {
    expect(
      validateContract('MissionDefinition', {
        ...mission,
        objectives: [
          {
            id: 'demolish-bridge',
            type: 'destroy-structure',
            label: 'Demolish the bridge',
            structureId: 'river-bridge',
            targetKind: 'bridge',
            targetPosition: { x: 48, y: 6, z: 48 },
            initialVoxelCount: 240,
            requiredRemovedVoxels: 180,
          },
        ],
      }),
    ).toBe(true);
  });

  it.each([
    ['missing label', { label: undefined }],
    ['unsupported target kind', { targetKind: 'bunker' }],
    ['zero initial count', { initialVoxelCount: 0 }],
    ['unsafe required count', { requiredRemovedVoxels: Number.MAX_SAFE_INTEGER + 1 }],
    ['threshold above initial count', { initialVoxelCount: 100, requiredRemovedVoxels: 101 }],
    ['out-of-bounds target', { targetPosition: { x: -1, y: 6, z: 48 } }],
  ])('rejects a destroy-structure objective with %s', (_label, override) => {
    const objective = {
      id: 'demolish-bridge',
      type: 'destroy-structure',
      label: 'Demolish the bridge',
      structureId: 'river-bridge',
      targetKind: 'bridge',
      targetPosition: { x: 48, y: 6, z: 48 },
      initialVoxelCount: 240,
      requiredRemovedVoxels: 180,
      ...override,
    };
    if ('label' in override && override.label === undefined) delete (objective as { label?: string }).label;
    const invalidMission = { ...mission, objectives: [objective] };

    expect(validateContract('MissionDefinition', invalidMission)).toBe(false);
  });

  it('rejects duplicate objective identities in the same sortie', () => {
    const duplicateMission = { ...mission, objectives: [...mission.objectives, mission.objectives[0]] };

    expect(validateContract('MissionDefinition', duplicateMission)).toBe(false);
    expect(() => assertContract('MissionDefinition', duplicateMission)).toThrow(/duplicate objective/);
  });

  it('accepts display labels and destroy-gated interaction objectives', () => {
    const operationMission = {
      ...mission,
      objectives: [
        {
          id: 'secure-airfield',
          type: 'destroy',
          label: 'Secure the airfield',
          targetIds: ['radar-north', 'radar-south'],
          requiredCount: 2,
        },
        {
          id: 'rescue-aircrew',
          type: 'rescue',
          label: 'Rescue the aircrew',
          personId: 'aircrew-one',
          pickupPosition: { x: 96.5, y: 8, z: 72.5 },
          prerequisiteIds: ['secure-airfield'],
        },
      ],
    };

    expect(validateContract('MissionDefinition', operationMission)).toBe(true);
  });

  it.each([
    ['unknown objective', ['missing-defense']],
    ['interaction objective', ['rescue-scout']],
  ])('rejects prerequisite references to an %s', (_label, prerequisiteIds) => {
    const invalidMission = {
      ...mission,
      objectives: mission.objectives.map((objective) =>
        objective.id === 'retrieve-intel' ? { ...objective, prerequisiteIds } : objective,
      ),
    };

    expect(validateContract('MissionDefinition', invalidMission)).toBe(false);
    expect(() => assertContract('MissionDefinition', invalidMission)).toThrow(/prerequisite/);
  });

  it('rejects empty, duplicate, or misplaced prerequisite lists', () => {
    const retrieve = mission.objectives[2];
    expect(retrieve).toBeDefined();
    expect(
      validateContract('MissionDefinition', {
        ...mission,
        objectives: [{ ...retrieve, prerequisiteIds: [] }],
      }),
    ).toBe(false);
    expect(
      validateContract('MissionDefinition', {
        ...mission,
        objectives: [{ ...retrieve, prerequisiteIds: ['disable-radar', 'disable-radar'] }],
      }),
    ).toBe(false);
    expect(
      validateContract('MissionDefinition', {
        ...mission,
        objectives: [{ ...mission.objectives[0], prerequisiteIds: ['disable-radar'] }],
      }),
    ).toBe(false);
  });

  it('requires objective labels to be nonempty and at most 80 characters', () => {
    expect(
      validateContract('MissionDefinition', {
        ...mission,
        objectives: [{ ...mission.objectives[0], label: '' }],
      }),
    ).toBe(false);
    expect(
      validateContract('MissionDefinition', {
        ...mission,
        objectives: [{ ...mission.objectives[0], label: 'x'.repeat(81) }],
      }),
    ).toBe(false);
  });

  it.each([
    ['spawn', { ...mission, spawnPosition: { x: -0.5, y: 12, z: 16 } }],
    ['extraction', { ...mission, extractionPosition: { x: 16, y: 64, z: 16 } }],
    [
      'rescue pickup',
      {
        ...mission,
        objectives: [
          {
            id: 'rescue-scout',
            type: 'rescue',
            personId: 'scout-one',
            pickupPosition: { x: 192, y: 5, z: 48 },
          },
        ],
      },
    ],
    [
      'retrieve pickup',
      {
        ...mission,
        objectives: [
          {
            id: 'retrieve-intel',
            type: 'retrieve',
            itemId: 'intel-case',
            pickupPosition: { x: 48, y: 5, z: -1 },
          },
        ],
      },
    ],
  ])('rejects an out-of-bounds %s position', (_label, invalidMission) => {
    expect(validateContract('MissionDefinition', invalidMission)).toBe(false);
    expect(() => assertContract('MissionDefinition', invalidMission)).toThrow(/outside world bounds/);
  });

  it('rejects event variants missing their required payload', () => {
    const incompleteEvent: Partial<typeof objectiveCompleted> = { ...objectiveCompleted };
    delete incompleteEvent.objectiveId;

    expect(validateContract('GameEvent', incompleteEvent)).toBe(false);
  });

  it('requires a nonnegative integer sequence on every event', () => {
    const eventWithoutSequence: Partial<typeof objectiveCompleted> = { ...objectiveCompleted };
    delete eventWithoutSequence.sequence;

    expect(validateContract('GameEvent', eventWithoutSequence)).toBe(false);
    expect(validateContract('GameEvent', { ...objectiveCompleted, sequence: -1 })).toBe(false);
    expect(validateContract('GameEvent', { ...voxelChunkChanged, sequence: 0.5 })).toBe(false);
  });

  it('rejects unsafe integer voxel and chunk coordinates', () => {
    expect(
      validateContract('GameEvent', {
        ...voxelChunkChanged,
        chunk: { ...voxelChunkChanged.chunk, x: Number.MAX_SAFE_INTEGER + 1 },
      }),
    ).toBe(false);
  });

  it('throws a stable boundary error with actionable issues', () => {
    expect(() => assertContract('FlightInput', { ...flightInput, hover: 'yes' })).toThrow(
      ContractValidationError,
    );

    try {
      assertContract('FlightInput', { ...flightInput, hover: 'yes' });
    } catch (error) {
      expect(error).toMatchObject({ contractName: 'FlightInput' });
      expect((error as ContractValidationError).issues.length).toBeGreaterThan(0);
    }
  });
});
