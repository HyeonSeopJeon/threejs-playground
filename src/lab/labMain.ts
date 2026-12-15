import './lab.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { I4EngineAudioSynth } from '../engine/i4Audio';
import {
  BlockViewMode,
  EngineSubAssemblyId,
  I4_SUB_ASSEMBLIES,
  I4Engine3DModel,
} from '../engine/i4Model';
import {
  AspirationMode,
  BoreStrokePresetId,
  CertifiedEngineSpec,
  DynoCurvePoint,
  EngineTelemetry,
  I4EngineSimulator,
} from '../engine/i4Physics';

const CERTIFIED_STORAGE_KEY = 'plant04_certified_i4_spec';

const canvas = document.getElementById('engine-canvas') as HTMLCanvasElement;
if (!canvas) throw new Error('Missing #engine-canvas');

const viewportPane = canvas.parentElement!;

// 1. Three.js Renderer, Scene, PBR Studio Environment & OrbitControls
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0c1118');

const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnv = new RoomEnvironment();
scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
scene.environmentIntensity = 0.72;
roomEnv.dispose();
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 80);
camera.position.set(5.4, 4.7, -5.8);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 2.6;
controls.maxDistance = 15.5;
controls.maxPolarAngle = Math.PI * 0.82;
controls.target.set(0, 2.9, 0);
controls.update();

// Lighting inside Powertrain Dyno Cell
const hemiLight = new THREE.HemisphereLight('#a8c7e8', '#171d26', 0.75);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight('#fff2de', 2.2);
keyLight.position.set(6, 10, -6);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 28;
keyLight.shadow.camera.left = -7;
keyLight.shadow.camera.right = 7;
keyLight.shadow.camera.top = 7;
keyLight.shadow.camera.bottom = -7;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight('#6eb5e5', 1.15);
rimLight.position.set(-7, 5, 6);
scene.add(rimLight);

// 2. Instantiate Engine Physics, 3D Model & Audio Synthesizer
const sim = new I4EngineSimulator();
const model = new I4Engine3DModel(scene);
const audio = new I4EngineAudioSynth();

