import * as THREE from 'three';
import { RoadGraph, WalkSegment } from '../world/RoadGraph';
import { TrafficLightSystem } from '../world/TrafficLightSystem';
import { buildCharacterRig, CharacterRig } from './MeshFactory';

interface PedEntity {
  rig: CharacterRig;
  seg: WalkSegment;
  t: number;
  dir: 1 | -1;
  latOffset: number;
  speed: number;
  phase: number;
  isPromenadePed: boolean;
}

const SHIRT_COLORS = [
  '#e05a47', '#1d4ed8', '#3f6212', '#f1ede4', '#0284c7',
  '#d97706', '#f8fafc', '#7c3aed', '#be123c', '#0f766e',
];
const PANTS_COLORS = ['#1e293b', '#334155', '#475569', '#57534e', '#1e3a5f'];
const SKIN_COLORS = ['#e6be9e', '#d7a582', '#b9825d', '#8c5a3c', '#f0d0b4'];
const HAIR_COLORS = ['#1f1613', '#3b2820', '#5a3a29', '#111827'];
const CAP_COLORS = ['#0f172a', '#b91c1c', '#1d4ed8', '#0f766e'];
const BAG_COLORS = ['#f59e0b', '#e11d48', '#0284c7', '#16a34a'];
const HAIR_STYLES: Array<'short' | 'cap' | 'long' | 'curly'> = ['short', 'cap', 'long', 'curly'];

export class PedestrianSystem {
  public readonly group = new THREE.Group();
  public readonly count: number;

  private peds: PedEntity[] = [];
  private roadGraph: RoadGraph;
  private isMobile: boolean;

  constructor(
    roadGraph: RoadGraph,
    isMobile: boolean,
    initialFocusX: number,
    initialFocusZ: number
  ) {
    this.group.name = 'Pedestrians';
    this.roadGraph = roadGraph;
    this.isMobile = isMobile;
    this.count = isMobile ? 38 : 64;

    const promenadeCount = Math.floor(this.count * 0.45);

    for (let i = 0; i < this.count; i++) {
      const isPromenadePed = i < promenadeCount && this.roadGraph.promenadeSegments.length > 0;
      const seg = this.pickSegment(initialFocusX, initialFocusZ, isPromenadePed);
      if (!seg) continue;

      const accessory: 'none' | 'backpack' | 'bag' =
        isPromenadePed && i % 2 === 0
          ? 'bag'
          : i % 3 === 0
          ? 'backpack'
          : 'none';

      const rig = buildCharacterRig({
        shirtColor: SHIRT_COLORS[i % SHIRT_COLORS.length],
        pantsColor: PANTS_COLORS[(i * 3) % PANTS_COLORS.length],
        skinColor: SKIN_COLORS[(i * 2) % SKIN_COLORS.length],
        hairColor: HAIR_COLORS[(i * 5) % HAIR_COLORS.length],
        hairStyle: HAIR_STYLES[i % HAIR_STYLES.length],
        capColor: CAP_COLORS[i % CAP_COLORS.length],
        shoeColor: i % 2 === 0 ? '#1e293b' : '#475569',
        accessory,
        accessoryColor: BAG_COLORS[i % BAG_COLORS.length],
        castShadow: false,
      });

      const dir: 1 | -1 = Math.random() > 0.5 ? 1 : -1;
      const t = Math.random();
      const latOffset = (Math.random() * 2 - 1) * seg.halfSpan;
      const nx = -seg.dirZ;
      const nz = seg.dirX;

      rig.root.position.set(
        seg.ax + (seg.bx - seg.ax) * t + nx * latOffset,
        isPromenadePed ? 0.06 : 0.13,
        seg.az + (seg.bz - seg.az) * t + nz * latOffset
      );
      rig.root.rotation.y = Math.atan2(seg.dirX * dir, seg.dirZ * dir);

      const heightScale = 0.92 + Math.random() * 0.14;
      rig.root.scale.set(heightScale, heightScale, heightScale);

      this.group.add(rig.root);
      this.peds.push({
        rig,
        seg,
        t,
        dir,
        latOffset,
        speed: 1.15 + Math.random() * 0.6,
        phase: Math.random() * Math.PI * 2,
        isPromenadePed,
      });
    }
  }

