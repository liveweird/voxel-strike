# ADR 0001 — Browser rendering and physics stack

Status: Accepted for prototyping, production workload validation in progress.

## Context

Voxel Strike targets a personal desktop game with a stylized isometric battlefield, fully volumetric destructible terrain and structures, and hundreds of physical fragments during combat. Reproducible development tools run in containers. Interactive rendering uses the existing desktop browser and its GPU.

## Decision

Use TypeScript, Babylon.js, WebGL2 and Havok WebAssembly. Retain the option of a Rust/Wasm voxel-processing implementation behind the voxel contract, and evaluate WebGPU with a measured workload. Babylon owns rendering and physics adaptation. The game rules and authoritative world data have engine-independent interfaces.

## Rationale and consequences

- The first `v0.1.0` prototype demonstrated promising rendering and physics frame times at 1920×1080 with 1,000 allocated rigid bodies and 998 observed moving bodies on the target Apple M5 Max.
- TypeScript supports rapid iteration and headless simulation tests. Havok supplies a native-compiled rigid-body solver through WebAssembly, and GPU particles handle visual dust and effects.
- Detailed world edits, collider reconstruction and memory use need production-scale profiling. The initial benchmark report includes the measured configuration and limitations.
- Native Godot/Jolt remains an alternative if the browser implementation falls short of a validated workload. These options are tracked in the [backlog](../../BACKLOG.md).

## Evidence

[Performance prototype](../performance-prototype.md). [Development plan](../../tasks/plan.md).
