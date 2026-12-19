# Fine-resolution generator compatibility fixture

`fine-resolution-generator-goldens.json` freezes representative authoritative worlds for generator
`1.4.0` at half-unit resolution and generator `1.5.0` at quarter-unit resolution. The signatures use
the shared stable Z/Y/X material traversal and canonical metadata normalization. They cover complete
voxel occupancy, mission and combat metadata, structure definitions, target selection and patrol routes.

The recorded source is commit `b21f48006458fb83e28f0d9307459911fc45c91e`. Update this fixture only
when intentionally publishing a new generator identity. Published generator identities remain immutable.
