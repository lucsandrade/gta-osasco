import * as THREE from 'three';

export interface CarMeshResult {
  bodyGroup: THREE.Group;
  wheels: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  headlightBeam: THREE.Mesh;
  halfLen: number;
}

export interface BusMeshResult {
  bodyGroup: THREE.Group;
  wheels: THREE.Mesh[];
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  headlightBeam: THREE.Mesh;
  halfLen: number;
}

export interface CharacterRigOptions {
  shirtColor: string;
  pantsColor: string;
  skinColor: string;
  hairColor: string;
  shoeColor?: string;
  hairStyle?: 'short' | 'cap' | 'long' | 'curly';
  capColor?: string;
  hasJacket?: boolean;
  innerShirtColor?: string;
  hasGlasses?: boolean;
  accessory?: 'none' | 'backpack' | 'bag';
  accessoryColor?: string;
  castShadow?: boolean;
}

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  shadowMeshes: THREE.Mesh[];
}

// Lazy shared textures & geometries so memory stays tiny
let cachedContactShadowTex: THREE.CanvasTexture | null = null;
let cachedHeadlightConeTex: THREE.CanvasTexture | null = null;
let cachedPlateTex: THREE.CanvasTexture | null = null;
let cachedBusDestTex: THREE.CanvasTexture | null = null;

function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedContactShadowTex) return cachedContactShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
  g.addColorStop(0, 'rgba(10,14,22,0.56)');
  g.addColorStop(0.55, 'rgba(10,14,22,0.3)');
  g.addColorStop(1, 'rgba(10,14,22,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  cachedContactShadowTex = new THREE.CanvasTexture(c);
  return cachedContactShadowTex;
}

function getHeadlightBeamTexture(): THREE.CanvasTexture {
  if (cachedHeadlightConeTex) return cachedHeadlightConeTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, 'rgba(255,244,196,0.55)');
  g.addColorStop(0.45, 'rgba(255,240,180,0.22)');
  g.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(42, 128);
  ctx.lineTo(86, 128);
  ctx.lineTo(126, 0);
  ctx.lineTo(2, 0);
  ctx.closePath();
  ctx.fill();
  cachedHeadlightConeTex = new THREE.CanvasTexture(c);
  return cachedHeadlightConeTex;
}

function getMercosulPlateTexture(): THREE.CanvasTexture {
  if (cachedPlateTex) return cachedPlateTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 42;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 128, 42);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 128, 12);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 8px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('BRASIL', 64, 9);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 17px monospace';
  ctx.fillText('OSA 2E6', 64, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedPlateTex = tex;
  return tex;
}

function getBusDestinationTexture(): THREE.CanvasTexture {
  if (cachedBusDestTex) return cachedBusDestTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, 256, 48);
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 21px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('001 LARGO / SHOPPING', 128, 25);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedBusDestTex = tex;
  return tex;
}

// Extrude side profile along X centered at 0, with +sx mapped strictly to +Z (forward!)
function extrudeSideProfile(
  shape: THREE.Shape,
  width: number,
  bevelThickness = 0.055,
  bevelSize = 0.045
): THREE.BufferGeometry {
  const depth = Math.max(0.2, width - bevelThickness * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelThickness > 0,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 6,
  });
  g.translate(0, 0, -depth * 0.5);
  g.rotateY(-Math.PI / 2); // +x -> +z (nose forward), width along x
  g.computeVertexNormals();
  return g;
}

const carBodyGeoCache = new Map<string, THREE.BufferGeometry>();
const carGlassGeoCache = new Map<string, THREE.BufferGeometry>();

