import * as THREE from 'three';
import { CargoPallet, ColliderBox, InputState } from '../types';

export class HeavyForklift {
  public readonly group = new THREE.Group();
  public readonly position = new THREE.Vector3(-12.2, 0, 6.4);
  public heading = -Math.PI * 0.5; // facing West toward Raw Material Dock
  public speed = 0;
  public steerAngle = 0;
  public occupied = false;
  public npcControlled = false;
  public loadedPallet: CargoPallet | null = null;

  private forkCarriage = new THREE.Group();
  private seatedDriverGroup = new THREE.Group();
  private npcDriverGroup = new THREE.Group();
  private rearWheelL!: THREE.Mesh;
  private rearWheelR!: THREE.Mesh;
  private beaconLight!: THREE.PointLight;
  private headlightL!: THREE.PointLight;
  private forkHeight = 0.14;

  constructor(scene: THREE.Scene) {
    this.buildForkliftMesh();
    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;
    scene.add(this.group);
  }

  private buildForkliftMesh(): void {
    const yellowBodyMat = new THREE.MeshStandardMaterial({
      color: '#e09f2d',
      roughness: 0.36,
      metalness: 0.35,
    });
    const charcoalMat = new THREE.MeshStandardMaterial({
      color: '#181e26',
      roughness: 0.55,
      metalness: 0.58,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#677485',
      roughness: 0.38,
      metalness: 0.8,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: '#111418',
      roughness: 0.88,
    });

    // Main Chassis & Heavy Rear Counterweight
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.72, 2.25), yellowBodyMat);
    chassis.position.set(0, 0.56, -0.15);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.group.add(chassis);

    const counterweight = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.82, 0.58), charcoalMat);
    counterweight.position.set(0, 0.62, -1.12);
    counterweight.castShadow = true;
    this.group.add(counterweight);

    // Operator Seat & Steering Column
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.45, 0.52), charcoalMat);
    seat.position.set(0, 1.08, -0.32);
    this.group.add(seat);

    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.62, 10), charcoalMat);
    column.rotation.x = -0.35;
    column.position.set(0, 1.18, 0.32);
    this.group.add(column);

    // Seated Driver Visual (visible when player is driving)
    const driverTorso = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.52, 0.26),
      new THREE.MeshStandardMaterial({ color: '#e5a93c', roughness: 0.5 }),
    );
    driverTorso.position.set(0, 1.38, -0.28);
    this.seatedDriverGroup.add(driverTorso);

    const driverHelmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshStandardMaterial({ color: '#f3c64f', roughness: 0.3 }),
    );
    driverHelmet.position.set(0, 1.78, -0.26);
    this.seatedDriverGroup.add(driverHelmet);
    this.seatedDriverGroup.visible = false;
    this.group.add(this.seatedDriverGroup);

    // Autonomous NPC Driver Visual (cyan safety vest + white helmet)
    const npcTorso = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.52, 0.26),
      new THREE.MeshStandardMaterial({ color: '#399be0', roughness: 0.45 }),
    );
    npcTorso.position.set(0, 1.38, -0.28);
    this.npcDriverGroup.add(npcTorso);

    const npcHelmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshStandardMaterial({ color: '#eef4fa', roughness: 0.28 }),
    );
    npcHelmet.position.set(0, 1.78, -0.26);
    this.npcDriverGroup.add(npcHelmet);
    this.npcDriverGroup.visible = false;
    this.group.add(this.npcDriverGroup);

    // Roll Cage Overhead Guard (ROPS)
    const postGeo = new THREE.BoxGeometry(0.08, 1.32, 0.08);
    const postCoords: Array<[number, number]> = [
      [-0.58, 0.58],
      [0.58, 0.58],
      [-0.58, -0.82],
      [0.58, -0.82],
    ];
    for (const [px, pz] of postCoords) {
      const post = new THREE.Mesh(postGeo, charcoalMat);
      post.position.set(px, 1.56, pz);
      post.castShadow = true;
      this.group.add(post);
    }

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 1.54), charcoalMat);
    roof.position.set(0, 2.22, -0.12);
    roof.castShadow = true;
    this.group.add(roof);

    // Roof Amber Strobe Beacon
    const strobe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.11, 0.18, 10),
      new THREE.MeshBasicMaterial({ color: '#ffb838' }),
    );
    strobe.position.set(0, 2.34, -0.68);
    this.group.add(strobe);

    this.beaconLight = new THREE.PointLight('#ffaa2b', 0, 7, 1.5);
    this.beaconLight.position.set(0, 2.48, -0.68);
    this.group.add(this.beaconLight);

    // Front Headlights
    const lampMat = new THREE.MeshBasicMaterial({ color: '#fff5d6' });
    for (const lx of [-0.48, 0.48]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.08), lampMat);
      lamp.position.set(lx, 1.05, 0.65);
      this.group.add(lamp);
    }
    this.headlightL = new THREE.PointLight('#ffe9ba', 0, 12, 1.35);
    this.headlightL.position.set(0, 1.15, 1.35);
    this.group.add(this.headlightL);

    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 16);
    wheelGeo.rotateZ(Math.PI / 2);

    const frontL = new THREE.Mesh(wheelGeo, tireMat);
    frontL.position.set(-0.68, 0.32, 0.62);
    frontL.castShadow = true;
    this.group.add(frontL);

    const frontR = new THREE.Mesh(wheelGeo, tireMat);
    frontR.position.set(0.68, 0.32, 0.62);
    frontR.castShadow = true;
    this.group.add(frontR);

    this.rearWheelL = new THREE.Mesh(wheelGeo, tireMat);
    this.rearWheelL.position.set(-0.66, 0.32, -0.88);
    this.rearWheelL.castShadow = true;
    this.group.add(this.rearWheelL);

    this.rearWheelR = new THREE.Mesh(wheelGeo, tireMat);
    this.rearWheelR.position.set(0.66, 0.32, -0.88);
    this.rearWheelR.castShadow = true;
    this.group.add(this.rearWheelR);

    // Front Vertical Hydraulic Mast
    for (const mx of [-0.44, 0.44]) {
      const mastRail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.35, 0.14), charcoalMat);
      mastRail.position.set(mx, 1.32, 1.02);
      mastRail.castShadow = true;
      this.group.add(mastRail);
    }

    // Animated Fork Carriage + Dual Steel Tines
    this.forkCarriage.position.set(0, this.forkHeight, 1.12);
    this.group.add(this.forkCarriage);

    const backrest = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.58, 0.08), charcoalMat);
    backrest.position.set(0, 0.32, 0);
    this.forkCarriage.add(backrest);

    for (const fx of [-0.34, 0.34]) {
      const tine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 1.24), steelMat);
      tine.position.set(fx, 0.04, 0.62);
      tine.castShadow = true;
      this.forkCarriage.add(tine);
    }
  }

  public getForkWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    target.set(0, 0, 1.72);
    return target.applyMatrix4(this.group.matrixWorld);
  }

  public attachPallet(pallet: CargoPallet): void {
    this.loadedPallet = pallet;
    pallet.pickedUp = true;
    this.forkCarriage.add(pallet.mesh);
    pallet.mesh.position.set(0, 0.07, 0.66);
    pallet.mesh.rotation.set(0, 0, 0);
  }

  public detachPallet(sceneGroup: THREE.Group, dropX: number, dropZ: number): CargoPallet | null {
    if (!this.loadedPallet) return null;
    const pallet = this.loadedPallet;
    this.loadedPallet = null;
    pallet.pickedUp = false;
    sceneGroup.add(pallet.mesh);
    pallet.position.set(dropX, 0, dropZ);
    pallet.rotationY = this.heading;
    pallet.mesh.position.copy(pallet.position);
    pallet.mesh.rotation.set(0, pallet.rotationY, 0);
    return pallet;
  }

  public applyAutopilotDrive(
    dt: number,
    time: number,
    targetSpeed: number,
    targetSteer: number,
    colliders: ColliderBox[],
  ): { blocked: boolean } {
    this.seatedDriverGroup.visible = false;
    this.npcDriverGroup.visible = this.npcControlled;

    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1, dt * 6));
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, targetSteer, Math.min(1, dt * 8));

    const moving = Math.abs(this.speed) > 0.08 || this.loadedPallet !== null;
    this.beaconLight.intensity = moving ? 2.0 + Math.sin(time * 12) * 1.6 : 0.6;
    this.headlightL.intensity = moving ? 6 : 0;

    let blocked = false;
    if (Math.abs(this.speed) > 0.02) {
      const vx = Math.sin(this.heading) * this.speed * dt;
      const vz = Math.cos(this.heading) * this.speed * dt;
      const nx = THREE.MathUtils.clamp(this.position.x + vx, -20.2, 20.2);
      const nz = THREE.MathUtils.clamp(this.position.z + vz, -9.2, 15.3);

      if (!this.hitsCollider(nx, this.position.z, colliders)) {
        this.position.x = nx;
      } else {
        blocked = true;
      }
      if (!this.hitsCollider(this.position.x, nz, colliders)) {
        this.position.z = nz;
      } else {
        blocked = true;
      }
    }

    this.rearWheelL.rotation.y = -this.steerAngle;
    this.rearWheelR.rotation.y = -this.steerAngle;
    const targetForkY = this.loadedPallet ? 0.62 : 0.12;
    this.forkHeight = THREE.MathUtils.lerp(this.forkHeight, targetForkY, Math.min(1, dt * 6));
    this.forkCarriage.position.y = this.forkHeight;

    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;
    return { blocked };
  }

  public update(
    dt: number,
    time: number,
    input: InputState,
    colliders: ColliderBox[],
  ): { reversing: boolean } {
    this.seatedDriverGroup.visible = this.occupied;
    this.npcDriverGroup.visible = !this.occupied && this.npcControlled;

    if (!this.occupied && this.npcControlled) {
      return { reversing: false };
    }

    if (this.occupied) {
      // Throttle & Braking
      const throttle = input.moveY;
      const steerInput = -input.moveX; // left (+yaw), right (-yaw)

      if (input.brake) {
        this.speed = THREE.MathUtils.lerp(this.speed, 0, Math.min(1, dt * 9));
      } else if (Math.abs(throttle) > 0.05) {
        const targetSpd = throttle > 0 ? throttle * 8.6 : throttle * 4.8;
        this.speed = THREE.MathUtils.lerp(this.speed, targetSpd, Math.min(1, dt * 4.2));
      } else {
        this.speed = THREE.MathUtils.lerp(this.speed, 0, Math.min(1, dt * 3.5));
      }

      this.steerAngle = THREE.MathUtils.lerp(
        this.steerAngle,
        steerInput * 0.58,
        Math.min(1, dt * 10),
      );

      // Rear-steer turning kinematics when rolling
      if (Math.abs(this.speed) > 0.12) {
        const dirSign = this.speed >= 0 ? 1 : -1;
        const speedFactor = Math.min(1, Math.abs(this.speed) / 3.2);
        this.heading += this.steerAngle * dirSign * speedFactor * 2.15 * dt;
      }

      this.beaconLight.intensity = 2.5 + Math.sin(time * 14) * 2.2;
      this.headlightL.intensity = 7;
    } else {
      this.speed = THREE.MathUtils.lerp(this.speed, 0, Math.min(1, dt * 7));
      this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, 0, Math.min(1, dt * 8));
      this.beaconLight.intensity = 0;
      this.headlightL.intensity = 0;
    }

    // Move & Collide
    if (Math.abs(this.speed) > 0.02) {
      const vx = Math.sin(this.heading) * this.speed * dt;
      const vz = Math.cos(this.heading) * this.speed * dt;

      const nx = THREE.MathUtils.clamp(this.position.x + vx, -20.2, 20.2);
      const nz = THREE.MathUtils.clamp(this.position.z + vz, -9.2, 15.3); // stays on ground level

      if (!this.hitsCollider(nx, this.position.z, colliders)) {
        this.position.x = nx;
      } else {
        this.speed *= -0.2;
      }

      if (!this.hitsCollider(this.position.x, nz, colliders)) {
        this.position.z = nz;
      } else {
        this.speed *= -0.2;
      }
    }

    // Animate rear steering wheels & hydraulic fork height
    this.rearWheelL.rotation.y = -this.steerAngle;
    this.rearWheelR.rotation.y = -this.steerAngle;

    const targetForkY = this.loadedPallet ? 0.62 : 0.12;
    this.forkHeight = THREE.MathUtils.lerp(this.forkHeight, targetForkY, Math.min(1, dt * 6));
    this.forkCarriage.position.y = this.forkHeight;

    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;

    return { reversing: this.occupied && this.speed < -0.45 };
  }

  private hitsCollider(x: number, z: number, colliders: ColliderBox[]): boolean {
    const r = 1.05;
    for (const c of colliders) {
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        return true;
      }
    }
    return false;
  }
}
