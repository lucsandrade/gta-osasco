import * as THREE from 'three';

/**
 * Normalizes a BufferGeometry to non-indexed with guaranteed position, normal, uv
 * (and optional vertex color) so mergeGeometries always succeeds cleanly.
 */
export function normalizeForMerge(
  raw: THREE.BufferGeometry,
  colorHex?: string
): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();

  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }

  const posCount = g.getAttribute('position').count;
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
  }

  // Strip extra mismatched attributes (like tangent, uv2, etc.)
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') {
      g.deleteAttribute(name);
    }
  }

  if (colorHex !== undefined) {
    const col = new THREE.Color(colorHex);
    const colors = new Float32Array(posCount * 3);
    for (let i = 0; i < posCount; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  } else if (g.getAttribute('color')) {
    g.deleteAttribute('color');
  }

  return g;
}

/**
 * Adds a flat horizontal quad ribbon segment from (ax, az) to (bx, bz) with given width & y.
 */
export function pushQuadSegment(
  positions: number[],
  normals: number[],
  uvs: number[],
  ax: number,
  az: number,
  bx: number,
  bz: number,
  y: number,
  halfWidth: number,
  uvScaleU = 0.2,
  uvScaleV = 0.2,
  vOffset = 0,
  normalOffset = 0
): void {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return;
  const nx = -dz / len;
  const nz = dx / len;

  const ox = nx * normalOffset;
  const oz = nz * normalOffset;

  const lax = ax + ox - nx * halfWidth;
  const laz = az + oz - nz * halfWidth;
  const rax = ax + ox + nx * halfWidth;
  const raz = az + oz + nz * halfWidth;

  const lbx = bx + ox - nx * halfWidth;
  const lbz = bz + oz - nz * halfWidth;
  const rbx = bx + ox + nx * halfWidth;
  const rbz = bz + oz + nz * halfWidth;

  const u0 = 0;
  const u1 = halfWidth * 2 * uvScaleU;
  const v0 = vOffset * uvScaleV;
  const v1 = (vOffset + len) * uvScaleV;

  // Counter-clockwise winding viewed from +Y (facing strictly upward: +Y normal)
  positions.push(
    lax, y, laz,
    rbx, y, rbz,
    lbx, y, lbz,

    lax, y, laz,
    rax, y, raz,
    rbx, y, rbz
  );
  for (let i = 0; i < 6; i++) normals.push(0, 1, 0);
  uvs.push(u0, v0, u1, v1, u0, v1, u0, v0, u1, v0, u1, v1);
}

/**
 * Adds a vertical wall strip along (ax,az) -> (bx,bz) from y0 to y1 (facing right normal).
 */
export function pushSideWall(
  positions: number[],
  normals: number[],
  uvs: number[],
  ax: number,
  az: number,
  bx: number,
  bz: number,
  y0: number,
  y1: number,
  nx: number,
  nz: number
): void {
  positions.push(
    ax, y0, az,
    bx, y0, bz,
    bx, y1, bz,

    ax, y0, az,
    bx, y1, bz,
    ax, y1, az
  );
  for (let i = 0; i < 6; i++) normals.push(nx, 0, nz);
  uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
}

export function buildGeometryFromArrays(
  positions: number[],
  normals: number[],
  uvs: number[]
): THREE.BufferGeometry | null {
  if (positions.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geom;
}