function resizeViewport(): void {
  const w = Math.max(1, viewportPane.clientWidth);
  const h = Math.max(1, viewportPane.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', resizeViewport);
new ResizeObserver(resizeViewport).observe(viewportPane);
resizeViewport();

// Smooth Camera Preset Transition
let camLerpTargetPos: THREE.Vector3 | null = null;
let camLerpTargetLook: THREE.Vector3 | null = null;

const CAMERA_PRESETS: Record<string, { pos: [number, number, number]; look: [number, number, number] }> = {
  iso: { pos: [5.4, 4.7, -5.8], look: [0, 2.9, 0] },
  front: { pos: [0.1, 3.2, -7.4], look: [0, 3.1, 0] },
  side: { pos: [7.2, 3.2, 0.0], look: [0, 3.0, 0] },
  top: { pos: [0.4, 8.6, -2.2], look: [0, 4.4, 0] },
  bottom: { pos: [4.8, 1.05, -3.6], look: [0, 1.9, 0] },
};

controls.addEventListener('start', () => {
  camLerpTargetPos = null;
  camLerpTargetLook = null;
});

// 3. UI Bindings & Sub-Assembly BOM Selection
const sliderRpm = document.getElementById('slider-rpm') as HTMLInputElement;
const valRpm = document.getElementById('val-rpm')!;
const sliderThrottle = document.getElementById('slider-throttle') as HTMLInputElement;
const valThrottle = document.getElementById('val-throttle')!;
const sliderBoost = document.getElementById('slider-boost') as HTMLInputElement;
const valBoost = document.getElementById('val-boost')!;
const boostWrap = document.getElementById('boost-control-wrap')!;
const valCr = document.getElementById('val-cr')!;
const selectGeo = document.getElementById('select-geometry') as HTMLSelectElement;
const sliderAdvance = document.getElementById('slider-advance') as HTMLInputElement;
const valAdvance = document.getElementById('val-advance')!;
const sliderAfr = document.getElementById('slider-afr') as HTMLInputElement;
const valAfr = document.getElementById('val-afr')!;
const sliderExplode = document.getElementById('slider-explode') as HTMLInputElement;
const valExplode = document.getElementById('val-explode')!;
const sliderCrankDeg = document.getElementById('slider-crank-deg') as HTMLInputElement;
const valCrankDeg = document.getElementById('val-crank-deg')!;
const manualCrankWrap = document.getElementById('manual-crank-wrap')!;
const timescaleLabel = document.getElementById('timescale-label')!;
const btnPower = document.getElementById('btn-engine-power') as HTMLButtonElement;

let dynoCurveCache: DynoCurvePoint[] = sim.generateDynoCurve();
const dynoCanvas = document.getElementById('dyno-chart-canvas') as HTMLCanvasElement;
const dynoCtx = dynoCanvas.getContext('2d')!;

function refreshDynoCurve(): void {
  dynoCurveCache = sim.generateDynoCurve();
}

// Unlock audio on first pointer interaction
window.addEventListener(
  'pointerdown',
  () => {
    if (audio.enabled) audio.unlock();
  },
  { once: true },
);

document.getElementById('btn-lab-audio')?.addEventListener('click', (e) => {
  const on = audio.toggle();
  (e.currentTarget as HTMLButtonElement).textContent = on ? '음향 ON' : '음향 OFF';
});

// Console Tab Switching
document.querySelectorAll<HTMLButtonElement>('.console-tab').forEach((tabBtn) => {
  tabBtn.addEventListener('click', () => {
    const target = tabBtn.dataset.tab;
    document.querySelectorAll('.console-tab').forEach((b) => b.classList.remove('active'));
    tabBtn.classList.add('active');

    document.getElementById('tab-panel-tuning')!.classList.toggle('hidden', target !== 'tuning');
    document.getElementById('tab-panel-bom')!.classList.toggle('hidden', target !== 'bom');
    document.getElementById('tab-panel-dyno')!.classList.toggle('hidden', target !== 'dyno');

    if (target !== 'bom') {
      model.setSelectedSubAssembly(null);
    }
  });
});

// Viewport Block Mode & Camera Preset Buttons
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.view as BlockViewMode;
    model.setBlockViewMode(mode);
    document.querySelectorAll('[data-view]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.cam || 'iso';
    const preset = CAMERA_PRESETS[key];
    if (preset) {
      camLerpTargetPos = new THREE.Vector3(...preset.pos);
      camLerpTargetLook = new THREE.Vector3(...preset.look);
    }
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

// Engine Start/Stop & Blip
btnPower.addEventListener('click', () => {
  audio.unlock();
  sim.params.running = !sim.params.running;
  btnPower.textContent = sim.params.running
    ? '엔진 가동 중 (RUNNING)'
    : '엔진 정지됨 (START 클릭)';
  btnPower.classList.toggle('running', sim.params.running);
  btnPower.classList.toggle('stopped', !sim.params.running);
});

let blipRestoreTimeout: number | null = null;
document.getElementById('btn-throttle-blip')?.addEventListener('click', () => {
  audio.unlock();
  if (!sim.params.running) {
    sim.params.running = true;
    btnPower.textContent = '엔진 가동 중 (RUNNING)';
    btnPower.classList.add('running');
    btnPower.classList.remove('stopped');
  }
  const prevRpm = sim.params.targetRpm;
  const prevTps = sim.params.throttlePct;
  sim.params.targetRpm = 6500;
  sim.params.throttlePct = 100;
  sliderRpm.value = '6500';
  valRpm.textContent = '6,500 RPM';
  sliderThrottle.value = '100';
  valThrottle.textContent = '100%';
  refreshDynoCurve();

  if (blipRestoreTimeout) window.clearTimeout(blipRestoreTimeout);
  blipRestoreTimeout = window.setTimeout(() => {
    sim.params.targetRpm = prevRpm;
    sim.params.throttlePct = prevTps;
    sliderRpm.value = String(prevRpm);
    valRpm.textContent = `${prevRpm.toLocaleString()} RPM`;
    sliderThrottle.value = String(prevTps);
    valThrottle.textContent = `${prevTps}%`;
    refreshDynoCurve();
  }, 1350);
});

// Time Scale Buttons & Manual Crank Slider
document.querySelectorAll<HTMLButtonElement>('[data-ts]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const ts = parseFloat(btn.dataset.ts || '1');
    sim.params.timeScale = ts;
    document.querySelectorAll('[data-ts]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');

    manualCrankWrap.classList.toggle('hidden', ts !== 0);
    if (ts === 0) {
      sim.params.manualCycleDeg = Math.round(sim.masterCycleDeg);
      sliderCrankDeg.value = String(sim.params.manualCycleDeg);
      valCrankDeg.textContent = `${sim.params.manualCycleDeg}°`;
      timescaleLabel.textContent = '수동 크랭크 회전';
    } else if (ts >= 0.9) {
      timescaleLabel.textContent = '1.0x 실시간';
    } else if (ts >= 0.04) {
      timescaleLabel.textContent = '0.06x 슬로우 모션';
    } else {
      timescaleLabel.textContent = '0.012x 초저속 기구학';
    }
  });
});

