// The seed mapping is shared by the combat rules and the rendered aircraft.
const VARIANTS = ['mi-24', 'mi-28', 'ka-50'] as const;
export type EnemyHelicopterVariant = (typeof VARIANTS)[number];

export function enemyHelicopterVariant(seed: number): EnemyHelicopterVariant {
  return VARIANTS[seed % VARIANTS.length]!;
}
