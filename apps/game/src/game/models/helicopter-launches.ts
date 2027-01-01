import type { WorldVector3 } from '@voxel-strike/contracts';

import type { EnemyHelicopterVariant } from '../enemy-aircraft.js';

export const helicopterMiniatureScale = {
  apache: 0.85,
  'mi-24': 1.15,
  'mi-28': 1.075,
  'ka-50': 1.05,
} as const;

type Helicopter = keyof typeof helicopterMiniatureScale;
type Offset = Readonly<WorldVector3>;

interface RocketPod extends Offset {
  readonly tubeDepth: number;
  readonly ringTubes: number;
}

interface MissileRack {
  readonly columns: readonly number[];
  readonly rows: readonly number[];
  readonly tipZ: number;
  readonly tipDepth: number;
}

export const apacheRocketPod = { x: 1.46, y: -0.42, z: 0.717, tubeDepth: 0.014, ringTubes: 7 };
export const apacheMissileRack = {
  columns: [0.85, 1.07],
  rows: [-0.29, -0.51],
  tipZ: 0.782,
  tipDepth: 0.047,
};

const commonRocketPod = { x: 0.971, y: -0.233, z: 0.291, tubeDepth: 0.022, ringTubes: 8 };
export const enemyRocketPods = {
  'mi-24': { x: 1.038, y: -0.319, z: 0.172, tubeDepth: 0.022, ringTubes: 8 },
  'mi-28': commonRocketPod,
  'ka-50': commonRocketPod,
} satisfies Record<EnemyHelicopterVariant, RocketPod>;

const commonMissileRack = {
  columns: [1.307, 1.44],
  rows: [-0.156, -0.278],
  tipZ: 0.304,
  tipDepth: 0.047,
};
export const enemyMissileRacks = {
  'mi-24': { columns: [1.423, 1.565], rows: [-0.304], tipZ: 0.14, tipDepth: 0.066 },
  'mi-28': commonMissileRack,
  'ka-50': commonMissileRack,
} satisfies Record<EnemyHelicopterVariant, MissileRack>;

export const apacheCannon = { pivotY: -0.55, pivotZ: 1.13, barrelZ: 0.58, barrelLength: 0.85 };
export const enemyChinGuns = {
  'mi-24': { turretY: -0.52, turretZ: 1.4, barrelLength: 0.4 },
  'mi-28': { turretY: -0.5, turretZ: 1.16, barrelLength: 0.58 },
} as const;
export const blackSharkMuzzle: Offset = { x: 0.54, y: -0.25, z: 0.95 };

export function chinGunBarrelCenter({
  turretY,
  turretZ,
  barrelLength,
}: (typeof enemyChinGuns)[keyof typeof enemyChinGuns]): Offset {
  return { x: 0, y: turretY - 0.02, z: turretZ + (0.1 + barrelLength / 2) };
}

/** Authored tube cap centers, starting at the center tube and circling around the pod. */
export function rocketTubeCenters(pod: RocketPod, side: number): readonly Offset[] {
  return [
    { x: side * pod.x, y: pod.y, z: pod.z },
    ...Array.from({ length: pod.ringTubes }, (_, index) => {
      const angle = (index * 2 * Math.PI) / pod.ringTubes;
      return {
        x: side * (pod.x + Math.cos(angle) * 0.103),
        y: pod.y + Math.sin(angle) * 0.103,
        z: pod.z,
      };
    }),
  ];
}

function pairedTips(tips: readonly Offset[], depth: number): readonly Offset[] {
  return tips.flatMap(({ x, y, z }) => {
    const front = z + depth / 2;
    return [
      { x, y, z: front },
      { x: -x, y, z: front },
    ];
  });
}

function rocketLaunches(pod: RocketPod): readonly Offset[] {
  return pairedTips(rocketTubeCenters(pod, 1), pod.tubeDepth);
}

function missileLaunches(rack: MissileRack): readonly Offset[] {
  const tips = rack.columns.flatMap((x) => rack.rows.map((y) => ({ x, y, z: rack.tipZ })));
  return pairedTips(tips, rack.tipDepth);
}

