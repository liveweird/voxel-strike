# Military installation browser evidence

The pinned Chromium browser approached the same landmarks in seed 43, Relaxed, using normal flight, low hover and the standard isometric framing. Generator 1.16/1.17 provides the historical view; 1.18/1.19 provides the rebuilt view. Both use rules 1.9. The container uses software rendering, so the captured performance overlay is diagnostic rather than a native GPU measurement.

| View | Historical | Rebuilt |
| --- | --- | --- |
| Fine warehouse | [1.16](fine-1.16.0-warehouse.png) | [1.18](fine-1.18.0-warehouse.png) |
| Fine service shelter | [1.16](fine-1.16.0-service-shelter.png) | [1.18](fine-1.18.0-service-shelter.png) |
| Extra fine warehouse | [1.17](extra-fine-1.17.0-warehouse.png) | [1.19](extra-fine-1.19.0-warehouse.png) |
| Extra fine service shelter | [1.17](extra-fine-1.17.0-service-shelter.png) | [1.19](extra-fine-1.19.0-service-shelter.png) |

The matched views show the pitched roofs, framed loading entrance and separate personnel entrance. The Fine scenario also aimed a rocket at the warehouse wall and removed 63 voxels. Exported on-demand terrain diagnostics verified that a warehouse-owned component lost actual cells. Explicitly saving the rebuilt sortie replaced the earlier local record; the reloaded sortie preserved the total removed voxel count, ammunition, identity and exact per-component remaining cell counts. See [impact](warehouse-rocket-damage.png) and [restored damage](warehouse-restored-damage.png). The Extra fine scenario verified the matching architecture and HUD through ordinary flight; direct roof and cargo destruction at both sizes is covered by the generation tests.

Both Chromium scenarios passed without browser errors (Fine, 1.4 minutes; Extra fine, 1.8 minutes). The initial Fine aim landed in surrounding terrain, and verification correctly failed the structure-cell assertion. The corrected pointer location targets the warehouse itself.
