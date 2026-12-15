import './style.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { IndustrialSoundEngine } from './audio/sound';
import { HeavyForklift } from './entities/forklift';
import { OperatorCharacter } from './entities/operator';
import { FactorySimulation } from './sim/simulation';
import { CameraMode, InteractionOption } from './types';
import { HudController } from './ui/hud';
import { FactoryWorld } from './world/factory';
import { IndustrialParticles } from './world/particles';
import { createFactoryTextures } from './world/textures';

const canvas = document.getElementById('factory-canvas') as HTMLCanvasElement;
if (!canvas) {
  throw new Error('Canvas #factory-canvas missing');
}

// 1. Renderer, Scene & Camera Setup
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0d1219');
scene.fog = new THREE.FogExp2('#0d1219', 0.015);

// Procedural IBL reflections for realistic brushed steel & heavy machinery
const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnv = new RoomEnvironment();
scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
scene.environmentIntensity = 0.58;
roomEnv.dispose();
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(
  54,
  window.innerWidth / window.innerHeight,
  0.15,
  120,
);

// 2. Subsystems Initialization
const sound = new IndustrialSoundEngine();
const textures = createFactoryTextures();
const world = new FactoryWorld(scene, textures);
const particles = new IndustrialParticles(scene);
const operator = new OperatorCharacter(scene);
const forklift = new HeavyForklift(scene);

// Camera State
let cameraMode: CameraMode = 'chase_near';
let cameraYaw = 0; // 0 looks North (-Z)
let cameraPitch = 0.28;
let cameraShake = 0;
const smoothCamPos = new THREE.Vector3(-7.8, 4.2, 8.5);
const smoothCamLook = new THREE.Vector3(-7.8, 1.4, -1.0);
let simulationStarted = false;

let hud: HudController;

const sim = new FactorySimulation(world, particles, sound, {
  onRevenueEarned: (delta) => {
    hud?.spawnCashPopup(delta);
  },
  onCameraShake: (amount) => {
    cameraShake = Math.max(cameraShake, amount);
  },
  onMissionChanged: (tag, html) => {
    hud?.setMissionText(tag, html);
  },
  onShiftCompleted: (stats) => {
    hud?.showShiftComplete(stats);
  },
});

const cameraCycleOrder: CameraMode[] = [
  'chase_near',
  'chase_far',
  'tactical_high',
  'cctv_1',
  'cctv_2',
  'cctv_3',
  'cctv_4',
];

function toggleVehicleEnterExit(): void {
  sound.unlock();
  if (operator.inForklift) {
    // Disembark cleanly beside forklift left cab door
    operator.inForklift = false;
    forklift.occupied = false;
    const exitOffset = new THREE.Vector3(-1.45, 0, -0.2).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      forklift.heading,
    );
    operator.position.set(
      THREE.MathUtils.clamp(forklift.position.x + exitOffset.x, -20.5, 20.5),
      0,
      THREE.MathUtils.clamp(forklift.position.z + exitOffset.z, -9.0, 15.5),
    );
    operator.heading = forklift.heading;
    sound.playCargoClank();
    return;
  }

  const dist = operator.position.distanceTo(forklift.position);
  if (dist <= 3.3 && operator.position.y < 0.6) {
    if (operator.carryingKind) {
      // Cannot enter cab carrying crate; auto-drop crate beside cab
      sim.spawnPallet(operator.carryingKind, operator.position.x, operator.position.z);
      operator.setCarrying(null);
    }
    operator.inForklift = true;
    forklift.occupied = true;
    cameraYaw = Math.PI - forklift.heading;
    sound.playCargoClank();
  }
}

