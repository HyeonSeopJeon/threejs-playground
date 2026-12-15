import * as THREE from 'three';
import { AspirationMode } from '../engine/i4Physics';
import {
  buildI4CargoPalletMesh,
  buildI4WorkpieceVisual,
} from '../engine/i4WorkpieceMesh';
import {
  CargoPallet,
  ColliderBox,
  PalletKind,
  WaypointInfo,
  WorkpieceStage,
} from '../types';
import { FactoryTextures } from './textures';

export class FactoryWorld {
  public readonly group = new THREE.Group();
  public readonly colliders: ColliderBox[] = [];

  // Station 1: OP-10 5-Axis CNC Bore Honing & Deck Milling Center (x = -5.6)
  public cncSpindleHead!: THREE.Group;
  public cncSpinBar!: THREE.Group;
  public cncWorkLight!: THREE.PointLight;
  public cncBeaconMesh!: THREE.Mesh;
  public cncBeaconLight!: THREE.PointLight;

  // Station 2: OP-30 Crankshaft / Pistons / 16V Head Assembly Robot (x = +0.8)
  public robotBaseYaw!: THREE.Group;
  public robotShoulder!: THREE.Group;
  public robotElbow!: THREE.Group;
  public robotToolTip!: THREE.Object3D;
  public assemblyLight!: THREE.PointLight;
  public assemblyBeaconMesh!: THREE.Mesh;
  public assemblyBeaconLight!: THREE.PointLight;

  // Station 3: OP-70 Timing Drive & Turbo/NA Dress-Up Gantry (x = +6.6)
  public dressupGantryHead!: THREE.Group;
  public dressupLampMat!: THREE.MeshBasicMaterial;

  // Station 4: OP-80 EOL Cold-Test Spin & Leak Booth (x = +11.2)
  public scannerBar!: THREE.Mesh;
  public eolPassLampMat!: THREE.MeshBasicMaterial;

  public masterSwitchLamp!: THREE.Mesh;
  public hopperBars: THREE.Mesh[] = [];

  // Rockstar-style 3D Ground Corona Markers
  private waypointCorona!: THREE.Group;
  private waypointCylinderMat!: THREE.MeshBasicMaterial;
  private waypointRingMesh!: THREE.Mesh;

  private hopperDropCorona!: THREE.Mesh;
  private shippingDropCorona!: THREE.Mesh;

  constructor(
    scene: THREE.Scene,
    public readonly textures: FactoryTextures,
  ) {
    scene.add(this.group);
    this.buildShellAndLighting();
    this.buildFloorMarkings();
    this.buildI4EngineAssemblyLine();
    this.buildLogisticsDocks();
    this.buildMezzanineControlRoom();
    this.buildCoronas();
  }

  /**
   * Returns floor height (y) for operator walking up the Mezzanine Control Room stairs.
   */
  public getWalkHeight(x: number, z: number): number {
    if (x >= -4.6 && x <= 6.6 && z >= -15.9 && z <= -10.1) {
      return 2.6;
    }
    if (x >= -8.4 && x < -4.6 && z >= -12.0 && z <= -10.1) {
      const t = (x - -8.4) / (-4.6 - -8.4);
      return THREE.MathUtils.clamp(t, 0, 1) * 2.6;
    }
    return 0;
  }

  private buildShellAndLighting(): void {
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.textures.floor,
      roughness: 0.78,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 34), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({
      map: this.textures.corrugatedWall,
      roughness: 0.62,
      metalness: 0.45,
    });

    const northWall = new THREE.Mesh(new THREE.BoxGeometry(44.4, 10.5, 0.5), wallMat);
    northWall.position.set(0, 5.25, -17);
    northWall.receiveShadow = true;
    this.group.add(northWall);