function getCarBodyGeo(kind: 'hatch' | 'sedan' | 'pickup' | 'taxi'): THREE.BufferGeometry {
  const key = kind === 'taxi' ? 'sedan' : kind;
  const hit = carBodyGeoCache.get(key);
  if (hit) return hit;

  const s = new THREE.Shape();
  let width = 1.72;

  if (key === 'hatch') {
    // Sleek Brazilian hatchback profile (nose +sx, tail -sx)
    s.moveTo(-1.82, 0.28);
    s.lineTo(1.86, 0.28);
    s.quadraticCurveTo(1.96, 0.44, 1.88, 0.72);
    s.lineTo(1.16, 0.88);
    // Angled windshield
    s.lineTo(0.46, 1.42);
    s.quadraticCurveTo(-0.35, 1.48, -1.24, 1.38);
    // Sloped hatch tail
    s.lineTo(-1.76, 0.88);
    s.quadraticCurveTo(-1.92, 0.62, -1.82, 0.28);
    width = 1.72;
  } else if (key === 'pickup') {
    // Sculpted urban pickup profile with recessed cargo bed
    s.moveTo(-2.22, 0.34);
    s.lineTo(2.2, 0.34);
    s.quadraticCurveTo(2.3, 0.52, 2.22, 0.88);
    s.lineTo(1.22, 0.98);
    s.lineTo(0.62, 1.56);
    s.lineTo(-0.56, 1.58);
    s.lineTo(-0.68, 0.98);
    s.lineTo(-2.2, 0.98);
    s.quadraticCurveTo(-2.3, 0.7, -2.22, 0.34);
    width = 1.82;
  } else {
    // Sleek modern sedan / taxi profile
    s.moveTo(-2.12, 0.28);
    s.lineTo(2.1, 0.28);
    s.quadraticCurveTo(2.22, 0.46, 2.12, 0.74);
    s.lineTo(1.22, 0.88);
    s.lineTo(0.5, 1.44);
    s.quadraticCurveTo(-0.22, 1.48, -0.96, 1.42);
    s.lineTo(-1.46, 0.94);
    s.lineTo(-2.06, 0.86);
    s.quadraticCurveTo(-2.2, 0.58, -2.12, 0.28);
    width = 1.76;
  }

  const g = extrudeSideProfile(s, width, 0.06, 0.05);
  carBodyGeoCache.set(key, g);
  return g;
}

function getCarGlassGeo(kind: 'hatch' | 'sedan' | 'pickup' | 'taxi'): THREE.BufferGeometry {
  const key = kind === 'taxi' ? 'sedan' : kind;
  const hit = carGlassGeoCache.get(key);
  if (hit) return hit;

  const s = new THREE.Shape();
  let width = 1.66;
  if (key === 'hatch') {
    s.moveTo(-1.56, 0.92);
    s.lineTo(1.02, 0.92);
    s.lineTo(0.42, 1.35);
    s.quadraticCurveTo(-0.34, 1.4, -1.16, 1.32);
    s.closePath();
    width = 1.64;
  } else if (key === 'pickup') {
    s.moveTo(-0.56, 1.0);
    s.lineTo(1.04, 1.0);
    s.lineTo(0.56, 1.48);
    s.lineTo(-0.48, 1.49);
    s.closePath();
    width = 1.72;
  } else {
    s.moveTo(-1.32, 0.92);
    s.lineTo(1.08, 0.92);
    s.lineTo(0.46, 1.37);
    s.quadraticCurveTo(-0.22, 1.41, -0.92, 1.35);
    s.closePath();
    width = 1.66;
  }

  const g = extrudeSideProfile(s, width, 0.02, 0.02);
  carGlassGeoCache.set(key, g);
  return g;
}

// Shared wheel & trim geometries
let sharedWheelGeo: THREE.BufferGeometry | null = null;
let sharedRimGeo: THREE.BufferGeometry | null = null;
let sharedHubGeo: THREE.BufferGeometry | null = null;
let sharedTrimMat: THREE.MeshStandardMaterial | null = null;
let sharedWheelMat: THREE.MeshStandardMaterial | null = null;
let sharedRimMat: THREE.MeshStandardMaterial | null = null;
let sharedGlassMat: THREE.MeshStandardMaterial | null = null;
let sharedChromeMat: THREE.MeshStandardMaterial | null = null;
let sharedPlateMat: THREE.MeshStandardMaterial | null = null;
let sharedContactMat: THREE.MeshBasicMaterial | null = null;

