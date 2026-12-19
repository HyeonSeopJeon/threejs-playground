import * as THREE from 'three';
import { AspirationMode } from '../engine/i4Physics';
import {
  buildCylinderHeadWorkpieceVisual,
  buildI4WorkpieceVisual,
} from '../engine/i4WorkpieceMesh';
import { WorkpieceStage } from '../types';
import {
  computeStationMetrics,
  getStationCompactCode,
  MELineId,
  MEStationDesign,
  MEStationId,
} from './meTypes';

export interface MEStation3DHandle {
  id: MEStationId;
  lineId: MELineId;
  root: THREE.Group;
  design: MEStationDesign;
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
}

const labelTexCache = new Map<string, THREE.CanvasTexture>();

function getOpLabelTexture(text: string, bgHex: string, fgHex = '#ffffff'): THREE.CanvasTexture {
  const key = `${text}|${bgHex}|${fgHex}`;
  const cached = labelTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0e141c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = bgHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 18, canvas.height);

  ctx.fillStyle = fgHex;
  ctx.font = 'bold 34px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width * 0.54, canvas.height * 0.53);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  labelTexCache.set(key, tex);
  return tex;
}

function getDemoStageForStation(design: MEStationDesign): WorkpieceStage {
  if (design.id === 'assy_eol_test') return 'tested_i4_engine';
  if (design.lineId === 'block_machining') {
    return design.lineSeqIndex < 2 ? 'raw_block_casting' : 'machined_block';
  }
  const code = design.sourcePeCode;
  if (code === 'SUB-01' || code === 'SUB-02' || code === 'SUB-03' || code === 'SUB-04') {
    return 'machined_block';
  }
  if (code === 'SUB-05' || code === 'SUB-06') {
    return 'long_block_assy';
  }
  return 'dressed_i4_engine';
}

/**
 * Constructs a compact 3D Production Equipment Cell OR Manual/Semi-Auto Operator Workstation
 * tailored to one exact PE operation on Line A (Block Machining), Line B (Head Machining),
 * or Line C (Clean Engine Assembly + EOL).
 */
