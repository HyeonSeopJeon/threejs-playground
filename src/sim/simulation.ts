import * as THREE from 'three';
import { IndustrialSoundEngine } from '../audio/sound';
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
      id: 'press',
      name: '800T 유압 스탬핑 프레스 #1',
      shortName: '유압 프레스 #1',
      position: new THREE.Vector3(-4.2, 0, -3.0),
      interactPos: new THREE.Vector3(-4.2, 0, -0.8),
      temp: 38,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
    {
      id: 'welder',
      name: '6축 아크 용접 로봇 셀 #2',
      shortName: '용접 로봇 #2',
      position: new THREE.Vector3(2.8, 0, -3.0),
      interactPos: new THREE.Vector3(2.8, 0, -0.8),
      temp: 34,
      health: 100,
      fault: 'none',
      cycleProgress: 0,
      isWorking: false,
    },
    {
      id: 'quality',
      name: '레이저 품질 검사 · 도장 부스 #3',
      shortName: '품질 검사 부스',
      position: new THREE.Vector3(9.2, 0, -3.0),
      interactPos: new THREE.Vector3(9.2, 0, -0.8),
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
  private spawnTimer = 1.2;
  private pressStampAnim = 0;
  private weldSparkAccum = 0;
  private steamAccum = 0;
  private randomFaultCooldown = 28;
  private shiftCompletionShown = false;

  constructor(
    private world: FactoryWorld,
    private particles: IndustrialParticles,
    private sound: IndustrialSoundEngine,
    private events: SimulationEvents,
  ) {}

  public startSession(guidedShift: boolean): void {
    // Clear existing dynamic meshes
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

    // Spawn initial Raw Steel Pallets at West Dock
    this.spawnPallet('raw_steel', -15.6, 8.2);
    this.spawnPallet('raw_steel', -15.6, 11.4);

    // Spawn 1 ready Finished Machinery Pallet at East Outbound Staging Pad so shipping bay is immediately engaging too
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

    if (next === 'boot_line') {
      this.events.onMissionChanged(
        'SHIFT OBJECTIVE 01 / 04',
        '현장 주 제어반으로 이동해 <span class="hl-yellow">[E] 주 조립 라인</span> 전원을 투입하거나 <span class="hl-cyan">[TAB] 관제 콘솔</span>에서 가동하십시오.',
      );
    } else if (next === 'forklift_supply') {
      this.events.onMissionChanged(
        'SHIFT OBJECTIVE 02 / 04',
        '입고 도크의 <span class="hl-cyan">지게차 [F]</span>에 탑승해 <span class="hl-green">강철 빌렛 팔레트</span>를 적재하고 <span class="hl-yellow">투입 호퍼</span>로 운반하십시오.',
      );
    } else if (next === 'resolve_incident') {
      this.events.onMissionChanged(
        'SHIFT OBJECTIVE 03 / 04',
        '설비 경보 발생! <span class="hl-red">이상 발생 설비</span> 제어반에서 현장 수리([E])하거나 <span class="hl-cyan">2층 관제실 / SCADA</span>에서 복구하십시오.',
      );
    } else if (next === 'ship_quota') {
      this.events.onMissionChanged(
        'SHIFT OBJECTIVE 04 / 04',
        `라인 우측에 적재된 <span class="hl-yellow">완제품 팔레트</span>를 <span class="hl-green">출하 트럭 도크</span>로 운반하여 할당량(${this.quotaTarget}대)을 완수하십시오.`,
      );
    } else {
      this.events.onMissionChanged(
        'FREE OPERATIONS // PLANT 04',
        '자유 교대 근무 중 — <span class="hl-green">원자재 보충</span>, <span class="hl-red">설비 과열·걸림 정비</span>, <span class="hl-yellow">완제품 출하</span>로 수익을 극대화하십시오.',
      );
    }
  }

  public spawnPallet(kind: PalletKind, x: number, z: number): CargoPallet {
    const mesh = this.world.createCargoPalletMesh(kind);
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
    this.addRevenue(250 * units);
    this.ensureRawDockSupply();

    if (this.phase === 'forklift_supply') {
      // Advance to Stage 3: trigger a dramatic industrial fault to teach repair / SCADA response!
      this.triggerDrillFault('overheat');
      this.setPhase('resolve_incident');
    }
  }

  public deliverFinishedUnitToShipping(): void {
    this.shippedCount += 1;
    this.sound.playCargoClank();
    this.particles.emitDispatchBurst(new THREE.Vector3(14.5, 0.8, 9.5));
    this.addRevenue(2400);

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

  public repairMachine(id: 'press' | 'welder'): boolean {
    const m = this.machines.find((item) => item.id === id);
    if (!m) return false;

    const hadFault = m.fault !== 'none' || m.temp > 70;
    m.fault = 'none';
    if (id === 'press') {
      m.temp = Math.max(36, m.temp - 42);
    }
    m.health = Math.min(100, m.health + 25);

    if (hadFault) {
      this.repairsCompleted += 1;
      this.sound.playRepairDone();
      this.addRevenue(350);
    }

    if (
      this.phase === 'resolve_incident' &&
      this.machines.every((mach) => mach.fault === 'none')
    ) {
      // Ensure at least 1 finished pallet is ready or nearly ready so Phase 4 flows smoothly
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
    const press = this.machines.find((m) => m.id === 'press')!;
    const welder = this.machines.find((m) => m.id === 'welder')!;

    if (prefer === 'overheat' || (!prefer && Math.random() < 0.55)) {
      press.temp = 99;
      press.fault = 'overheat';
    } else {
      welder.fault = Math.random() < 0.6 ? 'jam' : 'calibration';
    }
  }

  public getActiveFaultMessage(): string | null {
    const press = this.machines.find((m) => m.id === 'press')!;
    const welder = this.machines.find((m) => m.id === 'welder')!;

    if (press.fault === 'overheat') {
      return '경보: #1 800T 유압 프레스 과열 정지 — 현장 냉각 밸브 조작([E]) 또는 관제 냉각 분사 필요';
    }
    if (welder.fault === 'jam') {
      return '경보: #2 용접 로봇 셀 컨베이어 걸림 — 현장 제어반([E]) 또는 관제 원격 리셋 필요';
    }
    if (welder.fault === 'calibration') {
      return '경보: #2 6축 용접 토치 서보 오차 발생 — 즉시 캘리브레이션 리셋 필요';
    }
    return null;
  }

  public computeActiveWaypoint(params: {
    inForklift: boolean;
    forkliftLoadedKind: PalletKind | null;
    operatorCarryingKind: PalletKind | null;
  }): WaypointInfo | null {
    // Priority 1: Active Machine Fault always highlights red!
    const faulted = this.machines.find((m) => m.fault !== 'none');
    if (faulted) {
      return {
        x: faulted.interactPos.x,
        z: faulted.interactPos.z,
        color: 'red',
        label: `${faulted.shortName} 수리`,
      };
    }

    // Priority 2: Carrying cargo -> direct player straight to the right drop-off zone!
    const carried = params.inForklift
      ? params.forkliftLoadedKind
      : params.operatorCarryingKind;

    if (carried === 'raw_steel') {
      return {
        x: -11.4,
        z: 0.45,
        color: 'green',
        label: '원자재 투입 호퍼 하역',
      };
    }
    if (carried === 'finished_goods') {
      return {
        x: 14.2,
        z: 9.5,
        color: 'yellow',
        label: '출하 트럭 도크 하역',
      };
    }

    // Priority 3: Mission Phase Objectives
    if (this.phase === 'boot_line' && !this.linePowered) {
      return {
        x: -7.8,
        z: -0.75,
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
          label: '원자재 팔레트 적재',
        };
      }
    }

    const finishedPal = this.pallets.find((p) => p.kind === 'finished_goods' && !p.pickedUp);
    if (finishedPal) {
      return {
        x: finishedPal.position.x,
        z: finishedPal.position.z,
        color: 'yellow',
        label: '완제품 팔레트 상차',
      };
    }

    if (this.phase === 'ship_quota') {
      return {
        x: 14.2,
        z: -0.8,
        color: 'cyan',
        label: '완제품 생산 출고 대기',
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
    welderActive: boolean;
    pressOverheated: boolean;
    welderFaulted: boolean;
    outboundReadyCount: number;
  } {
    this.elapsedSeconds += dt;

    const press = this.machines.find((m) => m.id === 'press')!;
    const welder = this.machines.find((m) => m.id === 'welder')!;

    // Passive thermal & fault degradation dynamics
    if (press.fault === 'overheat') {
      press.health = Math.max(25, press.health - dt * 1.4);
      this.steamAccum += dt;
      if (this.steamAccum > 0.14) {
        this.steamAccum = 0;
        this.particles.emitOverheatSteam(new THREE.Vector3(-4.2, 2.7, -3.0), 3);
      }
    } else {
      const coolRate = this.linePowered ? 1.8 : 4.2;
      press.temp = Math.max(32, press.temp - dt * coolRate);
    }

    if (welder.fault !== 'none') {
      welder.health = Math.max(25, welder.health - dt * 1.2);
    }

    // Periodic random incidents during active production (Free Ops or High Overdrive)
    const anyFault = press.fault !== 'none' || welder.fault !== 'none';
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

    // Press Ram Stamping Animation
    if (this.pressStampAnim > 0) {
      this.pressStampAnim = Math.max(0, this.pressStampAnim - dt * 2.6);
      const slam = Math.sin(this.pressStampAnim * Math.PI);
      this.world.pressRam.position.y = 2.15 - slam * 1.02;
    } else {
      this.world.pressRam.position.y = 2.15;
    }

    // Spawn new raw billet from Hopper onto Conveyor
    if (this.linePowered && !anyFault && this.hopperCount > 0) {
      this.spawnTimer -= dt * this.lineSpeed;
      const entryBlocked = this.workpieces.some((w) => w.progress < 0.22);
      if (this.spawnTimer <= 0 && !entryBlocked) {
        this.hopperCount -= 1;
        this.spawnTimer = 4.2;
        const mesh = this.world.createWorkpieceMesh('raw_billet');
        this.world.group.add(mesh);
        this.workpieces.push({
          id: this.nextWorkpieceId++,
          progress: 0,
          stage: 'raw_billet',
          processedPress: false,
          processedWelder: false,
          processedQuality: false,
          mesh,
        });
      }
    }

    // Advance workpieces along conveyor (x = -10.2 to +12.8)
    const startX = -10.2;
    const endX = 12.8;
    welder.isWorking = false;
    press.isWorking = false;

    const completed: WorkpieceItem[] = [];

    for (let i = 0; i < this.workpieces.length; i++) {
      const wp = this.workpieces[i];

      // Prevent colliding into workpiece ahead
      const ahead = this.workpieces.find(
        (other) => other.id !== wp.id && other.progress > wp.progress && other.progress - wp.progress < 0.17,
      );

      let holdAtStation = false;

      // Station 1: Hydraulic Press at progress ~ 0.26 (x ~ -4.2)
      if (!wp.processedPress && wp.progress >= 0.255) {
        if (press.fault !== 'none') {
          holdAtStation = true;
        } else {
          wp.processedPress = true;
          wp.stage = 'stamped_chassis';
          this.world.applyWorkpieceStageVisual(wp.mesh, wp.stage);
          this.pressStampAnim = 1.0;
          press.isWorking = true;
          press.temp = Math.min(105, press.temp + (this.lineSpeed > 1.2 ? 17 : 10));
          if (press.temp >= 96) {
            press.fault = 'overheat';
          }
          this.sound.playPressImpact();
          this.events.onCameraShake(0.16);
        }
      }

      // Station 2: 6-Axis Welding Robot at progress ~ 0.565 (x ~ +2.8)
      if (!wp.processedWelder && wp.progress >= 0.54 && wp.progress <= 0.59) {
        if (welder.fault !== 'none') {
          holdAtStation = true;
        } else {
          welder.isWorking = true;
          wp.cycleHold = (wp.cycleHold ?? 0) + dt * this.lineSpeed;
          holdAtStation = wp.cycleHold < 0.95;

          this.weldSparkAccum += dt;
          if (this.weldSparkAccum > 0.07) {
            this.weldSparkAccum = 0;
            const sparkPos = new THREE.Vector3();
            this.world.robotTorchTip.getWorldPosition(sparkPos);
            this.particles.emitWeldingSparks(sparkPos, 7);
            this.sound.playWeldCrackle();
          }

          if (!holdAtStation) {
            wp.processedWelder = true;
            wp.stage = 'welded_module';
            this.world.applyWorkpieceStageVisual(wp.mesh, wp.stage);
          }
        }
      }

      // Station 3: Quality & Coating Booth at progress ~ 0.84 (x ~ +9.2)
      if (!wp.processedQuality && wp.progress >= 0.84) {
        wp.processedQuality = true;
        wp.stage = 'finished_unit';
        this.world.applyWorkpieceStageVisual(wp.mesh, wp.stage);
      }

      if (this.linePowered && !holdAtStation && !ahead && !anyFault) {
        wp.progress += dt * 0.082 * this.lineSpeed;
      }

      const wx = THREE.MathUtils.lerp(startX, endX, Math.min(1, wp.progress));
      wp.mesh.position.set(wx, 0.85, -3.0);

      if (wp.progress >= 1.0) {
        completed.push(wp);
      }
    }

    // Convert finished conveyor items into outbound pallets at Staging Pad
    for (const done of completed) {
      this.world.group.remove(done.mesh);
      this.workpieces = this.workpieces.filter((w) => w.id !== done.id);

      const existingReady = this.pallets.filter(
        (p) => p.kind === 'finished_goods' && !p.pickedUp,
      ).length;
      const slotRow = existingReady % 3;
      const slotCol = Math.floor(existingReady / 3) % 2;
      this.spawnPallet('finished_goods', 14.3 + slotCol * 1.6, -2.2 + slotRow * 1.45);
      this.addRevenue(600);
    }

    const outboundReadyCount = this.pallets.filter(
      (p) => p.kind === 'finished_goods' && !p.pickedUp,
    ).length;

    const beltRunning = this.linePowered && !anyFault;
    return {
      effectiveBeltSpeed: beltRunning ? this.lineSpeed : 0,
      welderActive: welder.isWorking,
      pressOverheated: press.fault === 'overheat',
      welderFaulted: welder.fault !== 'none',
      outboundReadyCount,
    };
  }
}

declare module '../types' {
  interface WorkpieceItem {
    cycleHold?: number;
  }
}
