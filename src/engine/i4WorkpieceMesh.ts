import * as THREE from 'three';
import { AspirationMode } from './i4Physics';
import { WorkpieceStage } from '../types';

/**
 * Builds recognizable, progressively assembled 3D models of the 2.0L DOHC 16V I4 engine
 * as it moves down the Plant 04 Machining & Assembly Line (OP-10 -> OP-30 -> OP-70 -> OP-80).
 */
export function buildI4WorkpieceVisual(
  target: THREE.Group,
  stage: WorkpieceStage,
  aspiration: AspirationMode,
): void {
  while (target.children.length > 0) {
    target.remove(target.children[0]);
  }

  // Carrier Fixture Platen underneath the engine on the transfer conveyor
  const platenMat = new THREE.MeshStandardMaterial({
    color: '#1e2630',
    roughness: 0.58,
    metalness: 0.6,
  });
  const platen = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 0.86), platenMat);
  platen.position.y = 0.04;
  platen.castShadow = true;
  target.add(platen);

  // Engine sub-root oriented so the 4 cylinders run along the conveyor X axis
  const eng = new THREE.Group();
  eng.position.y = 0.08;
  target.add(eng);

  const roughCastMat = new THREE.MeshStandardMaterial({
    color: '#76818f',
    roughness: 0.78,
    metalness: 0.42,
  });
  const machinedAluMat = new THREE.MeshStandardMaterial({
    color: '#c3cedb',
    roughness: 0.24,
    metalness: 0.84,
  });
  const linerMat = new THREE.MeshStandardMaterial({
    color: '#343e4b',
    roughness: 0.22,
    metalness: 0.9,
  });
  const oilPanMat = new THREE.MeshStandardMaterial({
    color: '#222a34',
    roughness: 0.5,
    metalness: 0.62,
  });
  const copperGasketMat = new THREE.MeshStandardMaterial({
    color: '#b87642',
    roughness: 0.34,
    metalness: 0.82,
  });
  const valveCoverMat = new THREE.MeshStandardMaterial({
    color: '#202731',
    roughness: 0.42,
    metalness: 0.55,
  });
  const coilRedMat = new THREE.MeshStandardMaterial({
    color: '#cf4838',
    roughness: 0.36,
    metalness: 0.2,
  });
  const goldAccentMat = new THREE.MeshStandardMaterial({
    color: '#e5a93c',
    roughness: 0.32,
    metalness: 0.72,
  });
  const exhaustMat = new THREE.MeshStandardMaterial({
    color: '#806452',
    roughness: 0.48,
    metalness: 0.7,
  });

  const isMachined = stage !== 'raw_block_casting';
  const blockMat = isMachined ? machinedAluMat : roughCastMat;

  // 1) Lower Skirt & Cylinder Block Casting (4 cylinders along X: -0.30, -0.10, +0.10, +0.30)
  const lowerSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.42), blockMat);
  lowerSkirt.position.y = 0.12;
  lowerSkirt.castShadow = true;
  eng.add(lowerSkirt);

  const upperBlock = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.32, 0.34), blockMat);
  upperBlock.position.y = 0.34;
  upperBlock.castShadow = true;
  eng.add(upperBlock);

  const cylOffsetsX = [-0.3, -0.1, 0.1, 0.3];

  if (stage === 'raw_block_casting') {
    // Unmachined dark sand-cast bore indentations on top deck
    for (const cx of cylOffsetsX) {
      const roughHole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.072, 0.072, 0.025, 14),
        new THREE.MeshStandardMaterial({ color: '#272f38', roughness: 0.88 }),
      );
      roughHole.position.set(cx, 0.505, 0);
      eng.add(roughHole);
    }
    return;
  }

  if (stage === 'machined_block') {
    // Bright CNC-honed 4 cylinder sleeves & precision milled deck surface
    for (const cx of cylOffsetsX) {
      const honedRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.082, 0.082, 0.03, 18),
        linerMat,
      );
      honedRing.position.set(cx, 0.505, 0);
      eng.add(honedRing);

      const boreCenter = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068, 0.068, 0.034, 16),
        new THREE.MeshBasicMaterial({ color: '#141920' }),
      );
      boreCenter.position.set(cx, 0.507, 0);
      eng.add(boreCenter);
    }
    return;
  }

  // 2) OP-30 Long-Block Assembly: Oil Pan + Copper MLS Gasket + 16V DOHC Cylinder Head + Valve Cover + Coils
  const sump = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.11, 0.38), oilPanMat);
  sump.position.y = 0.04;
  eng.add(sump);

  const mlsGasket = new THREE.Mesh(new THREE.BoxGeometry(0.91, 0.022, 0.36), copperGasketMat);
  mlsGasket.position.y = 0.51;
  eng.add(mlsGasket);

  const cylHead = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.19, 0.38), machinedAluMat);
  cylHead.position.y = 0.615;
  cylHead.castShadow = true;
  eng.add(cylHead);

  const valveCover = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.11, 0.34), valveCoverMat);
  valveCover.position.y = 0.76;
  valveCover.castShadow = true;
  eng.add(valveCover);

  // 4 Red Coil-on-Plug Ignition Packs along top of DOHC cover
  for (const cx of cylOffsetsX) {
    const coil = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.08), coilRedMat);
    coil.position.set(cx, 0.83, 0);
    eng.add(coil);
  }

  // Rear Flywheel Disc (at -X end)
  const flywheel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.04, 18),
    linerMat,
  );
  flywheel.rotation.z = Math.PI / 2;
  flywheel.position.set(-0.48, 0.18, 0);
  eng.add(flywheel);

  if (stage === 'long_block_assy') {
    return;
  }

  // 3) OP-70 Dressed I4 Engine: Timing Sprockets + Intake Plenum + GDI Rail + Turbo (or NA Header)
  const timingCase = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.64, 0.36), machinedAluMat);
  timingCase.position.set(0.47, 0.44, 0);
  eng.add(timingCase);

  for (const cz of [-0.09, 0.09]) {
    const camPulley = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.045, 16),
      goldAccentMat,
    );
    camPulley.rotation.z = Math.PI / 2;
    camPulley.position.set(0.51, 0.69, cz);
    eng.add(camPulley);
  }
  const crankPulley = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 0.05, 16),
    goldAccentMat,
  );
  crankPulley.rotation.z = Math.PI / 2;
  crankPulley.position.set(0.51, 0.18, 0);
  crankPulley.name = 'spin_pulley';
  eng.add(crankPulley);

  // Intake Surge Plenum & Fuel Rail (-Z side)
  const plenum = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 0.78, 14),
    machinedAluMat,
  );
  plenum.rotation.z = Math.PI / 2;
  plenum.position.set(0, 0.62, -0.28);
  eng.add(plenum);

  const gdiRail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.76, 10),
    new THREE.MeshStandardMaterial({ color: '#4c8cb8', metalness: 0.78, roughness: 0.25 }),
  );
  gdiRail.rotation.z = Math.PI / 2;
  gdiRail.position.set(0, 0.74, -0.2);
  eng.add(gdiRail);

  // Exhaust Manifold (+Z side) + R&D Spec Hardware (Turbo vs NA)
  const exhaustCollector = new THREE.Mesh(
    new THREE.BoxGeometry(0.74, 0.12, 0.12),
    exhaustMat,
  );
  exhaustCollector.position.set(0, 0.56, 0.25);
  eng.add(exhaustCollector);

  if (aspiration === 'turbo') {
    const turbine = new THREE.Mesh(
      new THREE.TorusGeometry(0.08, 0.035, 10, 18),
      exhaustMat,
    );
    turbine.rotation.y = Math.PI / 2;
    turbine.position.set(-0.04, 0.44, 0.34);
    eng.add(turbine);

    const compressor = new THREE.Mesh(
      new THREE.TorusGeometry(0.088, 0.038, 10, 18),
      machinedAluMat,
    );
    compressor.rotation.y = Math.PI / 2;
    compressor.position.set(0.06, 0.44, 0.34);
    eng.add(compressor);

    // Over-top Charge Pipe from Turbo Compressor to Intake
    const chargePipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.64, 10),
      machinedAluMat,
    );
    chargePipe.rotation.x = Math.PI / 2;
    chargePipe.position.set(0.36, 0.87, 0.03);
    eng.add(chargePipe);
  } else {
    // Naturally Aspirated 4-1 Stainless Collector Pipe
    const naDownpipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.42, 12),
      exhaustMat,
    );
    naDownpipe.rotation.z = 0.45;
    naDownpipe.position.set(-0.22, 0.36, 0.29);
    eng.add(naDownpipe);
  }

  // 4) OP-80 EOL Cold-Test Passed QA Tag (Green QC Seal LED on Front Valve Cover)
  if (stage === 'tested_i4_engine') {
    const qcBadge = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.045, 0.14),
      new THREE.MeshBasicMaterial({ color: '#58c47c' }),
    );
    qcBadge.position.set(0.34, 0.84, 0);
    eng.add(qcBadge);
  }
}

