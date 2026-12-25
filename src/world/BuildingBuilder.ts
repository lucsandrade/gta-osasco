import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BuildingStyle, OsascoMapData } from '../types/map';
import { TextureFactory } from './TextureFactory';
import { DayNightSystem } from './DayNightSystem';
import { normalizeForMerge } from './GeometryUtils';

export function buildBuildings(
  mapData: OsascoMapData,
  textures: TextureFactory,
  dayNight: DayNightSystem
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Buildings';

  const wallBuckets: Record<BuildingStyle, THREE.BufferGeometry[]> = {
    commercial: [],
    residential: [],
    tower: [],
    civic: [],
    mall: [],
  };
  const roofGeos: THREE.BufferGeometry[] = [];
  const awningGeos: THREE.BufferGeometry[] = [];

  // Shared materials
  const matCommercial = new THREE.MeshStandardMaterial({
    map: textures.facadeCommercial,
    emissive: new THREE.Color('#ffd394'),
    emissiveMap: textures.facadeCommercialEmissive,
    emissiveIntensity: 0,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.04,
  });
  const matResidential = new THREE.MeshStandardMaterial({
    map: textures.facadeResidential,
    vertexColors: true,
    roughness: 0.82,
  });
  const matTower = new THREE.MeshStandardMaterial({
    map: textures.facadeTower,
    emissive: new THREE.Color('#ffdfa8'),
    emissiveMap: textures.facadeTowerEmissive,
    emissiveIntensity: 0,
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.16,
  });
  const matCivic = new THREE.MeshStandardMaterial({
    map: textures.facadeCivic,
    vertexColors: true,
    roughness: 0.72,
  });
  const matMall = new THREE.MeshStandardMaterial({
    map: textures.facadeMall,
    vertexColors: true,
    roughness: 0.65,
    metalness: 0.1,
  });

  dayNight.registerWindowMaterial(matCommercial);
  dayNight.registerWindowMaterial(matTower);

  const matRoof = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
  });
  const matAwning = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.75,
  });

  const signEntries: Array<{
    x: number;
    y: number;
    z: number;
    w: number;
    rotY: number;
    text: string;
    accent: string;
  }> = [];

  const accentColors = ['#0e4a8c', '#b91c1c', '#166534', '#c2410c', '#1e293b', '#6d28d9'];
  let signCount = 0;

  for (const b of mapData.buildings) {
    if (b.kind === 'obb') {
      const box = new THREE.BoxGeometry(b.w, b.height, b.d);
      // Scale wall UVs in meters so windows stay proportional across building sizes
      const pos = box.getAttribute('position');
      const norm = box.getAttribute('normal');
      const uv = box.getAttribute('uv');
      const uScale = b.style === 'tower' ? 1 / 14 : 1 / 11;
      const vScale = b.style === 'tower' ? 1 / 16 : 1 / 12.5;
      for (let i = 0; i < pos.count; i++) {
        const ny = Math.abs(norm.getY(i));
        if (ny > 0.5) continue;
        const nx = Math.abs(norm.getX(i));
        const u = nx > 0.5 ? pos.getZ(i) + b.d * 0.5 : pos.getX(i) + b.w * 0.5;
        const v = pos.getY(i) + b.height * 0.5;
        uv.setXY(i, u * uScale, v * vScale);
      }

      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -b.angle);
      m.compose(new THREE.Vector3(b.x, b.height * 0.5, b.z), q, new THREE.Vector3(1, 1, 1));
      box.applyMatrix4(m);
      wallBuckets[b.style].push(normalizeForMerge(box, b.color));
      box.dispose();

      // Clean parapet roof cap (platibanda)
      const roof = new THREE.BoxGeometry(b.w + 0.3, 0.48, b.d + 0.3);
      const rm = new THREE.Matrix4().compose(
        new THREE.Vector3(b.x, b.height + 0.24, b.z),
        q,
        new THREE.Vector3(1, 1, 1)
      );
      roof.applyMatrix4(rm);
      const roofShade = b.style === 'tower' ? '#b8c0c8' : '#c9c1b4';
      roofGeos.push(normalizeForMerge(roof, roofShade));
      roof.dispose();

      // Authentic Paulista rooftop detail: penthouses (casa de máquinas), blue water tanks & AC units
      if (b.id % 3 === 0 && b.w >= 7 && b.d >= 7) {
        if (b.style === 'tower') {
          const ph = new THREE.BoxGeometry(Math.min(5.2, b.w * 0.45), 2.8, Math.min(4.8, b.d * 0.42));
          ph.applyMatrix4(
            new THREE.Matrix4().compose(
              new THREE.Vector3(b.x, b.height + 1.8, b.z),
              q,
              new THREE.Vector3(1, 1, 1)
            )
          );
          roofGeos.push(normalizeForMerge(ph, '#c8cfd6'));
          ph.dispose();
        } else {
          const tank = new THREE.CylinderGeometry(0.95, 1.05, 1.35, 10);
          tank.applyMatrix4(
            new THREE.Matrix4().compose(
              new THREE.Vector3(b.x, b.height + 1.15, b.z),
              q,
              new THREE.Vector3(1, 1, 1)
            )
          );
          roofGeos.push(normalizeForMerge(tank, b.id % 2 === 0 ? '#0284c7' : '#d6d3cd'));
          tank.dispose();
        }
      }

      // Commercial awnings ("toldos") & Brazilian shopfront signboards
      const sin = Math.sin(b.angle);
      const cos = Math.cos(b.angle);
      const fx = -sin * b.frontSide;
      const fz = cos * b.frontSide;

      if (b.awningColor && b.height >= 5.5) {
        const awW = Math.min(b.w - 0.8, Math.max(4.0, b.w * 0.82));
        const aw = new THREE.BoxGeometry(awW, 0.24, 1.35);
        const aq = new THREE.Quaternion()
          .setFromAxisAngle(new THREE.Vector3(0, 1, 0), -b.angle)
          .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.28 * b.frontSide));
        const ax = b.x + fx * (b.d * 0.5 + 0.62);
        const az = b.z + fz * (b.d * 0.5 + 0.62);
        aw.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(ax, 3.35, az), aq, new THREE.Vector3(1, 1, 1)));
        awningGeos.push(normalizeForMerge(aw, b.awningColor));
        aw.dispose();
      }

      if (b.signText && signCount < 210 && b.height >= 5.5) {
        const sx = b.x + fx * (b.d * 0.5 + 0.14);
        const sz = b.z + fz * (b.d * 0.5 + 0.14);
        const rotY = Math.atan2(fx, fz);
        signEntries.push({
          x: sx,
          y: 4.15,
          z: sz,
          w: Math.min(b.w * 0.78, 7.6),
          rotY,
          text: b.signText,
          accent: accentColors[signCount % accentColors.length],
        });
        signCount++;
      }
    } else {
      // Real OSM polygon extruded cleanly
      if (b.points.length < 3) continue;
      const shape = new THREE.Shape();
      b.points.forEach(([x, z], idx) => {
        if (idx === 0) shape.moveTo(x, -z);
        else shape.lineTo(x, -z);
      });
      shape.closePath();

      const extrude = new THREE.ExtrudeGeometry(shape, {
        depth: b.height,
        bevelEnabled: false,
      });
      extrude.rotateX(-Math.PI / 2);

      // Scale extruded UVs in meters with ground at v=0 (right-side-up facades)
      const pos = extrude.getAttribute('position');
      const norm = extrude.getAttribute('normal');
      const uv = extrude.getAttribute('uv');
      const uScale = b.style === 'tower' ? 1 / 14 : 1 / 12;
      const vScale = b.style === 'tower' ? 1 / 16 : 1 / 13;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(norm.getY(i)) > 0.5) continue;
        const uCoord = Math.abs(norm.getX(i)) > Math.abs(norm.getZ(i)) ? pos.getZ(i) : pos.getX(i);
        uv.setXY(i, uCoord * uScale, pos.getY(i) * vScale);
      }

      wallBuckets[b.style].push(normalizeForMerge(extrude, b.color));
      extrude.dispose();

      // Flat roof cap for crisp daylight contrast
      const roofShapeGeo = new THREE.ShapeGeometry(shape);
      roofShapeGeo.rotateX(-Math.PI / 2);
      roofShapeGeo.translate(0, b.height + 0.08, 0);
      roofGeos.push(normalizeForMerge(roofShapeGeo, b.style === 'mall' ? '#d8d0c3' : '#b9b4aa'));
      roofShapeGeo.dispose();
    }
  }

  const materialMap: Record<BuildingStyle, THREE.MeshStandardMaterial> = {
    commercial: matCommercial,
    residential: matResidential,
    tower: matTower,
    civic: matCivic,
    mall: matMall,
  };

  for (const style of Object.keys(wallBuckets) as BuildingStyle[]) {
    const geos = wallBuckets[style];
    if (geos.length === 0) continue;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, materialMap[style]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  if (roofGeos.length > 0) {
    const mergedRoof = mergeGeometries(roofGeos, false);
    for (const g of roofGeos) g.dispose();
    if (mergedRoof) {
      const mesh = new THREE.Mesh(mergedRoof, matRoof);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      group.add(mesh);
    }
  }

  if (awningGeos.length > 0) {
    const mergedAw = mergeGeometries(awningGeos, false);
    for (const g of awningGeos) g.dispose();
    if (mergedAw) {
      const mesh = new THREE.Mesh(mergedAw, matAwning);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  // Ground-floor Brazilian storefront signboards (including "SUA LOJA AQUI")
  const signGeo = new THREE.PlaneGeometry(1, 1);
  const signMatCache = new Map<string, THREE.MeshStandardMaterial>();
  for (const s of signEntries) {
    const key = `${s.text}|${s.accent}`;
    let sm = signMatCache.get(key);
    if (!sm) {
      sm = new THREE.MeshStandardMaterial({
        map: textures.getShopSignTexture(s.text, s.accent),
        roughness: 0.55,
      });
      signMatCache.set(key, sm);
    }
    const mesh = new THREE.Mesh(signGeo, sm);
    mesh.position.set(s.x, s.y, s.z);
    mesh.scale.set(s.w, 1.15, 1);
    mesh.rotation.y = s.rotY;
    group.add(mesh);
  }

  return group;
}
