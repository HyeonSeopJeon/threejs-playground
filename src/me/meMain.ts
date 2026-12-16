import './me.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadActiveEngineSpec } from '../engine/i4SpecStore';
import { loadApprovedPEPlan } from '../pe/peTypes';
import {
  applyTopologyCoordinates,
  evaluateLayout,
  GeneratedTopologyCandidate,
  generateOptimalFactoryLayouts,
} from './meLayoutEngine';
import {
  animateMEStation3D,
  buildMEStation3D,
  MEStation3DHandle,
} from './meStationBuilder3D';
import {
  ApprovedMELayoutPlan,
  AutomationGrade,
  computeStationMetrics,
  createDefaultMEStations,
  FeedingMethod,
  FixtureJigType,
  LayoutTopologyId,
  loadApprovedMELayout,
  ME_LAYOUT_STORAGE_KEY,
  ME_STATION_CATALOG,
  MEStationDesign,
  MEStationId,
  OptimizationGoal,
  PokaYokeType,
  SafetyErgonomicsType,
  TOPOLOGY_LABELS,
} from './meTypes';

type ViewportMode = 'station' | 'layout';
type METabId = 'equip' | 'layout' | 'deploy';

const canvas = document.getElementById('me-canvas') as HTMLCanvasElement;
if (!canvas) throw new Error('Missing #me-canvas');
const viewportEl = canvas.parentElement!;

// 1. Three.js Renderer, PBR Studio Environment & OrbitControls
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

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 160);
camera.position.set(4.8, 3.8, 5.2);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 2.5;
controls.maxDistance = 48;
controls.maxPolarAngle = Math.PI * 0.49;
controls.target.set(0, 1.2, 0);
controls.update();

const hemi = new THREE.HemisphereLight('#a8c8e8', '#151b24', 0.78);
scene.add(hemi);

const dirLight = new THREE.DirectionalLight('#fff2df', 2.1);
dirLight.position.set(12, 22, 12);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(2048, 2048);
dirLight.shadow.camera.left = -25;
dirLight.shadow.camera.right = 25;
dirLight.shadow.camera.top = 20;
dirLight.shadow.camera.bottom = -20;
dirLight.shadow.bias = -0.0005;
scene.add(dirLight);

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

// 2. Load Upstream R&D Spec & Advanced PE Plan
const engineSpec = loadActiveEngineSpec();
const pePlan = loadApprovedPEPlan();
const upstreamText = `${engineSpec.engineCode} · ${pePlan ? pePlan.planCode : 'PE-STD-11OP'}`;
document.getElementById('me-upstream-label')!.textContent = upstreamText;

// 3. Shop-Floor ME State
const savedME = loadApprovedMELayout();
let stations: MEStationDesign[] = savedME?.stations?.length
  ? savedME.stations.map((s) => ({ ...s }))
  : createDefaultMEStations();
let activeTopology: LayoutTopologyId = savedME?.topology ?? 't_subline_merge';
let hopperPos = savedME?.hopperPos ?? { x: -12.2, z: -2.3 };
let stagingPos = savedME?.stagingPos ?? { x: 15.3, z: -0.8 };

if (!savedME) {
  const init = applyTopologyCoordinates(stations, activeTopology);
  stations = init.stations;
  hopperPos = init.hopperPos;
  stagingPos = init.stagingPos;
}

let selectedStationId: MEStationId = 'st10_block_cnc';
let vpMode: ViewportMode = 'station';
let activeTab: METabId = 'equip';
let optGoal: OptimizationGoal = 'balanced_slp';
let rankedCandidates: GeneratedTopologyCandidate[] = [];

// 4. Dual 3D Scene Roots: Station Studio Root vs Full Plant 44x34m Layout Twin Root
const stationStudioRoot = new THREE.Group();
const plantLayoutRoot = new THREE.Group();
const plantDynamicGroup = new THREE.Group();
plantLayoutRoot.add(plantDynamicGroup);

scene.add(stationStudioRoot);
scene.add(plantLayoutRoot);
plantLayoutRoot.visible = false;

// Build Station Turntable Studio Pedestal
const studioFloor = new THREE.Mesh(
  new THREE.CylinderGeometry(3.8, 4.0, 0.1, 48),
  new THREE.MeshStandardMaterial({ color: '#131a23', roughness: 0.78, metalness: 0.2 }),
);
studioFloor.position.y = -0.05;
studioFloor.receiveShadow = true;
stationStudioRoot.add(studioFloor);

const studioRing = new THREE.Mesh(
  new THREE.RingGeometry(3.55, 3.63, 64),
  new THREE.MeshBasicMaterial({ color: '#2f4054', side: THREE.DoubleSide }),
);
studioRing.rotation.x = -Math.PI / 2;
studioRing.position.y = 0.005;
stationStudioRoot.add(studioRing);

let soloHandle: MEStation3DHandle | null = null;
let layoutHandles: MEStation3DHandle[] = [];
let flowParticles: Array<{ curve: THREE.Curve<THREE.Vector3>; u: number; mesh: THREE.Mesh }> = [];
let selectionRingMesh!: THREE.Mesh;