/**
 * Builds a dedicated 16V DOHC Aluminum Cylinder Head workpiece on a carrier platen
 * for Line B (Head Wet Machining Line) so machined heads are visually distinct from blocks.
 */
export function buildCylinderHeadWorkpieceVisual(
  target: THREE.Group,
  machined: boolean,
): void {
  while (target.children.length > 0) {
    target.remove(target.children[0]);
  }

  const platen = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 0.07, 0.78),
    new THREE.MeshStandardMaterial({ color: '#202636', roughness: 0.55, metalness: 0.6 }),
  );
  platen.position.y = 0.035;
  platen.castShadow = true;
  target.add(platen);

  const headRoot = new THREE.Group();
  headRoot.position.y = 0.07;
  target.add(headRoot);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: machined ? '#cfd9e6' : '#7c8394',
    roughness: machined ? 0.22 : 0.76,
    metalness: machined ? 0.86 : 0.44,
  });
  const boreMat = new THREE.MeshStandardMaterial({
    color: machined ? '#2c3547' : '#232833',
    roughness: machined ? 0.28 : 0.88,
    metalness: machined ? 0.8 : 0.2,
  });
  const bridgeMat = new THREE.MeshStandardMaterial({
    color: machined ? '#9d8df2' : '#5e6575',
    roughness: 0.38,
    metalness: 0.68,
  });

  // Main pentroof aluminum head casting
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.24, 0.46), bodyMat);
  body.position.y = 0.14;
  body.castShadow = true;
  headRoot.add(body);

  // Side intake & exhaust port flange ribs
  for (const sideZ of [-0.26, 0.26]) {
    for (const px of [-0.28, -0.095, 0.095, 0.28]) {
      const port = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.08, 12), boreMat);
      port.rotation.x = Math.PI / 2;
      port.position.set(px, 0.14, sideZ);
      headRoot.add(port);
    }
  }

  // Dual DOHC camshaft bearing bridges & 4 central spark plug wells
  for (const bx of [-0.36, -0.18, 0, 0.18, 0.36]) {
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.11, 0.42), bridgeMat);
    bridge.position.set(bx, 0.295, 0);
    headRoot.add(bridge);
  }
  for (const cx of [-0.28, -0.095, 0.095, 0.28]) {
    const plugWell = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.08, 10), boreMat);
    plugWell.position.set(cx, 0.28, 0);
    headRoot.add(plugWell);

    // Dual valve spring bosses on intake & exhaust side
    if (machined) {
      for (const vz of [-0.14, 0.14]) {
        const seat = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.032, 0.05, 10),
          new THREE.MeshStandardMaterial({ color: '#c4a66a', roughness: 0.28, metalness: 0.85 }),
        );
        seat.position.set(cx, 0.275, vz);
        headRoot.add(seat);
      }
    }
  }
}

