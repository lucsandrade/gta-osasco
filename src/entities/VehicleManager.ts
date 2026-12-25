import * as THREE from 'three';
import { OsascoMapData, VehicleSpawn } from '../types/map';
import { InputManager } from '../core/InputManager';
import { WorldIndex } from '../world/WorldIndex';
import { DayNightSystem } from '../world/DayNightSystem';

export interface VehicleEntity {
  id: number;
  kind: VehicleSpawn['kind'];
  label: string;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  position: THREE.Vector3;
  rotY: number;
  speed: number;
  steerAngle: number;
  maxSpeed: number;
  accel: number;
  halfLen: number;
}

const LABELS: Record<VehicleSpawn['kind'], string> = {
  hatch: 'Hatch Popular',
  sedan: 'Sedan Executivo',
  pickup: 'Picape Urbana',
  taxi: 'Táxi de Osasco',
};

export class VehicleManager {
  public readonly group = new THREE.Group();
  public readonly vehicles: VehicleEntity[] = [];
  public activeVehicle: VehicleEntity | null = null;

  constructor(mapData: OsascoMapData) {
    this.group.name = 'Vehicles';
    mapData.vehicleSpawns.forEach((sp, idx) => {
      const entity = this.createVehicle(idx + 1, sp);
      this.vehicles.push(entity);
      this.group.add(entity.group);
    });
  }

