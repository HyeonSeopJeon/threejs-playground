import * as THREE from 'three';
import { AspirationMode } from './i4Physics';
import { WorkpieceStage } from '../types';

// Shared module-level materials so frequent per-station workpiece rebuilds
// never allocate duplicate GPU shaders or leak memory.
const MAT_PLATEN = new THREE.MeshStandardMaterial({
  color: '#1e2630',
  roughness: 0.58,
  metalness: 0.6,
});
const MAT_HEAD_PLATEN = new THREE.MeshStandardMaterial({
  color: '#202636',
  roughness: 0.55,
  metalness: 0.6,
});
const MAT_ROUGH_CAST = new THREE.MeshStandardMaterial({
  color: '#6e7885',
  roughness: 0.8,
  metalness: 0.4,
});
const MAT_MACHINED_ALU = new THREE.MeshStandardMaterial({
  color: '#c3cedb',
  roughness: 0.24,
  metalness: 0.84,
});
const MAT_BRIGHT_DECK = new THREE.MeshStandardMaterial({
  color: '#e5edf7',
  roughness: 0.14,
  metalness: 0.94,
});
const MAT_LINER = new THREE.MeshStandardMaterial({
  color: '#343e4b',
  roughness: 0.22,
  metalness: 0.9,
});
const MAT_HONED_LINER = new THREE.MeshStandardMaterial({
  color: '#8ba4bf',
  roughness: 0.16,
  metalness: 0.95,
});
const MAT_OIL_PAN = new THREE.MeshStandardMaterial({
  color: '#222a34',
  roughness: 0.5,
  metalness: 0.62,
});
const MAT_COPPER = new THREE.MeshStandardMaterial({
  color: '#b87642',
  roughness: 0.34,
  metalness: 0.82,
});
const MAT_VALVE_COVER = new THREE.MeshStandardMaterial({
  color: '#202731',
  roughness: 0.42,
  metalness: 0.55,
});
const MAT_COIL_RED = new THREE.MeshStandardMaterial({
  color: '#cf4838',
  roughness: 0.36,
  metalness: 0.2,
});
const MAT_GOLD = new THREE.MeshStandardMaterial({
  color: '#e5a93c',
  roughness: 0.32,
  metalness: 0.72,
});
const MAT_EXHAUST = new THREE.MeshStandardMaterial({
  color: '#806452',
  roughness: 0.48,
  metalness: 0.7,
});
const MAT_GDI_BLUE = new THREE.MeshStandardMaterial({
  color: '#4c8cb8',
  metalness: 0.78,
  roughness: 0.25,
});
const MAT_QC_GREEN = new THREE.MeshBasicMaterial({ color: '#58c47c' });
const MAT_DARK_HOLE = new THREE.MeshBasicMaterial({ color: '#11161e' });
const MAT_HEAD_CAST = new THREE.MeshStandardMaterial({
  color: '#767d8e',
  roughness: 0.78,
  metalness: 0.42,
});
const MAT_HEAD_BRIDGE_RAW = new THREE.MeshStandardMaterial({
  color: '#5e6575',
  roughness: 0.62,
  metalness: 0.48,
});
const MAT_HEAD_BRIDGE_MACH = new THREE.MeshStandardMaterial({
  color: '#a897ff',
  roughness: 0.26,
  metalness: 0.78,
});
const MAT_BRONZE_SEAT = new THREE.MeshStandardMaterial({
  color: '#d4ab63',
  roughness: 0.22,
  metalness: 0.88,
});
const MAT_PISTON_ALU = new THREE.MeshStandardMaterial({
  color: '#dde6f0',
  roughness: 0.18,
  metalness: 0.9,
});
const MAT_CRANK_STEEL = new THREE.MeshStandardMaterial({
  color: '#5a6675',
  roughness: 0.26,
  metalness: 0.88,
});
const MAT_CHAIN_DARK = new THREE.MeshStandardMaterial({
  color: '#2b3038',
  roughness: 0.55,
  metalness: 0.75,
});
const MAT_WOOD = new THREE.MeshStandardMaterial({
  color: '#7c5836',
  roughness: 0.85,
});
const MAT_CRADLE = new THREE.MeshStandardMaterial({
  color: '#d99326',
  roughness: 0.38,
  metalness: 0.55,
});

