import type { SortieEvent, SortieSnapshotV1, ThreatSnapshot } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import {
  createSortieAudio,
  newlyWarningThreatIds,
  rotorSoundState,
  soundCuesForEvents,
  spatialMixForWorldPosition,
} from './sortie-audio.js';

function threat(overrides: Partial<ThreatSnapshot> = {}): ThreatSnapshot {
  return {
    id: 'turret-one',
    position: { x: 20, y: 3, z: 20 },
    radius: 2,
    armor: 100,
    aimingAt: null,
    windupTicksRemaining: 0,
    ...overrides,
  };
}

function snapshot(overrides: Partial<SortieSnapshotV1> = {}): SortieSnapshotV1 {
  return {
    formatVersion: '1.0.0',
    missionId: 'mission-one',
    combat: {
      formatVersion: '1.0.0',
      tick: 0,
      flight: {
        formatVersion: '1.0.0',
        tick: 0,
        playerId: 'pilot-one',
        position: { x: 10, y: 10, z: 10 },
        velocity: { x: 0, y: 0, z: 0 },
        yawRadians: 0,
        aimRadians: 0,
        hoverActive: false,
      },
      resources: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 8 },
      threats: [],
      projectiles: [],
      supplies: [],
      status: 'active',
      failureReason: null,
    },
    objectives: [
      {
        id: 'destroy-turret',
        type: 'destroy',
        status: 'pending',
        completedCount: 0,
        requiredCount: 1,
        interactionTicks: 0,
        requiredInteractionTicks: 0,
      },
    ],
    status: 'active',
    extractionTicks: 0,
    requiredExtractionTicks: 90,
    ...overrides,
  };
}

