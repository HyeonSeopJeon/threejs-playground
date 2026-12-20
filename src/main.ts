import './style.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { IndustrialSoundEngine } from './audio/sound';
import { HeavyForklift } from './entities/forklift';
import { NpcForkliftController } from './entities/npcForkliftAI';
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

const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnv = new RoomEnvironment();
scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
scene.environmentIntensity = 0.6;
roomEnv.dispose();
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(
  54,
  window.innerWidth / window.innerHeight,
  0.15,
  120,
);

const sound = new IndustrialSoundEngine();
const textures = createFactoryTextures();
const world = new FactoryWorld(scene, textures);
const particles = new IndustrialParticles(scene);
const operator = new OperatorCharacter(scene);
const forklift = new HeavyForklift(scene);
const npcForklift = new NpcForkliftController();

let cameraMode: CameraMode = 'chase_near';
let cameraYaw = 0;
let cameraPitch = 0.28;
let cameraShake = 0;
const smoothCamPos = new THREE.Vector3(-8.2, 4.2, 8.5);
const smoothCamLook = new THREE.Vector3(-8.2, 1.4, -1.0);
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
    sim.repairMachine('cnc');
  },
  onRemoteRecalibrate: () => {
    sound.unlock();
    sim.repairMachine('assembly');
  },
  onSpawnRawPallet: () => {
    sound.unlock();
    sim.spawnPallet('raw_steel', -15.6, 8.2 + Math.random() * 3.2);
    sound.playCargoClank();
  },
  onToggleNpcForklift: () => {
    sound.unlock();
    npcForklift.setEnabled(!npcForklift.enabled);
    sound.playObjectiveChime();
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

function syncActiveSpecBanner(): void {
  const spec = sim.reloadCertifiedSpec();
  hud.setActiveEngineSpec(spec);
}

function resetEntitiesForNewSession(guided: boolean): void {
  if (forklift.loadedPallet) {
    forklift.loadedPallet.mesh.parent?.remove(forklift.loadedPallet.mesh);
    forklift.loadedPallet = null;
  }
  sim.startSession(guided);
  syncActiveSpecBanner();

  operator.inForklift = false;
  operator.setCarrying(null);
  // Spawn cleanly in the Forklift/Operator aisle South of Master Switch Pedestal
  operator.position.set(
    THREE.MathUtils.clamp(world.masterSwitchPos.x, -16, 12),
    0,
    Math.max(3.6, world.masterSwitchPos.z + 2.4),
  );
  operator.heading = Math.PI;

  forklift.occupied = false;
  forklift.npcControlled = npcForklift.enabled;
  forklift.position.set(-12.2, 0, 5.5);
  forklift.heading = -Math.PI * 0.5;
  forklift.speed = 0;
  npcForklift.reset();

  cameraMode = 'chase_near';
  cameraYaw = 0;
  cameraPitch = 0.28;
}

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

// Context-Sensitive Interaction Resolver dynamically aligned to active ME Layout!
function resolveInteraction(): {
  option: InteractionOption | null;
  vehicleHint: { show: boolean; label: string };
} {
  const hopDrop = world.hopperDropPos;
  const masterPos = world.masterSwitchPos;

  if (operator.inForklift) {
    const forkPos = forklift.getForkWorldPosition();

    if (forklift.loadedPallet) {
      if (
        forklift.loadedPallet.kind === 'raw_steel' &&
        Math.hypot(forkPos.x - hopDrop.x, forkPos.z - hopDrop.z) < 3.2
      ) {
        return {
          option: {
            id: 'forklift-unload-hopper',
            keyHint: 'E',
            mobileLabel: '블록 투입',
            title: '투입 호퍼에 주조 실린더 블록 하역 (+3 EA)',
            subtitle: 'A356-T6 알루미늄 실린더 블록 3개를 가공 라인에 투입합니다.',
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

      if (
        forklift.loadedPallet.kind === 'finished_goods' &&
        Math.hypot(forkPos.x - 14.2, forkPos.z - 9.5) < 3.4
      ) {
        let payoutNum = sim.activeSpec.fromLabCertification ? 4200 : 3600;
        if (sim.activeMELayout) payoutNum += 400;
        return {
          option: {
            id: 'forklift-unload-ship',
            keyHint: 'E',
            mobileLabel: '엔진 출하',
            title: `출하 트럭에 ${sim.activeSpec.engineCode} 상차 (+$${payoutNum.toLocaleString()})`,
            subtitle: 'OP-60 콜드테스트 합격 I4 2.0L 완조립 엔진을 출하 컨테이너에 적재합니다.',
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

      return {
        option: {
          id: 'forklift-drop-floor',
          keyHint: 'E',
          mobileLabel: '하역',
          title: '바닥에 팔레트 내려놓기',
          subtitle: '현재 포크 위치에 엔진 화물을 내려놓습니다.',
          accent: 'cyan',
          execute: () => {
            forklift.detachPallet(world.group, forkPos.x, forkPos.z);
            sound.playCargoClank();
          },
        },
        vehicleHint: { show: true, label: '지게차 하차' },
      };
    }

    let nearestPallet = null;
    let bestDist = 3.0;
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
          title: isRaw
            ? '알루미늄 실린더 블록 팔레트 상차 (3 EA)'
            : `${sim.activeSpec.engineCode} 완조립 엔진 스키드 상차`,
          subtitle: isRaw
            ? '투입 호퍼로 운반할 주조 블록 팔레트를 들어 올립니다.'
            : '출하 트럭 도크로 운반할 EOL 합격 I4 엔진을 들어 올립니다.',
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

  // On-Foot Operator
  const px = operator.position.x;
  const pz = operator.position.z;
  const py = operator.position.y;
  const nearForklift =
    Math.hypot(px - forklift.position.x, pz - forklift.position.z) <= 3.3 && py < 0.6;
  const vehicleHint = { show: nearForklift, label: '지게차 탑승' };

  if (
    operator.carryingKind === 'raw_steel' &&
    Math.hypot(px - hopDrop.x, pz - hopDrop.z) < 2.8
  ) {
    return {
      option: {
        id: 'foot-drop-hopper',
        keyHint: 'E',
        mobileLabel: '블록 투입',
        title: '투입 호퍼에 알루미늄 주조 블록 적재 (+1 EA)',
        subtitle: '운반 중인 실린더 블록을 가공 라인 투입구에 장전합니다.',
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
        mobileLabel: '엔진 출하',
        title: '출하 트럭 도크에 완조립 I4 엔진 인계',
        subtitle: '완성된 2.0L DOHC 16V 엔진을 출하 베이에 적재합니다.',
        accent: 'amber',
        execute: () => {
          operator.setCarrying(null);
          sim.deliverFinishedUnitToShipping();
        },
      },
      vehicleHint,
    };
  }

  if (py > 2.0 && Math.hypot(px - 1.0, pz - -12.1) < 2.8) {
    return {
      option: {
        id: 'mezzanine-scada-console',
        keyHint: 'E',
        mobileLabel: '관제 접속',
        title: hud.isScadaVisible()
          ? '중앙 관제 콘솔 닫기'
          : '2층 중앙 관제(I4 SCADA & CCTV) 접속',
        subtitle: '현업생기 레이아웃 설비 상태, 원격 냉각·리셋 및 4채널 CCTV를 제어합니다.',
        accent: 'cyan',
        execute: () => {
          hud.toggleScada();
        },
      },
      vehicleHint,
    };
  }

  const cnc = sim.machines.find((m) => m.id === 'cnc')!;
  if (py < 0.6 && Math.hypot(px - cnc.interactPos.x, pz - cnc.interactPos.z) < 2.5) {
    if (cnc.fault !== 'none' || cnc.temp > 68) {
      return {
        option: {
          id: 'repair-cnc',
          keyHint: 'E 홀드',
          mobileLabel: '가공 정비',
          title:
            cnc.fault === 'overheat'
              ? `${cnc.shortName} 비상 냉각 및 리셋 (길게 누르기)`
              : `${cnc.shortName} 예방 냉각 밸브 개방 (길게 누르기)`,
          subtitle: `현재 온도 ${cnc.temp.toFixed(0)}°C — 호닝 공차 유지를 위해 냉각합니다.`,
          accent: cnc.fault === 'overheat' ? 'red' : 'amber',
          holdDuration: 0.95,
          execute: () => {
            sim.repairMachine('cnc');
          },
        },
        vehicleHint,
      };
    }
  }

  const assembly = sim.machines.find((m) => m.id === 'assembly')!;
  if (py < 0.6 && Math.hypot(px - assembly.interactPos.x, pz - assembly.interactPos.z) < 2.5) {
    if (assembly.fault !== 'none') {
      return {
        option: {
          id: 'repair-assembly',
          keyHint: 'E 홀드',
          mobileLabel: '조립 조치',
          title: `${assembly.shortName} 토크/포카요케 리셋 (길게 누르기)`,
          subtitle: '체결 이상을 복구하고 스테이션 안돈 경보를 해제합니다.',
          accent: 'red',
          holdDuration: 0.95,
          execute: () => {
            sim.repairMachine('assembly');
          },
        },
        vehicleHint,
      };
    }
  }

  if (py < 0.6 && Math.hypot(px - masterPos.x, pz - masterPos.z) < 2.4) {
    return {
      option: {
        id: 'master-line-switch',
        keyHint: 'E',
        mobileLabel: sim.linePowered ? '라인 정지' : '라인 가동',
        title: sim.linePowered
          ? 'I4 엔진 생산 라인 일시 정지'
          : `${sim.activeSpec.engineCode} 생산 라인 전원 투입 (START)`,
        subtitle: `현업생기 분리 배치 ${sim.placedStations.length}공정(가공A·가공B·조립C) 라인을 가동합니다.`,
        accent: sim.linePowered ? 'amber' : 'green',
        execute: () => {
          sim.toggleLinePower();
        },
      },
      vehicleHint,
    };
  }

  if (!operator.carryingKind && py < 0.6) {
    for (const p of sim.pallets) {
      if (p.pickedUp) continue;
      if (Math.hypot(px - p.position.x, pz - p.position.z) < 2.2) {
        const isRaw = p.kind === 'raw_steel';
        return {
          option: {
            id: `foot-carry-${p.id}`,
            keyHint: 'E',
            mobileLabel: '직접 운반',
            title: isRaw ? '알루미늄 주조 블록 수동 운반 (1 EA)' : '완조립 I4 엔진 수동 운반',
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

// Hybrid Rockstar Camera Controller dynamically tracking placed ME stations on CCTV!
function updateCamera(dt: number, elapsed: number): void {
  if (!simulationStarted) {
    const angle = elapsed * 0.14;
    camera.position.set(Math.sin(angle) * 15, 8.2, 11.5 + Math.cos(angle) * 3);
    camera.lookAt(0, 1.4, -2.5);
    return;
  }

  const camDeltas = hud.consumeCameraDeltas();
  cameraYaw += camDeltas.yaw;
  cameraPitch = THREE.MathUtils.clamp(cameraPitch + camDeltas.pitch, 0.08, 0.85);

  const focusPos = operator.inForklift ? forklift.position : operator.position;
  const focusHeading = operator.inForklift ? forklift.heading : operator.heading;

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

  const cnc = sim.machines.find((m) => m.id === 'cnc')!;
  const assy = sim.machines.find((m) => m.id === 'assembly')!;
  const eol = sim.machines.find((m) => m.id === 'eol')!;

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
    targetPos.x = THREE.MathUtils.clamp(targetPos.x, -21.2, 21.2);
    targetPos.z = THREE.MathUtils.clamp(targetPos.z, -16.2, 16.2);

    targetLook.set(focusPos.x, focusPos.y + 1.35, focusPos.z);
  } else if (cameraMode === 'tactical_high') {
    targetPos.set(
      THREE.MathUtils.clamp(focusPos.x * 0.65, -14, 14),
      17.5,
      THREE.MathUtils.clamp(focusPos.z + 12.5, -4, 16.2),
    );
    targetLook.set(focusPos.x * 0.8, 0.8, focusPos.z - 1.5);
  } else if (cameraMode === 'cctv_1') {
    targetPos.set(1.0, 5.8, -9.7);
    targetLook.set(0.5 + Math.sin(elapsed * 0.35) * 2.5, 1.0, -2.0);
  } else if (cameraMode === 'cctv_2') {
    targetPos.set(cnc.position.x - 3.6, 4.4, cnc.position.z + 4.2);
    targetLook.set(cnc.position.x, 1.4, cnc.position.z);
  } else if (cameraMode === 'cctv_3') {
    targetPos.set(assy.position.x + 3.6, 4.3, assy.position.z + 4.2);
    targetLook.set(assy.position.x, 1.4, assy.position.z);
  } else {
    targetPos.set(eol.position.x - 2.0, 5.8, eol.position.z + 7.5);
    targetLook.set(eol.position.x + 1.0, 1.1, eol.position.z);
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

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

sim.startSession(false);
syncActiveSpecBanner();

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

  const npcOut = simulationStarted
    ? npcForklift.update(dt, elapsed, forklift, sim, world, world.colliders)
    : { npcDriving: false, reversing: false };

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
    workingStationIds: simOut.workingStationIds,
    faultedStationIds: simOut.faultedStationIds,
    stationCycleProgress: simOut.stationCycleProgress,
    waypoint,
    pallets: sim.pallets,
  });

  if (simulationStarted) {
    const { option, vehicleHint } = resolveInteraction();
    hud.setInteractionOption(option, vehicleHint);

    const faultMsg = sim.getActiveFaultMessage();
    sound.updatePeriodicAlerts(dt, reversing || npcOut.reversing, faultMsg !== null);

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
      npcForkliftEnabled: npcForklift.enabled,
      npcForkliftStatus: npcForklift.statusText,
    });

    const focusPos = operator.inForklift ? forklift.position : operator.position;
    const focusHeading = operator.inForklift ? forklift.heading : operator.heading;
    const radarYaw =
      cameraMode.startsWith('cctv_') || cameraMode === 'tactical_high' ? 0 : cameraYaw;

    hud.renderRadar({
      focusX: focusPos.x,
      focusZ: focusPos.z,
      focusHeading,
      cameraYaw: radarYaw,
      inForklift: operator.inForklift,
      forkliftX: forklift.position.x,
      forkliftZ: forklift.position.z,
      machines: sim.machines,
      placedStations: sim.placedStations,
      blockFlowPoints: world.blockFlowPoints,
      headFlowPoints: world.headFlowPoints,
      assemblyFlowPoints: world.assemblyFlowPoints,
      partitionWalls: world.activePartitionWalls,
      anchors: world.anchors,
      pallets: sim.pallets,
      waypoint,
      time: elapsed,
    });
  }

  updateCamera(dt, elapsed);
  renderer.render(scene, camera);
}

tick();
