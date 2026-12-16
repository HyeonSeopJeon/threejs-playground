import * as THREE from 'three';
import { AspirationMode } from '../engine/i4Physics';
import {
  buildI4CargoPalletMesh,
  buildI4WorkpieceVisual,
} from '../engine/i4WorkpieceMesh';
import { applyTopologyCoordinates } from '../me/meLayoutEngine';
import {
  animateMEStation3D,
  buildMEStation3D,
  MEStation3DHandle,
} from '../me/meStationBuilder3D';
import {
  ApprovedMELayoutPlan,
  computeStationMetrics,
  createDefaultMEStations,
  LayoutTopologyId,
  MEStationDesign,
  MEStationId,
} from '../me/meTypes';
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
  private readonly staticColliders: ColliderBox[] = [];
  private dynamicColliders: ColliderBox[] = [];

  private dynamicLineGroup = new THREE.Group();
  public stationHandles = new Map<MEStationId, MEStation3DHandle>();

  public masterSwitchLamp!: THREE.Mesh;
  public hopperBars: THREE.Mesh[] = [];

  // Dynamic Layout Anchor Coordinates for Simulation & Player Interaction
  public hopperPos = new THREE.Vector3(-12.2, 0, -2.3);
  public hopperDropPos = new THREE.Vector3(-12.2, 0, 0.35);
  public masterSwitchPos = new THREE.Vector3(-9.8, 0, -0.35);
  public stagingPos = new THREE.Vector3(15.3, 0, -0.8);
  public flowPathPoints: Array<{ x: number; z: number }> = [];
  public sublinePathPoints: Array<{ x: number; z: number }> | null = null;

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
    this.group.add(this.dynamicLineGroup);

    this.buildShellAndLighting();
    this.buildFloorMarkings();
    this.buildLogisticsDocks();
    this.buildMezzanineControlRoom();
    this.buildCoronas();
  }

  public get colliders(): ColliderBox[] {
    return [...this.staticColliders, ...this.dynamicColliders];
  }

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

  /**
   * Reconstructs the entire 3D Production Floor using the Shop-Floor ME equipment/manual
   * workstation designs and optimal layout coordinates!
   */
  public applyMELayout(
    plan: ApprovedMELayoutPlan | null,
    aspiration: AspirationMode,
  ): {
    topology: LayoutTopologyId;
    stations: MEStationDesign[];
  } {
    while (this.dynamicLineGroup.children.length > 0) {
      this.dynamicLineGroup.remove(this.dynamicLineGroup.children[0]);
    }
    this.stationHandles.clear();
    this.hopperBars = [];
    this.dynamicColliders = [];

    let topology: LayoutTopologyId = 't_subline_merge';
    let stations: MEStationDesign[];
    let hPos: { x: number; z: number };
    let sPos: { x: number; z: number };

    if (plan && plan.stations.length >= 6) {
      topology = plan.topology;
      stations = plan.stations.map((s) => ({ ...s }));
      hPos = { ...plan.hopperPos };
      sPos = { ...plan.stagingPos };
    } else {
      const fallback = applyTopologyCoordinates(createDefaultMEStations(), 't_subline_merge');
      topology = 't_subline_merge';
      stations = fallback.stations;
      hPos = fallback.hopperPos;
      sPos = fallback.stagingPos;
    }

    this.hopperPos.set(hPos.x, 0, hPos.z);
    this.hopperDropPos.set(hPos.x, 0, hPos.z + 2.35);
    this.masterSwitchPos.set(hPos.x + 1.85, 0, hPos.z + 1.55);
    this.stagingPos.set(sPos.x, 0, sPos.z);

    this.hopperDropCorona.position.set(this.hopperDropPos.x, 0.022, this.hopperDropPos.z);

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

    // 1) Input Raw Aluminum Block Hopper at hopperPos
    const hopperGroup = new THREE.Group();
    hopperGroup.position.set(hPos.x, 0, hPos.z);
    this.dynamicLineGroup.add(hopperGroup);

    const hopperBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.35, 2.1), darkFrameMat);
    hopperBase.position.y = 0.675;
    hopperBase.castShadow = true;
    hopperGroup.add(hopperBase);

    const magazineFrame = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.3, 1.8), steelMat);
    magazineFrame.position.y = 1.95;
    magazineFrame.castShadow = true;
    hopperGroup.add(magazineFrame);

    for (let i = 0; i < 6; i++) {
      const barMat = new THREE.MeshBasicMaterial({ color: '#58c47c' });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.11, 0.06), barMat);
      bar.position.set(0, 0.38 + i * 0.18, 1.07);
      hopperGroup.add(bar);
      this.hopperBars.push(bar);
    }

    this.dynamicColliders.push({
      minX: hPos.x - 1.15,
      maxX: hPos.x + 1.15,
      minZ: hPos.z - 1.15,
      maxZ: hPos.z + 1.15,
      label: 'Raw Block Hopper',
    });

    // 2) Master Line Power Pedestal near Hopper
    const masterPed = this.createControlPedestal('#58c47c');
    masterPed.group.position.copy(this.masterSwitchPos);
    this.masterSwitchLamp = masterPed.lamp;
    this.dynamicLineGroup.add(masterPed.group);

    // 3) Place all 6 Custom-Constructed ME Stations (Full-Auto / Semi-Auto / Manual Craft)
    const byId = new Map<MEStationId, MEStationDesign>();
    for (const st of stations) {
      byId.set(st.id, st);
      const handle = buildMEStation3D(st, aspiration, {
        includeDemoWorkpiece: false,
        includePedestal: true,
      });
      handle.root.position.set(st.x, 0, st.z);
      handle.root.rotation.y = st.rotationY;
      this.dynamicLineGroup.add(handle.root);
      this.stationHandles.set(st.id, handle);

      const m = computeStationMetrics(st);
      const rotSwap = Math.abs(Math.sin(st.rotationY)) > 0.7;
      const hw = (rotSwap ? m.depthM : m.widthM) * 0.46;
      const hd = (rotSwap ? m.widthM : m.depthM) * 0.46;
      this.dynamicColliders.push({
        minX: st.x - hw,
        maxX: st.x + hw,
        minZ: st.z - hd,
        maxZ: st.z + hd,
        label: st.id,
      });
    }

    // 4) Build Connecting Transfer Conveyor / AGV Flow Spine Segments
    const st10 = byId.get('st10_block_cnc')!;
    const st20 = byId.get('st20_head_cnc')!;
    const st30 = byId.get('st30_short_block')!;
    const st40 = byId.get('st40_long_block')!;
    const st50 = byId.get('st50_dress_up')!;
    const st60 = byId.get('st60_eol_test')!;

    if (topology === 't_subline_merge') {
      this.flowPathPoints = [
        { x: hPos.x, z: hPos.z },
        { x: st10.x, z: st10.z },
        { x: st30.x, z: st30.z },
        { x: st40.x, z: st40.z },
        { x: st50.x, z: st50.z },
        { x: st60.x, z: st60.z },
        { x: sPos.x - 1.2, z: st60.z },
      ];
      this.sublinePathPoints = [
        { x: st20.x, z: st20.z },
        { x: st40.x, z: st40.z },
      ];
    } else {
      this.flowPathPoints = [
        { x: hPos.x, z: hPos.z },
        { x: st10.x, z: st10.z },
        { x: st20.x, z: st20.z },
        { x: st30.x, z: st30.z },
        { x: st40.x, z: st40.z },
        { x: st50.x, z: st50.z },
        { x: st60.x, z: st60.z },
        { x: sPos.x - 1.0, z: sPos.z },
      ];
      this.sublinePathPoints = null;
    }

    const beltMat = new THREE.MeshStandardMaterial({
      map: this.textures.conveyor,
      roughness: 0.85,
      metalness: 0.1,
    });

    const buildLinkTrack = (a: { x: number; z: number }, b: { x: number; z: number }) => {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.4) return;
      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      const yaw = Math.atan2(dx, dz);

      const segGroup = new THREE.Group();
      segGroup.position.set(midX, 0, midZ);
      segGroup.rotation.y = yaw;

      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.72, len), darkFrameMat);
      bed.position.y = 0.36;
      segGroup.add(bed);

      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, len), beltMat);
      belt.position.y = 0.76;
      segGroup.add(belt);

      this.dynamicLineGroup.add(segGroup);
    };

    for (let i = 0; i < this.flowPathPoints.length - 1; i++) {
      buildLinkTrack(this.flowPathPoints[i], this.flowPathPoints[i + 1]);
    }
    if (this.sublinePathPoints) {
      buildLinkTrack(this.sublinePathPoints[0], this.sublinePathPoints[1]);
    }

    // 5) Finished Engine Skid Staging Pad at stagingPos
    const padMat = new THREE.MeshStandardMaterial({
      color: '#1e2833',
      roughness: 0.65,
      metalness: 0.3,
    });
    const stagingPad = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 4.2), padMat);
    stagingPad.position.set(sPos.x, 0.04, sPos.z);
    stagingPad.receiveShadow = true;
    this.dynamicLineGroup.add(stagingPad);

    return { topology, stations };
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
    southWall.receiveShadow = true;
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
      colS.castShadow = true;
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

    const laneNorth = new THREE.Mesh(new THREE.PlaneGeometry(34, 0.14), lineYellowMat);
    laneNorth.rotation.x = -Math.PI / 2;
    laneNorth.position.set(0, 0.012, 3.4);
    this.group.add(laneNorth);

    const laneSouth = new THREE.Mesh(new THREE.PlaneGeometry(24, 0.14), lineYellowMat);
    laneSouth.rotation.x = -Math.PI / 2;
    laneSouth.position.set(0, 0.012, 7.6);
    this.group.add(laneSouth);

    for (let x = -14; x <= 14; x += 3.5) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.1), lineYellowMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.012, 5.5);
      this.group.add(dash);
    }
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
    this.staticColliders.push({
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

    this.staticColliders.push({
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
      this.staticColliders.push({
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

    this.staticColliders.push({
      minX: -4.4,
      maxX: 6.7,
      minZ: -10.22,
      maxZ: -9.92,
      label: 'Control Room Glass Rail',
    });
    this.staticColliders.push({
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
    this.hopperDropCorona.position.set(-12.2, 0.022, 0.25);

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

    if (this.masterSwitchLamp) {
      (this.masterSwitchLamp.material as THREE.MeshBasicMaterial).color.set(
        params.linePowered ? '#58c47c' : '#df4b40',
      );
    }

    this.hopperBars.forEach((bar, index) => {
      const lit = index < params.hopperCount;
      (bar.material as THREE.MeshBasicMaterial).color.set(
        lit ? (params.hopperCount <= 1 ? '#e5a93c' : '#58c47c') : '#1c242e',
      );
    });

    // Animate all 6 Placed ME Stations (Automated / Semi-Auto / Manual Craft Operators!)
    const activeMap: Record<MEStationId, { work: boolean; fault: boolean }> = {
      st10_block_cnc: { work: params.cncWorking && params.linePowered, fault: params.cncOverheated },
      st20_head_cnc: { work: params.linePowered && params.beltSpeed > 0, fault: false },
      st30_short_block: { work: params.assemblyWorking && params.linePowered, fault: params.assemblyFaulted },
      st40_long_block: { work: params.assemblyWorking && params.linePowered, fault: params.assemblyFaulted },
      st50_dress_up: { work: params.dressupWorking || (params.linePowered && params.beltSpeed > 0), fault: false },
      st60_eol_test: { work: params.eolWorking, fault: false },
    };

    for (const [id, handle] of this.stationHandles.entries()) {
      const stState = activeMap[id];
      animateMEStation3D(handle, params.dt, params.time, stState.work, stState.fault);
    }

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