describe('audio presentation policy', () => {
  it('drives rotor character from hover, velocity and terminal state', () => {
    const cruise = snapshot();
    const hover = snapshot({
      combat: {
        ...cruise.combat,
        flight: { ...cruise.combat.flight, hoverActive: true },
      },
    });
    const moving = snapshot({
      combat: {
        ...cruise.combat,
        flight: { ...cruise.combat.flight, velocity: { x: 2.8, y: 0.7, z: 0 } },
      },
    });
    const failed = snapshot({ status: 'failed' });

    expect(rotorSoundState(hover).frequencyHz).toBeLessThan(rotorSoundState(cruise).frequencyHz);
    expect(rotorSoundState(moving).frequencyHz).toBeGreaterThan(rotorSoundState(cruise).frequencyHz);
    expect(rotorSoundState(moving).gain).toBeGreaterThan(rotorSoundState(cruise).gain);
    expect(rotorSoundState(failed).gain).toBe(0);
  });

  it('maps combat and mission events to bounded de-duplicated semantic cues', () => {
    const common = { formatVersion: '1.0.0' as const, tick: 7, sequence: 0 };
    const events: SortieEvent[] = [
      {
        ...common,
        eventId: 'fire-cannon',
        type: 'weapon-fired',
        shooterId: 'pilot-one',
        weapon: 'cannon',
        origin: { x: 0, y: 0, z: 0 },
        direction: { x: 1, y: 0, z: 0 },
        projectileId: null,
      },
      {
        ...common,
        eventId: 'fire-rocket',
        type: 'weapon-fired',
        shooterId: 'pilot-one',
        weapon: 'rocket',
        origin: { x: 0, y: 0, z: 0 },
        direction: { x: 1, y: 0, z: 0 },
        projectileId: 'rocket-one',
      },
      {
        ...common,
        eventId: 'rocket-impact',
        type: 'impact',
        weapon: 'rocket',
        position: { x: 5, y: 0, z: 0 },
        normal: { x: -1, y: 0, z: 0 },
        targetId: 'turret-one',
      },
      {
        ...common,
        eventId: 'turret-destroyed',
        type: 'actor-destroyed',
        targetId: 'turret-one',
      },
      {
        ...common,
        eventId: 'pilot-damaged',
        type: 'damage-applied',
        targetId: 'pilot-one',
        amount: 12,
        armorRemaining: 88,
      },
      { ...common, eventId: 'supply', type: 'supply-collected', supplyId: 'supply-one' },
      {
        ...common,
        eventId: 'objective',
        type: 'objective-completed',
        missionId: 'mission-one',
        objectiveId: 'destroy-turret',
      },
      {
        ...common,
        eventId: 'complete',
        type: 'sortie-completed',
        missionId: 'mission-one',
      },
    ];

    expect(soundCuesForEvents(events, 'pilot-one')).toEqual([
      'cannon',
      'rocket',
      'explosion',
      'player-damage',
      'resupply',
      'objective',
      'success',
    ]);
    expect(
      soundCuesForEvents(
        [
          {
            ...common,
            eventId: 'failed',
            type: 'sortie-failed',
            reason: 'armor-depleted',
          },
        ],
        'pilot-one',
      ),
    ).toEqual(['failure']);
  });

  it('warns once when a live threat starts aiming and sorts simultaneous warnings', () => {
    const idle = [threat(), threat({ id: 'turret-two' })];
    const winding = [
      threat({ id: 'turret-two', aimingAt: { x: 1, y: 2, z: 3 }, windupTicksRemaining: 44 }),
      threat({ aimingAt: { x: 1, y: 2, z: 3 }, windupTicksRemaining: 44 }),
    ];
    expect(newlyWarningThreatIds(idle, winding)).toEqual(['turret-one', 'turret-two']);
    expect(newlyWarningThreatIds(winding, winding)).toEqual([]);
    expect(
      newlyWarningThreatIds(idle, [
        threat({ armor: 0, aimingAt: { x: 1, y: 2, z: 3 }, windupTicksRemaining: 44 }),
      ]),
    ).toEqual([]);
  });

  it('deduplicates hostile weapon fire into its spatial cue', () => {
    const hostile = hostileFireEvent({ x: 20, y: 4, z: 12 });
    expect(soundCuesForEvents([hostile, { ...hostile, eventId: 'hostile-fire-two' }], 'pilot-one')).toEqual([
      'hostile-fire',
    ]);
  });

  it('gives each typed hostile weapon family a distinct bounded cue', () => {
    const weapons = [
      'machine-gun',
      'autocannon',
      'tank-shell',
      'manpad',
      'sam',
      'air-to-air-missile',
      'mortar',
    ] as const;
    const events: SortieEvent[] = weapons.flatMap((weapon, index) => [
      {
        formatVersion: '2.0.0',
        tick: 8,
        sequence: index * 2,
        eventId: `typed-fire-${weapon}`,
        type: 'weapon-fired',
        shooterId: `hostile-${index}`,
        weapon,
        origin: { x: index, y: 2, z: 4 },
        direction: { x: 0, y: 0, z: 1 },
        projectileId: `typed-projectile-${index}`,
      },
      {
        formatVersion: '2.0.0',
        tick: 8,
        sequence: index * 2 + 1,
        eventId: `typed-impact-${weapon}`,
        type: 'impact',
        weapon,
        position: { x: index, y: 0, z: 8 },
        normal: { x: 0, y: 1, z: 0 },
        targetId: null,
        shooterId: `hostile-${index}`,
        projectileId: `typed-projectile-${index}`,
      },
    ]);

    expect(soundCuesForEvents(events, 'pilot-one')).toEqual([
      'machine-gun',
      'autocannon',
      'tank-shell',
      'missile-launch',
      'explosion',
      'mortar-launch',
    ]);
  });
});