// Build Architectural Shell of PLANT 04 (44m x 34m) inside plantLayoutRoot
function buildPlantArchitecturalTwin(): void {
  const slab = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 34),
    new THREE.MeshStandardMaterial({ color: '#181f28', roughness: 0.85, metalness: 0.12 }),
  );
  slab.rotation.x = -Math.PI / 2;
  slab.receiveShadow = true;
  plantLayoutRoot.add(slab);

  // Subtle Perimeter Curb Walls (low height so 3D bird's-eye view is unobstructed!)
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#26313f',
    roughness: 0.6,
    metalness: 0.45,
  });
  const nWall = new THREE.Mesh(new THREE.BoxGeometry(44.2, 1.8, 0.35), wallMat);
  nWall.position.set(0, 0.9, -17);
  const sWall = new THREE.Mesh(new THREE.BoxGeometry(44.2, 0.6, 0.35), wallMat);
  sWall.position.set(0, 0.3, 17);
  const wWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.8, 34), wallMat);
  wWall.position.set(-22, 0.9, 0);
  const eWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.8, 34), wallMat);
  eWall.position.set(22, 0.9, 0);
  plantLayoutRoot.add(nWall, sWall, wWall, eWall);

  // Mezzanine Control Room Keep-Out Footprint (North)
  const mezz = new THREE.Mesh(
    new THREE.BoxGeometry(11.4, 2.5, 5.8),
    new THREE.MeshStandardMaterial({
      color: '#223347',
      transparent: true,
      opacity: 0.45,
      roughness: 0.3,
    }),
  );
  mezz.position.set(1.0, 1.25, -13.2);
  plantLayoutRoot.add(mezz);

  // West Raw Block Inbound Dock Zone
  const rawDockPad = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 8.5),
    new THREE.MeshBasicMaterial({ color: '#1b3b2b', transparent: true, opacity: 0.55 }),
  );
  rawDockPad.rotation.x = -Math.PI / 2;
  rawDockPad.position.set(-17.0, 0.015, 10.2);
  plantLayoutRoot.add(rawDockPad);

  // East Outbound Shipping Trailer Bay
  const trailer = new THREE.Mesh(
    new THREE.BoxGeometry(5.0, 1.8, 3.3),
    new THREE.MeshStandardMaterial({ color: '#7a3528', roughness: 0.55 }),
  );
  trailer.position.set(18.8, 0.9, 9.5);
  plantLayoutRoot.add(trailer);

  // Forklift Main Logistics Highway (z = 3.5 .. 7.6)
  const highway = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 4.1),
    new THREE.MeshBasicMaterial({ color: '#3b3119', transparent: true, opacity: 0.42 }),
  );
  highway.rotation.x = -Math.PI / 2;
  highway.position.set(0, 0.012, 5.55);
  plantLayoutRoot.add(highway);

  const lineMat = new THREE.MeshBasicMaterial({ color: '#d99b32' });
  for (const lz of [3.5, 7.6]) {
    const border = new THREE.Mesh(new THREE.PlaneGeometry(34, 0.12), lineMat);
    border.rotation.x = -Math.PI / 2;
    border.position.set(0, 0.018, lz);
    plantLayoutRoot.add(border);
  }

  // Active Station Selection Highlight Ring
  selectionRingMesh = new THREE.Mesh(
    new THREE.RingGeometry(1.9, 2.15, 36),
    new THREE.MeshBasicMaterial({ color: '#f3c64f', side: THREE.DoubleSide }),
  );
  selectionRingMesh.rotation.x = -Math.PI / 2;
  selectionRingMesh.position.y = 0.05;
  plantLayoutRoot.add(selectionRingMesh);
}
buildPlantArchitecturalTwin();

function rebuildSoloStation3D(): void {
  if (soloHandle) {
    stationStudioRoot.remove(soloHandle.root);
    soloHandle = null;
  }
  const design = stations.find((s) => s.id === selectedStationId)!;
  soloHandle = buildMEStation3D(design, engineSpec.aspiration, {
    includeDemoWorkpiece: true,
    includePedestal: true,
  });
  stationStudioRoot.add(soloHandle.root);
}

