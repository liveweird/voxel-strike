# Fine terrain replay signatures (generators 1.4 and 1.5)

The fixture `v140-v150-ridge-replay.json` freezes authoritative snapshots, occupied-cell counts and whole-grid material hashes at ticks 270 and 390. The source terrain implementation is `b21f48006458fb83e28f0d9307459911fc45c91e`. Both generator cases use seed 43, Standard difficulty, and rules 1.2.0. Inputs come directly from the published `v130-ridge-rock-terrain.json` command runs and continuation, applying the same physical-space flight and rocket aim point to the finer grids. The half-unit replay removes 14 cells and the quarter-unit replay removes 107 cells. The test reconstructs each save, compares the full occupancy signatures, and advances both original and restored runtimes through the same continuation.

The fixture uses the existing fixed `z → y → x` FNV-1a material traversal and snapshot numeric normalization to six decimal places. Render geometry and physical debris remain derived presentation.
