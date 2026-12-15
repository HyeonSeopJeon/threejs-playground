import * as THREE from 'three';
import { IndustrialSoundEngine } from '../audio/sound';
import { ActivePlantEngineSpec, loadActiveEngineSpec } from '../engine/i4SpecStore';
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
      name: 'OP-10 5축 CNC 보링 · 호닝 가공 셀',
      shortName: 'OP-10 CNC 가공',
      position: new THREE.Vector3(-5.4, 0, -3.0),
      interactPos: new THREE.Vector3(-5.4, 0, -0.8),
      temp: 38,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
    {
      id: 'assembly',
      name: 'OP-30 크랭크 · 피스톤 · 16V 헤드 로봇 조립 셀',
      shortName: 'OP-30 로봇 조립',
      position: new THREE.Vector3(0.8, 0, -3.0),
      interactPos: new THREE.Vector3(0.8, 0, -0.8),
      temp: 34,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
    {
      id: 'dressup',
      name: 'OP-70 타이밍 · 흡배기 · 과급 드레스업 갠트리',
      shortName: 'OP-70 드레스업',
      position: new THREE.Vector3(6.4, 0, -3.0),
      interactPos: new THREE.Vector3(6.4, 0, -0.8),
      temp: 31,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
    {
      id: 'eol',
      name: 'OP-80 EOL 콜드테스트 · 기밀 검사 부스',
      shortName: 'OP-80 콜드테스트',
      position: new THREE.Vector3(11.2, 0, -3.0),
      interactPos: new THREE.Vector3(11.2, 0, -0.8),
      temp: 29,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
  ];

  public workpieces: WorkpieceItem[] = [];
  public pallets: CargoPallet[] = [];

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
    return this.activeSpec;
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

    // Spawn initial Raw A356-T6 Aluminum Block Casting Pallets at West Inbound Dock
    this.spawnPallet('raw_steel', -15.6, 8.2);
    this.spawnPallet('raw_steel', -15.6, 11.4);

    // Spawn 1 ready EOL-Passed I4 Engine Shipping Skid in Free Ops
    if (!guidedShift) {
      this.spawnPallet('finished_goods', 14.8, -0.8);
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

    if (next === 'boot_line') {
      this.events.onMissionChanged(
        'I4 SHIFT OBJECTIVE 01 / 04',
        `현장 주 제어반으로 이동해 <span class="hl-yellow">[E] ${specShort} 가공·조립 라인</span> 전원을 투입하거나 <span class="hl-cyan">[TAB] 관제 콘솔</span>에서 가동하십시오.`,
      );
    } else if (next === 'forklift_supply') {
      this.events.onMissionChanged(
        'I4 SHIFT OBJECTIVE 02 / 04',
        '입고 도크의 <span class="hl-cyan">지게차 [F]</span>에 탑승해 <span class="hl-green">알루미늄 주조 실린더 블록 팔레트</span>를 적재하고 <span class="hl-yellow">OP-10 투입 호퍼</span>로 운반하십시오.',
      );
    } else if (next === 'resolve_incident') {
      this.events.onMissionChanged(
        'I4 SHIFT OBJECTIVE 03 / 04',
        '가공 설비 경보 발생! <span class="hl-red">OP-10 CNC 스핀들 과열 셀</span>에서 현장 냉각 정비([E])하거나 <span class="hl-cyan">2층 관제실 / SCADA</span>에서 복구하십시오.',
      );
    } else if (next === 'ship_quota') {
      this.events.onMissionChanged(
        'I4 SHIFT OBJECTIVE 04 / 04',
        `OP-80 콜드테스트를 통과한 <span class="hl-yellow">${specShort} 완조립 엔진 스키드</span>를 <span class="hl-green">출하 트럭 도크</span>로 운반해 할당량(${this.quotaTarget}기)을 완수하십시오.`,
      );
    } else {
      this.events.onMissionChanged(
        `FREE OPS // ${specShort}`,
        'I4 엔진 양산 자유 근무 중 — <span class="hl-green">알루미늄 블록 보충</span>, <span class="hl-red">CNC·로봇 정비</span>, <span class="hl-yellow">완조립 엔진 출하</span>로 수익을 극대화하십시오.',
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

    // Higher unit margin for R&D Lab certified custom engine specs!
    const payout = this.activeSpec.fromLabCertification ? 4200 : 3600;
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
        this.spawnPallet('finished_goods', 14.8, -0.8);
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
      return '경보: OP-10 5축 CNC 보링 스핀들 과열 정지 — 현장 절삭유 냉각([E]) 또는 관제 냉각 분사 필요';
    }
    if (assembly.fault === 'jam') {
      return '경보: OP-30 16V 헤드 볼트 너트러너 토크 걸림 — 현장 제어반([E]) 또는 관제 원격 리셋 필요';
    }
    if (assembly.fault === 'calibration') {
      return '경보: OP-30 크랭크·피스톤 조립 로봇 위상 오차 — 즉시 원점 캘리브레이션 리셋 필요';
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
        x: -11.4,
        z: 0.45,
        color: 'green',
        label: 'OP-10 주조 블록 투입 호퍼',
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
        x: -8.2,
        z: -0.75,
        color: 'yellow',
        label: '주 I4 엔진 라인 제어반',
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
        x: 14.2,
        z: -0.8,
        color: 'cyan',
        label: 'OP-80 완조립 엔진 출고 대기',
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
        this.particles.emitOverheatSteam(new THREE.Vector3(-5.4, 2.7, -3.0), 3);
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

    // Spawn raw A356-T6 aluminum cylinder block casting onto transfer conveyor
    if (this.linePowered && !anyFault && this.hopperCount > 0) {
      this.spawnTimer -= dt * this.lineSpeed;
      const entryBlocked = this.workpieces.some((w) => w.progress < 0.21);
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

    // Advance engine blocks along conveyor (x = -10.2 to +13.0 -> 23.2m span)
    const startX = -10.2;
    const endX = 13.0;
    cnc.isWorking = false;
    assembly.isWorking = false;
    dressup.isWorking = false;
    eol.isWorking = false;

    const completed: WorkpieceItem[] = [];

    for (const wp of this.workpieces) {
      const ahead = this.workpieces.find(
        (other) =>
          other.id !== wp.id &&
          other.progress > wp.progress &&
          other.progress - wp.progress < 0.16,
      );

      let holdAtStation = false;

      // OP-10: 5-Axis CNC Bore Honing & Deck Milling at progress ~ 0.207 (x ~ -5.4)
      if (!wp.processedCnc && wp.progress >= 0.195 && wp.progress <= 0.23) {
        if (cnc.fault !== 'none') {
          holdAtStation = true;
        } else {
          cnc.isWorking = true;
          wp.cycleHold = (wp.cycleHold ?? 0) + dt * this.lineSpeed;
          holdAtStation = wp.cycleHold < 0.85;

          this.sparkAccum += dt;
          if (this.sparkAccum > 0.1) {
            this.sparkAccum = 0;
            this.particles.emitWeldingSparks(new THREE.Vector3(-5.4, 1.45, -3.0), 4);
            this.sound.playWeldCrackle();
          }

          if (!holdAtStation) {
            wp.processedCnc = true;
            wp.cycleHold = 0;
            wp.stage = 'machined_block';
            this.world.applyWorkpieceStageVisual(
              wp.mesh,
              wp.stage,
              this.activeSpec.aspiration,
            );
            cnc.temp = Math.min(105, cnc.temp + (this.lineSpeed > 1.2 ? 16 : 9));
            if (cnc.temp >= 96) {
              cnc.fault = 'overheat';
            }
            this.sound.playPressImpact();
            this.events.onCameraShake(0.08);
          }
        }
      }

      // OP-30: 6-Axis Crank, Pistons & 16V Cylinder Head Assembly at progress ~ 0.474 (x ~ +0.8)
      if (!wp.processedAssembly && wp.progress >= 0.46 && wp.progress <= 0.5) {
        if (assembly.fault !== 'none') {
          holdAtStation = true;
        } else {
          assembly.isWorking = true;
          wp.cycleHold = (wp.cycleHold ?? 0) + dt * this.lineSpeed;
          holdAtStation = wp.cycleHold < 0.9;

          this.sparkAccum += dt;
          if (this.sparkAccum > 0.08) {
            this.sparkAccum = 0;
            const tipPos = new THREE.Vector3();
            this.world.robotToolTip.getWorldPosition(tipPos);
            this.particles.emitWeldingSparks(tipPos, 5);
            this.sound.playWeldCrackle();
          }

          if (!holdAtStation) {
            wp.processedAssembly = true;
            wp.cycleHold = 0;
            wp.stage = 'long_block_assy';
            this.world.applyWorkpieceStageVisual(
              wp.mesh,
              wp.stage,
              this.activeSpec.aspiration,
            );
            this.sound.playCargoClank();
          }
        }
      }

      // OP-70: Timing Drive, Intake GDI & Turbo/NA Dress-Up Gantry at progress ~ 0.715 (x ~ +6.4)
      if (!wp.processedDressUp && wp.progress >= 0.7 && wp.progress <= 0.74) {
        dressup.isWorking = true;
        wp.cycleHold = (wp.cycleHold ?? 0) + dt * this.lineSpeed;
        holdAtStation = wp.cycleHold < 0.55;

        if (!holdAtStation) {
          wp.processedDressUp = true;
          wp.cycleHold = 0;
          wp.stage = 'dressed_i4_engine';
          this.world.applyWorkpieceStageVisual(
            wp.mesh,
            wp.stage,
            this.activeSpec.aspiration,
          );
        }
      }

      // OP-80: EOL Cold-Test Spin & Compression Leak Inspection at progress ~ 0.922 (x ~ +11.2)
      if (!wp.processedEol && wp.progress >= 0.905 && wp.progress <= 0.945) {
        eol.isWorking = true;
        wp.cycleHold = (wp.cycleHold ?? 0) + dt * this.lineSpeed;
        holdAtStation = wp.cycleHold < 0.65;

        const pulley = wp.mesh.getObjectByName('spin_pulley');
        if (pulley) pulley.rotation.x += dt * 32;

        if (!holdAtStation) {
          wp.processedEol = true;
          wp.cycleHold = 0;
          wp.stage = 'tested_i4_engine';
          this.world.applyWorkpieceStageVisual(
            wp.mesh,
            wp.stage,
            this.activeSpec.aspiration,
          );
          this.sound.playObjectiveChime();
        }
      }

      if (this.linePowered && !holdAtStation && !ahead && !anyFault) {
        wp.progress += dt * 0.088 * this.lineSpeed;
      }

      const wx = THREE.MathUtils.lerp(startX, endX, Math.min(1, wp.progress));
      wp.mesh.position.set(wx, 0.85, -3.0);

      if (wp.progress >= 1.0) {
        completed.push(wp);
      }
    }

    // Offload EOL-Passed I4 Engines onto Engine Shipping Cradles at Staging Pad
    for (const done of completed) {
      this.world.group.remove(done.mesh);
      this.workpieces = this.workpieces.filter((w) => w.id !== done.id);

      const existingReady = this.pallets.filter(
        (p) => p.kind === 'finished_goods' && !p.pickedUp,
      ).length;
      const slotRow = existingReady % 3;
      const slotCol = Math.floor(existingReady / 3) % 2;
      this.spawnPallet('finished_goods', 14.3 + slotCol * 1.6, -2.2 + slotRow * 1.45);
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
