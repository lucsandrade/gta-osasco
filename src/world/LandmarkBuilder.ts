import * as THREE from 'three';
import { LandmarkData, OsascoMapData } from '../types/map';
import { TextureFactory } from './TextureFactory';

export interface LandmarkVisual {
  data: LandmarkData;
  ring: THREE.Mesh;
  beam: THREE.Mesh;
}

export function buildLandmarks(
  mapData: OsascoMapData,
  textures: TextureFactory
): { group: THREE.Group; visuals: LandmarkVisual[] } {
  const group = new THREE.Group();
  group.name = 'Landmarks';
  const visuals: LandmarkVisual[] = [];

  const byId = new Map<string, LandmarkData>();
  for (const lm of mapData.landmarks) byId.set(lm.id, lm);

  // 1. Estação Osasco (CPTM) — Elevated canopy, skybridge & parked commuter train
  const est = byId.get('estacao_osasco');
  if (est) {
    const g = new THREE.Group();
    g.position.set(est.x, 0, est.z);

    // Blue/slate CPTM station canopy
    const canopyMat = new THREE.MeshStandardMaterial({ color: '#0e4a8c', roughness: 0.5, metalness: 0.25 });
    const deckMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.72 });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(58, 1.1, 14), canopyMat);
    roof.position.set(0, 8.2, 0);
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    // Skybridge (passarela)
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(10, 4.2, 24), deckMat);
    bridge.position.set(0, 9.6, 5);
    bridge.castShadow = true;
    g.add(bridge);

    // Support pillars
    for (const px of [-22, -10, 10, 22]) {
      for (const pz of [-4.5, 4.5]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 8.2, 8), deckMat);
        col.position.set(px, 4.1, pz);
        col.castShadow = true;
        g.add(col);
      }
    }

    // Fascia sign facing Largo de Osasco
    const signTex = textures.getLandmarkBannerTexture('ESTAÇÃO OSASCO', 'CPTM • LINHAS 8 E 9', '#0e4a8c');
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 4.8),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 })
    );
    sign.position.set(0, 10.6, 17.15);
    g.add(sign);

    // Stylized parked commuter train (silver + red/blue stripe)
    const trainGroup = new THREE.Group();
    const carMat = new THREE.MeshStandardMaterial({ color: '#d8e0e8', roughness: 0.35, metalness: 0.45 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 });
    const winMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.2, metalness: 0.6 });
    for (let c = -1; c <= 1; c++) {
      const car = new THREE.Mesh(new THREE.BoxGeometry(15.5, 3.2, 2.8), carMat);
      car.position.set(c * 16.4, 2.1, -2.5);
      car.castShadow = true;
      trainGroup.add(car);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.55, 2.86), stripeMat);
      stripe.position.set(c * 16.4, 1.35, -2.5);
      trainGroup.add(stripe);
      const win = new THREE.Mesh(new THREE.BoxGeometry(14.0, 0.9, 2.86), winMat);
      win.position.set(c * 16.4, 2.65, -2.5);
      trainGroup.add(win);
    }
    g.add(trainGroup);

    group.add(g);
  }

  // 2. Largo de Osasco & Entrada do Calçadão archway totem
  const largo = byId.get('largo_osasco');
  if (largo) {
    const g = new THREE.Group();
    g.position.set(largo.x, 0, largo.z);

    // Entrance arch facing South toward Calçadão
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#2b394a', roughness: 0.6, metalness: 0.25 });
    for (const sx of [-5.8, 5.8]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.6, 0.9), pillarMat);
      p.position.set(sx, 3.8, 12);
      p.castShadow = true;
      g.add(p);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(13.2, 2.4, 1.2), pillarMat);
    header.position.set(0, 7.6, 12);
    header.castShadow = true;
    g.add(header);

    const archTex = textures.getLandmarkBannerTexture('CALÇADÃO DE OSASCO', 'RUA ANTÔNIO AGÚ • LARGO', '#c2410c');
    const archSignF = new THREE.Mesh(
      new THREE.PlaneGeometry(11.8, 2.1),
      new THREE.MeshStandardMaterial({ map: archTex, roughness: 0.5 })
    );
    archSignF.position.set(0, 7.6, 12.63);
    g.add(archSignF);

    const archSignB = archSignF.clone();
    archSignB.position.set(0, 7.6, 11.37);
    archSignB.rotation.y = Math.PI;
    g.add(archSignB);

    // Clean planter beds with low greenery
    const planterMat = new THREE.MeshStandardMaterial({ color: '#d8d2c6', roughness: 0.85 });
    const bushMat = new THREE.MeshStandardMaterial({ color: '#4d8b46', roughness: 0.82 });
    for (const [px, pz] of [[-7.2, 4], [7.2, 4], [-7.2, -5], [7.2, -5]]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.65, 3.2), planterMat);
      box.position.set(px, 0.32, pz);
      box.castShadow = true;
      box.receiveShadow = true;
      g.add(box);
      const bush = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 8), bushMat);
      bush.scale.set(1.15, 0.6, 1.15);
      bush.position.set(px, 0.9, pz);
      bush.castShadow = true;
      g.add(bush);
    }

    group.add(g);
  }

  // 3. Catedral de Santo Antônio — Modern-classic nave + tall iconic cross spire
  const cat = byId.get('catedral');
  if (cat) {
    const g = new THREE.Group();
    g.position.set(cat.x, 0, cat.z);

    const stoneMat = new THREE.MeshStandardMaterial({ color: '#f2ece1', roughness: 0.72 });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#d4a017', roughness: 0.3, metalness: 0.7 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#3b82f6', roughness: 0.25, metalness: 0.35 });

    // Stepped plaza
    const step = new THREE.Mesh(new THREE.BoxGeometry(28, 0.8, 34), stoneMat);
    step.position.set(0, 0.4, 0);
    step.receiveShadow = true;
    g.add(step);

    // Tall distinctive bell/cross tower
    const tower = new THREE.Mesh(new THREE.BoxGeometry(6.5, 34, 6.5), stoneMat);
    tower.position.set(0, 17, -10);
    tower.castShadow = true;
    tower.receiveShadow = true;
    g.add(tower);

    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.65, 8.5, 0.65), goldMat);
    crossV.position.set(0, 38.2, -10);
    g.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.65, 0.65), goldMat);
    crossH.position.set(0, 39.6, -10);
    g.add(crossH);

    // Curved stained glass window accent
    const stained = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 16), glassMat);
    stained.position.set(0, 14, -6.7);
    g.add(stained);

    const signTex = textures.getLandmarkBannerTexture('CATEDRAL DE SANTO ANTÔNIO', 'OSASCO • SP', '#4c1d95');
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 2.2),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.55 })
    );
    plaque.position.set(0, 4.2, 14.5);
    g.add(plaque);

    group.add(g);
  }

  // 4. Prefeitura de Osasco — Civic portico, flagpoles & sign
  const pref = byId.get('prefeitura');
  if (pref) {
    const g = new THREE.Group();
    g.position.set(pref.x, 0, pref.z);

    const poleMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.75, roughness: 0.25 });
    const flagColors = ['#16a34a', '#0284c7', '#dc2626'];
    flagColors.forEach((fc, i) => {
      const fx = -5 + i * 5;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 12, 8), poleMat);
      pole.position.set(fx, 6, -18);
      pole.castShadow = true;
      g.add(pole);
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 1.7, 0.08),
        new THREE.MeshStandardMaterial({ color: fc, roughness: 0.75 })
      );
      flag.position.set(fx + 1.4, 10.6, -18);
      g.add(flag);
    });

    const signTex = textures.getLandmarkBannerTexture('PREFEITURA DE OSASCO', 'PAÇO MUNICIPAL', '#0f766e');
    const monument = new THREE.Mesh(
      new THREE.BoxGeometry(11.5, 2.8, 0.8),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.65 })
    );
    monument.position.set(0, 1.4, -22);
    monument.castShadow = true;
    g.add(monument);
    const front = new THREE.Mesh(
      new THREE.PlaneGeometry(10.8, 2.3),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 })
    );
    front.position.set(0, 1.5, -22.42);
    front.rotation.y = Math.PI;
    g.add(front);

    group.add(g);
  }

  // 5. Shopping União de Osasco — Rooftop architectural beacon sign
  const shop = byId.get('shopping_uniao');
  if (shop) {
    const g = new THREE.Group();
    g.position.set(shop.x, 0, shop.z);
    const signTex = textures.getLandmarkBannerTexture('SHOPPING UNIÃO', 'DE OSASCO', '#be185d');
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(26, 5.4, 1.2),
      new THREE.MeshStandardMaterial({ color: '#831843', roughness: 0.5 })
    );
    board.position.set(0, 22, -18);
    board.castShadow = true;
    g.add(board);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(25, 4.8),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 })
    );
    face.position.set(0, 22, -18.65);
    face.rotation.y = Math.PI;
    g.add(face);
    const face2 = face.clone();
    face2.position.set(0, 22, -17.35);
    face2.rotation.y = 0;
    g.add(face2);
    group.add(g);
  }

  // Floating subtle landmark discovery beacons (visible from afar, pulse cleanly)
  const ringGeo = new THREE.RingGeometry(3.2, 4.1, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const beamGeo = new THREE.CylinderGeometry(0.18, 0.55, 22, 12, 1, true);

  for (const lm of mapData.landmarks) {
    const col = new THREE.Color(lm.color);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.position.set(lm.x, 0.28, lm.z);
    group.add(ring);

    const beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.set(lm.x, 11.2, lm.z);
    group.add(beam);

    visuals.push({ data: lm, ring, beam });
  }

  return { group, visuals };
}
