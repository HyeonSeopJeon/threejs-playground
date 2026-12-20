import * as THREE from 'three';
import { AspirationMode } from '../engine/i4Physics';
import {
  buildProgressiveBlockVisual,
  buildProgressiveEngineAssemblyVisual,
  buildProgressiveHeadVisual,
} from '../engine/i4WorkpieceMesh';
import {
  computeStationMetrics,
  getStationCompactCode,
  MELineId,
  MEStationDesign,
  MEStationId,
} from './meTypes';

export interface MEStation3DHandle {
  id: MEStationId;
  opId: string;
  lineId: MELineId;
  root: THREE.Group;
  design: MEStationDesign;
  // Operation-specific kinetic nodes
  toolCarrier?: THREE.Group;
  toolTiltPivot?: THREE.Group;
  spinParts: THREE.Object3D[];
  spinAxis: 'x' | 'y' | 'z';
  auxEffectMesh?: THREE.Mesh;
  subPartCarry?: THREE.Group;
  clampLeft?: THREE.Object3D;
  clampRight?: THREE.Object3D;
  // Grade-specific frame nodes
  robotYaw?: THREE.Group;
  robotShoulder?: THREE.Group;
  robotElbow?: THREE.Group;
  scannerBar?: THREE.Mesh;
  motoringShaft?: THREE.Group;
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
  // Demo workpiece in solo Studio preview
  demoWorkpieceGroup?: THREE.Group;
  demoPrecedingIds: string[];
  demoShowingAfter: boolean;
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

// Shared builder materials to minimize GPU shader count across 21 stations
const MAT_DARK_STEEL = new THREE.MeshStandardMaterial({
  color: '#1d242e',
  roughness: 0.52,
  metalness: 0.65,
});
const MAT_BRUSHED_STEEL = new THREE.MeshStandardMaterial({
  color: '#8e9cab',
  roughness: 0.3,
  metalness: 0.84,
});
const MAT_BRIGHT_CARBIDE = new THREE.MeshStandardMaterial({
  color: '#d6e1ed',
  roughness: 0.16,
  metalness: 0.94,
});
const MAT_AMBER = new THREE.MeshStandardMaterial({
  color: '#d99326',
  roughness: 0.36,
  metalness: 0.45,
});
const MAT_GOLD_INSERT = new THREE.MeshStandardMaterial({
  color: '#f0b842',
  roughness: 0.22,
  metalness: 0.88,
});
const MAT_COPPER = new THREE.MeshStandardMaterial({
  color: '#c27e48',
  roughness: 0.3,
  metalness: 0.85,
});
const MAT_CYAN_STEEL = new THREE.MeshStandardMaterial({
  color: '#3f86b5',
  roughness: 0.4,
  metalness: 0.55,
});
const MAT_SAFETY_GLASS = new THREE.MeshStandardMaterial({
  color: '#7ac7f5',
  transparent: true,
  opacity: 0.2,
  roughness: 0.12,
  metalness: 0.15,
});
const MAT_RED_CLAMP = new THREE.MeshStandardMaterial({
  color: '#d9483b',
  roughness: 0.4,
});
const MAT_LASER_CYAN = new THREE.MeshBasicMaterial({
  color: '#63e3ff',
  transparent: true,
  opacity: 0.82,
});
const MAT_COOLANT_GLOW = new THREE.MeshBasicMaterial({
  color: '#7ad8ff',
  transparent: true,
  opacity: 0.42,
});
const MAT_FIPG_GLOW = new THREE.MeshBasicMaterial({
  color: '#ffba42',
  transparent: true,
  opacity: 0.88,
});
const MAT_VISION_GREEN = new THREE.MeshBasicMaterial({
  color: '#5eff96',
  transparent: true,
  opacity: 0.65,
});
const MAT_DARK_COVER = new THREE.MeshStandardMaterial({
  color: '#202731',
  roughness: 0.44,
  metalness: 0.58,
});
const MAT_EXHAUST = new THREE.MeshStandardMaterial({
  color: '#806452',
  roughness: 0.48,
  metalness: 0.7,
});

function buildOperationToolhead(
  opId: string,
  aspiration: AspirationMode,
  handle: MEStation3DHandle,
  scaleFactor = 1.0,
): { carrier: THREE.Group; tiltPivot?: THREE.Group; aux?: THREE.Mesh; subCarry?: THREE.Group } {
  const carrier = new THREE.Group();
  let tiltPivot: THREE.Group | undefined;
  let aux: THREE.Mesh | undefined;
  let subCarry: THREE.Group | undefined;

  // ---------------------------------------------------------
  // LINE A: CYLINDER BLOCK MACHINING (BLK-M1..M6)
  // ---------------------------------------------------------
  if (opId === 'blk_deck_mill' || opId === 'hd_deck_mill') {
    // Wide PCD Ø125 Face Mill Disc
    handle.spinAxis = 'y';
    const spindleBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.26), MAT_DARK_STEEL);
    spindleBox.position.y = 0.24;
    carrier.add(spindleBox);

