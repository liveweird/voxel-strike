# Detailed resolution generator goldens

`detailed-resolution-generator-goldens.json` pins one five-structure sortie for generator `1.6.0` at
half-unit resolution and one for generator `1.7.0` at quarter-unit resolution. The baseline release
records the immutable `1.4.0`/`1.5.0` worlds from which the detailed successors are reconstructed.

The signatures use the shared canonical generator traversal and hash helper. Update them only for a new
generator version; published `1.0.0` through `1.7.0` signatures are compatibility contracts.
