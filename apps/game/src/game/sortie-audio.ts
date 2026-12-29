import type {
  MissileTargetingSnapshot,
  SortieEvent,
  SortieSnapshot,
  ThreatSnapshot,
  WorldVector3,
} from '@voxel-strike/contracts';
import { isMissileProjectile, missileLocked, missileTargetingOf } from './missile-targeting';

export type SoundCue =
  | 'cannon'
  | 'rocket'
  | 'explosion'
  | 'infrastructure-ignition'
  | 'secondary-explosion'
  | 'hostile-fire'
  | 'machine-gun'
  | 'autocannon'
  | 'tank-shell'
  | 'manpad-launch'
  | 'sam-launch'
  | 'air-to-air-launch'
  | 'air-to-ground-launch'
  | 'mortar-launch'
  | 'enemy-warning'
  | 'missile-lock'
  | 'enemy-missile-lock'
  | 'objective'
  | 'resupply'
  | 'player-damage'
  | 'success'
  | 'failure';

export interface RotorSoundState {
  readonly frequencyHz: number;
  readonly gain: number;
}

export interface SortieAudioOptions {
  readonly maxVoices?: number;
  readonly initialVolume?: number;
  readonly contextFactory?: () => AudioContext;
}

export type AudioMixGroup = 'rotor' | 'combat' | 'alerts';

export interface AudioMixLevels {
  readonly rotor: number;
  readonly combat: number;
  readonly alerts: number;
}

export interface SortieAudioSpatialBasis {
  /** Player-centered world-space direction that should pan fully right. */
  readonly cameraRight: WorldVector3;
}

export interface SpatialSoundMix {
  readonly pan: number;
  readonly gain: number;
}

export interface SortieAudio {
  readonly isUnlocked: boolean;
  readonly muted: boolean;
  readonly volume: number;
  readonly mixLevels: AudioMixLevels;
  subscribeState(listener: () => void, signal: AbortSignal): void;
  unlock(): Promise<void>;
  reset(snapshot: SortieSnapshot, aerialIds?: ReadonlySet<string>): void;
  consumeFrame(
    snapshot: SortieSnapshot,
    events: readonly SortieEvent[],
    spatialBasis?: SortieAudioSpatialBasis,
  ): void;
  setMuted(muted: boolean): void;
  setVolume(volume: number): void;
  setMixLevel(group: AudioMixGroup, level: number): void;
  pause(): void;
  resume(): void;
  stop(): void;
  dispose(): Promise<void>;
}

const DEFAULT_MAX_VOICES = 20;
const SPATIAL_ATTENUATION_DISTANCE = 80;
const DEFAULT_MIX_LEVELS: AudioMixLevels = { rotor: 1, combat: 1, alerts: 1 };

/** Derive a restrained rotor bed from authoritative flight motion. */
export function rotorSoundState(snapshot: SortieSnapshot): RotorSoundState {
  if (snapshot.status !== 'active') return { frequencyHz: 22, gain: 0 };
  const { velocity, hoverActive } = snapshot.combat.flight;
  const horizontalSpeed = Math.hypot(velocity.x, velocity.z);
  const motion = Math.min(1, horizontalSpeed / (hoverActive ? 4 : 24));
  const lift = Math.min(1, Math.abs(velocity.y) / 10);
  return {
    frequencyHz: (hoverActive ? 21 : 25) + motion * 8 + lift * 3,
    gain: Math.min(0.3, (hoverActive ? 0.19 : 0.22) + motion * 0.055 + lift * 0.025),
  };
}

/** Map one authoritative event batch to de-duplicated presentation cues. */
export function soundCuesForEvents(events: readonly SortieEvent[], playerId: string): readonly SoundCue[] {
  return soundPresentationsForEvents(events, playerId, new Map<string, WorldVector3>()).map(({ cue }) => cue);
}