function ensureSharedVehicleAssets(): void {
  if (sharedWheelGeo) return;
  sharedWheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.23, 18).rotateZ(Math.PI / 2);
  sharedRimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.25, 10).rotateZ(Math.PI / 2);
  sharedHubGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.265, 8).rotateZ(Math.PI / 2);
  sharedTrimMat = new THREE.MeshStandardMaterial({ color: '#1b2330', roughness: 0.68, metalness: 0.15 });
  sharedWheelMat = new THREE.MeshStandardMaterial({ color: '#17191d', roughness: 0.88 });
  sharedRimMat = new THREE.MeshStandardMaterial({ color: '#d5dde6', roughness: 0.24, metalness: 0.85 });
  sharedGlassMat = new THREE.MeshStandardMaterial({
    color: '#152233',
    roughness: 0.08,
    metalness: 0.78,
  });
  sharedChromeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.18, metalness: 0.9 });
  sharedPlateMat = new THREE.MeshStandardMaterial({ map: getMercosulPlateTexture(), roughness: 0.4 });
  sharedContactMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
  });
}

export function buildCarMesh(
  kind: 'hatch' | 'sedan' | 'pickup' | 'taxi',
  paintColor: string,
  includeFrontPivots: boolean,
  castShadow = true
): CarMeshResult {
  ensureSharedVehicleAssets();

  const bodyGroup = new THREE.Group();
  const isPickup = kind === 'pickup';
  const isHatch = kind === 'hatch';
  const halfLen = isPickup ? 2.28 : isHatch ? 1.92 : 2.18;
  const width = isPickup ? 1.84 : isHatch ? 1.72 : 1.76;

  const paintMat = new THREE.MeshStandardMaterial({
    color: paintColor,
    roughness: 0.24,
    metalness: 0.42,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fffbeb',
    emissive: '#fef08a',
    emissiveIntensity: 0.15,
    roughness: 0.2,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 0.25,
    roughness: 0.28,
  });

  // Ground contact shadow plane
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.65, halfLen * 2 + 0.65).rotateX(-Math.PI / 2),
    sharedContactMat!
  );
  shadowPlane.position.y = 0.025;
  bodyGroup.add(shadowPlane);

  // Sculpted beveled body shell
  const shell = new THREE.Mesh(getCarBodyGeo(kind), paintMat);
  shell.castShadow = castShadow;
  shell.receiveShadow = true;
  bodyGroup.add(shell);

  // Glossy beveled glass greenhouse
  const glass = new THREE.Mesh(getCarGlassGeo(kind), sharedGlassMat!);
  bodyGroup.add(glass);

  // Subtle dark lower rocker skirt / bumpers
  const fBumper = new THREE.Mesh(new THREE.BoxGeometry(width - 0.02, 0.2, 0.18), sharedTrimMat!);
  fBumper.position.set(0, 0.36, halfLen - 0.03);
  bodyGroup.add(fBumper);
  const rBumper = fBumper.clone();
  rBumper.position.set(0, 0.36, -halfLen + 0.03);
  bodyGroup.add(rBumper);

  // Front grille + chrome trim bar
  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.42, 0.18, 0.06), sharedTrimMat!);
  grille.position.set(0, 0.54, halfLen + 0.02);
  bodyGroup.add(grille);
  const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.38, 0.035, 0.075), sharedChromeMat!);
  grilleBar.position.set(0, 0.57, halfLen + 0.025);
  bodyGroup.add(grilleBar);

  // Side wing mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.18, 0.1, 0.14);
  for (const sx of [-1, 1]) {
    const mirror = new THREE.Mesh(mirrorGeo, paintMat);
    mirror.position.set(sx * (width * 0.52 + 0.04), 0.96, isPickup ? 0.85 : 0.65);
    bodyGroup.add(mirror);
  }

  // Mercosul plates front & back
  const plateGeo = new THREE.PlaneGeometry(0.46, 0.15);
  const fp = new THREE.Mesh(plateGeo, sharedPlateMat!);
  fp.position.set(0, 0.36, halfLen + 0.075);
  bodyGroup.add(fp);
  const rp = new THREE.Mesh(plateGeo, sharedPlateMat!);
  rp.position.set(0, 0.38, -halfLen - 0.075);
  rp.rotation.y = Math.PI;
  bodyGroup.add(rp);

  if (isPickup) {
    const bedLiner = new THREE.Mesh(new THREE.BoxGeometry(width - 0.24, 0.06, 1.38), sharedTrimMat!);
    bedLiner.position.set(0, 0.98, -1.44);
    bodyGroup.add(bedLiner);
  }

  if (kind === 'taxi') {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.18, 0.22),
      new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fef08a', emissiveIntensity: 0.45 })
    );
    sign.position.set(0, 1.56, -0.15);
    bodyGroup.add(sign);
  }

  // Sculpted headlights & taillights
  for (const sx of [-width * 0.36, width * 0.36]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.07), headlightMat);
    hl.position.set(sx, 0.64, halfLen + 0.02);
    bodyGroup.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.07), taillightMat);
    tl.position.set(sx, 0.68, -halfLen - 0.02);
    bodyGroup.add(tl);
  }

  // Soft ground headlight projection cone (visible at dusk/night)
  const beamMat = new THREE.MeshBasicMaterial({
    map: getHeadlightBeamTexture(),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const headlightBeam = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 7.5).rotateX(-Math.PI / 2), beamMat);
  headlightBeam.position.set(0, 0.05, halfLen + 3.6);
  bodyGroup.add(headlightBeam);

  // Wheel wells & alloy wheels
  const wheels: THREE.Mesh[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const axleFrontZ = isPickup ? 1.48 : isHatch ? 1.2 : 1.38;
  const axleRearZ = isPickup ? -1.44 : isHatch ? -1.2 : -1.36;
  const trackX = width * 0.46;

  const corners: Array<[number, number, boolean]> = [
    [-trackX, axleFrontZ, true],
    [trackX, axleFrontZ, true],
    [-trackX, axleRearZ, false],
    [trackX, axleRearZ, false],
  ];

  for (const [wx, wz, isFront] of corners) {
    const tire = new THREE.Mesh(sharedWheelGeo!, sharedWheelMat!);
    tire.castShadow = castShadow;
    const rim = new THREE.Mesh(sharedRimGeo!, sharedRimMat!);
    const hub = new THREE.Mesh(sharedHubGeo!, sharedTrimMat!);
    tire.add(rim, hub);

    if (includeFrontPivots && isFront) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.34, wz);
      pivot.add(tire);
      bodyGroup.add(pivot);
      frontWheelPivots.push(pivot);
    } else {
      tire.position.set(wx, 0.34, wz);
      bodyGroup.add(tire);
    }
    wheels.push(tire);
  }

  return { bodyGroup, wheels, frontWheelPivots, headlightMat, taillightMat, headlightBeam, halfLen };
}

