import './pe.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EngineSubAssemblyId } from '../engine/i4Model';
import { loadActiveEngineSpec } from '../engine/i4SpecStore';
import { PEAssembly3DView } from './peAssemblyModel';
import { PEMachining3DView } from './peMachiningModel';
import {
  ApprovedPEProcessPlan,
  ASSEMBLY_RULES,
  BLOCK_MACHINING_FEATURES,
  HEAD_MACHINING_FEATURES,
  loadApprovedPEPlan,
  MachiningFeatureSpec,
  MachiningPartId,
  OPTIMAL_ASSEMBLY_ORDER,
  PE_PROCESS_STORAGE_KEY,
  validateAssemblyOrder,
  validateMachiningOrder,
} from './peTypes';

type PETabId = 'machining' | 'assembly' | 'lob';

const canvas = document.getElementById('pe-canvas') as HTMLCanvasElement;
if (!canvas) throw new Error('Missing #pe-canvas');
const viewportEl = canvas.parentElement!;

// 1. Three.js Renderer, PBR Environment & OrbitControls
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
scene.environmentIntensity = 0.7;
roomEnv.dispose();
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 80);
camera.position.set(4.5, 3.2, 4.9);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 2.4;
controls.maxDistance = 14;
controls.target.set(0, 0.25, 0);
controls.update();

const hemi = new THREE.HemisphereLight('#a9c8e8', '#151b24', 0.78);
scene.add(hemi);

const keyLight = new THREE.DirectionalLight('#fff2df', 2.15);
keyLight.position.set(6, 9, 6);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight('#6eb5e5', 1.1);
rimLight.position.set(-7, 5, -6);
scene.add(rimLight);