describe('lazy audio lifecycle', () => {
  it('does not create an AudioContext from passive or app-lifecycle calls', async () => {
    let factoryCalls = 0;
    const audio = createSortieAudio({
      contextFactory: () => {
        factoryCalls += 1;
        throw new Error('test context');
      },
    });
    const initial = snapshot();

    audio.reset(initial);
    audio.consumeFrame(initial, []);
    audio.setMuted(true);
    audio.setVolume(0.35);
    audio.pause();
    audio.resume();
    audio.stop();
    expect(factoryCalls).toBe(0);
    expect(audio.isUnlocked).toBe(false);
    expect(audio.muted).toBe(true);
    expect(audio.volume).toBe(0.35);

    await expect(audio.unlock()).rejects.toThrow('test context');
    expect(factoryCalls).toBe(1);
  });

  it('reports unlocked only while running and retries a rejected trusted resume', async () => {
    const context = new FakeAudioContext('suspended');
    context.resumeFailures = 1;
    const audio = createSortieAudio({ contextFactory: () => context.asAudioContext() });

    await expect(audio.unlock()).rejects.toThrow('resume rejected');
    expect(audio.isUnlocked).toBe(false);
    expect(context.resumeCalls).toBe(1);

    await audio.unlock();
    expect(audio.isUnlocked).toBe(true);
    expect(context.resumeCalls).toBe(2);
  });

  it('disconnects every transient node on natural end and voice-cap eviction', async () => {
    const context = new FakeAudioContext('running');
    const audio = createSortieAudio({ maxVoices: 1, contextFactory: () => context.asAudioContext() });
    await audio.unlock();
    const initial = snapshot();
    audio.reset(initial);

    const beforeObjective = context.nodes.length;
    audio.consumeFrame(initial, [objectiveCompletedEvent()]);
    const objectiveNodes = context.nodes.slice(beforeObjective);
    const [firstTone, secondTone] = context.oscillators.slice(-2);
    expect(firstTone).toBeDefined();
    expect(secondTone).toBeDefined();
    expect(firstTone!.stopTimes).toContain(context.currentTime);
    expect(objectiveNodes.slice(0, 2).every((node) => node.disconnectCalls > 0)).toBe(true);

    const secondToneNodes = objectiveNodes.slice(2);
    secondTone!.endNaturally();
    expect(secondToneNodes.every((node) => node.disconnectCalls > 0)).toBe(true);
  });

  it('disconnects the complete noise graph when its source ends naturally', async () => {
    const context = new FakeAudioContext('running');
    const audio = createSortieAudio({ contextFactory: () => context.asAudioContext() });
    await audio.unlock();
    const initial = snapshot();
    audio.reset(initial);
    const beforeExplosion = context.nodes.length;

    audio.consumeFrame(initial, [rocketImpactEvent({ x: 30, y: 10, z: 10 })]);
    const noiseNodes = context.nodes.slice(beforeExplosion, beforeExplosion + 3);
    context.bufferSources.at(-1)?.endNaturally();

    expect(noiseNodes).toHaveLength(3);
    expect(noiseNodes.every((node) => node.disconnectCalls > 0)).toBe(true);
  });

  it('stops transient voices and replaces the complete rotor graph on reset', async () => {
    const context = new FakeAudioContext('running');
    const audio = createSortieAudio({ contextFactory: () => context.asAudioContext() });
    await audio.unlock();
    const initial = snapshot();
    audio.reset(initial);
    audio.consumeFrame(initial, [playerCannonEvent()]);
    const oldSoundNodes = context.nodes.slice(2);

    audio.reset(initial);

    expect(oldSoundNodes.every((node) => node.disconnectCalls > 0)).toBe(true);
    expect(context.oscillators.length).toBeGreaterThan(4);
  });

  it('disconnects the complete rotor graph if an oscillator ends unexpectedly', async () => {
    const context = new FakeAudioContext('running');
    const audio = createSortieAudio({ contextFactory: () => context.asAudioContext() });
    await audio.unlock();
    const rotorNodes = context.nodes.slice(2);
    const [base, overtone] = context.oscillators.slice(-2);

    base!.endNaturally();

    expect(rotorNodes.every((node) => node.disconnectCalls > 0)).toBe(true);
    expect(overtone!.stopTimes).toContain(context.currentTime);
  });

  it('pauses synchronously without suspending context or queueing muted sounds', async () => {
    const context = new FakeAudioContext('running');
    const audio = createSortieAudio({ contextFactory: () => context.asAudioContext() });
    await audio.unlock();
    const initial = snapshot();
    audio.reset(initial);

    audio.pause();
    const afterPause = context.nodes.length;
    audio.consumeFrame(initial, [playerCannonEvent(), objectiveCompletedEvent()]);
    expect(context.nodes).toHaveLength(afterPause);
    expect(context.state).toBe('running');
    expect(audio.isUnlocked).toBe(true);
    expect(context.suspendCalls).toBe(0);

    audio.resume();
    expect(context.nodes.length).toBeGreaterThan(afterPause);
    audio.setMuted(true);
    const afterMute = context.nodes.length;
    audio.consumeFrame(initial, [playerCannonEvent()]);
    expect(context.nodes).toHaveLength(afterMute);
    audio.setMuted(false);
    expect(context.nodes.length).toBeGreaterThan(afterMute);
  });

  it('disconnects master, rotor and active voice graphs on dispose', async () => {
    const context = new FakeAudioContext('running');
    const audio = createSortieAudio({ contextFactory: () => context.asAudioContext() });
    await audio.unlock();
    const initial = snapshot();
    audio.reset(initial);
    audio.consumeFrame(initial, [playerCannonEvent()]);

    await audio.dispose();

    expect(context.state).toBe('closed');
    expect(context.nodes.every((node) => node.disconnectCalls > 0 || node === context.destination)).toBe(
      true,
    );
    await expect(audio.unlock()).rejects.toThrow(/disposed/);
  });

  it('validates voice and volume bounds without touching global audio', async () => {
    expect(() => createSortieAudio({ maxVoices: 0 })).toThrow(/maxVoices/);
    expect(() => createSortieAudio({ initialVolume: 1.1 })).toThrow(/volume/);
    const audio = createSortieAudio();
    expect(() => audio.setVolume(Number.NaN)).toThrow(/volume/);
    await audio.dispose();
    await expect(audio.unlock()).rejects.toThrow(/disposed/);
  });
});

