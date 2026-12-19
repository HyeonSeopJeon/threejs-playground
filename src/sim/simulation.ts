import * as THREE from 'three';
import { IndustrialSoundEngine } from '../audio/sound';
import { ActivePlantEngineSpec, loadActiveEngineSpec } from '../engine/i4SpecStore';
import { splitStationsByLine } from '../me/meLayoutEngine';
import {
  ApprovedMELayoutPlan,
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

interface SimpleTrackItem {
  id: number;
  progress: number;
  machined: boolean;
  mesh: THREE.Group;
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
  return THREE.MathUtils.clamp(line.cumLengths[bestIdx] / line.totalLength, 0.05, 0.96);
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

  // Independent workpiece arrays across the 3 separated lines!
  public blockWorkpieces: SimpleTrackItem[] = [];
  public headWorkpieces: SimpleTrackItem[] = [];
  public workpieces: WorkpieceItem[] = []; // Line C clean engine assembly items
  public pallets: CargoPallet[] = [];

  private blockLineParam: PolylineParam = buildPolyline([]);
  private headLineParam: PolylineParam = buildPolyline([]);
  private assyLineParam: PolylineParam = buildPolyline([]);

  private blockStationMarks: Array<{ id: string; u: number }> = [];
  private headStationMarks: Array<{ id: string; u: number }> = [];
  private assyStationMarks: Array<{ id: string; u: number }> = [];
  private assyStageMarks = { longBlockU: 0.45, dressedU: 0.72, eolU: 0.92 };

  private nextWorkpieceId = 1;
  private nextPalletId = 1;
  private blockSpawnTimer = 0.6;
  private headSpawnTimer = 1.0;
  private assySpawnTimer = 1.2;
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

    this.blockStationMarks = blockList.map((st) => ({
      id: st.id,
      u: progressNearPoint(this.blockLineParam, st),
    }));
    this.headStationMarks = headList.map((st) => ({
      id: st.id,
      u: progressNearPoint(this.headLineParam, st),
    }));
    this.assyStationMarks = assyList.map((st) => ({
      id: st.id,
      u: progressNearPoint(this.assyLineParam, st),
    }));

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

    const longBlockSt = assyList.find((s) => s.id === 'assy_head') ?? assySt;
    const dressedSt =
      assyList.find((s) => s.id === 'assy_timing') ??
      assyList.find((s) => s.id === 'assy_intake') ??
      dressSt;

    this.assyStageMarks = {
      longBlockU: progressNearPoint(this.assyLineParam, longBlockSt),
      dressedU: progressNearPoint(this.assyLineParam, dressedSt),
      eolU: progressNearPoint(this.assyLineParam, eolSt),
    };

    const setMachineCoord = (mId: MachineState['id'], st: MEStationDesign) => {
      const m = this.machines.find((item) => item.id === mId)!;
      m.position.set(st.x, 0, st.z);
      m.name = `${st.opCode} ${st.name}`;
      m.shortName = `${st.opCode} ${st.shortName}`;
      // Local operator side (+Z rotated by st.rotationY) clamped safely inside hall bounds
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
    this.blockSpawnTimer = 0.5;
    this.headSpawnTimer = 0.9;
    this.assySpawnTimer = 1.1;
    this.randomFaultCooldown = 28;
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
    }

    this.setPhase(guidedShift ? 'boot_line' : 'free_shift');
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
        '입고 도크의 <span class="hl-cyan">지게차 [F]</span>에 탑승해 <span class="hl-green">알루미늄 주조 블록</span>을 적재하고 <span class="hl-yellow">가공A 투입 호퍼</span>로 운반하십시오.',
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
        '3개 분리 라인 가동 중 — <span class="hl-green">가공A 블록 보충</span>, <span class="hl-red">가공·조립 경보 복구</span>, <span class="hl-yellow">조립C 완조립 엔진 출하</span>를 진행하십시오.',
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
        this.randomFaultCooldown = 34 + Math.random() * 16;
        this.triggerDrillFault();
      }
    }

    const workingStationIds = new Set<string>();
    const faultedStationIds = new Set<string>();
    if (cncFaulted) faultedStationIds.add(this.keyCncStationId);
    if (assyFaulted) faultedStationIds.add(this.keyAssemblyStationId);

    cnc.isWorking = false;
    assembly.isWorking = false;
    dressup.isWorking = false;
    eol.isWorking = false;

    // ---------------------------------------------------------
    // 1) LINE A: Cylinder Block Wet Machining Loop
    // ---------------------------------------------------------
    if (this.linePowered && !cncFaulted && this.hopperCount > 0) {
      this.blockSpawnTimer -= dt * this.lineSpeed;
      const blocked = this.blockWorkpieces.some((w) => w.progress < 0.22);
      if (this.blockSpawnTimer <= 0 && !blocked) {
        this.hopperCount -= 1;
        this.blockSpawnTimer = 3.8;
        const mesh = this.world.createWorkpieceMesh(
          'raw_block_casting',
          this.activeSpec.aspiration,
        );
        mesh.scale.setScalar(0.84);
        this.world.group.add(mesh);
        this.blockWorkpieces.push({
          id: this.nextWorkpieceId++,
          progress: 0,
          machined: false,
          mesh,
        });
      }
    }

    const doneBlocks: SimpleTrackItem[] = [];
    for (const bw of this.blockWorkpieces) {
      if (this.linePowered && !cncFaulted) {
        bw.progress += dt * (2.0 / this.blockLineParam.totalLength) * this.lineSpeed;
      }
      if (!bw.machined && bw.progress >= 0.45) {
        bw.machined = true;
        this.world.applyWorkpieceStageVisual(bw.mesh, 'machined_block', this.activeSpec.aspiration);
        cnc.temp = Math.min(105, cnc.temp + (this.lineSpeed > 1.2 ? 12 : 6));
        if (cnc.temp >= 96) cnc.fault = 'overheat';
      }
      const p = samplePolyline(this.blockLineParam, bw.progress);
      bw.mesh.position.set(p.x, 0.8, p.z);
      bw.mesh.rotation.y = p.yaw;

      for (const sm of this.blockStationMarks) {
        if (Math.abs(bw.progress - sm.u) < 0.08) {
          workingStationIds.add(sm.id);
          if (sm.id === this.keyCncStationId) {
            cnc.isWorking = true;
            this.sparkAccum += dt;
            if (this.sparkAccum > 0.14) {
              this.sparkAccum = 0;
              this.particles.emitWeldingSparks(
                new THREE.Vector3(p.x, 1.35, p.z),
                3,
              );
            }
          }
        }
      }
      if (bw.progress >= 1.0) doneBlocks.push(bw);
    }
    for (const d of doneBlocks) {
      this.world.group.remove(d.mesh);
      this.blockWorkpieces = this.blockWorkpieces.filter((w) => w.id !== d.id);
      this.machinedBlockBuffer = Math.min(10, this.machinedBlockBuffer + 1);
    }

    // ---------------------------------------------------------
    // 2) LINE B: Cylinder Head Wet Machining Loop (Dedicated Heads!)
    // ---------------------------------------------------------
    if (this.linePowered) {
      this.headSpawnTimer -= dt * this.lineSpeed;
      const blocked = this.headWorkpieces.some((w) => w.progress < 0.25);
      if (this.headSpawnTimer <= 0 && !blocked && this.machinedHeadBuffer < 8) {
        this.headSpawnTimer = 4.2;
        const mesh = this.world.createHeadWorkpieceMesh(false);
        mesh.scale.setScalar(0.84);
        this.world.group.add(mesh);
        this.headWorkpieces.push({
          id: this.nextWorkpieceId++,
          progress: 0,
          machined: false,
          mesh,
        });
      }
    }

    const doneHeads: SimpleTrackItem[] = [];
    for (const hw of this.headWorkpieces) {
      if (this.linePowered) {
        hw.progress += dt * (1.85 / this.headLineParam.totalLength) * this.lineSpeed;
      }
      if (!hw.machined && hw.progress >= 0.45) {
        hw.machined = true;
        this.world.applyHeadWorkpieceVisual(hw.mesh, true);
      }
      const p = samplePolyline(this.headLineParam, hw.progress);
      hw.mesh.position.set(p.x, 0.8, p.z);
      hw.mesh.rotation.y = p.yaw;

      for (const sm of this.headStationMarks) {
        if (Math.abs(hw.progress - sm.u) < 0.09) {
          workingStationIds.add(sm.id);
        }
      }
      if (hw.progress >= 1.0) doneHeads.push(hw);
    }
    for (const d of doneHeads) {
      this.world.group.remove(d.mesh);
      this.headWorkpieces = this.headWorkpieces.filter((w) => w.id !== d.id);
      this.machinedHeadBuffer = Math.min(10, this.machinedHeadBuffer + 1);
    }

    // ---------------------------------------------------------
    // 3) LINE C: Clean Engine Assembly + EOL Cold-Test Loop
    // ---------------------------------------------------------
    if (this.linePowered && !assyFaulted && this.machinedBlockBuffer > 0) {
      this.assySpawnTimer -= dt * this.lineSpeed;
      const blocked = this.workpieces.some((w) => w.progress < 0.14);
      if (this.assySpawnTimer <= 0 && !blocked) {
        this.machinedBlockBuffer -= 1;
        if (this.machinedHeadBuffer > 0) this.machinedHeadBuffer -= 1;
        this.assySpawnTimer = 4.6;
        const mesh = this.world.createWorkpieceMesh(
          'machined_block',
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
          cycleHold: 0,
          mesh,
        });
      }
    }

    const doneEngines: WorkpieceItem[] = [];
    const stMarks = this.assyStageMarks;
    for (const wp of this.workpieces) {
      if (this.linePowered && !assyFaulted) {
        wp.progress += dt * (2.2 / this.assyLineParam.totalLength) * this.lineSpeed;
      }

      if (!wp.processedAssembly && wp.progress >= stMarks.longBlockU) {
        wp.processedAssembly = true;
        wp.stage = 'long_block_assy';
        this.world.applyWorkpieceStageVisual(wp.mesh, wp.stage, this.activeSpec.aspiration);
        this.sound.playCargoClank();
      }
      if (!wp.processedDressUp && wp.progress >= stMarks.dressedU) {
        wp.processedDressUp = true;
        wp.stage = 'dressed_i4_engine';
        this.world.applyWorkpieceStageVisual(wp.mesh, wp.stage, this.activeSpec.aspiration);
      }
      if (!wp.processedEol && wp.progress >= stMarks.eolU) {
        wp.processedEol = true;
        wp.stage = 'tested_i4_engine';
        this.world.applyWorkpieceStageVisual(wp.mesh, wp.stage, this.activeSpec.aspiration);
        this.sound.playObjectiveChime();
      }

      const p = samplePolyline(this.assyLineParam, wp.progress);
      wp.mesh.position.set(p.x, 0.8, p.z);
      wp.mesh.rotation.y = p.yaw;

      for (const sm of this.assyStationMarks) {
        if (Math.abs(wp.progress - sm.u) < 0.075) {
          workingStationIds.add(sm.id);
          if (sm.id === this.keyAssemblyStationId) assembly.isWorking = true;
        }
      }
      if (Math.abs(wp.progress - stMarks.dressedU) < 0.08) dressup.isWorking = true;
      if (Math.abs(wp.progress - stMarks.eolU) < 0.08) {
        eol.isWorking = true;
        const pulley = wp.mesh.getObjectByName('spin_pulley');
        if (pulley) pulley.rotation.x += dt * 28;
      }

      if (wp.progress >= 1.0) doneEngines.push(wp);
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
      outboundReadyCount,
    };
  }
}