function soundPresentationsForEvents(
  events: readonly SortieEvent[],
  playerId: string,
  actorPositions: ReadonlyMap<string, WorldVector3>,
): readonly SoundPresentation[] {
  const presentations = new Map<SoundCue, SoundPresentation>();
  const add = (cue: SoundCue, position?: WorldVector3): void => {
    const existing = presentations.get(cue);
    if (!existing) presentations.set(cue, { cue, position });
    else if (!existing.position && position) presentations.set(cue, { cue, position });
  };
  for (const event of events) {
    switch (event.type) {
      case 'weapon-fired':
        if (event.shooterId === playerId && event.weapon === 'cannon') add('cannon');
        if (event.weapon === 'rocket' || event.weapon === 'air-to-ground-rocket') {
          add('rocket', event.shooterId === playerId ? undefined : event.origin);
        }
        if (event.shooterId !== playerId && event.weapon === 'enemy-round') {
          add('hostile-fire', event.origin);
        }
        if (event.shooterId !== playerId && event.weapon === 'machine-gun') add('machine-gun', event.origin);
        if (event.shooterId !== playerId && event.weapon === 'autocannon') add('autocannon', event.origin);
        if (event.shooterId !== playerId && event.weapon === 'tank-shell') add('tank-shell', event.origin);
        if (event.shooterId !== playerId && event.weapon === 'manpad') add('manpad-launch', event.origin);
        if (event.shooterId !== playerId && event.weapon === 'sam') add('sam-launch', event.origin);
        if (event.weapon === 'air-to-air-missile')
          add('air-to-air-launch', event.shooterId === playerId ? undefined : event.origin);
        if (event.weapon === 'air-to-ground-missile')
          add('air-to-ground-launch', event.shooterId === playerId ? undefined : event.origin);
        if (event.shooterId !== playerId && event.weapon === 'mortar') add('mortar-launch', event.origin);
        break;
      case 'impact':
        if (event.weapon === 'rocket' || isMissileProjectile(event.weapon) || event.weapon === 'mortar')
          add('explosion', event.position);
        break;
      case 'infrastructure-ignited':
        add('infrastructure-ignition', event.position);
        break;
      case 'infrastructure-detonated':
        add('secondary-explosion', event.position);
        break;
      case 'actor-destroyed':
        if (event.targetId !== playerId) add('explosion', actorPositions.get(event.targetId));
        break;
      case 'damage-applied':
        if (event.targetId === playerId && event.amount > 0) add('player-damage');
        break;
      case 'supply-collected':
        add('resupply');
        break;
      case 'objective-completed':
        add('objective');
        break;
      case 'sortie-completed':
        add('success');
        break;
      case 'sortie-failed':
        add('failure');
        break;
    }
  }
  return [...presentations.values()];
}

export function missileLockSoundCues(
  previous: Readonly<MissileTargetingSnapshot> | undefined,
  current: Readonly<MissileTargetingSnapshot> | undefined,
): readonly SoundCue[] {
  if (!current) return [];
  const cues: SoundCue[] = [];
  if (
    missileLocked(current) &&
    (!missileLocked(previous) || previous?.targetId !== current.targetId || previous.mode !== current.mode)
  ) {
    cues.push('missile-lock');
  }
  if (current.hostileLockCount > (previous?.hostileLockCount ?? 0)) cues.push('enemy-missile-lock');
  return cues;
}

/** Stereo and distance mix for a world-space cue relative to the authoritative player position. */
export function spatialMixForWorldPosition(
  source: WorldVector3,
  listener: WorldVector3,
  cameraRight: WorldVector3,
): SpatialSoundMix {
  const offset = {
    x: source.x - listener.x,
    y: source.y - listener.y,
    z: source.z - listener.z,
  };
  const distance = Math.hypot(offset.x, offset.y, offset.z);
  const rightLength = Math.hypot(cameraRight.x, cameraRight.y, cameraRight.z);
  const pan =
    distance === 0 || rightLength === 0
      ? 0
      : clamp(
          (offset.x * cameraRight.x + offset.y * cameraRight.y + offset.z * cameraRight.z) /
            (distance * rightLength),
          -1,
          1,
        );
  return { pan, gain: 1 / (1 + distance / SPATIAL_ATTENUATION_DISTANCE) };
}

