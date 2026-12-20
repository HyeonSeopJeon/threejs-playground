import './me.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadActiveEngineSpec } from '../engine/i4SpecStore';
import {
  buildProgressiveBlockVisual,
  buildProgressiveEngineAssemblyVisual,
  buildProgressiveHeadVisual,
} from '../engine/i4WorkpieceMesh';
import { loadApprovedPEPlan } from '../pe/peTypes';
import {
  applyTopologyCoordinates,
  evaluateLayout,
  GeneratedTopologyCandidate,
  generateOptimalFactoryLayouts,
  splitStationsByLine,
} from './meLayoutEngine';
import {
  animateMEStation3D,
  buildMEStation3D,
  MEStation3DHandle,
} from './meStationBuilder3D';
import {
  ApprovedMELayoutPlan,
  AutomationGrade,
  buildMEStationsFromPEPlan,
  computeStationMetrics,
  FeedingMethod,
  FixtureJigType,
  getStationCompactCode,
  LayoutTopologyId,
  LineAnchorSet,
  loadApprovedMELayout,
  ME_LAYOUT_SCHEMA_VERSION,
  ME_LAYOUT_STORAGE_KEY,
  ME_LINE_LABELS,
  MELineId,
  MEStationDesign,
  MEStationId,
  OptimizationGoal,
  PokaYokeType,
  SafetyErgonomicsType,
  TOPOLOGY_LABELS,
  TOPOLOGY_SHORT_TAGS,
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

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 180);
camera.position.set(4.2, 3.3, 4.5);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 2.2;
controls.maxDistance = 54;
controls.maxPolarAngle = Math.PI * 0.49;
controls.target.set(0, 1.15, 0);
controls.update();

const hemi = new THREE.HemisphereLight('#a8c8e8', '#151b24', 0.8);
scene.add(hemi);

const dirLight = new THREE.DirectionalLight('#fff2df', 2.1);
dirLight.position.set(12, 24, 12);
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

// 2. Load Upstream R&D Spec & Advanced PE Plan (Every OP mirrored!)
const engineSpec = loadActiveEngineSpec();
let pePlan = loadApprovedPEPlan();
const refreshUpstreamHeader = () => {
  document.getElementById('me-upstream-label')!.textContent =
    `${engineSpec.engineCode} · ${pePlan ? pePlan.planCode : 'PE-STD-20OP'}`;
};
refreshUpstreamHeader();

// 3. Shop-Floor ME State (Schema v2: 3 separated lines mirroring ALL PE ops)
const savedME = loadApprovedMELayout();
let stations: MEStationDesign[] = buildMEStationsFromPEPlan(pePlan, savedME?.stations);
let activeTopology: LayoutTopologyId = savedME?.topology ?? 'north_south_shops';
let anchors: LineAnchorSet;

// Always synchronize positions if no v2 saved layout OR PE station count changed
const countsMatchSaved =
  savedME && savedME.stations.length === stations.length && savedME.anchors;
if (countsMatchSaved) {
  anchors = savedME.anchors;
  // Re-ensure coordinates exist from saved plan
  const savedCoordMap = new Map(savedME.stations.map((s) => [s.id, s]));
  let allMapped = true;
  for (const st of stations) {
    const prev = savedCoordMap.get(st.id);
    if (prev) {
      st.x = prev.x;
      st.z = prev.z;
      st.rotationY = prev.rotationY;
    } else {
      allMapped = false;
    }
  }
  if (!allMapped) {
    const init = applyTopologyCoordinates(stations, activeTopology);
    stations = init.stations;
    anchors = init.anchors;
  }
} else {
  const init = applyTopologyCoordinates(stations, activeTopology);
  stations = init.stations;
  anchors = init.anchors;
}

let activeLineFilter: MELineId = 'block_machining';
let selectedStationId: MEStationId =
  stations.find((s) => s.lineId === 'block_machining')?.id ?? stations[0].id;
let vpMode: ViewportMode = 'station';
let activeTab: METabId = 'equip';
let optGoal: OptimizationGoal = 'balanced_slp';
let rankedCandidates: GeneratedTopologyCandidate[] = [];

// 4. Dual 3D Scene Roots: Station Studio vs Full Plant 44x34m Separated 3-Line Layout
const stationStudioRoot = new THREE.Group();
const plantLayoutRoot = new THREE.Group();
const plantDynamicGroup = new THREE.Group();
plantLayoutRoot.add(plantDynamicGroup);

scene.add(stationStudioRoot);
scene.add(plantLayoutRoot);
plantLayoutRoot.visible = false;

const studioFloor = new THREE.Mesh(
  new THREE.CylinderGeometry(3.2, 3.4, 0.1, 48),
  new THREE.MeshStandardMaterial({ color: '#131a23', roughness: 0.78, metalness: 0.2 }),
);
studioFloor.position.y = -0.05;
studioFloor.receiveShadow = true;
stationStudioRoot.add(studioFloor);

const studioRing = new THREE.Mesh(
  new THREE.RingGeometry(2.95, 3.03, 64),
  new THREE.MeshBasicMaterial({ color: '#2f4054', side: THREE.DoubleSide }),
);
studioRing.rotation.x = -Math.PI / 2;
studioRing.position.y = 0.005;
stationStudioRoot.add(studioRing);

let soloHandle: MEStation3DHandle | null = null;
let layoutHandles: MEStation3DHandle[] = [];
let flowParticles: Array<{ curve: THREE.Curve<THREE.Vector3>; u: number; mesh: THREE.Mesh; speed: number }> = [];

