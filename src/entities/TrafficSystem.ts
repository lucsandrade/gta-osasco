import * as THREE from 'three';
import { RoadGraph, VehicleEdge } from '../world/RoadGraph';
import { TrafficLightSystem } from '../world/TrafficLightSystem';
import { DayNightSystem } from '../world/DayNightSystem';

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
  tailMat: THREE.MeshStandardMaterial;
}

export interface MinimapTrafficDot {
  x: number;
  z: number;
  isBus: boolean;
}

const CAR_COLORS = [
  '#e2e8f0', // silver
  '#f8fafc', // white
  '#dc2626', // red
  '#2563eb', // royal blue
  '#334155', // graphite
  '#0f766e', // teal
  '#cbd5e1', // light gray
];

export class TrafficSystem {
  public readonly group = new THREE.Group();
  public readonly count: number;

  private vehicles: TrafficVehicle[] = [];
  private roadGraph: RoadGraph;
  private headlightMat: THREE.MeshStandardMaterial;

  constructor(
    roadGraph: RoadGraph,
    isMobile: boolean,
    initialFocusX: number,
    initialFocusZ: number
  ) {
    this.group.name = 'AITraffic';
    this.roadGraph = roadGraph;
    this.count = isMobile ? 20 : 32;

    // Shared materials & geometries
    const trimMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.72 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.14, metalness: 0.6 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.85 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.35, metalness: 0.7 });
    this.headlightMat = new THREE.MeshStandardMaterial({
      color: '#fef9c3',
      emissive: '#fef08a',
      emissiveIntensity: 0.12,
      roughness: 0.25,
    });
    const busWhiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45, metalness: 0.12 });
    const busBlueMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.4 });
    const busTealMat = new THREE.MeshStandardMaterial({ color: '#0d9488', roughness: 0.45 });
    const taxiPaintMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.32, metalness: 0.25 });
    const taxiSignMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fef08a', emissiveIntensity: 0.3 });

    const carWheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10).rotateZ(Math.PI / 2);
    const busWheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.28, 12).rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.24, 6).rotateZ(Math.PI / 2);
    const paintMats = CAR_COLORS.map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.34, metalness: 0.3 })
    );

    const kinds: TrafficKind[] = ['hatch', 'sedan', 'hatch', 'pickup', 'taxi', 'bus'];

    for (let i = 0; i < this.count; i++) {
      const kind = kinds[i % kinds.length];
      const isBus = kind === 'bus';
      const isTaxi = kind === 'taxi';
      const isPickup = kind === 'pickup';
      const isHatch = kind === 'hatch';

      const root = new THREE.Group();
      const wheels: THREE.Mesh[] = [];
      const tailMat = new THREE.MeshStandardMaterial({
        color: '#ef4444',
        emissive: '#dc2626',
        emissiveIntensity: 0.2,
        roughness: 0.3,
      });

      let halfLen = 2.05;
      let radius = 1.25;

      if (isBus) {
        // Osasco municipal bus (white body + blue/teal livery)
        const length = 9.2;
        const width = 2.42;
        halfLen = length * 0.5;
        radius = 1.6;

        const body = new THREE.Mesh(new THREE.BoxGeometry(width, 2.55, length), busWhiteMat);
        body.position.y = 1.68;
        body.castShadow = true;
        body.receiveShadow = true;
        root.add(body);

        const stripeB = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.48, length + 0.02), busBlueMat);
        stripeB.position.y = 1.15;
        root.add(stripeB);

        const stripeT = new THREE.Mesh(new THREE.BoxGeometry(width + 0.05, 0.2, length + 0.03), busTealMat);
        stripeT.position.y = 0.78;
        root.add(stripeT);

        const winBand = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, 0.92, length - 0.6), glassMat);
        winBand.position.y = 2.08;
        root.add(winBand);

        const dest = new THREE.Mesh(
          new THREE.BoxGeometry(1.5, 0.26, 0.08),
          new THREE.MeshStandardMaterial({ color: '#0f172a', emissive: '#f59e0b', emissiveIntensity: 0.9 })
        );
        dest.position.set(0, 2.75, halfLen + 0.02);
        root.add(dest);

        for (const sx of [-0.88, 0.88]) {
          const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.08), this.headlightMat);
          hl.position.set(sx, 0.72, halfLen + 0.02);
          root.add(hl);
          const tl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.22, 0.08), tailMat);
          tl.position.set(sx, 0.82, -halfLen - 0.02);
          root.add(tl);
        }

        const wheelPos: Array<[number, number]> = [
          [-1.18, 2.9], [1.18, 2.9],
          [-1.18, -2.7], [1.18, -2.7],
        ];
        for (const [wx, wz] of wheelPos) {
          const w = new THREE.Mesh(busWheelGeo, wheelMat);
          w.position.set(wx, 0.46, wz);
          root.add(w);
          wheels.push(w);
        }
      } else {
        const length = isPickup ? 4.55 : isHatch ? 3.85 : 4.3;
        const width = isPickup ? 1.82 : 1.74;
        halfLen = length * 0.5;
        radius = 1.18;

        const paint = isTaxi ? taxiPaintMat : paintMats[i % paintMats.length];

        const lower = new THREE.Mesh(new THREE.BoxGeometry(width, 0.58, length), paint);
        lower.position.y = 0.58;
        lower.castShadow = true;
        lower.receiveShadow = true;
        root.add(lower);

        const cabLen = isPickup ? 1.75 : isHatch ? 2.05 : 2.2;
        const cabZ = isPickup ? 0.34 : -0.15;
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(width - 0.22, 0.58, cabLen), paint);
        cabin.position.set(0, 1.12, cabZ);
        cabin.castShadow = true;
        root.add(cabin);

        const glass = new THREE.Mesh(new THREE.BoxGeometry(width - 0.16, 0.44, cabLen - 0.12), glassMat);
        glass.position.set(0, 1.14, cabZ);
        root.add(glass);

        if (isPickup) {
          const bed = new THREE.Mesh(new THREE.BoxGeometry(width - 0.26, 0.12, 1.45), trimMat);
          bed.position.set(0, 0.89, -1.18);
          root.add(bed);
        }

        if (isTaxi) {
          const sign = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.18, 0.22), taxiSignMat);
          sign.position.set(0, 1.5, cabZ);
          root.add(sign);
        }

        for (const sx of [-width * 0.34, width * 0.34]) {
          const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), this.headlightMat);
          hl.position.set(sx, 0.64, halfLen + 0.01);
          root.add(hl);
          const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.15, 0.08), tailMat);
          tl.position.set(sx, 0.64, -halfLen - 0.01);
          root.add(tl);
        }

        const axleZ = length * 0.31;
        const trackX = width * 0.49;
        for (const [wx, wz] of [[-trackX, axleZ], [trackX, axleZ], [-trackX, -axleZ], [trackX, -axleZ]]) {
          const w = new THREE.Mesh(carWheelGeo, wheelMat);
          w.position.set(wx, 0.32, wz);
          const rim = new THREE.Mesh(rimGeo, rimMat);
          w.add(rim);
          root.add(w);
          wheels.push(w);
        }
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
        tailMat,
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
    this.headlightMat.emissiveIntensity = Math.max(0.12, dayNight.isNightFactor * 1.9);

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const pos = v.group.position;

      // Recycle vehicles that wandered far away
      if (Math.hypot(pos.x - focusX, pos.z - focusZ) > 440) {
        this.respawn(v, focusX, focusZ);
        continue;
      }

      let mustStop = trafficLights.shouldStop(pos.x, pos.z, v.dirX, v.dirZ);

      // Yield to player or player's car directly ahead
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

      // Yield to other AI vehicles directly ahead (prevent stacking)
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
      v.tailMat.emissiveIntensity = v.isBraking ? 2.2 : Math.max(0.2, dayNight.isNightFactor * 0.9);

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
      // Smoothly interpolate position & heading across turns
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

      const wheelRadius = v.kind === 'bus' ? 0.46 : 0.32;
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

      // Check front and rear points of long buses, or center for compact cars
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
      dots.push({
        x: v.group.position.x,
        z: v.group.position.z,
        isBus: v.kind === 'bus',
      });
    }
    return dots;
  }
}
