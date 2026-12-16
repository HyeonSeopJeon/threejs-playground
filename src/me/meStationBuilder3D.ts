import * as THREE from 'three';
import { AspirationMode } from '../engine/i4Physics';
import { buildI4WorkpieceVisual } from '../engine/i4WorkpieceMesh';
import { WorkpieceStage } from '../types';
import {
  computeStationMetrics,
  ME_STATION_CATALOG,
  MEStationDesign,
  MEStationId,
} from './meTypes';

export interface MEStation3DHandle {
  id: MEStationId;
  root: THREE.Group;
  design: MEStationDesign;
  // Animated sub-nodes
  spindleHead?: THREE.Group;
  spindleMandrels?: THREE.Group;
  robotYaw?: THREE.Group;
  robotShoulder?: THREE.Group;
  robotElbow?: THREE.Group;
  gantryActuator?: THREE.Group;
  scannerBar?: THREE.Mesh;
  workers: Array<{
    torso: THREE.Group;
    leftArm: THREE.Group;
    rightArm: THREE.Group;
    phaseOffset: number;
  }>;
  andonRedMat?: THREE.MeshBasicMaterial;
  andonAmberMat?: THREE.MeshBasicMaterial;
  andonGreenMat?: THREE.MeshBasicMaterial;
  beaconLight?: THREE.PointLight;
  workLight?: THREE.PointLight;
}

const STAGE_BY_STATION: Record<MEStationId, WorkpieceStage> = {
  st10_block_cnc: 'machined_block',
  st20_head_cnc: 'machined_block',
  st30_short_block: 'long_block_assy',
  st40_long_block: 'long_block_assy',
  st50_dress_up: 'dressed_i4_engine',
  st60_eol_test: 'tested_i4_engine',
};

/**
 * Constructs a complete 3D Production Equipment Cell OR Manual/Semi-Auto Operator Workstation
 * from a Shop-Floor MEStationDesign specification.
 */
