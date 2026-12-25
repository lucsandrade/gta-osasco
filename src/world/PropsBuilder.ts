import * as THREE from 'three';
import { OsascoMapData } from '../types/map';
import { TextureFactory } from './TextureFactory';

export interface StreetPropsResult {
  group: THREE.Group;
  lampHeadMat: THREE.MeshStandardMaterial;
}

/**
 * Builds authentic Brazilian urban street details:
 * - Imperial palm trees (Av. dos Autonomistas, Largo de Osasco, parks & plazas)
 * - Concrete utility poles ("postes de concreto") with cross-arms, transformers
 *   and real sagging catenary overhead electrical wires (1 LineSegments draw call!)
 * - Clean pedestrian lamp posts on Calçadão / Largo de Osasco (no wire clutter overhead)
 * - Blue Brazilian corner street-name signs ("placas azuis de esquina") with real OSM names
 * - Street furniture: Osasco bus stops ("pontos de ônibus"), newsstands ("bancas"), trash bins
 */
export function buildStreetProps(mapData: OsascoMapData, textures: TextureFactory): StreetPropsResult {
  const group = new THREE.Group();
  group.name = 'StreetProps';

  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Imperial palm trees
  const palmPositions: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  for (const r of mapData.roads) {
    const isAuto = /autonomistas/i.test(r.name) && r.type === 'primary';
    const isLargo = /largo de osasco/i.test(r.name);
    if (!isAuto && !isLargo && r.type !== 'secondary') continue;

    const spacing = isAuto ? 26 : isLargo ? 18 : 42;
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
        if (palmPositions.length > 260) break;
        const side = rand() > 0.5 ? 1 : -1;
        const offset = isAuto ? -(hw + 1.5) : side * (hw + 1.4);
        palmPositions.push({
          x: ax + dx * d + nx * offset,
          z: az + dz * d + nz * offset,
          scale: 0.85 + rand() * 0.42,
          rot: rand() * Math.PI * 2,
        });
      }
    }
  }

  for (const pk of mapData.parks) {
    if (pk.kind !== 'park' || pk.points.length < 3 || palmPositions.length > 320) continue;
    let cx = 0, cz = 0;
    for (const [px, pz] of pk.points) {
      cx += px;
      cz += pz;
    }
    cx /= pk.points.length;
    cz /= pk.points.length;
    palmPositions.push({ x: cx, z: cz, scale: 0.95 + rand() * 0.35, rot: rand() * Math.PI * 2 });
  }

  if (palmPositions.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.32, 7.6, 7);
    trunkGeo.translate(0, 3.8, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#8f7e6a', roughness: 0.92 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmPositions.length);
    trunks.castShadow = true;
    trunks.receiveShadow = true;

    const frondGeo = new THREE.BoxGeometry(0.42, 0.08, 3.2);
    frondGeo.translate(0, 0, 1.55);
    const frondMat = new THREE.MeshStandardMaterial({ color: '#3f7d42', roughness: 0.78 });
    const frondsPerPalm = 6;
    const fronds = new THREE.InstancedMesh(frondGeo, frondMat, palmPositions.length * frondsPerPalm);
    fronds.castShadow = true;

    const dummy = new THREE.Object3D();
    let fi = 0;
    palmPositions.forEach((p, idx) => {
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      for (let k = 0; k < frondsPerPalm; k++) {
        const ang = p.rot + (k / frondsPerPalm) * Math.PI * 2;
        dummy.position.set(p.x, 7.45 * p.scale, p.z);
        dummy.rotation.set(0.32 + (k % 2) * 0.14, ang, 0);
        dummy.scale.set(p.scale, p.scale, p.scale);
        dummy.updateMatrix();
        fronds.setMatrixAt(fi++, dummy.matrix);
      }
    });
    group.add(trunks, fronds);
  }

  // Shared emissive lamp head material (brightened at dusk/night by main loop)
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: '#fef3c7',
    emissive: '#fde68a',
    emissiveIntensity: 0.28,
    roughness: 0.3,
  });

  // 2. Concrete utility poles ("postes de concreto") + suspended catenary electrical wires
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
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    sag: number
  ) => {
    const segs = 6;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const sag0 = 4 * sag * t0 * (1 - t0);
      const sag1 = 4 * sag * t1 * (1 - t1);
      wireVerts.push(
        ax + (bx - ax) * t0,
        ay + (by - ay) * t0 - sag0,
        az + (bz - az) * t0,
        ax + (bx - ax) * t1,
        ay + (by - ay) * t1 - sag1,
        az + (bz - az) * t1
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
          // Cross-arm faces across the street toward road center
          const rotY = Math.atan2(-nx * side, -nz * side);
          const pole: UtilityPole = {
            x: px,
            z: pz,
            rotY,
            dirX: -nx * side,
            dirZ: -nz * side,
            hasTransformer: utilityPoles.length % 6 === 2,
          };
          utilityPoles.push(pole);

          if (prevPole) {
            const span = Math.hypot(pole.x - prevPole.x, pole.z - prevPole.z);
            if (span >= 12 && span <= 44) {
              // Upper power cross-arm left & right insulators + lower telecom cable
              const sag = 0.42 + (span / 44) * 0.32;
              const armSpan = 0.68;
              pushCatenaryWire(
                prevPole.x + prevPole.dirX * armSpan,
                6.95,
                prevPole.z + prevPole.dirZ * armSpan,
                pole.x + pole.dirX * armSpan,
                6.95,
                pole.z + pole.dirZ * armSpan,
                sag
              );
              pushCatenaryWire(
                prevPole.x - prevPole.dirX * armSpan,
                6.95,
                prevPole.z - prevPole.dirZ * armSpan,
                pole.x - pole.dirX * armSpan,
                6.95,
                pole.z - pole.dirZ * armSpan,
                sag * 0.94
              );
              pushCatenaryWire(
                prevPole.x,
                5.85,
                prevPole.z,
                pole.x,
                5.85,
                pole.z,
                sag * 1.18
              );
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

    const poleGeo = new THREE.CylinderGeometry(0.11, 0.17, 7.6, 6);
    poleGeo.translate(0, 3.8, 0);
    const poles = new THREE.InstancedMesh(poleGeo, concreteMat, utilityPoles.length);
    poles.castShadow = true;

    const topArmGeo = new THREE.BoxGeometry(0.12, 0.14, 1.75);
    topArmGeo.translate(0, 6.9, 0);
    const topArms = new THREE.InstancedMesh(topArmGeo, crossArmMat, utilityPoles.length);

    const lowArmGeo = new THREE.BoxGeometry(0.1, 0.1, 1.15);
    lowArmGeo.translate(0, 5.9, 0);
    const lowArms = new THREE.InstancedMesh(lowArmGeo, steelMat, utilityPoles.length);

    const lightArmGeo = new THREE.BoxGeometry(0.1, 0.09, 1.45);
    lightArmGeo.translate(0, 6.32, 0.68);
    const lightArms = new THREE.InstancedMesh(lightArmGeo, steelMat, utilityPoles.length);

    const headGeo = new THREE.BoxGeometry(0.28, 0.1, 0.52);
    headGeo.translate(0, 6.26, 1.28);
    const heads = new THREE.InstancedMesh(headGeo, lampHeadMat, utilityPoles.length);

    const transformerPoles = utilityPoles.filter((p) => p.hasTransformer);
    const transGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.88, 8);
    transGeo.translate(0, 5.15, -0.34);
    const transformers = new THREE.InstancedMesh(transGeo, transMat, Math.max(1, transformerPoles.length));

    const dummy = new THREE.Object3D();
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
      if (p.hasTransformer && ti < transformerPoles.length) {
        transformers.setMatrixAt(ti++, dummy.matrix);
      }
    });
    group.add(poles, topArms, lowArms, lightArms, heads);
    if (transformerPoles.length > 0) group.add(transformers);
  }

  // Single draw call for ALL sagging overhead electrical wires!
  if (wireVerts.length > 0) {
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
    const wireMat = new THREE.LineBasicMaterial({
      color: '#1c222b',
      transparent: true,
      opacity: 0.82,
    });
    const wireLines = new THREE.LineSegments(wireGeo, wireMat);
    wireLines.frustumCulled = false;
    group.add(wireLines);
  }

  // 3. Clean pedestrian lamp posts on Calçadão & Largo de Osasco (no overhead cables)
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
        pedLamps.push({
          x: ax + dx * d + nx * side * (hw - 0.8),
          z: az + dz * d + nz * side * (hw - 0.8),
          rotY: Math.atan2(-nx * side, -nz * side),
        });
      }
    }
  }

  if (pedLamps.length > 0) {
    const pMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.55, metalness: 0.5 });
    const pPole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.065, 0.09, 5.1, 6).translate(0, 2.55, 0), pMat, pedLamps.length);
    const pHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 10, 8).translate(0, 5.2, 0), lampHeadMat, pedLamps.length);
    const dummy = new THREE.Object3D();
    pedLamps.forEach((p, idx) => {
      dummy.position.set(p.x, 0.06, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pPole.setMatrixAt(idx, dummy.matrix);
      pHead.setMatrixAt(idx, dummy.matrix);
    });
    group.add(pPole, pHead);
  }

  // 4. Brazilian street furniture: Osasco bus stops ("pontos de ônibus")
  const busStopSpots: Array<{ x: number; z: number; rotY: number }> = [];
  for (const r of mapData.roads) {
    if (busStopSpots.length >= 18) break;
    if (!/autonomistas|jo[aã]o batista|primitiva vianco|hil[aá]rio/i.test(r.name)) continue;
    if (r.isPedestrian) continue;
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
      let tooClose = false;
      for (const s of busStopSpots) {
        if (Math.hypot(s.x - bxPos, s.z - bzPos) < 110) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      busStopSpots.push({ x: bxPos, z: bzPos, rotY: Math.atan2(-nx, -nz) });
      if (busStopSpots.length >= 18) break;
    }
  }

  if (busStopSpots.length > 0) {
    const frameMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5, metalness: 0.6 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.45, roughness: 0.2 });
    const benchMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.78 });
    const totemMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.45 });

    for (const s of busStopSpots) {
      const bs = new THREE.Group();
      bs.position.set(s.x, 0.12, s.z);
      bs.rotation.y = s.rotY;

      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 1.55), frameMat);
      roof.position.set(0, 2.55, 0);
      roof.castShadow = true;
      bs.add(roof);

      const backGlass = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.0, 0.06), glassMat);
      backGlass.position.set(0, 1.35, -0.68);
      bs.add(backGlass);

      for (const px of [-1.75, 1.75]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.55, 0.1), frameMat);
        leg.position.set(px, 1.27, -0.65);
        bs.add(leg);
      }

      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.09, 0.46), benchMat);
      bench.position.set(0, 0.48, -0.35);
      bs.add(bench);

      const totem = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.45, 0.46), totemMat);
      totem.position.set(2.2, 1.22, 0.25);
      bs.add(totem);

      group.add(bs);
    }
  }

  // 5. Newsstands ("bancas de jornal") near Largo de Osasco & main hubs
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
      let tooClose = false;
      for (const ex of kioskSpots) {
        if (Math.hypot(ex.x - kx, ex.z - kz) < 95) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      kioskSpots.push({ x: kx, z: kz, rotY: Math.atan2(nx, nz) });
      if (kioskSpots.length >= 10) break;
    }
  }

  const kioskColors = ['#0f766e', '#1d4ed8', '#b45309', '#9f1239'];
  kioskSpots.forEach((k, idx) => {
    const g = new THREE.Group();
    g.position.set(k.x, 0.1, k.z);
    g.rotation.y = k.rotY;

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 2.35, 1.9),
      new THREE.MeshStandardMaterial({ color: '#f1ede4', roughness: 0.78 })
    );
    body.position.y = 1.18;
    body.castShadow = true;
    g.add(body);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(3.35, 0.28, 2.55),
      new THREE.MeshStandardMaterial({ color: kioskColors[idx % kioskColors.length], roughness: 0.55 })
    );
    roof.position.y = 2.45;
    roof.castShadow = true;
    g.add(roof);

    const rack = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.95, 0.12),
      new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.7 })
    );
    rack.position.set(0, 1.05, 0.98);
    g.add(rack);

    group.add(g);
  });

  // 6. Trash bins ("lixeiras urbanas") along Calçadão, Largo & avenues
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
        const side = (binPositions.length % 2 === 0) ? 1 : -1;
        const off = r.isPedestrian ? (hw - 0.9) : (hw + 0.85);
        binPositions.push({
          x: ax + dx * d + nx * side * off,
          z: az + dz * d + nz * side * off,
        });
      }
    }
  }

  if (binPositions.length > 0) {
    const binGeo = new THREE.CylinderGeometry(0.24, 0.2, 0.78, 8);
    binGeo.translate(0, 0.39, 0);
    const binMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.58 });
    const bins = new THREE.InstancedMesh(binGeo, binMat, binPositions.length);
    const dummy = new THREE.Object3D();
    binPositions.forEach((p, idx) => {
      dummy.position.set(p.x, 0.1, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bins.setMatrixAt(idx, dummy.matrix);
    });
    group.add(bins);
  }

  // 7. Blue Brazilian corner street-name signs ("placas azuis de esquina")
  const signPoleGeo = new THREE.CylinderGeometry(0.055, 0.065, 3.6, 6);
  const signPoleMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.6 });
  const plateGeo = new THREE.BoxGeometry(1.9, 0.48, 0.06);

  const chosenSigns: Array<{ x: number; z: number; streets: string[]; r: number }> = [];
  for (const inter of mapData.intersections) {
    if (!inter.hasCrosswalk || inter.streets.length === 0) continue;
    const named = inter.streets.filter((s) => s && s !== 'Rua Local' && s !== 'Via de Pedestres');
    if (named.length === 0) continue;
    let tooClose = false;
    for (const c of chosenSigns) {
      if (Math.hypot(inter.x - c.x, inter.z - c.z) < 62) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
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
          roughness: 0.45,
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

  return { group, lampHeadMat };
}
