# Military installation architecture reference-pilot validation

The same 16 deterministic seeds cover representative layouts, equipment families and unsigned seed boundaries in all three difficulty presets, at both fine terrain densities. All 96 reference sorties succeeded with all objectives complete, every required and optional threat disabled and no contract failure.

| Density | Generator | Results | Completion ticks | Lowest remaining armor |
| --- | --- | --- | --- | --- |
| Fine | 1.18.0 | [48/48](fine-48.json) | 1,001–1,295 | 71 |
| Extra fine | 1.19.0 | [48/48](extra-48.json) | 1,001–1,295 | 71 |

Deterministic result digests:

- Fine: `a274d9a69176ae5aa2a61bac3d5ec208881aa3b61b191370c7c52ca816110ab4`
- Extra fine: `1e81d78f8197d7f56bdb2868dfec5e87321b94eede70906d2b7b2dbc52fb9cf3`

The raw reports identify the exact tested generator/rules pair and record the candidate package version 0.25.0 before release versioning. The scripted reference pilot verifies solvability and weapon economy. The timing fields reflect concurrent container activity; native GPU performance and ordinary-player pacing have separate measurements.