function resizeViewport(): void {
  const w = Math.max(1, viewportEl.clientWidth);
  const h = Math.max(1, viewportEl.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', resizeViewport);
new ResizeObserver(resizeViewport).observe(viewportEl);
resizeViewport();

// 2. Instantiate 3D Machining View & 3D Assembly Sequence View
const activeEngineSpec = loadActiveEngineSpec();
document.getElementById('pe-engine-spec-label')!.textContent =
  `${activeEngineSpec.engineCode} · ${activeEngineSpec.peakPowerPs} PS`;

const machiningView = new PEMachining3DView(scene);
const assemblyView = new PEAssembly3DView(scene);
assemblyView.setAspiration(activeEngineSpec.aspiration);
assemblyView.root.visible = false;

// 3. Process Planning State (loaded from saved PE Plan or initialized to valid baseline)
const savedPlan = loadApprovedPEPlan();

let activeTab: PETabId = 'machining';
let activePart: MachiningPartId = 'cylinder_block';
let selectedFeatureId: string = 'blk_deck_mill';

let blockOrder: string[] = savedPlan?.blockSequence?.length
  ? [...savedPlan.blockSequence]
  : BLOCK_MACHINING_FEATURES.map((f) => f.id);
let blockDisabled = new Set<string>();

let headOrder: string[] = savedPlan?.headSequence?.length
  ? [...savedPlan.headSequence]
  : HEAD_MACHINING_FEATURES.map((f) => f.id);
let headDisabled = new Set<string>();

let assemblyOrder: EngineSubAssemblyId[] = savedPlan?.assemblySequence?.length
  ? [...savedPlan.assemblySequence]
  : [...OPTIMAL_ASSEMBLY_ORDER];
let assemblyStepIdx = 8; // 0..8
let targetTaktSec = savedPlan?.targetTaktSec ?? 45;

// Camera Preset Animation
let camGoalPos: THREE.Vector3 | null = null;
let camGoalLook: THREE.Vector3 | null = null;

controls.addEventListener('start', () => {
  camGoalPos = null;
  camGoalLook = null;
});

function moveCameraToPreset(presetKey: string): void {
  const isAssy = activeTab === 'assembly' || activeTab === 'lob';
  const yCenter = isAssy ? 0.85 : 0.25;
  const presets: Record<string, { pos: [number, number, number]; look: [number, number, number] }> = {
    iso: {
      pos: isAssy ? [4.9, 3.2, -5.1] : [4.4, 3.1, 4.8],
      look: [0, yCenter, 0],
    },
    top: {
      pos: [0.05, isAssy ? 7.2 : 5.6, 0.35],
      look: [0, yCenter, 0],
    },
    side: {
      pos: [0.05, yCenter + 0.35, isAssy ? -6.4 : 5.8],
      look: [0, yCenter, 0],
    },
    bottom: {
      pos: [3.6, -1.65, 3.8],
      look: [0, -0.35, 0],
    },
  };
  const p = presets[presetKey];
  if (!p) return;
  camGoalPos = new THREE.Vector3(...p.pos);
  camGoalLook = new THREE.Vector3(...p.look);
}

// DOM Refs
const badgeEl = document.getElementById('pe-approval-badge')!;
const calloutKickerEl = document.getElementById('op-callout-kicker')!;
const calloutTitleEl = document.getElementById('op-callout-title')!;
const calloutSubEl = document.getElementById('op-callout-sub')!;
const alertToastEl = document.getElementById('pe-alert-toast')!;
const alertTextEl = document.getElementById('pe-alert-text')!;
const btnVpSim = document.getElementById('btn-vp-simulate') as HTMLButtonElement;

const machOpListEl = document.getElementById('machining-op-list')!;
const machCtSummaryEl = document.getElementById('mach-ct-summary')!;
const machValBoxEl = document.getElementById('mach-validation-box')!;
const machValHeadEl = document.getElementById('mach-val-head')!;
const machValListEl = document.getElementById('mach-val-list')!;

const assyOpListEl = document.getElementById('assembly-op-list')!;
const sliderAssyStep = document.getElementById('slider-assy-step') as HTMLInputElement;
const assyStepReadout = document.getElementById('assy-step-readout')!;
const assyValBoxEl = document.getElementById('assy-validation-box')!;
const assyValHeadEl = document.getElementById('assy-val-head')!;
const assyValListEl = document.getElementById('assy-val-list')!;

const lobCanvas = document.getElementById('lob-chart-canvas') as HTMLCanvasElement;
const lobCtx = lobCanvas.getContext('2d')!;
const btnApprove = document.getElementById('btn-approve-pe-plan') as HTMLButtonElement;
const releaseModal = document.getElementById('pe-release-modal')!;

if (savedPlan) {
  badgeEl.textContent = `승인 완료 (${savedPlan.planCode})`;
  badgeEl.className = 'pe-badge pe-badge--approved';
}

function getActiveMachiningArrays(): {
  catalog: MachiningFeatureSpec[];
  order: string[];
  disabled: Set<string>;
} {
  return activePart === 'cylinder_block'
    ? { catalog: BLOCK_MACHINING_FEATURES, order: blockOrder, disabled: blockDisabled }
    : { catalog: HEAD_MACHINING_FEATURES, order: headOrder, disabled: headDisabled };
}

function getEnabledIds(order: string[], disabled: Set<string>): string[] {
  return order.filter((id) => !disabled.has(id));
}

function updateViewportCallout(): void {
  if (activeTab === 'machining') {
    const { catalog } = getActiveMachiningArrays();
    const feat = catalog.find((f) => f.id === selectedFeatureId) ?? catalog[0];
    if (feat) {
      calloutKickerEl.textContent =
        activePart === 'cylinder_block'
          ? 'CAM MACHINING // CYLINDER BLOCK (A356-T6)'
          : 'CAM MACHINING // 16V CYLINDER HEAD (AC4B)';
      calloutTitleEl.textContent = `${feat.code} ${feat.name}`;
      calloutSubEl.textContent = `${feat.machineType} · ${feat.toolSpec} · ${feat.toleranceSpec}`;
    }
    btnVpSim.textContent = machiningView.isSimulating
      ? '■ CNC 시뮬레이션 정지'
      : '▶ 3D CNC 툴패스 시뮬레이션';
  } else {
    const curId = assemblyOrder[assemblyStepIdx];
    const rule = ASSEMBLY_RULES.find((r) => r.id === curId)!;
    calloutKickerEl.textContent = `DFA ASSEMBLY DRY-RUN // STEP ${assemblyStepIdx + 1} OF 9`;
    calloutTitleEl.textContent = `${rule.code} ${rule.name}`;
    calloutSubEl.textContent = `CT ${rule.cycleTimeSec}s · ${rule.torqueOrCheckSpec}`;
    btnVpSim.textContent = assemblyView.isPlaying
      ? '■ 조립 드라이런 정지'
      : '▶ 3D 1~9단계 조립 드라이런';
  }
}

function showAlertToast(msg: string | null): void {
  if (msg) {
    alertToastEl.classList.remove('hidden');
    alertTextEl.textContent = msg;
  } else {
    alertToastEl.classList.add('hidden');
  }
}

// 4. Render Machining OP Routing Table & Live Validation
function renderMachiningTab(): void {
  const { catalog, order, disabled } = getActiveMachiningArrays();
  const enabledOrder = getEnabledIds(order, disabled);
  const issues = validateMachiningOrder(activePart, enabledOrder);
  const errorCodes = new Set(issues.map((i) => i.code));

  const totalSec = enabledOrder.reduce((sum, id) => {
    const f = catalog.find((item) => item.id === id);
    return sum + (f ? f.baseCycleSec : 0);
  }, 0);
  machCtSummaryEl.textContent = `선택 ${enabledOrder.length}/${catalog.length} · 합계 ${totalSec}초`;

  machOpListEl.innerHTML = '';
  let activeOpCounter = 0;

  order.forEach((id, idx) => {
    const feat = catalog.find((f) => f.id === id);
    if (!feat) return;
    const isEnabled = !disabled.has(id);
    if (isEnabled) activeOpCounter++;

    const row = document.createElement('div');
    row.className = 'op-row';
    if (id === selectedFeatureId) row.classList.add('selected');
    if (errorCodes.has(feat.code)) row.classList.add('has-error');
    if (!isEnabled) row.classList.add('disabled');

    const opTag = isEnabled ? `OP${activeOpCounter * 10}` : 'OFF';

    row.innerHTML = `
      <input type="checkbox" class="toggle-chk" ${isEnabled ? 'checked' : ''} aria-label="${feat.name} 포함 여부" />
      <span class="op-seq-num">${opTag}</span>
      <div class="op-row-body">
        <div class="op-row-title">${feat.code} ${feat.name}</div>
        <div class="op-row-meta">${feat.zoneLabel} · ${feat.baseCycleSec}s</div>
      </div>
      <div class="op-row-controls">
        <button class="ord-btn btn-up" type="button" ${idx === 0 ? 'disabled' : ''} title="공정 순서 위로">↑</button>
        <button class="ord-btn btn-dn" type="button" ${idx === order.length - 1 ? 'disabled' : ''} title="공정 순서 아래로">↓</button>
      </div>
    `;

    row.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('.ord-btn') || t.classList.contains('toggle-chk')) return;
      selectedFeatureId = id;
      machiningView.setSelectedFeature(id);
      renderMachiningTab();
      updateViewportCallout();
    });

    row.querySelector<HTMLInputElement>('.toggle-chk')!.addEventListener('change', (e) => {
      const checked = (e.currentTarget as HTMLInputElement).checked;
      if (checked) disabled.delete(id);
      else disabled.add(id);
      renderAllViews();
    });

    row.querySelector<HTMLButtonElement>('.btn-up')!.addEventListener('click', () => {
      if (idx === 0) return;
      [order[idx - 1], order[idx]] = [order[idx], order[idx - 1]];
      selectedFeatureId = id;
      machiningView.setSelectedFeature(id);
      renderAllViews();
    });

    row.querySelector<HTMLButtonElement>('.btn-dn')!.addEventListener('click', () => {
      if (idx >= order.length - 1) return;
      [order[idx + 1], order[idx]] = [order[idx], order[idx + 1]];
      selectedFeatureId = id;
      machiningView.setSelectedFeature(id);
      renderAllViews();
    });

    machOpListEl.appendChild(row);
  });

  // Update Validation Box
  const valid = issues.length === 0;
  machValBoxEl.className = `validation-box ${valid ? 'valid' : 'invalid'}`;
  machValHeadEl.textContent = valid
    ? `✓ ${activePart === 'cylinder_block' ? '실린더 블록' : '실린더 헤드'} 기준면(Datum) 및 가공 순서 적합`
    : `✕ 가공 공정 선행/누락 오류 ${issues.length}건 감지`;

  machValListEl.innerHTML = '';
  if (valid) {
    const li = document.createElement('li');
    li.textContent =
      activePart === 'cylinder_block'
        ? 'Datum A(상면 데크) → 메인 저널 → 조보링 → 플랫폼 호닝 공차 체인이 정상 정렬되었습니다.'
        : '하부 데크 기준면 → 16밸브 시트/가이드 → 캠 저널 → GDI 홀 동심도 체인이 정상 정렬되었습니다.';
    machValListEl.appendChild(li);
  } else {
    for (const iss of issues) {
      const li = document.createElement('li');
      li.textContent = `• ${iss.message}`;
      machValListEl.appendChild(li);
    }
  }

  machiningView.refreshVisualHighlights(errorCodes);
  if (activeTab === 'machining') {
    showAlertToast(issues[0]?.message ?? null);
  }
}

