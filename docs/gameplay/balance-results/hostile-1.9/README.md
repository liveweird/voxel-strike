# Hostile weapons reference-pilot validation

The same 16 deterministic seeds cover representative layouts, equipment families and unsigned seed boundaries in all three difficulty presets, at both fine terrain densities. All 96 reference sorties succeeded with all objectives complete, every required and optional threat disabled and no contract failure.

| Density | Generator | Results | Completion ticks | Lowest remaining armor |
| --- | --- | --- | --- | --- |
| Fine | 1.16.0 | [48/48](fine-48.json) | 1,001–1,290 | 71 |
| Extra fine | 1.17.0 | [48/48](extra-48.json) | 1,001–1,288 | 71 |

Deterministic result digests:

- Fine: `9a8fb8790863fe52a4b4aa03e417d79729d1b1febd05f4ee456332760206753f`
- Extra fine: `6ba1c8fb4f152ecb87460e7bdd54e1dc864044a8498caa87421011b3d659ed2d`

The raw reports identify the exact tested generator/rules pair and record the candidate package version 0.25.0 before release versioning. The scripted reference pilot verifies solvability and weapon economy. The timing fields reflect concurrent container activity; native GPU performance and ordinary-player pacing have separate measurements.
