import * as THREE from 'three';
import { RoadGraph, WalkSegment } from '../world/RoadGraph';

interface PedEntity {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  seg: WalkSegment;
  t: number; // 0..1 along segment
  dir: 1 | -1;
  latOffset: number;
  speed: number;
  phase: number;
  isPromenadePed: boolean;
}

const SHIRT_COLORS = [
  '#e05a47', // coral
  '#1d4ed8', // royal blue
  '#3f6212', // olive
  '#f1ede4', // cream
  '#0284c7', // sky blue
  '#d97706', // mustard
  '#f8fafc', // white
  '#7c3aed', // violet
  '#be123c', // crimson
  '#0f766e', // teal
];
const PANTS_COLORS = ['#1e293b', '#334155', '#475569', '#57534e', '#1e3a5f'];
const SKIN_COLORS = ['#e6be9e', '#d7a582', '#b9825d', '#8c5a3c', '#f0d0b4'];
const HAIR_COLORS = ['#1f1613', '#3b2820', '#5a3a29', '#111827'];

export class PedestrianSystem {
  public readonly group = new THREE.Group();
  public readonly count: number;

  private peds: PedEntity[] = [];
  private roadGraph: RoadGraph;

  constructor(
    roadGraph: RoadGraph,
    isMobile: boolean,
    initialFocusX: number,
    initialFocusZ: number
  ) {
    this.group.name = 'Pedestrians';
    this.roadGraph = roadGraph;
    this.count = isMobile ? 38 : 64;

    // Shared geometries (smooth Stylized Clean silhouette, zero voxel blocks)
    const torsoGeo = new THREE.CapsuleGeometry(0.18, 0.34, 4, 8);
    const headGeo = new THREE.SphereGeometry(0.15, 10, 8);
    const hairGeo = new THREE.SphereGeometry(0.158, 9, 7, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const limbLegGeo = new THREE.CapsuleGeometry(0.068, 0.4, 3, 6).translate(0, -0.26, 0);
    const limbArmGeo = new THREE.CapsuleGeometry(0.055, 0.32, 3, 6).translate(0, -0.18, 0);
    const bagGeo = new THREE.BoxGeometry(0.24, 0.32, 0.14);
    const shadowGeo = new THREE.CircleGeometry(0.32, 10).rotateX(-Math.PI / 2);

    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#0f172a',
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const bagMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 });

    const shirtMats = SHIRT_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.72 }));
    const pantsMats = PANTS_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
    const skinMats = SKIN_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.74 }));
    const hairMats = HAIR_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 }));

    const promenadeCount = Math.floor(this.count * 0.45);

    for (let i = 0; i < this.count; i++) {
      const isPromenadePed = i < promenadeCount && this.roadGraph.promenadeSegments.length > 0;
      const seg = this.pickSegment(initialFocusX, initialFocusZ, isPromenadePed);
      if (!seg) continue;

      const root = new THREE.Group();
      const sMat = shirtMats[i % shirtMats.length];
      const pMat = pantsMats[(i * 3) % pantsMats.length];
      const skMat = skinMats[(i * 2) % skinMats.length];
      const hMat = hairMats[(i * 5) % hairMats.length];

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.position.y = 0.08;
      root.add(shadow);

      const torso = new THREE.Mesh(torsoGeo, sMat);
      torso.position.y = 0.98;
      torso.scale.set(1.05, 1, 0.72);
      root.add(torso);

      const head = new THREE.Mesh(headGeo, skMat);
      head.position.y = 1.42;
      root.add(head);

      const hair = new THREE.Mesh(hairGeo, hMat);
      hair.position.set(0, 1.44, -0.01);
      root.add(hair);

      if (i % 3 === 0) {
        const bag = new THREE.Mesh(bagGeo, bagMat);
        bag.position.set(0, 1.0, -0.17);
        root.add(bag);
      }

      const leftLeg = new THREE.Mesh(limbLegGeo, pMat);
      leftLeg.position.set(-0.095, 0.68, 0);
      const rightLeg = new THREE.Mesh(limbLegGeo, pMat);
      rightLeg.position.set(0.095, 0.68, 0);

      const leftArm = new THREE.Mesh(limbArmGeo, sMat);
      leftArm.position.set(-0.24, 1.2, 0);
      const rightArm = new THREE.Mesh(limbArmGeo, sMat);
      rightArm.position.set(0.24, 1.2, 0);

      root.add(leftLeg, rightLeg, leftArm, rightArm);

      const dir: 1 | -1 = Math.random() > 0.5 ? 1 : -1;
      const t = Math.random();
      const latOffset = (Math.random() * 2 - 1) * seg.halfSpan;
      const nx = -seg.dirZ;
      const nz = seg.dirX;

      root.position.set(
        seg.ax + (seg.bx - seg.ax) * t + nx * latOffset,
        isPromenadePed ? 0.06 : 0.13,
        seg.az + (seg.bz - seg.az) * t + nz * latOffset
      );
      root.rotation.y = Math.atan2(seg.dirX * dir, seg.dirZ * dir);

      // Slight height variation
      const heightScale = 0.92 + Math.random() * 0.14;
      root.scale.set(heightScale, heightScale, heightScale);

      this.group.add(root);
      this.peds.push({
        group: root,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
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

    if (promenadeOnly) {
      return pool[Math.floor(Math.random() * pool.length)];
    }

    // Prefer nearby sidewalks (30m..165m around focus point)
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

  public update(dt: number, focusX: number, focusZ: number, playerX: number, playerZ: number): void {
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      const pos = p.group.position;

      // Recycle sidewalk pedestrians as player explores Osasco
      if (!p.isPromenadePed && Math.hypot(pos.x - focusX, pos.z - focusZ) > 210) {
        const nextSeg = this.pickSegment(focusX, focusZ, false);
        if (nextSeg) {
          p.seg = nextSeg;
          p.t = Math.random();
          p.latOffset = (Math.random() * 2 - 1) * nextSeg.halfSpan;
        }
      }

      // Pause briefly if player is right in front of the pedestrian
      const pdx = pos.x - playerX;
      const pdz = pos.z - playerZ;
      const paused = pdx * pdx + pdz * pdz < 2.2 * 2.2;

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
        p.group.rotation.y = Math.atan2(p.seg.dirX * p.dir, p.seg.dirZ * p.dir);

        p.phase += dt * p.speed * 5.8;
        const swing = Math.sin(p.phase) * 0.45;
        p.leftLeg.rotation.x = swing;
        p.rightLeg.rotation.x = -swing;
        p.leftArm.rotation.x = -swing * 0.72;
        p.rightArm.rotation.x = swing * 0.72;
      } else {
        p.leftLeg.rotation.x *= Math.max(0, 1 - dt * 10);
        p.rightLeg.rotation.x *= Math.max(0, 1 - dt * 10);
        p.leftArm.rotation.x *= Math.max(0, 1 - dt * 10);
        p.rightArm.rotation.x *= Math.max(0, 1 - dt * 10);
      }
    }
  }
}
