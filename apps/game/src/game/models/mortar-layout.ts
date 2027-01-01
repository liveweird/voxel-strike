// Ground-relative coordinates shared by the GLB exporter and rules 1.42.
const seat = { y: 0.04, z: 0.05 };
const muzzle = { y: 0.91, z: 0.45 };
const rise = muzzle.y - seat.y;
const reach = muzzle.z - seat.z;
const bipod = { y: 0.28, length: 0.65, angle: 0.62 };
const jointHeight = bipod.y + (bipod.length / 2) * Math.cos(bipod.angle);

export const MORTAR_LAYOUT = {
  seat,
  muzzle,
  tube: {
    y: (seat.y + muzzle.y) / 2,
    z: (seat.z + muzzle.z) / 2,
    length: Math.hypot(rise, reach),
    pitch: Math.atan2(reach, rise),
    radius: 0.06,
  },
  bipod: { ...bipod, z: seat.z + ((jointHeight - seat.y) * reach) / rise },
} as const;
