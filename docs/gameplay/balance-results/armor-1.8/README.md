# Armor effectiveness reference-pilot validation

The candidate generator 1.14/1.15 and rules 1.8 assign target protection classes while retaining the existing terrain, aircraft, objectives and equipment roster. The reference pilot uses protection rather than current HP to select weapons. It prefers cannon fire against unarmored, light and airborne targets, reserves rockets for heavy armor or terrain cover, and falls back to cannon fire when rockets are exhausted.

## Fine (0.5 units)

The [357-case report](fine-357.json) covers 119 deterministic seeds across all three difficulty presets, with zero failures. Its deterministic result digest is `8eea0045fb0587633bb07713afeb2690bcb77d1cb297948ab415caba9093d92d`. Completion took 931–1,305 simulation ticks. The median remaining cannon ammunition was 480 rounds (range 460–486); median remaining rockets were 14 (range 9–16). Every reference route ended at full player armor. This precise scripted pilot measures solvability and weapon economy. Ordinary-player exposure and pacing remain desktop playtest concerns.

The run exercised feature commit `9b29cf5` before release package versioning, so the raw report records the base package version 0.24.1 and the exact candidate generator/rules identity. Wall-clock timings reflect concurrent container activity and are excluded from the deterministic result digest.

## Extra fine (0.25 units)

The [357-case report](extra-357.json) covers the same 119 seeds and three difficulties with zero failures, for 714 successful reference sorties in total. Its deterministic result digest is `e6cbbe6aee023396f2664af85c118465f546d7376456f0caf04371ee469c8d17`. The completion tick range, cannon and rocket economy and full remaining player armor matched the Fine summary. The sweep was temporarily paused while the preceding release was packaged, so its wall-clock duration includes that pause. The report retains the original candidate package identity and deterministic outcomes.

All 870 local automated tests, contract generation, formatting, lint, type checks, production build and dependency audit passed. Four additional Chromium scenarios completed seeds 42 and 43 through ordinary controls, exercised the difficulty and deployment selectors and verified saved historical identities and protection.
