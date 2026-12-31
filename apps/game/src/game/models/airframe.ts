import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Scene } from '@babylonjs/core/scene.js';

type Section = [z: number, halfWidth: number, bottom: number, top: number, shoulder?: number];

/** Join chamfered sections from tail to nose. Flat faces keep the miniature readable at range. */
export function airframe(name: string, scene: Scene, sections: Section[], bevel = 0.22): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const corners = 8;
  for (const [z, width, bottom, top, shoulder] of sections) {
    const start = positions.length / 3;
    const inset = width * (1 - bevel);
    const rise = (top - bottom) * bevel * 0.5;
    positions.push(-inset, bottom, z, inset, bottom, z);
    // A lower shoulder gives sloped armor above the wheel wells a wider bevel.
    const sideTop = shoulder ?? top - rise;
    positions.push(width, bottom + rise, z, width, sideTop, z);
    positions.push(inset, top, z, -inset, top, z);
    positions.push(-width, sideTop, z, -width, bottom + rise, z);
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

// Match the UV attribute on Babylon primitives before merging solid-painted panels.
export function panelLoft(...args: Parameters<typeof airframe>): Mesh {
  const mesh = airframe(...args);
  mesh.setVerticesData(VertexBuffer.UVKind, new Float32Array(mesh.getTotalVertices() * 2));
  return mesh;
}

export function airframeDetails(scene: Scene) {
  function box(width: number, height: number, depth: number, x: number, y: number, z: number): Mesh {
    const part = CreateBox('panel', { width, height, depth }, scene);
    part.position.set(x, y, z);
    return part;
  }
  function round(
    diameter: number,
    length: number,
    x: number,
    y: number,
    z: number,
    axis: 'x' | 'y' | 'z' = 'z',
  ): Mesh {
    const part = CreateCylinder('fitting', { diameter, height: length, tessellation: 12 }, scene);
    if (axis === 'z') part.rotation.x = Math.PI / 2;
    if (axis === 'x') part.rotation.z = Math.PI / 2;
    part.position.set(x, y, z);
    return part;
  }

  return { box, round };
}