hud = new HudController(canvas, {
  onToggleScada: () => {
    sound.unlock();
    hud.toggleScada();
  },
  onCycleCamera: () => {
    sound.unlock();
    const idx = cameraCycleOrder.indexOf(cameraMode);
    cameraMode = cameraCycleOrder[(idx + 1) % cameraCycleOrder.length];
  },
  onSelectCamera: (mode) => {
    sound.unlock();
    cameraMode = mode;
  },
  onToggleLinePower: () => {
    sound.unlock();
    sim.toggleLinePower();
  },
  onChangeLineSpeed: (spd) => {
    sound.unlock();
    sim.setLineSpeed(spd);
  },
  onRemoteCool: () => {
    sound.unlock();
    sim.repairMachine('press');
  },
  onRemoteRecalibrate: () => {
    sound.unlock();
    sim.repairMachine('welder');
  },
  onSpawnRawPallet: () => {
    sound.unlock();
    sim.spawnPallet('raw_steel', -15.6, 8.2 + Math.random() * 3.2);
    sound.playCargoClank();
  },
  onTriggerDrillFault: () => {
    sound.unlock();
    sim.triggerDrillFault();
  },
  onToggleAudio: () => sound.toggle(),
  onVehicleAction: () => toggleVehicleEnterExit(),
  onContinueFreeOps: () => {
    sim.guidedMode = false;
    sim.setPhase('free_shift');
  },
  onRestartShift: () => {
    resetEntitiesForNewSession(true);
  },
});

function resetEntitiesForNewSession(guided: boolean): void {
  if (forklift.loadedPallet) {
    forklift.loadedPallet.mesh.parent?.remove(forklift.loadedPallet.mesh);
    forklift.loadedPallet = null;
  }
  operator.inForklift = false;
  operator.setCarrying(null);
  operator.position.set(-7.8, 0, 2.6);
  operator.heading = Math.PI;

  forklift.occupied = false;
  forklift.position.set(-12.2, 0, 6.4);
  forklift.heading = -Math.PI * 0.5;
  forklift.speed = 0;

  cameraMode = 'chase_near';
  cameraYaw = 0;
  cameraPitch = 0.28;

  sim.startSession(guided);
}

// Intro Modal Start Buttons
const introModal = document.getElementById('intro-modal')!;
document.getElementById('btn-start-shift')?.addEventListener('click', () => {
  sound.unlock();
  introModal.classList.add('hidden');
  hud.showHud();
  simulationStarted = true;
  resetEntitiesForNewSession(true);
});

document.getElementById('btn-start-sandbox')?.addEventListener('click', () => {
  sound.unlock();
  introModal.classList.add('hidden');
  hud.showHud();
  simulationStarted = true;
  resetEntitiesForNewSession(false);
});