// 5. Render Assembly Sequence (DFA) Table & Live 3D Sync
function renderAssemblyTab(animateCurrent = false): void {
  const issues = validateAssemblyOrder(assemblyOrder);
  const errorCodes = new Set(issues.map((i) => i.code));

  sliderAssyStep.value = String(assemblyStepIdx + 1);
  assyStepReadout.textContent = `STEP ${assemblyStepIdx + 1} / 9`;

  assyOpListEl.innerHTML = '';
  assemblyOrder.forEach((id, idx) => {
    const rule = ASSEMBLY_RULES.find((r) => r.id === id)!;
    const row = document.createElement('div');
    row.className = 'op-row';
    if (idx === assemblyStepIdx) row.classList.add('selected');
    if (errorCodes.has(rule.code)) row.classList.add('has-error');

    row.innerHTML = `
      <span class="op-seq-num">#${String(idx + 1).padStart(2, '0')}</span>
      <div class="op-row-body">
        <div class="op-row-title">${rule.code} ${rule.name}</div>
        <div class="op-row-meta">CT ${rule.cycleTimeSec}s · ${rule.torqueOrCheckSpec}</div>
      </div>
      <div class="op-row-controls">
        <button class="ord-btn btn-up" type="button" ${idx === 0 ? 'disabled' : ''} title="조립 순서 앞으로">↑</button>
        <button class="ord-btn btn-dn" type="button" ${idx === assemblyOrder.length - 1 ? 'disabled' : ''} title="조립 순서 뒤로">↓</button>
      </div>
    `;

    row.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.ord-btn')) return;
      assemblyView.stopDryRun();
      assemblyStepIdx = idx;
      renderAssemblyTab(true);
      updateViewportCallout();
    });

    row.querySelector<HTMLButtonElement>('.btn-up')!.addEventListener('click', () => {
      if (idx === 0) return;
      assemblyView.stopDryRun();
      [assemblyOrder[idx - 1], assemblyOrder[idx]] = [assemblyOrder[idx], assemblyOrder[idx - 1]];
      assemblyStepIdx = idx - 1;
      renderAllViews(true);
    });

    row.querySelector<HTMLButtonElement>('.btn-dn')!.addEventListener('click', () => {
      if (idx >= assemblyOrder.length - 1) return;
      assemblyView.stopDryRun();
      [assemblyOrder[idx + 1], assemblyOrder[idx]] = [assemblyOrder[idx], assemblyOrder[idx + 1]];
      assemblyStepIdx = idx + 1;
      renderAllViews(true);
    });

    assyOpListEl.appendChild(row);
  });

  const { conflictMessage } = assemblyView.setSequenceAndStep(
    assemblyOrder,
    assemblyStepIdx,
    animateCurrent,
  );

  const valid = issues.length === 0;
  assyValBoxEl.className = `validation-box ${valid ? 'valid' : 'invalid'}`;
  assyValHeadEl.textContent = valid
    ? '✓ 9단계 물리 간섭 0건 · 조립 순서(DFA) 적합'
    : `✕ 물리적 조립 간섭 / 선행 위배 ${issues.length}건 감지`;

  assyValListEl.innerHTML = '';
  if (valid) {
    const li = document.createElement('li');
    li.textContent =
      '쇼트블록(블록→크랭크→피스톤→오일팬) → 롱블록(헤드→캠/밸브) → 드레스업(타이밍→흡기→배기/터보) 순서가 완벽합니다.';
    assyValListEl.appendChild(li);
  } else {
    for (const iss of issues) {
      const li = document.createElement('li');
      li.textContent = `• ${iss.message}`;
      assyValListEl.appendChild(li);
    }
  }

  if (activeTab === 'assembly') {
    showAlertToast(conflictMessage ?? issues[0]?.message ?? null);
  }
}