function rebuildFullPlantLayout3D(): void {
  while (plantDynamicGroup.children.length > 0) {
    plantDynamicGroup.remove(plantDynamicGroup.children[0]);
  }
  layoutHandles = [];
  flowParticles = [];

  // 1) Input Raw Block Hopper
  const hopper = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 1.8, 2.0),
    new THREE.MeshStandardMaterial({ color: '#2b4c3b', roughness: 0.5, metalness: 0.5 }),
  );
  hopper.position.set(hopperPos.x, 0.9, hopperPos.z);
  hopper.castShadow = true;
  plantDynamicGroup.add(hopper);

  // 2) Finished Engine Staging Pad
  const staging = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.12, 3.2),
    new THREE.MeshStandardMaterial({ color: '#4d3a1a', roughness: 0.6 }),
  );
  staging.position.set(stagingPos.x, 0.06, stagingPos.z);
  plantDynamicGroup.add(staging);

  // 3) All 6 Custom-Built Equipment / Manual Stations at their Layout Coordinates
  const byId = new Map<MEStationId, MEStationDesign>();
  for (const s of stations) {
    byId.set(s.id, s);
    const h = buildMEStation3D(s, engineSpec.aspiration, {
      includeDemoWorkpiece: true,
      includePedestal: true,
    });
    h.root.position.set(s.x, 0, s.z);
    h.root.rotation.y = s.rotationY;
    h.root.userData.stationId = s.id;
    plantDynamicGroup.add(h.root);
    layoutHandles.push(h);
  }

  // 4) Build Material Flow Links & Animated Flow Pulses between Stations!
  const st10 = byId.get('st10_block_cnc')!;
  const st20 = byId.get('st20_head_cnc')!;
  const st30 = byId.get('st30_short_block')!;
  const st40 = byId.get('st40_long_block')!;
  const st50 = byId.get('st50_dress_up')!;
  const st60 = byId.get('st60_eol_test')!;

  const links: Array<[{ x: number; z: number }, { x: number; z: number }, string]> =
    activeTopology === 't_subline_merge'
      ? [
          [hopperPos, st10, '#58c47c'],
          [st10, st30, '#59a9d4'],
          [st30, st40, '#59a9d4'],
          [st20, st40, '#f3c64f'], // Head Sub-Line merging into OP-40 Marriage!
          [st40, st50, '#59a9d4'],
          [st50, st60, '#59a9d4'],
          [st60, stagingPos, '#e5a93c'],
        ]
      : [
          [hopperPos, st10, '#58c47c'],
          [st10, st20, '#59a9d4'],
          [st20, st30, '#59a9d4'],
          [st30, st40, '#59a9d4'],
          [st40, st50, '#59a9d4'],
          [st50, st60, '#59a9d4'],
          [st60, stagingPos, '#e5a93c'],
        ];

  for (const [pA, pB, colorHex] of links) {
    const vA = new THREE.Vector3(pA.x, 0.42, pA.z);
    const vB = new THREE.Vector3(pB.x, 0.42, pB.z);
    const curve = new THREE.LineCurve3(vA, vB);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 8, 0.08, 8, false),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.65 }),
    );
    plantDynamicGroup.add(tube);

    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    );
    plantDynamicGroup.add(orb);
    flowParticles.push({ curve, u: Math.random(), mesh: orb });
  }

  syncSelectionRing();
}

function syncSelectionRing(): void {
  const sel = stations.find((s) => s.id === selectedStationId);
  if (sel && selectionRingMesh) {
    selectionRingMesh.position.set(sel.x, 0.05, sel.z);
  }
}

// Camera Transitions
let camGoalPos: THREE.Vector3 | null = null;
let camGoalLook: THREE.Vector3 | null = null;
controls.addEventListener('start', () => {
  camGoalPos = null;
  camGoalLook = null;
});

function applyCameraPreset(preset: string): void {
  if (vpMode === 'station') {
    const map: Record<string, { p: [number, number, number]; l: [number, number, number] }> = {
      iso: { p: [4.5, 3.5, 4.9], l: [0, 1.2, 0] },
      top: { p: [0.05, 7.6, 0.4], l: [0, 0.9, 0] },
      front: { p: [0, 1.85, 5.2], l: [0, 1.25, 0] },
      east: { p: [5.4, 2.2, 0], l: [0, 1.2, 0] },
    };
    const c = map[preset] ?? map.iso;
    camGoalPos = new THREE.Vector3(...c.p);
    camGoalLook = new THREE.Vector3(...c.l);
  } else {
    const map: Record<string, { p: [number, number, number]; l: [number, number, number] }> = {
      iso: { p: [0, 24, 23], l: [0, 0, -1.5] },
      top: { p: [0, 36, 0.5], l: [0, 0, -0.5] },
      front: { p: [-2, 8.5, 16.5], l: [0, 1.0, -2.5] },
      east: { p: [22, 14, 12], l: [3, 0.8, -1.5] },
    };
    const c = map[preset] ?? map.iso;
    camGoalPos = new THREE.Vector3(...c.p);
    camGoalLook = new THREE.Vector3(...c.l);
  }
}

function setViewportMode(mode: ViewportMode): void {
  vpMode = mode;
  stationStudioRoot.visible = mode === 'station';
  plantLayoutRoot.visible = mode === 'layout';

  document.getElementById('btn-vpmode-station')!.classList.toggle('active', mode === 'station');
  document.getElementById('btn-vpmode-layout')!.classList.toggle('active', mode === 'layout');

  applyCameraPreset('iso');
  updateViewportOverlay();
}

// 5. Render UI Panels, SLP Rankings & 2D Blueprint Canvas
const badgeEl = document.getElementById('me-approval-badge')!;
if (savedME) {
  badgeEl.textContent = `현장 배치됨 (${savedME.layoutCode})`;
  badgeEl.className = 'me-badge me-badge--approved';
}

const gradeNamesKo: Record<AutomationGrade, string> = {
  full_auto: '자동',
  semi_auto: '반자동',
  manual: '수작업',
};