const CYL_OFFSETS_X = [-0.3, -0.1, 0.1, 0.3];
const MAIN_OFFSETS_X = [-0.42, -0.21, 0, 0.21, 0.42];
const BOLT_OFFSETS_X = [-0.38, -0.19, 0, 0.19, 0.38];

function clearGroup(target: THREE.Group): void {
  while (target.children.length > 0) {
    target.remove(target.children[0]);
  }
}

function addPlaten(target: THREE.Group, isHead = false): void {
  const platen = new THREE.Mesh(
    isHead
      ? new THREE.BoxGeometry(1.06, 0.07, 0.78)
      : new THREE.BoxGeometry(1.12, 0.08, 0.86),
    isHead ? MAT_HEAD_PLATEN : MAT_PLATEN,
  );
  platen.position.y = isHead ? 0.035 : 0.04;
  platen.castShadow = true;
  target.add(platen);
}

/**
 * Progressive Cylinder Block visual reflecting EXACT completed PE machining ops:
 * blk_deck_mill, blk_main_bore, blk_cyl_rough, blk_cyl_hone, blk_bolt_tap, blk_oil_gallery.
 */
export function buildProgressiveBlockVisual(
  target: THREE.Group,
  completedOpIds: ReadonlySet<string>,
): void {
  clearGroup(target);
  addPlaten(target, false);

  const eng = new THREE.Group();
  eng.position.y = 0.08;
  target.add(eng);

  const hasDeck = completedOpIds.has('blk_deck_mill');
  const hasMain = completedOpIds.has('blk_main_bore');
  const hasRough = completedOpIds.has('blk_cyl_rough');
  const hasHone = completedOpIds.has('blk_cyl_hone');
  const hasTap = completedOpIds.has('blk_bolt_tap');
  const hasOil = completedOpIds.has('blk_oil_gallery');

  const baseMat = hasDeck || hasHone ? MAT_MACHINED_ALU : MAT_ROUGH_CAST;

  const lowerSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.42), baseMat);
  lowerSkirt.position.y = 0.12;
  lowerSkirt.castShadow = true;
  eng.add(lowerSkirt);

  const upperBlock = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.32, 0.34), baseMat);
  upperBlock.position.y = 0.34;
  upperBlock.castShadow = true;
  eng.add(upperBlock);

  // BLK-M1: Mirror-bright milled top deck surface
  if (hasDeck) {
    const deckPlate = new THREE.Mesh(new THREE.BoxGeometry(0.91, 0.024, 0.35), MAT_BRIGHT_DECK);
    deckPlate.position.y = 0.505;
    eng.add(deckPlate);
  }

  // BLK-M2: Lower crankshaft main bearing line-bored tunnel + 5 saddles
  if (hasMain) {
    const tunnel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, 0.98, 12),
      MAT_BRIGHT_DECK,
    );
    tunnel.rotation.z = Math.PI / 2;
    tunnel.position.set(0, 0.1, 0);
    eng.add(tunnel);

    for (const mx of MAIN_OFFSETS_X) {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.088, 0.088, 0.045, 12),
        MAT_BRONZE_SEAT,
      );
      ring.rotation.z = Math.PI / 2;
      ring.position.set(mx, 0.1, 0);
      eng.add(ring);
    }
  }

  // BLK-M3 / BLK-M4: 4 Cylinder Bores (rough cast indent -> rough bored collar -> honed metallic sleeve)
  for (const cx of CYL_OFFSETS_X) {
    if (hasHone) {
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.086, 0.086, 0.04, 16),
        MAT_HONED_LINER,
      );
      sleeve.position.set(cx, 0.512, 0);
      eng.add(sleeve);

      const inner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.072, 0.072, 0.046, 14),
        MAT_DARK_HOLE,
      );
      inner.position.set(cx, 0.515, 0);
      eng.add(inner);
    } else if (hasRough) {
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.082, 0.082, 0.036, 14),
        MAT_LINER,
      );
      collar.position.set(cx, 0.51, 0);
      eng.add(collar);

      const inner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.065, 0.042, 12),
        MAT_DARK_HOLE,
      );
      inner.position.set(cx, 0.513, 0);
      eng.add(inner);
    } else {
      const roughHole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068, 0.068, 0.022, 12),
        MAT_DARK_HOLE,
      );
      roughHole.position.set(cx, 0.506, 0);
      eng.add(roughHole);
    }
  }

  // BLK-M5: 10 M10 Head Bolt Bosses & Threaded Holes
  if (hasTap) {
    for (const bx of BOLT_OFFSETS_X) {
      for (const bz of [-0.142, 0.142]) {
        const boss = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.022, 0.026, 8),
          MAT_GOLD,
        );
        boss.position.set(bx, 0.522, bz);
        eng.add(boss);

        const threadHole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.011, 0.011, 0.032, 6),
          MAT_DARK_HOLE,
        );
        threadHole.position.set(bx, 0.524, bz);
        eng.add(threadHole);
      }
    }
  }

  // BLK-M6: High-Pressure Side Oil Gallery Rail & Brass End Plug
  if (hasOil) {
    const rail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.94, 10),
      MAT_GDI_BLUE,
    );
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, 0.25, -0.195);
    eng.add(rail);

    const plug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.034, 0.034, 0.03, 8),
      MAT_GOLD,
    );
    plug.rotation.z = Math.PI / 2;
    plug.position.set(0.48, 0.25, -0.195);
    eng.add(plug);
  }
}

