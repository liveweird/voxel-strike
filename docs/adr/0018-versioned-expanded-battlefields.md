# ADR 0018 — Versioned expanded battlefields

Status: Accepted for the v0.36 technical preview.

## Context

The compact 128×32×128 worlds restrict travel and encounter spacing. The residency work in ADR 0017 limits derived terrain mesh and collider work, while authoritative world generation and storage scale with battlefield area. Larger maps need their own deterministic content identities and operational infrastructure.

## Decision

Introduce 256×32×256 physical worlds with the same Fine and Extra fine voxel sizes and current installation, aircraft and weapon scales. Keep compact as the initial deployment choice. The generator version determines the physical size, biome and density. Expanded versions require rules 1.11.0 and use existing save format 2.0.0.

| Battlefield | Fine | Extra fine |
| --- | --- | --- |
| Compact desert | 1.20.0 | 1.21.0 |
| Compact forest | 1.22.0 | 1.23.0 |
| Expanded desert | 1.24.0 | 1.25.0 |
| Expanded forest | 1.26.0 | 1.27.0 |

Generate continuous terrain and spread seeded operational sites over the larger field. A shared road topology connects them and protects corridors during fine resampling and vegetation placement. Keep the existing level patrol loop and its constant support-height contract. The first perimeter surrounds the warehouse with independently supported voxel panels and open gate passages. New vegetation budgets are twice the compact count ceilings or seeded targets. Local destruction and collapse follow the existing authoritative rules.

Use the existing normalized tactical map coordinates with increased sampling at the expanded size. For expanded camera residency, derive the terrain slab height from the voxel world's monotonic nonzero-write height bound. This includes every visible terrain cell and historical removals; future additions automatically increase it. Gameplay bounds, the world shadow projection and physical-fragment support regions continue to use their existing contracts. Order optional chunk admissions by predicted intersection of the moving camera rectangle and the column, while retaining distance ties, time/count budgets and immediate required coverage.

## Consequences

- Published compact content, save identities and flight rules retain their deterministic results.
- Derived resident geometry remains bounded by camera and fragment regions. Extra fine generation continues to incur a larger one-time CPU and authoritative storage cost.
- Broader slopes, road junction transitions and future ground convoy traversal need additional work. Open gate passages do not require new interaction state.
- The 512-unit map and expanded encounter roster remain contingent on measured traversal, initialization and memory budgets.

See the [expanded battlefield measurements](../performance-results/2026-12-20-v036-expanded/README.md).