    const disc = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 16), MAT_BRUSHED_STEEL);
    disc.add(body);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const ins = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.05), MAT_GOLD_INSERT);
      ins.position.set(Math.cos(ang) * 0.2, -0.02, Math.sin(ang) * 0.2);
      disc.add(ins);
    }
    carrier.add(disc);
    handle.spinParts.push(disc);
    carrier.position.set(0, 1.85, 0);
  } else if (opId === 'blk_main_bore') {
    // Horizontal Side-Entry Ø54 Line Boring Bar (from -X)
    handle.spinAxis = 'x';
    const headstock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.34), MAT_DARK_STEEL);
    headstock.position.x = -0.34;
    carrier.add(headstock);

    const bar = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.92, 12),
      MAT_BRIGHT_CARBIDE,
    );
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = 0.22;
    bar.add(shaft);
    for (const bx of [-0.08, 0.1, 0.28, 0.46, 0.62]) {
      const cutter = new THREE.Mesh(
        new THREE.CylinderGeometry(0.058, 0.058, 0.028, 8),
        MAT_GOLD_INSERT,
      );
      cutter.rotation.z = Math.PI / 2;
      cutter.position.x = bx;
      bar.add(cutter);
    }
    carrier.add(bar);
    handle.spinParts.push(bar);
    carrier.position.set(-0.56, 0.98, 0);
  } else if (opId === 'blk_cyl_rough') {
    // Heavy 4-Spindle CBN Rough Boring Array
    handle.spinAxis = 'y';
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 0.28), MAT_DARK_STEEL);
    bridge.position.y = 0.28;
    carrier.add(bridge);

    for (const bx of [-0.25, -0.083, 0.083, 0.25]) {
      const spindle = new THREE.Group();
      spindle.position.set(bx, -0.02, 0);
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.34, 10),
        MAT_BRUSHED_STEEL,
      );
      shaft.position.y = 0.08;
      spindle.add(shaft);
      const head = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.054, 0.1, 10),
        MAT_GOLD_INSERT,
      );
      head.position.y = -0.1;
      spindle.add(head);
      carrier.add(spindle);
      handle.spinParts.push(spindle);
    }
    carrier.position.set(0, 1.92, 0);
  } else if (opId === 'blk_cyl_hone') {
    // Twin-Spindle Reciprocating Diamond Honing Head + Coolant Spray Mist
    handle.spinAxis = 'y';
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.28), MAT_CYAN_STEEL);
    bridge.position.y = 0.32;
    carrier.add(bridge);

    for (const bx of [-0.085, 0.085]) {
      const hone = new THREE.Group();
      hone.position.set(bx, -0.04, 0);
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.026, 0.42, 10),
        MAT_BRIGHT_CARBIDE,
      );
      rod.position.y = 0.14;
      hone.add(rod);
      const stones = new THREE.Mesh(
        new THREE.CylinderGeometry(0.056, 0.056, 0.18, 6),
        MAT_COPPER,
      );
      stones.position.y = -0.08;
      hone.add(stones);
      carrier.add(hone);
      handle.spinParts.push(hone);
    }
    aux = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.24, 12), MAT_COOLANT_GLOW);
    aux.position.y = -0.18;
    aux.visible = false;
    carrier.add(aux);
    carrier.position.set(-0.14, 1.88, 0);
  } else if (opId === 'blk_bolt_tap' || opId === 'hd_plug_gdi') {
    // High-Speed Slender Indexing Drill / Tap Spindle
    handle.spinAxis = 'y';
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.32, 0.2), MAT_DARK_STEEL);
    body.position.y = 0.26;
    carrier.add(body);

    const bitGrp = new THREE.Group();
    const chuck = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.1, 10), MAT_BRUSHED_STEEL);
    chuck.position.y = 0.06;
    bitGrp.add(chuck);
    const drill = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.008, 0.26, 8),
      MAT_GOLD_INSERT,
    );
    drill.position.y = -0.12;
    bitGrp.add(drill);
    carrier.add(bitGrp);
    handle.spinParts.push(bitGrp);
    carrier.position.set(0, 1.86, 0);
  } else if (opId === 'blk_oil_gallery') {
    // Rear-Side (-Z) Horizontal Deep-Hole Gun-Drill Slide
    handle.spinAxis = 'z';
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.28), MAT_DARK_STEEL);
    slide.position.z = -0.22;
    carrier.add(slide);

    const drillGrp = new THREE.Group();
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8),
      MAT_BRIGHT_CARBIDE,
    );
    rod.rotation.x = Math.PI / 2;
    rod.position.z = 0.16;
    drillGrp.add(rod);
    const bushing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.06, 8),
      MAT_GOLD_INSERT,
    );
    bushing.rotation.x = Math.PI / 2;
    bushing.position.z = 0.42;
    drillGrp.add(bushing);
    carrier.add(drillGrp);
    handle.spinParts.push(drillGrp);
    carrier.position.set(0, 1.08, -0.68);
  }
  // ---------------------------------------------------------
  // LINE B: CYLINDER HEAD MACHINING (HD-M2..M4)
  // ---------------------------------------------------------
  else if (opId === 'hd_valve_seat') {
    // Angled (±18°) Twin-Spindle Pentroof Valve Seat Boring Head
    handle.spinAxis = 'y';
    tiltPivot = new THREE.Group();
    carrier.add(tiltPivot);

    const block = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.28), MAT_DARK_STEEL);
    block.position.y = 0.22;
    tiltPivot.add(block);

    for (const sz of [-0.075, 0.075]) {
      const sp = new THREE.Group();
      sp.position.set(0, 0.02, sz);
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.048, 0.14, 10),
        MAT_GOLD_INSERT,
      );
      cone.rotation.x = Math.PI;
      cone.position.y = -0.1;
      sp.add(cone);
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.018, 0.22, 8),
        MAT_BRIGHT_CARBIDE,
      );
      stem.position.y = 0.04;
      sp.add(stem);
      tiltPivot.add(sp);
      handle.spinParts.push(sp);
    }
    carrier.position.set(0, 1.72, 0);
  } else if (opId === 'hd_cam_bore') {
    // Twin Parallel Horizontal DOHC Cam Line-Boring Unit (from -X)
    handle.spinAxis = 'x';
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.38), MAT_DARK_STEEL);
    housing.position.x = -0.32;
    carrier.add(housing);

    for (const cz of [-0.1, 0.1]) {
      const bar = new THREE.Group();
      bar.position.z = cz;
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.024, 0.88, 10),
        MAT_BRIGHT_CARBIDE,
      );
      rod.rotation.z = Math.PI / 2;
      rod.position.x = 0.2;
      bar.add(rod);
      const tip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.038, 0.038, 0.04, 8),
        MAT_GOLD_INSERT,
      );
      tip.rotation.z = Math.PI / 2;
      tip.position.x = 0.56;
      bar.add(tip);
      carrier.add(bar);
      handle.spinParts.push(bar);
    }
    carrier.position.set(-0.56, 1.15, 0);
  } else if (opId === 'hd_port_flange') {
    // Horizontal Side Shoulder Mill for Intake (-Z) & Exhaust (+Z) Flanges
    handle.spinAxis = 'z';
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.24), MAT_DARK_STEEL);
    carrier.add(body);

    const cutter = new THREE.Group();
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.07, 12),
      MAT_GOLD_INSERT,
    );
    drum.rotation.x = Math.PI / 2;
    drum.position.z = 0.14;
    cutter.add(drum);
    carrier.add(cutter);
    handle.spinParts.push(cutter);
    carrier.position.set(0, 1.04, -0.58);
  }
  // ---------------------------------------------------------
  // LINE C: ENGINE ASSEMBLY (SUB-01..09) & EOL-10
  // ---------------------------------------------------------
  else if (opId === 'assy_block') {
    // Laser Serial Marker Pod + Vertical Cyan Beam
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.22), MAT_DARK_STEEL);
    pod.position.y = 0.18;
    carrier.add(pod);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 10), MAT_CYAN_STEEL);
    lens.position.y = 0.05;
    carrier.add(lens);
    aux = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.032, 0.65, 8), MAT_LASER_CYAN);
    aux.position.y = -0.32;
    aux.visible = false;
    carrier.add(aux);
    carrier.position.set(0, 1.88, 0);
  } else if (opId === 'assy_crankshaft') {
    // Heavy C-Hook Crank Inserter + Carried Crankshaft
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.2), MAT_AMBER);
    yoke.position.y = 0.22;
    carrier.add(yoke);
    for (const gx of [-0.26, 0.26]) {
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.08), MAT_BRUSHED_STEEL);
      jaw.position.set(gx, 0.06, 0);
      carrier.add(jaw);
    }
    subCarry = new THREE.Group();
    const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.72, 10), MAT_BRUSHED_STEEL);
    crank.rotation.z = Math.PI / 2;
    subCarry.add(crank);
    subCarry.position.y = -0.1;
    carrier.add(subCarry);
    carrier.position.set(0, 1.88, 0);
  } else if (opId === 'assy_pistons') {
    // Ring-Compressor Press Cylinder + Carried Piston Crown
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.3, 14), MAT_CYAN_STEEL);
    cyl.position.y = 0.18;
    carrier.add(cyl);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.066, 0.14, 12), MAT_BRUSHED_STEEL);
    sleeve.position.y = -0.02;
    carrier.add(sleeve);
    subCarry = new THREE.Group();
    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.06, 12), MAT_BRIGHT_CARBIDE);
    subCarry.add(piston);
    subCarry.position.y = -0.12;
    carrier.add(subCarry);
    carrier.position.set(-0.25, 1.86, 0);
  } else if (opId === 'assy_oil_pan') {
    // FIPG Sealant Bead Dispenser Nozzle + Amber Bead Glow
    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.028, 0.32, 10), MAT_DARK_STEEL);
    gun.position.y = 0.16;
    carrier.add(gun);
    aux = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), MAT_FIPG_GLOW);
    aux.position.y = -0.02;
    aux.visible = false;
    carrier.add(aux);
    subCarry = new THREE.Group();
    const pan = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.09, 0.3), MAT_DARK_COVER);
    subCarry.add(pan);
    subCarry.position.y = -0.18;
    subCarry.visible = false;
    carrier.add(subCarry);
    carrier.position.set(0, 1.62, 0);
  } else if (opId === 'assy_head') {
    // Signature 10-Spindle (2x5) Simultaneous Torque-Angle Nutrunner Array + Carried 16V Head
    handle.spinAxis = 'y';
    const manifold = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.18, 0.36), MAT_AMBER);
    manifold.position.y = 0.24;
    carrier.add(manifold);

    for (const bx of [-0.3, -0.15, 0, 0.15, 0.3]) {
      for (const bz of [-0.11, 0.11]) {
        const sock = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.022, 0.22, 6),
          MAT_BRIGHT_CARBIDE,
        );
        sock.position.set(bx, 0.04, bz);
        carrier.add(sock);
        handle.spinParts.push(sock);
      }
    }
    subCarry = new THREE.Group();
    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.3), MAT_BRUSHED_STEEL);
    subCarry.add(headMesh);
    subCarry.position.y = -0.16;
    carrier.add(subCarry);
    carrier.position.set(0, 1.98, 0);
  } else if (opId === 'assy_valvetrain') {
    // Dual Camshaft & 4-Coil Rail Inserter
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 0.3), MAT_CYAN_STEEL);
    frame.position.y = 0.2;
    carrier.add(frame);
    subCarry = new THREE.Group();
    const vCover = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.26), MAT_DARK_COVER);
    subCarry.add(vCover);
    for (const cx of [-0.24, -0.08, 0.08, 0.24]) {
      const coil = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.06), MAT_RED_CLAMP);
      coil.position.set(cx, 0.06, 0);
      subCarry.add(coil);
    }
    subCarry.position.y = -0.12;
    carrier.add(subCarry);
    carrier.position.set(0, 1.94, 0);
  } else if (opId === 'assy_timing') {
    // Front-Side (+X) Machine-Vision TDC Phase Alignment Frame + Green Lock Glow
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.38), MAT_DARK_STEEL);
    frame.position.x = 0.1;
    carrier.add(frame);
    aux = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.36, 0.3), MAT_VISION_GREEN);
    aux.position.x = 0.01;
    aux.visible = false;
    carrier.add(aux);
    carrier.position.set(0.64, 1.24, 0);
  } else if (opId === 'assy_intake') {
    // Rear-Side (-Z) Lateral Intake Plenum & GDI Rail Inserter
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.18), MAT_CYAN_STEEL);
    arm.position.z = -0.12;
    carrier.add(arm);
    subCarry = new THREE.Group();
    const plenum = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.62, 10), MAT_BRUSHED_STEEL);
    plenum.rotation.z = Math.PI / 2;
    subCarry.add(plenum);
    subCarry.position.z = 0.06;
    carrier.add(subCarry);
    carrier.position.set(0, 1.32, -0.62);
  } else if (opId === 'assy_exhaust_turbo') {
    // Front-Side (+Z) Lateral Exhaust / Twin-Scroll Turbo Inserter
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.18), MAT_AMBER);
    arm.position.z = 0.12;
    carrier.add(arm);
    subCarry = new THREE.Group();
    const manifold = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.1, 0.1), MAT_EXHAUST);
    subCarry.add(manifold);
    if (aspiration === 'turbo') {
      const turbo = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.03, 8, 12), MAT_EXHAUST);
      turbo.rotation.y = Math.PI / 2;
      turbo.position.set(0, -0.08, 0.06);
      subCarry.add(turbo);
    }
    subCarry.position.z = -0.06;
    carrier.add(subCarry);
    carrier.position.set(0, 1.28, 0.62);
  } else {
    // EOL-10: Horizontal Servo Motoring Shaft + Laser Scanner Bar
    handle.spinAxis = 'x';
    const driveMotor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.26), MAT_AMBER);
    driveMotor.position.x = 0.24;
    carrier.add(driveMotor);
    const coupler = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.38, 10),
      MAT_BRIGHT_CARBIDE,
    );
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = -0.06;
    coupler.add(shaft);
    const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 8), MAT_GOLD_INSERT);
    jaw.rotation.z = Math.PI / 2;
    jaw.position.x = -0.24;
    coupler.add(jaw);
    carrier.add(coupler);
    handle.spinParts.push(coupler);
    carrier.position.set(0.68, 0.98, 0);
  }

  carrier.scale.setScalar(scaleFactor);
  return { carrier, tiltPivot, aux, subCarry };
}

