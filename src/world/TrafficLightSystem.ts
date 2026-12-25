import * as THREE from 'three';
import { OsascoMapData } from '../types/map';

interface SignalizedIntersection {
  x: number;
  z: number;
  radius: number;
  phaseOffset: number; // 0 = Group A, halfCycle = Group B
}

interface LensMaterials {
  red: THREE.MeshStandardMaterial;
  yellow: THREE.MeshStandardMaterial;
  green: THREE.MeshStandardMaterial;
}

const GREEN_TIME = 11.0;
const YELLOW_TIME = 2.5;
const RED_TIME = 13.5;
const CYCLE_TIME = GREEN_TIME + YELLOW_TIME + RED_TIME; // 27s

export class TrafficLightSystem {
  public readonly group = new THREE.Group();
  public readonly signals: SignalizedIntersection[] = [];

  private elapsed = 0;
  private nsMaterials: [LensMaterials, LensMaterials];
  private ewMaterials: [LensMaterials, LensMaterials];
  private nsPedMat: [
    { red: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial },
    { red: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial }
  ];
  private ewPedMat: [
    { red: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial },
    { red: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial }
  ];

  constructor(mapData: OsascoMapData) {
    this.group.name = 'TrafficLights';

    const makeLensSet = (): LensMaterials => ({
      red: new THREE.MeshStandardMaterial({ color: '#450a0a', emissive: '#ef4444', emissiveIntensity: 0.1, roughness: 0.25 }),
      yellow: new THREE.MeshStandardMaterial({ color: '#422006', emissive: '#f59e0b', emissiveIntensity: 0.1, roughness: 0.25 }),
      green: new THREE.MeshStandardMaterial({ color: '#052e16', emissive: '#22c55e', emissiveIntensity: 0.1, roughness: 0.25 }),
    });

    this.nsMaterials = [makeLensSet(), makeLensSet()];
    this.ewMaterials = [makeLensSet(), makeLensSet()];

    const makePedSet = () => ({
      red: new THREE.MeshStandardMaterial({ color: '#450a0a', emissive: '#ef4444', emissiveIntensity: 0.1, roughness: 0.25 }),
      green: new THREE.MeshStandardMaterial({ color: '#052e16', emissive: '#22c55e', emissiveIntensity: 0.1, roughness: 0.25 }),
    });
    this.nsPedMat = [makePedSet(), makePedSet()];
    this.ewPedMat = [makePedSet(), makePedSet()];

    const pedBoxGeo = new THREE.BoxGeometry(0.28, 0.56, 0.22);
    const pedLensGeo = new THREE.PlaneGeometry(0.16, 0.18);

    const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.6 });
    const housingMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 });

    const poleGeo = new THREE.CylinderGeometry(0.11, 0.14, 5.4, 7);
    const armGeo = new THREE.BoxGeometry(0.12, 0.12, 2.8);
    const boxGeo = new THREE.BoxGeometry(0.38, 1.05, 0.28);
    const lensGeo = new THREE.CircleGeometry(0.115, 10);

    // Prioritize major intersections around Centro & Av. dos Autonomistas
    const candidates = mapData.intersections
      .filter((inter) => inter.hasCrosswalk && inter.radius >= 4.2)
      .sort((a, b) => {
        const aMajor = a.streets.some((s) => /autonomistas|primitiva|jo[aã]o batista|ant[oô]nio|hil[aá]rio/i.test(s)) ? 1 : 0;
        const bMajor = b.streets.some((s) => /autonomistas|primitiva|jo[aã]o batista|ant[oô]nio|hil[aá]rio/i.test(s)) ? 1 : 0;
        if (bMajor !== aMajor) return bMajor - aMajor;
        return b.radius - a.radius;
      });

    for (const inter of candidates) {
      if (this.signals.length >= 24) break;
      let tooClose = false;
      for (const s of this.signals) {
        if (Math.hypot(inter.x - s.x, inter.z - s.z) < 65) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const timingGroup = this.signals.length % 2;
      this.signals.push({
        x: inter.x,
        z: inter.z,
        radius: inter.radius,
        phaseOffset: timingGroup === 0 ? 0 : CYCLE_TIME * 0.5,
      });

      // Build 2 cantilevered poles at opposite corners (one controlling N-S, one controlling E-W)
      const configs: Array<{ ox: number; oz: number; rotY: number; mats: LensMaterials }> = [
        { ox: inter.radius + 1.1, oz: inter.radius + 1.1, rotY: 0, mats: this.nsMaterials[timingGroup] },
        { ox: -(inter.radius + 1.1), oz: -(inter.radius + 1.1), rotY: Math.PI * 0.5, mats: this.ewMaterials[timingGroup] },
      ];

      for (const cfg of configs) {
        const rig = new THREE.Group();
        rig.position.set(inter.x + cfg.ox, 0.1, inter.z + cfg.oz);
        rig.rotation.y = cfg.rotY;

        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.y = 2.7;
        rig.add(pole);

        // Eye-level pedestrian crossing signal box (red standing / green walking)
        const pedMats = cfg.mats === this.nsMaterials[timingGroup]
          ? this.nsPedMat[timingGroup]
          : this.ewPedMat[timingGroup];
        const pedBox = new THREE.Mesh(pedBoxGeo, housingMat);
        pedBox.position.set(0, 2.65, -0.2);
        rig.add(pedBox);
        for (const pDir of [1, -1]) {
          const pz = -0.2 + pDir * 0.118;
          const pRot = pDir === 1 ? 0 : Math.PI;
          const pRed = new THREE.Mesh(pedLensGeo, pedMats.red);
          pRed.position.set(0, 2.78, pz);
          pRed.rotation.y = pRot;
          const pGrn = new THREE.Mesh(pedLensGeo, pedMats.green);
          pGrn.position.set(0, 2.52, pz);
          pGrn.rotation.y = pRot;
          rig.add(pRed, pGrn);
        }

        const arm = new THREE.Mesh(armGeo, poleMat);
        arm.position.set(0, 5.2, -1.35);
        rig.add(arm);

        const housing = new THREE.Mesh(boxGeo, housingMat);
        housing.position.set(0, 5.0, -2.55);
        rig.add(housing);

        // Lenses on both front and back faces so traffic in both directions sees the signal clearly
        for (const faceDir of [1, -1]) {
          const zFace = -2.55 + faceDir * 0.148;
          const rotFace = faceDir === 1 ? 0 : Math.PI;
          const lRed = new THREE.Mesh(lensGeo, cfg.mats.red);
          lRed.position.set(0, 5.32, zFace);
          lRed.rotation.y = rotFace;
          const lYel = new THREE.Mesh(lensGeo, cfg.mats.yellow);
          lYel.position.set(0, 5.0, zFace);
          lYel.rotation.y = rotFace;
          const lGrn = new THREE.Mesh(lensGeo, cfg.mats.green);
          lGrn.position.set(0, 4.68, zFace);
          lGrn.rotation.y = rotFace;
          rig.add(lRed, lYel, lGrn);
        }

        this.group.add(rig);
      }
    }

    this.applyStates();
  }

  public update(dt: number): void {
    this.elapsed = (this.elapsed + dt) % CYCLE_TIME;
    this.applyStates();
  }

  private getPhase(offset: number): 'green' | 'yellow' | 'red' {
    const t = (this.elapsed + offset) % CYCLE_TIME;
    if (t < GREEN_TIME) return 'green';
    if (t < GREEN_TIME + YELLOW_TIME) return 'yellow';
    return 'red';
  }

  private applyLens(mats: LensMaterials, phase: 'green' | 'yellow' | 'red'): void {
    mats.red.emissiveIntensity = phase === 'red' ? 2.6 : 0.08;
    mats.red.color.set(phase === 'red' ? '#ef4444' : '#450a0a');

    mats.yellow.emissiveIntensity = phase === 'yellow' ? 2.4 : 0.08;
    mats.yellow.color.set(phase === 'yellow' ? '#f59e0b' : '#422006');

    mats.green.emissiveIntensity = phase === 'green' ? 2.4 : 0.08;
    mats.green.color.set(phase === 'green' ? '#22c55e' : '#052e16');
  }

  private applyStates(): void {
    for (let g = 0; g < 2; g++) {
      const offset = g === 0 ? 0 : CYCLE_TIME * 0.5;
      const nsPhase = this.getPhase(offset);
      const ewPhase = this.getPhase(offset + GREEN_TIME + YELLOW_TIME);
      this.applyLens(this.nsMaterials[g], nsPhase);
      this.applyLens(this.ewMaterials[g], ewPhase);

      // Pedestrian signal is GREEN when cross-traffic is RED
      const nsPedWalk = ewPhase === 'red';
      this.nsPedMat[g].green.emissiveIntensity = nsPedWalk ? 2.4 : 0.08;
      this.nsPedMat[g].green.color.set(nsPedWalk ? '#22c55e' : '#052e16');
      this.nsPedMat[g].red.emissiveIntensity = nsPedWalk ? 0.08 : 2.5;
      this.nsPedMat[g].red.color.set(nsPedWalk ? '#450a0a' : '#ef4444');

      const ewPedWalk = nsPhase === 'red';
      this.ewPedMat[g].green.emissiveIntensity = ewPedWalk ? 2.4 : 0.08;
      this.ewPedMat[g].green.color.set(ewPedWalk ? '#22c55e' : '#052e16');
      this.ewPedMat[g].red.emissiveIntensity = ewPedWalk ? 0.08 : 2.5;
      this.ewPedMat[g].red.color.set(ewPedWalk ? '#450a0a' : '#ef4444');
    }
  }

  public isPedestrianRed(x: number, z: number, dirX: number, dirZ: number): boolean {
    const isNS = Math.abs(dirZ) >= Math.abs(dirX);
    for (let i = 0; i < this.signals.length; i++) {
      const s = this.signals[i];
      const dx = s.x - x;
      const dz = s.z - z;
      const dist = Math.hypot(dx, dz);
      if (dist < s.radius + 0.5 || dist > s.radius + 7.5) continue;
      if (dx * dirX + dz * dirZ < dist * 0.5) continue;
      const crossPhase = isNS
        ? this.getPhase(s.phaseOffset + GREEN_TIME + YELLOW_TIME)
        : this.getPhase(s.phaseOffset);
      return crossPhase !== 'red';
    }
    return false;
  }

  /**
   * Returns true if a vehicle at (x,z) traveling along unit (dirX, dirZ)
   * should brake for a red/yellow light right ahead.
   */
  public shouldStop(x: number, z: number, dirX: number, dirZ: number): boolean {
    const isNS = Math.abs(dirZ) >= Math.abs(dirX);
    for (let i = 0; i < this.signals.length; i++) {
      const s = this.signals[i];
      const dx = s.x - x;
      const dz = s.z - z;
      const dist = Math.hypot(dx, dz);
      const stopMin = s.radius + 1.5;
      const stopMax = s.radius + 13.5;
      if (dist < stopMin || dist > stopMax) continue;

      // Ensure signal is strictly ahead of the vehicle
      const forwardDot = dx * dirX + dz * dirZ;
      if (forwardDot < dist * 0.65) continue;

      const phase = isNS
        ? this.getPhase(s.phaseOffset)
        : this.getPhase(s.phaseOffset + GREEN_TIME + YELLOW_TIME);
      if (phase === 'red' || phase === 'yellow') return true;
    }
    return false;
  }
}
