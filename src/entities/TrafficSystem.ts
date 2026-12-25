import * as THREE from 'three';
import { RoadGraph, VehicleEdge } from '../world/RoadGraph';
import { TrafficLightSystem } from '../world/TrafficLightSystem';
import { DayNightSystem } from '../world/DayNightSystem';
import { buildBusMesh, buildCarMesh } from './MeshFactory';

export type TrafficKind = 'hatch' | 'sedan' | 'pickup' | 'taxi' | 'bus';

interface TrafficVehicle {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  kind: TrafficKind;
  edge: VehicleEdge;
  distOnEdge: number;
  prevNodeId: number;
  speed: number;
  cruiseSpeed: number;
  rotY: number;
  dirX: number;
  dirZ: number;
  radius: number;
  halfLen: number;
  stuckTimer: number;
  isBraking: boolean;
  headlightMat: THREE.MeshStandardMaterial;
  tailMat: THREE.MeshStandardMaterial;
  headlightBeam: THREE.Mesh;
}

export interface MinimapTrafficDot {
  x: number;
  z: number;
  isBus: boolean;
}

const CAR_COLORS = [
  '#dce3ea', // metallic silver
  '#f8fafc', // pearl white
  '#c81e1e', // crimson
  '#1d4ed8', // royal blue
  '#334155', // slate graphite
  '#0f766e', // deep teal
  '#b45309', // bronze amber
];

export class TrafficSystem {
  public readonly group = new THREE.Group();
  public readonly count: number;

  private vehicles: TrafficVehicle[] = [];
  private roadGraph: RoadGraph;

  constructor(
    roadGraph: RoadGraph,
    isMobile: boolean,
    initialFocusX: number,
    initialFocusZ: number
  ) {
    this.group.name = 'AITraffic';
    this.roadGraph = roadGraph;
    this.count = isMobile ? 20 : 32;

    const kinds: TrafficKind[] = ['hatch', 'sedan', 'hatch', 'pickup', 'taxi', 'bus'];

    for (let i = 0; i < this.count; i++) {
      const kind = kinds[i % kinds.length];
      const isBus = kind === 'bus';
      const root = new THREE.Group();

      let wheels: THREE.Mesh[];
      let headlightMat: THREE.MeshStandardMaterial;
      let tailMat: THREE.MeshStandardMaterial;
      let headlightBeam: THREE.Mesh;
      let halfLen: number;
      let radius: number;

      if (isBus) {
        const built = buildBusMesh();
        root.add(built.bodyGroup);
        wheels = built.wheels;
        headlightMat = built.headlightMat;
        tailMat = built.taillightMat;
        headlightBeam = built.headlightBeam;
        halfLen = built.halfLen;
        radius = 1.6;
      } else {
        const color = kind === 'taxi' ? '#facc15' : CAR_COLORS[i % CAR_COLORS.length];
        const built = buildCarMesh(kind, color, false, !isMobile);
        root.add(built.bodyGroup);
        wheels = built.wheels;
        headlightMat = built.headlightMat;
        tailMat = built.taillightMat;
        headlightBeam = built.headlightBeam;
        halfLen = built.halfLen;
        radius = 1.18;
      }

      const startEdge = this.roadGraph.pickSpawnEdgeNear(
        initialFocusX,
        initialFocusZ,
        i < 10 ? 35 : 80,
        i < 10 ? 185 : 320,
        isBus
      );
      if (!startEdge) continue;

      const distOnEdge = Math.random() * Math.max(1, startEdge.length - 4);
      const pose = this.roadGraph.samplePointOnEdge(startEdge, distOnEdge);
      root.position.set(pose.x, 0.025, pose.z);
      root.rotation.y = pose.rotY;

      this.group.add(root);
      const cruiseSpeed = isBus ? 7.8 + Math.random() * 2.2 : 8.5 + Math.random() * 4.5;
      this.vehicles.push({
        group: root,
        wheels,
        kind,
        edge: startEdge,
        distOnEdge,
        prevNodeId: startEdge.from,
        speed: cruiseSpeed * 0.6,
        cruiseSpeed,
        rotY: pose.rotY,
        dirX: pose.dirX,
        dirZ: pose.dirZ,
        radius,
        halfLen,
        stuckTimer: 0,
        isBraking: false,
        headlightMat,
        tailMat,
        headlightBeam,
      });
    }
  }

  private respawn(v: TrafficVehicle, focusX: number, focusZ: number): void {
    const nextEdge = this.roadGraph.pickSpawnEdgeNear(focusX, focusZ, 130, 350, v.kind === 'bus');
    if (!nextEdge) return;
    v.edge = nextEdge;
    v.prevNodeId = nextEdge.from;
    v.distOnEdge = Math.min(nextEdge.length * 0.2, 4);
    v.speed = v.cruiseSpeed * 0.5;
    v.stuckTimer = 0;
    const pose = this.roadGraph.samplePointOnEdge(nextEdge, v.distOnEdge);
    v.group.position.set(pose.x, 0.025, pose.z);
    v.rotY = pose.rotY;
    v.dirX = pose.dirX;
    v.dirZ = pose.dirZ;
    v.group.rotation.y = v.rotY;
  }