function updateDemoWorkpieceVisual(handle: MEStation3DHandle, showAfter: boolean): void {
  if (!handle.demoWorkpieceGroup) return;
  handle.demoShowingAfter = showAfter;
  const set = new Set<string>(handle.demoPrecedingIds);
  if (handle.lineId === 'block_machining') {
    if (showAfter) set.add(handle.opId);
    buildProgressiveBlockVisual(handle.demoWorkpieceGroup, set);
  } else if (handle.lineId === 'head_machining') {
    if (showAfter) set.add(handle.opId);
    buildProgressiveHeadVisual(handle.demoWorkpieceGroup, set);
  } else {
    const subId = handle.opId.startsWith('assy_')
      ? handle.opId.replace(/^assy_/, '')
      : handle.opId;
    const isEol = handle.opId === 'assy_eol_test';
    if (showAfter && !isEol) set.add(subId);
    buildProgressiveEngineAssemblyVisual(
      handle.demoWorkpieceGroup,
      set,
      showAfter && isEol,
      'turbo',
    );
  }
}

/**
 * Constructs a compact 3D Production Equipment Cell OR Manual/Semi-Auto Operator Workstation
 * with operation-specific 3D toolheads & authentic kinematics for all 21 PE operations.
 */
export function buildMEStation3D(
  design: MEStationDesign,
  aspiration: AspirationMode,
  options: {
    includeDemoWorkpiece?: boolean;
    includePedestal?: boolean;
    enableBeaconLight?: boolean;
    precedingOpIds?: string[];
  } = {},
): MEStation3DHandle {
  const root = new THREE.Group();
  root.name = design.id;

  const metrics = computeStationMetrics(design);

  const handle: MEStation3DHandle = {
    id: design.id,
    opId: design.id,
    lineId: design.lineId,
    root,
    design: { ...design },
    spinParts: [],
    spinAxis: 'y',
    workers: [],
    demoPrecedingIds: options.precedingOpIds ? [...options.precedingOpIds] : [],
    demoShowingAfter: false,
  };

  const accentHex =
    design.lineId === 'block_machining'
      ? '#4ea8de'
      : design.lineId === 'head_machining'
        ? '#9b85f5'
        : design.id === 'assy_eol_test'
          ? '#e5a93c'
          : '#58c47c';

  const zoneColor =
    design.lineId === 'block_machining'
      ? '#162536'
      : design.lineId === 'head_machining'
        ? '#201c36'
        : design.id === 'assy_eol_test'
          ? '#2a2417'
          : '#162a21';

  const lineAccentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.34,
    metalness: 0.48,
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

  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(W * 0.92, 0.045, 0.08),
    new THREE.MeshBasicMaterial({ color: accentHex }),
  );
  stripe.position.set(0, 0.022, D * 0.44);
  root.add(stripe);

  // 2) Feeding Interface & Worktable (top at y = 0.79)
  if (design.feeding === 'transfer_conveyor') {
    const convFrame = new THREE.Mesh(
      new THREE.BoxGeometry(W * 0.95, 0.74, 0.96),
      MAT_DARK_STEEL,
    );
    convFrame.position.y = 0.39;
    convFrame.castShadow = true;
    convFrame.receiveShadow = true;
    root.add(convFrame);

    for (let rx = -W * 0.38; rx <= W * 0.38; rx += 0.28) {
      const roller = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.88, 8),
        MAT_BRUSHED_STEEL,
      );
      roller.rotation.x = Math.PI / 2;
      roller.position.set(rx, 0.79, 0);
      root.add(roller);
    }
  } else {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.76, 0.88), MAT_DARK_STEEL);
    bench.position.y = 0.4;
    bench.castShadow = true;
    root.add(bench);

    const topPlate = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.05, 0.94), MAT_BRUSHED_STEEL);
    topPlate.position.y = 0.79;
    root.add(topPlate);

    if (design.feeding === 'agv_kitting') {
      const agv = new THREE.Group();
      agv.position.set(-W * 0.31, 0, D * 0.26);
      const agvBody = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.18, 0.42), lineAccentMat);
      agvBody.position.y = 0.12;
      agv.add(agvBody);
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.34), MAT_AMBER);
      tray.position.y = 0.31;
      agv.add(tray);
      root.add(agv);
    }
  }

  if (design.feeding === 'hoist_rail') {
    const railBeam = new THREE.Mesh(new THREE.BoxGeometry(W * 0.96, 0.12, 0.12), MAT_AMBER);
    railBeam.position.set(0, 3.05, 0);
    root.add(railBeam);
  }

  // 3) Animated Work-Holding Clamps (close onto workpiece during processing!)
  const clampGeo =
    design.fixture === 'hydraulic_auto'
      ? new THREE.BoxGeometry(0.26, 0.18, 0.12)
      : design.fixture === 'rollover_stand'
        ? new THREE.BoxGeometry(0.14, 0.32, 0.12)
        : new THREE.BoxGeometry(0.12, 0.22, 0.08);
  const clampMat =
    design.fixture === 'hydraulic_auto'
      ? MAT_AMBER
      : design.fixture === 'rollover_stand'
        ? lineAccentMat
        : MAT_RED_CLAMP;

  const clampLeft = new THREE.Mesh(clampGeo, clampMat);
  clampLeft.position.set(0, 0.92, -0.44);
  root.add(clampLeft);
  const clampRight = new THREE.Mesh(clampGeo, clampMat);
  clampRight.position.set(0, 0.92, 0.44);
  root.add(clampRight);
  handle.clampLeft = clampLeft;
  handle.clampRight = clampRight;

  // Optional Progressive Demo Workpiece (used in Solo Studio preview)
  if (options.includeDemoWorkpiece) {
    const wp = new THREE.Group();
    wp.scale.setScalar(0.84);
    wp.position.set(0, 0.8, 0);
    root.add(wp);
    handle.demoWorkpieceGroup = wp;
    updateDemoWorkpieceVisual(handle, false);
  }

  // 4) Enclosure / Robot Frame / Manual Workbench + Operation-Specific Toolhead!
  const isMachining =
    design.lineId === 'block_machining' || design.lineId === 'head_machining';
  const isEol = design.id === 'assy_eol_test';

  const toolScale = design.grade === 'manual' ? 0.78 : design.grade === 'semi_auto' ? 0.9 : 1.0;
  const builtTool = buildOperationToolhead(design.id, aspiration, handle, toolScale);
  handle.toolCarrier = builtTool.carrier;
  handle.toolTiltPivot = builtTool.tiltPivot;
  handle.auxEffectMesh = builtTool.aux;
  handle.subPartCarry = builtTool.subCarry;
  root.add(builtTool.carrier);

  if (design.grade === 'full_auto') {
    if (isMachining) {
      for (const px of [-W * 0.38, W * 0.38]) {
        for (const pz of [-D * 0.36, D * 0.36]) {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.75, 0.16), MAT_DARK_STEEL);
          col.position.set(px, 1.375, pz);
          col.castShadow = true;
          root.add(col);
        }
      }
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(W * 0.86, 0.36, D * 0.82),
        lineAccentMat,
      );
      crown.position.set(0, 2.86, 0);
      crown.castShadow = true;
      root.add(crown);

      for (const gz of [-D * 0.35, D * 0.35]) {
        const glass = new THREE.Mesh(
          new THREE.BoxGeometry(W * 0.66, 1.5, 0.04),
          MAT_SAFETY_GLASS,
        );
        glass.position.set(0, 1.65, gz);
        root.add(glass);
      }
    } else if (isEol) {
      for (const zSide of [-D * 0.36, D * 0.36]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(W * 0.82, 2.15, 0.14), MAT_DARK_STEEL);
        wall.position.set(0, 1.075, zSide);
        wall.castShadow = true;
        root.add(wall);
      }
      const arch = new THREE.Mesh(
        new THREE.BoxGeometry(W * 0.84, 0.24, D * 0.8),
        MAT_AMBER,
      );
      arch.position.set(0, 2.24, 0);
      root.add(arch);

      const scanner = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.07, D * 0.62),
        MAT_LASER_CYAN,
      );
      scanner.position.set(0, 1.72, 0);
      root.add(scanner);
      handle.scannerBar = scanner;
    } else {
      // Compact Articulated Robot Support Pedestal behind conveyor
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.36, 0.68, 12),
        MAT_DARK_STEEL,
      );
      ped.position.set(0, 0.34, -D * 0.33);
      root.add(ped);

      const robotYaw = new THREE.Group();
      robotYaw.position.set(0, 0.68, -D * 0.33);
      root.add(robotYaw);

      const shoulder = new THREE.Group();
      shoulder.position.y = 0.2;
      robotYaw.add(shoulder);

      const lowerArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, 0.16), MAT_AMBER);
      lowerArm.position.y = 0.45;
      shoulder.add(lowerArm);

      const elbow = new THREE.Group();
      elbow.position.y = 0.92;
      shoulder.add(elbow);

      const foreArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.65), MAT_BRUSHED_STEEL);
      foreArm.position.z = 0.3;
      elbow.add(foreArm);

      handle.robotYaw = robotYaw;
      handle.robotShoulder = shoulder;
      handle.robotElbow = elbow;
    }
  } else if (design.grade === 'semi_auto') {
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.55, 0.16), lineAccentMat);
    mast.position.set(-W * 0.34, 1.275, -D * 0.28);
    mast.castShadow = true;
    root.add(mast);

    const jibArm = new THREE.Mesh(new THREE.BoxGeometry(W * 0.72, 0.1, 0.12), lineAccentMat);
    jibArm.position.set(0, 2.5, -D * 0.1);
    root.add(jibArm);

    if (isEol) {
      const scanner = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.06, D * 0.56),
        MAT_LASER_CYAN,
      );
      scanner.position.set(0, 1.72, 0);
      root.add(scanner);
      handle.scannerBar = scanner;
    }

    const worker = createShopTechnicianMesh('#3a7ca5', design.lineSeqIndex * 1.1);
    worker.group.position.set(0.12, 0, D * 0.3);
    worker.group.rotation.y = Math.PI;
    root.add(worker.group);
    handle.workers.push(worker);
  } else {
    // Manual Craft Workstation Frame + Tool Balancers + Kitting Tote Rack + HMI
    for (const px of [-W * 0.36, W * 0.36]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.25, 0.08), MAT_BRUSHED_STEEL);
      post.position.set(px, 1.125, -D * 0.26);
      root.add(post);
    }
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.78, 0.08, 0.08), lineAccentMat);
    topBar.position.set(0, 2.25, -D * 0.26);
    root.add(topBar);

    for (const tx of [-0.24, 0.24]) {
      const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 10), MAT_AMBER);
      reel.rotation.x = Math.PI / 2;
      reel.position.set(tx, 2.13, 0.05);
      root.add(reel);
    }

    const rack = new THREE.Group();
    rack.position.set(-0.24, 0, -D * 0.32);
    for (const sy of [0.52, 0.98, 1.42]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.04, 0.28), MAT_DARK_STEEL);
      shelf.position.y = sy;
      shelf.rotation.x = 0.14;
      rack.add(shelf);
    }
    root.add(rack);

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
    const camPod = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.16), lineAccentMat);
    camPod.position.set(0.32, 2.02, 0.22);
    root.add(camPod);
  } else if (design.pokayoke === 'manual_gauge') {
    const gaugeTable = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.78, 0.3), MAT_BRUSHED_STEEL);
    gaugeTable.position.set(W * 0.34, 0.39, D * 0.2);
    root.add(gaugeTable);
  }

  // 6) Safety Perimeter
  if (design.safety === 'safety_fence') {
    for (const fx of [-W * 0.46, W * 0.46]) {
      for (const fz of [-D * 0.44, D * 0.44]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.4, 0.06), MAT_AMBER);
        p.position.set(fx, 0.7, fz);
        root.add(p);
      }
    }
  } else if (design.safety === 'light_curtain') {
    for (const lx of [-W * 0.42, W * 0.42]) {
      const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.35, 0.07), MAT_AMBER);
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

  // 7) Overhead Compact Op-Code Plate (B1..B6, H1..H5, A1..A9, EOL)
  const plateTex = getOpLabelTexture(getStationCompactCode(design), accentHex);
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex, side: THREE.DoubleSide });
  const plateY = design.grade === 'full_auto' && isMachining ? 3.28 : 2.7;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.36), plateMat);
  plate.position.set(0, plateY, D * 0.36);
  root.add(plate);
  const plateBack = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.36), plateMat);
  plateBack.position.set(0, plateY, D * 0.34);
  plateBack.rotation.y = Math.PI;
  root.add(plateBack);

  // 8) Andon 3-Color Stack Light Tower
  const andonPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 2.15, 6),
    MAT_BRUSHED_STEEL,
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
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 0.22), MAT_DARK_STEEL);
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
 * Animates each station with its EXACT PE operation-specific kinetic trajectory
 * driven by the dwelling workpiece's normalized cycleProgress (0..1).
 */
