import * as THREE from 'three';
import { IndustrialSoundEngine } from '../audio/sound';
import { ActivePlantEngineSpec, loadActiveEngineSpec } from '../engine/i4SpecStore';
import {
  ApprovedMELayoutPlan,
  loadApprovedMELayout,
  MEStationDesign,
} from '../me/meTypes';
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

export class FactorySimulation {
  public activeSpec: ActivePlantEngineSpec = loadActiveEngineSpec();
  public activeMELayout: ApprovedMELayoutPlan | null = loadApprovedMELayout();
  public placedStations: MEStationDesign[] = [];

  public linePowered = false;
  public lineSpeed = 1.0;
  public hopperCount = 2;
  public revenue = 0;
  public shippedCount = 0;
  public quotaTarget = 3;
  public elapsedSeconds = 0;
  public repairsCompleted = 0;
  public guidedMode = true;
  public phase: MissionPhaseId = 'boot_line';

  public readonly machines: MachineState[] = [
    {
      id: 'cnc',
      name: 'OP-10 실린더 블록 가공 공정',
      shortName: 'OP-10 블록가공',
      position: new THREE.Vector3(-8.4, 0, -2.3),
      interactPos: new THREE.Vector3(-8.4, 0, -0.2),
      temp: 38,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
    {
      id: 'assembly',
      name: 'OP-30/40 쇼트·롱블록 조립 공정',
      shortName: 'OP-30/40 블록조립',
      position: new THREE.Vector3(2.8, 0, -2.3),
      interactPos: new THREE.Vector3(2.8, 0, -0.2),
      temp: 34,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
    {
      id: 'dressup',
      name: 'OP-50 타이밍 · 터보 의장 공정',
      shortName: 'OP-50 의장조립',
      position: new THREE.Vector3(8.0, 0, -2.3),
      interactPos: new THREE.Vector3(8.0, 0, -0.2),
      temp: 31,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
    {
      id: 'eol',
      name: 'OP-60 EOL 콜드테스트 · 출하검사',
      shortName: 'OP-60 콜드검사',
      position: new THREE.Vector3(12.8, 0, -2.3),
      interactPos: new THREE.Vector3(12.8, 0, -0.2),
      temp: 29,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
  ];

  public workpieces: WorkpieceItem[] = [];
  public pallets: CargoPallet[] = [];

  // Piecewise 2D Polyline Arc-Length Parameterization for Arbitrary Optimal Layouts!
  private pathNodes: Array<{ x: number; z: number }> = [];
  private pathCumLengths: number[] = [];
  private pathTotalLength = 24;
  private stationProgressMarks = {
    cnc: 0.2,
    assembly: 0.5,
    dressup: 0.75,
    eol: 0.92,
  };

  private nextWorkpieceId = 1;
  private nextPalletId = 1;
  private spawnTimer = 1.0;
  private sparkAccum = 0;
  private steamAccum = 0;
  private randomFaultCooldown = 28;
  private shiftCompletionShown = false;

  constructor(
    private world: FactoryWorld,
    private particles: IndustrialParticles,
    private sound: IndustrialSoundEngine,
    private events: SimulationEvents,
  ) {}

  public reloadCertifiedSpec(): ActivePlantEngineSpec {
    this.activeSpec = loadActiveEngineSpec();
    this.activeMELayout = loadApprovedMELayout();
    return this.activeSpec;
  }

  private syncWorldLayoutAndPath(): void {
    const applied = this.world.applyMELayout(this.activeMELayout, this.activeSpec.aspiration);
    this.placedStations = applied.stations;

    const findSt = (id: MEStationDesign['id']) =>
      applied.stations.find((s) => s.id === id)!;

    const st10 = findSt('st10_block_cnc');
    const st40 = findSt('st40_long_block');
    const st50 = findSt('st50_dress_up');
    const st60 = findSt('st60_eol_test');

    // Sync interactive MachineState coordinates to the actual placed ME station locations!
    const setMachineCoord = (mId: MachineState['id'], st: MEStationDesign) => {
      const m = this.machines.find((item) => item.id === mId)!;
      m.position.set(st.x, 0, st.z);
      m.interactPos.set(st.x, 0, st.z + 1.85);
    };

    setMachineCoord('cnc', st10);
    setMachineCoord('assembly', st40);
    setMachineCoord('dressup', st50);
    setMachineCoord('eol', st60);

    // Parameterize flowPathPoints by cumulative distance
    this.pathNodes = this.world.flowPathPoints.map((p) => ({ ...p }));
    this.pathCumLengths = [0];
    let acc = 0;
    for (let i = 1; i < this.pathNodes.length; i++) {
      acc += Math.hypot(
        this.pathNodes[i].x - this.pathNodes[i - 1].x,
        this.pathNodes[i].z - this.pathNodes[i - 1].z,
      );
      this.pathCumLengths.push(acc);
    }
    this.pathTotalLength = Math.max(1, acc);

    // Find closest progress mark along flowPathPoints for each key transformation station
    const progressNear = (target: { x: number; z: number }): number => {
      let bestIdx = 1;
      let bestD = Infinity;
      for (let i = 0; i < this.pathNodes.length; i++) {
        const d = Math.hypot(this.pathNodes[i].x - target.x, this.pathNodes[i].z - target.z);
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      return THREE.MathUtils.clamp(this.pathCumLengths[bestIdx] / this.pathTotalLength, 0.1, 0.96);
    };

    this.stationProgressMarks = {
      cnc: progressNear(st10),
      assembly: progressNear(st40),
      dressup: progressNear(st50),
      eol: progressNear(st60),
    };
  }

  private sampleFlowPath(progress0to1: number): { x: number; z: number; yaw: number } {
    if (this.pathNodes.length < 2) {
      return { x: -10 + progress0to1 * 22, z: -2.4, yaw: 0 };
    }
    const targetDist = THREE.MathUtils.clamp(progress0to1, 0, 1) * this.pathTotalLength;
    let seg = 0;
    while (
      seg < this.pathCumLengths.length - 2 &&
      this.pathCumLengths[seg + 1] < targetDist
    ) {
      seg++;
    }
    const d0 = this.pathCumLengths[seg];
    const d1 = this.pathCumLengths[seg + 1];
    const u = d1 > d0 ? (targetDist - d0) / (d1 - d0) : 0;
    const a = this.pathNodes[seg];
    const b = this.pathNodes[seg + 1];

    const x = THREE.MathUtils.lerp(a.x, b.x, u);
    const z = THREE.MathUtils.lerp(a.z, b.z, u);
    const yaw = -Math.atan2(b.z - a.z, b.x - a.x);
    return { x, z, yaw };
  }

  public startSession(guidedShift: boolean): void {
    this.reloadCertifiedSpec();

    for (const wp of this.workpieces) {
      this.world.group.remove(wp.mesh);
    }
    for (const pal of this.pallets) {
      pal.mesh.parent?.remove(pal.mesh);
    }
    this.workpieces = [];
    this.pallets = [];

    this.syncWorldLayoutAndPath();

    this.guidedMode = guidedShift;
    this.revenue = 0;
    this.shippedCount = 0;
    this.quotaTarget = 3;
    this.elapsedSeconds = 0;
    this.repairsCompleted = 0;
    this.hopperCount = guidedShift ? 2 : 4;
    this.linePowered = !guidedShift;
    this.lineSpeed = 1.0;
    this.spawnTimer = 0.8;
    this.randomFaultCooldown = 26;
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
        this.world.stagingPos.z + 0.5,
      );
    }

    if (guidedShift) {
      this.setPhase('boot_line');
    } else {
      this.setPhase('free_shift');
    }
  }

  public setPhase(next: MissionPhaseId): void {
    this.phase = next;
    this.sound.playObjectiveChime();

    const specShort = this.activeSpec.engineCode;
    const topoShort = this.activeMELayout?.topologyNameKo ?? 'T자형 서브라인 합류 레이아웃';

    if (next === 'boot_line') {
      this.events.onMissionChanged(
        'I4 SHIFT OBJECTIVE 01 / 04',
        `현업생기 배치(<span class="hl-cyan">${topoShort}</span>) 주 제어반으로 이동해 <span class="hl-yellow">[E] ${specShort} 라인</span>을 가동하십시오.`,
      );
    } else if (next === 'forklift_supply') {
      this.events.onMissionChanged(
        'I4 SHIFT OBJECTIVE 02 / 04',
        '입고 도크의 <span class="hl-cyan">지게차 [F]</span>에 탑승해 <span class="hl-green">알루미늄 주조 블록 팔레트</span>를 적재하고 <span class="hl-yellow">투입 호퍼</span>로 운반하십시오.',
      );
    } else if (next === 'resolve_incident') {
      this.events.onMissionChanged(
        'I4 SHIFT OBJECTIVE 03 / 04',
        '설비 안돈(Andon) 적색 경보 발생! <span class="hl-red">OP-10 블록 가공 공정</span>에서 현장 정비([E])하거나 <span class="hl-cyan">2층 관제실 / SCADA</span>에서 복구하십시오.',
      );
    } else if (next === 'ship_quota') {
      this.events.onMissionChanged(
        'I4 SHIFT OBJECTIVE 04 / 04',
        `OP-60 콜드테스트를 통과한 <span class="hl-yellow">${specShort} 완조립 엔진 스키드</span>를 <span class="hl-green">출하 트럭 도크</span>로 운반해 할당량(${this.quotaTarget}기)을 완수하십시오.`,
      );
    } else {
      this.events.onMissionChanged(
        `FREE OPS // ${specShort}`,
        '현업생기 레이아웃 가동 중 — <span class="hl-green">블록 보충</span>, <span class="hl-red">설비·수작업 공정 지원</span>, <span class="hl-yellow">완조립 엔진 출하</span>로 수익을 극대화하십시오.',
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
    if (this.activeMELayout) payout += 400; // Bonus for approved Shop-Floor ME optimal layout!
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
    if (id === 'cnc') {
      m.temp = Math.max(36, m.temp - 44);
    }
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
          this.world.stagingPos.z + 0.5,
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
      return '안돈 적색 경보: OP-10 블록 가공 공정 과열/공구 마모 — 현장 정비([E]) 또는 관제 냉각 분사 필요';
    }
    if (assembly.fault === 'jam') {
      return '안돈 적색 경보: OP-30/40 블록·헤드 조립 토크 이상 — 현장 조치([E]) 또는 관제 리셋 필요';
    }
    if (assembly.fault === 'calibration') {
      return '안돈 적색 경보: OP-40 헤드 도킹 포카요케 위상 편차 감지 — 즉시 원점 보정 리셋 필요';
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
        label: '블록 투입 호퍼',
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
        label: '완조립 I4 엔진 스키드 상차',
      };
    }

    if (this.phase === 'ship_quota') {
      return {
        x: this.world.stagingPos.x,
        z: this.world.stagingPos.z,
        color: 'cyan',
        label: 'OP-60 완조립 엔진 출고 대기',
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
    cncWorking: boolean;
    cncOverheated: boolean;
    assemblyFaulted: boolean;
    assemblyWorking: boolean;
    dressupWorking: boolean;
    eolWorking: boolean;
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
          new THREE.Vector3(cnc.position.x, 2.5, cnc.position.z),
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

    const anyFault = cnc.fault !== 'none' || assembly.fault !== 'none';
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

    if (this.linePowered && !anyFault && this.hopperCount > 0) {
      this.spawnTimer -= dt * this.lineSpeed;
      const entryBlocked = this.workpieces.some((w) => w.progress < 0.18);
      if (this.spawnTimer <= 0 && !entryBlocked) {
        this.hopperCount -= 1;
        this.spawnTimer = 4.0;
        const mesh = this.world.createWorkpieceMesh(
          'raw_block_casting',
          this.activeSpec.aspiration,
        );
        this.world.group.add(mesh);
        this.workpieces.push({
          id: this.nextWorkpieceId++,
          progress: 0,
          stage: 'raw_block_casting',
          processedCnc: false,
          processedAssembly: false,
          processedDressUp: false,
          processedEol: false,
          cycleHold: 0,
          mesh,
        });
      }
    }

    cnc.isWorking = false;
    assembly.isWorking = false;
    dressup.isWorking = false;
    eol.isWorking = false;

    const completed: WorkpieceItem[] = [];
    const marks = this.stationProgressMarks;

    for (const wp of this.workpieces) {
      const ahead = this.workpieces.find(
        (other) =>
          other.id !== wp.id &&
          other.progress > wp.progress &&
          other.progress - wp.progress < 0.15,
      );

      let holdAtStation = false;

      // Stage 1: OP-10 Block Machining
      if (!wp.processedCnc && Math.abs(wp.progress - marks.cnc) < 0.03) {
        if (cnc.fault !== 'none') {
          holdAtStation = true;
        } else {
          cnc.isWorking = true;
          wp.cycleHold = (wp.cycleHold ?? 0) + dt * this.lineSpeed;
          holdAtStation = wp.cycleHold < 0.8;

          this.sparkAccum += dt;
          if (this.sparkAccum > 0.1) {
            this.sparkAccum = 0;
            this.particles.emitWeldingSparks(
              new THREE.Vector3(cnc.position.x, 1.4, cnc.position.z),
              4,
            );
            this.sound.playWeldCrackle();
          }

          if (!holdAtStation) {
            wp.processedCnc = true;
            wp.cycleHold = 0;
            wp.stage = 'machined_block';
            this.world.applyWorkpieceStageVisual(wp.mesh, wp.stage, this.activeSpec.aspiration);
            cnc.temp = Math.min(105, cnc.temp + (this.lineSpeed > 1.2 ? 16 : 9));
            if (cnc.temp >= 96) cnc.fault = 'overheat';
            this.sound.playPressImpact();
            this.events.onCameraShake(0.07);
          }
        }
      }

      // Stage 2: OP-30/40 Short & Long Block Assembly
      if (
        wp.processedCnc &&
        !wp.processedAssembly &&
        Math.abs(wp.progress - marks.assembly) < 0.032
      ) {
        if (assembly.fault !== 'none') {
          holdAtStation = true;
        } else {
          assembly.isWorking = true;
          wp.cycleHold = (wp.cycleHold ?? 0) + dt * this.lineSpeed;
          holdAtStation = wp.cycleHold < 0.85;

          if (!holdAtStation) {
            wp.processedAssembly = true;
            wp.cycleHold = 0;
            wp.stage = 'long_block_assy';
            this.world.applyWorkpieceStageVisual(wp.mesh, wp.stage, this.activeSpec.aspiration);
            this.sound.playCargoClank();
          }
        }
      }

      // Stage 3: OP-50 Timing & Turbo/NA Dress-Up
      if (
        wp.processedAssembly &&
        !wp.processedDressUp &&
        Math.abs(wp.progress - marks.dressup) < 0.032
      ) {
        dressup.isWorking = true;
        wp.cycleHold = (wp.cycleHold ?? 0) + dt * this.lineSpeed;
        holdAtStation = wp.cycleHold < 0.55;

        if (!holdAtStation) {
          wp.processedDressUp = true;
          wp.cycleHold = 0;
          wp.stage = 'dressed_i4_engine';
          this.world.applyWorkpieceStageVisual(wp.mesh, wp.stage, this.activeSpec.aspiration);
        }
      }

      // Stage 4: OP-60 EOL Cold-Test
      if (
        wp.processedDressUp &&
        !wp.processedEol &&
        Math.abs(wp.progress - marks.eol) < 0.035
      ) {
        eol.isWorking = true;
        wp.cycleHold = (wp.cycleHold ?? 0) + dt * this.lineSpeed;
        holdAtStation = wp.cycleHold < 0.6;

        const pulley = wp.mesh.getObjectByName('spin_pulley');
        if (pulley) pulley.rotation.x += dt * 32;

        if (!holdAtStation) {
          wp.processedEol = true;
          wp.cycleHold = 0;
          wp.stage = 'tested_i4_engine';
          this.world.applyWorkpieceStageVisual(wp.mesh, wp.stage, this.activeSpec.aspiration);
          this.sound.playObjectiveChime();
        }
      }

      if (this.linePowered && !holdAtStation && !ahead && !anyFault) {
        wp.progress += dt * (2.2 / this.pathTotalLength) * this.lineSpeed;
      }

      const sampled = this.sampleFlowPath(wp.progress);
      wp.mesh.position.set(sampled.x, 0.84, sampled.z);
      wp.mesh.rotation.y = sampled.yaw;

      if (wp.progress >= 1.0) {
        completed.push(wp);
      }
    }

    for (const done of completed) {
      this.world.group.remove(done.mesh);
      this.workpieces = this.workpieces.filter((w) => w.id !== done.id);

      const existingReady = this.pallets.filter(
        (p) => p.kind === 'finished_goods' && !p.pickedUp,
      ).length;
      const slotRow = (existingReady % 3) - 1;
      const slotCol = Math.floor(existingReady / 3) % 2;
      this.spawnPallet(
        'finished_goods',
        this.world.stagingPos.x - 0.6 + slotCol * 1.45,
        this.world.stagingPos.z + slotRow * 1.35,
      );
      this.addRevenue(850);
    }

    const outboundReadyCount = this.pallets.filter(
      (p) => p.kind === 'finished_goods' && !p.pickedUp,
    ).length;

    const beltRunning = this.linePowered && !anyFault;
    return {
      effectiveBeltSpeed: beltRunning ? this.lineSpeed : 0,
      cncWorking: cnc.isWorking,
      cncOverheated: cnc.fault === 'overheat',
      assemblyFaulted: assembly.fault !== 'none',
      assemblyWorking: assembly.isWorking,
      dressupWorking: dressup.isWorking,
      eolWorking: eol.isWorking,
      outboundReadyCount,
    };
  }
}
