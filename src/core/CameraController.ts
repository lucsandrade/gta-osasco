import * as THREE from 'three';
import { InputManager } from './InputManager';
import { PlayerController } from '../entities/PlayerController';
import { VehicleEntity } from '../entities/VehicleManager';

export type CameraMode = 'third' | 'first';

export class CameraController {
  public mode: CameraMode = 'third';
  public yaw = 0; // Radians: 0 looks toward -Z (North); Math.PI looks toward +Z (South)
  private pitch = 0.24;
  private dist = 5.4;
  private currentPos = new THREE.Vector3();
  private currentLook = new THREE.Vector3();
  private initialized = false;
  private camera: THREE.PerspectiveCamera;

  constructor(camera: THREE.PerspectiveCamera, initialRotY: number) {
    this.camera = camera;
    this.yaw = initialRotY + Math.PI;
  }

  public toggleMode(): CameraMode {
    this.mode = this.mode === 'third' ? 'first' : 'third';
    return this.mode;
  }

  public update(
    dt: number,
    input: InputManager,
    player: PlayerController,
    vehicle: VehicleEntity | null
  ): void {
    const orbit = input.consumeOrbit();
    if (Math.abs(orbit.dx) > 0 || Math.abs(orbit.dy) > 0) {
      this.yaw -= orbit.dx * 0.0055;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch + orbit.dy * 0.004,
        this.mode === 'first' ? -0.55 : 0.08,
        this.mode === 'first' ? 0.55 : 0.85
      );
    }
    if (orbit.wheel !== 0 && this.mode === 'third') {
      this.dist = THREE.MathUtils.clamp(this.dist + orbit.wheel * 0.65, 3.6, 12.0);
    }

    if (vehicle) {
      // Gently align camera behind driving direction when user isn't dragging
      if (Math.abs(orbit.dx) < 0.5 && Math.abs(vehicle.speed) > 1.2) {
        const desiredYaw = vehicle.rotY + Math.PI;
        let diff = desiredYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * (this.mode === 'first' ? 6.0 : 3.2));
      }

      if (this.mode === 'first') {
        const fwdX = Math.sin(vehicle.rotY);
        const fwdZ = Math.cos(vehicle.rotY);
        const eye = new THREE.Vector3(
          vehicle.position.x + fwdX * 0.45,
          vehicle.position.y + 1.38,
          vehicle.position.z + fwdZ * 0.45
        );
        const look = new THREE.Vector3(
          eye.x + Math.sin(this.yaw + Math.PI) * 18,
          eye.y - Math.sin(this.pitch) * 8,
          eye.z + Math.cos(this.yaw + Math.PI) * 18
        );
        this.camera.position.copy(eye);
        this.camera.lookAt(look);
        const targetFov = 64 + Math.min(10, Math.abs(vehicle.speed) * 0.35);
        this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
        this.camera.updateProjectionMatrix();
        this.initialized = true;
        return;
      }

      const target = new THREE.Vector3(vehicle.position.x, vehicle.position.y + 1.55, vehicle.position.z);
      const chaseDist = Math.max(7.2, this.dist + 1.8) + Math.min(1.6, Math.abs(vehicle.speed) * 0.05);
      const desiredPos = new THREE.Vector3(
        target.x + Math.sin(this.yaw) * Math.cos(this.pitch) * chaseDist,
        target.y + Math.sin(this.pitch) * chaseDist + 0.9,
        target.z + Math.cos(this.yaw) * Math.cos(this.pitch) * chaseDist
      );

      this.smoothApply(dt, desiredPos, target, 60 + Math.min(10, Math.abs(vehicle.speed) * 0.35));
      return;
    }

    // On foot
    if (this.mode === 'first') {
      player.setVisible(false);
      const bob = player.getWalkBob();
      const eye = new THREE.Vector3(
        player.position.x,
        player.position.y + 1.62 + bob,
        player.position.z
      );
      const look = new THREE.Vector3(
        eye.x - Math.sin(this.yaw) * 16,
        eye.y - Math.sin(this.pitch) * 10,
        eye.z - Math.cos(this.yaw) * 16
      );
      this.camera.position.copy(eye);
      this.camera.lookAt(look);
      this.camera.fov += (65 - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
      this.initialized = true;
      return;
    }

    player.setVisible(true);
    const target = new THREE.Vector3(player.position.x, player.position.y + 1.48, player.position.z);
    const desiredPos = new THREE.Vector3(
      target.x + Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist,
      target.y + Math.sin(this.pitch) * this.dist + 0.45,
      target.z + Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist
    );
    this.smoothApply(dt, desiredPos, target, 60);
  }

  private smoothApply(
    dt: number,
    desiredPos: THREE.Vector3,
    targetLook: THREE.Vector3,
    targetFov: number
  ): void {
    if (!this.initialized) {
      this.currentPos.copy(desiredPos);
      this.currentLook.copy(targetLook);
      this.initialized = true;
    } else {
      const k = Math.min(1, dt * 9.5);
      this.currentPos.lerp(desiredPos, k);
      this.currentLook.lerp(targetLook, Math.min(1, dt * 12));
    }
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();
  }
}