/**
 * Progressive 16V DOHC Cylinder Head visual reflecting EXACT completed PE head ops:
 * hd_deck_mill, hd_valve_seat, hd_cam_bore, hd_port_flange, hd_plug_gdi.
 */
export function buildProgressiveHeadVisual(
  target: THREE.Group,
  completedOpIds: ReadonlySet<string>,
): void {
  clearGroup(target);
  addPlaten(target, true);

  const headRoot = new THREE.Group();
  headRoot.position.y = 0.07;
  target.add(headRoot);

  const hasDeck = completedOpIds.has('hd_deck_mill');
  const hasSeat = completedOpIds.has('hd_valve_seat');
  const hasCam = completedOpIds.has('hd_cam_bore');
  const hasPort = completedOpIds.has('hd_port_flange');
  const hasPlug = completedOpIds.has('hd_plug_gdi');

  const bodyMat = hasDeck || hasCam ? MAT_MACHINED_ALU : MAT_HEAD_CAST;
  const bridgeMat = hasCam ? MAT_HEAD_BRIDGE_MACH : MAT_HEAD_BRIDGE_RAW;

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.24, 0.46), bodyMat);
  body.position.y = 0.14;
  body.castShadow = true;
  headRoot.add(body);

  // HD-M1: Mirror-bright lower combustion deck surface
  if (hasDeck) {
    const lowerDeck = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.025, 0.48), MAT_BRIGHT_DECK);
    lowerDeck.position.y = 0.02;
    headRoot.add(lowerDeck);
  }

  // HD-M4: Intake (-Z) & Exhaust (+Z) Manifold Side Flanges + Machined Ports
  for (const sideZ of [-0.255, 0.255]) {
    if (hasPort) {
      const flange = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.14, 0.032), MAT_BRIGHT_DECK);
      flange.position.set(0, 0.14, sideZ);
      headRoot.add(flange);
    }
    for (const px of [-0.28, -0.095, 0.095, 0.28]) {
      const port = new THREE.Mesh(
        new THREE.CylinderGeometry(0.052, 0.052, hasPort ? 0.055 : 0.04, 10),
        hasPort ? MAT_DARK_HOLE : MAT_HEAD_BRIDGE_RAW,
      );
      port.rotation.x = Math.PI / 2;
      port.position.set(px, 0.14, sideZ + (sideZ > 0 ? 0.01 : -0.01));
      headRoot.add(port);
    }
  }

  // HD-M3: Dual DOHC Cam Bearing Bridges & Twin Line-Bored Cam Tunnels
  for (const bx of [-0.36, -0.18, 0, 0.18, 0.36]) {
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.11, 0.42), bridgeMat);
    bridge.position.set(bx, 0.295, 0);
    headRoot.add(bridge);
  }
  if (hasCam) {
    for (const cz of [-0.11, 0.11]) {
      const camTunnel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.038, 0.038, 0.92, 10),
        MAT_BRIGHT_DECK,
      );
      camTunnel.rotation.z = Math.PI / 2;
      camTunnel.position.set(0, 0.3, cz);
      headRoot.add(camTunnel);
    }
  }

  // HD-M2: 16 Bronze Valve Seat Rings & Guides
  for (const cx of [-0.28, -0.095, 0.095, 0.28]) {
    if (hasSeat) {
      for (const vx of [-0.042, 0.042]) {
        for (const vz of [-0.15, 0.15]) {
          const seat = new THREE.Mesh(
            new THREE.CylinderGeometry(0.025, 0.025, 0.048, 8),
            MAT_BRONZE_SEAT,
          );
          seat.position.set(cx + vx, 0.275, vz);
          headRoot.add(seat);
        }
      }
    }

    // HD-M5: Central Spark Plug & GDI Injector Sleeves
    const plugWell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.078, 10),
      hasPlug ? MAT_GDI_BLUE : MAT_DARK_HOLE,
    );
    plugWell.position.set(cx, 0.28, 0);
    headRoot.add(plugWell);
    if (hasPlug) {
      const tip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.018, 0.09, 8),
        MAT_DARK_HOLE,
      );
      tip.position.set(cx, 0.285, 0);
      headRoot.add(tip);
    }
  }
}