// 6. Render Line Balancing (LOB) Chart & Release Sign-Off Readiness
function computeLobMetrics() {
  const blkIds = getEnabledIds(blockOrder, blockDisabled);
  const hdIds = getEnabledIds(headOrder, headDisabled);

  const blockIssues = validateMachiningOrder('cylinder_block', blkIds);
  const headIssues = validateMachiningOrder('cylinder_head', hdIds);
  const assyIssues = validateAssemblyOrder(assemblyOrder);

  // Station cycle times mapped to the 4 Plant 04 macro cells (normalized to realistic multi-spindle parallel takt)
  const blkSum = blkIds.reduce(
    (s, id) => s + (BLOCK_MACHINING_FEATURES.find((f) => f.id === id)?.baseCycleSec ?? 0),
    0,
  );
  const hdSum = hdIds.reduce(
    (s, id) => s + (HEAD_MACHINING_FEATURES.find((f) => f.id === id)?.baseCycleSec ?? 0),
    0,
  );

  const op10CncSec = Math.max(20, Math.round((blkSum / 5.2) * 10) / 10); // 5-station parallel transfer CNC cell
  const op20HeadCncSec = Math.max(18, Math.round((hdSum / 4.4) * 10) / 10); // 4-station head CNC sub-line
  const op30RobotSec = 39.0; // Short-block + 16V Head torque-angle cell
  const op70DressSec = 36.5; // Timing + Intake/Turbo dress-up cell
  const op80EolSec = 34.0; // Cold-test spin & leak booth

  const stations = [
    { label: 'OP-10\n블록CNC', sec: op10CncSec },
    { label: 'OP-20\n헤드CNC', sec: op20HeadCncSec },
    { label: 'OP-30\n로봇조립', sec: op30RobotSec },
    { label: 'OP-70\n드레스업', sec: op70DressSec },
    { label: 'OP-80\n콜드검사', sec: op80EolSec },
  ];

  const bottleneckSec = Math.max(...stations.map((st) => st.sec));
  const avgSec = stations.reduce((s, st) => s + st.sec, 0) / stations.length;
  const lineBalancePct = Math.min(99, Math.round((avgSec / bottleneckSec) * 100));
  const taktPassed = bottleneckSec <= targetTaktSec;
  const allPassed =
    blockIssues.length === 0 && headIssues.length === 0 && assyIssues.length === 0 && taktPassed;

  const jph = 3600 / Math.max(bottleneckSec, targetTaktSec);
  const cncSpeedMultiplier = Number((45 / targetTaktSec).toFixed(2));
  const estimatedYieldPct = allPassed ? (targetTaktSec >= 45 ? 99.1 : 97.4) : 78.5;

  return {
    stations,
    bottleneckSec,
    lineBalancePct,
    taktPassed,
    blockOk: blockIssues.length === 0,
    headOk: headIssues.length === 0,
    assyOk: assyIssues.length === 0,
    allPassed,
    jph,
    cncSpeedMultiplier,
    estimatedYieldPct,
    blkIds,
    hdIds,
  };
}

