import * as THREE from 'three';
import { ColliderBox, InputState, PalletKind } from '../types';

export class OperatorCharacter {
  public readonly group = new THREE.Group();
  public readonly position = new THREE.Vector3(-7.8, 0, 2.6);
  public heading = Math.PI; // facing North toward Master Control Pedestal initially
  public speed = 0;
  public inForklift = false;
  public carryingKind: PalletKind | null = null;

  private torsoGroup = new THREE.Group();
  private leftArm = new THREE.Group();
  private rightArm = new THREE.Group();
  private leftLeg = new THREE.Group();
  private rightLeg = new THREE.Group();
  private carriedBoxMesh!: THREE.Mesh;
  private walkPhase = 0;

  constructor(scene: THREE.Scene) {
    this.buildCharacterMesh();
    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;
    scene.add(this.group);
  }

  private buildCharacterMesh(): void {
    const jacketMat = new THREE.MeshStandardMaterial({
      color: '#1e2733',
      roughness: 0.72,
    });
    const vestMat = new THREE.MeshStandardMaterial({
      color: '#e5a93c',
      roughness: 0.48,
    });
    const reflectiveMat = new THREE.MeshBasicMaterial({ color: '#e6eef8' });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: '#192029',
      roughness: 0.8,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: '#d8a986',
      roughness: 0.65,
    });
    const helmetMat = new THREE.MeshStandardMaterial({
      color: '#f3c64f',
      roughness: 0.28,
      metalness: 0.15,
    });

    // Legs
    const legGeo = new THREE.BoxGeometry(0.19, 0.74, 0.21);
    const bootGeo = new THREE.BoxGeometry(0.21, 0.14, 0.28);
    const bootMat = new THREE.MeshStandardMaterial({ color: '#111418', roughness: 0.6 });

    const buildLeg = (target: THREE.Group, xOff: number) => {
      target.position.set(xOff, 0.78, 0);
      const legMesh = new THREE.Mesh(legGeo, pantsMat);
      legMesh.position.y = -0.37;
      legMesh.castShadow = true;
      target.add(legMesh);

      const boot = new THREE.Mesh(bootGeo, bootMat);
      boot.position.set(0, -0.71, 0.04);
      target.add(boot);
      this.group.add(target);
    };

    buildLeg(this.leftLeg, -0.14);
    buildLeg(this.rightLeg, 0.14);

    // Torso & High-Vis Vest
    this.torsoGroup.position.set(0, 0.78, 0);
    this.group.add(this.torsoGroup);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.28), vestMat);
    torso.position.y = 0.31;
    torso.castShadow = true;
    this.torsoGroup.add(torso);

    // Reflective safety bands
    for (const yBand of [0.18, 0.36]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.045, 0.3), reflectiveMat);
      strip.position.y = yBand;
      this.torsoGroup.add(strip);
    }

    // Head & Safety Hard Hat
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.26, 0.25), skinMat);
    head.position.set(0, 0.78, 0);
    head.castShadow = true;
    this.torsoGroup.add(head);

    const helmetDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.175, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      helmetMat,
    );
    helmetDome.position.set(0, 0.85, 0);
    helmetDome.castShadow = true;
    this.torsoGroup.add(helmetDome);

    const helmetBrim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.37), helmetMat);
    helmetBrim.position.set(0, 0.85, 0.03);
    this.torsoGroup.add(helmetBrim);

    // Headlamp LED
    const headlamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.05, 0.04),
      new THREE.MeshBasicMaterial({ color: '#fff8d6' }),
    );
    headlamp.position.set(0, 0.9, 0.17);
    this.torsoGroup.add(headlamp);

    // Arms
    const armGeo = new THREE.BoxGeometry(0.15, 0.56, 0.16);
    const buildArm = (target: THREE.Group, xOff: number) => {
      target.position.set(xOff, 0.56, 0);
      const sleeve = new THREE.Mesh(armGeo, jacketMat);
      sleeve.position.y = -0.24;
      sleeve.castShadow = true;
      target.add(sleeve);
      this.torsoGroup.add(target);
    };
    buildArm(this.leftArm, -0.33);
    buildArm(this.rightArm, 0.33);

    // Hand-carried crate visual
    this.carriedBoxMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.32, 0.42),
      new THREE.MeshStandardMaterial({ color: '#8896a6', metalness: 0.7, roughness: 0.3 }),
    );
    this.carriedBoxMesh.position.set(0, 0.26, 0.42);
    this.carriedBoxMesh.visible = false;
    this.carriedBoxMesh.castShadow = true;
    this.torsoGroup.add(this.carriedBoxMesh);
  }

  public setCarrying(kind: PalletKind | null): void {
    this.carryingKind = kind;
    this.carriedBoxMesh.visible = kind !== null;
    if (kind) {
      (this.carriedBoxMesh.material as THREE.MeshStandardMaterial).color.set(
        kind === 'raw_steel' ? '#8896a6' : '#d99326',
      );
    }
  }

  public update(
    dt: number,
    input: InputState,
    cameraYaw: number,
    colliders: ColliderBox[],
    getWalkHeight: (x: number, z: number) => number,
    isRepairing: boolean,
  ): void {
    this.group.visible = !this.inForklift;
    if (this.inForklift) return;

    const mag = Math.min(1, Math.hypot(input.moveX, input.moveY));
    const maxSpeed = input.sprint && !this.carryingKind ? 7.8 : 4.7;

    if (mag > 0.04 && !isRepairing) {
      // Camera-relative world movement direction
      // Camera looks along (-sin(yaw), 0, -cos(yaw))
      const forwardX = -Math.sin(cameraYaw);
      const forwardZ = -Math.cos(cameraYaw);
      const rightX = Math.cos(cameraYaw);
      const rightZ = -Math.sin(cameraYaw);

      const moveWorldX = rightX * input.moveX + forwardX * input.moveY;
      const moveWorldZ = rightZ * input.moveX + forwardZ * input.moveY;

      const targetHeading = Math.atan2(moveWorldX, moveWorldZ);
      this.heading = lerpAngle(this.heading, targetHeading, Math.min(1, dt * 13));
      this.speed = THREE.MathUtils.lerp(this.speed, mag * maxSpeed, Math.min(1, dt * 10));
    } else {
      this.speed = THREE.MathUtils.lerp(this.speed, 0, Math.min(1, dt * 14));
    }

    // Apply horizontal velocity with smooth collider sliding
    if (this.speed > 0.02) {
      const vx = Math.sin(this.heading) * this.speed * dt;
      const vz = Math.cos(this.heading) * this.speed * dt;

      const prevY = this.position.y;
      const nextX = THREE.MathUtils.clamp(this.position.x + vx, -21.0, 21.0);
      if (!this.hitsCollider(nextX, this.position.z, prevY, getWalkHeight, colliders)) {
        this.position.x = nextX;
      }

      const nextZ = THREE.MathUtils.clamp(this.position.z + vz, -16.0, 16.0);
      if (!this.hitsCollider(this.position.x, nextZ, prevY, getWalkHeight, colliders)) {
        this.position.z = nextZ;
      }
    }

    this.position.y = THREE.MathUtils.lerp(
      this.position.y,
      getWalkHeight(this.position.x, this.position.z),
      Math.min(1, dt * 18),
    );

    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;

    // Procedural Limb & Torso Animation
    if (isRepairing) {
      this.walkPhase += dt * 15;
      this.torsoGroup.rotation.x = 0.36;
      this.leftArm.rotation.x = -0.95 + Math.sin(this.walkPhase) * 0.35;
      this.rightArm.rotation.x = -0.95 - Math.sin(this.walkPhase) * 0.35;
      this.leftLeg.rotation.x = 0;
      this.rightLeg.rotation.x = 0;
    } else {
      this.walkPhase += dt * (2.2 + this.speed * 1.65);
      const stride = Math.min(1, this.speed / 5.5) * 0.65;
      this.leftLeg.rotation.x = Math.sin(this.walkPhase) * stride;
      this.rightLeg.rotation.x = -Math.sin(this.walkPhase) * stride;

      this.torsoGroup.rotation.x = Math.min(0.16, this.speed * 0.02);
      if (this.carryingKind) {
        this.leftArm.rotation.x = -1.05;
        this.rightArm.rotation.x = -1.05;
      } else {
        this.leftArm.rotation.x = -Math.sin(this.walkPhase) * stride * 0.85;
        this.rightArm.rotation.x = Math.sin(this.walkPhase) * stride * 0.85;
      }
    }
  }

  private hitsCollider(
    x: number,
    z: number,
    currentY: number,
    getWalkHeight: (px: number, pz: number) => number,
    colliders: ColliderBox[],
  ): boolean {
    // Prevent dropping off 2.6m mezzanine edge without using stairs
    const targetY = getWalkHeight(x, z);
    if (Math.abs(targetY - currentY) > 0.95) {
      return true;
    }

    const r = 0.42;
    for (const c of colliders) {
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        return true;
      }
    }
    return false;
  }
}

function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}
