import * as THREE from 'three';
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

  // Animated 3D references
  public pressRam!: THREE.Mesh;
  public pressBeaconMesh!: THREE.Mesh;
  public pressBeaconLight!: THREE.PointLight;

  public robotBaseYaw!: THREE.Group;
  public robotShoulder!: THREE.Group;
  public robotElbow!: THREE.Group;
  public robotTorchTip!: THREE.Object3D;
  public weldArcLight!: THREE.PointLight;
  public welderBeaconMesh!: THREE.Mesh;
  public welderBeaconLight!: THREE.PointLight;

  public scannerBar!: THREE.Mesh;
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
    this.buildAssemblyLine();
    this.buildLogisticsDocks();
    this.buildMezzanineControlRoom();
    this.buildCoronas();
  }

  /**
   * Returns floor height (y) for operator walking up the Mezzanine Control Room stairs.
   */
  public getWalkHeight(x: number, z: number): number {
    // Mezzanine upper deck: x in [-4.6, 6.6], z in [-15.9, -10.1]
    if (x >= -4.6 && x <= 6.6 && z >= -15.9 && z <= -10.1) {
      return 2.6;
    }
    // Steel Stairway ramp: x from -8.4 (y=0) to -4.6 (y=2.6), z in [-12.0, -10.1]
    if (x >= -8.4 && x < -4.6 && z >= -12.0 && z <= -10.1) {
      const t = (x - -8.4) / (-4.6 - -8.4);
      return THREE.MathUtils.clamp(t, 0, 1) * 2.6;
    }
    return 0;
  }

  private buildShellAndLighting(): void {
    // Main Concrete Floor (44m x 34m)
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.textures.floor,
      roughness: 0.78,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 34), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Corrugated Industrial Perimeter Walls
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

    // Lower Hazard Dado Trim along North/West/East walls
    const dadoMat = new THREE.MeshStandardMaterial({
      color: '#1b222c',
      roughness: 0.5,
      metalness: 0.4,
    });
    const northDado = new THREE.Mesh(new THREE.BoxGeometry(44, 1.4, 0.62), dadoMat);
    northDado.position.set(0, 0.7, -16.95);
    this.group.add(northDado);

    // Perimeter Steel I-Beam Columns & Roof Trusses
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

      // Overhead Roof Truss Girder
      const truss = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.65, 33.4), beamMat);
      truss.position.set(x, 9.9, 0);
      this.group.add(truss);
    }

    // Atmospheric Rockstar Foundry Lighting
    const hemi = new THREE.HemisphereLight('#8cb0d4', '#181c22', 0.65);
    this.group.add(hemi);

    // Main Warm Sodium Key Directional Light (with soft shadows)
    const dirLight = new THREE.DirectionalLight('#ffd59e', 1.95);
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

    // Overhead High-Bay Sodium Lamps
    const lampFixtureMat = new THREE.MeshStandardMaterial({
      color: '#192028',
      metalness: 0.7,
      roughness: 0.35,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffcf87' });

    const lampCoords: Array<[number, number, string, number]> = [
      [-13, -3, '#ffbe6b', 16],
      [0, -3, '#ffd28e', 18],
      [12, -3, '#ffbe6b', 16],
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

    // Forklift Main Highway Lane Borders (z = 2.6 and z = 7.4)
    const laneNorth = new THREE.Mesh(new THREE.PlaneGeometry(36, 0.14), lineYellowMat);
    laneNorth.rotation.x = -Math.PI / 2;
    laneNorth.position.set(0, 0.012, 2.5);
    this.group.add(laneNorth);

    const laneSouth = new THREE.Mesh(new THREE.PlaneGeometry(24, 0.14), lineYellowMat);
    laneSouth.rotation.x = -Math.PI / 2;
    laneSouth.position.set(0, 0.012, 7.6);
    this.group.add(laneSouth);

    // Center dashed lane dividers
    for (let x = -14; x <= 14; x += 3.5) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.1), lineYellowMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.012, 5.05);
      this.group.add(dash);
    }

    // Hazard Perimeter Strip under Main Assembly Line
    const hazardApronMat = new THREE.MeshStandardMaterial({
      map: this.textures.hazard,
      roughness: 0.7,
    });
    this.textures.hazard.repeat.set(16, 2);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(26.5, 3.2), hazardApronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(1.0, 0.01, -3.0);
    apron.receiveShadow = true;
    this.group.add(apron);
  }

  private buildAssemblyLine(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      map: this.textures.brushedSteel,
      roughness: 0.42,
      metalness: 0.74,
    });
    const darkFrameMat = new THREE.MeshStandardMaterial({
      color: '#1c232d',
      roughness: 0.52,
      metalness: 0.62,
    });
    const amberPaintMat = new THREE.MeshStandardMaterial({
      color: '#d99326',
      roughness: 0.36,
      metalness: 0.45,
    });

    // 1) Conveyor Bed Spine (x = -11.0 to +13.2, z = -3.0)
    const beltLength = 24.2;
    const beltCenterX = 1.1;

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

    // Side Guide Rails
    for (const side of [-0.72, 0.72]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(beltLength, 0.18, 0.09), steelMat);
      rail.position.set(beltCenterX, 0.9, -3.0 + side);
      this.group.add(rail);
    }

    // Main Conveyor + Machine Spine Collider
    this.colliders.push({
      minX: -12.5,
      maxX: 13.4,
      minZ: -4.45,
      maxZ: -1.65,
      label: 'Assembly Conveyor Spine',
    });

    // 2) Input Raw Steel Hopper (x = -11.4, z = -3.0)
    const hopperGroup = new THREE.Group();
    hopperGroup.position.set(-11.4, 0, -3.0);
    this.group.add(hopperGroup);

    const hopperBase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.35, 2.2), darkFrameMat);
    hopperBase.position.y = 0.675;
    hopperBase.castShadow = true;
    hopperGroup.add(hopperBase);

    const funnel = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 0.75, 1.35, 4, 1),
      steelMat,
    );
    funnel.rotation.y = Math.PI / 4;
    funnel.position.y = 1.95;
    funnel.castShadow = true;
    hopperGroup.add(funnel);

    // Hopper 3D Stock Level LEDs on South face
    for (let i = 0; i < 6; i++) {
      const barMat = new THREE.MeshBasicMaterial({ color: '#58c47c' });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.11, 0.06), barMat);
      bar.position.set(0, 0.38 + i * 0.18, 1.12);
      hopperGroup.add(bar);
      this.hopperBars.push(bar);
    }

    // 3) Master Line Power Pedestal (x = -7.8, z = -1.15)
    const masterPed = this.createControlPedestal('#58c47c');
    masterPed.group.position.set(-7.8, 0, -1.15);
    this.masterSwitchLamp = masterPed.lamp;
    this.group.add(masterPed.group);

    // 4) Station 1: 800-Ton Hydraulic Stamping Press (x = -4.2, z = -3.0)
    const pressGroup = new THREE.Group();
    pressGroup.position.set(-4.2, 0, -3.0);
    this.group.add(pressGroup);

    for (const zOff of [-1.1, 1.1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 4.3, 0.45), darkFrameMat);
      pillar.position.set(0, 2.15, zOff);
      pillar.castShadow = true;
      pressGroup.add(pillar);
    }
    const crown = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.95, 2.8), amberPaintMat);
    crown.position.set(0, 4.45, 0);
    crown.castShadow = true;
    pressGroup.add(crown);

    const pistonRod = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.8, 16), steelMat);
    pistonRod.position.set(0, 3.4, 0);
    pressGroup.add(pistonRod);

    this.pressRam = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 1.35), steelMat);
    this.pressRam.position.set(0, 2.15, 0);
    this.pressRam.castShadow = true;
    pressGroup.add(this.pressRam);

    // Spinning Overheat Warning Beacon on Press Crown
    const pressBeaconMat = new THREE.MeshBasicMaterial({ color: '#3b1515' });
    this.pressBeaconMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.34, 12),
      pressBeaconMat,
    );
    this.pressBeaconMesh.position.set(0, 5.1, 0);
    pressGroup.add(this.pressBeaconMesh);

    this.pressBeaconLight = new THREE.PointLight('#ff3b30', 0, 11, 1.5);
    this.pressBeaconLight.position.set(0, 5.35, 0);
    pressGroup.add(this.pressBeaconLight);

    const pressPed = this.createControlPedestal('#e5a93c');
    pressPed.group.position.set(-4.2, 0, -1.05);
    this.group.add(pressPed.group);

    // 5) Station 2: 6-Axis Articulated Welding Robot Cell (x = +2.8, z = -3.0)
    const robotPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.82, 0.9, 16),
      darkFrameMat,
    );
    robotPedestal.position.set(2.8, 0.45, -4.15);
    robotPedestal.castShadow = true;
    this.group.add(robotPedestal);

    this.robotBaseYaw = new THREE.Group();
    this.robotBaseYaw.position.set(2.8, 0.9, -4.15);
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

    const torch = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.42, 10),
      new THREE.MeshStandardMaterial({ color: '#2b333d', metalness: 0.8, roughness: 0.3 }),
    );
    torch.rotation.x = Math.PI * 0.75;
    torch.position.set(0, -0.14, 1.48);
    this.robotElbow.add(torch);

    this.robotTorchTip = new THREE.Object3D();
    this.robotTorchTip.position.set(0, -0.28, 1.62);
    this.robotElbow.add(this.robotTorchTip);

    this.weldArcLight = new THREE.PointLight('#ffaa3b', 0, 9, 1.6);
    this.robotTorchTip.add(this.weldArcLight);

    // Welder Beacon Pole
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 8), darkFrameMat);
    pole.position.set(4.3, 1.8, -4.1);
    this.group.add(pole);

    this.welderBeaconMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.18, 0.3, 12),
      new THREE.MeshBasicMaterial({ color: '#3b1515' }),
    );
    this.welderBeaconMesh.position.set(4.3, 3.72, -4.1);
    this.group.add(this.welderBeaconMesh);

    this.welderBeaconLight = new THREE.PointLight('#ff3b30', 0, 10, 1.5);
    this.welderBeaconLight.position.set(4.3, 3.95, -4.1);
    this.group.add(this.welderBeaconLight);

    const welderPed = this.createControlPedestal('#e5a93c');
    welderPed.group.position.set(2.8, 0, -1.05);
    this.group.add(welderPed.group);

    // 6) Station 3: Quality Inspection & Coating Tunnel (x = +9.2, z = -3.0)
    const boothGroup = new THREE.Group();
    boothGroup.position.set(9.2, 0, -3.0);
    this.group.add(boothGroup);

    const boothArchTop = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.35, 2.2), steelMat);
    boothArchTop.position.set(0, 2.55, 0);
    boothArchTop.castShadow = true;
    boothGroup.add(boothArchTop);

    for (const zSide of [-0.95, 0.95]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.5, 0.22), darkFrameMat);
      sideWall.position.set(0, 1.25, zSide);
      sideWall.castShadow = true;
      boothGroup.add(sideWall);
    }

    this.scannerBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 1.55),
      new THREE.MeshBasicMaterial({ color: '#59c4ff' }),
    );
    this.scannerBar.position.set(0, 1.95, 0);
    boothGroup.add(this.scannerBar);

    // 7) Finished Palletizer Staging Pad (x = +14.6, z = -1.2)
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

    // West Wall Roll-up Raw Cargo Doors
    for (const zDoor of [7.5, 12.5]) {
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.6, 3.8), doorMat);
      shutter.position.set(-21.65, 2.3, zDoor);
      this.group.add(shutter);
    }

    // Industrial Storage Rack at South-West Corner (x = -19.2, z = 15.0)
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
      label: 'Raw Storage Rack',
    });

    // East Outbound Shipping Semi-Trailer Flatbed & Container Frame (x = 18.8, z = 9.5)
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

    // Loading Ramp leading onto trailer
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
      label: 'Shipping Semi-Trailer',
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

    // Mezzanine Deck: x in [-4.6, 6.6], z in [-16.2, -10.1], height y = 2.6m
    const deck = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.32, 6.2), steelMat);
    deck.position.set(1.0, 2.48, -13.1);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.group.add(deck);

    // Support Columns under Mezzanine (placed cleanly at corners)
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

    // Panoramic Control Room Front Glass Window overlooking factory floor
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(11.0, 2.3, 0.1), glassMat);
    frontGlass.position.set(1.0, 3.78, -10.12);
    this.group.add(frontGlass);

    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.25, 6.2), steelMat);
    roofCap.position.set(1.0, 5.02, -13.1);
    this.group.add(roofCap);

    // Prevent falling through South glass wall while on Mezzanine (thin rail collider)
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

    // Steel Staircase Ramp (x = -8.4 -> -4.6, z = -11.05)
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

    // SCADA Console Desk & Glowing Multi-Monitor Array inside Control Room (x = 1.0, z = -12.4, y = 2.64)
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
    // 1) Dynamic Active Mission Waypoint Corona (GTA-style translucent glowing cylinder)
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

    // 2) Permanent Subtle Drop-Zone Rings (Hopper & Shipping Bay)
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

  public createWorkpieceMesh(stage: WorkpieceStage): THREE.Group {
    const g = new THREE.Group();
    this.applyWorkpieceStageVisual(g, stage);
    return g;
  }

  public applyWorkpieceStageVisual(g: THREE.Group, stage: WorkpieceStage): void {
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }

    if (stage === 'raw_billet') {
      const billet = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.34, 0.56),
        new THREE.MeshStandardMaterial({
          color: '#7d8896',
          metalness: 0.82,
          roughness: 0.35,
        }),
      );
      billet.position.y = 0.17;
      billet.castShadow = true;
      g.add(billet);
    } else if (stage === 'stamped_chassis') {
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.16, 0.72),
        new THREE.MeshStandardMaterial({
          color: '#95a2b3',
          metalness: 0.86,
          roughness: 0.26,
        }),
      );
      base.position.y = 0.08;
      base.castShadow = true;
      g.add(base);

      for (const zSide of [-0.26, 0.26]) {
        const rib = new THREE.Mesh(
          new THREE.BoxGeometry(0.84, 0.22, 0.1),
          base.material,
        );
        rib.position.set(0, 0.24, zSide);
        g.add(rib);
      }
    } else if (stage === 'welded_module') {
      const frameMat = new THREE.MeshStandardMaterial({
        color: '#5f6c7d',
        metalness: 0.78,
        roughness: 0.34,
      });
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.42, 0.74), frameMat);
      block.position.y = 0.21;
      block.castShadow = true;
      g.add(block);

      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 0.82, 12),
        new THREE.MeshStandardMaterial({ color: '#c78a32', metalness: 0.7, roughness: 0.3 }),
      );
      core.rotation.z = Math.PI / 2;
      core.position.y = 0.46;
      g.add(core);
    } else {
      // Finished Heavy Industrial Drive Unit
      const casing = new THREE.Mesh(
        new THREE.BoxGeometry(1.0, 0.56, 0.78),
        new THREE.MeshStandardMaterial({
          color: '#d99326',
          metalness: 0.45,
          roughness: 0.28,
        }),
      );
      casing.position.y = 0.28;
      casing.castShadow = true;
      g.add(casing);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(0.66, 0.14, 0.54),
        new THREE.MeshStandardMaterial({ color: '#1b222c', metalness: 0.6, roughness: 0.4 }),
      );
      cap.position.y = 0.62;
      g.add(cap);
    }
  }

  public createCargoPalletMesh(kind: PalletKind): THREE.Group {
    const g = new THREE.Group();

    const woodMat = new THREE.MeshStandardMaterial({
      color: '#7c5836',
      roughness: 0.85,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.14, 1.12), woodMat);
    base.position.y = 0.07;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    if (kind === 'raw_steel') {
      const ingotMat = new THREE.MeshStandardMaterial({
        color: '#8896a6',
        metalness: 0.84,
        roughness: 0.28,
      });
      for (let i = 0; i < 3; i++) {
        const ingot = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.24, 0.28), ingotMat);
        ingot.position.set(0, 0.26, -0.32 + i * 0.32);
        ingot.castShadow = true;
        g.add(ingot);
      }
    } else {
      const crateMat = new THREE.MeshStandardMaterial({
        color: '#d99326',
        metalness: 0.42,
        roughness: 0.32,
      });
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.68, 0.94), crateMat);
      crate.position.y = 0.48;
      crate.castShadow = true;
      g.add(crate);

      const band = new THREE.Mesh(
        new THREE.BoxGeometry(1.17, 0.12, 0.97),
        new THREE.MeshStandardMaterial({ color: '#171d24', roughness: 0.5 }),
      );
      band.position.y = 0.5;
      g.add(band);
    }

    return g;
  }

  public updateVisuals(params: {
    dt: number;
    time: number;
    beltSpeed: number;
    hopperCount: number;
    linePowered: boolean;
    pressOverheated: boolean;
    welderFaulted: boolean;
    welderActive: boolean;
    waypoint: WaypointInfo | null;
    pallets: CargoPallet[];
  }): void {
    // Scroll conveyor belt tread texture smoothly
    if (params.linePowered && params.beltSpeed > 0) {
      this.textures.conveyor.offset.x -= params.dt * params.beltSpeed * 0.42;
    }

    // Master switch indicator
    (this.masterSwitchLamp.material as THREE.MeshBasicMaterial).color.set(
      params.linePowered ? '#58c47c' : '#df4b40',
    );

    // Hopper stock bars
    this.hopperBars.forEach((bar, index) => {
      const lit = index < params.hopperCount;
      (bar.material as THREE.MeshBasicMaterial).color.set(
        lit ? (params.hopperCount <= 1 ? '#e5a93c' : '#58c47c') : '#1c242e',
      );
    });

    // Press Fault Beacon
    if (params.pressOverheated) {
      const flash = 0.5 + 0.5 * Math.sin(params.time * 12);
      this.pressBeaconLight.intensity = 4 + flash * 10;
      (this.pressBeaconMesh.material as THREE.MeshBasicMaterial).color.set('#ff4d40');
    } else {
      this.pressBeaconLight.intensity = 0;
      (this.pressBeaconMesh.material as THREE.MeshBasicMaterial).color.set('#3b1515');
    }

    // Welder Fault Beacon & Arc Welding Light
    if (params.welderFaulted) {
      const flash = 0.5 + 0.5 * Math.cos(params.time * 12);
      this.welderBeaconLight.intensity = 4 + flash * 10;
      (this.welderBeaconMesh.material as THREE.MeshBasicMaterial).color.set('#ff4d40');
    } else {
      this.welderBeaconLight.intensity = 0;
      (this.welderBeaconMesh.material as THREE.MeshBasicMaterial).color.set('#3b1515');
    }

    if (params.welderActive && !params.welderFaulted) {
      this.weldArcLight.intensity = 4 + Math.random() * 14;
      this.robotBaseYaw.rotation.y = Math.sin(params.time * 5.5) * 0.24;
      this.robotShoulder.rotation.x = 0.42 + Math.sin(params.time * 8) * 0.08;
      this.robotElbow.rotation.x = 0.35 + Math.cos(params.time * 9) * 0.1;
    } else {
      this.weldArcLight.intensity = 0;
      this.robotBaseYaw.rotation.y = THREE.MathUtils.lerp(this.robotBaseYaw.rotation.y, 0, 0.08);
      this.robotShoulder.rotation.x = THREE.MathUtils.lerp(
        this.robotShoulder.rotation.x,
        0.18,
        0.08,
      );
      this.robotElbow.rotation.x = THREE.MathUtils.lerp(this.robotElbow.rotation.x, 0.15, 0.08);
    }

    // Quality Laser Scanner Sweep
    this.scannerBar.position.x = Math.sin(params.time * 2.8) * 0.95;

    // Rockstar Waypoint Corona Pulse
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

    // Sync unpicked pallets
    for (const p of params.pallets) {
      if (!p.pickedUp) {
        p.mesh.position.copy(p.position);
        p.mesh.rotation.y = p.rotationY;
      }
    }
  }
}