function showToast(msg: string | null, ok = false): void {
  const el = document.getElementById('me-toast')!;
  if (!msg) {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  el.classList.toggle('ok', ok);
  document.getElementById('me-toast-icon')!.textContent = ok ? '✓' : '!';
  document.getElementById('me-toast-text')!.textContent = msg;
}

function updateViewportOverlay(): void {
  const design = stations.find((s) => s.id === selectedStationId)!;
  const cat = ME_STATION_CATALOG.find((c) => c.id === selectedStationId)!;
  const m = computeStationMetrics(design);
  const layoutEval = evaluateLayout(stations, activeTopology, hopperPos, stagingPos, optGoal);

  const kickerEl = document.getElementById('vp-callout-kicker')!;
  const titleEl = document.getElementById('vp-callout-title')!;
  const subEl = document.getElementById('vp-callout-sub')!;

  if (vpMode === 'station') {
    const gradeTag =
      design.grade === 'full_auto'
        ? 'FULL-AUTO EQUIPMENT'
        : design.grade === 'semi_auto'
          ? 'SEMI-AUTO ASSIST WORKSTATION'
          : 'MANUAL CRAFT WORKSTATION (수작업)';
    kickerEl.textContent = `${cat.opCode} // ${gradeTag}`;
    titleEl.textContent = m.equipmentTitle;
    subEl.textContent = `면적 ${m.widthM}×${m.depthM}m · CT ${m.cycleTimeSec}초 · 투자비 $${m.capexKUsd}k · 작업자 ${m.operators}명`;
  } else {
    kickerEl.textContent = `PLANT 04 DIGITAL TWIN // SLP SCORE ${layoutEval.totalScore}점`;
    titleEl.textContent = layoutEval.topologyNameKo;
    subEl.textContent = `반송거리 ${layoutEval.materialFlowMeters}m · 작업자동선 ${layoutEval.operatorWalkMeters}m · 상주 ${layoutEval.totalOperators}명 · ${layoutEval.estimatedJph} JPH`;
  }

  if (layoutEval.clearanceConflicts.length > 0 && vpMode === 'layout') {
    showToast(layoutEval.clearanceConflicts[0], false);
  } else if (vpMode === 'layout') {
    showToast('안전 이격거리 · 지게차 물류 통로 간섭 0건 (배치 적합)', true);
  } else {
    showToast(null);
  }
}

function renderEquipmentTab(): void {
  const gridEl = document.getElementById('station-selector-grid')!;
  gridEl.innerHTML = '';

  for (const cat of ME_STATION_CATALOG) {
    const st = stations.find((s) => s.id === cat.id)!;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `st-chip ${st.id === selectedStationId ? 'active' : ''}`;
    btn.innerHTML = `
      <div class="st-chip__top">
        <span>${cat.opCode}</span>
        <span class="st-chip__badge" data-g="${st.grade}">${gradeNamesKo[st.grade]}</span>
      </div>
      <div class="st-chip__name">${cat.shortName.replace(/^OP-\d+\s/, '')}</div>
    `;
    btn.addEventListener('click', () => {
      selectedStationId = cat.id;
      rebuildSoloStation3D();
      syncSelectionRing();
      renderAllUI();
    });
    gridEl.appendChild(btn);
  }

  const design = stations.find((s) => s.id === selectedStationId)!;
  const cat = ME_STATION_CATALOG.find((c) => c.id === selectedStationId)!;
  const m = computeStationMetrics(design);

  document.getElementById('equip-station-ct')!.textContent = `CT ${m.cycleTimeSec}s`;
  document.getElementById('pe-source-desc')!.textContent = cat.peSourceSummary;

  document.querySelectorAll<HTMLButtonElement>('#grade-selector .seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.grade === design.grade);
  });

  (document.getElementById('sel-fixture') as HTMLSelectElement).value = design.fixture;
  (document.getElementById('sel-feeding') as HTMLSelectElement).value = design.feeding;
  (document.getElementById('sel-pokayoke') as HTMLSelectElement).value = design.pokayoke;
  (document.getElementById('sel-safety') as HTMLSelectElement).value = design.safety;

  document.getElementById('st-kpi-area')!.textContent = `${m.widthM}×${m.depthM}m`;
  document.getElementById('st-kpi-capex')!.textContent = `$${m.capexKUsd}k`;
  document.getElementById('st-kpi-ops')!.textContent = `${m.operators} 명`;
  document.getElementById('st-kpi-qual')!.textContent = `${m.qualityScore}%`;
}