sliderCrankDeg.addEventListener('input', () => {
  const deg = parseFloat(sliderCrankDeg.value);
  sim.params.manualCycleDeg = deg;
  valCrankDeg.textContent = `${deg}°`;
});

// Tuning Sliders
sliderRpm.addEventListener('input', () => {
  sim.params.targetRpm = parseFloat(sliderRpm.value);
  valRpm.textContent = `${sim.params.targetRpm.toLocaleString()} RPM`;
});

sliderThrottle.addEventListener('input', () => {
  sim.params.throttlePct = parseFloat(sliderThrottle.value);
  valThrottle.textContent = `${sim.params.throttlePct}%`;
  refreshDynoCurve();
});

document.querySelectorAll<HTMLButtonElement>('[data-asp]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const asp = btn.dataset.asp as AspirationMode;
    sim.params.aspiration = asp;
    document.querySelectorAll('[data-asp]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    boostWrap.classList.toggle('hidden', asp !== 'turbo');
    valCr.textContent = `압축비 ${sim.getCompressionRatio().toFixed(1)} : 1`;
    refreshDynoCurve();
  });
});

sliderBoost.addEventListener('input', () => {
  sim.params.targetBoostBar = parseFloat(sliderBoost.value);
  valBoost.textContent = `${sim.params.targetBoostBar.toFixed(2)} bar`;
  refreshDynoCurve();
});

selectGeo.addEventListener('change', () => {
  sim.params.geometryPreset = selectGeo.value as BoreStrokePresetId;
  refreshDynoCurve();
});

sliderAdvance.addEventListener('input', () => {
  sim.params.ignitionAdvanceDeg = parseFloat(sliderAdvance.value);
  valAdvance.textContent = `${sim.params.ignitionAdvanceDeg}° BTDC`;
  refreshDynoCurve();
});

sliderAfr.addEventListener('input', () => {
  sim.params.targetAfr = parseFloat(sliderAfr.value);
  valAfr.textContent = `${sim.params.targetAfr.toFixed(1)} : 1`;
  refreshDynoCurve();
});

// Exploded View & BOM List Population
function setExplodeUi(pct: number): void {
  sliderExplode.value = String(pct);
  valExplode.textContent = `${pct}%`;
  model.setExplodeAmount(pct / 100);
}

sliderExplode.addEventListener('input', () => {
  setExplodeUi(parseFloat(sliderExplode.value));
});
document.getElementById('btn-explode-zero')?.addEventListener('click', () => setExplodeUi(0));
document.getElementById('btn-explode-full')?.addEventListener('click', () => setExplodeUi(100));

const bomListEl = document.getElementById('bom-list')!;

