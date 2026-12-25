import * as THREE from 'three';
import { InputManager } from '../core/InputManager';
import { WorldIndex } from '../world/WorldIndex';
import { buildCharacterRig, CharacterRig } from './MeshFactory';

/**
 * Stylized Clean articulated 3D character controller using the sculpted
 * MeshFactory rig (tapered jacket, neck, oval sculpted head, sneakers, contact shadow).
 */
export class PlayerController {
  public readonly group: THREE.Group;
  public readonly position: THREE.Vector3;
  public rotY = 0;
  public velocityY = 0;
  public isGrounded = true;
  public isMoving = false;
  public inVehicle = false;

  private rig: CharacterRig;
  private walkPhase = 0;
  private readonly radius = 0.48;

  constructor(spawn: { x: number; z: number; rotY: number }) {
    this.position = new THREE.Vector3(spawn.x, 0.08, spawn.z);
    this.rotY = spawn.rotY;

    this.rig = buildCharacterRig({
      shirtColor: '#0f766e',
      innerShirtColor: '#f8fafc',
      pantsColor: '#1e293b',
      skinColor: '#d7a582',
      hairColor: '#241916',
      shoeColor: '#334155',
      hairStyle: 'short',
      hasJacket: true,
      hasGlasses: true,
      castShadow: true,
    });

    this.group = this.rig.root;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.rotY;
  }

  public update(dt: number, input: InputManager, worldIndex: WorldIndex, cameraYaw: number): void {
    if (this.inVehicle) {
      this.group.visible = false;
      this.isMoving = false;
      return;
    }

    const moveMag = Math.hypot(input.moveX, input.moveY);
    this.isMoving = moveMag > 0.08;

    if (this.isMoving) {
      const speed = input.sprint ? 9.0 : 5.0;
      const forwardX = -Math.sin(cameraYaw);
      const forwardZ = -Math.cos(cameraYaw);
      const rightX = Math.cos(cameraYaw);
      const rightZ = -Math.sin(cameraYaw);

      let dirX = forwardX * input.moveY + rightX * input.moveX;
      let dirZ = forwardZ * input.moveY + rightZ * input.moveX;
      const len = Math.hypot(dirX, dirZ);
      if (len > 1e-4) {
        dirX /= len;
        dirZ /= len;
      }
      const scale = Math.min(1, moveMag);

      const nextX = this.position.x + dirX * speed * scale * dt;
      const nextZ = this.position.z + dirZ * speed * scale * dt;
      const resolved = worldIndex.resolveCircleCollision(nextX, nextZ, this.radius);
      this.position.x = resolved.x;
      this.position.z = resolved.z;

      const targetYaw = Math.atan2(dirX, dirZ);
      let diff = targetYaw - this.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.rotY += diff * Math.min(1, dt * 13);

      // Animate walk/sprint cycle
      this.walkPhase += dt * (input.sprint ? 14 : 9.5) * scale;
      const swing = Math.sin(this.walkPhase) * (input.sprint ? 0.68 : 0.46);
      this.rig.leftLeg.rotation.x = swing;
      this.rig.rightLeg.rotation.x = -swing;
      this.rig.leftArm.rotation.x = -swing * 0.85;
      this.rig.rightArm.rotation.x = swing * 0.85;
      this.rig.bodyPivot.position.y = Math.abs(Math.cos(this.walkPhase)) * (input.sprint ? 0.08 : 0.045);
    } else {
      this.rig.leftLeg.rotation.x *= Math.max(0, 1 - dt * 12);
      this.rig.rightLeg.rotation.x *= Math.max(0, 1 - dt * 12);
      this.rig.leftArm.rotation.x *= Math.max(0, 1 - dt * 12);
      this.rig.rightArm.rotation.x *= Math.max(0, 1 - dt * 12);
      this.rig.bodyPivot.position.y *= Math.max(0, 1 - dt * 10);
    }

    if (input.jump && this.isGrounded) {
      this.velocityY = 6.4;
      this.isGrounded = false;
    }
    if (!this.isGrounded) {
      this.velocityY -= 18.5 * dt;
      this.position.y += this.velocityY * dt;
      if (this.position.y <= 0.08) {
        this.position.y = 0.08;
        this.velocityY = 0;
        this.isGrounded = true;
      }
    }

    this.group.position.copy(this.position);
    this.group.rotation.y = this.rotY;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible && !this.inVehicle;
  }

  public getWalkBob(): number {
    return this.isMoving && this.isGrounded ? Math.sin(this.walkPhase * 2) * 0.045 : 0;
  }
}