function renderLayoutTab(): void {
  rankedCandidates = generateOptimalFactoryLayouts(stations, optGoal);
  const currentEval = evaluateLayout(stations, activeTopology, hopperPos, stagingPos, optGoal);

  document.getElementById('active-slp-score')!.textContent = `SLP ${currentEval.totalScore}점`;

  const listEl = document.getElementById('topology-ranking-list')!;
  listEl.innerHTML = '';

  rankedCandidates.forEach((cand, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `topo-card ${cand.topology === activeTopology ? 'active' : ''}`;
    const rankTag = idx === 0 ? '★ 최적 추천' : `${idx + 1}위 대안`;
    btn.innerHTML = `
      <div class="topo-card__left">
        <div class="topo-card__title">${cand.score.topologyNameKo}</div>
        <div class="topo-card__sub">${rankTag} · 반송 ${cand.score.materialFlowMeters}m · 작업자동선 ${cand.score.operatorWalkMeters}m</div>
      </div>
      <div class="topo-card__score">${cand.score.totalScore}점</div>
    `;
    btn.addEventListener('click', () => {
      activeTopology = cand.topology;
      stations = cand.stations.map((s) => ({ ...s }));
      hopperPos = { ...cand.hopperPos };
      stagingPos = { ...cand.stagingPos };
      rebuildFullPlantLayout3D();
      if (vpMode !== 'layout') setViewportMode('layout');
      renderAllUI();
    });
    listEl.appendChild(btn);
  });

  document.getElementById('topo-reason-box')!.textContent = currentEval.recommendationReasonKo;

  const sel = stations.find((s) => s.id === selectedStationId)!;
  const cat = ME_STATION_CATALOG.find((c) => c.id === selectedStationId)!;
  document.getElementById('nudge-target-label')!.textContent = cat.opCode;
  const deg = Math.round((sel.rotationY * 180) / Math.PI);
  const conflictTxt =
    currentEval.clearanceConflicts.length === 0
      ? '안전 간섭 없음 (PASS)'
      : currentEval.clearanceConflicts[0];
  document.getElementById('station-coord-readout')!.textContent =
    `좌표 X: ${sel.x.toFixed(1)}m, Z: ${sel.z.toFixed(1)}m · 회전 ${deg}° · ${conflictTxt}`;
}

function renderDeployTab(): void {
  const ev = evaluateLayout(stations, activeTopology, hopperPos, stagingPos, optGoal);

  const shortTags: Record<LayoutTopologyId, string> = {
    t_subline_merge: 'T-MERGE',
    u_cellular: 'U-CELLULAR',
    spine_straight: 'STRAIGHT-SPINE',
    l_segmented: 'L-SEGMENTED',
  };
  document.getElementById('bp-topo-tag')!.textContent = shortTags[activeTopology];

  document.getElementById('sum-flow-m')!.textContent = `${ev.materialFlowMeters} m`;
  document.getElementById('sum-walk-m')!.textContent = `${ev.operatorWalkMeters} m`;
  document.getElementById('sum-capex')!.textContent = `$${ev.totalCapexKUsd.toLocaleString()}k`;
  document.getElementById('sum-operators')!.textContent = `${ev.totalOperators} 명`;
  document.getElementById('sum-jph')!.textContent =
    `${ev.bottleneckSec.toFixed(1)}s · ${ev.estimatedJph} 대/h`;
  document.getElementById('sum-util')!.textContent = `${ev.floorUtilizationPct}%`;

  const aisleEl = document.getElementById('dchk-aisle')!;
  const ok = ev.clearanceConflicts.length === 0;
  aisleEl.className = ok ? 'chk-ok' : 'chk-err';
  aisleEl.textContent = ok
    ? '✓ 지게차 물류 통로 · 관제실 기둥 안전 간섭 0건'
    : `✕ 배치 간섭 감지: ${ev.clearanceConflicts[0]}`;

  const deployBtn = document.getElementById('btn-deploy-to-plant04') as HTMLButtonElement;
  deployBtn.disabled = !ok;
  deployBtn.textContent = ok
    ? '현업생기 설비·레이아웃 확정 & PLANT 04 배치'
    : '레이아웃 간섭 해소 후 배치 확정 가능';

  render2DBlueprint(ev);
}