/**
 * Progressive Clean Engine Assembly visual reflecting every exact PE sub-assembly ID
 * (block, crankshaft, pistons, oil_pan, head, valvetrain, timing, intake, exhaust_turbo) + eolPassed.
 */
export function buildProgressiveEngineAssemblyVisual(
  target: THREE.Group,
  installedSubIds: ReadonlySet<string>,
  eolPassed: boolean,
  aspiration: AspirationMode,
): void {
  clearGroup(target);
  addPlaten(target, false);

  const eng = new THREE.Group();
  eng.position.y = 0.08;
  target.add(eng);

  const hasCrank = installedSubIds.has('crankshaft');
  const hasPistons = installedSubIds.has('pistons');
  const hasOilPan = installedSubIds.has('oil_pan');
  const hasHead = installedSubIds.has('head');
  const hasValve = installedSubIds.has('valvetrain');
  const hasTiming = installedSubIds.has('timing');
  const hasIntake = installedSubIds.has('intake');
  const hasExhaust = installedSubIds.has('exhaust_turbo');

  // Base machined honed cylinder block (SUB-01)
  const lowerSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.42), MAT_MACHINED_ALU);
  lowerSkirt.position.y = 0.12;
  lowerSkirt.castShadow = true;
  eng.add(lowerSkirt);

  const upperBlock = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.32, 0.34), MAT_MACHINED_ALU);
  upperBlock.position.y = 0.34;
  upperBlock.castShadow = true;
  eng.add(upperBlock);

  // Cylinder honed sleeves (always visible before head covers them)
  if (!hasHead) {
    for (const cx of CYL_OFFSETS_X) {
      const honedRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.084, 0.084, 0.03, 14),
        MAT_HONED_LINER,
      );
      honedRing.position.set(cx, 0.505, 0);
      eng.add(honedRing);

      const boreCenter = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068, 0.068, 0.034, 12),
        MAT_DARK_HOLE,
      );
      boreCenter.position.set(cx, 0.507, 0);
      eng.add(boreCenter);
    }
  }

  // SUB-02: Forged Crankshaft snout (+X), rear flywheel (-X), main cap rail
  if (hasCrank) {
    const crankShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 1.06, 12),
      MAT_CRANK_STEEL,
    );
    crankShaft.rotation.z = Math.PI / 2;
    crankShaft.position.set(0.02, 0.18, 0);
    eng.add(crankShaft);

    const flywheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.04, 16),
      MAT_LINER,
    );
    flywheel.rotation.z = Math.PI / 2;
    flywheel.position.set(-0.48, 0.18, 0);
    eng.add(flywheel);
  }

  // SUB-03: 4 Bright Aluminum Piston Crowns seated in cylinder bores (visible before head!)
  if (hasPistons && !hasHead) {
    CYL_OFFSETS_X.forEach((cx, i) => {
      const lift = i === 0 || i === 3 ? 0.015 : -0.022;
      const crown = new THREE.Mesh(
        new THREE.CylinderGeometry(0.066, 0.066, 0.04, 14),
        MAT_PISTON_ALU,
      );
      crown.position.set(cx, 0.515 + lift, 0);
      eng.add(crown);
    });
  }

  // SUB-04: Baffled Black Aluminum Oil Pan Sump
  if (hasOilPan) {
    const sump = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.11, 0.38), MAT_OIL_PAN);
    sump.position.y = 0.04;
    eng.add(sump);
  }

  // SUB-05: Copper MLS Gasket + Machined 16V Cylinder Head + 10 Head Bolt Heads
  if (hasHead) {
    const mlsGasket = new THREE.Mesh(new THREE.BoxGeometry(0.91, 0.022, 0.36), MAT_COPPER);
    mlsGasket.position.y = 0.51;
    eng.add(mlsGasket);

    const cylHead = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.19, 0.38), MAT_MACHINED_ALU);
    cylHead.position.y = 0.615;
    cylHead.castShadow = true;
    eng.add(cylHead);

    if (!hasValve) {
      // Exposed twin camshaft lobes & 10 head bolts before valve cover goes on!
      for (const cz of [-0.1, 0.1]) {
        const cam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.032, 0.84, 10),
          MAT_CRANK_STEEL,
        );
        cam.rotation.z = Math.PI / 2;
        cam.position.set(0, 0.725, cz);
        eng.add(cam);
      }
      for (const bx of BOLT_OFFSETS_X) {
        for (const bz of [-0.15, 0.15]) {
          const bolt = new THREE.Mesh(
            new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6),
            MAT_GOLD,
          );
          bolt.position.set(bx, 0.72, bz);
          eng.add(bolt);
        }
      }
    }
  }

  // SUB-06: DOHC Valve Cover + 4 Red Coil-on-Plug Packs
  if (hasValve) {
    const valveCover = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.11, 0.34), MAT_VALVE_COVER);
    valveCover.position.y = 0.76;
    valveCover.castShadow = true;
    eng.add(valveCover);

    for (const cx of CYL_OFFSETS_X) {
      const coil = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.08), MAT_COIL_RED);
      coil.position.set(cx, 0.83, 0);
      eng.add(coil);
    }
  }

  // SUB-07: Front 2:1 Timing Case, Dual Gold Cam Sprockets, Crank Pulley & Chain
  if (hasTiming) {
    const timingCase = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.64, 0.36), MAT_MACHINED_ALU);
    timingCase.position.set(0.47, 0.44, 0);
    eng.add(timingCase);

    for (const cz of [-0.09, 0.09]) {
      const camPulley = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 0.045, 14),
        MAT_GOLD,
      );
      camPulley.rotation.z = Math.PI / 2;
      camPulley.position.set(0.51, 0.69, cz);
      eng.add(camPulley);
    }
    const crankPulley = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.05, 14),
      MAT_GOLD,
    );
    crankPulley.rotation.z = Math.PI / 2;
    crankPulley.position.set(0.51, 0.18, 0);
    crankPulley.name = 'spin_pulley';
    eng.add(crankPulley);

    // Connecting timing chain runs
    for (const sz of [-0.06, 0.06]) {
      const chain = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.5, 0.025), MAT_CHAIN_DARK);
      chain.position.set(0.51, 0.43, sz);
      chain.rotation.x = sz > 0 ? 0.08 : -0.08;
      eng.add(chain);
    }
  }

  // SUB-08: Rear Intake Surge Plenum & Blue GDI Fuel Rail
  if (hasIntake) {
    const plenum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 0.78, 12),
      MAT_MACHINED_ALU,
    );
    plenum.rotation.z = Math.PI / 2;
    plenum.position.set(0, 0.62, -0.28);
    eng.add(plenum);

    const gdiRail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.76, 8),
      MAT_GDI_BLUE,
    );
    gdiRail.rotation.z = Math.PI / 2;
    gdiRail.position.set(0, 0.74, -0.2);
    eng.add(gdiRail);
  }

  // SUB-09: Exhaust Manifold + Twin-Scroll Turbocharger OR 4-1 NA Header
  if (hasExhaust) {
    const exhaustCollector = new THREE.Mesh(
      new THREE.BoxGeometry(0.74, 0.12, 0.12),
      MAT_EXHAUST,
    );
    exhaustCollector.position.set(0, 0.56, 0.25);
    eng.add(exhaustCollector);

    if (aspiration === 'turbo') {
      const turbine = new THREE.Mesh(
        new THREE.TorusGeometry(0.08, 0.035, 8, 14),
        MAT_EXHAUST,
      );
      turbine.rotation.y = Math.PI / 2;
      turbine.position.set(-0.04, 0.44, 0.34);
      eng.add(turbine);

      const compressor = new THREE.Mesh(
        new THREE.TorusGeometry(0.088, 0.038, 8, 14),
        MAT_MACHINED_ALU,
      );
      compressor.rotation.y = Math.PI / 2;
      compressor.position.set(0.06, 0.44, 0.34);
      eng.add(compressor);

      const chargePipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.028, 0.64, 8),
        MAT_MACHINED_ALU,
      );
      chargePipe.rotation.x = Math.PI / 2;
      chargePipe.position.set(0.36, 0.87, 0.03);
      eng.add(chargePipe);
    } else {
      const naDownpipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.42, 10),
        MAT_EXHAUST,
      );
      naDownpipe.rotation.z = 0.45;
      naDownpipe.position.set(-0.22, 0.36, 0.29);
      eng.add(naDownpipe);
    }
  }

  // EOL Cold-Test Passed Green Seal Badge
  if (eolPassed) {
    const qcBadge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.14), MAT_QC_GREEN);
    qcBadge.position.set(0.34, 0.84, 0);
    eng.add(qcBadge);
  }
}