let cachedBusBodyGeo: THREE.BufferGeometry | null = null;
let cachedBusWheelGeo: THREE.BufferGeometry | null = null;
let cachedBusRimGeo: THREE.BufferGeometry | null = null;

export function buildBusMesh(): BusMeshResult {
  ensureSharedVehicleAssets();
  if (!cachedBusBodyGeo) {
    const s = new THREE.Shape();
    s.moveTo(-4.52, 0.4);
    s.lineTo(4.42, 0.4);
    s.quadraticCurveTo(4.65, 0.56, 4.62, 1.05);
    s.lineTo(4.56, 2.72);
    s.quadraticCurveTo(4.5, 3.04, 4.16, 3.08);
    s.lineTo(-4.32, 3.08);
    s.quadraticCurveTo(-4.58, 3.02, -4.58, 2.7);
    s.closePath();
    cachedBusBodyGeo = extrudeSideProfile(s, 2.42, 0.08, 0.06);
    cachedBusWheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.28, 16).rotateZ(Math.PI / 2);
    cachedBusRimGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.3, 10).rotateZ(Math.PI / 2);
  }

  const bodyGroup = new THREE.Group();
  const halfLen = 4.62;
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.36, metalness: 0.14 });
  const blueMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.34, metalness: 0.2 });
  const tealMat = new THREE.MeshStandardMaterial({ color: '#0d9488', roughness: 0.38, metalness: 0.15 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fffbeb',
    emissive: '#fef08a',
    emissiveIntensity: 0.18,
    roughness: 0.2,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 0.25,
    roughness: 0.28,
  });

  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 10.2).rotateX(-Math.PI / 2),
    sharedContactMat!
  );
  shadowPlane.position.y = 0.025;
  bodyGroup.add(shadowPlane);

  const shell = new THREE.Mesh(cachedBusBodyGeo, whiteMat);
  shell.castShadow = true;
  shell.receiveShadow = true;
  bodyGroup.add(shell);

  // Osasco blue/teal livery stripes
  const stripeB = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.46, 9.05), blueMat);
  stripeB.position.y = 1.1;
  bodyGroup.add(stripeB);
  const stripeT = new THREE.Mesh(new THREE.BoxGeometry(2.47, 0.16, 9.06), tealMat);
  stripeT.position.y = 0.75;
  bodyGroup.add(stripeT);

  // Panoramic tinted windows
  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.92, 8.4), sharedGlassMat!);
  sideWin.position.y = 2.08;
  bodyGroup.add(sideWin);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.38, 0.08), sharedGlassMat!);
  windshield.position.set(0, 1.9, halfLen + 0.02);
  bodyGroup.add(windshield);

  // Rooftop AC unit pod
  const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, 2.8), whiteMat);
  acPod.position.set(0, 3.24, 0.4);
  bodyGroup.add(acPod);

  // Crisp amber LED route destination display
  const dest = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 0.32),
    new THREE.MeshBasicMaterial({ map: getBusDestinationTexture() })
  );
  dest.position.set(0, 2.8, halfLen + 0.05);
  bodyGroup.add(dest);

  // Bumpers & Mercosul plate
  const fBumper = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.3, 0.2), sharedTrimMat!);
  fBumper.position.set(0, 0.56, halfLen - 0.02);
  bodyGroup.add(fBumper);
  const fp = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.18), sharedPlateMat!);
  fp.position.set(0, 0.56, halfLen + 0.09);
  bodyGroup.add(fp);

  for (const sx of [-0.9, 0.9]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.08), headlightMat);
    hl.position.set(sx, 0.82, halfLen + 0.03);
    bodyGroup.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.08), taillightMat);
    tl.position.set(sx, 0.86, -halfLen + 0.02);
    bodyGroup.add(tl);
  }

  const beamMat = new THREE.MeshBasicMaterial({
    map: getHeadlightBeamTexture(),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const headlightBeam = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 9.0).rotateX(-Math.PI / 2), beamMat);
  headlightBeam.position.set(0, 0.05, halfLen + 4.3);
  bodyGroup.add(headlightBeam);

  const wheels: THREE.Mesh[] = [];
  for (const [wx, wz] of [[-1.14, 2.95], [1.14, 2.95], [-1.14, -2.75], [1.14, -2.75]]) {
    const w = new THREE.Mesh(cachedBusWheelGeo!, sharedWheelMat!);
    w.position.set(wx, 0.46, wz);
    const rim = new THREE.Mesh(cachedBusRimGeo!, sharedRimMat!);
    w.add(rim);
    bodyGroup.add(w);
    wheels.push(w);
  }

  return { bodyGroup, wheels, headlightMat, taillightMat, headlightBeam, halfLen };
}