function render2DBlueprint(_ev: ReturnType<typeof evaluateLayout>): void {
  const bp = document.getElementById('blueprint-canvas') as HTMLCanvasElement;
  const ctx = bp.getContext('2d')!;
  const w = bp.width;
  const h = bp.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#0b1118';
  ctx.fillRect(0, 0, w, h);

  const toX = (wx: number) => ((wx + 22) / 44) * (w - 20) + 10;
  const toY = (wz: number) => ((wz + 17) / 34) * (h - 16) + 8;
  const scX = (w - 20) / 44;
  const scY = (h - 16) / 34;

  // Factory Outer Boundary
  ctx.strokeStyle = 'rgba(89, 169, 212, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(10, 8, w - 20, h - 16);

  // Mezzanine Control Room
  ctx.fillStyle = 'rgba(89, 169, 212, 0.16)';
  ctx.fillRect(toX(-4.6), toY(-16.2), 11.2 * scX, 6.0 * scY);
  ctx.fillStyle = '#7fbce0';
  ctx.font = '9px Noto Sans KR, sans-serif';
  ctx.fillText('2F 관제실', toX(-1.5), toY(-12.6));

  // Forklift Highway
  ctx.fillStyle = 'rgba(229, 169, 60, 0.12)';
  ctx.fillRect(toX(-16), toY(3.5), 32 * scX, 4.1 * scY);
  ctx.fillStyle = '#c49641';
  ctx.fillText('지게차 물류 통로', toX(-3.8), toY(5.9));

  // Inbound & Outbound Docks
  ctx.fillStyle = 'rgba(88, 196, 124, 0.2)';
  ctx.fillRect(toX(-20.5), toY(6.5), 6.8 * scX, 8.5 * scY);
  ctx.fillStyle = '#7adba0';
  ctx.fillText('입고도크', toX(-19.5), toY(11.2));

  ctx.fillStyle = 'rgba(223, 75, 64, 0.22)';
  ctx.fillRect(toX(15.8), toY(7.2), 5.4 * scX, 4.8 * scY);
  ctx.fillStyle = '#f29c94';
  ctx.fillText('출하트럭', toX(16.2), toY(10.0));

  // Flow Lines
  const byId = new Map<MEStationId, MEStationDesign>();
  stations.forEach((s) => byId.set(s.id, s));
  const st10 = byId.get('st10_block_cnc')!;
  const st20 = byId.get('st20_head_cnc')!;
  const st30 = byId.get('st30_short_block')!;
  const st40 = byId.get('st40_long_block')!;
  const st50 = byId.get('st50_dress_up')!;
  const st60 = byId.get('st60_eol_test')!;

  const segs =
    activeTopology === 't_subline_merge'
      ? [
          [hopperPos, st10],
          [st10, st30],
          [st30, st40],
          [st20, st40],
          [st40, st50],
          [st50, st60],
          [st60, stagingPos],
        ]
      : [
          [hopperPos, st10],
          [st10, st20],
          [st20, st30],
          [st30, st40],
          [st40, st50],
          [st50, st60],
          [st60, stagingPos],
        ];

  ctx.strokeStyle = '#58c47c';
  ctx.lineWidth = 1.8;
  for (const [a, b] of segs) {
    ctx.beginPath();
    ctx.moveTo(toX(a.x), toY(a.z));
    ctx.lineTo(toX(b.x), toY(b.z));
    ctx.stroke();
  }

  // Stations
  for (const s of stations) {
    const m = computeStationMetrics(s);
    const sx = toX(s.x);
    const sy = toY(s.z);
    const rw = Math.max(18, m.widthM * scX);
    const rh = Math.max(13, m.depthM * scY);

    ctx.fillStyle =
      s.grade === 'full_auto'
        ? '#255a7a'
        : s.grade === 'semi_auto'
          ? '#6e531d'
          : '#235c3b';
    ctx.strokeStyle = s.id === selectedStationId ? '#ffffff' : '#9ab0c7';
    ctx.lineWidth = s.id === selectedStationId ? 1.8 : 1;
    ctx.fillRect(sx - rw * 0.5, sy - rh * 0.5, rw, rh);
    ctx.strokeRect(sx - rw * 0.5, sy - rh * 0.5, rw, rh);

    const cat = ME_STATION_CATALOG.find((c) => c.id === s.id)!;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8.5px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(cat.opCode.replace('OP-', ''), sx, sy + 3);
  }
  ctx.textAlign = 'left';
}

function renderAllUI(): void {
  renderEquipmentTab();
  renderLayoutTab();
  renderDeployTab();
  updateViewportOverlay();
}

// 6. Event Listeners
document.getElementById('btn-vpmode-station')?.addEventListener('click', () => {
  setViewportMode('station');
});
document.getElementById('btn-vpmode-layout')?.addEventListener('click', () => {
  setViewportMode('layout');
});

document.querySelectorAll<HTMLButtonElement>('.me-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeTab = btn.dataset.tab as METabId;
    document.querySelectorAll('.me-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');

    document.getElementById('me-panel-equip')!.classList.toggle('hidden', activeTab !== 'equip');
    document.getElementById('me-panel-layout')!.classList.toggle('hidden', activeTab !== 'layout');
    document.getElementById('me-panel-deploy')!.classList.toggle('hidden', activeTab !== 'deploy');

    if (activeTab === 'equip' && vpMode !== 'station') {
      setViewportMode('station');
    } else if ((activeTab === 'layout' || activeTab === 'deploy') && vpMode !== 'layout') {
      setViewportMode('layout');
    }
    renderAllUI();
  });
});

// Whole-Line Quick Presets
function applyLinePreset(mode: 'hybrid' | 'fullauto' | 'manual'): void {
  document.querySelectorAll('#me-panel-equip > .me-card:first-child .seg-btn').forEach((b) =>
    b.classList.remove('active'),
  );
  document.getElementById(`preset-${mode}`)?.classList.add('active');

  stations.forEach((st) => {
    if (mode === 'fullauto') {
      st.grade = 'full_auto';
      st.fixture = 'hydraulic_auto';
      st.feeding = 'transfer_conveyor';
      st.pokayoke = 'vision_servo';
      st.safety = st.id === 'st60_eol_test' ? 'light_curtain' : 'safety_fence';
    } else if (mode === 'manual') {
      st.grade = st.id === 'st10_block_cnc' ? 'semi_auto' : 'manual';
      st.fixture = st.id.includes('cnc') ? 'manual_toggle' : 'rollover_stand';
      st.feeding = 'agv_kitting';
      st.pokayoke = 'manual_gauge';
      st.safety = 'ergo_mat_andon';
    } else {
      const def = createDefaultMEStations().find((d) => d.id === st.id)!;
      st.grade = def.grade;
      st.fixture = def.fixture;
      st.feeding = def.feeding;
      st.pokayoke = def.pokayoke;
      st.safety = def.safety;
    }
  });

  // Automatically re-adapt coordinates for current topology
  const placed = applyTopologyCoordinates(stations, activeTopology);
  stations = placed.stations;
  hopperPos = placed.hopperPos;
  stagingPos = placed.stagingPos;

  rebuildSoloStation3D();
  rebuildFullPlantLayout3D();
  renderAllUI();
}