// 3. Context-Sensitive Interaction Resolver (On-Foot & In-Forklift)
function resolveInteraction(): {
  option: InteractionOption | null;
  vehicleHint: { show: boolean; label: string };
} {
  // A. Driving the Forklift
  if (operator.inForklift) {
    const forkPos = forklift.getForkWorldPosition();

    if (forklift.loadedPallet) {
      // Check Hopper Drop Zone (-11.4, 0.45)
      if (
        forklift.loadedPallet.kind === 'raw_steel' &&
        Math.hypot(forkPos.x - -11.4, forkPos.z - 0.45) < 3.1
      ) {
        return {
          option: {
            id: 'forklift-unload-hopper',
            keyHint: 'E',
            mobileLabel: '호퍼 투입',
            title: '원자재 호퍼에 팔레트 하역 (+3 EA)',
            subtitle: '강철 빌렛 3개를 생산 라인 호퍼에 일괄 투입합니다.',
            accent: 'green',
            execute: () => {
              const pal = forklift.loadedPallet;
              if (!pal) return;
              forklift.loadedPallet = null;
              sim.removePallet(pal);
              sim.deliverRawUnitsToHopper(pal.units);
            },
          },
          vehicleHint: { show: true, label: '지게차 하차' },
        };
      }

      // Check Outbound Shipping Bay Drop Zone (14.2, 9.5)
      if (
        forklift.loadedPallet.kind === 'finished_goods' &&
        Math.hypot(forkPos.x - 14.2, forkPos.z - 9.5) < 3.4
      ) {
        return {
          option: {
            id: 'forklift-unload-ship',
            keyHint: 'E',
            mobileLabel: '출하 적재',
            title: '출하 트럭 도크에 완제품 상차 (+$2,400)',
            subtitle: '완제품 중장비 모듈을 출하 컨테이너에 적재합니다.',
            accent: 'amber',
            execute: () => {
              const pal = forklift.loadedPallet;
              if (!pal) return;
              forklift.loadedPallet = null;
              sim.removePallet(pal);
              sim.deliverFinishedUnitToShipping();
            },
          },
          vehicleHint: { show: true, label: '지게차 하차' },
        };
      }

      // Put pallet down on open floor
      return {
        option: {
          id: 'forklift-drop-floor',
          keyHint: 'E',
          mobileLabel: '하역',
          title: '바닥에 팔레트 내려놓기',
          subtitle: '현재 포크 위치에 화물을 내려놓습니다.',
          accent: 'cyan',
          execute: () => {
            forklift.detachPallet(world.group, forkPos.x, forkPos.z);
            sound.playCargoClank();
          },
        },
        vehicleHint: { show: true, label: '지게차 하차' },
      };
    }

    // Forklift is empty -> check nearest pallet within fork reach
    let nearestPallet = null;
    let bestDist = 2.9;
    for (const p of sim.pallets) {
      if (p.pickedUp) continue;
      const d = Math.hypot(forkPos.x - p.position.x, forkPos.z - p.position.z);
      if (d < bestDist) {
        bestDist = d;
        nearestPallet = p;
      }
    }

    if (nearestPallet) {
      const targetPal = nearestPallet;
      const isRaw = targetPal.kind === 'raw_steel';
      return {
        option: {
          id: `forklift-pick-${targetPal.id}`,
          keyHint: 'E',
          mobileLabel: '포크 적재',
          title: isRaw ? '강철 빌렛 팔레트 상차 (3 EA)' : '완제품 모듈 팔레트 상차',
          subtitle: isRaw
            ? '투입 호퍼로 운반할 원자재 팔레트를 들어 올립니다.'
            : '출하 트럭 도크로 운반할 완제품을 들어 올립니다.',
          accent: isRaw ? 'green' : 'amber',
          execute: () => {
            forklift.attachPallet(targetPal);
            sound.playCargoClank();
          },
        },
        vehicleHint: { show: true, label: '지게차 하차' },
      };
    }

    return {
      option: null,
      vehicleHint: { show: true, label: '지게차 하차' },
    };
  }

  // B. Operator On Foot
  const px = operator.position.x;
  const pz = operator.position.z;
  const py = operator.position.y;
  const nearForklift = Math.hypot(px - forklift.position.x, pz - forklift.position.z) <= 3.3 && py < 0.6;
  const vehicleHint = { show: nearForklift, label: '지게차 탑승' };

  // 1) Carrying item on foot -> check drop zones
  if (operator.carryingKind === 'raw_steel' && Math.hypot(px - -11.4, pz - 0.45) < 2.6) {
    return {
      option: {
        id: 'foot-drop-hopper',
        keyHint: 'E',
        mobileLabel: '원자재 투입',
        title: '투입 호퍼에 강철 빌렛 적재 (+1 EA)',
        subtitle: '운반 중인 원자재를 컨베이어 호퍼에 투입합니다.',
        accent: 'green',
        execute: () => {
          operator.setCarrying(null);
          sim.deliverRawUnitsToHopper(1);
        },
      },
      vehicleHint,
    };
  }

  if (operator.carryingKind === 'finished_goods' && Math.hypot(px - 14.2, pz - 9.5) < 2.9) {
    return {
      option: {
        id: 'foot-drop-shipping',
        keyHint: 'E',
        mobileLabel: '출하 납품',
        title: '출하 트럭 도크에 완제품 인계 (+$2,400)',
        subtitle: '완제품 모듈을 출하 베이에 적재합니다.',
        accent: 'amber',
        execute: () => {
          operator.setCarrying(null);
          sim.deliverFinishedUnitToShipping();
        },
      },
      vehicleHint,
    };
  }

  // 2) Elevated 2nd-Floor Mezzanine SCADA Master Console (x = 1.0, z = -12.1, y >= 2.2)
  if (py > 2.0 && Math.hypot(px - 1.0, pz - -12.1) < 2.8) {
    return {
      option: {
        id: 'mezzanine-scada-console',
        keyHint: 'E',
        mobileLabel: '관제 접속',
        title: hud.isScadaVisible() ? '중앙 관제 콘솔 닫기' : '2층 중앙 관제(SCADA & CCTV) 접속',
        subtitle: '전체 라인 속도, 원격 냉각·리셋 및 4채널 CCTV를 제어합니다.',
        accent: 'cyan',
        execute: () => {
          hud.toggleScada();
        },
      },
      vehicleHint,
    };
  }

  // 3) Machine Fault / Maintenance Pedestals (Press & Welder)
  const press = sim.machines.find((m) => m.id === 'press')!;
  if (py < 0.6 && Math.hypot(px - press.interactPos.x, pz - press.interactPos.z) < 2.3) {
    if (press.fault !== 'none' || press.temp > 68) {
      return {
        option: {
          id: 'repair-press',
          keyHint: 'E 홀드',
          mobileLabel: '냉각 정비',
          title:
            press.fault === 'overheat'
              ? '유압 프레스 비상 냉각 및 재가동 (길게 누르기)'
              : '유압 프레스 예방 냉각 밸브 개방 (길게 누르기)',
          subtitle: `현재 온도 ${press.temp.toFixed(0)}°C — 냉각수를 순환시켜 열부하를 낮춥니다.`,
          accent: press.fault === 'overheat' ? 'red' : 'amber',
          holdDuration: 0.95,
          execute: () => {
            sim.repairMachine('press');
          },
        },
        vehicleHint,
      };
    }
  }

  const welder = sim.machines.find((m) => m.id === 'welder')!;
  if (py < 0.6 && Math.hypot(px - welder.interactPos.x, pz - welder.interactPos.z) < 2.3) {
    if (welder.fault !== 'none') {
      return {
        option: {
          id: 'repair-welder',
          keyHint: 'E 홀드',
          mobileLabel: '걸림 수리',
          title: '6축 용접 로봇 걸림 해제 및 서보 리셋 (길게 누르기)',
          subtitle: '컨베이어 걸림을 제거하고 토치 원점을 재보정합니다.',
          accent: 'red',
          holdDuration: 0.95,
          execute: () => {
            sim.repairMachine('welder');
          },
        },
        vehicleHint,
      };
    }
  }

  // 4) Master Line Power Breaker Pedestal (x = -7.8, z = -1.15)
  if (py < 0.6 && Math.hypot(px - -7.8, pz - -1.0) < 2.2) {
    return {
      option: {
        id: 'master-line-switch',
        keyHint: 'E',
        mobileLabel: sim.linePowered ? '라인 정지' : '라인 가동',
        title: sim.linePowered ? '주 조립 라인 일시 정지' : '주 조립 라인 전원 투입 (START)',
        subtitle: '컨베이어 및 유압 프레스·용접 로봇 셀에 전력을 공급합니다.',
        accent: sim.linePowered ? 'amber' : 'green',
        execute: () => {
          sim.toggleLinePower();
        },
      },
      vehicleHint,
    };
  }

  // 5) Manual Crate Pickup on Foot (if hands empty)
  if (!operator.carryingKind && py < 0.6) {
    for (const p of sim.pallets) {
      if (p.pickedUp) continue;
      if (Math.hypot(px - p.position.x, pz - p.position.z) < 2.1) {
        const isRaw = p.kind === 'raw_steel';
        return {
          option: {
            id: `foot-carry-${p.id}`,
            keyHint: 'E',
            mobileLabel: '직접 운반',
            title: isRaw ? '강철 빌렛 수동 운반 (1 EA)' : '완제품 모듈 수동 운반',
            subtitle: '지게차[F]를 이용하면 팔레트 전체를 더 빠르게 운송할 수 있습니다.',
            accent: isRaw ? 'green' : 'amber',
            execute: () => {
              operator.setCarrying(p.kind);
              p.units -= 1;
              if (p.units <= 0) {
                sim.removePallet(p);
                sim.ensureRawDockSupply();
              }
              sound.playCargoClank();
            },
          },
          vehicleHint,
        };
      }
    }
  }

  return { option: null, vehicleHint };
}