/** Threats beginning a fresh aiming windup; repeated windup ticks do not retrigger. */
export function newlyWarningThreatIds(
  previous: readonly ThreatSnapshot[],
  current: readonly ThreatSnapshot[],
): readonly string[] {
  const prior = new Map(previous.map((threat) => [threat.id, threat]));
  return current
    .filter((threat) => {
      if (threat.armor <= 0 || threat.aimingAt === null || threat.windupTicksRemaining <= 0) return false;
      const before = prior.get(threat.id);
      return !before || before.armor <= 0 || before.aimingAt === null || before.windupTicksRemaining <= 0;
    })
    .map(({ id }) => id)
    .sort();
}

export function createSortieAudio(options: SortieAudioOptions = {}): SortieAudio {
  return new WebSortieAudio(options);
}

interface ActiveVoice {
  stop(now: number): void;
}

interface RotorGraph {
  readonly base: OscillatorNode;
  readonly overtone: OscillatorNode;
  readonly overtoneGain: GainNode;
  readonly lowpass: BiquadFilterNode;
  readonly gain: GainNode;
}

type AudioMixBuses = Readonly<Record<AudioMixGroup, GainNode>>;

interface SoundPresentation {
  readonly cue: SoundCue;
  readonly position?: WorldVector3;
}

class WebSortieAudio implements SortieAudio {
  readonly #maxVoices: number;
  readonly #contextFactory: () => AudioContext;
  readonly #voices: ActiveVoice[] = [];
  readonly #stateListeners = new Set<() => void>();
  #context: AudioContext | undefined;
  readonly #contextStateListener = (): void => this.#notifyState();
  #master: GainNode | undefined;
  #compressor: DynamicsCompressorNode | undefined;
  #mixBuses: AudioMixBuses | undefined;
  #noise: AudioBuffer | undefined;
  #rotor: RotorGraph | undefined;
  #previousThreats: readonly ThreatSnapshot[] = [];
  #previousMissileTargeting: Readonly<MissileTargetingSnapshot> | undefined;
  #aerialIds: ReadonlySet<string> = new Set();
  #rotorState: RotorSoundState = { frequencyHz: 22, gain: 0 };
  #muted = false;
  #volume: number;
  #mixLevels: AudioMixLevels = DEFAULT_MIX_LEVELS;
  #paused = false;
  #disposed = false;