function selectSubAssembly(id: EngineSubAssemblyId): void {
  model.setSelectedSubAssembly(id);

  const spec = I4_SUB_ASSEMBLIES.find((s) => s.id === id)!;
  document.getElementById('bom-detail-code')!.textContent =
    `${spec.code} // MANUFACTURING & TOLERANCE SPEC`;
  document.getElementById('bom-detail-name')!.textContent = spec.name;
  document.getElementById('bom-detail-mat')!.textContent = spec.materialSpec;
  document.getElementById('bom-detail-tol')!.textContent = spec.machiningTolerance;
  document.getElementById('bom-detail-station')!.textContent = spec.factoryStationPlan;

  bomListEl.querySelectorAll<HTMLButtonElement>('.bom-item-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.subid === id);
  });
}

for (const spec of I4_SUB_ASSEMBLIES) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'bom-item-btn';
  btn.dataset.subid = spec.id;
  btn.innerHTML = `<span class="bom-code">${spec.code}</span><span>${spec.name}</span>`;
  btn.addEventListener('click', () => {
    selectSubAssembly(spec.id);
  });
  bomListEl.appendChild(btn);
}
// Initialize BOM card text without forcing permanent orange highlight until user clicks BOM tab/part
selectSubAssembly('block');
model.setSelectedSubAssembly(null);

// 3D Raycast Part Picking on Quick Tap (distinguish tap from orbit drag)
const raycaster = new THREE.Raycaster();
const pointerDownPos = new THREE.Vector2();
canvas.addEventListener('pointerdown', (e) => {
  pointerDownPos.set(e.clientX, e.clientY);
});
canvas.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 6) return;
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);
  const picked = model.pickSubAssemblyFromRay(raycaster);
  if (picked) {
    selectSubAssembly(picked);
  } else {
    model.setSelectedSubAssembly(null);
  }
});

// 4. Automated 4-Stage R&D Engine Qualification Test Runner
interface CertRunState {
  active: boolean;
  elapsed: number;
  duration: number;
  maxTorqueNm: number;
  maxTorqueRpm: number;
  maxPowerPs: number;
  maxPowerRpm: number;
  maxKnock: number;
  maxTemp: number;
  maxPistonSpd: number;
  minClearance: number;
}

const certRun: CertRunState = {
  active: false,
  elapsed: 0,
  duration: 8.5,
  maxTorqueNm: 0,
  maxTorqueRpm: 0,
  maxPowerPs: 0,
  maxPowerRpm: 0,
  maxKnock: 0,
  maxTemp: 0,
  maxPistonSpd: 0,
  minClearance: 99,
};

const btnCertify = document.getElementById('btn-run-certification') as HTMLButtonElement;
const certStageLabel = document.getElementById('cert-stage-label')!;
const certStageDesc = document.getElementById('cert-stage-desc')!;
const certProgFill = document.getElementById('cert-progress-fill')!;
const certBadge = document.getElementById('cert-status-badge')!;
const certModal = document.getElementById('cert-result-modal')!;

// Restore badge if previously certified in localStorage
if (localStorage.getItem(CERTIFIED_STORAGE_KEY)) {
  certBadge.textContent = '양산 인증 완료 (CERTIFIED)';
  certBadge.className = 'cert-badge cert-passed';
}

btnCertify.addEventListener('click', () => {
  if (certRun.active) return;
  audio.unlock();

  // Seal exploded view back to 0% & ensure realtime running
  setExplodeUi(0);
  model.setSelectedSubAssembly(null);
  sim.params.running = true;
  sim.params.timeScale = 1.0;
  sim.params.throttlePct = 100;
  sliderThrottle.value = '100';
  valThrottle.textContent = '100%';
  document.querySelectorAll('[data-ts]').forEach((b) => {
    b.classList.toggle('active', (b as HTMLElement).dataset.ts === '1');
  });
  manualCrankWrap.classList.add('hidden');
  timescaleLabel.textContent = '1.0x 실시간';
  btnPower.textContent = '엔진 가동 중 (RUNNING)';
  btnPower.classList.add('running');
  btnPower.classList.remove('stopped');
  refreshDynoCurve();

  certRun.active = true;
  certRun.elapsed = 0;
  certRun.maxTorqueNm = 0;
  certRun.maxTorqueRpm = 1500;
  certRun.maxPowerPs = 0;
  certRun.maxPowerRpm = 1500;
  certRun.maxKnock = 0;
  certRun.maxTemp = 0;
  certRun.maxPistonSpd = 0;
  certRun.minClearance = 99;

  btnCertify.disabled = true;
  btnCertify.textContent = '인증 다이노 스윕 진행 중...';
});