function renderLobTab(): void {
  const m = computeLobMetrics();

  document.getElementById('lob-efficiency-label')!.textContent = `LOB ${m.lineBalancePct}%`;
  document.getElementById('kpi-bottleneck')!.textContent = `${m.bottleneckSec.toFixed(1)} 초`;
  document.getElementById('kpi-yield')!.textContent = `${m.estimatedYieldPct.toFixed(1)}%`;
  document.getElementById('kpi-jph')!.textContent = `${m.jph.toFixed(1)} 대/h`;
  document.getElementById('kpi-speed')!.textContent = `${m.cncSpeedMultiplier.toFixed(2)}x`;

  const setChk = (id: string, ok: boolean, passTxt: string, failTxt: string) => {
    const el = document.getElementById(id)!;
    el.className = `chk-item ${ok ? 'pass' : 'fail'}`;
    el.textContent = ok ? `✓ ${passTxt}` : `✕ ${failTxt}`;
  };

  setChk(
    'chk-block',
    m.blockOk,
    `실린더 블록 ${m.blkIds.length}대 가공 부위 · 기준면 검증 통과`,
    '실린더 블록 가공 누락 또는 선행 오류 존재 (1번 탭 확인)',
  );
  setChk(
    'chk-head',
    m.headOk,
    `실린더 헤드 ${m.hdIds.length}대 가공 부위 · 동심도 검증 통과`,
    '실린더 헤드 가공 누락 또는 선행 오류 존재 (1번 탭 확인)',
  );
  setChk(
    'chk-assy',
    m.assyOk,
    'I4 9대 서브어셈블리 조립 순서 물리 간섭(DFA) 0건 통과',
    '조립 순서 간섭 오류 존재 (2번 탭에서 순서 수정 필요)',
  );
  setChk(
    'chk-takt',
    m.taktPassed,
    `병목 사이클(${m.bottleneckSec.toFixed(1)}초) ≤ 목표 택트(${targetTaktSec}초) 충족`,
    `병목 사이클(${m.bottleneckSec.toFixed(1)}초)이 목표 택트(${targetTaktSec}초) 초과`,
  );

  btnApprove.disabled = !m.allPassed;
  btnApprove.textContent = m.allPassed
    ? '생산기술 공정표 최종 승인 & PLANT 04 이관'
    : '오류 항목 해결 후 공정 승인 가능';

  // Draw Station Cycle Time vs Takt Time Bar Chart
  const ctx = lobCtx;
  const w = lobCanvas.width;
  const h = lobCanvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0c1117';
  ctx.fillRect(0, 0, w, h);

  const padL = 32;
  const padR = 14;
  const padT = 18;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxSec = 60;

  // Grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.fillStyle = '#768292';
  ctx.font = '10px JetBrains Mono, monospace';
  for (const s of [20, 40, 60]) {
    const y = padT + plotH * (1 - s / maxSec);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();
    ctx.fillText(`${s}s`, 4, y + 3);
  }

  // Station Bars
  const slotW = plotW / m.stations.length;
  m.stations.forEach((st, idx) => {
    const bw = slotW * 0.56;
    const bx = padL + idx * slotW + (slotW - bw) * 0.5;
    const bh = (Math.min(maxSec, st.sec) / maxSec) * plotH;
    const by = padT + plotH - bh;

    const overTakt = st.sec > targetTaktSec;
    ctx.fillStyle = overTakt ? '#df4b40' : st.sec >= m.bottleneckSec - 0.1 ? '#e5a93c' : '#59a9d4';
    ctx.fillRect(bx, by, bw, bh);

    ctx.fillStyle = '#f4f6f8';
    ctx.font = '10px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${st.sec.toFixed(0)}s`, bx + bw * 0.5, by - 4);

    ctx.fillStyle = '#adb6c2';
    ctx.font = '10px Noto Sans KR, sans-serif';
    const [l1, l2] = st.label.split('\n');
    ctx.fillText(l1, bx + bw * 0.5, h - 18);
    if (l2) ctx.fillText(l2, bx + bw * 0.5, h - 6);
  });

  // Target Takt Line (Dashed Green/Red)
  const taktY = padT + plotH * (1 - targetTaktSec / maxSec);
  ctx.save();
  ctx.strokeStyle = m.taktPassed ? '#58c47c' : '#df4b40';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(padL, taktY);
  ctx.lineTo(padL + plotW, taktY);
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = 'right';
  ctx.fillStyle = m.taktPassed ? '#58c47c' : '#df4b40';
  ctx.font = '10px JetBrains Mono, monospace';
  ctx.fillText(`TAKT ${targetTaktSec}s`, padL + plotW - 2, taktY - 4);
  ctx.textAlign = 'left';

  if (activeTab === 'lob') {
    showAlertToast(m.allPassed ? null : '미충족된 공정 체크리스트 항목을 확인하십시오.');
  }
}