// Sculpted stylized humanoid rig (tapered torso, neck, oval head, varied hair/cap, white-sole sneakers)
let charGeosReady = false;
let gTorsoTop: THREE.BufferGeometry;
let gTorsoHip: THREE.BufferGeometry;
let gNeck: THREE.BufferGeometry;
let gHead: THREE.BufferGeometry;
let gUpperLeg: THREE.BufferGeometry;
let gShoe: THREE.BufferGeometry;
let gSole: THREE.BufferGeometry;
let gUpperArm: THREE.BufferGeometry;
let gHand: THREE.BufferGeometry;
let gShadowDisc: THREE.BufferGeometry;

function ensureCharGeos(): void {
  if (charGeosReady) return;
  charGeosReady = true;
  // Tapered chest / jacket silhouette (broader shoulders, narrower waist)
  gTorsoTop = new THREE.CylinderGeometry(0.205, 0.16, 0.44, 10);
  gTorsoTop.scale(1.18, 1, 0.72);
  gTorsoHip = new THREE.CylinderGeometry(0.16, 0.175, 0.15, 10);
  gTorsoHip.scale(1.12, 1, 0.74);
  gNeck = new THREE.CylinderGeometry(0.06, 0.072, 0.12, 8);
  gHead = new THREE.SphereGeometry(0.145, 14, 12);
  gHead.scale(0.92, 1.07, 0.97);
  gUpperLeg = new THREE.CylinderGeometry(0.078, 0.06, 0.68, 8);
  gShoe = new THREE.BoxGeometry(0.125, 0.075, 0.22);
  gSole = new THREE.BoxGeometry(0.132, 0.032, 0.235);
  gUpperArm = new THREE.CylinderGeometry(0.062, 0.05, 0.48, 8);
  gHand = new THREE.SphereGeometry(0.048, 8, 8);
  gShadowDisc = new THREE.PlaneGeometry(0.82, 0.82).rotateX(-Math.PI / 2);
}

