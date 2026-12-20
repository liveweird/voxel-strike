# Desert environment detail reference-pilot validation

The same 16 deterministic seeds cover representative layouts, equipment families and unsigned seed boundaries in all three difficulty presets, at both fine terrain densities. All 96 reference sorties succeeded with all objectives complete, every required and optional threat disabled and no contract failure.

| Density | Generator | Results | Completion ticks | Lowest remaining armor |
| --- | --- | --- | --- | --- |
| Fine | 1.20.0 | [48/48](fine-48.json) | 1,001–1,291 | 71 |
| Extra fine | 1.21.0 | [48/48](extra-48.json) | 1,001–1,291 | 71 |

Deterministic result digests:

- Fine: `a48843d708d1ae9d845365f29dd9c408ac8b1cbe49e29674728a27a9aa35bf03`
- Extra fine: `c25232dac5bec155095b14d7b5cea75a76d28461f77b0ad9456a294587049658`

The raw reports identify the exact tested generator/rules pair and record the candidate package version 0.25.0 before release versioning. The scripted reference pilot verifies solvability and weapon economy. The timing fields reflect concurrent container activity; native GPU performance and ordinary-player pacing have separate measurements.