function renderAllViews(animateAssy = false): void {
  renderMachiningTab();
  renderAssemblyTab(animateAssy);
  renderLobTab();
  updateViewportCallout();
}

// 7. Wire Interactive Controls & 3D Feature Raycast Picking
function switchTab(next: PETabId): void {
  activeTab = next;
  machiningView.stopToolpathSim();
  assemblyView.stopDryRun();

  document.querySelectorAll<HTMLButtonElement>('.pe-tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === next);
  });
  document.getElementById('pe-panel-machining')!.classList.toggle('hidden', next !== 'machining');
  document.getElementById('pe-panel-assembly')!.classList.toggle('hidden', next !== 'assembly');
  document.getElementById('pe-panel-lob')!.classList.toggle('hidden', next !== 'lob');

  const showMachining = next === 'machining';
  machiningView.root.visible = showMachining;
  assemblyView.root.visible = !showMachining;

  moveCameraToPreset('iso');
  renderAllViews(next === 'assembly');
}

document.querySelectorAll<HTMLButtonElement>('.pe-tab').forEach((b) => {
  b.addEventListener('click', () => {
    const t = b.dataset.tab as PETabId;
    if (t) switchTab(t);
  });
});

// Switch Cylinder Block vs Cylinder Head
document.querySelectorAll<HTMLButtonElement>('[data-part]').forEach((b) => {
  b.addEventListener('click', () => {
    const part = b.dataset.part as MachiningPartId;
    if (!part) return;
    activePart = part;
    document.querySelectorAll('[data-part]').forEach((el) => el.classList.remove('active'));
    b.classList.add('active');
    machiningView.setActivePart(part);
    selectedFeatureId =
      part === 'cylinder_block' ? blockOrder[0] : headOrder[0];
    machiningView.setSelectedFeature(selectedFeatureId);
    moveCameraToPreset('iso');
    renderAllViews();
  });
});