interface MEPreviewWorkpiece {
  mesh: THREE.Group;
  stationIdx: number; // 0..stations.length (stations.length = heading to exit)
  state: 'moving' | 'processing';
  x: number;
  z: number;
  yaw: number;
  dwellTimer: number;
  dwellDuration: number;
  completedOps: Set<string>;
}
interface MEPreviewLineRunner {
  lineId: MELineId;
  entryPos: { x: number; z: number };
  exitPos: { x: number; z: number };
  stations: MEStationDesign[];
  items: MEPreviewWorkpiece[];
}
let previewRunners: MEPreviewLineRunner[] = [];
let selectionRingMesh!: THREE.Mesh;

function buildPlantArchitecturalTwin(): void {
  const slab = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 34),
    new THREE.MeshStandardMaterial({ color: '#161d26', roughness: 0.86, metalness: 0.1 }),
  );
  slab.rotation.x = -Math.PI / 2;
  slab.receiveShadow = true;
  plantLayoutRoot.add(slab);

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

  // Mezzanine Control Room Keep-Out Footprint
  const mezz = new THREE.Mesh(
    new THREE.BoxGeometry(11.4, 2.5, 5.8),
    new THREE.MeshStandardMaterial({
      color: '#223347',
      transparent: true,
      opacity: 0.4,
      roughness: 0.3,
    }),
  );
  mezz.position.set(1.0, 1.25, -13.2);
  plantLayoutRoot.add(mezz);

  // West Raw Block Inbound Dock
  const rawDockPad = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 9.2),
    new THREE.MeshBasicMaterial({ color: '#1b3b2b', transparent: true, opacity: 0.5 }),
  );
  rawDockPad.rotation.x = -Math.PI / 2;
  rawDockPad.position.set(-17.4, 0.015, 11.2);
  plantLayoutRoot.add(rawDockPad);

  // East Outbound Shipping Trailer Bay
  const trailer = new THREE.Mesh(
    new THREE.BoxGeometry(5.0, 1.8, 3.3),
    new THREE.MeshStandardMaterial({ color: '#7a3528', roughness: 0.55 }),
  );
  trailer.position.set(18.8, 0.9, 9.5);
  plantLayoutRoot.add(trailer);

  // Forklift Main Logistics Highway (z = 3.4 .. 7.8)
  const highway = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 4.4),
    new THREE.MeshBasicMaterial({ color: '#3b3119', transparent: true, opacity: 0.38 }),
  );
  highway.rotation.x = -Math.PI / 2;
  highway.position.set(0, 0.012, 5.6);
  plantLayoutRoot.add(highway);

  const lineMat = new THREE.MeshBasicMaterial({ color: '#d99b32' });
  for (const lz of [3.4, 7.8]) {
    const border = new THREE.Mesh(new THREE.PlaneGeometry(34, 0.12), lineMat);
    border.rotation.x = -Math.PI / 2;
    border.position.set(0, 0.018, lz);
    plantLayoutRoot.add(border);
  }

  selectionRingMesh = new THREE.Mesh(
    new THREE.RingGeometry(1.3, 1.55, 32),
    new THREE.MeshBasicMaterial({ color: '#f3c64f', side: THREE.DoubleSide }),
  );
  selectionRingMesh.rotation.x = -Math.PI / 2;
  selectionRingMesh.position.y = 0.07;
  plantLayoutRoot.add(selectionRingMesh);
}
buildPlantArchitecturalTwin();

function makeShopZoneLabel(text: string, borderHex: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 80;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(10, 15, 22, 0.85)';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, c.width - 4, c.height - 4);
  ctx.fillStyle = '#f4f6f8';
  ctx.font = 'bold 28px Noto Sans KR, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width * 0.5, c.height * 0.52);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sp.scale.set(9.2, 1.45, 1);
  return sp;
}

function addZoneRectOverlay(
  parent: THREE.Group,
  rect: { minX: number; maxX: number; minZ: number; maxZ: number },
  colorHex: string,
  borderHex: string,
  label: string,
): void {
  const w = rect.maxX - rect.minX;
  const d = rect.maxZ - rect.minZ;
  const cx = (rect.minX + rect.maxX) * 0.5;
  const cz = (rect.minZ + rect.maxZ) * 0.5;

  const pad = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.24 }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(cx, 0.016, cz);
  parent.add(pad);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.02, d)),
    new THREE.LineBasicMaterial({ color: borderHex }),
  );
  edges.position.set(cx, 0.03, cz);
  parent.add(edges);

  const lbl = makeShopZoneLabel(label, borderHex);
  lbl.position.set(cx, 4.1, cz);
  parent.add(lbl);
}

function rebuildSoloStation3D(): void {
  if (soloHandle) {
    stationStudioRoot.remove(soloHandle.root);
    soloHandle = null;
  }
  const design = stations.find((s) => s.id === selectedStationId) ?? stations[0];
  const precedingOpIds = stations
    .filter((s) => s.lineId === design.lineId && s.lineSeqIndex < design.lineSeqIndex)
    .map((s) => (design.lineId === 'engine_assembly' ? s.id.replace(/^assy_/, '') : s.id));
  soloHandle = buildMEStation3D(design, engineSpec.aspiration, {
    includeDemoWorkpiece: true,
    includePedestal: true,
    enableBeaconLight: true,
    precedingOpIds,
  });
  stationStudioRoot.add(soloHandle.root);
}