document.getElementById('btn-close-cert-modal')?.addEventListener('click', () => {
  certModal.classList.add('hidden');
});

function stepCertificationRunner(dt: number, tel: EngineTelemetry): void {
  if (!certRun.active) return;

  certRun.elapsed += dt;
  const u = Math.min(1, certRun.elapsed / certRun.duration);
  certProgFill.style.width = `${(u * 100).toFixed(1)}%`;

  if (u < 0.18) {
    certStageLabel.textContent = 'STAGE 1 / 4';
    certStageDesc.textContent =
      '조립 공차 · 피스톤-밸브 간섭 및 TDC 타이밍 체인 위상 동기 검증 중...';
    sim.params.targetRpm = 1000;
  } else if (u < 0.35) {
    certStageLabel.textContent = 'STAGE 2 / 4';
    certStageDesc.textContent = '아이들 회전 안정성 · 오일 유압 및 냉각 순환 검증 중 (1,100 RPM)...';
    sim.params.targetRpm = 1200;
  } else if (u < 0.85) {
    certStageLabel.textContent = 'STAGE 3 / 4';
    certStageDesc.textContent =
      'WOT 풀로드 다이나모미터 스윕 중 (1,500 → 6,600 RPM 토크 · 마력 계측)...';
    const sweepT = (u - 0.35) / 0.5;
    sim.params.targetRpm = Math.round(1500 + sweepT * 5100);
  } else {
    certStageLabel.textContent = 'STAGE 4 / 4';
    certStageDesc.textContent = '고회전 열부하 · 이상연소(노킹) · 2차 진동 내구 한계 판정 중...';
    sim.params.targetRpm = 6600;
  }

  sliderRpm.value = String(sim.params.targetRpm);
  valRpm.textContent = `${sim.params.targetRpm.toLocaleString()} RPM`;

  if (u > 0.25) {
    if (tel.torqueNm > certRun.maxTorqueNm) {
      certRun.maxTorqueNm = tel.torqueNm;
      certRun.maxTorqueRpm = Math.round(tel.currentRpm / 50) * 50;
    }
    if (tel.powerPs > certRun.maxPowerPs) {
      certRun.maxPowerPs = tel.powerPs;
      certRun.maxPowerRpm = Math.round(tel.currentRpm / 50) * 50;
    }
    certRun.maxKnock = Math.max(certRun.maxKnock, tel.knockIndex);
    certRun.maxTemp = Math.max(certRun.maxTemp, tel.coolantTempC);
    certRun.maxPistonSpd = Math.max(certRun.maxPistonSpd, tel.meanPistonSpeedMs);
    certRun.minClearance = Math.min(certRun.minClearance, tel.valveToPistonClearanceMm);
  }

  if (u >= 1) {
    certRun.active = false;
    btnCertify.disabled = false;
    btnCertify.textContent = 'R&D 엔진 양산 인증 시험 재실행';
    sim.params.targetRpm = 2200;
    sliderRpm.value = '2200';
    valRpm.textContent = '2,200 RPM';
    finalizeCertification();
  }
}