/**
 * Backward-compatible stage-based wrapper delegating to shared-material progressive builders.
 */
export function buildI4WorkpieceVisual(
  target: THREE.Group,
  stage: WorkpieceStage,
  aspiration: AspirationMode,
): void {
  if (stage === 'raw_block_casting') {
    buildProgressiveBlockVisual(target, new Set());
    return;
  }
  if (stage === 'machined_block') {
    buildProgressiveBlockVisual(
      target,
      new Set([
        'blk_deck_mill',
        'blk_main_bore',
        'blk_cyl_rough',
        'blk_cyl_hone',
        'blk_bolt_tap',
        'blk_oil_gallery',
      ]),
    );
    return;
  }
  if (stage === 'long_block_assy') {
    buildProgressiveEngineAssemblyVisual(
      target,
      new Set(['block', 'crankshaft', 'pistons', 'oil_pan', 'head', 'valvetrain']),
      false,
      aspiration,
    );
    return;
  }
  if (stage === 'dressed_i4_engine') {
    buildProgressiveEngineAssemblyVisual(
      target,
      new Set([
        'block',
        'crankshaft',
        'pistons',
        'oil_pan',
        'head',
        'valvetrain',
        'timing',
        'intake',
        'exhaust_turbo',
      ]),
      false,
      aspiration,
    );
    return;
  }
  buildProgressiveEngineAssemblyVisual(
    target,
    new Set([
      'block',
      'crankshaft',
      'pistons',
      'oil_pan',
      'head',
      'valvetrain',
      'timing',
      'intake',
      'exhaust_turbo',
    ]),
    true,
    aspiration,
  );
}

