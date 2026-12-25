import * as THREE from 'three';
import { OsascoMapData } from '../types/map';
import { TextureFactory } from './TextureFactory';
import { buildGeometryFromArrays, pushQuadSegment, pushSideWall } from './GeometryUtils';

interface AsphaltSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
  roadId: number;
}

function pointToSegDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  let t = ((px - ax) * vx + (pz - az) * vz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

function pushDisc(
  pos: number[],
  norm: number[],
  uv: number[],
  cx: number,
  cz: number,
  y: number,
  radius: number,
  segs = 14
): void {
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI * 2;
    const a1 = ((s + 1) / segs) * Math.PI * 2;
    pos.push(
      cx, y, cz,
      cx + Math.cos(a1) * radius, y, cz + Math.sin(a1) * radius,
      cx + Math.cos(a0) * radius, y, cz + Math.sin(a0) * radius
    );
    norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uv.push(
      0.5, 0.5,
      0.5 + Math.cos(a1) * 0.45, 0.5 + Math.sin(a1) * 0.45,
      0.5 + Math.cos(a0) * 0.45, 0.5 + Math.sin(a0) * 0.45
    );
  }
}

export function buildRoadsAndGround(mapData: OsascoMapData, textures: TextureFactory): THREE.Group {
  const group = new THREE.Group();
  group.name = 'RoadsAndGround';

  const { bounds } = mapData.meta;
  const worldW = bounds.maxX - bounds.minX + 600;
  const worldD = bounds.maxZ - bounds.minZ + 600;
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;

  // 1. Continuous clean urban concrete ground base (NO green grass voids inside Osasco commercial center)
  const baseGeo = new THREE.PlaneGeometry(worldW, worldD);
  baseGeo.rotateX(-Math.PI / 2);
  const baseMat = new THREE.MeshStandardMaterial({
    map: textures.urbanGround,
    color: '#d4cec3',
    roughness: 0.94,
    metalness: 0.0,
  });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.set(centerX, -0.05, centerZ);
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // 2. Real OSM parks & plazas
  const parkMat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    color: '#82ac6e',
    roughness: 0.95,
  });
  const plazaMat = new THREE.MeshStandardMaterial({
    map: textures.calcadao,
    color: '#eae1d2',
    roughness: 0.88,
  });

  for (const pk of mapData.parks) {
    if (pk.points.length < 3) continue;
    const shape = new THREE.Shape();
    pk.points.forEach(([x, z], idx) => {
      if (idx === 0) shape.moveTo(x, -z);
      else shape.lineTo(x, -z);
    });
    shape.closePath();
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    const uv = g.getAttribute('uv');
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * 0.08, pos.getZ(i) * 0.08);
    }
    const mesh = new THREE.Mesh(g, pk.kind === 'plaza' ? plazaMat : parkMat);
    mesh.position.y = pk.kind === 'plaza' ? 0.032 : 0.01;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // 3. Fast spatial hash of ALL drivable asphalt corridors to clip sidewalks cleanly at junctions
  const cellSize = 20;
  const asphaltGrid = new Map<string, AsphaltSeg[]>();
  for (const r of mapData.roads) {
    if (r.isPedestrian) continue;
    const hw = r.width * 0.5;
    const pad = hw + 2.0;
    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      const seg: AsphaltSeg = { ax, az, bx, bz, halfWidth: hw, roadId: r.id };
      const x0 = Math.floor((Math.min(ax, bx) - pad) / cellSize);
      const x1 = Math.floor((Math.max(ax, bx) + pad) / cellSize);
      const z0 = Math.floor((Math.min(az, bz) - pad) / cellSize);
      const z1 = Math.floor((Math.max(az, bz) + pad) / cellSize);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iz = z0; iz <= z1; iz++) {
          const key = `${ix},${iz}`;
          let arr = asphaltGrid.get(key);
          if (!arr) {
            arr = [];
            asphaltGrid.set(key, arr);
          }
          arr.push(seg);
        }
      }
    }
  }

  const hitsOtherRoad = (px: number, pz: number, ownRoadId: number, extraMargin: number): boolean => {
    const ix = Math.floor(px / cellSize);
    const iz = Math.floor(pz / cellSize);
    const bucket = asphaltGrid.get(`${ix},${iz}`);
    if (!bucket) return false;
    for (let k = 0; k < bucket.length; k++) {
      const seg = bucket[k];
      if (seg.roadId === ownRoadId) continue;
      const limit = seg.halfWidth + extraMargin;
      if (pointToSegDistSq(px, pz, seg.ax, seg.az, seg.bx, seg.bz) < limit * limit) {
        return true;
      }
    }
    return false;
  };

  // Geometry accumulators
  const asphaltPos: number[] = [], asphaltNorm: number[] = [], asphaltUv: number[] = [];
  const calcPos: number[] = [], calcNorm: number[] = [], calcUv: number[] = [];
  const swPos: number[] = [], swNorm: number[] = [], swUv: number[] = [];
  const curbPos: number[] = [], curbNorm: number[] = [], curbUv: number[] = [];
  const yellowCurbPos: number[] = [], yellowCurbNorm: number[] = [], yellowCurbUv: number[] = [];
  const blueCurbPos: number[] = [], blueCurbNorm: number[] = [], blueCurbUv: number[] = [];
  const whiteLinePos: number[] = [], whiteLineNorm: number[] = [], whiteLineUv: number[] = [];
  const yellowLinePos: number[] = [], yellowLineNorm: number[] = [], yellowLineUv: number[] = [];
  const cwPos: number[] = [], cwNorm: number[] = [], cwUv: number[] = [];

  const SIDEWALK_EXTRA = 2.6;
  const SIDEWALK_Y = 0.13;

  for (const r of mapData.roads) {
    const hw = r.width * 0.5;
    const isMajor = r.type === 'primary' || r.type === 'trunk' || r.type === 'secondary';
    const isMedium = r.type === 'tertiary' || r.type === 'residential';
    const isNamedCentral = /autonomistas|ant[oô]nio\s+ag[uú]|largo de osasco|primitiva|jo[aã]o batista/i.test(r.name);
    const asphaltY = r.type === 'primary' ? 0.026 : r.type === 'secondary' ? 0.023 : r.type === 'tertiary' ? 0.02 : 0.018;

    let vCursor = 0;
    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.2) continue;
      const dirX = dx / segLen;
      const dirZ = dz / segLen;
      const nx = -dirZ;
      const nz = dirX;

      if (r.isPedestrian) {
        // Calçadão / Largo de Osasco in Portuguese stone mosaic + seamless bend discs
        pushQuadSegment(calcPos, calcNorm, calcUv, ax, az, bx, bz, 0.06, hw + 1.8, 0.2, 0.2, vCursor);
        pushDisc(calcPos, calcNorm, calcUv, ax, az, 0.059, hw + 1.8, 12);
        if (i === r.points.length - 2) {
          pushDisc(calcPos, calcNorm, calcUv, bx, bz, 0.059, hw + 1.8, 12);
        }
      } else {
        // Asphalt deck + seamless round join discs at EVERY vertex (seals bends & T-junctions!)
        pushQuadSegment(asphaltPos, asphaltNorm, asphaltUv, ax, az, bx, bz, asphaltY, hw, 0.22, 0.18, vCursor);
        pushDisc(asphaltPos, asphaltNorm, asphaltUv, ax, az, asphaltY - 0.001, hw * 1.01, 12);
        if (i === r.points.length - 2) {
          pushDisc(asphaltPos, asphaltNorm, asphaltUv, bx, bz, asphaltY - 0.001, hw * 1.01, 12);
        }

        // Raised sidewalks subdivided & spatially clipped against crossing roads (zero asphalt notches!)
        if (r.type !== 'service' && !r.type.endsWith('_link')) {
          const trim = segLen > 14 ? Math.min(5.8, hw * 0.9 + 1.6) : 0;
          const usableLen = segLen - trim * 2;
          if (usableLen > 2.0) {
            const steps = Math.max(1, Math.ceil(usableLen / 6.5));
            const subLen = usableLen / steps;

            for (const side of [-1, 1]) {
              const offset = side * (hw + SIDEWALK_EXTRA * 0.5);
              for (let s = 0; s < steps; s++) {
                const d0 = trim + s * subLen;
                const d1 = d0 + subLen;
                const sax = ax + dirX * d0;
                const saz = az + dirZ * d0;
                const sbx = ax + dirX * d1;
                const sbz = az + dirZ * d1;
                const midX = (sax + sbx) * 0.5 + nx * side * (hw + 0.8);
                const midZ = (saz + sbz) * 0.5 + nz * side * (hw + 0.8);
                if (hitsOtherRoad(midX, midZ, r.id, 1.35)) continue;

                pushQuadSegment(
                  swPos, swNorm, swUv,
                  sax, saz, sbx, sbz,
                  SIDEWALK_Y, SIDEWALK_EXTRA * 0.5,
                  0.25, 0.25, vCursor + d0, offset
                );
                const cax = sax + nx * side * hw;
                const caz = saz + nz * side * hw;
                const cbx = sbx + nx * side * hw;
                const cbz = sbz + nz * side * hw;
                if (side === 1) {
                  pushSideWall(curbPos, curbNorm, curbUv, cbx, cbz, cax, caz, 0.0, SIDEWALK_Y, -nx, -nz);
                } else {
                  pushSideWall(curbPos, curbNorm, curbUv, cax, caz, cbx, cbz, 0.0, SIDEWALK_Y, nx, nz);
                }

                if (isMajor && isNamedCentral) {
                  pushQuadSegment(
                    blueCurbPos, blueCurbNorm, blueCurbUv,
                    sax, saz, sbx, sbz,
                    SIDEWALK_Y + 0.008, 0.16,
                    1, 1, 0, side * (hw + 0.16)
                  );
                } else if (isMedium && isNamedCentral && (i + s) % 2 === 0) {
                  pushQuadSegment(
                    yellowCurbPos, yellowCurbNorm, yellowCurbUv,
                    sax, saz, sbx, sbz,
                    SIDEWALK_Y + 0.008, 0.16,
                    1, 1, 0, side * (hw + 0.16)
                  );
                }
              }
            }
          }
        }

        // Centerline / Lane markings
        if (segLen > 8 && r.type !== 'service') {
          if (!r.oneway && (isMajor || isMedium)) {
            if (isMajor) {
              pushQuadSegment(yellowLinePos, yellowLineNorm, yellowLineUv, ax, az, bx, bz, asphaltY + 0.015, 0.07, 1, 1, 0, -0.14);
              pushQuadSegment(yellowLinePos, yellowLineNorm, yellowLineUv, ax, az, bx, bz, asphaltY + 0.015, 0.07, 1, 1, 0, 0.14);
            } else {
              for (let d = 3.5; d + 2.8 < segLen - 3.5; d += 6.0) {
                const p0x = ax + dirX * d;
                const p0z = az + dirZ * d;
                const p1x = ax + dirX * (d + 2.8);
                const p1z = az + dirZ * (d + 2.8);
                pushQuadSegment(whiteLinePos, whiteLineNorm, whiteLineUv, p0x, p0z, p1x, p1z, asphaltY + 0.015, 0.08, 1, 1);
              }
            }
          } else if (r.oneway && isMajor && hw >= 4.4) {
            for (let d = 3.5; d + 3.2 < segLen - 3.5; d += 7.0) {
              const p0x = ax + dirX * d;
              const p0z = az + dirZ * d;
              const p1x = ax + dirX * (d + 3.2);
              const p1z = az + dirZ * (d + 3.2);
              pushQuadSegment(whiteLinePos, whiteLineNorm, whiteLineUv, p0x, p0z, p1x, p1z, asphaltY + 0.015, 0.09, 1, 1);
            }
          }
        }
      }

      // Wide Brazilian crosswalks cleanly outside intersection discs
      if (!r.isPedestrian && (isMajor || r.type === 'tertiary')) {
        const endDist = Math.max(5.8, hw + 2.2);
        if (segLen > endDist * 2 + 4) {
          for (const dPos of [endDist, segLen - endDist]) {
            const cx = ax + dirX * dPos;
            const cz = az + dirZ * dPos;
            if (hitsOtherRoad(cx, cz, r.id, -0.4)) continue;
            const stripeCount = Math.max(4, Math.floor((r.width - 1.2) / 1.0));
            const span = (stripeCount - 1) * 1.0;
            for (let s = 0; s < stripeCount; s++) {
              const lat = -span * 0.5 + s * 1.0;
              const s0x = cx - dirX * 1.45;
              const s0z = cz - dirZ * 1.45;
              const s1x = cx + dirX * 1.45;
              const s1z = cz + dirZ * 1.45;
              pushQuadSegment(
                cwPos, cwNorm, cwUv,
                s0x, s0z, s1x, s1z,
                0.044, 0.24, 1, 1, 0, lat
              );
            }
          }
        }
      }

      vCursor += segLen;
    }
  }

  // Smooth intersection asphalt disc caps at ALL multi-road junctions
  for (const inter of mapData.intersections) {
    if (inter.streets.length === 0 && !inter.hasCrosswalk) continue;
    pushDisc(asphaltPos, asphaltNorm, asphaltUv, inter.x, inter.z, 0.029, inter.radius * 1.04, 14);
  }

  // CPTM Railway ballast & twin steel rails
  const ballastPos: number[] = [], ballastNorm: number[] = [], ballastUv: number[] = [];
  const railPos: number[] = [], railNorm: number[] = [], railUv: number[] = [];
  const platPos: number[] = [], platNorm: number[] = [], platUv: number[] = [];

  for (const rw of mapData.railways) {
    for (let i = 0; i < rw.points.length - 1; i++) {
      const [ax, az] = rw.points[i];
      const [bx, bz] = rw.points[i + 1];
      if (rw.type === 'rail') {
        pushQuadSegment(ballastPos, ballastNorm, ballastUv, ax, az, bx, bz, 0.04, 2.2, 0.3, 0.3);
        pushQuadSegment(railPos, railNorm, railUv, ax, az, bx, bz, 0.14, 0.08, 1, 1, 0, -0.8);
        pushQuadSegment(railPos, railNorm, railUv, ax, az, bx, bz, 0.14, 0.08, 1, 1, 0, 0.8);
      } else {
        pushQuadSegment(platPos, platNorm, platUv, ax, az, bx, bz, 0.95, 2.2, 0.2, 0.2);
      }
    }
  }

  const addMesh = (
    p: number[],
    n: number[],
    u: number[],
    mat: THREE.Material,
    receiveShadow = true,
    castShadow = false
  ) => {
    const geom = buildGeometryFromArrays(p, n, u);
    if (!geom) return;
    const mesh = new THREE.Mesh(geom, mat);
    mesh.receiveShadow = receiveShadow;
    mesh.castShadow = castShadow;
    group.add(mesh);
  };

  addMesh(asphaltPos, asphaltNorm, asphaltUv, new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    roughness: 0.86,
    metalness: 0.05,
  }));

  addMesh(calcPos, calcNorm, calcUv, new THREE.MeshStandardMaterial({
    map: textures.calcadao,
    roughness: 0.8,
    metalness: 0.02,
  }));

  addMesh(swPos, swNorm, swUv, new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    roughness: 0.84,
  }));

  addMesh(curbPos, curbNorm, curbUv, new THREE.MeshStandardMaterial({
    color: '#b7b0a4',
    roughness: 0.9,
  }));

  addMesh(yellowCurbPos, yellowCurbNorm, yellowCurbUv, new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughness: 0.72,
  }), true, false);

  addMesh(blueCurbPos, blueCurbNorm, blueCurbUv, new THREE.MeshStandardMaterial({
    color: '#1d4ed8',
    roughness: 0.74,
  }), true, false);

  const whitePaintMat = new THREE.MeshStandardMaterial({
    color: '#f4f6f8',
    roughness: 0.7,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  addMesh(whiteLinePos, whiteLineNorm, whiteLineUv, whitePaintMat, true, false);
  addMesh(cwPos, cwNorm, cwUv, whitePaintMat, true, false);

  addMesh(yellowLinePos, yellowLineNorm, yellowLineUv, new THREE.MeshStandardMaterial({
    color: '#f0b429',
    roughness: 0.68,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  }), true, false);

  addMesh(ballastPos, ballastNorm, ballastUv, new THREE.MeshStandardMaterial({
    color: '#6b655e',
    roughness: 0.96,
  }));
  addMesh(railPos, railNorm, railUv, new THREE.MeshStandardMaterial({
    color: '#9aa3ad',
    roughness: 0.35,
    metalness: 0.85,
  }));
  addMesh(platPos, platNorm, platUv, new THREE.MeshStandardMaterial({
    color: '#d8d4cc',
    roughness: 0.8,
  }), true, true);

  return group;
}