function updatePreviewWorkpieceMesh(lineId: MELineId, item: MEPreviewWorkpiece): void {
  if (lineId === 'block_machining') {
    buildProgressiveBlockVisual(item.mesh, item.completedOps);
  } else if (lineId === 'head_machining') {
    buildProgressiveHeadVisual(item.mesh, item.completedOps);
  } else {
    const eolPassed = item.completedOps.has('eol_test');
    buildProgressiveEngineAssemblyVisual(item.mesh, item.completedOps, eolPassed, engineSpec.aspiration);
  }
}

function addFlowLink(
  pA: { x: number; z: number },
  pB: { x: number; z: number },
  colorHex: string,
  radius: number,
  speed: number,
  spawnOrb = false,
): void {
  const vA = new THREE.Vector3(pA.x, 0.36, pA.z);
  const vB = new THREE.Vector3(pB.x, 0.36, pB.z);
  const curve = new THREE.LineCurve3(vA, vB);
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 6, radius, 6, false),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.7 }),
  );
  plantDynamicGroup.add(tube);

  if (spawnOrb) {
    const orb = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.24, 0.34),
      new THREE.MeshBasicMaterial({ color: '#f3c64f' }),
    );
    plantDynamicGroup.add(orb);
    flowParticles.push({ curve, u: Math.random(), mesh: orb, speed });
  }
}

function rebuildFullPlantLayout3D(): void {
  while (plantDynamicGroup.children.length > 0) {
    plantDynamicGroup.remove(plantDynamicGroup.children[0]);
  }
  layoutHandles = [];
  flowParticles = [];
  previewRunners = [];

  // 1) Wet Machining Zone & Clean Assembly Zone Floor Overlays
  addZoneRectOverlay(
    plantDynamicGroup,
    anchors.machiningZoneRect,
    '#1b4670',
    '#4ea8de',
    '습식 가공동 (가공A 블록 · 가공B 헤드)',
  );
  addZoneRectOverlay(
    plantDynamicGroup,
    anchors.assemblyZoneRect,
    '#164d36',
    '#58c47c',
    '청정 조립동 (조립C I4 엔진 · EOL)',
  );

  // 2) Clean-Room Glass Partition Wall(s)
  const mullionMat = new THREE.MeshStandardMaterial({
    color: '#2e3c4f',
    metalness: 0.7,
    roughness: 0.35,
  });
  const glassWallMat = new THREE.MeshStandardMaterial({
    color: '#88d4ff',
    transparent: true,
    opacity: 0.24,
    roughness: 0.1,
    metalness: 0.2,
    side: THREE.DoubleSide,
  });
  for (const pw of anchors.partitionWalls) {
    const dx = pw.x2 - pw.x1;
    const dz = pw.z2 - pw.z1;
    const len = Math.hypot(dx, dz);
    const midX = (pw.x1 + pw.x2) * 0.5;
    const midZ = (pw.z1 + pw.z2) * 0.5;
    const yaw = Math.atan2(dx, dz);

    const wallGrp = new THREE.Group();
    wallGrp.position.set(midX, 0, midZ);
    wallGrp.rotation.y = yaw;

    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.0, len), glassWallMat);
    glass.position.y = 1.5;
    wallGrp.add(glass);

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, len), mullionMat);
    topRail.position.y = 3.05;
    wallGrp.add(topRail);

    const postCount = Math.max(2, Math.floor(len / 3.5) + 1);
    for (let i = 0; i < postCount; i++) {
      const t = i / (postCount - 1) - 0.5;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.1, 0.22), mullionMat);
      post.position.set(0, 1.55, t * len);
      wallGrp.add(post);
    }
    plantDynamicGroup.add(wallGrp);
  }

  // 3) Dedicated Line Anchors: Block Hopper, Head Loader, Parts Washers, Staging Pad
  const makeAnchorBox = (
    pos: { x: number; z: number },
    size: [number, number, number],
    hex: string,
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...size),
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.45, metalness: 0.52 }),
    );
    mesh.position.set(pos.x, size[1] * 0.5, pos.z);
    mesh.castShadow = true;
    plantDynamicGroup.add(mesh);
  };
  makeAnchorBox(anchors.blockHopperPos, [1.5, 1.5, 1.5], '#2f6a96');
  makeAnchorBox(anchors.blockWasherPos, [1.35, 1.75, 1.45], '#39a3b8');
  makeAnchorBox(anchors.headLoaderPos, [1.3, 1.35, 1.3], '#5c4b9e');
  makeAnchorBox(anchors.headWasherPos, [1.25, 1.65, 1.35], '#7a63cc');
  makeAnchorBox(anchors.stagingPos, [2.6, 0.14, 2.6], '#7a5a1e');

  // 4) ALL 21 PE-Distributed Custom ME Stations (NO static demo workpiece — real indexing pieces enter!)
  for (const s of stations) {
    const h = buildMEStation3D(s, engineSpec.aspiration, {
      includeDemoWorkpiece: false,
      includePedestal: false,
      enableBeaconLight: false,
    });
    h.root.position.set(s.x, 0, s.z);
    h.root.rotation.y = s.rotationY;
    h.root.userData.stationId = s.id;
    plantDynamicGroup.add(h.root);
    layoutHandles.push(h);
  }

  // 5) 3 Separate Color-Coded Conveyor Tracks + Amber AGV Shuttle Pods
  const { blockList, headList, assyList } = splitStationsByLine(stations);

  if (blockList.length > 0) {
    addFlowLink(anchors.blockHopperPos, blockList[0], '#4ea8de', 0.065, 0.55);
    for (let i = 0; i < blockList.length - 1; i++) {
      addFlowLink(blockList[i], blockList[i + 1], '#4ea8de', 0.065, 0.55);
    }
    addFlowLink(blockList[blockList.length - 1], anchors.blockWasherPos, '#4ea8de', 0.065, 0.55);
  }

  if (headList.length > 0) {
    addFlowLink(anchors.headLoaderPos, headList[0], '#9b85f5', 0.06, 0.55);
    for (let i = 0; i < headList.length - 1; i++) {
      addFlowLink(headList[i], headList[i + 1], '#9b85f5', 0.06, 0.55);
    }
    addFlowLink(headList[headList.length - 1], anchors.headWasherPos, '#9b85f5', 0.06, 0.55);
  }

  if (assyList.length > 0) {
    addFlowLink(anchors.blockWasherPos, assyList[0], '#f3c64f', 0.04, 0.2, true);
    const headMarriage = assyList.find((s) => s.id === 'assy_head') ?? assyList[0];
    addFlowLink(anchors.headWasherPos, headMarriage, '#f3c64f', 0.04, 0.2, true);

    for (let i = 0; i < assyList.length - 1; i++) {
      addFlowLink(assyList[i], assyList[i + 1], '#58c47c', 0.065, 0.5);
    }
    addFlowLink(assyList[assyList.length - 1], anchors.stagingPos, '#e5a93c', 0.065, 0.5);
  }

  // 6) Seed Real Stop-and-Process Indexing Workpieces on All 3 Separated Lines!
  const seedLineRunner = (
    lineId: MELineId,
    entryPos: { x: number; z: number },
    exitPos: { x: number; z: number },
    list: MEStationDesign[],
    seedIndices: number[],
  ) => {
    if (list.length === 0) return;
    const runner: MEPreviewLineRunner = { lineId, entryPos, exitPos, stations: list, items: [] };
    for (const sIdx of seedIndices) {
      const clampedIdx = Math.min(sIdx, list.length - 1);
      const st = list[clampedIdx];
      const completedOps = new Set<string>();
      for (let k = 0; k < clampedIdx; k++) {
        const key = lineId === 'engine_assembly' ? list[k].id.replace(/^assy_/, '') : list[k].id;
        completedOps.add(key);
      }
      const mesh = new THREE.Group();
      mesh.scale.setScalar(0.84);
      const item: MEPreviewWorkpiece = {
        mesh,
        stationIdx: clampedIdx,
        state: 'processing',
        x: st.x,
        z: st.z,
        yaw: st.rotationY,
        dwellTimer: Math.random() * 0.6,
        dwellDuration: 1.5,
        completedOps,
      };
      updatePreviewWorkpieceMesh(lineId, item);
      mesh.position.set(st.x, 0.8, st.z);
      mesh.rotation.y = st.rotationY;
      plantDynamicGroup.add(mesh);
      runner.items.push(item);
    }
    previewRunners.push(runner);
  };

  seedLineRunner('block_machining', anchors.blockHopperPos, anchors.blockWasherPos, blockList, [0, 2, 4]);
  seedLineRunner('head_machining', anchors.headLoaderPos, anchors.headWasherPos, headList, [0, 2, 4]);
  seedLineRunner('engine_assembly', anchors.assemblyEntryPos, anchors.stagingPos, assyList, [0, 3, 6, 8]);

  syncSelectionRing();
}

