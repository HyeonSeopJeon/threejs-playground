import * as THREE from 'three';
import { IndustrialSoundEngine } from '../audio/sound';
import { ActivePlantEngineSpec, loadActiveEngineSpec } from '../engine/i4SpecStore';
import { splitStationsByLine } from '../me/meLayoutEngine';
import {
  ApprovedMELayoutPlan,
  computeStationMetrics,
  loadApprovedMELayout,
  MEStationDesign,
} from '../me/meTypes';
import { ApprovedPEProcessPlan, loadApprovedPEPlan } from '../pe/peTypes';
import {
  CargoPallet,
  MachineState,
  MissionPhaseId,
  PalletKind,
  WaypointInfo,
  WorkpieceItem,
} from '../types';
import { FactoryWorld } from '../world/factory';
import { IndustrialParticles } from '../world/particles';

export interface SimulationEvents {
  onRevenueEarned: (delta: number) => void;
  onCameraShake: (intensity: number) => void;
  onMissionChanged: (tag: string, subtitleHtml: string) => void;
  onShiftCompleted: (stats: {
    revenue: number;
    elapsedSeconds: number;
    repairs: number;
    integrity: number;
  }) => void;
}

interface PolylineParam {
  nodes: Array<{ x: number; z: number }>;
  cumLengths: number[];
  totalLength: number;
}

interface StationMark {
  id: string;
  u: number;
  dwellDuration: number;
  x: number;
  z: number;
  rotationY: number;
}

interface IndexingTrackItem {
  id: number;
  progress: number;
  stationIdx: number; // 0..marks.length (marks.length = exiting)
  state: 'moving' | 'processing';
  dwellTimer: number;
  completedOps: Set<string>;
  mesh: THREE.Group;
}

interface IndexingAssemblyItem extends WorkpieceItem {
  stationIdx: number;
  state: 'moving' | 'processing';
  dwellTimer: number;
  completedOps: Set<string>;
}

function buildPolyline(points: Array<{ x: number; z: number }>): PolylineParam {
  const nodes = points.map((p) => ({ ...p }));
  const cumLengths = [0];
  let acc = 0;
  for (let i = 1; i < nodes.length; i++) {
    acc += Math.hypot(nodes[i].x - nodes[i - 1].x, nodes[i].z - nodes[i - 1].z);
    cumLengths.push(acc);
  }
  return { nodes, cumLengths, totalLength: Math.max(1, acc) };
}

function samplePolyline(
  line: PolylineParam,
  u0to1: number,
): { x: number; z: number; yaw: number } {
  if (line.nodes.length < 2) {
    return { x: 0, z: 0, yaw: 0 };
  }
  const target = THREE.MathUtils.clamp(u0to1, 0, 1) * line.totalLength;
  let seg = 0;
  while (seg < line.cumLengths.length - 2 && line.cumLengths[seg + 1] < target) {
    seg++;
  }
  const d0 = line.cumLengths[seg];
  const d1 = line.cumLengths[seg + 1];
  const u = d1 > d0 ? (target - d0) / (d1 - d0) : 0;
  const a = line.nodes[seg];
  const b = line.nodes[seg + 1];
  return {
    x: THREE.MathUtils.lerp(a.x, b.x, u),
    z: THREE.MathUtils.lerp(a.z, b.z, u),
    yaw: -Math.atan2(b.z - a.z, b.x - a.x),
  };
}

function progressNearPoint(line: PolylineParam, target: { x: number; z: number }): number {
  let bestIdx = 0;
  let bestD = Infinity;
  for (let i = 0; i < line.nodes.length; i++) {
    const d = Math.hypot(line.nodes[i].x - target.x, line.nodes[i].z - target.z);
    if (d < bestD) {
      bestD = d;
      bestIdx = i;
    }
  }
  return THREE.MathUtils.clamp(line.cumLengths[bestIdx] / line.totalLength, 0.01, 0.97);
}

export class FactorySimulation {
  public activeSpec: ActivePlantEngineSpec = loadActiveEngineSpec();
  public activePEPlan: ApprovedPEProcessPlan | null = loadApprovedPEPlan();
  public activeMELayout: ApprovedMELayoutPlan | null = loadApprovedMELayout();
  public placedStations: MEStationDesign[] = [];

  public linePowered = false;
  public lineSpeed = 1.0;
  public hopperCount = 2;
  public machinedBlockBuffer = 2;
  public machinedHeadBuffer = 2;
  public revenue = 0;
  public shippedCount = 0;
  public quotaTarget = 3;
  public elapsedSeconds = 0;
  public repairsCompleted = 0;
  public guidedMode = true;
  public phase: MissionPhaseId = 'boot_line';