document.getElementById('preset-hybrid')?.addEventListener('click', () => applyLinePreset('hybrid'));
document
  .getElementById('preset-fullauto')
  ?.addEventListener('click', () => applyLinePreset('fullauto'));
document.getElementById('preset-manual')?.addEventListener('click', () => applyLinePreset('manual'));

// Single-Station Spec Builders
document.querySelectorAll<HTMLButtonElement>('#grade-selector .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const grade = btn.dataset.grade as AutomationGrade;
    const st = stations.find((s) => s.id === selectedStationId)!;
    st.grade = grade;
    // Smart ergonomic defaults when switching to Manual vs Full-Auto
    if (grade === 'manual') {
      st.safety = 'ergo_mat_andon';
      st.feeding = 'agv_kitting';
      if (!st.id.includes('cnc')) st.fixture = 'rollover_stand';
    } else if (grade === 'full_auto') {
      st.safety = 'safety_fence';
      st.feeding = 'transfer_conveyor';
      st.fixture = 'hydraulic_auto';
    }
    rebuildSoloStation3D();
    rebuildFullPlantLayout3D();
    renderAllUI();
  });
});

(document.getElementById('sel-fixture') as HTMLSelectElement).addEventListener('change', (e) => {
  const st = stations.find((s) => s.id === selectedStationId)!;
  st.fixture = (e.currentTarget as HTMLSelectElement).value as FixtureJigType;
  rebuildSoloStation3D();
  rebuildFullPlantLayout3D();
  renderAllUI();
});

(document.getElementById('sel-feeding') as HTMLSelectElement).addEventListener('change', (e) => {
  const st = stations.find((s) => s.id === selectedStationId)!;
  st.feeding = (e.currentTarget as HTMLSelectElement).value as FeedingMethod;
  rebuildSoloStation3D();
  rebuildFullPlantLayout3D();
  renderAllUI();
});

(document.getElementById('sel-pokayoke') as HTMLSelectElement).addEventListener('change', (e) => {
  const st = stations.find((s) => s.id === selectedStationId)!;
  st.pokayoke = (e.currentTarget as HTMLSelectElement).value as PokaYokeType;
  rebuildSoloStation3D();
  rebuildFullPlantLayout3D();
  renderAllUI();
});

(document.getElementById('sel-safety') as HTMLSelectElement).addEventListener('change', (e) => {
  const st = stations.find((s) => s.id === selectedStationId)!;
  st.safety = (e.currentTarget as HTMLSelectElement).value as SafetyErgonomicsType;
  rebuildSoloStation3D();
  rebuildFullPlantLayout3D();
  renderAllUI();
});

// Auto-Generate Optimal Factory Layout (SLP Solver)
function runAutoOptimalLayout(): void {
  rankedCandidates = generateOptimalFactoryLayouts(stations, optGoal);
  const best = rankedCandidates[0];
  activeTopology = best.topology;
  stations = best.stations.map((s) => ({ ...s }));
  hopperPos = { ...best.hopperPos };
  stagingPos = { ...best.stagingPos };

  rebuildFullPlantLayout3D();
  setViewportMode('layout');

  // Switch console to Tab 2 so user sees the ranked SLP breakdown
  activeTab = 'layout';
  document.querySelectorAll('.me-tab').forEach((b) => {
    b.classList.toggle('active', (b as HTMLElement).dataset.tab === 'layout');
  });
  document.getElementById('me-panel-equip')!.classList.add('hidden');
  document.getElementById('me-panel-layout')!.classList.remove('hidden');
  document.getElementById('me-panel-deploy')!.classList.add('hidden');

  renderAllUI();
  showToast(
    `최적 레이아웃 생성 완료: ${TOPOLOGY_LABELS[best.topology]} (SLP ${best.score.totalScore}점)`,
    true,
  );
}

document.getElementById('btn-quick-auto-layout')?.addEventListener('click', runAutoOptimalLayout);
document.getElementById('btn-run-slp-optimizer')?.addEventListener('click', runAutoOptimalLayout);

(document.getElementById('sel-opt-goal') as HTMLSelectElement).addEventListener('change', (e) => {
  optGoal = (e.currentTarget as HTMLSelectElement).value as OptimizationGoal;
  renderAllUI();
});

// Rotate & Nudge Selected Station on 3D Floor
document.getElementById('btn-rot-station')?.addEventListener('click', () => {
  const st = stations.find((s) => s.id === selectedStationId)!;
  st.rotationY = ((st.rotationY + Math.PI * 0.5) % (Math.PI * 2));
  rebuildFullPlantLayout3D();
  if (vpMode !== 'layout') setViewportMode('layout');
  renderAllUI();
});