function syncSelectionRing(): void {
  const sel = stations.find((s) => s.id === selectedStationId);
  if (sel && selectionRingMesh) {
    selectionRingMesh.position.set(sel.x, 0.07, sel.z);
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
      iso: { p: [3.8, 2.9, 4.1], l: [0, 1.15, 0] },
      top: { p: [0.05, 6.4, 0.3], l: [0, 0.85, 0] },
      front: { p: [0, 1.65, 4.4], l: [0, 1.15, 0] },
      east: { p: [4.6, 2.0, 0], l: [0, 1.15, 0] },
    };
    const c = map[preset] ?? map.iso;
    camGoalPos = new THREE.Vector3(...c.p);
    camGoalLook = new THREE.Vector3(...c.l);
  } else {
    const map: Record<string, { p: [number, number, number]; l: [number, number, number] }> = {
      iso: { p: [0, 26, 28], l: [0, 0, 1.5] },
      top: { p: [0, 42, 0.5], l: [0, 0, 0] },
      front: { p: [0, 9.5, 22], l: [0, 1.0, 1.5] },
      east: { p: [25, 16, 14], l: [0, 0.8, 1.0] },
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
if (savedME && savedME.stations.length === stations.length) {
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
  const design = stations.find((s) => s.id === selectedStationId) ?? stations[0];
  const m = computeStationMetrics(design);
  const layoutEval = evaluateLayout(stations, activeTopology, anchors, optGoal);

  const kickerEl = document.getElementById('vp-callout-kicker')!;
  const titleEl = document.getElementById('vp-callout-title')!;
  const subEl = document.getElementById('vp-callout-sub')!;

  if (vpMode === 'station') {
    const lineTag = ME_LINE_LABELS[design.lineId];
    kickerEl.textContent = `${design.opCode} (${design.sourcePeCode}) // ${lineTag}`;
    titleEl.textContent = m.equipmentTitle;
    subEl.textContent = `${design.name} · 면적 ${m.widthM}×${m.depthM}m · CT ${m.cycleTimeSec}s · $${m.capexKUsd}k`;
  } else {
    const { blockList, headList, assyList } = splitStationsByLine(stations);
    kickerEl.textContent = `3-LINE SEPARATED PLANT // SLP ${layoutEval.totalScore}점 (총 ${stations.length}공정)`;
    titleEl.textContent = layoutEval.topologyNameKo;
    subEl.textContent = `블록 ${blockList.length} · 헤드 ${headList.length} · 조립+EOL ${assyList.length} · 반송 ${layoutEval.materialFlowMeters}m · ${layoutEval.estimatedJph} JPH`;
  }

  if (layoutEval.clearanceConflicts.length > 0 && vpMode === 'layout') {
    showToast(layoutEval.clearanceConflicts[0], false);
  } else if (vpMode === 'layout') {
    showToast(
      `습식 가공동 ↔ 청정 조립동 완전 분리 · 안전 간섭 0건 (${stations.length}공정)`,
      true,
    );
  } else {
    showToast(null);
  }
}

function renderEquipmentTab(): void {
  const { blockList, headList, assyList } = splitStationsByLine(stations);
  document.getElementById('pe-sync-summary')!.textContent =
    `선행생기 연동: 블록 ${blockList.length} · 헤드 ${headList.length} · 조립+EOL ${assyList.length} (총 ${stations.length})`;
  document.getElementById('cnt-line-block')!.textContent = `(${blockList.length})`;
  document.getElementById('cnt-line-head')!.textContent = `(${headList.length})`;
  document.getElementById('cnt-line-assy')!.textContent = `(${assyList.length})`;

  document.querySelectorAll<HTMLButtonElement>('#line-filter-bar .line-pill').forEach((b) => {
    b.classList.toggle('active', b.dataset.line === activeLineFilter);
  });

  const filtered =
    activeLineFilter === 'block_machining'
      ? blockList
      : activeLineFilter === 'head_machining'
        ? headList
        : assyList;

  const gridEl = document.getElementById('station-selector-grid')!;
  gridEl.innerHTML = '';

  for (const st of filtered) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `st-chip ${st.id === selectedStationId ? 'active' : ''}`;
    btn.innerHTML = `
      <div class="st-chip__top">
        <span>${st.opCode} · ${st.sourcePeCode}</span>
        <span class="st-chip__badge" data-g="${st.grade}">${gradeNamesKo[st.grade]}</span>
      </div>
      <div class="st-chip__name">${st.shortName}</div>
    `;
    btn.addEventListener('click', () => {
      selectedStationId = st.id;
      rebuildSoloStation3D();
      syncSelectionRing();
      renderAllUI();
    });
    gridEl.appendChild(btn);
  }

  const design = stations.find((s) => s.id === selectedStationId) ?? stations[0];
  const m = computeStationMetrics(design);

  document.getElementById('equip-station-ct')!.textContent = `${design.opCode} · CT ${m.cycleTimeSec}s`;
  document.getElementById('pe-source-desc')!.textContent = `${design.name} — ${design.peSourceSummary}`;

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
  const currentEval = evaluateLayout(stations, activeTopology, anchors, optGoal);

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
        <div class="topo-card__sub">${rankTag} · 반송 ${cand.score.materialFlowMeters}m · 작업자동선 ${cand.score.operatorWalkMeters}m · 간섭 ${cand.score.clearanceConflicts.length}건</div>
      </div>
      <div class="topo-card__score">${cand.score.totalScore}점</div>
    `;
    btn.addEventListener('click', () => {
      activeTopology = cand.topology;
      stations = cand.stations.map((s) => ({ ...s }));
      anchors = structuredClone(cand.anchors);
      rebuildFullPlantLayout3D();
      if (vpMode !== 'layout') setViewportMode('layout');
      renderAllUI();
    });
    listEl.appendChild(btn);
  });

  document.getElementById('topo-reason-box')!.textContent = currentEval.recommendationReasonKo;

  const sel = stations.find((s) => s.id === selectedStationId) ?? stations[0];
  document.getElementById('nudge-target-label')!.textContent = sel.opCode;
  const deg = Math.round((sel.rotationY * 180) / Math.PI);
  const conflictTxt =
    currentEval.clearanceConflicts.length === 0
      ? '안전·구역 간섭 없음 (PASS)'
      : currentEval.clearanceConflicts[0];
  document.getElementById('station-coord-readout')!.textContent =
    `좌표 X: ${sel.x.toFixed(1)}m, Z: ${sel.z.toFixed(1)}m · 회전 ${deg}° · ${conflictTxt}`;
}

function renderDeployTab(): void {
  const ev = evaluateLayout(stations, activeTopology, anchors, optGoal);
  const { blockList, headList, assyList } = splitStationsByLine(stations);

  document.getElementById('bp-topo-tag')!.textContent = TOPOLOGY_SHORT_TAGS[activeTopology];
  document.getElementById('sum-flow-m')!.textContent = `${ev.materialFlowMeters} m`;
  document.getElementById('sum-walk-m')!.textContent = `${ev.operatorWalkMeters} m`;
  document.getElementById('sum-capex')!.textContent = `$${ev.totalCapexKUsd.toLocaleString()}k`;
  document.getElementById('sum-operators')!.textContent =
    `${ev.totalOperators}명 (가공 ${ev.machiningOperators} / 조립 ${ev.assemblyOperators})`;
  document.getElementById('sum-jph')!.textContent =
    `${ev.bottleneckSec.toFixed(1)}s · ${ev.estimatedJph} 대/h`;
  document.getElementById('sum-util')!.textContent = `${ev.floorUtilizationPct}%`;

  const equipEl = document.getElementById('dchk-equip')!;
  equipEl.textContent =
    `✓ 선행생기 분배 전공정 반영 완료 (블록 ${blockList.length} · 헤드 ${headList.length} · 조립+EOL ${assyList.length})`;

  const sepEl = document.getElementById('dchk-sep')!;
  sepEl.className = ev.isWetCleanSeparated ? 'chk-ok' : 'chk-err';
  sepEl.textContent = ev.isWetCleanSeparated
    ? '✓ 습식 가공동(A·B) ↔ 청정 조립동(C) 격벽·세척기 분리 적합'
    : '✕ 습식 가공 ↔ 청정 조립 구역 혼재 감지 (위치 조정 필요)';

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

  render2DBlueprint();
}

function render2DBlueprint(): void {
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

  // Hall outer boundary
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(10, 8, w - 20, h - 16);

  // Separated Shop Floor Zone Rects
  const mRect = anchors.machiningZoneRect;
  ctx.fillStyle = 'rgba(78, 168, 222, 0.16)';
  ctx.strokeStyle = 'rgba(78, 168, 222, 0.55)';
  ctx.fillRect(toX(mRect.minX), toY(mRect.minZ), (mRect.maxX - mRect.minX) * scX, (mRect.maxZ - mRect.minZ) * scY);
  ctx.strokeRect(toX(mRect.minX), toY(mRect.minZ), (mRect.maxX - mRect.minX) * scX, (mRect.maxZ - mRect.minZ) * scY);

  const aRect = anchors.assemblyZoneRect;
  ctx.fillStyle = 'rgba(88, 196, 124, 0.16)';
  ctx.strokeStyle = 'rgba(88, 196, 124, 0.55)';
  ctx.fillRect(toX(aRect.minX), toY(aRect.minZ), (aRect.maxX - aRect.minX) * scX, (aRect.maxZ - aRect.minZ) * scY);
  ctx.strokeRect(toX(aRect.minX), toY(aRect.minZ), (aRect.maxX - aRect.minX) * scX, (aRect.maxZ - aRect.minZ) * scY);

  // Mezzanine Control Room
  ctx.fillStyle = 'rgba(89, 169, 212, 0.14)';
  ctx.fillRect(toX(-4.6), toY(-16.2), 11.2 * scX, 6.0 * scY);
  ctx.fillStyle = '#7fbce0';
  ctx.font = '8px Noto Sans KR, sans-serif';
  ctx.fillText('2F 관제실', toX(-1.4), toY(-12.6));

  // Forklift Highway
  ctx.fillStyle = 'rgba(229, 169, 60, 0.12)';
  ctx.fillRect(toX(-13), toY(3.4), 26 * scX, 4.4 * scY);

  // Partition Walls
  ctx.strokeStyle = '#9ce6ff';
  ctx.lineWidth = 2.6;
  for (const pw of anchors.partitionWalls) {
    ctx.beginPath();
    ctx.moveTo(toX(pw.x1), toY(pw.z1));
    ctx.lineTo(toX(pw.x2), toY(pw.z2));
    ctx.stroke();
  }

  // Separate Line Flow Polylines
  const { blockList, headList, assyList } = splitStationsByLine(stations);
  const drawPoly = (pts: Array<{ x: number; z: number }>, color: string, width: number, dashed = false) => {
    if (pts.length < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (dashed) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(toX(p.x), toY(p.z));
      else ctx.lineTo(toX(p.x), toY(p.z));
    });
    ctx.stroke();
    ctx.restore();
  };

  drawPoly([anchors.blockHopperPos, ...blockList, anchors.blockWasherPos], '#4ea8de', 1.8);
  drawPoly([anchors.headLoaderPos, ...headList, anchors.headWasherPos], '#9b85f5', 1.8);
  if (assyList.length > 0) {
    drawPoly([anchors.blockWasherPos, assyList[0]], '#f3c64f', 1.2, true);
    const headMarriage = assyList.find((s) => s.id === 'assy_head') ?? assyList[0];
    drawPoly([anchors.headWasherPos, headMarriage], '#f3c64f', 1.2, true);
    drawPoly([...assyList, anchors.stagingPos], '#58c47c', 1.8);
  }

  // Stations
  for (const s of stations) {
    const m = computeStationMetrics(s);
    const sx = toX(s.x);
    const sy = toY(s.z);
    const rw = Math.max(13, m.widthM * scX);
    const rh = Math.max(10, m.depthM * scY);

    ctx.fillStyle =
      s.lineId === 'block_machining'
        ? '#24587a'
        : s.lineId === 'head_machining'
          ? '#4b3b82'
          : s.id === 'assy_eol_test'
            ? '#7d5b1e'
            : '#1f613b';
    ctx.strokeStyle = s.id === selectedStationId ? '#ffffff' : 'rgba(255,255,255,0.4)';
    ctx.lineWidth = s.id === selectedStationId ? 1.8 : 0.8;
    ctx.fillRect(sx - rw * 0.5, sy - rh * 0.5, rw, rh);
    ctx.strokeRect(sx - rw * 0.5, sy - rh * 0.5, rw, rh);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 7.2px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(getStationCompactCode(s), sx, sy + 2.5);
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

// Re-sync from latest PE Process Plan
document.getElementById('btn-resync-pe')?.addEventListener('click', () => {
  pePlan = loadApprovedPEPlan();
  refreshUpstreamHeader();
  stations = buildMEStationsFromPEPlan(pePlan, stations);
  const placed = applyTopologyCoordinates(stations, activeTopology);
  stations = placed.stations;
  anchors = placed.anchors;
  if (!stations.some((s) => s.id === selectedStationId)) {
    selectedStationId = stations[0].id;
  }
  rebuildSoloStation3D();
  rebuildFullPlantLayout3D();
  renderAllUI();
  showToast('선행생기(pe.html) 최신 분배 공정 순서를 현업생기에 반영했습니다.', true);
});

// 3-Line Filter Tabs
document.querySelectorAll<HTMLButtonElement>('#line-filter-bar .line-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeLineFilter = btn.dataset.line as MELineId;
    const firstInLine = stations
      .filter((s) => s.lineId === activeLineFilter)
      .sort((a, b) => a.lineSeqIndex - b.lineSeqIndex)[0];
    if (firstInLine) {
      selectedStationId = firstInLine.id;
      rebuildSoloStation3D();
      syncSelectionRing();
    }
    renderAllUI();
  });
});

// Per-Line Batch Grade Buttons
document.querySelectorAll<HTMLButtonElement>('[data-batch-grade]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const grade = btn.dataset.batchGrade as AutomationGrade;
    stations
      .filter((s) => s.lineId === activeLineFilter)
      .forEach((st) => {
        st.grade = grade;
        if (grade === 'manual') {
          st.safety = 'ergo_mat_andon';
          st.feeding = 'agv_kitting';
          st.pokayoke = 'barcode_sensor';
        } else if (grade === 'semi_auto') {
          st.safety = 'ergo_mat_andon';
          st.feeding = 'transfer_conveyor';
          st.pokayoke = 'barcode_sensor';
        } else {
          st.safety = st.id === 'assy_eol_test' ? 'light_curtain' : 'safety_fence';
          st.feeding = 'transfer_conveyor';
          st.fixture = 'hydraulic_auto';
          st.pokayoke = 'vision_servo';
        }
      });
    const placed = applyTopologyCoordinates(stations, activeTopology);
    stations = placed.stations;
    anchors = placed.anchors;
    rebuildSoloStation3D();
    rebuildFullPlantLayout3D();
    renderAllUI();
  });
});

// Whole-Line Quick Presets
function applyLinePreset(mode: 'hybrid' | 'fullauto' | 'manual'): void {
  document.querySelectorAll('#preset-hybrid, #preset-fullauto, #preset-manual').forEach((b) =>
    b.classList.remove('active'),
  );
  document.getElementById(`preset-${mode}`)?.classList.add('active');

  if (mode === 'hybrid') {
    stations = buildMEStationsFromPEPlan(pePlan);
  } else {
    stations.forEach((st) => {
      if (mode === 'fullauto') {
        st.grade = 'full_auto';
        st.fixture = 'hydraulic_auto';
        st.feeding = 'transfer_conveyor';
        st.pokayoke = 'vision_servo';
        st.safety = st.id === 'assy_eol_test' ? 'light_curtain' : 'safety_fence';
      } else {
        st.grade = st.lineId === 'block_machining' && st.lineSeqIndex === 0 ? 'semi_auto' : 'manual';
        st.fixture = st.lineId === 'engine_assembly' ? 'rollover_stand' : 'manual_toggle';
        st.feeding = 'agv_kitting';
        st.pokayoke = 'manual_gauge';
        st.safety = 'ergo_mat_andon';
      }
    });
  }

  const placed = applyTopologyCoordinates(stations, activeTopology);
  stations = placed.stations;
  anchors = placed.anchors;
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
    if (grade === 'manual') {
      st.safety = 'ergo_mat_andon';
      st.feeding = 'agv_kitting';
      if (st.lineId === 'engine_assembly') st.fixture = 'rollover_stand';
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

// Auto-Generate Optimal 3-Line Separated Layout
function runAutoOptimalLayout(): void {
  rankedCandidates = generateOptimalFactoryLayouts(stations, optGoal);
  const best = rankedCandidates[0];
  activeTopology = best.topology;
  stations = best.stations.map((s) => ({ ...s }));
  anchors = structuredClone(best.anchors);

  rebuildFullPlantLayout3D();
  setViewportMode('layout');

  activeTab = 'layout';
  document.querySelectorAll('.me-tab').forEach((b) => {
    b.classList.toggle('active', (b as HTMLElement).dataset.tab === 'layout');
  });
  document.getElementById('me-panel-equip')!.classList.add('hidden');
  document.getElementById('me-panel-layout')!.classList.remove('hidden');
  document.getElementById('me-panel-deploy')!.classList.add('hidden');

  renderAllUI();
  showToast(
    `최적 분리 레이아웃 생성: ${TOPOLOGY_LABELS[best.topology]} (SLP ${best.score.totalScore}점)`,
    true,
  );
}

document.getElementById('btn-quick-auto-layout')?.addEventListener('click', runAutoOptimalLayout);
document.getElementById('btn-run-slp-optimizer')?.addEventListener('click', runAutoOptimalLayout);

(document.getElementById('sel-opt-goal') as HTMLSelectElement).addEventListener('change', (e) => {
  optGoal = (e.currentTarget as HTMLSelectElement).value as OptimizationGoal;
  renderAllUI();
});

// Rotate & Nudge Selected Station
document.getElementById('btn-rot-station')?.addEventListener('click', () => {
  const st = stations.find((s) => s.id === selectedStationId)!;
  st.rotationY = (st.rotationY + Math.PI * 0.5) % (Math.PI * 2);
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

// 3D Raycast Station Picking (syncs line filter tab automatically!)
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
        const picked = stations.find((s) => s.id === cur!.userData.stationId);
        if (picked) {
          selectedStationId = picked.id;
          activeLineFilter = picked.lineId;
          rebuildSoloStation3D();
          syncSelectionRing();
          renderAllUI();
        }
        return;
      }
      cur = cur.parent;
    }
  }
});

// Final Deployment to PLANT 04 (Schema v2)
document.getElementById('btn-deploy-to-plant04')?.addEventListener('click', () => {
  const ev = evaluateLayout(stations, activeTopology, anchors, optGoal);
  if (ev.clearanceConflicts.length > 0) return;

  const { blockList, headList, assyList } = splitStationsByLine(stations);
  const tag = TOPOLOGY_SHORT_TAGS[activeTopology].replace('-', '');
  const layoutCode = `ME-${tag}-${ev.totalScore}`;

  const payload: ApprovedMELayoutPlan = {
    schemaVersion: ME_LAYOUT_SCHEMA_VERSION,
    approvedAt: new Date().toISOString(),
    layoutCode,
    sourcePePlanCode: pePlan?.planCode ?? 'PE-STD-20OP',
    topology: activeTopology,
    topologyNameKo: ev.topologyNameKo,
    anchors: structuredClone(anchors),
    lineCounts: {
      block: blockList.length,
      head: headList.length,
      assembly: assyList.length,
    },
    stations: stations.map((s) => ({ ...s })),
    metrics: ev,
  };
  localStorage.setItem(ME_LAYOUT_STORAGE_KEY, JSON.stringify(payload));

  badgeEl.textContent = `현장 배치됨 (${layoutCode})`;
  badgeEl.className = 'me-badge me-badge--approved';

  document.getElementById('mod-layout-code')!.textContent = layoutCode;
  document.getElementById('mod-topo-name')!.textContent = ev.topologyNameKo;
  document.getElementById('mod-equip-mix')!.textContent =
    `블록 ${blockList.length} · 헤드 ${headList.length} · 조립 ${assyList.length} (가공 ${ev.machiningOperators} / 조립 ${ev.assemblyOperators}명)`;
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
    const cycleU = (elapsed * 0.35) % 1;
    animateMEStation3D(soloHandle, dt, elapsed, true, false, cycleU);
  } else if (vpMode === 'layout') {
    const workingMap = new Map<string, number>();

    for (const runner of previewRunners) {
      const n = runner.stations.length;
      if (n === 0) continue;

      for (const item of runner.items) {
        if (item.state === 'processing') {
          const st = runner.stations[item.stationIdx];
          if (!st) {
            item.state = 'moving';
            continue;
          }
          item.dwellTimer += dt;
          const u = Math.min(1, item.dwellTimer / item.dwellDuration);
          workingMap.set(st.id, u);
          item.x = st.x;
          item.z = st.z;
          item.yaw = st.rotationY;

          if (item.dwellTimer >= item.dwellDuration) {
            const key =
              runner.lineId === 'engine_assembly' ? st.id.replace(/^assy_/, '') : st.id;
            item.completedOps.add(key);
            updatePreviewWorkpieceMesh(runner.lineId, item);
            item.stationIdx += 1;
            item.dwellTimer = 0;
            item.state = 'moving';
          }
        } else {
          // Determine target station or exit anchor
          const isExiting = item.stationIdx >= n;
          const target = isExiting ? runner.exitPos : runner.stations[item.stationIdx];
          // Wait if another workpiece currently occupies target station
          const targetOccupied =
            !isExiting &&
            runner.items.some(
              (other) => other !== item && other.stationIdx === item.stationIdx,
            );
          if (!targetOccupied) {
            const dx = target.x - item.x;
            const dz = target.z - item.z;
            const dist = Math.hypot(dx, dz);
            const moveStep = dt * 3.1;
            if (dist <= moveStep) {
              item.x = target.x;
              item.z = target.z;
              if (isExiting) {
                // Loop back to entry as fresh raw part!
                item.completedOps.clear();
                updatePreviewWorkpieceMesh(runner.lineId, item);
                item.x = runner.entryPos.x;
                item.z = runner.entryPos.z;
                item.stationIdx = 0;
                item.state = 'moving';
              } else {
                const st = runner.stations[item.stationIdx];
                item.yaw = st.rotationY;
                item.state = 'processing';
                item.dwellTimer = 0;
              }
            } else {
              item.x += (dx / dist) * moveStep;
              item.z += (dz / dist) * moveStep;
              item.yaw = -Math.atan2(dz, dx);
            }
          }
        }

        item.mesh.position.set(item.x, 0.8, item.z);
        item.mesh.rotation.y = item.yaw;
      }
    }

    for (const h of layoutHandles) {
      const prog = workingMap.get(h.id);
      if (prog !== undefined) {
        animateMEStation3D(h, dt, elapsed, true, false, prog);
      } else {
        animateMEStation3D(h, dt, elapsed, false, false, -1);
      }
    }
    for (const fp of flowParticles) {
      fp.u = (fp.u + dt * fp.speed) % 1;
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