// Machining Standard Order & Deliberate Datum Error Test
document.getElementById('btn-mach-optimal')?.addEventListener('click', () => {
  if (activePart === 'cylinder_block') {
    blockOrder = BLOCK_MACHINING_FEATURES.map((f) => f.id);
    blockDisabled.clear();
    selectedFeatureId = blockOrder[0];
  } else {
    headOrder = HEAD_MACHINING_FEATURES.map((f) => f.id);
    headDisabled.clear();
    selectedFeatureId = headOrder[0];
  }
  machiningView.setSelectedFeature(selectedFeatureId);
  renderAllViews();
});

document.getElementById('btn-mach-test-err')?.addEventListener('click', () => {
  if (activePart === 'cylinder_block') {
    // Deliberately put Plateau Honing BEFORE Rough Boring and Deck Milling!
    blockOrder = [
      'blk_cyl_hone',
      'blk_cyl_rough',
      'blk_deck_mill',
      'blk_main_bore',
      'blk_bolt_tap',
      'blk_oil_gallery',
    ];
    blockDisabled.clear();
    selectedFeatureId = 'blk_cyl_hone';
  } else {
    // Deliberately put 16V Valve Seat BEFORE Lower Deck Datum Milling!
    headOrder = [
      'hd_valve_seat',
      'hd_plug_gdi',
      'hd_deck_mill',
      'hd_cam_bore',
      'hd_port_flange',
    ];
    headDisabled.clear();
    selectedFeatureId = 'hd_valve_seat';
  }
  machiningView.setSelectedFeature(selectedFeatureId);
  renderAllViews();
});

// Assembly Controls
sliderAssyStep.addEventListener('input', () => {
  assemblyView.stopDryRun();
  assemblyStepIdx = parseInt(sliderAssyStep.value, 10) - 1;
  renderAssemblyTab(true);
  updateViewportCallout();
});

document.getElementById('btn-assy-optimal')?.addEventListener('click', () => {
  assemblyView.stopDryRun();
  assemblyOrder = [...OPTIMAL_ASSEMBLY_ORDER];
  assemblyStepIdx = 8;
  renderAllViews(true);
});

document.getElementById('btn-assy-test-err')?.addEventListener('click', () => {
  assemblyView.stopDryRun();
  // Deliberately place Cylinder Head (SUB-05) BEFORE Pistons (SUB-03) so user sees DFA collision detection!
  assemblyOrder = [
    'block',
    'crankshaft',
    'head',
    'pistons',
    'oil_pan',
    'valvetrain',
    'timing',
    'intake',
    'exhaust_turbo',
  ];
  assemblyStepIdx = 2;
  renderAllViews(true);
});

function triggerDryRunPlayback(): void {
  if (assemblyView.isPlaying) {
    assemblyView.stopDryRun();
    updateViewportCallout();
    return;
  }
  assemblyStepIdx = 0;
  assemblyView.startDryRun(assemblyOrder);
  renderAssemblyTab(true);
  updateViewportCallout();
}

document.getElementById('btn-assy-dryrun')?.addEventListener('click', () => {
  triggerDryRunPlayback();
});

