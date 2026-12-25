import * as THREE from 'three';
import { OsascoMapData } from '../types/map';
import { TextureFactory } from './TextureFactory';

export interface StreetPropsResult {
  group: THREE.Group;
  lampHeadMat: THREE.MeshStandardMaterial;
  lampPoolMat: THREE.MeshBasicMaterial;
  lampPositions: Array<{ x: number; z: number }>;
}

/**
 * Builds an arched, tapered curved palm frond geometry so palms look organic
 * instead of flat rectangular planks.
 */
function buildCurvedPalmFrondGeo(): THREE.BufferGeometry {
  const segs = 6;
  const len = 3.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const z = t * len;
    const y = Math.sin(t * Math.PI * 0.85) * 0.52 - t * t * 0.85;
    const halfW = (0.34 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.82) + 0.04) * (1 - t * 0.55);
    const vDrop = 0.08 * (1 - t * 0.6);

    // 3 vertices across: left edge, central spine (slightly higher for crisp V-fold), right edge
    positions.push(-halfW, y - vDrop, z);
    positions.push(0, y, z);
    positions.push(halfW, y - vDrop, z);

    uvs.push(0, t, 0.5, t, 1, t);

    if (i < segs) {
      const r0 = i * 3;
      const r1 = (i + 1) * 3;
      indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
      indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * Builds authentic Brazilian urban street details:
 * - Sculpted Imperial palm trees with curved arched fronds & coconut clusters
 * - Stylized Brazilian sidewalk shade trees & Ipê-amarelo / Ipê-rosa trees
 * - Concrete utility poles with cross-arms, transformers & sagging catenary wires
 * - Warm golden evening light pools under streetlamps (invisible by day, glowing at night!)
 * - Clean pedestrian globe lamps on Calçadão / Largo de Osasco
 * - Blue Brazilian corner street-name signs with real OSM names
 * - Osasco bus stops, newsstands & trash bins
 */
export function buildStreetProps(mapData: OsascoMapData, textures: TextureFactory): StreetPropsResult {
  const group = new THREE.Group();
  group.name = 'StreetProps';

  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Sculpted Imperial palm trees (curved fronds + coconuts)
  const palmPositions: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  const ipePositions: Array<{ x: number; z: number; scale: number; color: string }> = [];

  for (const r of mapData.roads) {
    const isAuto = /autonomistas/i.test(r.name) && r.type === 'primary';
    const isLargo = /largo de osasco/i.test(r.name);
    if (!isAuto && !isLargo && r.type !== 'secondary' && r.type !== 'residential') continue;

    const spacing = isAuto ? 26 : isLargo ? 18 : r.type === 'secondary' ? 42 : 68;
    const hw = r.width * 0.5;
    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 16) continue;
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      const nx = -dz;
      const nz = dx;

      for (let d = 10; d < len - 8; d += spacing) {
        const side = rand() > 0.5 ? 1 : -1;
        const offset = isAuto ? -(hw + 1.5) : side * (hw + 1.45);
        const px = ax + dx * d + nx * offset;
        const pz = az + dz * d + nz * offset;
        if (isAuto || isLargo || (r.type === 'secondary' && rand() < 0.65)) {
          if (palmPositions.length < 240) {
            palmPositions.push({ x: px, z: pz, scale: 0.85 + rand() * 0.42, rot: rand() * Math.PI * 2 });
          }
        } else if (ipePositions.length < 95) {
          const palette = ['#4d8b46', '#3f7d42', '#eab308', '#ec4899', '#5a944e'];
          ipePositions.push({ x: px, z: pz, scale: 0.82 + rand() * 0.4, color: palette[Math.floor(rand() * palette.length)] });
        }
      }
    }
  }

  // Scatter palms & lush Ipês inside real OSM parks/plazas
  for (const pk of mapData.parks) {
    if (pk.points.length < 3) continue;
    let cx = 0, cz = 0;
    for (const [px, pz] of pk.points) {
      cx += px;
      cz += pz;
    }
    cx /= pk.points.length;
    cz /= pk.points.length;
    if (pk.kind === 'park' && ipePositions.length < 130) {
      const palette = ['#4d8b46', '#eab308', '#f472b6', '#3f7d42'];
      ipePositions.push({ x: cx, z: cz, scale: 1.0 + rand() * 0.35, color: palette[Math.floor(rand() * palette.length)] });
    } else if (palmPositions.length < 270) {
      palmPositions.push({ x: cx, z: cz, scale: 0.95 + rand() * 0.35, rot: rand() * Math.PI * 2 });
    }
  }

  const dummy = new THREE.Object3D();

  if (palmPositions.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.3, 7.6, 8);
    trunkGeo.translate(0, 3.8, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#8f7d68', roughness: 0.92 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmPositions.length);
    trunks.castShadow = true;
    trunks.receiveShadow = true;

    const frondGeo = buildCurvedPalmFrondGeo();
    const frondMat = new THREE.MeshStandardMaterial({
      color: '#3f7d42',
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const frondsPerPalm = 8;
    const fronds = new THREE.InstancedMesh(frondGeo, frondMat, palmPositions.length * frondsPerPalm);
    fronds.castShadow = true;

    const cocoGeo = new THREE.SphereGeometry(0.16, 7, 6);
    const cocoMat = new THREE.MeshStandardMaterial({ color: '#5c4028', roughness: 0.85 });
    const cocos = new THREE.InstancedMesh(cocoGeo, cocoMat, palmPositions.length * 3);

    let fi = 0;
    let ci = 0;
    palmPositions.forEach((p, idx) => {
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      for (let k = 0; k < frondsPerPalm; k++) {
        const ang = p.rot + (k / frondsPerPalm) * Math.PI * 2;
        dummy.position.set(p.x, 7.45 * p.scale, p.z);
        dummy.rotation.set(-0.08 + (k % 2) * 0.24, ang, 0);
        dummy.scale.set(p.scale, p.scale, p.scale);
        dummy.updateMatrix();
        fronds.setMatrixAt(fi++, dummy.matrix);
      }

      for (let c = 0; c < 3; c++) {
        const ca = p.rot + (c / 3) * Math.PI * 2;
        dummy.position.set(p.x + Math.cos(ca) * 0.24 * p.scale, 7.12 * p.scale, p.z + Math.sin(ca) * 0.24 * p.scale);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(p.scale, p.scale, p.scale);
        dummy.updateMatrix();
        cocos.setMatrixAt(ci++, dummy.matrix);
      }
    });
    group.add(trunks, fronds, cocos);
  }

  // Stylized Brazilian shade trees & Ipê-amarelo / Ipê-rosa (multi-cluster organic crowns!)
  if (ipePositions.length > 0) {
    const tGeo = new THREE.CylinderGeometry(0.14, 0.26, 3.2, 7).translate(0, 1.6, 0);
    const tMat = new THREE.MeshStandardMaterial({ color: '#6b5340', roughness: 0.92 });
    const tMesh = new THREE.InstancedMesh(tGeo, tMat, ipePositions.length);
    tMesh.castShadow = true;

    const cGeo = new THREE.IcosahedronGeometry(1.45, 1);
    const cMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.78 });
    const lobes = 3;
    const cMesh = new THREE.InstancedMesh(cGeo, cMat, ipePositions.length * lobes);
    cMesh.castShadow = true;

    const col = new THREE.Color();
    let li = 0;
    ipePositions.forEach((p, idx) => {
      dummy.position.set(p.x, 0.08, p.z);
      dummy.rotation.set(0, idx * 0.9, 0);
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      tMesh.setMatrixAt(idx, dummy.matrix);

      col.set(p.color);
      const offsets: Array<[number, number, number, number]> = [
        [0, 3.9, 0, 1.05],
        [-0.85, 3.35, 0.45, 0.76],
        [0.85, 3.45, -0.4, 0.8],
      ];
      for (const [ox, oy, oz, sc] of offsets) {
        dummy.position.set(p.x + ox * p.scale, oy * p.scale, p.z + oz * p.scale);
        dummy.rotation.set(idx * 0.4, li * 1.1, 0);
        dummy.scale.set(p.scale * sc, p.scale * sc * 0.82, p.scale * sc);
        dummy.updateMatrix();
        cMesh.setMatrixAt(li, dummy.matrix);
        cMesh.setColorAt(li, col);
        li++;
      }
    });
    if (cMesh.instanceColor) cMesh.instanceColor.needsUpdate = true;
    group.add(tMesh, cMesh);
  }

  // Shared emissive lamp head + warm golden ground pool materials (controlled by main loop)
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: '#fef3c7',
    emissive: '#fde68a',
    emissiveIntensity: 0.25,
    roughness: 0.3,
  });
  const lampPoolMat = new THREE.MeshBasicMaterial({
    map: textures.lightPool,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lampPositions: Array<{ x: number; z: number }> = [];

  // 2. Concrete utility poles + cross-arms + transformers + sagging catenary wires
  interface UtilityPole {
    x: number;
    z: number;
    rotY: number;
    dirX: number;
    dirZ: number;
    hasTransformer: boolean;
  }

  const utilityPoles: UtilityPole[] = [];
  const wireVerts: number[] = [];

  const pushCatenaryWire = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    sag: number
  ) => {
    const segs = 6;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const sag0 = 4 * sag * t0 * (1 - t0);
      const sag1 = 4 * sag * t1 * (1 - t1);
      wireVerts.push(
        ax + (bx - ax) * t0, ay + (by - ay) * t0 - sag0, az + (bz - az) * t0,
        ax + (bx - ax) * t1, ay + (by - ay) * t1 - sag1, az + (bz - az) * t1
      );
    }
  };

  for (const r of mapData.roads) {
    if (utilityPoles.length >= 520) break;
    if (r.isPedestrian || r.type === 'service' || r.type.endsWith('_link')) continue;
    const sides = r.type === 'primary' ? [-1, 1] : [1];
    const spacing = r.type === 'primary' ? 30 : r.type === 'secondary' ? 31 : 34;
    const hw = r.width * 0.5;

    for (const side of sides) {
      let prevPole: UtilityPole | null = null;
      for (let i = 0; i < r.points.length - 1; i++) {
        const [ax, az] = r.points[i];
        const [bx, bz] = r.points[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 14) {
          prevPole = null;
          continue;
        }
        const dx = (bx - ax) / len;
        const dz = (bz - az) / len;
        const nx = -dz;
        const nz = dx;

        for (let d = 5; d < len - 3; d += spacing) {
          if (utilityPoles.length >= 520) break;
          const px = ax + dx * d + nx * side * (hw + 0.52);
          const pz = az + dz * d + nz * side * (hw + 0.52);
          const rotY = Math.atan2(-nx * side, -nz * side);
          const pole: UtilityPole = {
            x: px, z: pz, rotY,
            dirX: -nx * side, dirZ: -nz * side,
            hasTransformer: utilityPoles.length % 6 === 2,
          };
          utilityPoles.push(pole);
          lampPositions.push({ x: px + pole.dirX * 1.1, z: pz + pole.dirZ * 1.1 });

          if (prevPole) {
            const span = Math.hypot(pole.x - prevPole.x, pole.z - prevPole.z);
            if (span >= 12 && span <= 44) {
              const sag = 0.42 + (span / 44) * 0.32;
              const armSpan = 0.68;
              pushCatenaryWire(
                prevPole.x + prevPole.dirX * armSpan, 6.95, prevPole.z + prevPole.dirZ * armSpan,
                pole.x + pole.dirX * armSpan, 6.95, pole.z + pole.dirZ * armSpan, sag
              );
              pushCatenaryWire(
                prevPole.x - prevPole.dirX * armSpan, 6.95, prevPole.z - prevPole.dirZ * armSpan,
                pole.x - pole.dirX * armSpan, 6.95, pole.z - pole.dirZ * armSpan, sag * 0.94
              );
              pushCatenaryWire(prevPole.x, 5.85, prevPole.z, pole.x, 5.85, pole.z, sag * 1.18);
            }
          }
          prevPole = pole;
        }
      }
    }
  }

  if (utilityPoles.length > 0) {
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.88, metalness: 0.05 });
    const crossArmMat = new THREE.MeshStandardMaterial({ color: '#5c5346', roughness: 0.82 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.55, metalness: 0.45 });
    const transMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5, metalness: 0.55 });

    const poleGeo = new THREE.CylinderGeometry(0.11, 0.17, 7.6, 8).translate(0, 3.8, 0);
    const poles = new THREE.InstancedMesh(poleGeo, concreteMat, utilityPoles.length);
    poles.castShadow = true;

    const topArmGeo = new THREE.BoxGeometry(0.12, 0.14, 1.75).translate(0, 6.9, 0);
    const topArms = new THREE.InstancedMesh(topArmGeo, crossArmMat, utilityPoles.length);

    const lowArmGeo = new THREE.BoxGeometry(0.1, 0.1, 1.15).translate(0, 5.9, 0);
    const lowArms = new THREE.InstancedMesh(lowArmGeo, steelMat, utilityPoles.length);

    const lightArmGeo = new THREE.BoxGeometry(0.1, 0.09, 1.45).translate(0, 6.32, 0.68);
    const lightArms = new THREE.InstancedMesh(lightArmGeo, steelMat, utilityPoles.length);

    const headGeo = new THREE.BoxGeometry(0.28, 0.1, 0.52).translate(0, 6.26, 1.28);
    const heads = new THREE.InstancedMesh(headGeo, lampHeadMat, utilityPoles.length);

    const poolGeo = new THREE.PlaneGeometry(11.5, 11.5).rotateX(-Math.PI / 2);
    const pools = new THREE.InstancedMesh(poolGeo, lampPoolMat, utilityPoles.length);

    const transformerPoles = utilityPoles.filter((p) => p.hasTransformer);
    const transGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.88, 10).translate(0, 5.15, -0.34);
    const transformers = new THREE.InstancedMesh(transGeo, transMat, Math.max(1, transformerPoles.length));

    let ti = 0;
    utilityPoles.forEach((p, idx) => {
      dummy.position.set(p.x, 0.1, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);
      topArms.setMatrixAt(idx, dummy.matrix);
      lowArms.setMatrixAt(idx, dummy.matrix);
      lightArms.setMatrixAt(idx, dummy.matrix);
      heads.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x + p.dirX * 1.3, 0.06, p.z + p.dirZ * 1.3);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      pools.setMatrixAt(idx, dummy.matrix);

      if (p.hasTransformer && ti < transformerPoles.length) {
        dummy.position.set(p.x, 0.1, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.updateMatrix();
        transformers.setMatrixAt(ti++, dummy.matrix);
      }
    });
    group.add(poles, topArms, lowArms, lightArms, heads, pools);
    if (transformerPoles.length > 0) group.add(transformers);
  }

  if (wireVerts.length > 0) {
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
    const wireLines = new THREE.LineSegments(
      wireGeo,
      new THREE.LineBasicMaterial({ color: '#1c222b', transparent: true, opacity: 0.82 })
    );
    wireLines.frustumCulled = false;
    group.add(wireLines);
  }

  // 3. Clean pedestrian globe lamps on Calçadão & Largo de Osasco + warm evening light pools
  const pedLamps: Array<{ x: number; z: number; rotY: number }> = [];
  for (const r of mapData.roads) {
    if (!r.isPedestrian) continue;
    const hw = r.width * 0.5;
    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 16) continue;
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      const nx = -dz;
      const nz = dx;
      for (let d = 10; d < len - 6; d += 22) {
        if (pedLamps.length > 50) break;
        const side = Math.floor(d / 22) % 2 === 0 ? 1 : -1;
        const px = ax + dx * d + nx * side * (hw - 0.8);
        const pz = az + dz * d + nz * side * (hw - 0.8);
        pedLamps.push({ x: px, z: pz, rotY: Math.atan2(-nx * side, -nz * side) });
        lampPositions.push({ x: px, z: pz });
      }
    }
  }

  if (pedLamps.length > 0) {
    const pMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.55, metalness: 0.55 });
    const pPole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.065, 0.095, 5.1, 8).translate(0, 2.55, 0), pMat, pedLamps.length);
    const pHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 12, 10).translate(0, 5.2, 0), lampHeadMat, pedLamps.length);
    const pPools = new THREE.InstancedMesh(new THREE.PlaneGeometry(9.0, 9.0).rotateX(-Math.PI / 2), lampPoolMat, pedLamps.length);
    pedLamps.forEach((p, idx) => {
      dummy.position.set(p.x, 0.06, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pPole.setMatrixAt(idx, dummy.matrix);
      pHead.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(p.x, 0.08, p.z);
      dummy.updateMatrix();
      pPools.setMatrixAt(idx, dummy.matrix);
    });
    group.add(pPole, pHead, pPools);
  }

  // 4. Osasco bus stops ("pontos de ônibus")
  const busStopSpots: Array<{ x: number; z: number; rotY: number }> = [];
  for (const r of mapData.roads) {
    if (busStopSpots.length >= 18) break;
    if (!/autonomistas|jo[aã]o batista|primitiva vianco|hil[aá]rio/i.test(r.name) || r.isPedestrian) continue;
    const hw = r.width * 0.5;
    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 36) continue;
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      const nx = -dz;
      const nz = dx;
      const bxPos = mx + nx * (hw + 1.55);
      const bzPos = mz + nz * (hw + 1.55);
      if (busStopSpots.some((s) => Math.hypot(s.x - bxPos, s.z - bzPos) < 110)) continue;
      busStopSpots.push({ x: bxPos, z: bzPos, rotY: Math.atan2(-nx, -nz) });
      if (busStopSpots.length >= 18) break;
    }
  }

  if (busStopSpots.length > 0) {
    const frameMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.65 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.45, roughness: 0.15 });
    const benchMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.78 });
    const totemMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.4 });
    for (const s of busStopSpots) {
      const bs = new THREE.Group();
      bs.position.set(s.x, 0.12, s.z);
      bs.rotation.y = s.rotY;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 1.55), frameMat);
      roof.position.set(0, 2.55, 0);
      roof.castShadow = true;
      const backGlass = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.0, 0.06), glassMat);
      backGlass.position.set(0, 1.35, -0.68);
      for (const px of [-1.75, 1.75]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.55, 0.1), frameMat);
        leg.position.set(px, 1.27, -0.65);
        bs.add(leg);
      }
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.09, 0.46), benchMat);
      bench.position.set(0, 0.48, -0.35);
      const totem = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.45, 0.46), totemMat);
      totem.position.set(2.2, 1.22, 0.25);
      bs.add(roof, backGlass, bench, totem);
      group.add(bs);
    }
  }

  // 5. Newsstands ("bancas de jornal")
  const kioskSpots: Array<{ x: number; z: number; rotY: number }> = [];
  for (const r of mapData.roads) {
    if (kioskSpots.length >= 10) break;
    if (!r.isPedestrian && r.type !== 'secondary') continue;
    const hw = r.width * 0.5;
    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 30) continue;
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      const nx = -dz;
      const nz = dx;
      const kx = ax + dx * 16 + nx * (r.isPedestrian ? -(hw - 1.6) : -(hw + 1.4));
      const kz = az + dz * 16 + nz * (r.isPedestrian ? -(hw - 1.6) : -(hw + 1.4));
      if (kioskSpots.some((ex) => Math.hypot(ex.x - kx, ex.z - kz) < 95)) continue;
      kioskSpots.push({ x: kx, z: kz, rotY: Math.atan2(nx, nz) });
      if (kioskSpots.length >= 10) break;
    }
  }
  const kioskColors = ['#0f766e', '#1d4ed8', '#b45309', '#9f1239'];
  kioskSpots.forEach((k, idx) => {
    const g = new THREE.Group();
    g.position.set(k.x, 0.1, k.z);
    g.rotation.y = k.rotY;
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.35, 1.9), new THREE.MeshStandardMaterial({ color: '#f1ede4', roughness: 0.78 }));
    body.position.y = 1.18;
    body.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.28, 2.55), new THREE.MeshStandardMaterial({ color: kioskColors[idx % kioskColors.length], roughness: 0.52 }));
    roof.position.y = 2.45;
    roof.castShadow = true;
    const rack = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.95, 0.12), new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.7 }));
    rack.position.set(0, 1.05, 0.98);
    g.add(body, roof, rack);
    group.add(g);
  });

  // 6. Trash bins ("lixeiras urbanas")
  const binPositions: Array<{ x: number; z: number }> = [];
  for (const r of mapData.roads) {
    if (binPositions.length >= 90) break;
    if (!r.isPedestrian && r.type !== 'primary' && r.type !== 'secondary') continue;
    const hw = r.width * 0.5;
    const step = r.isPedestrian ? 18 : 48;
    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < step) continue;
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      const nx = -dz;
      const nz = dx;
      for (let d = 10; d < len - 8; d += step) {
        if (binPositions.length >= 90) break;
        const side = binPositions.length % 2 === 0 ? 1 : -1;
        const off = r.isPedestrian ? hw - 0.9 : hw + 0.85;
        binPositions.push({ x: ax + dx * d + nx * side * off, z: az + dz * d + nz * side * off });
      }
    }
  }
  if (binPositions.length > 0) {
    const binGeo = new THREE.CylinderGeometry(0.24, 0.2, 0.78, 10).translate(0, 0.39, 0);
    const binMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.58 });
    const bins = new THREE.InstancedMesh(binGeo, binMat, binPositions.length);
    binPositions.forEach((p, idx) => {
      dummy.position.set(p.x, 0.1, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bins.setMatrixAt(idx, dummy.matrix);
    });
    group.add(bins);
  }

  // 7. Blue Brazilian corner street-name signs
  const signPoleGeo = new THREE.CylinderGeometry(0.055, 0.065, 3.6, 8);
  const signPoleMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.65 });
  const plateGeo = new THREE.BoxGeometry(1.9, 0.48, 0.06);

  const chosenSigns: Array<{ x: number; z: number; streets: string[]; r: number }> = [];
  for (const inter of mapData.intersections) {
    if (!inter.hasCrosswalk || inter.streets.length === 0) continue;
    const named = inter.streets.filter((s) => s && s !== 'Rua Local' && s !== 'Via de Pedestres');
    if (named.length === 0) continue;
    if (chosenSigns.some((c) => Math.hypot(inter.x - c.x, inter.z - c.z) < 62)) continue;
    chosenSigns.push({ x: inter.x, z: inter.z, streets: named, r: inter.radius });
    if (chosenSigns.length >= 42) break;
  }

  const plateMatCache = new Map<string, THREE.MeshStandardMaterial>();
  for (const s of chosenSigns) {
    const px = s.x + s.r * 0.72 + 1.1;
    const pz = s.z + s.r * 0.72 + 1.1;
    const post = new THREE.Mesh(signPoleGeo, signPoleMat);
    post.position.set(px, 1.9, pz);
    group.add(post);

    s.streets.slice(0, 2).forEach((streetName, i) => {
      let mat = plateMatCache.get(streetName);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          map: textures.getStreetSignTexture(streetName),
          roughness: 0.42,
          metalness: 0.15,
        });
        plateMatCache.set(streetName, mat);
      }
      const plate = new THREE.Mesh(plateGeo, mat);
      plate.position.set(px, 3.45 - i * 0.54, pz);
      plate.rotation.y = i === 0 ? 0.25 : Math.PI / 2 + 0.25;
      group.add(plate);
    });
  }

  return { group, lampHeadMat, lampPoolMat, lampPositions };
}