  private pickSegment(fx: number, fz: number, promenadeOnly: boolean): WalkSegment | null {
    const pool = promenadeOnly && this.roadGraph.promenadeSegments.length > 0
      ? this.roadGraph.promenadeSegments
      : this.roadGraph.walkSegments;
    if (pool.length === 0) return null;
    if (promenadeOnly) return pool[Math.floor(Math.random() * pool.length)];

    for (let attempt = 0; attempt < 26; attempt++) {
      const seg = pool[Math.floor(Math.random() * pool.length)];
      const mx = (seg.ax + seg.bx) * 0.5;
      const mz = (seg.az + seg.bz) * 0.5;
      const d = Math.hypot(mx - fx, mz - fz);
      if (d >= 24 && d <= 165) return seg;
    }

    let best: WalkSegment | null = null;
    let bestD = Infinity;
    for (let i = 0; i < pool.length; i += Math.max(1, Math.floor(pool.length / 80))) {
      const seg = pool[i];
      const mx = (seg.ax + seg.bx) * 0.5;
      const mz = (seg.az + seg.bz) * 0.5;
      const d = Math.hypot(mx - fx, mz - fz);
      if (d < bestD) {
        bestD = d;
        best = seg;
      }
    }
    return best;
  }

  public update(
    dt: number,
    focusX: number,
    focusZ: number,
    playerX: number,
    playerZ: number,
    trafficLights: TrafficLightSystem
  ): void {
    let shadowCount = 0;
    const maxShadows = this.isMobile ? 4 : 10;

    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      const pos = p.rig.root.position;

      const distToFocus = Math.hypot(pos.x - focusX, pos.z - focusZ);
      if (!p.isPromenadePed && distToFocus > 210) {
        const nextSeg = this.pickSegment(focusX, focusZ, false);
        if (nextSeg) {
          p.seg = nextSeg;
          p.t = Math.random();
          p.latOffset = (Math.random() * 2 - 1) * nextSeg.halfSpan;
        }
      }

      // Dynamic crisp cast shadows only on closest pedestrians for locked 60 FPS
      const enableShadow = distToFocus < 28 && shadowCount < maxShadows;
      if (enableShadow) shadowCount++;
      if (p.rig.shadowMeshes[0].castShadow !== enableShadow) {
        for (const m of p.rig.shadowMeshes) m.castShadow = enableShadow;
      }

      // Pause briefly if player is right in front OR pedestrian signal is RED at crosswalk
      const pdx = pos.x - playerX;
      const pdz = pos.z - playerZ;
      const nearPlayer = pdx * pdx + pdz * pdz < 2.2 * 2.2;
      const atRedSignal =
        !p.isPromenadePed &&
        (p.t > 0.85 || p.t < 0.15) &&
        trafficLights.isPedestrianRed(pos.x, pos.z, p.seg.dirX * p.dir, p.seg.dirZ * p.dir);
      const paused = nearPlayer || atRedSignal;

      if (!paused) {
        p.t += ((p.speed * p.dir) / Math.max(1, p.seg.length)) * dt;
        if (p.t >= 1) {
          p.t = 1;
          p.dir = -1;
        } else if (p.t <= 0) {
          p.t = 0;
          p.dir = 1;
        }

        const nx = -p.seg.dirZ;
        const nz = p.seg.dirX;
        pos.x = p.seg.ax + (p.seg.bx - p.seg.ax) * p.t + nx * p.latOffset;
        pos.z = p.seg.az + (p.seg.bz - p.seg.az) * p.t + nz * p.latOffset;
        p.rig.root.rotation.y = Math.atan2(p.seg.dirX * p.dir, p.seg.dirZ * p.dir);

        p.phase += dt * p.speed * 5.8;
        const swing = Math.sin(p.phase) * 0.44;
        p.rig.leftLeg.rotation.x = swing;
        p.rig.rightLeg.rotation.x = -swing;
        p.rig.leftArm.rotation.x = -swing * 0.7;
        p.rig.rightArm.rotation.x = swing * 0.7;
        p.rig.bodyPivot.position.y = Math.abs(Math.cos(p.phase)) * 0.025;
      } else {
        p.rig.leftLeg.rotation.x *= Math.max(0, 1 - dt * 10);
        p.rig.rightLeg.rotation.x *= Math.max(0, 1 - dt * 10);
        p.rig.leftArm.rotation.x *= Math.max(0, 1 - dt * 10);
        p.rig.rightArm.rotation.x *= Math.max(0, 1 - dt * 10);
        p.rig.bodyPivot.position.y *= Math.max(0, 1 - dt * 10);
      }
    }
  }
}