export function buildMEStation3D(
  design: MEStationDesign,
  aspiration: AspirationMode,
  options: {
    includeDemoWorkpiece?: boolean;
    includePedestal?: boolean;
    enableBeaconLight?: boolean;
  } = {},
): MEStation3DHandle {
  const root = new THREE.Group();
  root.name = design.id;

  const metrics = computeStationMetrics(design);

  const handle: MEStation3DHandle = {
    id: design.id,
    lineId: design.lineId,
    root,
    design: { ...design },
    workers: [],
  };

  // Color-coding per separated shop line
  const accentHex =
    design.lineId === 'block_machining'
      ? '#4ea8de' // Line A: Steel-blue
      : design.lineId === 'head_machining'
        ? '#9b85f5' // Line B: Violet
        : design.id === 'assy_eol_test'
          ? '#e5a93c' // EOL QC: Amber
          : '#58c47c'; // Line C: Emerald green

  const zoneColor =
    design.lineId === 'block_machining'
      ? '#162536'
      : design.lineId === 'head_machining'
        ? '#201c36'
        : design.id === 'assy_eol_test'
          ? '#2a2417'
          : '#162a21';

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
  const lineAccentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.34,
    metalness: 0.48,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: '#d99326',
    roughness: 0.36,
    metalness: 0.45,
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

  // 1) Station Floor Footprint Zone Pad
  const basePad = new THREE.Mesh(
    new THREE.BoxGeometry(W, 0.04, D),
    new THREE.MeshStandardMaterial({ color: zoneColor, roughness: 0.78, metalness: 0.2 }),
  );
  basePad.position.y = 0.02;
  basePad.receiveShadow = true;
  root.add(basePad);

  // Subtle front accent stripe on floor pad
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(W * 0.92, 0.045, 0.08),
    new THREE.MeshBasicMaterial({ color: accentHex }),
  );
  stripe.position.set(0, 0.022, D * 0.44);
  root.add(stripe);

  // 2) Feeding Interface & Worktable (center y = 0.80)
  if (design.feeding === 'transfer_conveyor') {
    const convFrame = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.95, 0.74, 0.96),
      darkSteelMat,
    );
    convFrame.position.y = 0.39;
    convFrame.castShadow = true;
    convFrame.receiveShadow = true;
    root.add(convFrame);

    for (let rx = -W * 0.38; rx <= W * 0.38; rx += 0.28) {
      const roller = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.88, 8),
        brushedSteelMat,
      );
      roller.rotation.x = Math.PI / 2;
      roller.position.set(rx, 0.79, 0);
      root.add(roller);
    }
  } else {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.76, 0.88), darkSteelMat);
    bench.position.y = 0.4;
    bench.castShadow = true;
    root.add(bench);

    const topPlate = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.05, 0.94), brushedSteelMat);
    topPlate.position.y = 0.79;
    root.add(topPlate);

    if (design.feeding === 'agv_kitting') {
      const agv = new THREE.Group();
      agv.position.set(-W * 0.31, 0, D * 0.26);
      const agvBody = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.18, 0.42), lineAccentMat);
      agvBody.position.y = 0.12;
      agv.add(agvBody);
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.34), amberMat);
      tray.position.y = 0.31;
      agv.add(tray);
      root.add(agv);
    }
  }

  if (design.feeding === 'hoist_rail') {
    const railBeam = new THREE.Mesh(new THREE.BoxGeometry(W * 0.96, 0.12, 0.12), amberMat);
    railBeam.position.set(0, 3.05, 0);
    root.add(railBeam);
  }

  // 3) Fixture / Jig Hardware
  if (design.fixture === 'hydraulic_auto') {
    for (const sideZ of [-0.38, 0.38]) {
      const cyl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.14), amberMat);
      cyl.position.set(0, 0.88, sideZ);
      root.add(cyl);
    }
  } else if (design.fixture === 'rollover_stand') {
    for (const sideX of [-0.52, 0.52]) {
      const aFrame = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.34), lineAccentMat);
      aFrame.position.set(sideX, 1.0, 0);
      root.add(aFrame);
    }
  } else {
    for (const cx of [-0.46, 0.46]) {
      const clamp = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 0.22, 8),
        new THREE.MeshStandardMaterial({ color: '#d9483b', roughness: 0.4 }),
      );
      clamp.position.set(cx, 0.92, 0.32);
      clamp.rotation.x = 0.35;
      root.add(clamp);
    }
  }

  // Optional Demo Workpiece inside Station (dedicated Head mesh for Line B!)
  if (options.includeDemoWorkpiece) {
    const wp = new THREE.Group();
    if (design.lineId === 'head_machining') {
      buildCylinderHeadWorkpieceVisual(wp, design.lineSeqIndex >= 2);
    } else {
      buildI4WorkpieceVisual(wp, getDemoStageForStation(design), aspiration);
    }
    wp.scale.setScalar(0.84);
    wp.position.set(0, 0.82, 0);
    root.add(wp);
  }

  // 4) Core Equipment OR Manual Workstation Construction
  const isMachining =
    design.lineId === 'block_machining' || design.lineId === 'head_machining';
  const isEol = design.id === 'assy_eol_test';

  if (design.grade === 'full_auto') {
    if (isMachining) {
      // Compact 5-Axis CNC Machining Center (Steel-Blue for Block / Violet for Head!)
      for (const px of [-W * 0.38, W * 0.38]) {
        for (const pz of [-D * 0.36, D * 0.36]) {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.85, 0.18), darkSteelMat);
          col.position.set(px, 1.425, pz);
          col.castShadow = true;
          root.add(col);
        }
      }
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(W * 0.86, 0.42, D * 0.82),
        lineAccentMat,
      );
      crown.position.set(0, 2.98, 0);
      crown.castShadow = true;
      root.add(crown);

      for (const gz of [-D * 0.35, D * 0.35]) {
        const glass = new THREE.Mesh(
          new THREE.BoxGeometry(W * 0.66, 1.55, 0.04),
          safetyGlassMat,
        );
        glass.position.set(0, 1.72, gz);
        root.add(glass);
      }

      const spindleHead = new THREE.Group();
      spindleHead.position.set(0, 2.15, 0);
      const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.42), brushedSteelMat);
      headBox.castShadow = true;
      spindleHead.add(headBox);

      const mandrels = new THREE.Group();
      mandrels.position.y = -0.32;
      const bitOffsets =
        design.lineId === 'head_machining' ? [-0.21, -0.07, 0.07, 0.21] : [-0.22, 0, 0.22];
      for (const bx of bitOffsets) {
        const bit = new THREE.Mesh(
          new THREE.CylinderGeometry(0.036, 0.036, 0.46, 10),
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
      // EOL Cold-Test Laser Inspection Booth
      for (const zSide of [-D * 0.36, D * 0.36]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(W * 0.82, 2.15, 0.14), darkSteelMat);
        wall.position.set(0, 1.075, zSide);
        wall.castShadow = true;
        root.add(wall);
      }
      const arch = new THREE.Mesh(
        new THREE.BoxGeometry(W * 0.84, 0.26, D * 0.8),
        amberMat,
      );
      arch.position.set(0, 2.24, 0);
      root.add(arch);

      const scanner = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.07, D * 0.62),
        new THREE.MeshBasicMaterial({ color: '#59c4ff' }),
      );
      scanner.position.set(0, 1.72, 0);
      root.add(scanner);
      handle.scannerBar = scanner;
    } else {
      // Compact 6-Axis Industrial Articulated Assembly Robot Cell
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.42, 0.72, 12),
        darkSteelMat,
      );
      ped.position.set(0, 0.36, -D * 0.28);
      ped.castShadow = true;
      root.add(ped);

      const robotYaw = new THREE.Group();
      robotYaw.position.set(0, 0.72, -D * 0.28);
      root.add(robotYaw);

      const turret = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.3, 0.3, 12),
        amberMat,
      );
      turret.position.y = 0.15;
      robotYaw.add(turret);

      const shoulder = new THREE.Group();
      shoulder.position.y = 0.28;
      robotYaw.add(shoulder);

      const lowerArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.98, 0.18), amberMat);
      lowerArm.position.y = 0.48;
      lowerArm.castShadow = true;
      shoulder.add(lowerArm);

      const elbow = new THREE.Group();
      elbow.position.y = 0.94;
      shoulder.add(elbow);

      const foreArm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.92), brushedSteelMat);
      foreArm.position.z = 0.42;
      foreArm.castShadow = true;
      elbow.add(foreArm);

      const effector = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.2), darkSteelMat);
      effector.position.set(0, -0.09, 0.85);
      elbow.add(effector);

      handle.robotYaw = robotYaw;
      handle.robotShoulder = shoulder;
      handle.robotElbow = elbow;
    }
  } else if (design.grade === 'semi_auto') {
    // Semi-Auto Collaborative Assist Cell: Jib Servo EC Torque Arm + 1 Technician
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.55, 0.16), lineAccentMat);
    mast.position.set(-W * 0.34, 1.275, -D * 0.28);
    mast.castShadow = true;
    root.add(mast);

    const jibArm = new THREE.Mesh(new THREE.BoxGeometry(W * 0.72, 0.11, 0.12), lineAccentMat);
    jibArm.position.set(0, 2.5, -D * 0.1);
    root.add(jibArm);

    const actuator = new THREE.Group();
    actuator.position.set(0.06, 1.9, 0);
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.82, 6),
      darkSteelMat,
    );
    cable.position.y = 0.3;
    actuator.add(cable);

    const servoTool = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.2), lineAccentMat);
    servoTool.position.y = -0.12;
    actuator.add(servoTool);
    root.add(actuator);
    handle.gantryActuator = actuator;

    if (isMachining) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.52, 2.05, 0.36), darkSteelMat);
      col.position.set(0, 1.025, -D * 0.28);
      col.castShadow = true;
      root.add(col);
    }

    const worker = createShopTechnicianMesh('#3a7ca5', design.lineSeqIndex * 1.1);
    worker.group.position.set(0.12, 0, D * 0.3);
    worker.group.rotation.y = Math.PI;
    root.add(worker.group);
    handle.workers.push(worker);
  } else {
    // MANUAL CRAFT WORKSTATION (수작업 공정)
    for (const px of [-W * 0.36, W * 0.36]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.25, 0.08), brushedSteelMat);
      post.position.set(px, 1.125, -D * 0.26);
      post.castShadow = true;
      root.add(post);
    }
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.78, 0.08, 0.08), lineAccentMat);
    topBar.position.set(0, 2.25, -D * 0.26);
    root.add(topBar);

    const overhang = new THREE.Mesh(new THREE.BoxGeometry(W * 0.74, 0.06, 0.38), brushedSteelMat);
    overhang.position.set(0, 2.22, -D * 0.06);
    root.add(overhang);

    // Dual Spring Tool Balancers
    for (const tx of [-0.24, 0.24]) {
      const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.07, 10), amberMat);
      reel.rotation.x = Math.PI / 2;
      reel.position.set(tx, 2.13, 0.05);
      root.add(reel);

      const cord = new THREE.Mesh(
        new THREE.CylinderGeometry(0.01, 0.01, 0.62, 6),
        darkSteelMat,
      );
      cord.position.set(tx, 1.8, 0.05);
      root.add(cord);
    }

    // Parts Kitting Tote Rack
    const rack = new THREE.Group();
    rack.position.set(-0.24, 0, -D * 0.32);
    for (const sy of [0.52, 0.98, 1.42]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.04, 0.28), darkSteelMat);
      shelf.position.y = sy;
      shelf.rotation.x = 0.14;
      rack.add(shelf);

      ['#3b82b6', '#d99326', '#4a9e6b'].forEach((hex, idx) => {
        const tote = new THREE.Mesh(
          new THREE.BoxGeometry(0.22, 0.14, 0.24),
          new THREE.MeshStandardMaterial({ color: hex, roughness: 0.45 }),
        );
        tote.position.set(-0.26 + idx * 0.26, sy + 0.09, 0);
        tote.rotation.x = 0.14;
        rack.add(tote);
      });
    }
    root.add(rack);

    // Digital Work-Standard HMI Monitor
    const monitor = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.28, 0.03),
      new THREE.MeshBasicMaterial({ color: '#399be0' }),
    );
    monitor.position.set(0.42, 1.5, -D * 0.26);
    root.add(monitor);

    const worker = createShopTechnicianMesh(
      design.lineId === 'engine_assembly' ? '#4a9e6b' : '#d99326',
      design.lineSeqIndex * 1.4,
    );
    worker.group.position.set(0, 0, D * 0.31);
    worker.group.rotation.y = Math.PI;
    root.add(worker.group);
    handle.workers.push(worker);
  }

  // 5) Poka-Yoke Add-on
  if (design.pokayoke === 'vision_servo') {
    const camPod = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.18), lineAccentMat);
    camPod.position.set(0.28, 1.95, 0.18);
    root.add(camPod);
  } else if (design.pokayoke === 'manual_gauge') {
    const gaugeTable = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.78, 0.32), brushedSteelMat);
    gaugeTable.position.set(W * 0.34, 0.39, D * 0.2);
    root.add(gaugeTable);
  }

  // 6) Safety Perimeter
  if (design.safety === 'safety_fence') {
    const fenceMat = new THREE.MeshStandardMaterial({
      color: '#d99326',
      roughness: 0.4,
      metalness: 0.4,
    });
    const meshPanelMat = new THREE.MeshStandardMaterial({
      color: '#232d3b',
      transparent: true,
      opacity: 0.34,
      roughness: 0.5,
    });
    for (const fx of [-W * 0.46, W * 0.46]) {
      for (const fz of [-D * 0.44, D * 0.44]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.4, 0.06), fenceMat);
        p.position.set(fx, 0.7, fz);
        root.add(p);
      }
    }
    const backFence = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 1.25, 0.03), meshPanelMat);
    backFence.position.set(0, 0.7, -D * 0.44);
    root.add(backFence);
  } else if (design.safety === 'light_curtain') {
    for (const lx of [-W * 0.42, W * 0.42]) {
      const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.35, 0.07), amberMat);
      emitter.position.set(lx, 0.68, D * 0.42);
      root.add(emitter);
    }
  } else {
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.025, 0.48),
      new THREE.MeshStandardMaterial({ color: '#222830', roughness: 0.9 }),
    );
    matMesh.position.set(0, 0.04, D * 0.31);
    root.add(matMesh);
  }

  // 7) Overhead Compact Op-Code Signage Plate (B1..B6, H1..H5, A1..A9, EOL)
  const plateTex = getOpLabelTexture(getStationCompactCode(design), accentHex);
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex, side: THREE.DoubleSide });
  const plateY = design.grade === 'full_auto' && isMachining ? 3.35 : 2.72;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.36), plateMat);
  plate.position.set(0, plateY, D * 0.36);
  root.add(plate);

  // Back side label so it's readable from north/south aisles
  const plateBack = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.36), plateMat);
  plateBack.position.set(0, plateY, D * 0.34);
  plateBack.rotation.y = Math.PI;
  root.add(plateBack);

  // 8) Andon 3-Color Stack Light Tower (PointLight only if explicitly enabled!)
  const andonPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 2.15, 6),
    brushedSteelMat,
  );
  andonPole.position.set(W * 0.42, 1.075, D * 0.38);
  root.add(andonPole);

  const redMat = new THREE.MeshBasicMaterial({ color: '#3b1515' });
  const ambMat = new THREE.MeshBasicMaterial({ color: '#3d2e12' });
  const grnMat = new THREE.MeshBasicMaterial({ color: '#58c47c' });

  const redLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.11, 10), redMat);
  redLamp.position.set(W * 0.42, 2.34, D * 0.38);
  const ambLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.11, 10), ambMat);
  ambLamp.position.set(W * 0.42, 2.22, D * 0.38);
  const grnLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.11, 10), grnMat);
  grnLamp.position.set(W * 0.42, 2.1, D * 0.38);
  root.add(redLamp, ambLamp, grnLamp);

  handle.andonRedMat = redMat;
  handle.andonAmberMat = ambMat;
  handle.andonGreenMat = grnMat;

  if (options.enableBeaconLight) {
    const beaconLight = new THREE.PointLight('#ff3b30', 0, 7, 1.5);
    beaconLight.position.set(W * 0.42, 2.5, D * 0.38);
    root.add(beaconLight);
    handle.beaconLight = beaconLight;
  }

  if (options.includePedestal) {
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 0.22), darkSteelMat);
    ped.position.set(-W * 0.36, 0.45, D * 0.42);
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

  for (const lx of [-0.1, 0.1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.68, 0.16), pantsMat);
    leg.position.set(lx, 0.34, 0);
    g.add(leg);
  }

  const torso = new THREE.Group();
  torso.position.y = 0.68;
  g.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.5, 0.2), vestMat);
  chest.position.y = 0.25;
  torso.add(chest);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.2, 0.19), skinMat);
  head.position.y = 0.62;
  torso.add(head);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58),
    capMat,
  );
  helmet.position.y = 0.69;
  torso.add(helmet);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.23, 0.44, 0);
  const laMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.44, 0.12), pantsMat);
  laMesh.position.y = -0.18;
  leftArm.add(laMesh);
  leftArm.rotation.x = -0.75;
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.23, 0.44, 0);
  const raMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.44, 0.12), pantsMat);
  raMesh.position.y = -0.18;
  rightArm.add(raMesh);
  rightArm.rotation.x = -0.85;
  torso.add(rightArm);

  g.scale.setScalar(0.92);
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
  if (handle.andonRedMat && handle.andonAmberMat && handle.andonGreenMat) {
    if (isFaulted) {
      const flash = 0.5 + 0.5 * Math.sin(time * 12);
      handle.andonRedMat.color.set(flash > 0.35 ? '#ff4436' : '#4a1515');
      handle.andonAmberMat.color.set('#3d2e12');
      handle.andonGreenMat.color.set('#143320');
      if (handle.beaconLight) handle.beaconLight.intensity = 3 + flash * 8;
    } else if (isWorking) {
      handle.andonRedMat.color.set('#3b1515');
      handle.andonAmberMat.color.set('#f3c64f');
      handle.andonGreenMat.color.set('#58c47c');
      if (handle.beaconLight) handle.beaconLight.intensity = 0;
    } else {
      handle.andonRedMat.color.set('#3b1515');
      handle.andonAmberMat.color.set('#3d2e12');
      handle.andonGreenMat.color.set('#58c47c');
      if (handle.beaconLight) handle.beaconLight.intensity = 0;
    }
  }

  if (isFaulted) return;

  if (handle.spindleHead && handle.spindleMandrels) {
    if (isWorking) {
      const plunge = 0.5 + 0.5 * Math.sin(time * 8.5 + handle.design.lineSeqIndex);
      handle.spindleHead.position.y = 2.15 - plunge * 0.48;
      for (const c of handle.spindleMandrels.children) {
        c.rotation.y += dt * 22;
      }
    } else {
      handle.spindleHead.position.y = THREE.MathUtils.lerp(
        handle.spindleHead.position.y,
        2.22,
        Math.min(1, dt * 6),
      );
    }
  }

  if (handle.robotYaw && handle.robotShoulder && handle.robotElbow) {
    if (isWorking) {
      const t = time * 4.5 + handle.design.lineSeqIndex * 0.9;
      handle.robotYaw.rotation.y = Math.sin(t) * 0.28;
      handle.robotShoulder.rotation.x = 0.34 + Math.sin(t * 1.4) * 0.1;
      handle.robotElbow.rotation.x = 0.28 + Math.cos(t * 1.6) * 0.12;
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

  if (handle.gantryActuator) {
    const targetY = isWorking ? 1.72 + Math.sin(time * 6 + handle.design.lineSeqIndex) * 0.1 : 1.98;
    handle.gantryActuator.position.y = THREE.MathUtils.lerp(
      handle.gantryActuator.position.y,
      targetY,
      Math.min(1, dt * 6),
    );
  }

  if (handle.scannerBar) {
    handle.scannerBar.position.x = Math.sin(time * (isWorking ? 6.5 : 2.2)) * 0.65;
  }

  for (const w of handle.workers) {
    const spd = isWorking ? 6.2 : 1.9;
    const amp = isWorking ? 0.26 : 0.05;
    const t = time * spd + w.phaseOffset;
    w.torso.rotation.x = (isWorking ? 0.16 : 0.05) + Math.sin(t * 0.5) * 0.04;
    w.leftArm.rotation.x = -0.8 + Math.sin(t) * amp;
    w.rightArm.rotation.x = -0.85 - Math.sin(t) * amp;
  }
}