export function buildMEStation3D(
  design: MEStationDesign,
  aspiration: AspirationMode,
  options: { includeDemoWorkpiece?: boolean; includePedestal?: boolean } = {},
): MEStation3DHandle {
  const root = new THREE.Group();
  root.name = design.id;

  const cat = ME_STATION_CATALOG.find((c) => c.id === design.id)!;
  const metrics = computeStationMetrics(design);

  const handle: MEStation3DHandle = {
    id: design.id,
    root,
    design: { ...design },
    workers: [],
  };

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: '#1d242e',
    roughness: 0.52,
    metalness: 0.65,
  });
  const brushedSteelMat = new THREE.MeshStandardMaterial({
    color: '#8e9cab',
    roughness: 0.32,
    metalness: 0.82,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: '#d99326',
    roughness: 0.36,
    metalness: 0.45,
  });
  const cyanMat = new THREE.MeshStandardMaterial({
    color: '#3f86b5',
    roughness: 0.42,
    metalness: 0.5,
  });
  const safetyGlassMat = new THREE.MeshStandardMaterial({
    color: '#7ac7f5',
    transparent: true,
    opacity: 0.22,
    roughness: 0.12,
    metalness: 0.15,
  });

  const W = metrics.widthM;
  const D = metrics.depthM;

  // 1) Station Floor Footprint Zone Pad (color-coded by Wet Machining / Clean Assembly / Test QC)
  const zoneColor =
    cat.zoneCategory === 'wet_machining'
      ? '#1a2736'
      : cat.zoneCategory === 'clean_assembly'
        ? '#1b2a24'
        : '#29241b';
  const basePad = new THREE.Mesh(
    new THREE.BoxGeometry(W, 0.04, D),
    new THREE.MeshStandardMaterial({ color: zoneColor, roughness: 0.78, metalness: 0.2 }),
  );
  basePad.position.y = 0.02;
  basePad.receiveShadow = true;
  root.add(basePad);

  // 2) Feeding Interface & Central Worktable / Conveyor Bed (center y = 0.82)
  if (design.feeding === 'transfer_conveyor') {
    const convFrame = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.96, 0.76, 1.15),
      darkSteelMat,
    );
    convFrame.position.y = 0.4;
    convFrame.castShadow = true;
    convFrame.receiveShadow = true;
    root.add(convFrame);

    for (let rx = -W * 0.42; rx <= W * 0.42; rx += 0.28) {
      const roller = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 1.04, 10),
        brushedSteelMat,
      );
      roller.rotation.x = Math.PI / 2;
      roller.position.set(rx, 0.81, 0);
      root.add(roller);
    }
  } else {
    // Stationary Heavy Ergonomic Assembly Bench / Platen
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.78, 1.05), darkSteelMat);
    bench.position.y = 0.41;
    bench.castShadow = true;
    root.add(bench);

    const topPlate = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 1.12), brushedSteelMat);
    topPlate.position.y = 0.81;
    root.add(topPlate);

    if (design.feeding === 'agv_kitting') {
      // Side Docked AGV / Sub-Part Kitting Dolly Cart
      const agv = new THREE.Group();
      agv.position.set(-W * 0.32, 0, D * 0.3);
      const agvBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 0.56), cyanMat);
      agvBody.position.y = 0.16;
      agvBody.castShadow = true;
      agv.add(agvBody);
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.48), amberMat);
      tray.position.y = 0.39;
      agv.add(tray);
      root.add(agv);
    }
  }

  if (design.feeding === 'hoist_rail') {
    const railBeam = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, 0.14, 0.16), amberMat);
    railBeam.position.set(0, 3.35, 0);
    root.add(railBeam);
  }

  // 3) Fixture / Jig Hardware at Work Center (0, 0.84, 0)
  if (design.fixture === 'hydraulic_auto') {
    for (const sideZ of [-0.46, 0.46]) {
      const cyl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.18), amberMat);
      cyl.position.set(0, 0.92, sideZ);
      root.add(cyl);
    }
  } else if (design.fixture === 'rollover_stand') {
    for (const sideX of [-0.64, 0.64]) {
      const aFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.42), cyanMat);
      aFrame.position.set(sideX, 1.05, 0);
      root.add(aFrame);
    }
  } else {
    // Manual red-handle toggle clamps
    for (const cx of [-0.54, 0.54]) {
      const clamp = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 0.26, 8),
        new THREE.MeshStandardMaterial({ color: '#d9483b', roughness: 0.4 }),
      );
      clamp.position.set(cx, 0.95, 0.38);
      clamp.rotation.x = 0.35;
      root.add(clamp);
    }
  }

  // Optional Demo I4 Workpiece inside Station (used in ME Studio preview!)
  if (options.includeDemoWorkpiece) {
    const wp = new THREE.Group();
    buildI4WorkpieceVisual(wp, STAGE_BY_STATION[design.id], aspiration);
    wp.position.set(0, 0.84, 0);
    root.add(wp);
  }

  // 4) Core Equipment OR Manual Workstation Construction by AutomationGrade!
  const isMachining = design.id === 'st10_block_cnc' || design.id === 'st20_head_cnc';
  const isEol = design.id === 'st60_eol_test';

  if (design.grade === 'full_auto') {
    if (isMachining) {
      // Enclosed 5-Axis Gantry CNC Center
      for (const px of [-W * 0.38, W * 0.38]) {
        for (const pz of [-D * 0.36, D * 0.36]) {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.26, 3.4, 0.26), darkSteelMat);
          col.position.set(px, 1.7, pz);
          col.castShadow = true;
          root.add(col);
        }
      }
      const crown = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.54, D * 0.82), amberMat);
      crown.position.set(0, 3.55, 0);
      crown.castShadow = true;
      root.add(crown);

      for (const gz of [-D * 0.35, D * 0.35]) {
        const glass = new THREE.Mesh(
          new THREE.BoxGeometry(W * 0.68, 1.85, 0.05),
          safetyGlassMat,
        );
        glass.position.set(0, 2.0, gz);
        root.add(glass);
      }

      const spindleHead = new THREE.Group();
      spindleHead.position.set(0, 2.45, 0);
      const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.48, 0.56), brushedSteelMat);
      headBox.castShadow = true;
      spindleHead.add(headBox);

      const mandrels = new THREE.Group();
      mandrels.position.y = -0.42;
      for (const bx of [-0.27, -0.09, 0.09, 0.27]) {
        const bit = new THREE.Mesh(
          new THREE.CylinderGeometry(0.048, 0.048, 0.56, 12),
          brushedSteelMat,
        );
        bit.position.x = bx;
        mandrels.add(bit);
      }
      spindleHead.add(mandrels);
      root.add(spindleHead);
      handle.spindleHead = spindleHead;
      handle.spindleMandrels = mandrels;
    } else if (isEol) {
      // Full-Auto EOL Motoring & Helium Leak Chamber
      for (const zSide of [-D * 0.36, D * 0.36]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(W * 0.82, 2.4, 0.18), darkSteelMat);
        wall.position.set(0, 1.2, zSide);
        wall.castShadow = true;
        root.add(wall);
      }
      const arch = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.3, D * 0.8), brushedSteelMat);
      arch.position.set(0, 2.5, 0);
      root.add(arch);

      const scanner = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.08, D * 0.62),
        new THREE.MeshBasicMaterial({ color: '#59c4ff' }),
      );
      scanner.position.set(0, 1.92, 0);
      root.add(scanner);
      handle.scannerBar = scanner;
    } else {
      // Full-Auto 6-Axis Industrial Articulated Robot Cell (ST-30, ST-40, ST-50)
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.58, 0.82, 16),
        darkSteelMat,
      );
      ped.position.set(0, 0.41, -D * 0.3);
      ped.castShadow = true;
      root.add(ped);

      const robotYaw = new THREE.Group();
      robotYaw.position.set(0, 0.82, -D * 0.3);
      root.add(robotYaw);

      const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.38, 14), amberMat);
      turret.position.y = 0.19;
      robotYaw.add(turret);

      const shoulder = new THREE.Group();
      shoulder.position.y = 0.36;
      robotYaw.add(shoulder);

      const lowerArm = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.28, 0.26), amberMat);
      lowerArm.position.y = 0.62;
      lowerArm.castShadow = true;
      shoulder.add(lowerArm);

      const elbow = new THREE.Group();
      elbow.position.y = 1.22;
      shoulder.add(elbow);

      const foreArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 1.25), brushedSteelMat);
      foreArm.position.z = 0.56;
      foreArm.castShadow = true;
      elbow.add(foreArm);

      const effector = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.26), darkSteelMat);
      effector.position.set(0, -0.12, 1.15);
      elbow.add(effector);

      handle.robotYaw = robotYaw;
      handle.robotShoulder = shoulder;
      handle.robotElbow = elbow;
    }
  } else if (design.grade === 'semi_auto') {
    // Semi-Auto Collaborative Assist Cell: Jib/Gantry Servo EC Torque Arm + 1 Technician!
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.1, 0.22), amberMat);
    mast.position.set(-W * 0.34, 1.55, -D * 0.3);
    mast.castShadow = true;
    root.add(mast);

    const jibArm = new THREE.Mesh(new THREE.BoxGeometry(W * 0.72, 0.14, 0.16), amberMat);
    jibArm.position.set(0, 3.05, -D * 0.12);
    root.add(jibArm);

    const actuator = new THREE.Group();
    actuator.position.set(0.08, 2.25, 0);
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 1.1, 8),
      darkSteelMat,
    );
    cable.position.y = 0.35;
    actuator.add(cable);

    const servoTool = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.24), cyanMat);
    servoTool.position.y = -0.15;
    actuator.add(servoTool);
    root.add(actuator);
    handle.gantryActuator = actuator;

    if (isMachining) {
      // Compact Open-Front CNC Drill/Hone Column behind bench
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.45, 0.48), darkSteelMat);
      col.position.set(0, 1.22, -D * 0.28);
      col.castShadow = true;
      root.add(col);
    }

    // 1 Semi-Auto Operator standing on South operator side (+Z) facing engine (-Z)
    const worker = createShopTechnicianMesh('#3a7ca5');
    worker.group.position.set(0.18, 0, D * 0.32);
    worker.group.rotation.y = Math.PI;
    root.add(worker.group);
    handle.workers.push(worker);
  } else {
    // MANUAL CRAFT WORKSTATION (수작업 공정!):
    // Overhead Ergonomic Tool-Balancer Frame + Parts Kitting Bin Rack + HMI Work-Standard Screen + Craft Technicians!
    for (const px of [-W * 0.36, W * 0.36]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.55, 0.1), brushedSteelMat);
      post.position.set(px, 1.275, -D * 0.26);
      post.castShadow = true;
      root.add(post);
    }
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.78, 0.09, 0.1), amberMat);
    topBar.position.set(0, 2.55, -D * 0.26);
    root.add(topBar);

    const overhang = new THREE.Mesh(new THREE.BoxGeometry(W * 0.76, 0.07, 0.48), brushedSteelMat);
    overhang.position.set(0, 2.52, -D * 0.06);
    root.add(overhang);

    // 2 Suspended Yellow Spring Tool Balancers
    for (const tx of [-0.32, 0.32]) {
      const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 12), amberMat);
      reel.rotation.x = Math.PI / 2;
      reel.position.set(tx, 2.42, 0.06);
      root.add(reel);

      const cord = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, 0.75, 6),
        darkSteelMat,
      );
      cord.position.set(tx, 2.02, 0.06);
      root.add(cord);
    }

    // Gravity-Flow Parts Kitting Bin Rack along North (-Z) edge
    const rack = new THREE.Group();
    rack.position.set(-0.35, 0, -D * 0.33);
    for (const sy of [0.55, 1.05, 1.52]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.38), darkSteelMat);
      shelf.position.y = sy;
      shelf.rotation.x = 0.14;
      rack.add(shelf);

      // Color-coded Kitting Totes
      const toteColors = ['#3b82b6', '#d99326', '#4a9e6b'];
      toteColors.forEach((hex, idx) => {
        const tote = new THREE.Mesh(
          new THREE.BoxGeometry(0.3, 0.18, 0.32),
          new THREE.MeshStandardMaterial({ color: hex, roughness: 0.45 }),
        );
        tote.position.set(-0.36 + idx * 0.36, sy + 0.11, 0);
        tote.rotation.x = 0.14;
        rack.add(tote);
      });
    }
    root.add(rack);

    // Digital Work-Standard HMI Monitor (작업표준서 모니터)
    const monitor = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.36, 0.04),
      new THREE.MeshBasicMaterial({ color: '#399be0' }),
    );
    monitor.position.set(0.55, 1.65, -D * 0.26);
    root.add(monitor);

    // Spawn 1 or 2 Skilled Manual Craft Operators
    const opCount = Math.max(1, metrics.operators);
    for (let wIdx = 0; wIdx < opCount; wIdx++) {
      const xOff = opCount === 1 ? 0 : wIdx === 0 ? -0.36 : 0.38;
      const worker = createShopTechnicianMesh(wIdx === 0 ? '#d99326' : '#4a9e6b', wIdx * 1.7);
      worker.group.position.set(xOff, 0, D * 0.33);
      worker.group.rotation.y = Math.PI;
      root.add(worker.group);
      handle.workers.push(worker);
    }
  }

  // 5) Poka-Yoke Inspection Add-on
  if (design.pokayoke === 'vision_servo') {
    const camPod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.24), cyanMat);
    camPod.position.set(0.35, 2.25, 0.22);
    root.add(camPod);
    const lensRing = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.08, 12),
      new THREE.MeshBasicMaterial({ color: '#99e2ff', side: THREE.DoubleSide }),
    );
    lensRing.rotation.x = Math.PI / 2;
    lensRing.position.set(0.35, 2.16, 0.22);
    root.add(lensRing);
  } else if (design.pokayoke === 'manual_gauge') {
    const gaugeTable = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.86, 0.44), brushedSteelMat);
    gaugeTable.position.set(W * 0.34, 0.43, D * 0.24);
    root.add(gaugeTable);
  }

  // 6) Safety & Ergonomics Perimeter + Andon Stack Light Tower
  if (design.safety === 'safety_fence') {
    const fenceMat = new THREE.MeshStandardMaterial({
      color: '#d99326',
      roughness: 0.4,
      metalness: 0.4,
    });
    const meshPanelMat = new THREE.MeshStandardMaterial({
      color: '#232d3b',
      transparent: true,
      opacity: 0.38,
      roughness: 0.5,
    });
    for (const fx of [-W * 0.47, W * 0.47]) {
      for (const fz of [-D * 0.46, D * 0.46]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.65, 0.08), fenceMat);
        p.position.set(fx, 0.825, fz);
        root.add(p);
      }
    }
    const backFence = new THREE.Mesh(new THREE.BoxGeometry(W * 0.94, 1.45, 0.04), meshPanelMat);
    backFence.position.set(0, 0.82, -D * 0.46);
    root.add(backFence);
  } else if (design.safety === 'light_curtain') {
    for (const lx of [-W * 0.44, W * 0.44]) {
      const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.55, 0.09), amberMat);
      emitter.position.set(lx, 0.78, D * 0.44);
      root.add(emitter);
    }
  } else {
    // Ergonomic Anti-Fatigue Floor Mat on Operator Walk Side (+Z)
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.03, 0.62),
      new THREE.MeshStandardMaterial({ color: '#222830', roughness: 0.9 }),
    );
    matMesh.position.set(0, 0.045, D * 0.33);
    root.add(matMesh);
  }

  // Andon 3-Color Stack Light Pole on Front-Right Corner
  const andonPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 2.45, 8),
    brushedSteelMat,
  );
  andonPole.position.set(W * 0.43, 1.22, D * 0.4);
  root.add(andonPole);

  const redMat = new THREE.MeshBasicMaterial({ color: '#3b1515' });
  const ambMat = new THREE.MeshBasicMaterial({ color: '#3d2e12' });
  const grnMat = new THREE.MeshBasicMaterial({ color: '#58c47c' });

  const redLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.13, 12), redMat);
  redLamp.position.set(W * 0.43, 2.66, D * 0.4);
  const ambLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.13, 12), ambMat);
  ambLamp.position.set(W * 0.43, 2.52, D * 0.4);
  const grnLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.13, 12), grnMat);
  grnLamp.position.set(W * 0.43, 2.38, D * 0.4);
  root.add(redLamp, ambLamp, grnLamp);

  handle.andonRedMat = redMat;
  handle.andonAmberMat = ambMat;
  handle.andonGreenMat = grnMat;

  const beaconLight = new THREE.PointLight('#ff3b30', 0, 8, 1.5);
  beaconLight.position.set(W * 0.43, 2.8, D * 0.4);
  root.add(beaconLight);
  handle.beaconLight = beaconLight;

  if (options.includePedestal !== false) {
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.0, 0.28), darkSteelMat);
    ped.position.set(-W * 0.36, 0.5, D * 0.46);
    root.add(ped);
  }

  return handle;
}