  public update(
    dt: number,
    focusX: number,
    focusZ: number,
    playerX: number,
    playerZ: number,
    playerInVehicle: boolean,
    trafficLights: TrafficLightSystem,
    dayNight: DayNightSystem
  ): void {
    const night = dayNight.isNightFactor;

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const pos = v.group.position;

      if (Math.hypot(pos.x - focusX, pos.z - focusZ) > 440) {
        this.respawn(v, focusX, focusZ);
        continue;
      }

      let mustStop = trafficLights.shouldStop(pos.x, pos.z, v.dirX, v.dirZ);

      if (!mustStop) {
        const pdx = playerX - pos.x;
        const pdz = playerZ - pos.z;
        const pDist = Math.hypot(pdx, pdz);
        const stopRange = v.halfLen + (playerInVehicle ? 7.5 : 5.5);
        if (pDist < stopRange && pDist > 0.2) {
          const fwd = pdx * v.dirX + pdz * v.dirZ;
          const lat = Math.abs(-pdx * v.dirZ + pdz * v.dirX);
          if (fwd > 0 && lat < 2.3) {
            mustStop = true;
          }
        }
      }

      let desiredSpeed = mustStop ? 0 : v.cruiseSpeed;
      if (!mustStop) {
        for (let j = 0; j < this.vehicles.length; j++) {
          if (i === j) continue;
          const other = this.vehicles[j];
          const odx = other.group.position.x - pos.x;
          const odz = other.group.position.z - pos.z;
          const oDist = Math.hypot(odx, odz);
          const safeGap = v.halfLen + other.halfLen + 6.5;
          if (oDist > safeGap || oDist < 0.2) continue;

          const fwd = odx * v.dirX + odz * v.dirZ;
          if (fwd <= 0) continue;
          const lat = Math.abs(-odx * v.dirZ + odz * v.dirX);
          if (lat > 2.4) continue;
          const align = v.dirX * other.dirX + v.dirZ * other.dirZ;
          if (align < 0.65) continue;

          const clearDist = oDist - (v.halfLen + other.halfLen);
          if (clearDist < 3.2) {
            desiredSpeed = 0;
            mustStop = true;
          } else {
            desiredSpeed = Math.min(desiredSpeed, other.speed);
          }
          break;
        }
      }

      const prevSpeed = v.speed;
      if (v.speed < desiredSpeed) {
        v.speed = Math.min(desiredSpeed, v.speed + (v.kind === 'bus' ? 4.2 : 6.2) * dt);
      } else {
        v.speed = Math.max(desiredSpeed, v.speed - 11.5 * dt);
      }
      v.isBraking = mustStop || v.speed < prevSpeed - 0.15;
      v.headlightMat.emissiveIntensity = Math.max(0.15, night * 2.1);
      v.tailMat.emissiveIntensity = v.isBraking ? 2.4 : Math.max(0.22, night * 1.1);
      (v.headlightBeam.material as THREE.MeshBasicMaterial).opacity = night * 0.52;

      if (v.speed < 0.25) {
        v.stuckTimer += dt;
        if (v.stuckTimer > 18) {
          this.respawn(v, focusX, focusZ);
          continue;
        }
      } else {
        v.stuckTimer = 0;
      }

      v.distOnEdge += v.speed * dt;
      if (v.distOnEdge >= v.edge.length) {
        const overflow = v.distOnEdge - v.edge.length;
        const nextOptions = this.roadGraph.getNextEdges(v.edge.to, v.prevNodeId, v.kind === 'bus');
        if (nextOptions.length === 0) {
          this.respawn(v, focusX, focusZ);
          continue;
        }
        const chosen = nextOptions[Math.floor(Math.random() * nextOptions.length)];
        v.prevNodeId = v.edge.to;
        v.edge = chosen;
        v.distOnEdge = Math.min(overflow, Math.max(0, chosen.length - 0.5));
      }

      const pose = this.roadGraph.samplePointOnEdge(v.edge, v.distOnEdge);
      const lerpK = Math.min(1, dt * 10);
      pos.x += (pose.x - pos.x) * lerpK;
      pos.z += (pose.z - pos.z) * lerpK;
      v.dirX = pose.dirX;
      v.dirZ = pose.dirZ;

      let diff = pose.rotY - v.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      v.rotY += diff * Math.min(1, dt * 9);
      v.group.rotation.y = v.rotY;

      const wheelRadius = v.kind === 'bus' ? 0.46 : 0.34;
      const roll = (v.speed * dt) / wheelRadius;
      for (const w of v.wheels) w.rotation.x += roll;
    }
  }

  public resolveEntityCollision(x: number, z: number, radius: number): { x: number; z: number; hit: boolean } {
    let rx = x;
    let rz = z;
    let hit = false;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const vx = v.group.position.x;
      const vz = v.group.position.z;
      const checkDist = radius + v.radius;
      const offsets = v.kind === 'bus' ? [-2.4, 0, 2.4] : [-0.85, 0.85];
      for (const off of offsets) {
        const cx = vx + Math.sin(v.rotY) * off;
        const cz = vz + Math.cos(v.rotY) * off;
        const dx = rx - cx;
        const dz = rz - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq < checkDist * checkDist && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const push = checkDist - d;
          rx += (dx / d) * push;
          rz += (dz / d) * push;
          hit = true;
        }
      }
    }
    return { x: rx, z: rz, hit };
  }

  public getMinimapDots(): MinimapTrafficDot[] {
    const dots: MinimapTrafficDot[] = [];
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      dots.push({ x: v.group.position.x, z: v.group.position.z, isBus: v.kind === 'bus' });
    }
    return dots;
  }
}