// 4. Hybrid Rockstar Camera Controller (3rd-Person Follow + Tactical + 4 Live CCTV Feeds)
function updateCamera(dt: number, elapsed: number): void {
  if (!simulationStarted) {
    // Cinematic slow pan across the live factory behind the briefing screen
    const angle = elapsed * 0.14;
    camera.position.set(Math.sin(angle) * 15, 7.5, 11 + Math.cos(angle) * 3);
    camera.lookAt(0, 1.5, -3);
    return;
  }

  const camDeltas = hud.consumeCameraDeltas();
  cameraYaw += camDeltas.yaw;
  cameraPitch = THREE.MathUtils.clamp(cameraPitch + camDeltas.pitch, 0.08, 0.85);

  const focusPos = operator.inForklift ? forklift.position : operator.position;
  const focusHeading = operator.inForklift ? forklift.heading : operator.heading;

  // Gently align chase camera behind forklift while actively driving
  if (
    operator.inForklift &&
    Math.abs(forklift.speed) > 1.2 &&
    Math.abs(camDeltas.yaw) < 0.0001 &&
    (cameraMode === 'chase_near' || cameraMode === 'chase_far')
  ) {
    const desiredYaw = Math.PI - focusHeading;
    let diff = ((desiredYaw - cameraYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    cameraYaw += diff * Math.min(1, dt * 2.1);
  }

  const targetPos = new THREE.Vector3();
  const targetLook = new THREE.Vector3();

  if (cameraMode === 'chase_near' || cameraMode === 'chase_far') {
    const dist =
      cameraMode === 'chase_near'
        ? operator.inForklift
          ? 6.6
          : 5.2
        : operator.inForklift
          ? 10.2
          : 8.4;
    const heightOffset = cameraMode === 'chase_near' ? 1.55 : 2.1;

    const horizDist = dist * Math.cos(cameraPitch);
    const vertDist = dist * Math.sin(cameraPitch) + heightOffset;

    targetPos.set(
      focusPos.x + Math.sin(cameraYaw) * horizDist,
      Math.max(1.1, focusPos.y + vertDist),
      focusPos.z + Math.cos(cameraYaw) * horizDist,
    );
    // Keep camera inside factory walls
    targetPos.x = THREE.MathUtils.clamp(targetPos.x, -21.2, 21.2);
    targetPos.z = THREE.MathUtils.clamp(targetPos.z, -16.2, 16.2);

    targetLook.set(focusPos.x, focusPos.y + 1.35, focusPos.z);
  } else if (cameraMode === 'tactical_high') {
    targetPos.set(
      THREE.MathUtils.clamp(focusPos.x * 0.65, -14, 14),
      16.5,
      THREE.MathUtils.clamp(focusPos.z + 12.5, -4, 16.2),
    );
    targetLook.set(focusPos.x * 0.8, 0.8, focusPos.z - 1.5);
  } else if (cameraMode === 'cctv_1') {
    // Mezzanine Wide Assembly Overview
    targetPos.set(1.0, 5.4, -9.8);
    targetLook.set(0.5 + Math.sin(elapsed * 0.35) * 2.5, 1.0, -1.5);
  } else if (cameraMode === 'cctv_2') {
    // 800T Hydraulic Press Close-up CCTV
    targetPos.set(-8.2, 4.5, 1.4);
    targetLook.set(-4.2, 1.5, -3.0);
  } else if (cameraMode === 'cctv_3') {
    // 6-Axis Robotic Welding Cell CCTV
    targetPos.set(6.4, 4.2, 1.2);
    targetLook.set(2.8, 1.4, -3.2);
  } else {
    // CAM 04: Logistics & Outbound Shipping Bay CCTV
    targetPos.set(0, 7.6, 15.2);
    targetLook.set(Math.sin(elapsed * 0.3) * 8, 0.8, 6.5);
  }

  const lerpRate = cameraMode.startsWith('cctv_') ? 12 : 10;
  smoothCamPos.lerp(targetPos, Math.min(1, dt * lerpRate));
  smoothCamLook.lerp(targetLook, Math.min(1, dt * 14));

  camera.position.copy(smoothCamPos);
  if (cameraShake > 0.002) {
    camera.position.x += (Math.random() - 0.5) * cameraShake;
    camera.position.y += (Math.random() - 0.5) * cameraShake;
    cameraShake = Math.max(0, cameraShake - dt * 0.85);
  }
  camera.lookAt(smoothCamLook);
}

// 5. Window Resize Handler
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

// Pre-populate ambient background preview before clicking Start
sim.startSession(false);

// 6. Main Real-Time Simulation Loop
const clock = new THREE.Clock();

function tick(): void {
  requestAnimationFrame(tick);

  const dt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;

  const { isRepairing } = hud.pollInput(dt);

  if (simulationStarted) {
    operator.update(
      dt,
      hud.input,
      cameraYaw,
      world.colliders,
      (x, z) => world.getWalkHeight(x, z),
      isRepairing,
    );
  }

  const { reversing } = forklift.update(
    dt,
    elapsed,
    simulationStarted ? hud.input : { ...hud.input, moveX: 0, moveY: 0 },
    world.colliders,
  );

  const simOut = sim.update(dt);
  particles.update(dt);

  const waypoint = simulationStarted
    ? sim.computeActiveWaypoint({
        inForklift: operator.inForklift,
        forkliftLoadedKind: forklift.loadedPallet?.kind ?? null,
        operatorCarryingKind: operator.carryingKind,
      })
    : null;

  world.updateVisuals({
    dt,
    time: elapsed,
    beltSpeed: simOut.effectiveBeltSpeed,
    hopperCount: sim.hopperCount,
    linePowered: sim.linePowered,
    pressOverheated: simOut.pressOverheated,
    welderFaulted: simOut.welderFaulted,
    welderActive: simOut.welderActive,
    waypoint,
    pallets: sim.pallets,
  });

  if (simulationStarted) {
    const { option, vehicleHint } = resolveInteraction();
    hud.setInteractionOption(option, vehicleHint);

    const faultMsg = sim.getActiveFaultMessage();
    sound.updatePeriodicAlerts(dt, reversing, faultMsg !== null);

    hud.updateCameraUi(cameraMode, sim.elapsedSeconds);
    hud.updateTelemetry({
      revenue: sim.revenue,
      shippedCount: sim.shippedCount,
      quotaTarget: sim.quotaTarget,
      hopperCount: sim.hopperCount,
      outboundReadyCount: simOut.outboundReadyCount,
      elapsedSeconds: sim.elapsedSeconds,
      linePowered: sim.linePowered,
      machines: sim.machines,
      activeFaultMessage: faultMsg,
    });

    const focusPos = operator.inForklift ? forklift.position : operator.position;
    const focusHeading = operator.inForklift ? forklift.heading : operator.heading;
    const radarYaw = cameraMode.startsWith('cctv_') || cameraMode === 'tactical_high' ? 0 : cameraYaw;

    hud.renderRadar({
      focusX: focusPos.x,
      focusZ: focusPos.z,
      focusHeading,
      cameraYaw: radarYaw,
      inForklift: operator.inForklift,
      forkliftX: forklift.position.x,
      forkliftZ: forklift.position.z,
      machines: sim.machines,
      pallets: sim.pallets,
      waypoint,
      time: elapsed,
    });
  }

  updateCamera(dt, elapsed);
  renderer.render(scene, camera);
}

tick();