document.querySelectorAll<HTMLButtonElement>('.nudge-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const dx = parseFloat(btn.dataset.dx || '0');
    const dz = parseFloat(btn.dataset.dz || '0');
    const st = stations.find((s) => s.id === selectedStationId)!;
    st.x = Number((st.x + dx).toFixed(2));
    st.z = Number((st.z + dz).toFixed(2));
    rebuildFullPlantLayout3D();
    if (vpMode !== 'layout') setViewportMode('layout');
    renderAllUI();
  });
});

// Camera Preset Bar
document.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    applyCameraPreset(btn.dataset.cam || 'iso');
  });
});

// 3D Raycast Station Picking in Plant Layout Mode
const raycaster = new THREE.Raycaster();
const downPt = new THREE.Vector2();
canvas.addEventListener('pointerdown', (e) => downPt.set(e.clientX, e.clientY));
canvas.addEventListener('pointerup', (e) => {
  if (vpMode !== 'layout') return;
  if (Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 6) return;
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(plantDynamicGroup.children, true);
  for (const h of hits) {
    let cur: THREE.Object3D | null = h.object;
    while (cur && cur !== plantDynamicGroup) {
      if (cur.userData?.stationId) {
        selectedStationId = cur.userData.stationId as MEStationId;
        rebuildSoloStation3D();
        syncSelectionRing();
        renderAllUI();
        return;
      }
      cur = cur.parent;
    }
  }
});

// Final Deployment to PLANT 04 (index.html)!
document.getElementById('btn-deploy-to-plant04')?.addEventListener('click', () => {
  const ev = evaluateLayout(stations, activeTopology, hopperPos, stagingPos, optGoal);
  if (ev.clearanceConflicts.length > 0) return;

  const shortCodes: Record<LayoutTopologyId, string> = {
    t_subline_merge: 'TMERGE',
    u_cellular: 'UCELL',
    spine_straight: 'SPINE',
    l_segmented: 'LSEG',
  };
  const layoutCode = `ME-${shortCodes[activeTopology]}-${ev.totalScore}`;

  const payload: ApprovedMELayoutPlan = {
    approvedAt: new Date().toISOString(),
    layoutCode,
    sourcePePlanCode: pePlan?.planCode ?? 'PE-STD-11OP',
    topology: activeTopology,
    topologyNameKo: ev.topologyNameKo,
    hopperPos: { ...hopperPos },
    stagingPos: { ...stagingPos },
    stations: stations.map((s) => ({ ...s })),
    metrics: ev,
  };
  localStorage.setItem(ME_LAYOUT_STORAGE_KEY, JSON.stringify(payload));

  badgeEl.textContent = `현장 배치됨 (${layoutCode})`;
  badgeEl.className = 'me-badge me-badge--approved';

  const autoCnt = stations.filter((s) => s.grade === 'full_auto').length;
  const semiCnt = stations.filter((s) => s.grade === 'semi_auto').length;
  const manCnt = stations.filter((s) => s.grade === 'manual').length;

  document.getElementById('mod-layout-code')!.textContent = layoutCode;
  document.getElementById('mod-topo-name')!.textContent = ev.topologyNameKo;
  document.getElementById('mod-equip-mix')!.textContent =
    `자동 ${autoCnt} · 반자동 ${semiCnt} · 수작업 ${manCnt} (상주 ${ev.totalOperators}명)`;
  document.getElementById('mod-capex-jph')!.textContent =
    `$${ev.totalCapexKUsd.toLocaleString()}k · ${ev.estimatedJph} JPH`;

  document.getElementById('me-deploy-modal')!.classList.remove('hidden');
});

document.getElementById('btn-close-me-modal')?.addEventListener('click', () => {
  document.getElementById('me-deploy-modal')!.classList.add('hidden');
});

// Initialize 3D & UI
rebuildSoloStation3D();
rebuildFullPlantLayout3D();
renderAllUI();

// 7. Main Real-Time Render Loop
const clock = new THREE.Clock();

function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;

  if (vpMode === 'station' && soloHandle) {
    animateMEStation3D(soloHandle, dt, elapsed, true, false);
  } else if (vpMode === 'layout') {
    for (const h of layoutHandles) {
      animateMEStation3D(h, dt, elapsed, true, false);
    }
    for (const fp of flowParticles) {
      fp.u = (fp.u + dt * 0.45) % 1;
      fp.curve.getPoint(fp.u, fp.mesh.position);
    }
    if (selectionRingMesh) {
      const s = 1 + Math.sin(elapsed * 5) * 0.06;
      selectionRingMesh.scale.set(s, s, 1);
    }
  }

  if (camGoalPos && camGoalLook) {
    camera.position.lerp(camGoalPos, Math.min(1, dt * 7));
    controls.target.lerp(camGoalLook, Math.min(1, dt * 8));
    if (camera.position.distanceTo(camGoalPos) < 0.04) {
      camGoalPos = null;
      camGoalLook = null;
    }
  }

  controls.update();
  renderer.render(scene, camera);
}

animate();