  private createVehicle(id: number, sp: VehicleSpawn): VehicleEntity {
    const root = new THREE.Group();
    root.position.set(sp.x, 0.03, sp.z);
    root.rotation.y = sp.rotY;

    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const isPickup = sp.kind === 'pickup';
    const isHatch = sp.kind === 'hatch';
    const length = isPickup ? 4.7 : isHatch ? 3.95 : 4.45;
    const width = isPickup ? 1.88 : 1.78;
    const halfLen = length * 0.5;

    const paintMat = new THREE.MeshStandardMaterial({
      color: sp.color,
      roughness: 0.32,
      metalness: 0.35,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.72 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.12,
      metalness: 0.65,
    });
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.85 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.75 });
    const headlightMat = new THREE.MeshStandardMaterial({
      color: '#fef9c3',
      emissive: '#fef08a',
      emissiveIntensity: 0.15,
      roughness: 0.25,
    });
    const taillightMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#dc2626',
      emissiveIntensity: 0.25,
      roughness: 0.3,
    });

    // Lower chassis
    const lower = new THREE.Mesh(new THREE.BoxGeometry(width, 0.62, length), paintMat);
    lower.position.y = 0.62;
    lower.castShadow = true;
    lower.receiveShadow = true;
    bodyGroup.add(lower);

    // Bumpers
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.22, 0.22), trimMat);
    fBumper.position.set(0, 0.42, halfLen - 0.05);
    bodyGroup.add(fBumper);
    const rBumper = fBumper.clone();
    rBumper.position.set(0, 0.42, -halfLen + 0.05);
    bodyGroup.add(rBumper);

    // Cabin / greenhouse
    const cabLen = isPickup ? 1.85 : isHatch ? 2.15 : 2.3;
    const cabZ = isPickup ? 0.38 : -0.18;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(width - 0.2, 0.62, cabLen), paintMat);
    cabin.position.set(0, 1.2, cabZ);
    cabin.castShadow = true;
    bodyGroup.add(cabin);

    const glassWrap = new THREE.Mesh(new THREE.BoxGeometry(width - 0.15, 0.46, cabLen - 0.14), glassMat);
    glassWrap.position.set(0, 1.21, cabZ);
    bodyGroup.add(glassWrap);

    if (isPickup) {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(width - 0.24, 0.12, 1.5), trimMat);
      bed.position.set(0, 0.94, -1.25);
      bodyGroup.add(bed);
    }

    if (sp.kind === 'taxi') {
      const taxiSign = new THREE.Mesh(
        new THREE.BoxGeometry(0.58, 0.2, 0.24),
        new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fef08a', emissiveIntensity: 0.4 })
      );
      taxiSign.position.set(0, 1.6, cabZ);
      bodyGroup.add(taxiSign);
    }

    // Headlights & taillights
    for (const sx of [-width * 0.34, width * 0.34]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.08), headlightMat);
      hl.position.set(sx, 0.68, halfLen + 0.01);
      bodyGroup.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.08), taillightMat);
      tl.position.set(sx, 0.68, -halfLen - 0.01);
      bodyGroup.add(tl);
    }

    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.26, 8);
    rimGeo.rotateZ(Math.PI / 2);

    const wheels: THREE.Mesh[] = [];
    const frontWheelPivots: THREE.Group[] = [];
    const axleZ = length * 0.32;
    const trackX = width * 0.49;

    const corners: Array<[number, number, boolean]> = [
      [-trackX, axleZ, true],
      [trackX, axleZ, true],
      [-trackX, -axleZ, false],
      [trackX, -axleZ, false],
    ];

    for (const [wx, wz, isFront] of corners) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.34, wz);
      const tire = new THREE.Mesh(wheelGeo, wheelMat);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, rimMat);
      tire.add(rim);
      pivot.add(tire);
      root.add(pivot);
      wheels.push(tire);
      if (isFront) frontWheelPivots.push(pivot);
    }

    return {
      id,
      kind: sp.kind,
      label: LABELS[sp.kind],
      group: root,
      bodyGroup,
      wheels,
      frontWheelPivots,
      headlightMat,
      taillightMat,
      position: root.position,
      rotY: sp.rotY,
      speed: 0,
      steerAngle: 0,
      maxSpeed: isPickup ? 25 : isHatch ? 26 : 29,
      accel: isHatch ? 15.5 : 14.0,
      halfLen,
    };
  }

  public findNearest(pos: THREE.Vector3, maxDist = 4.6): VehicleEntity | null {
    let best: VehicleEntity | null = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.position.x - pos.x, v.position.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  public enter(vehicle: VehicleEntity): void {
    this.activeVehicle = vehicle;
  }

  public exit(worldIndex: WorldIndex): THREE.Vector3 | null {
    const v = this.activeVehicle;
    if (!v) return null;
    this.activeVehicle = null;
    v.speed *= 0.25;

    // Place player cleanly on driver's left side (or right if blocked)
    const leftX = -Math.cos(v.rotY);
    const leftZ = Math.sin(v.rotY);
    const candLeft = worldIndex.resolveCircleCollision(
      v.position.x + leftX * 1.9,
      v.position.z + leftZ * 1.9,
      0.5
    );
    const exitPos = !candLeft.hit
      ? new THREE.Vector3(candLeft.x, 0.08, candLeft.z)
      : (() => {
          const candRight = worldIndex.resolveCircleCollision(
            v.position.x - leftX * 1.9,
            v.position.z - leftZ * 1.9,
            0.5
          );
          return new THREE.Vector3(candRight.x, 0.08, candRight.z);
        })();
    return exitPos;
  }

  public update(
    dt: number,
    input: InputManager,
    worldIndex: WorldIndex,
    dayNight: DayNightSystem
  ): void {
    const nightGlow = dayNight.isNightFactor;

    for (const v of this.vehicles) {
      const isDriven = v === this.activeVehicle;
      let braking = false;

      if (isDriven) {
        const throttle = input.moveY;
        const steerInput = -input.moveX; // A (+1 left), D (-1 right)

        if (throttle > 0.05) {
          v.speed += v.accel * throttle * dt;
        } else if (throttle < -0.05) {
          if (v.speed > 1.2) {
            v.speed -= 28.0 * Math.abs(throttle) * dt;
            braking = true;
          } else {
            v.speed += 9.5 * throttle * dt;
          }
        } else {
          // Natural coasting drag
          v.speed *= Math.max(0, 1 - dt * 1.65);
        }

        if (input.handbrake) {
          v.speed *= Math.max(0, 1 - dt * 5.2);
          braking = true;
        }

        v.speed = Math.max(-10, Math.min(v.maxSpeed, v.speed));
        if (Math.abs(v.speed) < 0.06 && Math.abs(throttle) < 0.05) v.speed = 0;

        // Smooth speed-sensitive steering
        const targetSteer = steerInput * 0.56;
        v.steerAngle += (targetSteer - v.steerAngle) * Math.min(1, dt * 10);

        const speedFactor = Math.min(1, Math.abs(v.speed) / 6.0);
        const dirSign = v.speed >= 0 ? 1 : -1;
        const driftBoost = input.handbrake ? 1.48 : 1.0;
        const highSpeedTame = 1.0 - Math.min(0.45, Math.abs(v.speed) / 48);
        v.rotY += v.steerAngle * 3.1 * speedFactor * dirSign * driftBoost * highSpeedTame * dt;

        // Subtle body pitch/roll suspension feedback
        const targetPitch = -throttle * 0.028 + (braking ? 0.036 : 0);
        const targetRoll = steerInput * Math.min(1, Math.abs(v.speed) / 14) * 0.055;
        v.bodyGroup.rotation.x += (targetPitch - v.bodyGroup.rotation.x) * Math.min(1, dt * 9);
        v.bodyGroup.rotation.z += (targetRoll - v.bodyGroup.rotation.z) * Math.min(1, dt * 9);
      } else {
        v.speed *= Math.max(0, 1 - dt * 4.5);
        if (Math.abs(v.speed) < 0.08) v.speed = 0;
        v.steerAngle *= Math.max(0, 1 - dt * 8);
        v.bodyGroup.rotation.x *= Math.max(0, 1 - dt * 8);
        v.bodyGroup.rotation.z *= Math.max(0, 1 - dt * 8);
      }

      if (Math.abs(v.speed) > 0.02) {
        const fwdX = Math.sin(v.rotY);
        const fwdZ = Math.cos(v.rotY);
        v.position.x += fwdX * v.speed * dt;
        v.position.z += fwdZ * v.speed * dt;

        // Multi-point building collision (front & rear bumper circles)
        const offset = v.halfLen * 0.56;
        const fx = v.position.x + fwdX * offset;
        const fz = v.position.z + fwdZ * offset;
        const rx = v.position.x - fwdX * offset;
        const rz = v.position.z - fwdZ * offset;

        const cFront = worldIndex.resolveCircleCollision(fx, fz, 1.05);
        const cRear = worldIndex.resolveCircleCollision(rx, rz, 1.05);
        if (cFront.hit || cRear.hit) {
          v.position.x += (cFront.x - fx + cRear.x - rx) * 0.55;
          v.position.z += (cFront.z - fz + cRear.z - rz) * 0.55;
          v.speed *= 0.45;
        }

        // Roll wheels
        const wheelRoll = (v.speed * dt) / 0.34;
        for (const w of v.wheels) w.rotation.x += wheelRoll;
      }

      for (const fp of v.frontWheelPivots) {
        fp.rotation.y = v.steerAngle;
      }

      v.headlightMat.emissiveIntensity = isDriven ? Math.max(0.45, nightGlow * 2.2) : nightGlow * 1.4;
      v.taillightMat.emissiveIntensity = braking ? 2.4 : isDriven ? Math.max(0.45, nightGlow * 1.3) : nightGlow * 0.5;
      v.group.rotation.y = v.rotY;
    }
  }
}