/**
 * Backward-compatible cylinder head wrapper delegating to buildProgressiveHeadVisual.
 */
export function buildCylinderHeadWorkpieceVisual(
  target: THREE.Group,
  machined: boolean,
): void {
  buildProgressiveHeadVisual(
    target,
    machined
      ? new Set(['hd_deck_mill', 'hd_valve_seat', 'hd_cam_bore', 'hd_port_flange', 'hd_plug_gdi'])
      : new Set(),
  );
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

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.14, 1.16), MAT_WOOD);
  base.position.y = 0.07;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  if (kind === 'raw_steel') {
    for (let i = 0; i < 3; i++) {
      const zOff = -0.34 + i * 0.34;
      const blk = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.34, 0.26), MAT_ROUGH_CAST);
      blk.position.set(0, 0.31, zOff);
      blk.castShadow = true;
      g.add(blk);

      for (const bx of CYL_OFFSETS_X) {
        const bore = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.055, 0.02, 10),
          MAT_DARK_HOLE,
        );
        bore.position.set(bx, 0.485, zOff);
        g.add(bore);
      }
    }
  } else {
    for (const cx of [-0.52, 0.52]) {
      for (const cz of [-0.4, 0.4]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.84, 0.06), MAT_CRADLE);
        post.position.set(cx, 0.56, cz);
        g.add(post);
      }
    }
    const topRailL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.05), MAT_CRADLE);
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
