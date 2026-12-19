# Generator 1.1 compatibility signatures

`v110-generator-goldens.json` freezes all nine combinations of the three published desert layouts
and three destroy-target pairs. It was captured from commit
`df07cf833f63215cfdba1be6cf7ac83ca0553bf6` with generator version `1.1.0`.

World material IDs use FNV-1a in Z/Y/X traversal order. Mission, combat and structure values use a
canonical, recursively key-sorted JSON form; arrays retain authored order and fractional numbers are
normalized to nine decimal places before the same unsigned 32-bit FNV-1a hash. These compact values
are immutable compatibility expectations, not snapshots to regenerate during ordinary development.