function createShopTechnicianMesh(
  vestHex: string,
  phaseOffset = 0,
): {
  group: THREE.Group;
  torso: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  phaseOffset: number;
} {
  const g = new THREE.Group();
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#1a222d', roughness: 0.8 });
  const vestMat = new THREE.MeshStandardMaterial({ color: vestHex, roughness: 0.48 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#d8a986', roughness: 0.65 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#f3c64f', roughness: 0.3 });

  for (const lx of [-0.12, 0.12]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.74, 0.18), pantsMat);
    leg.position.set(lx, 0.37, 0);
    leg.castShadow = true;
    g.add(leg);
  }

  const torso = new THREE.Group();
  torso.position.y = 0.74;
  g.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), vestMat);
  chest.position.y = 0.28;
  chest.castShadow = true;
  torso.add(chest);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.23, 0.22), skinMat);
  head.position.y = 0.7;
  torso.add(head);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    capMat,
  );
  helmet.position.y = 0.77;
  torso.add(helmet);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.28, 0.5, 0);
  const laMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.5, 0.14), pantsMat);
  laMesh.position.y = -0.21;
  leftArm.add(laMesh);
  leftArm.rotation.x = -0.75;
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.28, 0.5, 0);
  const raMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.5, 0.14), pantsMat);
  raMesh.position.y = -0.21;
  rightArm.add(raMesh);
  rightArm.rotation.x = -0.85;
  torso.add(rightArm);

  return { group: g, torso, leftArm, rightArm, phaseOffset };
}