/**
 * Builds a wooden pallet loaded with either 3 Raw Cast Aluminum I4 Blocks (Inbound)
 * or 1 Finished EOL-Passed 2.0L DOHC 16V I4 Engine in a Steel Shipping Cradle (Outbound).
 */
export function buildI4CargoPalletMesh(
  kind: 'raw_steel' | 'finished_goods',
  aspiration: AspirationMode,
): THREE.Group {
  const g = new THREE.Group();

  const woodMat = new THREE.MeshStandardMaterial({
    color: '#7c5836',
    roughness: 0.85,
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.14, 1.16), woodMat);
  base.position.y = 0.07;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  if (kind === 'raw_steel') {
    // 3 Raw Sand-Cast Aluminum I4 Engine Blocks lined up on the pallet
    const castMat = new THREE.MeshStandardMaterial({
      color: '#7c8999',
      roughness: 0.72,
      metalness: 0.48,
    });
    const holeMat = new THREE.MeshStandardMaterial({ color: '#222831', roughness: 0.85 });

    for (let i = 0; i < 3; i++) {
      const zOff = -0.34 + i * 0.34;
      const blk = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.34, 0.26), castMat);
      blk.position.set(0, 0.31, zOff);
      blk.castShadow = true;
      g.add(blk);

      for (const bx of [-0.3, -0.1, 0.1, 0.3]) {
        const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 10), holeMat);
        bore.position.set(bx, 0.485, zOff);
        g.add(bore);
      }
    }
  } else {
    // Finished Certified I4 2.0L Engine mounted in a yellow steel transport cradle!
    const cradleMat = new THREE.MeshStandardMaterial({
      color: '#d99326',
      roughness: 0.38,
      metalness: 0.55,
    });
    for (const cx of [-0.52, 0.52]) {
      for (const cz of [-0.4, 0.4]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.84, 0.06), cradleMat);
        post.position.set(cx, 0.56, cz);
        g.add(post);
      }
    }
    const topRailL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.05), cradleMat);
    topRailL.position.set(0, 0.98, -0.4);
    g.add(topRailL);
    const topRailR = topRailL.clone();
    topRailR.position.z = 0.4;
    g.add(topRailR);

    const enginePreview = new THREE.Group();
    buildI4WorkpieceVisual(enginePreview, 'tested_i4_engine', aspiration);
    enginePreview.position.y = 0.12;
    g.add(enginePreview);
  }

  return g;
}