    const southWall = new THREE.Mesh(new THREE.BoxGeometry(44.4, 10.5, 0.5), wallMat);
    southWall.position.set(0, 5.25, 17);
    this.group.add(southWall);

    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 10.5, 34), wallMat);
    westWall.position.set(-22, 5.25, 0);
    westWall.receiveShadow = true;
    this.group.add(westWall);

    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 10.5, 34), wallMat);
    eastWall.position.set(22, 5.25, 0);
    eastWall.receiveShadow = true;
    this.group.add(eastWall);

    const dadoMat = new THREE.MeshStandardMaterial({
      color: '#1b222c',
      roughness: 0.5,
      metalness: 0.4,
    });
    const northDado = new THREE.Mesh(new THREE.BoxGeometry(44, 1.4, 0.62), dadoMat);
    northDado.position.set(0, 0.7, -16.95);
    this.group.add(northDado);

    const beamMat = new THREE.MeshStandardMaterial({
      color: '#222b36',
      roughness: 0.5,
      metalness: 0.68,
    });
    for (let x = -18; x <= 18; x += 9) {
      const colN = new THREE.Mesh(new THREE.BoxGeometry(0.55, 10.4, 0.55), beamMat);
      colN.position.set(x, 5.2, -16.5);
      colN.castShadow = true;
      this.group.add(colN);

      const colS = new THREE.Mesh(new THREE.BoxGeometry(0.55, 10.4, 0.55), beamMat);
      colS.position.set(x, 5.2, 16.5);
      this.group.add(colS);

      const truss = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.65, 33.4), beamMat);
      truss.position.set(x, 9.9, 0);
      this.group.add(truss);
    }

    const hemi = new THREE.HemisphereLight('#92b7db', '#181c22', 0.68);
    this.group.add(hemi);

    const dirLight = new THREE.DirectionalLight('#ffd7a3', 2.0);
    dirLight.position.set(9, 18, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 48;
    dirLight.shadow.camera.left = -23;
    dirLight.shadow.camera.right = 23;
    dirLight.shadow.camera.top = 19;
    dirLight.shadow.camera.bottom = -19;
    dirLight.shadow.bias = -0.0005;
    this.group.add(dirLight);

    const lampFixtureMat = new THREE.MeshStandardMaterial({
      color: '#192028',
      metalness: 0.7,
      roughness: 0.35,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffcf87' });

    const lampCoords: Array<[number, number, string, number]> = [
      [-13, -3, '#ffbe6b', 16],
      [0, -3, '#ffd28e', 18],
      [12, -3, '#c8e4ff', 17],
      [-14, 9.5, '#9fd0f5', 14],
      [14, 9.5, '#ffbe6b', 15],
    ];

    for (const [lx, lz, hex, intensity] of lampCoords) {
      const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.65, 0.45, 12), lampFixtureMat);
      hood.position.set(lx, 9.3, lz);
      this.group.add(hood);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.55, 12), bulbMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(lx, 9.06, lz);
      this.group.add(lens);

      const pt = new THREE.PointLight(hex, intensity, 22, 1.45);
      pt.position.set(lx, 8.6, lz);
      this.group.add(pt);
    }
  }

  private buildFloorMarkings(): void {
    const lineYellowMat = new THREE.MeshBasicMaterial({
      color: '#d49b35',
      transparent: true,
      opacity: 0.72,
    });

    const laneNorth = new THREE.Mesh(new THREE.PlaneGeometry(36, 0.14), lineYellowMat);
    laneNorth.rotation.x = -Math.PI / 2;
    laneNorth.position.set(0, 0.012, 2.5);
    this.group.add(laneNorth);

    const laneSouth = new THREE.Mesh(new THREE.PlaneGeometry(24, 0.14), lineYellowMat);
    laneSouth.rotation.x = -Math.PI / 2;
    laneSouth.position.set(0, 0.012, 7.6);
    this.group.add(laneSouth);

    for (let x = -14; x <= 14; x += 3.5) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.1), lineYellowMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.012, 5.05);
      this.group.add(dash);
    }

    const hazardApronMat = new THREE.MeshStandardMaterial({
      map: this.textures.hazard,
      roughness: 0.7,
    });
    this.textures.hazard.repeat.set(16, 2);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(27.5, 3.2), hazardApronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(1.2, 0.01, -3.0);
    apron.receiveShadow = true;
    this.group.add(apron);
  }

  private buildI4EngineAssemblyLine(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      map: this.textures.brushedSteel,
      roughness: 0.38,
      metalness: 0.78,
    });
    const darkFrameMat = new THREE.MeshStandardMaterial({
      color: '#1b222c',
      roughness: 0.5,
      metalness: 0.64,
    });
    const amberPaintMat = new THREE.MeshStandardMaterial({
      color: '#d99326',
      roughness: 0.36,
      metalness: 0.45,
    });
    const cyanGlassMat = new THREE.MeshStandardMaterial({
      color: '#6ec4f5',
      transparent: true,
      opacity: 0.22,
      roughness: 0.12,
      metalness: 0.15,
    });

    // 1) Engine Pallet Transfer Conveyor Spine (x = -11.0 to +13.4, z = -3.0)
    const beltLength = 24.6;
    const beltCenterX = 1.2;

    const frameMesh = new THREE.Mesh(new THREE.BoxGeometry(beltLength, 0.78, 1.55), darkFrameMat);
    frameMesh.position.set(beltCenterX, 0.39, -3.0);
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    this.group.add(frameMesh);

    const beltMat = new THREE.MeshStandardMaterial({
      map: this.textures.conveyor,
      roughness: 0.85,
      metalness: 0.1,
    });
    const beltTop = new THREE.Mesh(new THREE.BoxGeometry(beltLength - 0.3, 0.08, 1.26), beltMat);
    beltTop.position.set(beltCenterX, 0.81, -3.0);
    beltTop.receiveShadow = true;
    this.group.add(beltTop);

    for (const side of [-0.72, 0.72]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(beltLength, 0.18, 0.09), steelMat);
      rail.position.set(beltCenterX, 0.9, -3.0 + side);
      this.group.add(rail);
    }

    this.colliders.push({
      minX: -12.6,
      maxX: 13.6,
      minZ: -4.45,
      maxZ: -1.65,
      label: 'I4 Engine Transfer Line',
    });

    // 2) Raw Cast Aluminum Block Feeder / Hopper (x = -11.4, z = -3.0)
    const hopperGroup = new THREE.Group();
    hopperGroup.position.set(-11.4, 0, -3.0);
    this.group.add(hopperGroup);

    const hopperBase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.35, 2.2), darkFrameMat);
    hopperBase.position.y = 0.675;
    hopperBase.castShadow = true;
    hopperGroup.add(hopperBase);

    const magazineFrame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.35, 1.9), steelMat);
    magazineFrame.position.y = 1.95;
    magazineFrame.castShadow = true;
    hopperGroup.add(magazineFrame);

    for (let i = 0; i < 6; i++) {
      const barMat = new THREE.MeshBasicMaterial({ color: '#58c47c' });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.11, 0.06), barMat);
      bar.position.set(0, 0.38 + i * 0.18, 1.12);
      hopperGroup.add(bar);
      this.hopperBars.push(bar);
    }

    // 3) Master I4 Line Power Pedestal (x = -8.2, z = -1.1)
    const masterPed = this.createControlPedestal('#58c47c');
    masterPed.group.position.set(-8.2, 0, -1.1);
    this.masterSwitchLamp = masterPed.lamp;
    this.group.add(masterPed.group);

    // 4) Station 1: OP-10 5-Axis CNC Bore Honing & Deck Milling Cell (x = -5.4, z = -3.0)
    const cncGroup = new THREE.Group();
    cncGroup.position.set(-5.4, 0, -3.0);
    this.group.add(cncGroup);

    // Heavy CNC Enclosure Pillars + Overhead Gantry Bridge
    for (const cx of [-1.25, 1.25]) {
      for (const cz of [-1.05, 1.05]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.85, 0.32), darkFrameMat);
        pillar.position.set(cx, 1.925, cz);
        pillar.castShadow = true;
        cncGroup.add(pillar);
      }
    }
    const cncCrown = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.65, 2.45), amberPaintMat);
    cncCrown.position.set(0, 4.05, 0);
    cncCrown.castShadow = true;
    cncGroup.add(cncCrown);

    // Front & Back Coolant Splash Viewing Glass
    for (const gz of [-1.02, 1.02]) {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.2, 0.06), cyanGlassMat);
      glass.position.set(0, 2.25, gz);
      cncGroup.add(glass);
    }

    // Animated 4-Spindle Vertical Bore Honing Turret Head
    this.cncSpindleHead = new THREE.Group();
    this.cncSpindleHead.position.set(0, 2.65, 0);
    cncGroup.add(this.cncSpindleHead);

    const headBlock = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.55, 0.62), steelMat);
    headBlock.castShadow = true;
    this.cncSpindleHead.add(headBlock);

    this.cncSpinBar = new THREE.Group();
    this.cncSpinBar.position.y = -0.45;
    this.cncSpindleHead.add(this.cncSpinBar);

    // 4 Honing Mandrels matching the 4 I4 Cylinder Bores!
    for (const bx of [-0.3, -0.1, 0.1, 0.3]) {
      const mandrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.68, 12),
        new THREE.MeshStandardMaterial({ color: '#d7e2f0', metalness: 0.92, roughness: 0.16 }),
      );
      mandrel.position.set(bx, 0, 0);
      this.cncSpinBar.add(mandrel);
    }

    this.cncWorkLight = new THREE.PointLight('#6ec8ff', 0, 7, 1.6);
    this.cncWorkLight.position.set(0, 2.1, 0);
    cncGroup.add(this.cncWorkLight);

    this.cncBeaconMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.34, 12),
      new THREE.MeshBasicMaterial({ color: '#3b1515' }),
    );
    this.cncBeaconMesh.position.set(0, 4.55, 0);
    cncGroup.add(this.cncBeaconMesh);

    this.cncBeaconLight = new THREE.PointLight('#ff3b30', 0, 11, 1.5);
    this.cncBeaconLight.position.set(0, 4.8, 0);
    cncGroup.add(this.cncBeaconLight);

    const cncPed = this.createControlPedestal('#e5a93c');
    cncPed.group.position.set(-5.4, 0, -1.05);
    this.group.add(cncPed.group);

    // 5) Station 2: OP-30 6-Axis Crank / Pistons / 16V Head Assembly Robot Cell (x = +0.8, z = -3.0)
    const robotPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.82, 0.9, 16),
      darkFrameMat,
    );
    robotPedestal.position.set(0.8, 0.45, -4.15);
    robotPedestal.castShadow = true;
    this.group.add(robotPedestal);

    this.robotBaseYaw = new THREE.Group();
    this.robotBaseYaw.position.set(0.8, 0.9, -4.15);
    this.group.add(this.robotBaseYaw);

    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.45, 14), amberPaintMat);
    turret.position.y = 0.22;
    turret.castShadow = true;
    this.robotBaseYaw.add(turret);

    this.robotShoulder = new THREE.Group();
    this.robotShoulder.position.set(0, 0.42, 0);
    this.robotBaseYaw.add(this.robotShoulder);

    const lowerArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.55, 0.32), amberPaintMat);
    lowerArm.position.set(0, 0.75, 0);
    lowerArm.castShadow = true;
    this.robotShoulder.add(lowerArm);

    this.robotElbow = new THREE.Group();
    this.robotElbow.position.set(0, 1.48, 0);
    this.robotShoulder.add(this.robotElbow);

    const foreArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 1.55), steelMat);
    foreArm.position.set(0, 0, 0.72);
    foreArm.castShadow = true;
    this.robotElbow.add(foreArm);

    // Multi-Spindle Head-Bolt Nutrunner End Effector
    const nutrunner = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.26, 0.28),
      new THREE.MeshStandardMaterial({ color: '#2b3440', metalness: 0.8, roughness: 0.3 }),
    );
    nutrunner.position.set(0, -0.14, 1.48);
    this.robotElbow.add(nutrunner);

    this.robotToolTip = new THREE.Object3D();
    this.robotToolTip.position.set(0, -0.28, 1.56);
    this.robotElbow.add(this.robotToolTip);

    this.assemblyLight = new THREE.PointLight('#ffaa3b', 0, 9, 1.6);
    this.robotToolTip.add(this.assemblyLight);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 8), darkFrameMat);
    pole.position.set(2.3, 1.8, -4.1);
    this.group.add(pole);

    this.assemblyBeaconMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.18, 0.3, 12),
      new THREE.MeshBasicMaterial({ color: '#3b1515' }),
    );
    this.assemblyBeaconMesh.position.set(2.3, 3.72, -4.1);
    this.group.add(this.assemblyBeaconMesh);

    this.assemblyBeaconLight = new THREE.PointLight('#ff3b30', 0, 10, 1.5);
    this.assemblyBeaconLight.position.set(2.3, 3.95, -4.1);
    this.group.add(this.assemblyBeaconLight);

    const assemblyPed = this.createControlPedestal('#e5a93c');
    assemblyPed.group.position.set(0.8, 0, -1.05);
    this.group.add(assemblyPed.group);

    // 6) Station 3: OP-70 Timing Drive & Turbo/NA Dress-Up Gantry (x = +6.4, z = -3.0)
    const dressGroup = new THREE.Group();
    dressGroup.position.set(6.4, 0, -3.0);
    this.group.add(dressGroup);

    for (const dz of [-1.05, 1.05]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.38, 3.4, 0.32), darkFrameMat);
      col.position.set(0, 1.7, dz);
      col.castShadow = true;
      dressGroup.add(col);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 2.45), steelMat);
    bridge.position.set(0, 3.35, 0);
    bridge.castShadow = true;
    dressGroup.add(bridge);

    this.dressupGantryHead = new THREE.Group();
    this.dressupGantryHead.position.set(0, 2.45, 0);
    dressGroup.add(this.dressupGantryHead);

    const pressHead = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.4, 0.92), amberPaintMat);
    pressHead.castShadow = true;
    this.dressupGantryHead.add(pressHead);

    this.dressupLampMat = new THREE.MeshBasicMaterial({ color: '#58c47c' });
    const dressLamp = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.1), this.dressupLampMat);
    dressLamp.position.set(0, 3.45, 1.24);
    dressGroup.add(dressLamp);

    // 7) Station 4: OP-80 End-of-Line (EOL) Cold-Test Spin & Leak Booth (x = +11.2, z = -3.0)
    const boothGroup = new THREE.Group();
    boothGroup.position.set(11.2, 0, -3.0);
    this.group.add(boothGroup);

    const boothArchTop = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 2.2), steelMat);
    boothArchTop.position.set(0, 2.65, 0);
    boothArchTop.castShadow = true;
    boothGroup.add(boothArchTop);

    for (const zSide of [-0.98, 0.98]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 0.2), darkFrameMat);
      sideWall.position.set(0, 1.3, zSide);
      sideWall.castShadow = true;
      boothGroup.add(sideWall);
    }

    this.scannerBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 1.6),
      new THREE.MeshBasicMaterial({ color: '#59c4ff' }),
    );
    this.scannerBar.position.set(0, 2.05, 0);
    boothGroup.add(this.scannerBar);

    this.eolPassLampMat = new THREE.MeshBasicMaterial({ color: '#58c47c' });
    const eolLamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 0.1), this.eolPassLampMat);
    eolLamp.position.set(0, 2.68, 1.12);
    boothGroup.add(eolLamp);

    // 8) Finished Engine Skid Staging Pad (x = +15.0, z = -1.4)
    const padMat = new THREE.MeshStandardMaterial({
      color: '#1e2833',
      roughness: 0.65,
      metalness: 0.3,
    });
    const stagingPad = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 4.4), padMat);
    stagingPad.position.set(15.0, 0.04, -1.4);
    stagingPad.receiveShadow = true;
    this.group.add(stagingPad);
  }

  private createControlPedestal(lampHex: string): {
    group: THREE.Group;
    lamp: THREE.Mesh;
  } {
    const g = new THREE.Group();
    const standMat = new THREE.MeshStandardMaterial({
      color: '#202833',
      roughness: 0.5,
      metalness: 0.6,
    });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.05, 0.32), standMat);
    post.position.y = 0.525;
    post.castShadow = true;
    g.add(post);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.44), standMat);
    head.position.set(0, 1.1, 0.05);
    head.rotation.x = 0.42;
    head.castShadow = true;
    g.add(head);

    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 10, 10),
      new THREE.MeshBasicMaterial({ color: lampHex }),
    );
    lamp.position.set(0.16, 1.22, 0.02);
    g.add(lamp);

    return { group: g, lamp };
  }

  private buildLogisticsDocks(): void {
    const rackMat = new THREE.MeshStandardMaterial({
      color: '#263342',
      roughness: 0.55,
      metalness: 0.55,
    });
    const doorMat = new THREE.MeshStandardMaterial({
      color: '#34404f',
      roughness: 0.48,
      metalness: 0.65,
    });

    for (const zDoor of [7.5, 12.5]) {
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.6, 3.8), doorMat);
      shutter.position.set(-21.65, 2.3, zDoor);
      this.group.add(shutter);
    }

    const rackGroup = new THREE.Group();
    rackGroup.position.set(-18.2, 0, 15.1);
    this.group.add(rackGroup);
    for (const rx of [-2.2, 0, 2.2]) {
      for (const rz of [-0.6, 0.6]) {
        const upright = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.2, 0.14), rackMat);
        upright.position.set(rx, 2.1, rz);
        rackGroup.add(upright);
      }
    }
    for (const ry of [1.3, 2.7, 4.0]) {
      const shelf = new THREE.Mesh(
        new THREE.BoxGeometry(4.6, 0.12, 1.3),
        new THREE.MeshStandardMaterial({ color: '#c96a2b', roughness: 0.5 }),
      );
      shelf.position.set(0, ry, 0);
      rackGroup.add(shelf);
    }
    this.colliders.push({
      minX: -20.8,
      maxX: -15.6,
      minZ: 14.2,
      maxZ: 16.2,
      label: 'Castings Storage Rack',
    });

    const trailerGroup = new THREE.Group();
    trailerGroup.position.set(19.0, 0, 9.5);
    this.group.add(trailerGroup);

    const bed = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 0.85, 3.4),
      new THREE.MeshStandardMaterial({ color: '#1b2129', roughness: 0.6, metalness: 0.5 }),
    );
    bed.position.set(0, 0.55, 0);
    bed.castShadow = true;
    bed.receiveShadow = true;
    trailerGroup.add(bed);

    const containerHood = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 2.8, 3.3),
      new THREE.MeshStandardMaterial({ color: '#8c3b2b', roughness: 0.52, metalness: 0.35 }),
    );
    containerHood.position.set(0.85, 2.35, 0);
    containerHood.castShadow = true;
    trailerGroup.add(containerHood);

    const ramp = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.16, 3.1),
      new THREE.MeshStandardMaterial({ map: this.textures.hazard, roughness: 0.65 }),
    );
    ramp.rotation.z = 0.28;
    ramp.position.set(-3.1, 0.28, 0);
    trailerGroup.add(ramp);

    this.colliders.push({
      minX: 16.2,
      maxX: 21.9,
      minZ: 7.5,
      maxZ: 11.5,
      label: 'Engine Shipping Semi-Trailer',
    });
  }

  private buildMezzanineControlRoom(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#202934',
      roughness: 0.48,
      metalness: 0.68,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#8ec5eb',
      transparent: true,
      opacity: 0.24,
      roughness: 0.12,
      metalness: 0.2,
    });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.32, 6.2), steelMat);
    deck.position.set(1.0, 2.48, -13.1);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.group.add(deck);

    for (const cx of [-4.3, 1.0, 6.3]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.5, 0.36), steelMat);
      col.position.set(cx, 1.25, -10.25);
      col.castShadow = true;
      this.group.add(col);
      this.colliders.push({
        minX: cx - 0.3,
        maxX: cx + 0.3,
        minZ: -10.55,
        maxZ: -9.95,
      });
    }

    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(11.0, 2.3, 0.1), glassMat);
    frontGlass.position.set(1.0, 3.78, -10.12);
    this.group.add(frontGlass);

    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.25, 6.2), steelMat);
    roofCap.position.set(1.0, 5.02, -13.1);
    this.group.add(roofCap);

    this.colliders.push({
      minX: -4.4,
      maxX: 6.7,
      minZ: -10.22,
      maxZ: -9.92,
      label: 'Control Room Glass Rail',
    });
    this.colliders.push({
      minX: 6.45,
      maxX: 6.8,
      minZ: -16.2,
      maxZ: -10.0,
      label: 'Control Room East Wall',
    });

    const stepCount = 10;
    for (let i = 0; i < stepCount; i++) {
      const t = (i + 0.5) / stepCount;
      const sx = -8.4 + t * 3.8;
      const sy = t * 2.55;
      const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 1.75), steelMat);
      stepMesh.position.set(sx, sy, -11.05);
      stepMesh.castShadow = true;
      this.group.add(stepMesh);
    }

    const desk = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.85, 1.05), steelMat);
    desk.position.set(1.0, 3.06, -12.1);
    this.group.add(desk);

    const screenColors = ['#39a0ed', '#58c47c', '#e5a93c'];
    screenColors.forEach((hex, idx) => {
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.92, 0.56, 0.06),
        new THREE.MeshBasicMaterial({ color: hex }),
      );
      screen.position.set(-0.1 + idx * 1.1, 3.82, -11.95);
      screen.rotation.y = (1 - idx) * 0.18;
      this.group.add(screen);
    });

    const roomLight = new THREE.PointLight('#7ec8ff', 6, 10, 1.4);
    roomLight.position.set(1.0, 4.5, -12.5);
    this.group.add(roomLight);
  }

  private buildCoronas(): void {
    this.waypointCorona = new THREE.Group();
    this.waypointCylinderMat = new THREE.MeshBasicMaterial({
      color: '#f3c64f',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.15, 2.2, 24, 1, true),
      this.waypointCylinderMat,
    );
    cyl.position.y = 1.1;
    this.waypointCorona.add(cyl);

    this.waypointRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.22, 28),
      new THREE.MeshBasicMaterial({
        color: '#f3c64f',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
    );
    this.waypointRingMesh.rotation.x = -Math.PI / 2;
    this.waypointRingMesh.position.y = 0.03;
    this.waypointCorona.add(this.waypointRingMesh);
    this.group.add(this.waypointCorona);

    const makeZoneRing = (color: string, radius: number): THREE.Mesh => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(radius - 0.16, radius, 28),
        new THREE.MeshBasicMaterial({
          color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.55,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.022;
      this.group.add(ring);
      return ring;
    };

    this.hopperDropCorona = makeZoneRing('#58c47c', 1.65);
    this.hopperDropCorona.position.set(-11.4, 0.022, 0.45);

    this.shippingDropCorona = makeZoneRing('#e5a93c', 1.95);
    this.shippingDropCorona.position.set(14.2, 0.022, 9.5);
  }

  public createWorkpieceMesh(
    stage: WorkpieceStage,
    aspiration: AspirationMode,
  ): THREE.Group {
    const g = new THREE.Group();
    this.applyWorkpieceStageVisual(g, stage, aspiration);
    return g;
  }

  public applyWorkpieceStageVisual(
    g: THREE.Group,
    stage: WorkpieceStage,
    aspiration: AspirationMode,
  ): void {
    buildI4WorkpieceVisual(g, stage, aspiration);
  }

  public createCargoPalletMesh(
    kind: PalletKind,
    aspiration: AspirationMode,
  ): THREE.Group {
    return buildI4CargoPalletMesh(kind, aspiration);
  }

  public updateVisuals(params: {
    dt: number;
    time: number;
    beltSpeed: number;
    hopperCount: number;
    linePowered: boolean;
    cncWorking: boolean;
    cncOverheated: boolean;
    assemblyFaulted: boolean;
    assemblyWorking: boolean;
    dressupWorking: boolean;
    eolWorking: boolean;
    waypoint: WaypointInfo | null;
    pallets: CargoPallet[];
  }): void {
    if (params.linePowered && params.beltSpeed > 0) {
      this.textures.conveyor.offset.x -= params.dt * params.beltSpeed * 0.42;
    }

    (this.masterSwitchLamp.material as THREE.MeshBasicMaterial).color.set(
      params.linePowered ? '#58c47c' : '#df4b40',
    );

    this.hopperBars.forEach((bar, index) => {
      const lit = index < params.hopperCount;
      (bar.material as THREE.MeshBasicMaterial).color.set(
        lit ? (params.hopperCount <= 1 ? '#e5a93c' : '#58c47c') : '#1c242e',
      );
    });

    // OP-10 5-Axis CNC Bore Honing Head Animation
    if (params.cncWorking && !params.cncOverheated) {
      const plunge = 0.5 + 0.5 * Math.sin(params.time * 9.5);
      this.cncSpindleHead.position.y = 2.62 - plunge * 0.72;
      for (const mandrel of this.cncSpinBar.children) {
        mandrel.rotation.y += params.dt * 26;
      }
      this.cncWorkLight.intensity = 6.5;
    } else {
      this.cncSpindleHead.position.y = THREE.MathUtils.lerp(
        this.cncSpindleHead.position.y,
        2.75,
        Math.min(1, params.dt * 6),
      );
      this.cncWorkLight.intensity = 0;
    }

    if (params.cncOverheated) {
      const flash = 0.5 + 0.5 * Math.sin(params.time * 12);
      this.cncBeaconLight.intensity = 4 + flash * 10;
      (this.cncBeaconMesh.material as THREE.MeshBasicMaterial).color.set('#ff4d40');
    } else {
      this.cncBeaconLight.intensity = 0;
      (this.cncBeaconMesh.material as THREE.MeshBasicMaterial).color.set('#3b1515');
    }

    // OP-30 6-Axis Crank / Head Assembly Robot Animation
    if (params.assemblyFaulted) {
      const flash = 0.5 + 0.5 * Math.cos(params.time * 12);
      this.assemblyBeaconLight.intensity = 4 + flash * 10;
      (this.assemblyBeaconMesh.material as THREE.MeshBasicMaterial).color.set('#ff4d40');
    } else {
      this.assemblyBeaconLight.intensity = 0;
      (this.assemblyBeaconMesh.material as THREE.MeshBasicMaterial).color.set('#3b1515');
    }

    if (params.assemblyWorking && !params.assemblyFaulted) {
      this.assemblyLight.intensity = 4 + Math.random() * 10;
      this.robotBaseYaw.rotation.y = Math.sin(params.time * 5.2) * 0.24;
      this.robotShoulder.rotation.x = 0.4 + Math.sin(params.time * 8) * 0.08;
      this.robotElbow.rotation.x = 0.34 + Math.cos(params.time * 9) * 0.1;
    } else {
      this.assemblyLight.intensity = 0;
      this.robotBaseYaw.rotation.y = THREE.MathUtils.lerp(this.robotBaseYaw.rotation.y, 0, 0.08);
      this.robotShoulder.rotation.x = THREE.MathUtils.lerp(this.robotShoulder.rotation.x, 0.18, 0.08);
      this.robotElbow.rotation.x = THREE.MathUtils.lerp(this.robotElbow.rotation.x, 0.15, 0.08);
    }

    // OP-70 Timing & Turbo/NA Dress-Up Gantry Head Animation
    const targetDressY = params.dressupWorking ? 2.02 : 2.58;
    this.dressupGantryHead.position.y = THREE.MathUtils.lerp(
      this.dressupGantryHead.position.y,
      targetDressY,
      Math.min(1, params.dt * 7),
    );
    this.dressupLampMat.color.set(params.dressupWorking ? '#f3c64f' : '#58c47c');

    // OP-80 EOL Cold-Test Scanner Sweep
    this.scannerBar.position.x = Math.sin(params.time * (params.eolWorking ? 6.5 : 2.4)) * 0.92;
    this.eolPassLampMat.color.set(params.eolWorking ? '#59c4ff' : '#58c47c');

    // Waypoint Corona Pulse
    if (params.waypoint) {
      this.waypointCorona.visible = true;
      this.waypointCorona.position.set(params.waypoint.x, 0, params.waypoint.z);
      const hexMap: Record<WaypointInfo['color'], string> = {
        yellow: '#f3c64f',
        green: '#58c47c',
        red: '#df4b40',
        cyan: '#59a9d4',
      };
      const col = hexMap[params.waypoint.color];
      this.waypointCylinderMat.color.set(col);
      (this.waypointRingMesh.material as THREE.MeshBasicMaterial).color.set(col);
      const s = 1 + Math.sin(params.time * 4.5) * 0.08;
      this.waypointCorona.scale.set(s, 1, s);
    } else {
      this.waypointCorona.visible = false;
    }

    for (const p of params.pallets) {
      if (!p.pickedUp) {
        p.mesh.position.copy(p.position);
        p.mesh.rotation.y = p.rotationY;
      }
    }
  }
}
