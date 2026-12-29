import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Scene } from '@babylonjs/core/scene.js';

type Section = [z: number, halfWidth: number, bottom: number, top: number];

/** Join chamfered sections from tail to nose. Flat faces keep the miniature readable at range. */
export function airframe(name: string, scene: Scene, sections: Section[], bevel = 0.22): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const corners = 8;
  for (const [z, width, bottom, top] of sections) {
    const start = positions.length / 3;
    const inset = width * (1 - bevel);
    const rise = (top - bottom) * bevel * 0.5;
    positions.push(-inset, bottom, z, inset, bottom, z);
    positions.push(width, bottom + rise, z, width, top - rise, z);
    positions.push(inset, top, z, -inset, top, z);
    positions.push(-width, top - rise, z, -width, bottom + rise, z);
    if (start === 0) continue;
    for (let i = 0; i < corners; i++) {
      const current = start + i;
      const next = start + ((i + 1) % corners);
      indices.push(current - corners, current, next, current - corners, next, next - corners);
    }
  }
  const end = positions.length / 3 - corners;
  for (let i = 1; i < corners - 1; i++) {
    indices.push(0, i, i + 1, end, end + i + 1, end + i);
  }
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  // Give each face its own normals using the same winding as Babylon's primitive builders.
  data.positions = indices.flatMap((i) => positions.slice(i * 3, i * 3 + 3));
  data.indices = indices.map((_, i) => i);
  data.normals = [];
  VertexData.ComputeNormals(data.positions, data.indices, data.normals);
  data.applyToMesh(mesh);
  return mesh;
}