  public keyCncStationId = 'blk_cyl_hone';
  public keyAssemblyStationId = 'assy_head';

  public readonly machines: MachineState[] = [
    {
      id: 'cnc',
      name: '가공A 실린더 블록 가공 공정',
      shortName: '가공A 블록가공',
      position: new THREE.Vector3(-8.4, 0, -1.8),
      interactPos: new THREE.Vector3(-8.4, 0, 0),
      temp: 38,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
    {
      id: 'assembly',
      name: '조립C 16V 헤드 합체 공정',
      shortName: '조립C 헤드합체',
      position: new THREE.Vector3(2.8, 0, 10.2),
      interactPos: new THREE.Vector3(2.8, 0, 12.0),
      temp: 34,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
    {
      id: 'dressup',
      name: '조립C 터보·의장 조립 공정',
      shortName: '조립C 의장조립',
      position: new THREE.Vector3(6.4, 0, 14.3),
      interactPos: new THREE.Vector3(6.4, 0, 12.5),
      temp: 31,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
    {
      id: 'eol',
      name: '조립C EOL 콜드테스트',
      shortName: '조립C EOL검사',
      position: new THREE.Vector3(9.4, 0, 14.3),
      interactPos: new THREE.Vector3(9.4, 0, 12.5),
      temp: 29,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
  ];

  public blockWorkpieces: IndexingTrackItem[] = [];
  public headWorkpieces: IndexingTrackItem[] = [];
  public workpieces: IndexingAssemblyItem[] = [];
  public pallets: CargoPallet[] = [];

  private blockLineParam: PolylineParam = buildPolyline([]);
  private headLineParam: PolylineParam = buildPolyline([]);
  private assyLineParam: PolylineParam = buildPolyline([]);

  private blockStationMarks: StationMark[] = [];
  private headStationMarks: StationMark[] = [];
  private assyStationMarks: StationMark[] = [];

  private nextWorkpieceId = 1;
  private nextPalletId = 1;
  private blockSpawnTimer = 0.5;
  private headSpawnTimer = 0.8;
  private assySpawnTimer = 1.0;
  private sparkAccum = 0;
  private steamAccum = 0;
  private randomFaultCooldown = 30;
  private shiftCompletionShown = false;

  constructor(
    private world: FactoryWorld,
    private particles: IndustrialParticles,
    private sound: IndustrialSoundEngine,
    private events: SimulationEvents,
  ) {}

  public reloadCertifiedSpec(): ActivePlantEngineSpec {
    this.activeSpec = loadActiveEngineSpec();
    this.activePEPlan = loadApprovedPEPlan();
    this.activeMELayout = loadApprovedMELayout();
    return this.activeSpec;
  }

  private syncWorldLayoutAndPath(): void {
    const applied = this.world.applyMELayout(
      this.activeMELayout,
      this.activePEPlan,
      this.activeSpec.aspiration,
    );
    this.placedStations = applied.stations;

    const { blockList, headList, assyList } = splitStationsByLine(applied.stations);

    this.blockLineParam = buildPolyline(this.world.blockFlowPoints);
    this.headLineParam = buildPolyline(this.world.headFlowPoints);
    this.assyLineParam = buildPolyline(this.world.assemblyFlowPoints);

    const makeMark = (line: PolylineParam, st: MEStationDesign): StationMark => {
      const m = computeStationMetrics(st);
      const dwellDuration = THREE.MathUtils.clamp(m.cycleTimeSec * 0.042, 0.95, 1.95);
      return {
        id: st.id,
        u: progressNearPoint(line, st),
        dwellDuration,
        x: st.x,
        z: st.z,
        rotationY: st.rotationY,
      };
    };

    this.blockStationMarks = blockList.map((st) => makeMark(this.blockLineParam, st));
    this.headStationMarks = headList.map((st) => makeMark(this.headLineParam, st));
    this.assyStationMarks = assyList.map((st) => makeMark(this.assyLineParam, st));

    const cncSt =
      blockList.find((s) => s.id === 'blk_cyl_hone') ??
      blockList[Math.floor(blockList.length * 0.5)] ??
      applied.stations[0];
    const assySt =
      assyList.find((s) => s.id === 'assy_head') ??
      assyList[Math.floor(assyList.length * 0.45)] ??
      applied.stations[0];
    const dressSt =
      assyList.find((s) => s.id === 'assy_exhaust_turbo') ??
      assyList[Math.max(0, assyList.length - 2)] ??
      assySt;
    const eolSt =
      assyList.find((s) => s.id === 'assy_eol_test') ??
      assyList[assyList.length - 1] ??
      dressSt;

    this.keyCncStationId = cncSt.id;
    this.keyAssemblyStationId = assySt.id;

    const setMachineCoord = (mId: MachineState['id'], st: MEStationDesign) => {
      const m = this.machines.find((item) => item.id === mId)!;
      m.position.set(st.x, 0, st.z);
      m.name = `${st.opCode} ${st.name}`;
      m.shortName = `${st.opCode} ${st.shortName}`;
      const ix = THREE.MathUtils.clamp(st.x + Math.sin(st.rotationY) * 1.65, -20.2, 20.2);
      const iz = THREE.MathUtils.clamp(st.z + Math.cos(st.rotationY) * 1.65, -9.2, 15.6);
      m.interactPos.set(ix, 0, iz);
    };

    setMachineCoord('cnc', cncSt);
    setMachineCoord('assembly', assySt);
    setMachineCoord('dressup', dressSt);
    setMachineCoord('eol', eolSt);
  }

  public startSession(guidedShift: boolean): void {
    this.reloadCertifiedSpec();

    for (const wp of this.workpieces) this.world.group.remove(wp.mesh);
    for (const bw of this.blockWorkpieces) this.world.group.remove(bw.mesh);
    for (const hw of this.headWorkpieces) this.world.group.remove(hw.mesh);
    for (const pal of this.pallets) pal.mesh.parent?.remove(pal.mesh);
    this.workpieces = [];
    this.blockWorkpieces = [];
    this.headWorkpieces = [];
    this.pallets = [];

    this.syncWorldLayoutAndPath();

    this.guidedMode = guidedShift;
    this.revenue = 0;
    this.shippedCount = 0;
    this.quotaTarget = 3;
    this.elapsedSeconds = 0;
    this.repairsCompleted = 0;
    this.hopperCount = guidedShift ? 3 : 5;
    this.machinedBlockBuffer = 2;
    this.machinedHeadBuffer = 2;
    this.linePowered = !guidedShift;
    this.lineSpeed = 1.0;
    this.blockSpawnTimer = 0.4;
    this.headSpawnTimer = 0.7;
    this.assySpawnTimer = 0.9;
    this.randomFaultCooldown = 30;
    this.shiftCompletionShown = false;

    for (const m of this.machines) {
      m.temp = 36;
      m.health = 100;
      m.fault = 'none';
      m.isWorking = false;
    }

    this.spawnPallet('raw_steel', -15.6, 8.2);
    this.spawnPallet('raw_steel', -15.6, 11.4);

    if (!guidedShift) {
      this.spawnPallet(
        'finished_goods',
        this.world.stagingPos.x,
        THREE.MathUtils.clamp(this.world.stagingPos.z + 0.5, -9, 15.2),
      );
      this.seedInitialIndexingWorkpieces();
    }

    this.setPhase(guidedShift ? 'boot_line' : 'free_shift');
  }

  private seedInitialIndexingWorkpieces(): void {
    // Immediately place workpieces dwelling inside stations so users see active tooling on frame 1!
    for (const idx of [0, 2]) {
      const m = this.blockStationMarks[idx];
      if (!m) continue;
      const done = new Set<string>(this.blockStationMarks.slice(0, idx).map((s) => s.id));
      const mesh = this.world.createProgressiveBlockMesh(done);
      mesh.scale.setScalar(0.84);
      this.world.group.add(mesh);
      this.blockWorkpieces.push({
        id: this.nextWorkpieceId++,
        progress: m.u,
        stationIdx: idx,
        state: 'processing',
        dwellTimer: 0.2,
        completedOps: done,
        mesh,
      });
    }
    for (const idx of [0, 2]) {
      const m = this.headStationMarks[idx];
      if (!m) continue;
      const done = new Set<string>(this.headStationMarks.slice(0, idx).map((s) => s.id));
      const mesh = this.world.createProgressiveHeadMesh(done);
      mesh.scale.setScalar(0.84);
      this.world.group.add(mesh);
      this.headWorkpieces.push({
        id: this.nextWorkpieceId++,
        progress: m.u,
        stationIdx: idx,
        state: 'processing',
        dwellTimer: 0.35,
        completedOps: done,
        mesh,
      });
    }
    for (const idx of [0, 3, 6]) {
      const m = this.assyStationMarks[idx];
      if (!m) continue;
      const done = new Set<string>(
        this.assyStationMarks
          .slice(0, idx)
          .map((s) => s.id.replace(/^assy_/, '')),
      );
      const mesh = this.world.createProgressiveAssemblyMesh(
        done,
        false,
        this.activeSpec.aspiration,
      );
      mesh.scale.setScalar(0.84);
      this.world.group.add(mesh);
      this.workpieces.push({
        id: this.nextWorkpieceId++,
        progress: m.u,
        stage: 'machined_block',
        processedCnc: true,
        processedAssembly: idx > 4,
        processedDressUp: idx > 7,
        processedEol: false,
        stationIdx: idx,
        state: 'processing',
        dwellTimer: 0.3,
        completedOps: done,
        mesh,
      });
    }
  }

  public setPhase(next: MissionPhaseId): void {
    this.phase = next;
    this.sound.playObjectiveChime();

    const specShort = this.activeSpec.engineCode;
    const topoShort =
      this.activeMELayout?.topologyNameKo ?? '남북 동(棟) 완전 분리형';
    const { blockList, headList, assyList } = splitStationsByLine(this.placedStations);

    if (next === 'boot_line') {
      this.events.onMissionChanged(
        'I4 SHIFT OBJECTIVE 01 / 04',
        `분리 배치(<span class="hl-cyan">${topoShort}</span>) 주 제어반으로 이동해 <span class="hl-yellow">[E] ${blockList.length}+${headList.length}+${assyList.length}공정</span>을 가동하십시오.`,
      );
    } else if (next === 'forklift_supply') {
      this.events.onMissionChanged(
        'I4 SHIFT OBJECTIVE 02 / 04',
        '<span class="hl-cyan">NPC 자동 지게차</span>가 블록을 자동 공급 중입니다. 직접 운전하려면 <span class="hl-yellow">[F] 탑승</span>하십시오.',
      );
    } else if (next === 'resolve_incident') {
      const cnc = this.machines.find((m) => m.id === 'cnc')!;
      this.events.onMissionChanged(
        'I4 SHIFT OBJECTIVE 03 / 04',
        `설비 안돈(Andon) 적색 경보! <span class="hl-red">${cnc.shortName}</span>에서 정비([E])하거나 <span class="hl-cyan">2층 관제실 / SCADA</span>에서 복구하십시오.`,
      );
    } else if (next === 'ship_quota') {
      this.events.onMissionChanged(
        'I4 SHIFT OBJECTIVE 04 / 04',
        `조립C EOL 검사를 통과한 <span class="hl-yellow">${specShort} 완조립 엔진</span>을 <span class="hl-green">출하 트럭 도크</span>로 운반해 할당량(${this.quotaTarget}기)을 완수하십시오.`,
      );
    } else {
      this.events.onMissionChanged(
        `FREE OPS // ${specShort}`,
        '3개 분리 라인 · <span class="hl-cyan">NPC 지게차 자동공급</span> 가동 중 — <span class="hl-yellow">공정별 정지·가공·조립</span>과 <span class="hl-red">경보 복구</span>를 확인하십시오.',
      );
    }
  }

  public spawnPallet(kind: PalletKind, x: number, z: number): CargoPallet {
    const mesh = this.world.createCargoPalletMesh(kind, this.activeSpec.aspiration);
    mesh.position.set(x, 0, z);
    this.world.group.add(mesh);

    const pallet: CargoPallet = {
      id: this.nextPalletId++,
      kind,
      units: kind === 'raw_steel' ? 3 : 1,
      position: new THREE.Vector3(x, 0, z),
      rotationY: 0,
      pickedUp: false,
      mesh,
    };
    this.pallets.push(pallet);
    return pallet;
  }

  public ensureRawDockSupply(): void {
    const rawOnDock = this.pallets.filter((p) => p.kind === 'raw_steel' && !p.pickedUp).length;
    if (rawOnDock === 0) {
      this.spawnPallet('raw_steel', -15.6, 8.2 + Math.random() * 3.0);
    }
  }

  public toggleLinePower(): void {
    this.linePowered = !this.linePowered;
    this.sound.playCargoClank();
    if (this.linePowered && this.phase === 'boot_line') {
      this.setPhase('forklift_supply');
    }
  }

  public setLineSpeed(mult: number): void {
    this.lineSpeed = mult;
    this.sound.playObjectiveChime();
  }

  public deliverRawUnitsToHopper(units: number): void {
    this.hopperCount = Math.min(12, this.hopperCount + units);
    this.sound.playCargoClank();
    this.addRevenue(300 * units);
    this.ensureRawDockSupply();

    if (this.phase === 'forklift_supply') {
      this.triggerDrillFault('overheat');
      this.setPhase('resolve_incident');
    }
  }

  public deliverFinishedUnitToShipping(): void {
    this.shippedCount += 1;
    this.sound.playCargoClank();
    this.particles.emitDispatchBurst(new THREE.Vector3(14.5, 0.8, 9.5));

    let payout = this.activeSpec.fromLabCertification ? 4200 : 3600;
    if (this.activeMELayout) payout += 500;
    this.addRevenue(payout);

    if (
      this.guidedMode &&
      !this.shiftCompletionShown &&
      this.shippedCount >= this.quotaTarget
    ) {
      this.shiftCompletionShown = true;
      this.sound.playShiftPassed();
      const avgIntegrity =
        this.machines.reduce((s, m) => s + m.health, 0) / this.machines.length;
      this.events.onShiftCompleted({
        revenue: this.revenue,
        elapsedSeconds: this.elapsedSeconds,
        repairs: this.repairsCompleted,
        integrity: avgIntegrity,
      });
    }
  }

  public repairMachine(id: 'cnc' | 'assembly'): boolean {
    const m = this.machines.find((item) => item.id === id);
    if (!m) return false;

    const hadFault = m.fault !== 'none' || m.temp > 70;
    m.fault = 'none';
    if (id === 'cnc') m.temp = Math.max(36, m.temp - 44);
    m.health = Math.min(100, m.health + 25);

    if (hadFault) {
      this.repairsCompleted += 1;
      this.sound.playRepairDone();
      this.addRevenue(450);
    }

    if (
      this.phase === 'resolve_incident' &&
      this.machines.every((mach) => mach.fault === 'none')
    ) {
      const readyFinished = this.pallets.filter(
        (p) => p.kind === 'finished_goods' && !p.pickedUp,
      ).length;
      if (readyFinished === 0 && this.workpieces.length === 0) {
        this.spawnPallet(
          'finished_goods',
          this.world.stagingPos.x,
          THREE.MathUtils.clamp(this.world.stagingPos.z + 0.5, -9, 15.2),
        );
      }
      this.setPhase('ship_quota');
    }

    return hadFault;
  }

  public triggerDrillFault(prefer?: 'overheat' | 'jam'): void {
    const cnc = this.machines.find((m) => m.id === 'cnc')!;
    const assembly = this.machines.find((m) => m.id === 'assembly')!;

    if (prefer === 'overheat' || (!prefer && Math.random() < 0.55)) {
      cnc.temp = 99;
      cnc.fault = 'overheat';
    } else {
      assembly.fault = Math.random() < 0.6 ? 'jam' : 'calibration';
    }
  }

  public getActiveFaultMessage(): string | null {
    const cnc = this.machines.find((m) => m.id === 'cnc')!;
    const assembly = this.machines.find((m) => m.id === 'assembly')!;

    if (cnc.fault === 'overheat') {
      return `안돈 적색 경보: ${cnc.shortName} 스핀들 과열 — 현장 정비([E]) 또는 관제 냉각 분사 필요`;
    }
    if (assembly.fault === 'jam') {
      return `안돈 적색 경보: ${assembly.shortName} 토크 이상 — 현장 조치([E]) 또는 관제 리셋 필요`;
    }
    if (assembly.fault === 'calibration') {
      return `안돈 적색 경보: ${assembly.shortName} 포카요케 위상 편차 — 즉시 원점 보정 리셋 필요`;
    }
    return null;
  }

  public computeActiveWaypoint(params: {
    inForklift: boolean;
    forkliftLoadedKind: PalletKind | null;
    operatorCarryingKind: PalletKind | null;
  }): WaypointInfo | null {
    const faulted = this.machines.find((m) => m.fault !== 'none');
    if (faulted) {
      return {
        x: faulted.interactPos.x,
        z: faulted.interactPos.z,
        color: 'red',
        label: `${faulted.shortName} 정비`,
      };
    }

    const carried = params.inForklift
      ? params.forkliftLoadedKind
      : params.operatorCarryingKind;

    if (carried === 'raw_steel') {
      return {
        x: this.world.hopperDropPos.x,
        z: this.world.hopperDropPos.z,
        color: 'green',
        label: '가공A 블록 투입 호퍼',
      };
    }
    if (carried === 'finished_goods') {
      return {
        x: 14.2,
        z: 9.5,
        color: 'yellow',
        label: '완조립 I4 엔진 출하 도크',
      };
    }

    if (this.phase === 'boot_line' && !this.linePowered) {
      return {
        x: this.world.masterSwitchPos.x,
        z: this.world.masterSwitchPos.z,
        color: 'yellow',
        label: '주 생산 라인 제어반',
      };
    }

    if (this.phase === 'forklift_supply' || this.hopperCount === 0) {
      const rawPal = this.pallets.find((p) => p.kind === 'raw_steel' && !p.pickedUp);
      if (rawPal) {
        return {
          x: rawPal.position.x,
          z: rawPal.position.z,
          color: 'green',
          label: '알루미늄 블록 팔레트 적재',
        };
      }
    }

    const finishedPal = this.pallets.find((p) => p.kind === 'finished_goods' && !p.pickedUp);
    if (finishedPal) {
      return {
        x: finishedPal.position.x,
        z: finishedPal.position.z,
        color: 'yellow',
        label: '조립C 완조립 엔진 스키드 상차',
      };
    }

    if (this.phase === 'ship_quota') {
      return {
        x: this.world.stagingPos.x,
        z: this.world.stagingPos.z,
        color: 'cyan',
        label: 'EOL 완조립 엔진 출고 대기',
      };
    }

    return null;
  }

  public removePallet(pallet: CargoPallet): void {
    pallet.mesh.parent?.remove(pallet.mesh);
    this.pallets = this.pallets.filter((p) => p.id !== pallet.id);
  }

  private addRevenue(amount: number): void {
    this.revenue += amount;
    this.events.onRevenueEarned(amount);
  }

  public update(dt: number): {
    effectiveBeltSpeed: number;
    workingStationIds: Set<string>;
    faultedStationIds: Set<string>;
    stationCycleProgress: Map<string, number>;
    outboundReadyCount: number;
  } {
    this.elapsedSeconds += dt;

    const cnc = this.machines.find((m) => m.id === 'cnc')!;
    const assembly = this.machines.find((m) => m.id === 'assembly')!;
    const dressup = this.machines.find((m) => m.id === 'dressup')!;
    const eol = this.machines.find((m) => m.id === 'eol')!;

    if (cnc.fault === 'overheat') {
      cnc.health = Math.max(25, cnc.health - dt * 1.4);
      this.steamAccum += dt;
      if (this.steamAccum > 0.14) {
        this.steamAccum = 0;
        this.particles.emitOverheatSteam(
          new THREE.Vector3(cnc.position.x, 2.2, cnc.position.z),
          3,
        );
      }
    } else {
      const coolRate = this.linePowered ? 1.8 : 4.2;
      cnc.temp = Math.max(32, cnc.temp - dt * coolRate);
    }

    if (assembly.fault !== 'none') {
      assembly.health = Math.max(25, assembly.health - dt * 1.2);
    }

    const cncFaulted = cnc.fault !== 'none';
    const assyFaulted = assembly.fault !== 'none';
    const anyFault = cncFaulted || assyFaulted;

    if (
      this.linePowered &&
      !anyFault &&
      this.workpieces.length > 0 &&
      (this.phase === 'free_shift' || this.phase === 'ship_quota')
    ) {
      this.randomFaultCooldown -= dt * (this.lineSpeed > 1.2 ? 1.65 : 0.85);
      if (this.randomFaultCooldown <= 0) {
        this.randomFaultCooldown = 36 + Math.random() * 18;
        this.triggerDrillFault();
      }
    }

    const workingStationIds = new Set<string>();
    const faultedStationIds = new Set<string>();
    const stationCycleProgress = new Map<string, number>();
    if (cncFaulted) faultedStationIds.add(this.keyCncStationId);
    if (assyFaulted) faultedStationIds.add(this.keyAssemblyStationId);

    cnc.isWorking = false;
    assembly.isWorking = false;
    dressup.isWorking = false;
    eol.isWorking = false;

    const advanceSimpleLine = (
      items: IndexingTrackItem[],
      marks: StationMark[],
      lineParam: PolylineParam,
      lineFaulted: boolean,
      isBlock: boolean,
    ): IndexingTrackItem[] => {
      const finished: IndexingTrackItem[] = [];
      for (const item of items) {
        if (item.state === 'processing') {
          const mark = marks[item.stationIdx];
          if (!mark) {
            item.state = 'moving';
            continue;
          }
          if (this.linePowered && !lineFaulted) {
            item.dwellTimer += dt * this.lineSpeed;
          }
          const u = THREE.MathUtils.clamp(item.dwellTimer / mark.dwellDuration, 0, 1);
          workingStationIds.add(mark.id);
          stationCycleProgress.set(mark.id, u);
          item.progress = mark.u;

          if (isBlock && this.linePowered && !lineFaulted) {
            if (mark.id === this.keyCncStationId) cnc.isWorking = true;
            this.sparkAccum += dt;
            if (this.sparkAccum > 0.16) {
              this.sparkAccum = 0;
              this.particles.emitWeldingSparks(
                new THREE.Vector3(mark.x, 1.32, mark.z),
                2,
              );
            }
          }

          if (item.dwellTimer >= mark.dwellDuration) {
            item.completedOps.add(mark.id);
            if (isBlock) {
              this.world.applyProgressiveBlockVisual(item.mesh, item.completedOps);
              if (mark.id === this.keyCncStationId) {
                cnc.temp = Math.min(105, cnc.temp + (this.lineSpeed > 1.2 ? 12 : 6));
                if (cnc.temp >= 96) cnc.fault = 'overheat';
              }
            } else {
              this.world.applyProgressiveHeadVisual(item.mesh, item.completedOps);
            }
            item.stationIdx += 1;
            item.dwellTimer = 0;
            item.state = 'moving';
          }

          item.mesh.position.set(mark.x, 0.8, mark.z);
          item.mesh.rotation.y = mark.rotationY;
        } else {
          const isExiting = item.stationIdx >= marks.length;
          const targetU = isExiting ? 1.0 : marks[item.stationIdx].u;
          const targetOccupied =
            !isExiting &&
            items.some((other) => other !== item && other.stationIdx === item.stationIdx);

          if (this.linePowered && !lineFaulted && !targetOccupied) {
            const step = dt * (2.6 / lineParam.totalLength) * this.lineSpeed;
            if (item.progress + step >= targetU) {
              item.progress = targetU;
              if (isExiting) {
                finished.push(item);
              } else {
                item.state = 'processing';
                item.dwellTimer = 0;
              }
            } else {
              item.progress += step;
            }
          }

          const p = samplePolyline(lineParam, item.progress);
          item.mesh.position.set(p.x, 0.8, p.z);
          item.mesh.rotation.y = p.yaw;
        }
      }
      return finished;
    };

    // 1) LINE A: Cylinder Block Wet Machining (Stop & Process at every BLK-M1..M6!)
    if (this.linePowered && !cncFaulted && this.hopperCount > 0 && this.blockStationMarks.length > 0) {
      this.blockSpawnTimer -= dt * this.lineSpeed;
      const entryOccupied = this.blockWorkpieces.some((w) => w.stationIdx === 0);
      if (this.blockSpawnTimer <= 0 && !entryOccupied) {
        this.hopperCount -= 1;
        this.blockSpawnTimer = 2.6;
        const mesh = this.world.createProgressiveBlockMesh(new Set());
        mesh.scale.setScalar(0.84);
        this.world.group.add(mesh);
        this.blockWorkpieces.push({
          id: this.nextWorkpieceId++,
          progress: 0,
          stationIdx: 0,
          state: 'moving',
          dwellTimer: 0,
          completedOps: new Set(),
          mesh,
        });
      }
    }
    const doneBlocks = advanceSimpleLine(
      this.blockWorkpieces,
      this.blockStationMarks,
      this.blockLineParam,
      cncFaulted,
      true,
    );
    for (const d of doneBlocks) {
      this.world.group.remove(d.mesh);
      this.blockWorkpieces = this.blockWorkpieces.filter((w) => w.id !== d.id);
      this.machinedBlockBuffer = Math.min(10, this.machinedBlockBuffer + 1);
    }

    // 2) LINE B: Cylinder Head Wet Machining (Stop & Process at every HD-M1..M5!)
    if (this.linePowered && this.headStationMarks.length > 0 && this.machinedHeadBuffer < 8) {
      this.headSpawnTimer -= dt * this.lineSpeed;
      const entryOccupied = this.headWorkpieces.some((w) => w.stationIdx === 0);
      if (this.headSpawnTimer <= 0 && !entryOccupied) {
        this.headSpawnTimer = 3.0;
        const mesh = this.world.createProgressiveHeadMesh(new Set());
        mesh.scale.setScalar(0.84);
        this.world.group.add(mesh);
        this.headWorkpieces.push({
          id: this.nextWorkpieceId++,
          progress: 0,
          stationIdx: 0,
          state: 'moving',
          dwellTimer: 0,
          completedOps: new Set(),
          mesh,
        });
      }
    }
    const doneHeads = advanceSimpleLine(
      this.headWorkpieces,
      this.headStationMarks,
      this.headLineParam,
      false,
      false,
    );
    for (const d of doneHeads) {
      this.world.group.remove(d.mesh);
      this.headWorkpieces = this.headWorkpieces.filter((w) => w.id !== d.id);
      this.machinedHeadBuffer = Math.min(10, this.machinedHeadBuffer + 1);
    }

    // 3) LINE C: Clean Engine Assembly + EOL (Stop & Process at every SUB-01..09 + EOL-10!)
    if (
      this.linePowered &&
      !assyFaulted &&
      this.machinedBlockBuffer > 0 &&
      this.assyStationMarks.length > 0
    ) {
      this.assySpawnTimer -= dt * this.lineSpeed;
      const entryOccupied = this.workpieces.some((w) => w.stationIdx === 0);
      if (this.assySpawnTimer <= 0 && !entryOccupied) {
        this.machinedBlockBuffer -= 1;
        if (this.machinedHeadBuffer > 0) this.machinedHeadBuffer -= 1;
        this.assySpawnTimer = 3.2;
        const mesh = this.world.createProgressiveAssemblyMesh(
          new Set(),
          false,
          this.activeSpec.aspiration,
        );
        mesh.scale.setScalar(0.84);
        this.world.group.add(mesh);
        this.workpieces.push({
          id: this.nextWorkpieceId++,
          progress: 0,
          stage: 'machined_block',
          processedCnc: true,
          processedAssembly: false,
          processedDressUp: false,
          processedEol: false,
          stationIdx: 0,
          state: 'moving',
          dwellTimer: 0,
          completedOps: new Set(),
          mesh,
        });
      }
    }

    const doneEngines: IndexingAssemblyItem[] = [];
    for (const wp of this.workpieces) {
      if (wp.state === 'processing') {
        const mark = this.assyStationMarks[wp.stationIdx];
        if (!mark) {
          wp.state = 'moving';
          continue;
        }
        if (this.linePowered && !assyFaulted) {
          wp.dwellTimer += dt * this.lineSpeed;
        }
        const u = THREE.MathUtils.clamp(wp.dwellTimer / mark.dwellDuration, 0, 1);
        workingStationIds.add(mark.id);
        stationCycleProgress.set(mark.id, u);
        wp.progress = mark.u;

        if (mark.id === this.keyAssemblyStationId) assembly.isWorking = true;
        if (mark.id === 'assy_exhaust_turbo') dressup.isWorking = true;
        if (mark.id === 'assy_eol_test') {
          eol.isWorking = true;
          const pulley = wp.mesh.getObjectByName('spin_pulley');
          if (pulley) pulley.rotation.x += dt * 32;
        }

        if (wp.dwellTimer >= mark.dwellDuration) {
          const subKey = mark.id.replace(/^assy_/, '');
          const isEol = mark.id === 'assy_eol_test';
          wp.completedOps.add(subKey);
          this.world.applyProgressiveAssemblyVisual(
            wp.mesh,
            wp.completedOps,
            wp.completedOps.has('eol_test'),
            this.activeSpec.aspiration,
          );
          if (mark.id === 'assy_head') {
            wp.processedAssembly = true;
            wp.stage = 'long_block_assy';
            this.sound.playCargoClank();
          } else if (mark.id === 'assy_exhaust_turbo') {
            wp.processedDressUp = true;
            wp.stage = 'dressed_i4_engine';
          } else if (isEol) {
            wp.processedEol = true;
            wp.stage = 'tested_i4_engine';
            this.sound.playObjectiveChime();
          }
          wp.stationIdx += 1;
          wp.dwellTimer = 0;
          wp.state = 'moving';
        }

        wp.mesh.position.set(mark.x, 0.8, mark.z);
        wp.mesh.rotation.y = mark.rotationY;
      } else {
        const isExiting = wp.stationIdx >= this.assyStationMarks.length;
        const targetU = isExiting ? 1.0 : this.assyStationMarks[wp.stationIdx].u;
        const targetOccupied =
          !isExiting &&
          this.workpieces.some((other) => other !== wp && other.stationIdx === wp.stationIdx);

        if (this.linePowered && !assyFaulted && !targetOccupied) {
          const step = dt * (2.6 / this.assyLineParam.totalLength) * this.lineSpeed;
          if (wp.progress + step >= targetU) {
            wp.progress = targetU;
            if (isExiting) {
              doneEngines.push(wp);
            } else {
              wp.state = 'processing';
              wp.dwellTimer = 0;
            }
          } else {
            wp.progress += step;
          }
        }

        const p = samplePolyline(this.assyLineParam, wp.progress);
        wp.mesh.position.set(p.x, 0.8, p.z);
        wp.mesh.rotation.y = p.yaw;
      }
    }

    for (const done of doneEngines) {
      this.world.group.remove(done.mesh);
      this.workpieces = this.workpieces.filter((w) => w.id !== done.id);

      const existingReady = this.pallets.filter(
        (p) => p.kind === 'finished_goods' && !p.pickedUp,
      ).length;
      const slotRow = (existingReady % 2) * 1.3;
      const slotCol = Math.floor(existingReady / 2) % 2;
      this.spawnPallet(
        'finished_goods',
        THREE.MathUtils.clamp(this.world.stagingPos.x - 0.6 + slotCol * 1.3, -19, 18),
        THREE.MathUtils.clamp(this.world.stagingPos.z - 0.6 + slotRow, -9, 15.2),
      );
      this.addRevenue(850);
    }

    const outboundReadyCount = this.pallets.filter(
      (p) => p.kind === 'finished_goods' && !p.pickedUp,
    ).length;

    return {
      effectiveBeltSpeed: this.linePowered && !anyFault ? this.lineSpeed : 0,
      workingStationIds,
      faultedStationIds,
      stationCycleProgress,
      outboundReadyCount,
    };
  }
}