export const apacheRocketLaunchPoints = rocketLaunches(apacheRocketPod);
export const apacheMissileLaunchPoints = missileLaunches(apacheMissileRack);
export const enemyRocketLaunchPoints: Readonly<Record<EnemyHelicopterVariant, readonly Offset[]>> = {
  'mi-24': rocketLaunches(enemyRocketPods['mi-24']),
  'mi-28': rocketLaunches(commonRocketPod),
  'ka-50': rocketLaunches(commonRocketPod),
};
export const enemyMissileLaunchPoints: Readonly<Record<EnemyHelicopterVariant, readonly Offset[]>> = {
  'mi-24': missileLaunches(enemyMissileRacks['mi-24']),
  'mi-28': missileLaunches(commonMissileRack),
  'ka-50': missileLaunches(commonMissileRack),
};

function scaled({ x, y, z }: Offset, model: Helicopter): Offset {
  const factor = helicopterMiniatureScale[model];
  return { x: x * factor, y: y * factor, z: z * factor };
}

/** Neutral aircraft-local offsets in game units. Launches alternate sides for each tube or rail. */
export const apacheRocketLaunchOffsets: readonly Offset[] = apacheRocketLaunchPoints.map((point) =>
  scaled(point, 'apache'),
);
export const apacheMissileLaunchOffsets: readonly Offset[] = apacheMissileLaunchPoints.map((point) =>
  scaled(point, 'apache'),
);
export const apacheTurretPivot = scaled({ x: 0, y: apacheCannon.pivotY, z: apacheCannon.pivotZ }, 'apache');
export const apacheCannonOffset = scaled(
  {
    x: 0,
    y: apacheCannon.pivotY,
    z: apacheCannon.pivotZ + apacheCannon.barrelZ + apacheCannon.barrelLength / 2,
  },
  'apache',
);
export const enemyRocketLaunchOffsets: Readonly<Record<EnemyHelicopterVariant, readonly Offset[]>> = {
  'mi-24': enemyRocketLaunchPoints['mi-24'].map((point) => scaled(point, 'mi-24')),
  'mi-28': enemyRocketLaunchPoints['mi-28'].map((point) => scaled(point, 'mi-28')),
  'ka-50': enemyRocketLaunchPoints['ka-50'].map((point) => scaled(point, 'ka-50')),
};
export const enemyMissileLaunchOffsets: Readonly<Record<EnemyHelicopterVariant, readonly Offset[]>> = {
  'mi-24': enemyMissileLaunchPoints['mi-24'].map((point) => scaled(point, 'mi-24')),
  'mi-28': enemyMissileLaunchPoints['mi-28'].map((point) => scaled(point, 'mi-28')),
  'ka-50': enemyMissileLaunchPoints['ka-50'].map((point) => scaled(point, 'ka-50')),
};
function chinGunMuzzle(variant: keyof typeof enemyChinGuns): Offset {
  const dimensions = enemyChinGuns[variant];
  const center = chinGunBarrelCenter(dimensions);
  return { ...center, z: center.z + dimensions.barrelLength / 2 };
}
export const enemyCannonPoints: Readonly<Record<EnemyHelicopterVariant, Offset>> = {
  'mi-24': chinGunMuzzle('mi-24'),
  'mi-28': chinGunMuzzle('mi-28'),
  'ka-50': blackSharkMuzzle,
};
export const enemyCannonOffsets: Readonly<Record<EnemyHelicopterVariant, Offset>> = {
  'mi-24': scaled(enemyCannonPoints['mi-24'], 'mi-24'),
  'mi-28': scaled(enemyCannonPoints['mi-28'], 'mi-28'),
  'ka-50': scaled(enemyCannonPoints['ka-50'], 'ka-50'),
};

export const apacheRocketLaunchNames = apacheRocketLaunchPoints.map((_, index) =>
  index === 0 ? 'helicopter-missile-launch' : `helicopter-rocket-launch-${index + 1}`,
);
export const apacheMissileLaunchNames = apacheMissileLaunchPoints.map(
  (_, index) => `helicopter-missile-rail-${index + 1}`,
);

export function enemyLaunchName(weapon: 'rocket' | 'missile', index: number): string {
  return `${weapon}-launch-${index + 1}`;
}
