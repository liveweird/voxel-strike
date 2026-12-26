# v0.58 arcade countermeasures

New Expanded Desert Fine sorties use generator 1.67.0 and rules 1.28.0. Generation retains the published 1.65.0 battlefield, aerial response, ground caches and repeat parachute supply. A new exact profile gates the countermeasure input and snapshot fields. The prior Desert and Forest profiles keep their published replay identities.

## Fixed-tick behavior

**C** requests one combined flares-and-chaff charge. Three charges are available at launch. Deployment sets a 240-tick cooldown and creates one decoy for 144 ticks. The forward and deep ground caches each restore one charge, up to three. A held key or a discarded attempt during cooldown never queues a later deployment.

Eligible nearby guided missiles already in flight can switch to the deployed decoy. Its selected projectiles can still collide with terrain or the player, and a closer swept decoy interception spends the missile. Newly launched guided missiles can trigger the cockpit warning. Surviving diverted missiles resume ordinary guidance on expiry. Active state is bounded to one decoy and the existing hostile projectile cap.

## Verification

The seed-42 runtime regression flew toward a live launcher, saw the incoming count, deployed a charge and saved during diversion. Restoration reproduced the snapshot and every subsequent frame through expiry and cooldown. The sortie recovered the spent charge with the regular low-hover ground supply interaction. Focused simulation tests exercise depleted stock, cooldown, warning, guided and ballistic separation, collision order, and clamped one-time supply grants.

Isolated Chromium flew an Expanded Desert Fine approach, displayed the incoming warning, accepted a normal **C** press and rendered a visible decoy. The packaged save path restored its location and deadline. Deployment consumes one optional true-only replay input. The original seed-42 shot and restored projectile sequence are covered by the fixed-tick runtime test.

## Reference sorties

All 24 reference sorties completed across eight seeds and three difficulties with their ordinary flight and weapon inputs. The longest run took 2,967 ticks, the lowest remaining armor was 49, and the lowest remaining fuel was 5,375 ticks. All cases exposed the parachute lifecycle and countermeasure state. Gameplay outcomes matched the v0.56 sweep for the same seeds and difficulties. The separate seed-42 checks exercise a live diversion and refill. [Complete reference results](reference-sorties.json).

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game sweep:sorties -- --generator 1.67.0 --rules 1.28.0 --seeds 0,5,8,11,42,43,67,4294967295 --output /workspace/artifacts/v0.58.0-reference-sorties.json
```