// Viewport Play Simulation Button (CNC Toolpath OR Assembly Dry-Run)
btnVpSim.addEventListener('click', () => {
  if (activeTab === 'machining') {
    if (machiningView.isSimulating) {
      machiningView.stopToolpathSim();
      updateViewportCallout();
    } else {
      const { order, disabled } = getActiveMachiningArrays();
      const enabled = getEnabledIds(order, disabled);
      if (enabled.length > 0) {
        selectedFeatureId = enabled[0];
        machiningView.startToolpathSim(enabled);
        renderMachiningTab();
        updateViewportCallout();
      }
    }
  } else {
    triggerDryRunPlayback();
  }
});

// Camera Preset Buttons
document.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('[data-cam]').forEach((el) => el.classList.remove('active'));
    b.classList.add('active');
    moveCameraToPreset(b.dataset.cam || 'iso');
  });
});

// Takt Time Selector
document.querySelectorAll<HTMLButtonElement>('[data-takt]').forEach((b) => {
  b.addEventListener('click', () => {
    targetTaktSec = parseInt(b.dataset.takt || '45', 10);
    document.querySelectorAll('[data-takt]').forEach((el) => el.classList.remove('active'));
    b.classList.add('active');
    renderLobTab();
  });
});

// Final Production Engineering Approval & Handoff to PLANT 04!
btnApprove.addEventListener('click', () => {
  const m = computeLobMetrics();
  if (!m.allPassed) return;

  const planCode = `PE-I4-${targetTaktSec}T-REV1`;
  const plan: ApprovedPEProcessPlan = {
    approvedAt: new Date().toISOString(),
    planCode,
    blockSequence: m.blkIds,
    headSequence: m.hdIds,
    assemblySequence: [...assemblyOrder],
    bottleneckSec: m.bottleneckSec,
    targetTaktSec,
    lineBalancePct: m.lineBalancePct,
    estimatedYieldPct: m.estimatedYieldPct,
    cncSpeedMultiplier: m.cncSpeedMultiplier,
  };
  localStorage.setItem(PE_PROCESS_STORAGE_KEY, JSON.stringify(plan));

  badgeEl.textContent = `승인 완료 (${planCode})`;
  badgeEl.className = 'pe-badge pe-badge--approved';

  document.getElementById('rel-plan-code')!.textContent = planCode;
  document.getElementById('rel-mach-summary')!.textContent =
    `블록 ${m.blkIds.length}OP · 헤드 ${m.hdIds.length}OP (기준면 적합)`;
  document.getElementById('rel-lob-summary')!.textContent =
    `${m.bottleneckSec.toFixed(1)}초 · LOB ${m.lineBalancePct}%`;

  releaseModal.classList.remove('hidden');
});

document.getElementById('btn-close-release-modal')?.addEventListener('click', () => {
  releaseModal.classList.add('hidden');
});

// 3D Raycast Feature Picking in Machining Mode
const raycaster = new THREE.Raycaster();
const downPos = new THREE.Vector2();
canvas.addEventListener('pointerdown', (e) => downPos.set(e.clientX, e.clientY));
canvas.addEventListener('pointerup', (e) => {
  if (activeTab !== 'machining') return;
  if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);
  const picked = machiningView.pickFeatureFromRay(raycaster);
  if (picked) {
    selectedFeatureId = picked;
    machiningView.setSelectedFeature(picked);
    renderMachiningTab();
    updateViewportCallout();
  }
});

// Initial Sync
machiningView.setSelectedFeature(selectedFeatureId);
renderAllViews(false);

// 8. Main Animation Loop
const clock = new THREE.Clock();

function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;

  if (activeTab === 'machining') {
    machiningView.update(dt, elapsed, (nextFeatId, finished) => {
      if (nextFeatId) {
        selectedFeatureId = nextFeatId;
        renderMachiningTab();
      }
      if (finished) {
        renderMachiningTab();
      }
      updateViewportCallout();
    });
  } else {
    assemblyView.update(dt, elapsed, (stepIdx, conflict, finished) => {
      assemblyStepIdx = stepIdx;
      renderAssemblyTab(false);
      if (conflict) showAlertToast(conflict);
      if (finished) updateViewportCallout();
      else updateViewportCallout();
    });
  }

  if (camGoalPos && camGoalLook) {
    camera.position.lerp(camGoalPos, Math.min(1, dt * 7));
    controls.target.lerp(camGoalLook, Math.min(1, dt * 8));
    if (camera.position.distanceTo(camGoalPos) < 0.03) {
      camGoalPos = null;
      camGoalLook = null;
    }
  }

  controls.update();
  renderer.render(scene, camera);
}

animate();