export function animateMEStation3D(
  handle: MEStation3DHandle,
  dt: number,
  time: number,
  isWorking: boolean,
  isFaulted: boolean,
  cycleProgress0to1 = -1,
): void {
  // 1) Andon 3-color tower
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

  const u =
    cycleProgress0to1 >= 0
      ? THREE.MathUtils.clamp(cycleProgress0to1, 0, 1)
      : (time * 0.38 + handle.design.lineSeqIndex * 0.13) % 1;

  // Solo demo workpiece swaps before/after completion at u = 0.78!
  if (handle.demoWorkpieceGroup) {
    const showAfter = isWorking && u >= 0.78;
    if (showAfter !== handle.demoShowingAfter) {
      updateDemoWorkpieceVisual(handle, showAfter);
    }
  }

  // Work-holding Clamps close during dwell
  if (handle.clampLeft && handle.clampRight) {
    const targetZ = isWorking && u > 0.04 && u < 0.96 ? 0.31 : 0.45;
    handle.clampLeft.position.z = THREE.MathUtils.lerp(
      handle.clampLeft.position.z,
      -targetZ,
      Math.min(1, dt * 10),
    );
    handle.clampRight.position.z = THREE.MathUtils.lerp(
      handle.clampRight.position.z,
      targetZ,
      Math.min(1, dt * 10),
    );
  }

  // Spin active rotating tools
  if (isWorking) {
    const spinRate = handle.opId === 'assy_eol_test' ? 32 : 22;
    for (const sp of handle.spinParts) {
      if (handle.spinAxis === 'x') sp.rotation.x += dt * spinRate;
      else if (handle.spinAxis === 'z') sp.rotation.z += dt * spinRate;
      else sp.rotation.y += dt * spinRate;
    }
  }

  const tc = handle.toolCarrier;
  const op = handle.opId;

  if (tc) {
    if (!isWorking) {
      // Smooth home/standby retract
      if (op === 'blk_main_bore' || op === 'hd_cam_bore') {
        tc.position.x = THREE.MathUtils.lerp(tc.position.x, -0.58, Math.min(1, dt * 6));
      } else if (op === 'blk_oil_gallery' || op === 'hd_port_flange' || op === 'assy_intake') {
        tc.position.z = THREE.MathUtils.lerp(tc.position.z, -0.64, Math.min(1, dt * 6));
      } else if (op === 'assy_exhaust_turbo') {
        tc.position.z = THREE.MathUtils.lerp(tc.position.z, 0.64, Math.min(1, dt * 6));
      } else if (op === 'assy_timing' || op === 'assy_eol_test') {
        tc.position.x = THREE.MathUtils.lerp(tc.position.x, 0.68, Math.min(1, dt * 6));
      } else {
        tc.position.y = THREE.MathUtils.lerp(tc.position.y, 1.94, Math.min(1, dt * 6));
      }
      if (handle.auxEffectMesh) handle.auxEffectMesh.visible = false;
      if (handle.subPartCarry) handle.subPartCarry.visible = false;
    } else {
      // Operation-specific authentic kinematic trajectory!
      if (op === 'blk_deck_mill' || op === 'hd_deck_mill') {
        const yCut = op === 'hd_deck_mill' ? 1.2 : 1.38;
        tc.position.y = yCut + (u < 0.08 || u > 0.92 ? 0.42 : 0);
        const pass2 = u >= 0.5;
        const pT = pass2 ? (u - 0.5) * 2 : u * 2;
        tc.position.x = pass2 ? THREE.MathUtils.lerp(0.32, -0.32, pT) : THREE.MathUtils.lerp(-0.32, 0.32, pT);
        tc.position.z = pass2 ? 0.1 : -0.1;
      } else if (op === 'blk_main_bore' || op === 'hd_cam_bore') {
        const feed = u < 0.55 ? u / 0.55 : 1 - (u - 0.55) / 0.45;
        tc.position.x = THREE.MathUtils.lerp(-0.56, 0.06, feed);
      } else if (op === 'blk_cyl_rough') {
        const plunge = u < 0.55 ? Math.sin((u / 0.55) * Math.PI * 0.5) : 1 - (u - 0.55) / 0.45;
        tc.position.x = 0;
        tc.position.y = THREE.MathUtils.lerp(1.92, 1.38, plunge);
      } else if (op === 'blk_cyl_hone') {
        const pair2 = u >= 0.5;
        tc.position.x = pair2 ? 0.13 : -0.13;
        const recip = Math.abs(Math.sin(u * Math.PI * 10));
        tc.position.y = 1.46 + recip * 0.24;
        if (handle.auxEffectMesh) handle.auxEffectMesh.visible = true;
      } else if (op === 'blk_bolt_tap') {
        const step = Math.min(9, Math.floor(u * 10));
        const localT = (u * 10) % 1;
        const xs = [-0.32, -0.16, 0, 0.16, 0.32];
        const bx = xs[step % 5];
        const bz = step < 5 ? -0.12 : 0.12;
        tc.position.set(bx, 1.56 - Math.sin(localT * Math.PI) * 0.22, bz);
      } else if (op === 'hd_plug_gdi') {
        const step = Math.min(3, Math.floor(u * 4));
        const localT = (u * 4) % 1;
        const xs = [-0.25, -0.083, 0.083, 0.25];
        tc.position.set(xs[step], 1.46 - Math.sin(localT * Math.PI) * 0.22, 0);
      } else if (op === 'blk_oil_gallery') {
        const step = Math.min(2, Math.floor(u * 3));
        const localT = (u * 3) % 1;
        const xs = [-0.22, 0, 0.22];
        tc.position.x = xs[step];
        tc.position.z = THREE.MathUtils.lerp(-0.68, -0.44, Math.sin(localT * Math.PI));
      } else if (op === 'hd_valve_seat') {
        const step = Math.min(3, Math.floor(u * 4));
        const localT = (u * 4) % 1;
        const xs = [-0.24, -0.08, 0.08, 0.24];
        tc.position.set(xs[step], 1.48 - Math.sin(localT * Math.PI) * 0.22, 0);
        if (handle.toolTiltPivot) {
          handle.toolTiltPivot.rotation.x = Math.sin(u * Math.PI * 8) * 0.3;
        }
      } else if (op === 'hd_port_flange') {
        const side2 = u >= 0.5;
        const pT = side2 ? (u - 0.5) * 2 : u * 2;
        tc.position.x = THREE.MathUtils.lerp(-0.32, 0.32, pT);
        tc.position.z = side2 ? 0.42 : -0.42;
        tc.rotation.y = side2 ? Math.PI : 0;
      } else if (op === 'assy_block') {
        tc.position.x = Math.sin(u * Math.PI * 4) * 0.28;
        tc.position.y = 1.82;
        if (handle.auxEffectMesh) handle.auxEffectMesh.visible = true;
      } else if (op === 'assy_crankshaft' || op === 'assy_head' || op === 'assy_valvetrain') {
        const lower = u < 0.55 ? u / 0.55 : u < 0.8 ? 1 : 1 - (u - 0.8) / 0.2;
        tc.position.y = THREE.MathUtils.lerp(1.96, op === 'assy_crankshaft' ? 1.24 : 1.54, lower);
        if (handle.subPartCarry) handle.subPartCarry.visible = u < 0.72;
      } else if (op === 'assy_pistons') {
        const step = Math.min(3, Math.floor(u * 4));
        const localT = (u * 4) % 1;
        const xs = [-0.25, -0.083, 0.083, 0.25];
        tc.position.set(xs[step], 1.66 - Math.sin(localT * Math.PI) * 0.32, 0);
        if (handle.subPartCarry) handle.subPartCarry.visible = localT < 0.65;
      } else if (op === 'assy_oil_pan') {
        if (u < 0.65) {
          const ang = (u / 0.65) * Math.PI * 2;
          tc.position.set(Math.cos(ang) * 0.32, 1.38, Math.sin(ang) * 0.14);
          if (handle.auxEffectMesh) handle.auxEffectMesh.visible = true;
          if (handle.subPartCarry) handle.subPartCarry.visible = false;
        } else {
          const pT = (u - 0.65) / 0.35;
          tc.position.set(0, THREE.MathUtils.lerp(1.62, 1.18, Math.sin(pT * Math.PI)), 0);
          if (handle.auxEffectMesh) handle.auxEffectMesh.visible = false;
          if (handle.subPartCarry) handle.subPartCarry.visible = pT < 0.6;
        }
      } else if (op === 'assy_timing') {
        const adv = Math.sin(u * Math.PI);
        tc.position.x = THREE.MathUtils.lerp(0.68, 0.44, adv);
        if (handle.auxEffectMesh) handle.auxEffectMesh.visible = u > 0.2 && u < 0.85;
      } else if (op === 'assy_intake') {
        const adv = Math.sin(u * Math.PI);
        tc.position.z = THREE.MathUtils.lerp(-0.64, -0.26, adv);
        if (handle.subPartCarry) handle.subPartCarry.visible = u < 0.68;
      } else if (op === 'assy_exhaust_turbo') {
        const adv = Math.sin(u * Math.PI);
        tc.position.z = THREE.MathUtils.lerp(0.64, 0.26, adv);
        if (handle.subPartCarry) handle.subPartCarry.visible = u < 0.68;
      } else if (op === 'assy_eol_test') {
        const adv = u < 0.2 ? u / 0.2 : u > 0.85 ? (1 - u) / 0.15 : 1;
        tc.position.x = THREE.MathUtils.lerp(0.68, 0.56, adv);
      }
    }
  }

  // Robot Arm tracking motion
  if (handle.robotYaw && handle.robotShoulder && handle.robotElbow) {
    if (isWorking) {
      handle.robotYaw.rotation.y = Math.sin(u * Math.PI * 2) * 0.28;
      handle.robotShoulder.rotation.x = 0.28 + Math.sin(u * Math.PI * 3) * 0.12;
      handle.robotElbow.rotation.x = 0.24 + Math.cos(u * Math.PI * 3) * 0.12;
    } else {
      handle.robotYaw.rotation.y = THREE.MathUtils.lerp(handle.robotYaw.rotation.y, 0, 0.08);
      handle.robotShoulder.rotation.x = THREE.MathUtils.lerp(handle.robotShoulder.rotation.x, 0.14, 0.08);
      handle.robotElbow.rotation.x = THREE.MathUtils.lerp(handle.robotElbow.rotation.x, 0.1, 0.08);
    }
  }

  // EOL Laser Scanner sweep
  if (handle.scannerBar) {
    handle.scannerBar.position.x = isWorking
      ? Math.sin(u * Math.PI * 4) * 0.52
      : THREE.MathUtils.lerp(handle.scannerBar.position.x, 0, 0.08);
  }

  // Shop Technician Motion
  for (const w of handle.workers) {
    const spd = isWorking ? 6.5 : 1.5;
    const amp = isWorking ? 0.28 : 0.04;
    const t = time * spd + w.phaseOffset;
    w.torso.rotation.x = (isWorking ? 0.16 : 0.04) + Math.sin(t * 0.5) * 0.04;
    w.leftArm.rotation.x = -0.8 + Math.sin(t) * amp;
    w.rightArm.rotation.x = -0.85 - Math.sin(t) * amp;
  }
}