export function buildCharacterRig(opts: CharacterRigOptions): CharacterRig {
  ensureCharGeos();
  ensureSharedVehicleAssets();

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const shadowMeshes: THREE.Mesh[] = [];
  const cs = Boolean(opts.castShadow);

  const shirtMat = new THREE.MeshStandardMaterial({ color: opts.shirtColor, roughness: 0.68 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: opts.pantsColor, roughness: 0.82 });
  const skinMat = new THREE.MeshStandardMaterial({ color: opts.skinColor, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: opts.hairColor, roughness: 0.86 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: opts.shoeColor ?? '#334155', roughness: 0.6 });
  const soleMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 });

  // Soft contact shadow disc
  const contact = new THREE.Mesh(gShadowDisc, sharedContactMat!);
  contact.position.y = 0.025;
  root.add(contact);

  // Tapered chest / jacket + hip waist band
  const torso = new THREE.Mesh(gTorsoTop, shirtMat);
  torso.position.y = 1.1;
  torso.castShadow = cs;
  bodyPivot.add(torso);
  shadowMeshes.push(torso);

  const hip = new THREE.Mesh(gTorsoHip, pantsMat);
  hip.position.y = 0.82;
  hip.castShadow = cs;
  bodyPivot.add(hip);

  if (opts.hasJacket) {
    const innerMat = new THREE.MeshStandardMaterial({ color: opts.innerShirtColor ?? '#f8fafc', roughness: 0.72 });
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.38, 0.06), innerMat);
    collar.position.set(0, 1.11, 0.125);
    bodyPivot.add(collar);
  }

  // Distinct neck & oval sculpted head
  const neck = new THREE.Mesh(gNeck, skinMat);
  neck.position.y = 1.36;
  bodyPivot.add(neck);

  const head = new THREE.Mesh(gHead, skinMat);
  head.position.y = 1.54;
  head.castShadow = cs;
  bodyPivot.add(head);
  shadowMeshes.push(head);

  // Varied stylized hairstyles & caps
  const hs = opts.hairStyle ?? 'short';
  if (hs === 'cap') {
    const capMat = new THREE.MeshStandardMaterial({ color: opts.capColor ?? '#0f172a', roughness: 0.65 });
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      capMat
    );
    crown.scale.set(0.95, 1.0, 1.02);
    crown.position.set(0, 1.57, -0.005);
    bodyPivot.add(crown);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.025, 0.14), capMat);
    brim.position.set(0, 1.58, 0.13);
    brim.rotation.x = 0.12;
    bodyPivot.add(brim);
  } else if (hs === 'long') {
    const top = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    top.position.set(0, 1.56, -0.015);
    bodyPivot.add(top);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.1), hairMat);
    back.position.set(0, 1.44, -0.1);
    bodyPivot.add(back);
  } else if (hs === 'curly') {
    for (const [hx, hy, hz, hr] of [[0, 1.66, -0.02, 0.1], [-0.08, 1.62, -0.02, 0.08], [0.08, 1.62, -0.02, 0.08], [0, 1.61, -0.1, 0.085]]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(hr, 7, 6), hairMat);
      puff.position.set(hx, hy, hz);
      bodyPivot.add(puff);
    }
  } else {
    const top = new THREE.Mesh(
      new THREE.SphereGeometry(0.148, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    top.scale.set(0.95, 1.04, 1.0);
    top.position.set(0, 1.56, -0.018);
    bodyPivot.add(top);
  }

  if (opts.hasGlasses) {
    const glasses = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.048, 0.04),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.18, metalness: 0.72 })
    );
    glasses.position.set(0, 1.545, 0.13);
    bodyPivot.add(glasses);
  }

  if (opts.accessory === 'backpack') {
    const bagMat = new THREE.MeshStandardMaterial({ color: opts.accessoryColor ?? '#334155', roughness: 0.8 });
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.34, 0.15), bagMat);
    pack.position.set(0, 1.1, -0.18);
    bodyPivot.add(pack);
  }

  // Articulated tapered legs with contrasting white-soled sneakers
  const makeLeg = (xOff: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(xOff, 0.76, 0);
    const leg = new THREE.Mesh(gUpperLeg, pantsMat);
    leg.position.y = -0.34;
    leg.castShadow = cs;
    pivot.add(leg);
    shadowMeshes.push(leg);
    const shoe = new THREE.Mesh(gShoe, shoeMat);
    shoe.position.set(0, -0.7, 0.042);
    const sole = new THREE.Mesh(gSole, soleMat);
    sole.position.set(0, -0.745, 0.042);
    pivot.add(shoe, sole);
    return pivot;
  };

  // Articulated tapered arms with rounded shoulders & distinct hands
  const makeArm = (xOff: number, carryBag: boolean): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(xOff, 1.28, 0);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 6), shirtMat);
    pivot.add(shoulder);
    const arm = new THREE.Mesh(gUpperArm, shirtMat);
    arm.position.y = -0.24;
    arm.castShadow = cs;
    pivot.add(arm);
    shadowMeshes.push(arm);
    const hand = new THREE.Mesh(gHand, skinMat);
    hand.position.y = -0.5;
    pivot.add(hand);

    if (carryBag) {
      const sBag = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.28, 0.24),
        new THREE.MeshStandardMaterial({ color: opts.accessoryColor ?? '#f59e0b', roughness: 0.72 })
      );
      sBag.position.set(xOff > 0 ? 0.05 : -0.05, -0.68, 0);
      pivot.add(sBag);
    }
    return pivot;
  };

  const leftLeg = makeLeg(-0.11);
  const rightLeg = makeLeg(0.11);
  const leftArm = makeArm(-0.275, false);
  const rightArm = makeArm(0.275, opts.accessory === 'bag');
  bodyPivot.add(leftLeg, rightLeg, leftArm, rightArm);

  return { root, bodyPivot, leftLeg, rightLeg, leftArm, rightArm, shadowMeshes };
}