describe('spatial combat cues', () => {
  it('pans against camera right and attenuates with distance', () => {
    expect(
      spatialMixForWorldPosition({ x: 30, y: 10, z: 10 }, { x: 10, y: 10, z: 10 }, { x: 1, y: 0, z: 0 }),
    ).toEqual({ pan: 1, gain: 0.8 });
    expect(
      spatialMixForWorldPosition({ x: -30, y: 10, z: 10 }, { x: 10, y: 10, z: 10 }, { x: 1, y: 0, z: 0 }).pan,
    ).toBe(-1);
  });

  it('spatializes explosions and hostile fire while player and HUD cues stay centered', async () => {
    const context = new FakeAudioContext('running');
    const audio = createSortieAudio({ contextFactory: () => context.asAudioContext() });
    await audio.unlock();
    const initial = snapshot();
    audio.reset(initial);
    const basis = { cameraRight: { x: 1, y: 0, z: 0 } };

    audio.consumeFrame(initial, [rocketImpactEvent({ x: 30, y: 10, z: 10 })], basis);
    expect(context.panners.slice(-2).every((panner) => panner.pan.value > 0)).toBe(true);

    const pannersBeforeHostile = context.panners.length;
    audio.consumeFrame(initial, [hostileFireEvent({ x: -30, y: 10, z: 10 })], basis);
    expect(context.panners.length).toBeGreaterThan(pannersBeforeHostile);
    expect(context.panners.at(-1)?.pan.value).toBeLessThan(0);

    const pannersBeforeCentered = context.panners.length;
    audio.consumeFrame(initial, [playerCannonEvent(), objectiveCompletedEvent()], basis);
    expect(context.panners).toHaveLength(pannersBeforeCentered);
  });
});

function commonEvent() {
  return { formatVersion: '1.0.0' as const, tick: 7, sequence: 0 };
}

function playerCannonEvent(): SortieEvent {
  return {
    ...commonEvent(),
    eventId: 'player-cannon',
    type: 'weapon-fired',
    shooterId: 'pilot-one',
    weapon: 'cannon',
    origin: { x: 10, y: 10, z: 10 },
    direction: { x: 1, y: 0, z: 0 },
    projectileId: null,
  };
}

function hostileFireEvent(origin: { x: number; y: number; z: number }): SortieEvent {
  return {
    ...commonEvent(),
    eventId: 'hostile-fire',
    type: 'weapon-fired',
    shooterId: 'turret-one',
    weapon: 'enemy-round',
    origin,
    direction: { x: 1, y: 0, z: 0 },
    projectileId: 'round-one',
  };
}

function rocketImpactEvent(position: { x: number; y: number; z: number }): SortieEvent {
  return {
    ...commonEvent(),
    eventId: 'rocket-impact-spatial',
    type: 'impact',
    weapon: 'rocket',
    position,
    normal: { x: 0, y: 1, z: 0 },
    targetId: 'turret-one',
  };
}

