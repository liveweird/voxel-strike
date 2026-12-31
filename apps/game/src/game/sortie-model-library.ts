import type { Scene } from '@babylonjs/core/scene.js';
import type { MissionDefinition } from '@voxel-strike/contracts';
import type { GroundEquipmentId } from '@voxel-strike/generation';

import { ModelLoadError } from '../model-load-error';
import { enemyHelicopterName } from './aerial-threat-view';
import { enemyHelicopterVariant } from './enemy-aircraft';
import { GROUND_EQUIPMENT_PRESENTATION } from './equipment-presentation';
import type { EnemyHelicopterAsset } from './models/enemy-helicopter-asset';
import type { EnemyHelicopterVariant } from './models/enemy-helicopters';
import { loadGroundModelAsset, type GroundModelAsset } from './models/ground-model-asset';
import {
  loadSortieModelAsset,
  type SortieModelAsset,
  type SortieModelId,
} from './models/sortie-model-assets';
import type { SortiePresentation } from './sortie-replay';

type ModelId = GroundEquipmentId | EnemyHelicopterVariant | SortieModelId;
type SourceForModel = (id: ModelId) => ArrayBufferView | Promise<ArrayBufferView>;

/** Match the scout silhouette retained for sorties saved before equipment IDs were introduced. */
export function legacyScoutVariant(seed: number): 'btr-80' | 'uaz-469' {
  return seed % 2 === 0 ? 'btr-80' : 'uaz-469';
}

export class SortieModelLibrary {
  private readonly ground = new TemplateCache<GroundEquipmentId, GroundModelAsset>();
  private readonly aircraft = new TemplateCache<EnemyHelicopterVariant, EnemyHelicopterAsset>();
  private readonly props = new TemplateCache<SortieModelId, SortieModelAsset>();

  constructor(
    private readonly scene: Scene,
    private readonly source?: SourceForModel,
  ) {}

  /** Fetch the roster before installing a sortie, including objects spawned later in it. */
  prepare(sortie: SortiePresentation): Promise<void> | undefined {
    const seed = sortie.mission.seed;
    const ground = new Set<GroundEquipmentId>();
    const props = new Set<SortieModelId>();
    const defense = sortie.combat.defense;
    const waveIds = new Set(defense?.waves.flatMap(({ threatIds }) => threatIds));
    let hasAircraft = false;
    for (const threat of sortie.combat.threats ?? []) {
      const equipment = sortie.equipment?.[threat.id];
      if (waveIds.has(threat.id)) props.add('wave-raider');
      else if (threat.aerial) hasAircraft = true;
      else if (equipment) ground.add(equipment);
      else if (threat.patrol?.kind === 'scout-loop') ground.add(legacyScoutVariant(seed));
      else props.add('legacy-turret');
    }
    if (defense) props.add('allied-relay');
    if (sortie.combat.supplies?.length || sortie.combat.cargoDrops?.length || sortie.combat.ammoDrop) {
      props.add('supply-crate');
    }
    if (sortie.combat.ammoDrop) props.add('supply-parachute');
    for (const objective of sortie.mission.objectives) {
      if (objective.type === 'rescue') props.add('rescue-person');
      if (objective.type === 'retrieve') props.add('retrieve-case');
    }

    const pending: Promise<void>[] = [];
    for (const id of ground) {
      const load = this.ground.prepare(id, GROUND_EQUIPMENT_PRESENTATION[id].name, async () =>
        loadGroundModelAsset(this.scene, id, await this.source?.(id)),
      );
      if (load) pending.push(load);
    }
    for (const id of props) {
      const load = this.props.prepare(id, id.replaceAll('-', ' '), async () =>
        loadSortieModelAsset(this.scene, id, await this.source?.(id)),
      );
      if (load) pending.push(load);
    }
    if (hasAircraft) {
      const id = enemyHelicopterVariant(seed);
      const load = this.aircraft.prepare(id, enemyHelicopterName(seed), async () => {
        const { loadEnemyHelicopterAsset } = await import('./models/enemy-helicopter-asset');
        return loadEnemyHelicopterAsset(this.scene, id, await this.source?.(id));
      });
      if (load) pending.push(load);
    }
    if (pending.length > 0) return Promise.all(pending).then(() => undefined);
  }

  groundModel(id: GroundEquipmentId): GroundModelAsset {
    return this.ground.get(id);
  }

  aircraftModel(seed: number): EnemyHelicopterAsset {
    return this.aircraft.get(enemyHelicopterVariant(seed));
  }

  propModel(id: SortieModelId): SortieModelAsset {
    return this.props.get(id);
  }

  /** Paints the loaded templates when a sortie is installed. */
  applyPaint(biome: MissionDefinition['biome']): void {
    this.ground.applyPaint(biome);
    this.aircraft.applyPaint(biome);
    this.props.applyPaint(biome);
  }

  dispose(): void {
    this.ground.dispose();
    this.aircraft.dispose();
    this.props.dispose();
  }
}

class TemplateCache<
  Id extends string,
  Asset extends { applyPaint(biome: MissionDefinition['biome']): void; dispose(): void },
> {
  private readonly loaded = new Map<Id, Asset>();
  private readonly pending = new Map<Id, Promise<void>>();
  private disposed = false;

  prepare(id: Id, name: string, load: () => Promise<Asset>): Promise<void> | undefined {
    if (this.disposed || this.loaded.has(id)) return;
    const existing = this.pending.get(id);
    if (existing) return existing;

    const promise = load()
      .then((asset) => {
        if (this.disposed) asset.dispose();
        else this.loaded.set(id, asset);
      })
      .catch((error: unknown) => {
        if (!this.disposed) throw new ModelLoadError(name, error);
      })
      .finally(() => this.pending.delete(id));
    this.pending.set(id, promise);
    return promise;
  }

  get(id: Id): Asset {
    const asset = this.loaded.get(id);
    if (!asset) throw new Error(`The ${id} model was not prepared for this sortie.`);
    return asset;
  }

  applyPaint(biome: MissionDefinition['biome']): void {
    for (const asset of this.loaded.values()) asset.applyPaint(biome);
  }

  dispose(): void {
    this.disposed = true;
    for (const asset of this.loaded.values()) asset.dispose();
    this.loaded.clear();
    this.pending.clear();
  }
}