function finalizeCertification(): void {
  const preset = sim.getPreset();
  const failReasons: string[] = [];

  if (certRun.maxKnock >= 38) {
    failReasons.push(
      `노킹 지수 초과 (${certRun.maxKnock.toFixed(0)}% >= 38%): 점화 진각을 낮추거나 공연비(AFR)를 12.6~13.2로 보정하십시오.`,
    );
  }
  if (certRun.maxPistonSpd >= 22.5) {
    failReasons.push(
      `평균 피스톤 속도 한계 초과 (${certRun.maxPistonSpd.toFixed(1)} m/s): 스트로크 대비 회전수 한계를 조정하십시오.`,
    );
  }
  if (certRun.minClearance < 1.5) {
    failReasons.push(`밸브-피스톤 최소 간극 부족 (${certRun.minClearance.toFixed(2)} mm < 1.50 mm)`);
  }
  if (certRun.maxTemp >= 110) {
    failReasons.push(`냉각수 열부하 초과 (${certRun.maxTemp.toFixed(0)}°C >= 110°C)`);
  }

  const passed = failReasons.length === 0;
  const cardEl = certModal.querySelector('.cert-modal-card')!;
  cardEl.classList.toggle('failed', !passed);

  const engineCode =
    sim.params.aspiration === 'turbo' ? 'LSHI-G4KT 2.0T-GDI' : 'LSHI-G4KN 2.0-DOHC';

  document.getElementById('cert-out-code')!.textContent = engineCode;
  document.getElementById('cert-out-disp')!.textContent =
    `${preset.displacementCc.toLocaleString()} cc (${preset.boreMm} × ${preset.strokeMm} mm) · ${sim.getCompressionRatio().toFixed(1)}:1`;
  document.getElementById('cert-out-power')!.textContent =
    `${certRun.maxPowerPs.toFixed(0)} PS @ ${certRun.maxPowerRpm.toLocaleString()} RPM`;
  document.getElementById('cert-out-torque')!.textContent =
    `${certRun.maxTorqueNm.toFixed(0)} Nm @ ${certRun.maxTorqueRpm.toLocaleString()} RPM`;
  document.getElementById('cert-out-safety')!.textContent =
    `노킹 ${certRun.maxKnock.toFixed(0)}% · 간극 ${certRun.minClearance.toFixed(2)} mm (${passed ? 'PASS' : 'FAIL'})`;

  if (passed) {
    audio.playCertPass();
    certBadge.textContent = '양산 인증 완료 (CERTIFIED)';
    certBadge.className = 'cert-badge cert-passed';
    certStageLabel.textContent = 'CERTIFIED // PASS';
    certStageDesc.textContent =
      '모든 기구학·성능·내구 기준을 통과하여 공장(PLANT 04) 생산기술 이관 승인이 완료되었습니다.';

    document.getElementById('cert-modal-kicker')!.textContent =
      'POWERTRAIN ENGINEERING SIGN-OFF // PLANT 04 READY';
    document.getElementById('cert-modal-title')!.textContent = 'CERTIFIED FOR PRODUCTION';
    document.getElementById('cert-modal-lead')!.textContent =
      '설계된 2.0L DOHC 16V I4 엔진이 기구학 간섭, 풀로드 다이노 출력 및 열·노킹 내구 기준을 모두 통과했습니다. 검증된 엔진 사양과 9개 서브어셈블리 공정 데이터가 저장되었습니다.';

    const certPayload: CertifiedEngineSpec = {
      certifiedAt: new Date().toISOString(),
      engineCode,
      aspiration: sim.params.aspiration,
      displacementCc: preset.displacementCc,
      boreMm: preset.boreMm,
      strokeMm: preset.strokeMm,
      compressionRatio: sim.getCompressionRatio(),
      peakTorqueNm: Math.round(certRun.maxTorqueNm),
      peakTorqueRpm: certRun.maxTorqueRpm,
      peakPowerPs: Math.round(certRun.maxPowerPs),
      peakPowerRpm: certRun.maxPowerRpm,
      redlineRpm: 6800,
      maxKnockIndex: Math.round(certRun.maxKnock),
      maxCoolantTempC: Math.round(certRun.maxTemp),
      minValveClearanceMm: Number(certRun.minClearance.toFixed(2)),
    };
    localStorage.setItem(CERTIFIED_STORAGE_KEY, JSON.stringify(certPayload));
  } else {
    certBadge.textContent = '인증 반려 (RE-TUNE 필요)';
    certBadge.className = 'cert-badge cert-failed';
    certStageLabel.textContent = 'REJECTED // FAIL';
    certStageDesc.textContent = failReasons[0];

    document.getElementById('cert-modal-kicker')!.textContent =
      'CALIBRATION ANOMALY DETECTED // RE-VALIDATION REQUIRED';
    document.getElementById('cert-modal-title')!.textContent = 'VALIDATION FAILED';
    document.getElementById('cert-modal-lead')!.textContent = failReasons.join(' ');
  }

  certModal.classList.remove('hidden');
}