function objectiveCompletedEvent(): SortieEvent {
  return {
    ...commonEvent(),
    eventId: 'objective-completed-audio',
    type: 'objective-completed',
    missionId: 'mission-one',
    objectiveId: 'destroy-turret',
  };
}

class FakeAudioParam {
  value = 0;

  setTargetAtTime(value: number): void {
    this.value = value;
  }

  setValueAtTime(value: number): void {
    this.value = value;
  }

  exponentialRampToValueAtTime(value: number): void {
    this.value = value;
  }

  cancelScheduledValues(): void {}
}

class FakeAudioNode {
  readonly connections: FakeAudioNode[] = [];
  disconnectCalls = 0;

  connect<T extends FakeAudioNode>(destination: T): T {
    this.connections.push(destination);
    return destination;
  }

  disconnect(): void {
    this.disconnectCalls += 1;
    this.connections.length = 0;
  }
}

class FakeScheduledSource extends FakeAudioNode {
  onended: (() => void) | null = null;
  readonly startTimes: number[] = [];
  readonly stopTimes: number[] = [];

  start(when = 0): void {
    this.startTimes.push(when);
  }

  stop(when = 0): void {
    this.stopTimes.push(when);
  }

  endNaturally(): void {
    this.onended?.();
  }
}

class FakeOscillator extends FakeScheduledSource {
  type: OscillatorType = 'sine';
  readonly frequency = new FakeAudioParam();
}

class FakeBufferSource extends FakeScheduledSource {
  buffer: AudioBuffer | null = null;
}

class FakeGain extends FakeAudioNode {
  readonly gain = new FakeAudioParam();
}

class FakeFilter extends FakeAudioNode {
  type: BiquadFilterType = 'lowpass';
  readonly frequency = new FakeAudioParam();
}

class FakePanner extends FakeAudioNode {
  readonly pan = new FakeAudioParam();
}

class FakeCompressor extends FakeAudioNode {
  readonly threshold = new FakeAudioParam();
  readonly knee = new FakeAudioParam();
  readonly ratio = new FakeAudioParam();
  readonly attack = new FakeAudioParam();
  readonly release = new FakeAudioParam();
}

class FakeAudioContext {
  readonly destination = new FakeAudioNode();
  readonly nodes: FakeAudioNode[] = [];
  readonly oscillators: FakeOscillator[] = [];
  readonly bufferSources: FakeBufferSource[] = [];
  readonly panners: FakePanner[] = [];
  currentTime = 0;
  sampleRate = 8;
  resumeCalls = 0;
  suspendCalls = 0;
  resumeFailures = 0;

  constructor(public state: AudioContextState) {}

  asAudioContext(): AudioContext {
    return this as unknown as AudioContext;
  }

  createGain(): GainNode {
    return this.track(new FakeGain()) as unknown as GainNode;
  }

  createDynamicsCompressor(): DynamicsCompressorNode {
    return this.track(new FakeCompressor()) as unknown as DynamicsCompressorNode;
  }

  createBiquadFilter(): BiquadFilterNode {
    return this.track(new FakeFilter()) as unknown as BiquadFilterNode;
  }

  createOscillator(): OscillatorNode {
    const oscillator = this.track(new FakeOscillator());
    this.oscillators.push(oscillator);
    return oscillator as unknown as OscillatorNode;
  }

  createBufferSource(): AudioBufferSourceNode {
    const source = this.track(new FakeBufferSource());
    this.bufferSources.push(source);
    return source as unknown as AudioBufferSourceNode;
  }

  createStereoPanner(): StereoPannerNode {
    const panner = this.track(new FakePanner());
    this.panners.push(panner);
    return panner as unknown as StereoPannerNode;
  }

  createBuffer(_channels: number, frames: number): AudioBuffer {
    const data = new Float32Array(frames);
    return { getChannelData: () => data } as unknown as AudioBuffer;
  }

  async resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.resumeFailures > 0) {
      this.resumeFailures -= 1;
      throw new Error('resume rejected');
    }
    this.state = 'running';
  }

  async suspend(): Promise<void> {
    this.suspendCalls += 1;
    this.state = 'suspended';
  }

  async close(): Promise<void> {
    this.state = 'closed';
  }

  private track<T extends FakeAudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }
}
