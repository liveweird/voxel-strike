# Stable building-contact reference-pilot validation

Both desert generators use the same 16 deterministic seeds and three difficulty presets as the [published rules-1.9 desert sweep](../desert-1.20/README.md). Every corrected-rule sortie succeeded with all objectives complete, all required and optional threats disabled and no contract failure.

| Density | Generator | Results | Completion ticks | Lowest remaining armor |
| --- | --- | --- | --- | --- |
| Fine | 1.20.0 | [48/48](fine-48.json) | 1,001–1,291 | 71 |
| Extra fine | 1.21.0 | [48/48](extra-48.json) | 1,001–1,291 | 71 |

The deterministic result digests are identical to the published rules-1.9 reference sweep.

- Fine `a48843d708d1ae9d845365f29dd9c408ac8b1cbe49e29674728a27a9aa35bf03`
- Extra fine `c25232dac5bec155095b14d7b5cea75a76d28461f77b0ad9456a294587049658`

The reports identify candidate package 0.30.1 and rules 1.10. The reference pilot preserves ordinary mission outcomes. The dedicated [corner regression](../../flight-collisions.md#building-corner-sticking-follow-up-v0301) exercises the changed contact behavior. Timing fields reflect concurrent container activity. Desktop feel and the player's original command history remain open for personal playtesting.
