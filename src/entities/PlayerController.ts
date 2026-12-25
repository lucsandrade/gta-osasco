import * as THREE from 'three';
import { InputManager } from '../core/InputManager';
import { WorldIndex } from '../world/WorldIndex';

/**
 * Stylized Clean articulated 3D character controller (smooth capsule/rounded forms,
 * zero Minecraft voxel look). Camera-relative movement with wall-sliding collision.
 */
export class PlayerController {
  public readonly group: THREE.Group;
  public readonly position: THREE.Vector3;
  public rotY = Math.PI;
  public velocityY = 0;
  public isGrounded = true;
  public isMoving = false;
  public inVehicle = false;

  private leftLeg: THREE.Group;
  private rightLeg: THREE.Group;
  private leftArm: THREE.Group;
  private rightArm: THREE.Group;
  private bodyPivot: THREE.Group;
  private walkPhase = 0;
  private readonly radius = 0.48;

  constructor(spawn: { x: number; z: number; rotY: number }) {
    this.position = new THREE.Vector3(spawn.x, 0.08, spawn.z);
    this.rotY = spawn.rotY;

    this.group = new THREE.Group();
    this.group.position.copy(this.position);
    this.group.rotation.y = this.rotY;

    this.bodyPivot = new THREE.Group();
    this.group.add(this.bodyPivot);

    const skinMat = new THREE.MeshStandardMaterial({ color: '#d7a582', roughness: 0.72 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.65 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.75 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.6 });
    const hairMat = new THREE.MeshStandardMaterial({ color: '#271c19', roughness: 0.85 });

    // Torso (smooth capsule jacket + inner shirt accent)
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.38, 6, 12), jacketMat);
    torso.position.y = 1.08;
    torso.scale.set(1.08, 1, 0.72);
    torso.castShadow = true;
    this.bodyPivot.add(torso);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.14), shirtMat);
    stripe.position.set(0, 1.09, 0.1);
    this.bodyPivot.add(stripe);

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 14, 12), skinMat);
    head.position.y = 1.56;
    head.castShadow = true;
    this.bodyPivot.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.185, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
    hair.position.set(0, 1.58, -0.015);
    hair.castShadow = true;
    this.bodyPivot.add(hair);

    // Subtle sunglasses / eyes direction indicator on front (+Z)
    const glasses = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.06, 0.05),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.25, metalness: 0.6 })
    );
    glasses.position.set(0, 1.57, 0.155);
    this.bodyPivot.add(glasses);

    // Limbs helper
    const makeLeg = (xOff: number): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(xOff, 0.78, 0);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.46, 5, 8), pantsMat);
      leg.position.y = -0.34;
      leg.castShadow = true;
      pivot.add(leg);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.24), shoeMat);
      shoe.position.set(0, -0.71, 0.045);
      shoe.castShadow = true;
      pivot.add(shoe);
      return pivot;
    };

    const makeArm = (xOff: number): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(xOff, 1.32, 0);
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.34, 5, 8), jacketMat);
      sleeve.position.y = -0.22;
      sleeve.castShadow = true;
      pivot.add(sleeve);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), skinMat);
      hand.position.y = -0.45;
      pivot.add(hand);
      return pivot;
    };

    this.leftLeg = makeLeg(-0.125);
    this.rightLeg = makeLeg(0.125);
    this.leftArm = makeArm(-0.31);
    this.rightArm = makeArm(0.31);
    this.bodyPivot.add(this.leftLeg, this.rightLeg, this.leftArm, this.rightArm);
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
      const swing = Math.sin(this.walkPhase) * (input.sprint ? 0.72 : 0.48);
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.85;
      this.rightArm.rotation.x = swing * 0.85;
      this.bodyPivot.position.y = Math.abs(Math.cos(this.walkPhase)) * (input.sprint ? 0.09 : 0.05);
    } else {
      this.leftLeg.rotation.x *= Math.max(0, 1 - dt * 12);
      this.rightLeg.rotation.x *= Math.max(0, 1 - dt * 12);
      this.leftArm.rotation.x *= Math.max(0, 1 - dt * 12);
      this.rightArm.rotation.x *= Math.max(0, 1 - dt * 12);
      this.bodyPivot.position.y *= Math.max(0, 1 - dt * 10);
    }

    // Jump & gravity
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
