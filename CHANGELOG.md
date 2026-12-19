# Changelog

Notable changes to Voxel Strike are documented here. Releases follow [Semantic Versioning](https://semver.org/) and use annotated Git tags in the form `vMAJOR.MINOR.PATCH`.

## [Unreleased]

### Added

- Expanded representative desert benchmark, simultaneous blast stages, detailed physics and mesh/collider timing, tracked buffer memory and local JSON result export.

### Fixed

- Benchmark completion waits for every scripted burst and render measurement, with run-local frame sampling and frozen measurement exports.

## [0.1.0] - 2026-12-19

### Added

- Browser-based destruction and physics performance range with a deterministic desert voxel world and destructible structures.
- Interactive blasts, chunk mesh and collision updates, Havok rigid-body debris, GPU particle effects and an isometric orbit camera.
- Repeatable 100, 300, 500 and 1,000-body benchmark presets at a fixed 1920×1080 render resolution, with frame-time and destruction telemetry.
- Container-only Node.js and pnpm development workflow, strict TypeScript, unit tests and reproducible production build.
- Initial game design, architecture proposal, development milestones, deferred-work backlog and benchmark methodology and results.

This is the initial technical prototype. The benchmark report records the measured workload and the remaining production-scale validation work.

[Unreleased]: https://github.com/liveweird/voxel-strike/compare/v0.1.0...master
[0.1.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.1.0