  constructor(options: SortieAudioOptions) {
    this.#maxVoices = options.maxVoices ?? DEFAULT_MAX_VOICES;
    if (!Number.isSafeInteger(this.#maxVoices) || this.#maxVoices < 1 || this.#maxVoices > 64) {
      throw new RangeError('Audio maxVoices must be an integer from 1 through 64.');
    }
    this.#volume = options.initialVolume ?? 0.7;
    assertUnitInterval(this.#volume, 'Audio volume');
    this.#contextFactory = options.contextFactory ?? (() => new AudioContext());
  }

  get isUnlocked(): boolean {
    return this.#context?.state === 'running';
  }

  get muted(): boolean {
    return this.#muted;
  }

  get volume(): number {
    return this.#volume;
  }

  get mixLevels(): AudioMixLevels {
    return this.#mixLevels;
  }

  subscribeState(listener: () => void, signal: AbortSignal): void {
    this.#assertUsable();
    if (signal.aborted) return;
    this.#stateListeners.add(listener);
    signal.addEventListener('abort', () => this.#stateListeners.delete(listener), { once: true });
  }

  async unlock(): Promise<void> {
    this.#assertUsable();
    if (!this.#context) this.#initializeContext();
    if (this.#context?.state !== 'running') await this.#context?.resume();
    if (this.#context?.state !== 'running') throw new Error('Browser audio remained suspended.');
    this.#applyMaster();
    this.#applyRotor();
    this.#notifyState();
  }

  reset(snapshot: SortieSnapshot, aerialIds: ReadonlySet<string> = new Set()): void {
    this.#assertUsable();
    const now = this.#context?.currentTime ?? 0;
    this.#stopVoices(now);
    this.#stopRotor(now);
    this.#previousThreats = snapshot.combat.threats.map(cloneThreat);
    this.#previousMissileTargeting = missileTargetingOf(snapshot);
    this.#aerialIds = aerialIds;
    this.#rotorState = rotorSoundState(snapshot);
    this.#applyRotor();
  }

  consumeFrame(
    snapshot: SortieSnapshot,
    events: readonly SortieEvent[],
    spatialBasis?: SortieAudioSpatialBasis,
  ): void {
    this.#assertUsable();
    const targeting = missileTargetingOf(snapshot);
    const warning = newlyWarningThreatIds(this.#previousThreats, snapshot.combat.threats).some(
      (id) => !targeting || !this.#aerialIds.has(id),
    );
    const missileCues = missileLockSoundCues(this.#previousMissileTargeting, targeting);
    const actorPositions = new Map<string, WorldVector3>();
    for (const threat of this.#previousThreats) actorPositions.set(threat.id, threat.position);
    for (const threat of snapshot.combat.threats) actorPositions.set(threat.id, threat.position);
    const presentations = soundPresentationsForEvents(
      events,
      snapshot.combat.flight.playerId,
      actorPositions,
    );
    this.#previousThreats = snapshot.combat.threats.map(cloneThreat);
    this.#previousMissileTargeting = targeting;
    this.#rotorState = rotorSoundState(snapshot);
    this.#applyRotor();
    for (const presentation of presentations) {
      const spatial =
        presentation.position && spatialBasis
          ? spatialMixForWorldPosition(
              presentation.position,
              snapshot.combat.flight.position,
              spatialBasis.cameraRight,
            )
          : undefined;
      this.#play(presentation.cue, spatial);
    }
    if (warning) this.#play('enemy-warning');
    for (const cue of missileCues) this.#play(cue);
  }

  setMuted(muted: boolean): void {
    this.#assertUsable();
    if (this.#muted === muted) return;
    this.#muted = muted;
    const now = this.#context?.currentTime ?? 0;
    if (muted) {
      this.#stopVoices(now);
      this.#stopRotor(now);
    }
    this.#applyMaster();
    if (!muted) this.#applyRotor();
  }

  setVolume(volume: number): void {
    this.#assertUsable();
    assertUnitInterval(volume, 'Audio volume');
    this.#volume = volume;
    this.#applyMaster();
  }

  setMixLevel(group: AudioMixGroup, level: number): void {
    this.#assertUsable();
    assertUnitInterval(level, `${group} audio level`);
    this.#mixLevels = { ...this.#mixLevels, [group]: level };
    this.#applyMixLevel(group);
  }

  pause(): void {
    this.#assertUsable();
    if (this.#paused) return;
    this.#paused = true;
    const now = this.#context?.currentTime ?? 0;
    this.#stopVoices(now);
    this.#stopRotor(now);
  }

  resume(): void {
    this.#assertUsable();
    if (!this.#paused) return;
    this.#paused = false;
    this.#applyRotor();
  }

  stop(): void {
    this.#assertUsable();
    const now = this.#context?.currentTime ?? 0;
    this.#stopVoices(now);
    this.#stopRotor(now);
    this.#rotorState = { frequencyHz: 22, gain: 0 };
    this.#previousThreats = [];
    this.#previousMissileTargeting = undefined;
  }

  async dispose(): Promise<void> {
    if (this.#disposed) return;
    this.stop();
    this.#disposed = true;
    const context = this.#context;
    const master = this.#master;
    const compressor = this.#compressor;
    const mixBuses = this.#mixBuses;
    this.#context = undefined;
    this.#master = undefined;
    this.#compressor = undefined;
    this.#mixBuses = undefined;
    this.#noise = undefined;
    this.#stateListeners.clear();
    context?.removeEventListener('statechange', this.#contextStateListener);
    disconnectNodes([mixBuses?.rotor, mixBuses?.combat, mixBuses?.alerts, master, compressor]);
    if (context && context.state !== 'closed') await context.close();
  }

  #initializeContext(): void {
    const context = this.#contextFactory();
    const master = context.createGain();
    const compressor = context.createDynamicsCompressor();
    const mixBuses: AudioMixBuses = {
      rotor: context.createGain(),
      combat: context.createGain(),
      alerts: context.createGain(),
    };
    compressor.threshold.value = -12;
    compressor.knee.value = 12;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.18;
    for (const group of Object.keys(mixBuses) as AudioMixGroup[]) {
      mixBuses[group].gain.value = this.#mixLevels[group];
    }
    master.connect(compressor).connect(context.destination);
    mixBuses.rotor.connect(master);
    mixBuses.combat.connect(master);
    mixBuses.alerts.connect(master);
    this.#context = context;
    this.#master = master;
    this.#compressor = compressor;
    this.#mixBuses = mixBuses;
    this.#noise = createNoiseBuffer(context);
    context.addEventListener('statechange', this.#contextStateListener);
    this.#applyMaster();
  }

  #applyMaster(): void {
    if (!this.#context || !this.#master) return;
    this.#master.gain.setTargetAtTime(this.#muted ? 0 : this.#volume, this.#context.currentTime, 0.015);
  }

  #applyMixLevel(group: AudioMixGroup): void {
    if (!this.#context || !this.#mixBuses) return;
    this.#mixBuses[group].gain.setTargetAtTime(this.#mixLevels[group], this.#context.currentTime, 0.015);
  }

  #startRotor(): void {
    if (
      !this.#context ||
      !this.#mixBuses ||
      this.#rotor ||
      this.#context.state !== 'running' ||
      this.#paused ||
      this.#muted
    )
      return;
    const lowpass = this.#context.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 240;
    const gain = this.#context.createGain();
    gain.gain.value = 0;
    const base = this.#context.createOscillator();
    base.type = 'sawtooth';
    const overtone = this.#context.createOscillator();
    overtone.type = 'triangle';
    const overtoneGain = this.#context.createGain();
    overtoneGain.gain.value = 0.28;
    base.connect(lowpass);
    overtone.connect(overtoneGain).connect(lowpass);
    lowpass.connect(gain).connect(this.#mixBuses.rotor);
    base.start();
    overtone.start();
    this.#rotor = { base, overtone, overtoneGain, lowpass, gain };
    base.onended = () => this.#stopRotor(this.#context?.currentTime ?? 0);
    overtone.onended = () => this.#stopRotor(this.#context?.currentTime ?? 0);
  }

  #applyRotor(): void {
    if (!this.#context || !this.#master || this.#context.state !== 'running' || this.#paused || this.#muted)
      return;
    this.#startRotor();
    const now = this.#context.currentTime;
    this.#rotor?.base.frequency.setTargetAtTime(this.#rotorState.frequencyHz, now, 0.08);
    this.#rotor?.overtone.frequency.setTargetAtTime(this.#rotorState.frequencyHz * 2.04, now, 0.08);
    this.#rotor?.gain.gain.setTargetAtTime(this.#rotorState.gain, now, 0.06);
  }

  #stopRotor(now: number): void {
    const rotor = this.#rotor;
    if (!rotor) return;
    this.#rotor = undefined;
    rotor.base.onended = null;
    rotor.overtone.onended = null;
    rotor.gain.gain.cancelScheduledValues(now);
    rotor.gain.gain.setValueAtTime(0, now);
    stopSource(rotor.base, now);
    stopSource(rotor.overtone, now);
    disconnectNodes([rotor.base, rotor.overtone, rotor.overtoneGain, rotor.lowpass, rotor.gain]);
  }

  #play(cue: SoundCue, spatial?: SpatialSoundMix): void {
    if (!this.#context || !this.#master || this.#context.state !== 'running' || this.#paused || this.#muted)
      return;
    const group = mixGroupForCue(cue);
    if (this.#mixLevels[group] === 0 || !this.#mixBuses) return;
    const bus = this.#mixBuses[group];
    switch (cue) {
      case 'cannon':
        this.#tone(bus, 118, 52, 0.085, 0.22, 'square');
        break;
      case 'rocket':
        this.#tone(bus, 190, 72, 0.22, 0.18, 'sawtooth', 0, spatial);
        break;
      case 'explosion':
        this.#noiseBurst(bus, 0.48, 0.3, 520, spatial);
        this.#tone(bus, 64, 34, 0.38, 0.2, 'sine', 0, spatial);
        break;
      case 'infrastructure-ignition':
        this.#noiseBurst(bus, 0.34, 0.13, 1_800, spatial);
        break;
      case 'secondary-explosion':
        this.#noiseBurst(bus, 0.78, 0.34, 340, spatial);
        this.#tone(bus, 48, 24, 0.62, 0.24, 'sine', 0, spatial);
        break;
      case 'hostile-fire':
        this.#tone(bus, 155, 92, 0.16, 0.13, 'sawtooth', 0, spatial);
        break;
      case 'machine-gun':
        this.#tone(bus, 210, 135, 0.055, 0.09, 'square', 0, spatial);
        this.#tone(bus, 205, 130, 0.05, 0.075, 'square', 0.065, spatial);
        this.#tone(bus, 200, 125, 0.05, 0.065, 'square', 0.125, spatial);
        break;
      case 'autocannon':
        this.#noiseBurst(bus, 0.1, 0.11, 1_600, spatial);
        this.#tone(bus, 135, 70, 0.12, 0.14, 'square', 0, spatial);
        break;
      case 'tank-shell':
        this.#noiseBurst(bus, 0.18, 0.18, 720, spatial);
        this.#tone(bus, 78, 42, 0.2, 0.17, 'sine', 0, spatial);
        break;
      case 'manpad-launch':
        this.#noiseBurst(bus, 0.2, 0.08, 3_200, spatial);
        this.#tone(bus, 420, 160, 0.22, 0.07, 'sawtooth', 0, spatial);
        break;
      case 'sam-launch':
        this.#noiseBurst(bus, 0.34, 0.13, 1_800, spatial);
        this.#tone(bus, 150, 55, 0.38, 0.12, 'sawtooth', 0, spatial);
        break;
      case 'air-to-air-launch':
        this.#noiseBurst(bus, 0.24, 0.1, 2_800, spatial);
        this.#tone(bus, 520, 110, 0.32, 0.08, 'sawtooth', 0, spatial);
        break;
      case 'air-to-ground-launch':
        this.#noiseBurst(bus, 0.26, 0.14, 1_600, spatial);
        this.#tone(bus, 300, 75, 0.34, 0.09, 'sawtooth', 0, spatial);
        break;
      case 'mortar-launch':
        this.#noiseBurst(bus, 0.16, 0.12, 650, spatial);
        this.#tone(bus, 115, 58, 0.18, 0.1, 'sine', 0, spatial);
        break;
      case 'enemy-warning':
        this.#tone(bus, 760, 760, 0.07, 0.12, 'square');
        this.#tone(bus, 760, 760, 0.07, 0.12, 'square', 0.13);
        break;
      case 'missile-lock':
        this.#tone(bus, 960, 1_240, 0.16, 0.13, 'triangle');
        break;
      case 'enemy-missile-lock':
        this.#tone(bus, 560, 440, 0.09, 0.15, 'square');
        this.#tone(bus, 560, 440, 0.13, 0.15, 'square', 0.15);
        break;
      case 'objective':
        this.#tone(bus, 440, 660, 0.16, 0.11, 'triangle');
        this.#tone(bus, 660, 880, 0.18, 0.1, 'triangle', 0.12);
        break;
      case 'resupply':
        this.#tone(bus, 330, 495, 0.12, 0.09, 'sine');
        this.#tone(bus, 495, 740, 0.15, 0.09, 'sine', 0.1);
        break;
      case 'player-damage':
        this.#noiseBurst(bus, 0.22, 0.16, 1_100);
        this.#tone(bus, 105, 78, 0.22, 0.15, 'square');
        break;
      case 'success':
        this.#tone(bus, 392, 523, 0.26, 0.12, 'triangle');
        this.#tone(bus, 523, 784, 0.34, 0.12, 'triangle', 0.2);
        break;
      case 'failure':
        this.#tone(bus, 220, 110, 0.7, 0.14, 'sawtooth');
        break;
    }
  }

  #tone(
    bus: GainNode,
    startHz: number,
    endHz: number,
    duration: number,
    peak: number,
    type: OscillatorType,
    delay = 0,
    spatial?: SpatialSoundMix,
  ): void {
    if (!this.#context) return;
    const now = this.#context.currentTime + delay;
    const oscillator = this.#context.createOscillator();
    const gain = this.#context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(startHz, now);
    oscillator.frequency.exponentialRampToValueAtTime(endHz, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak * (spatial?.gain ?? 1), now + Math.min(0.018, duration / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    const nodes: AudioNode[] = [oscillator, gain];
    oscillator.connect(gain);
    if (spatial) {
      const panner = this.#context.createStereoPanner();
      panner.pan.setValueAtTime(spatial.pan, now);
      gain.connect(panner).connect(bus);
      nodes.push(panner);
    } else {
      gain.connect(bus);
    }
    this.#startVoice(oscillator, nodes, now, now + duration + 0.01);
  }

  #noiseBurst(
    bus: GainNode,
    duration: number,
    peak: number,
    cutoffHz: number,
    spatial?: SpatialSoundMix,
  ): void {
    if (!this.#context || !this.#noise) return;
    const now = this.#context.currentTime;
    const source = this.#context.createBufferSource();
    const filter = this.#context.createBiquadFilter();
    const gain = this.#context.createGain();
    source.buffer = this.#noise;
    filter.type = 'lowpass';
    filter.frequency.value = cutoffHz;
    gain.gain.setValueAtTime(peak * (spatial?.gain ?? 1), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    const nodes: AudioNode[] = [source, filter, gain];
    source.connect(filter).connect(gain);
    if (spatial) {
      const panner = this.#context.createStereoPanner();
      panner.pan.setValueAtTime(spatial.pan, now);
      gain.connect(panner).connect(bus);
      nodes.push(panner);
    } else {
      gain.connect(bus);
    }
    this.#startVoice(source, nodes, now, now + duration);
  }

  #startVoice(
    source: AudioScheduledSourceNode,
    nodes: readonly AudioNode[],
    startsAt: number,
    stopsAt: number,
  ): void {
    if (!this.#context) return;
    while (this.#voices.length >= this.#maxVoices) this.#voices.shift()?.stop(this.#context.currentTime);
    let cleaned = false;
    const cleanup = (): void => {
      if (cleaned) return;
      cleaned = true;
      source.onended = null;
      const index = this.#voices.indexOf(voice);
      if (index >= 0) this.#voices.splice(index, 1);
      disconnectNodes(nodes);
    };
    const voice: ActiveVoice = {
      stop: (now) => {
        if (cleaned) return;
        stopSource(source, now);
        cleanup();
      },
    };
    source.onended = cleanup;
    this.#voices.push(voice);
    source.start(startsAt);
    source.stop(stopsAt);
  }

  #stopVoices(now: number): void {
    for (const voice of this.#voices.splice(0)) voice.stop(now);
  }

  #assertUsable(): void {
    if (this.#disposed) throw new Error('Sortie audio has been disposed.');
  }

  #notifyState(): void {
    for (const listener of this.#stateListeners) listener();
  }
}

function mixGroupForCue(cue: SoundCue): Exclude<AudioMixGroup, 'rotor'> {
  switch (cue) {
    case 'enemy-warning':
    case 'enemy-missile-lock':
    case 'missile-lock':
    case 'objective':
    case 'resupply':
    case 'player-damage':
    case 'success':
    case 'failure':
      return 'alerts';
    default:
      return 'combat';
  }
}

function cloneThreat(threat: ThreatSnapshot): ThreatSnapshot {
  return {
    ...threat,
    position: { ...threat.position },
    aimingAt: threat.aimingAt ? { ...threat.aimingAt } : null,
  };
}

function assertUnitInterval(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${name} must be a finite number from 0 through 1.`);
  }
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function stopSource(source: AudioScheduledSourceNode, now: number): void {
  try {
    source.stop(now);
  } catch {
    // A naturally ended or already stopped source is already silent.
  }
}

function disconnectNodes(nodes: readonly (AudioNode | undefined)[]): void {
  for (const node of nodes) {
    if (!node) continue;
    try {
      node.disconnect();
    } catch {
      // A disconnected graph is already released.
    }
  }
}

function createNoiseBuffer(context: AudioContext): AudioBuffer {
  const frames = Math.max(1, Math.ceil(context.sampleRate * 0.75));
  const buffer = context.createBuffer(1, frames, context.sampleRate);
  const data = buffer.getChannelData(0);
  let state = 0x5eed1234;
  for (let index = 0; index < data.length; index += 1) {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    data[index] = (state / 0x80000000 - 1) * (1 - index / data.length);
  }
  return buffer;
}
