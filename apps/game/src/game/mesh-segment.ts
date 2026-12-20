import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { WorldVector3 } from '@voxel-strike/contracts';

/** Places a unit-depth segment between two world positions, preserving its cross section. */
export function setSegment(mesh: Mesh, start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): void {
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;
  const deltaZ = end.z - start.z;
  const horizontal = Math.hypot(deltaX, deltaZ);
  const length = Math.hypot(horizontal, deltaY);
  mesh.position.set((start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2);
  mesh.rotation.set(-Math.atan2(deltaY, horizontal), Math.atan2(deltaX, deltaZ), 0);
  mesh.scaling.z = Math.max(0.001, length);
}
