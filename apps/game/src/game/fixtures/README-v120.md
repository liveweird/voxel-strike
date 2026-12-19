# Generator and rules 1.2 replay fixture

The two `v120-scout-*.json` records are captured from the integrated 1.2 core commit through the
public authoritative runtime. Each is a portable save-format `2.0.0` record using generator and rules
version `1.2.0`. Accepted ordinary commands move the helicopter and launch rockets that remove live
terrain voxels. One record allows the patrol scout to advance throughout the save and continuation;
the other destroys it with ordinary weapon input while also damaging its destructible road.

The fixture stores the exact compact command runs, initial patrol position, authoritative snapshot,
occupied and removed voxel counts, and a Z/Y/X unsigned FNV-1a material digest. The compatibility
test restores and exactly re-exports the save, verifies scout movement and terrain damage, applies a
fixed continuation, verifies its second signature and save, and restores the continued save again.
Fractional snapshot values are normalized to six decimal places by the test only.

Do not regenerate this record for later implementation changes. Add a new versioned fixture set.