/**
 * Animates a constructed 3D station (CNC spindles, 6-axis robot, semi-auto hoist,
 * manual craft technicians, and Andon stack tower lights).
 */
export function animateMEStation3D(
  handle: MEStation3DHandle,
  dt: number,
  time: number,
  isWorking: boolean,
  isFaulted: boolean,
): void {
  // Andon Tower Light Logic
  if (handle.andonRedMat && handle.andonAmberMat && handle.andonGreenMat && handle.beaconLight) {
    if (isFaulted) {
      const flash = 0.5 + 0.5 * Math.sin(time * 12);
      handle.andonRedMat.color.set(flash > 0.35 ? '#ff4436' : '#4a1515');
      handle.andonAmberMat.color.set('#3d2e12');
      handle.andonGreenMat.color.set('#143320');
      handle.beaconLight.intensity = 3 + flash * 8;
    } else if (isWorking) {
      handle.andonRedMat.color.set('#3b1515');
      handle.andonAmberMat.color.set('#f3c64f');
      handle.andonGreenMat.color.set('#58c47c');
      handle.beaconLight.intensity = 0;
    } else {
      handle.andonRedMat.color.set('#3b1515');
      handle.andonAmberMat.color.set('#3d2e12');
      handle.andonGreenMat.color.set('#58c47c');
      handle.beaconLight.intensity = 0;
    }
  }

  if (isFaulted) return;

  // CNC Spindle Head
  if (handle.spindleHead && handle.spindleMandrels) {
    if (isWorking) {
      const plunge = 0.5 + 0.5 * Math.sin(time * 8.5);
      handle.spindleHead.position.y = 2.48 - plunge * 0.62;
      for (const c of handle.spindleMandrels.children) {
        c.rotation.y += dt * 24;
      }
    } else {
      handle.spindleHead.position.y = THREE.MathUtils.lerp(
        handle.spindleHead.position.y,
        2.55,
        Math.min(1, dt * 6),
      );
    }
  }

  // 6-Axis Robot
  if (handle.robotYaw && handle.robotShoulder && handle.robotElbow) {
    if (isWorking) {
      handle.robotYaw.rotation.y = Math.sin(time * 4.8) * 0.28;
      handle.robotShoulder.rotation.x = 0.38 + Math.sin(time * 7.2) * 0.1;
      handle.robotElbow.rotation.x = 0.32 + Math.cos(time * 8.4) * 0.12;
    } else {
      handle.robotYaw.rotation.y = THREE.MathUtils.lerp(handle.robotYaw.rotation.y, 0, 0.08);
      handle.robotShoulder.rotation.x = THREE.MathUtils.lerp(
        handle.robotShoulder.rotation.x,
        0.18,
        0.08,
      );
      handle.robotElbow.rotation.x = THREE.MathUtils.lerp(handle.robotElbow.rotation.x, 0.14, 0.08);
    }
  }

  // Semi-Auto Servo Hoist Actuator
  if (handle.gantryActuator) {
    const targetY = isWorking ? 2.04 + Math.sin(time * 6) * 0.1 : 2.32;
    handle.gantryActuator.position.y = THREE.MathUtils.lerp(
      handle.gantryActuator.position.y,
      targetY,
      Math.min(1, dt * 6),
    );
  }

  // EOL Laser Scanner
  if (handle.scannerBar) {
    handle.scannerBar.position.x = Math.sin(time * (isWorking ? 6.5 : 2.2)) * 0.85;
  }

  // Skilled Manual / Semi-Auto Craft Operators Working Motion
  for (const w of handle.workers) {
    const spd = isWorking ? 6.5 : 2.0;
    const amp = isWorking ? 0.26 : 0.05;
    const t = time * spd + w.phaseOffset;
    w.torso.rotation.x = (isWorking ? 0.16 : 0.05) + Math.sin(t * 0.5) * 0.04;
    w.leftArm.rotation.x = -0.8 + Math.sin(t) * amp;
    w.rightArm.rotation.x = -0.85 - Math.sin(t) * amp;
  }
}