// 5. Live Dyno Chart & HUD Telemetry Renderer
const hdrRpm = document.getElementById('hdr-rpm')!;
const hdrPower = document.getElementById('hdr-power')!;
const hdrTorque = document.getElementById('hdr-torque')!;
const hdrBoost = document.getElementById('hdr-boost')!;
const crankDegReadout = document.getElementById('crank-deg-readout')!;
const warnBanner = document.getElementById('lab-warning-banner')!;
const warnText = document.getElementById('lab-warning-text')!;

function renderDynoChart(currentRpm: number, liveTorque: number, livePower: number): void {
  const ctx = dynoCtx;
  const w = dynoCanvas.width;
  const h = dynoCanvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#0c1117';
  ctx.fillRect(0, 0, w, h);

  const padL = 34;
  const padR = 32;
  const padT = 16;
  const padB = 24;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxY = 440; // covers up to 440 Nm and 440 PS cleanly

  // Horizontal reference lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.font = '10px JetBrains Mono, monospace';
  ctx.fillStyle = '#788392';

  for (const val of [100, 200, 300, 400]) {
    const y = padT + plotH * (1 - val / maxY);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();
    ctx.fillText(String(val), 4, y + 3);
  }

  // RPM X-axis labels
  for (const r of [1000, 3000, 5000, 7000]) {
    const x = padL + ((r - 1000) / 6200) * plotW;
    ctx.fillText(`${r / 1000}k`, x - 7, h - 7);
  }

  let peakT = 0;
  let peakP = 0;

  // Torque Curve (Green)
  ctx.strokeStyle = '#58c47c';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  dynoCurveCache.forEach((pt, idx) => {
    peakT = Math.max(peakT, pt.torqueNm);
    peakP = Math.max(peakP, pt.powerPs);
    const x = padL + ((pt.rpm - 1000) / 6200) * plotW;
    const y = padT + plotH * (1 - Math.min(maxY, pt.torqueNm) / maxY);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Power Curve (Amber)
  ctx.strokeStyle = '#e5a93c';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  dynoCurveCache.forEach((pt, idx) => {
    const x = padL + ((pt.rpm - 1000) / 6200) * plotW;
    const y = padT + plotH * (1 - Math.min(maxY, pt.powerPs) / maxY);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Live RPM Vertical Crosshair + Operating Dots
  if (currentRpm >= 800) {
    const cx = padL + (Math.max(0, Math.min(6200, currentRpm - 1000)) / 6200) * plotW;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, padT);
    ctx.lineTo(cx, padT + plotH);
    ctx.stroke();

    const ty = padT + plotH * (1 - Math.min(maxY, liveTorque) / maxY);
    ctx.fillStyle = '#58c47c';
    ctx.beginPath();
    ctx.arc(cx, ty, 4, 0, Math.PI * 2);
    ctx.fill();

    const py = padT + plotH * (1 - Math.min(maxY, livePower) / maxY);
    ctx.fillStyle = '#e5a93c';
    ctx.beginPath();
    ctx.arc(cx, py, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Legend
  ctx.fillStyle = '#58c47c';
  ctx.fillText('Nm 토크', padL + 6, padT + 10);
  ctx.fillStyle = '#e5a93c';
  ctx.fillText('PS 마력', padL + 64, padT + 10);

  document.getElementById('dyno-peak-summary')!.textContent =
    `최대 ${peakT.toFixed(0)} Nm / ${peakP.toFixed(0)} PS`;
}

function updateLabHud(tel: EngineTelemetry): void {
  hdrRpm.textContent = `${Math.round(tel.currentRpm).toLocaleString()} RPM`;
  hdrPower.textContent = `${tel.powerPs.toFixed(0)} PS`;
  hdrTorque.textContent = `${tel.torqueNm.toFixed(0)} Nm`;
  const sign = tel.manifoldPressureBar >= 0 ? '+' : '';
  hdrBoost.textContent = `${sign}${tel.manifoldPressureBar.toFixed(2)} bar`;

  crankDegReadout.textContent = `${Math.floor(tel.cycleDeg).toString().padStart(3, '0')}° CA`;

  // 4-Cylinder Live Stroke Cards
  for (const cyl of tel.cylinders) {
    const n = cyl.cylinderNumber;
    const card = document.getElementById(`cyl-card-${n}`)!;
    card.dataset.phase = cyl.phase;
    document.getElementById(`cyl-phase-${n}`)!.textContent = cyl.phaseLabelKo;
    document.getElementById(`cyl-bar-${n}`)!.textContent = `${cyl.instantPressureBar.toFixed(0)} bar`;
  }

  // Dyno 6-Metric Safety Cards
  const spdEl = document.getElementById('t-piston-spd')!;
  spdEl.textContent = `${tel.meanPistonSpeedMs.toFixed(1)} m/s`;
  spdEl.classList.toggle('val-red', tel.meanPistonSpeedMs >= 22.0);

  const knockEl = document.getElementById('t-knock')!;
  knockEl.textContent = `${tel.knockIndex.toFixed(0)}%`;
  knockEl.classList.toggle('val-red', tel.knockIndex >= 35);

  document.getElementById('t-vib')!.textContent = `${tel.secondOrderVibG.toFixed(2)} G`;

  const clrEl = document.getElementById('t-clearance')!;
  clrEl.textContent = `${tel.valveToPistonClearanceMm.toFixed(2)} mm`;
  clrEl.classList.toggle('val-red', tel.valveToPistonClearanceMm < 1.55);

  document.getElementById('t-temp-oil')!.textContent =
    `${tel.coolantTempC.toFixed(0)}°C · ${tel.oilPressureBar.toFixed(1)} bar`;
  document.getElementById('t-cyl-press')!.textContent =
    `${tel.peakCylinderPressureBar.toFixed(0)} bar`;

  // Active Engineering Warning Banner
  if (tel.knockIndex >= 38) {
    warnBanner.classList.remove('hidden');
    warnText.textContent = `이상연소(노킹 ${tel.knockIndex.toFixed(0)}%) 경고 — 점화 진각을 낮추거나 공연비(AFR)를 농후하게 보정하십시오.`;
  } else if (tel.meanPistonSpeedMs >= 22.5) {
    warnBanner.classList.remove('hidden');
    warnText.textContent = `평균 피스톤 속도 과다 (${tel.meanPistonSpeedMs.toFixed(1)} m/s) — 커넥팅 로드 인장 한계 주의!`;
  } else {
    warnBanner.classList.add('hidden');
  }

  renderDynoChart(tel.currentRpm, tel.torqueNm, tel.powerPs);
}

// 6. Main Animation Loop
const clock = new THREE.Clock();

function animate(): void {
  requestAnimationFrame(animate);

  const dt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;

  const tel = sim.step(dt);
  stepCertificationRunner(dt, tel);

  const preset = sim.getPreset();
  model.update(
    dt,
    elapsed,
    tel,
    sim.params.aspiration,
    sim.params.throttlePct,
    preset.rodLengthMm,
  );

  audio.update(
    dt,
    tel.currentRpm,
    sim.params.throttlePct,
    tel.manifoldPressureBar,
    tel.knockIndex,
    sim.params.timeScale,
  );

  if (camLerpTargetPos && camLerpTargetLook) {
    camera.position.lerp(camLerpTargetPos, Math.min(1, dt * 7));
    controls.target.lerp(camLerpTargetLook, Math.min(1, dt * 8));
    if (camera.position.distanceTo(camLerpTargetPos) < 0.03) {
      camLerpTargetPos = null;
      camLerpTargetLook = null;
    }
  }

  controls.update();
  updateLabHud(tel);
  renderer.render(scene, camera);
}

animate();
