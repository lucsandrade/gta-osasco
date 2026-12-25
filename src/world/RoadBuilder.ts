import * as THREE from 'three';
import { OsascoMapData } from '../types/map';
import { TextureFactory } from './TextureFactory';
import { buildGeometryFromArrays, pushQuadSegment, pushSideWall } from './GeometryUtils';

export function buildRoadsAndGround(mapData: OsascoMapData, textures: TextureFactory): THREE.Group {
  const group = new THREE.Group();
  group.name = 'RoadsAndGround';

  const { bounds } = mapData.meta;
  const worldW = bounds.maxX - bounds.minX + 600;
  const worldD = bounds.maxZ - bounds.minZ + 600;
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;

  // 1. Continuous clean urban concrete ground base (NO green grass voids inside Osasco commercial center!)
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
    color: '#88b174',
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
    // Scale UVs in world meters
    const uv = g.getAttribute('uv');
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * 0.08, pos.getZ(i) * 0.08);
    }
    const mesh = new THREE.Mesh(g, pk.kind === 'plaza' ? plazaMat : parkMat);
    mesh.position.y = pk.kind === 'plaza' ? 0.03 : 0.01;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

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
        // Calçadão / Largo de Osasco in Portuguese stone mosaic
        pushQuadSegment(calcPos, calcNorm, calcUv, ax, az, bx, bz, 0.06, hw + 1.8, 0.22, 0.22, vCursor);
      } else {
        // Asphalt deck
        const asphaltY = r.type === 'primary' ? 0.025 : r.type === 'secondary' ? 0.021 : 0.017;
        pushQuadSegment(asphaltPos, asphaltNorm, asphaltUv, ax, az, bx, bz, asphaltY, hw, 0.22, 0.18, vCursor);

        // Raised sidewalks on both sides (skip thin service alleys; trim ends so corners don't clip crosswalks)
        if (r.type !== 'service' && !r.type.endsWith('_link')) {
          const trim = segLen > 14 ? 5.4 : Math.min(1.4, segLen * 0.14);
          const sax = ax + dirX * trim;
          const saz = az + dirZ * trim;
          const sbx = bx - dirX * trim;
          const sbz = bz - dirZ * trim;
          for (const side of [-1, 1]) {
            const offset = side * (hw + SIDEWALK_EXTRA * 0.5);
            pushQuadSegment(
              swPos, swNorm, swUv,
              sax, saz, sbx, sbz,
              SIDEWALK_Y, SIDEWALK_EXTRA * 0.5,
              0.25, 0.25, vCursor + trim, offset
            );
            // Vertical curb face facing the road
            const cax = sax + nx * side * hw;
            const caz = saz + nz * side * hw;
            const cbx = sbx + nx * side * hw;
            const cbz = sbz + nz * side * hw;
            if (side === 1) {
              pushSideWall(curbPos, curbNorm, curbUv, cbx, cbz, cax, caz, 0.0, SIDEWALK_Y, -nx, -nz);
            } else {
              pushSideWall(curbPos, curbNorm, curbUv, cax, caz, cbx, cbz, 0.0, SIDEWALK_Y, nx, nz);
            }

            // Authentic Brazilian painted curb accents (yellow / blue strips on key avenues & central streets)
            if (isMajor && isNamedCentral) {
              pushQuadSegment(
                blueCurbPos, blueCurbNorm, blueCurbUv,
                sax, saz, sbx, sbz,
                SIDEWALK_Y + 0.008, 0.16,
                1, 1, 0, side * (hw + 0.16)
              );
            } else if (isMedium && isNamedCentral && i % 2 === 0) {
              pushQuadSegment(
                yellowCurbPos, yellowCurbNorm, yellowCurbUv,
                sax, saz, sbx, sbz,
                SIDEWALK_Y + 0.008, 0.16,
                1, 1, 0, side * (hw + 0.16)
              );
            }
          }
        }

        // Centerline / Lane markings
        if (segLen > 8 && r.type !== 'service') {
          if (!r.oneway && (isMajor || isMedium)) {
            if (isMajor) {
              // Double yellow divider on two-way major avenues
              pushQuadSegment(yellowLinePos, yellowLineNorm, yellowLineUv, ax, az, bx, bz, asphaltY + 0.015, 0.07, 1, 1, 0, -0.14);
              pushQuadSegment(yellowLinePos, yellowLineNorm, yellowLineUv, ax, az, bx, bz, asphaltY + 0.015, 0.07, 1, 1, 0, 0.14);
            } else {
              // Dashed white center divider
              for (let d = 2.0; d + 2.8 < segLen - 2.0; d += 6.0) {
                const p0x = ax + dirX * d;
                const p0z = az + dirZ * d;
                const p1x = ax + dirX * (d + 2.8);
                const p1z = az + dirZ * (d + 2.8);
                pushQuadSegment(whiteLinePos, whiteLineNorm, whiteLineUv, p0x, p0z, p1x, p1z, asphaltY + 0.015, 0.08, 1, 1);
              }
            }
          } else if (r.oneway && isMajor && hw >= 4.4) {
            // Dashed white lane line on multi-lane one-way avenues (e.g., Av. dos Autonomistas)
            for (let d = 2.0; d + 3.2 < segLen - 2.0; d += 7.0) {
              const p0x = ax + dirX * d;
              const p0z = az + dirZ * d;
              const p1x = ax + dirX * (d + 3.2);
              const p1z = az + dirZ * (d + 3.2);
              pushQuadSegment(whiteLinePos, whiteLineNorm, whiteLineUv, p0x, p0z, p1x, p1z, asphaltY + 0.015, 0.09, 1, 1);
            }
          }
        }
      }

      // Wide Brazilian crosswalks ("faixas de pedestre") near intersections of wider streets
      if (!r.isPedestrian && (isMajor || r.type === 'tertiary') && segLen > 18) {
        for (const endDist of [5.2, segLen - 5.2]) {
          const cx = ax + dirX * endDist;
          const cz = az + dirZ * endDist;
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
              0.042, 0.24, 1, 1, 0, lat
            );
          }
        }
      }

      vCursor += segLen;
    }
  }

  // Smooth intersection asphalt disc caps (eliminates seams at turns and junctions)
  const capSegs = 12;
  for (const inter of mapData.intersections) {
    if (!inter.hasCrosswalk) continue;
    const rad = inter.radius;
    const y = 0.028;
    for (let s = 0; s < capSegs; s++) {
      const a0 = (s / capSegs) * Math.PI * 2;
      const a1 = ((s + 1) / capSegs) * Math.PI * 2;
      asphaltPos.push(
        inter.x, y, inter.z,
        inter.x + Math.cos(a1) * rad, y, inter.z + Math.sin(a1) * rad,
        inter.x + Math.cos(a0) * rad, y, inter.z + Math.sin(a0) * rad
      );
      asphaltNorm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      asphaltUv.push(0.5, 0.5, 0.5 + Math.cos(a1) * 0.5, 0.5 + Math.sin(a1) * 0.5, 0.5 + Math.cos(a0) * 0.5, 0.5 + Math.sin(a0) * 0.5);
    }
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
    roughness: 0.88,
    metalness: 0.04,
  }));

  addMesh(calcPos, calcNorm, calcUv, new THREE.MeshStandardMaterial({
    map: textures.calcadao,
    roughness: 0.82,
    metalness: 0.02,
  }));

  addMesh(swPos, swNorm, swUv, new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    roughness: 0.86,
  }));

  addMesh(curbPos, curbNorm, curbUv, new THREE.MeshStandardMaterial({
    color: '#b7b0a4',
    roughness: 0.9,
  }));

  // Brazilian yellow & blue painted curb markings
  addMesh(yellowCurbPos, yellowCurbNorm, yellowCurbUv, new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughness: 0.72,
  }), true, false);

  addMesh(blueCurbPos, blueCurbNorm, blueCurbUv, new THREE.MeshStandardMaterial({
    color: '#1d4ed8',
    roughness: 0.74,
  }), true, false);

  // Crisp road lines & crosswalks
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

  // Railway meshes
  addMesh(ballastPos, ballastNorm, ballastUv, new THREE.MeshStandardMaterial({
    color: '#6b655e',
    roughness: 0.96,
  }));
  addMesh(railPos, railNorm, railUv, new THREE.MeshStandardMaterial({
    color: '#9aa3ad',
    roughness: 0.4,
    metalness: 0.82,
  }));
  addMesh(platPos, platNorm, platUv, new THREE.MeshStandardMaterial({
    color: '#d8d4cc',
    roughness: 0.8,
  }), true, true);

  return group;
}
