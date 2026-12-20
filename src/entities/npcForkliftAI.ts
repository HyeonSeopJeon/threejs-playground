import * as THREE from 'three';
import { FactorySimulation } from '../sim/simulation';
import { CargoPallet, ColliderBox } from '../types';
import { FactoryWorld } from '../world/factory';
import { HeavyForklift } from './forklift';

type NpcState =
  | 'idle'
  | 'to_raw_pallet'
  | 'loading_raw'
  | 'to_hopper'
  | 'unloading_raw'
  | 'to_finished_pallet'
  | 'loading_finished'
  | 'to_shipping'
  | 'unloading_finished';

interface Waypoint {
  x: number;
  z: number;
}

/**
 * Autonomous NPC logistics forklift controller for PLANT 04.
 * Routes orthogonally via the central highway (z = 5.5) to supply raw cylinder block
 * pallets to Line A's Hopper and ship finished I4 engines from Line C's Staging Pad.
 * Yields immediately whenever the player boards with [F].
 */
export class NpcForkliftController {
  public enabled = true;
  public state: NpcState = 'idle';
  public statusText = 'NPC 자동공급 대기';

  private waypoints: Waypoint[] = [];
  private targetPalletId: number | null = null;
  private dwellTimer = 0;
  private graceTimer = 0;
  private stuckTimer = 0;
  private wasOccupied = false;

  private readonly HIGHWAY_Z = 5.5;
  private readonly SHIPPING_DROP = { x: 14.2, z: 8.8 };

  constructor() {}

  public reset(): void {
    this.state = 'idle';
    this.waypoints = [];
    this.targetPalletId = null;
    this.dwellTimer = 0;
    this.graceTimer = 0;
    this.stuckTimer = 0;
    this.statusText = this.enabled ? 'NPC 자동공급 대기' : '수동 운전 대기 (NPC OFF)';
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (!next) {
      this.waypoints = [];
      this.state = 'idle';
      this.statusText = 'NPC 자동공급 OFF (수동 모드)';
    } else {
      this.statusText = 'NPC 자동공급 대기';
    }
  }

  private pushHighwayRoute(
    forklift: HeavyForklift,
    destX: number,
    destZ: number,
    eastCorridor = false,
  ): Waypoint[] {
    const curX = forklift.position.x;
    const curZ = forklift.position.z;
    const route: Waypoint[] = [];

    if (Math.abs(curZ - this.HIGHWAY_Z) > 0.9) {
      // Exit south clean room via east corridor if currently deep in South shop
      if (curZ > 8.4 && curX < 13.8) {
        route.push({ x: 14.5, z: curZ });
      }
      route.push({ x: eastCorridor && curZ > 8.4 ? 14.5 : curX, z: this.HIGHWAY_Z });
    }

    if (eastCorridor && destZ > 8.4 && destX < 13.8) {
      route.push({ x: 14.5, z: this.HIGHWAY_Z });
      route.push({ x: 14.5, z: Math.min(13.8, destZ) });
    } else {
      route.push({ x: destX, z: this.HIGHWAY_Z });
    }
    route.push({ x: destX, z: destZ });
    return route;
  }

  public update(
    dt: number,
    time: number,
    forklift: HeavyForklift,
    sim: FactorySimulation,
    world: FactoryWorld,
    colliders: ColliderBox[],
  ): { npcDriving: boolean; reversing: boolean } {
    if (forklift.occupied) {
      this.wasOccupied = true;
      this.graceTimer = 1.2;
      this.stuckTimer = 0;
      forklift.npcControlled = false;
      this.statusText = '플레이어 직접 운전 중';
      return { npcDriving: false, reversing: false };
    }

    if (this.wasOccupied) {
      this.wasOccupied = false;
      this.waypoints = [];
      this.state = 'idle';
    }

    if (!this.enabled) {
      forklift.npcControlled = false;
      this.statusText = 'NPC 자동공급 OFF (수동 모드)';
      return { npcDriving: false, reversing: false };
    }

    if (this.graceTimer > 0) {
      this.graceTimer -= dt;
      forklift.npcControlled = false;
      this.statusText = 'NPC 자동운행 복귀 대기';
      return { npcDriving: false, reversing: false };
    }

    forklift.npcControlled = true;

    // If holding a pallet when transitioning from player exit, resume delivery immediately!
    if (this.state === 'idle' && forklift.loadedPallet) {
      if (forklift.loadedPallet.kind === 'raw_steel') {
        const drop = world.hopperDropPos;
        this.waypoints = this.pushHighwayRoute(forklift, drop.x, drop.z + 0.55);
        this.state = 'to_hopper';
      } else {
        this.waypoints = this.pushHighwayRoute(
          forklift,
          this.SHIPPING_DROP.x,
          this.SHIPPING_DROP.z,
          true,
        );
        this.state = 'to_shipping';
      }
    }

    // Decide next job while idle
    if (this.state === 'idle') {
      const needRaw =
        (sim.linePowered || sim.phase === 'forklift_supply') && sim.hopperCount <= 4;

      if (needRaw) {
        sim.ensureRawDockSupply();
        const rawPal = this.findNearestPallet(sim.pallets, 'raw_steel', forklift);
        if (rawPal) {
          this.targetPalletId = rawPal.id;
          this.waypoints = this.pushHighwayRoute(
            forklift,
            rawPal.position.x,
            rawPal.position.z - 1.4,
          );
          this.state = 'to_raw_pallet';
          this.statusText = '원자재 블록 상차 이동 중';
        }
      } else if (sim.linePowered || sim.phase === 'ship_quota') {
        const finPal = this.findNearestPallet(sim.pallets, 'finished_goods', forklift);
        if (finPal) {
          this.targetPalletId = finPal.id;
          const isSouthShop = finPal.position.z > 8.2;
          const approachZ = isSouthShop
            ? Math.min(14.5, finPal.position.z)
            : Math.min(3.0, finPal.position.z + 1.4);
          this.waypoints = this.pushHighwayRoute(
            forklift,
            isSouthShop ? Math.min(14.5, finPal.position.x + 1.1) : finPal.position.x,
            approachZ,
            isSouthShop,
          );
          this.state = 'to_finished_pallet';
          this.statusText = '완조립 엔진 픽업 이동 중';
        } else {
          this.statusText = 'NPC 자동공급 대기 (호퍼 충분)';
        }
      } else {
        this.statusText = 'NPC 자동공급 대기 (라인 정지)';
      }

      if (this.state === 'idle') {
        forklift.applyAutopilotDrive(dt, time, 0, 0, colliders);
        return { npcDriving: false, reversing: false };
      }
    }

    // Handle loading / unloading dwells
    if (
      this.state === 'loading_raw' ||
      this.state === 'unloading_raw' ||
      this.state === 'loading_finished' ||
      this.state === 'unloading_finished'
    ) {
      forklift.applyAutopilotDrive(dt, time, 0, 0, colliders);
      this.dwellTimer += dt;
      if (this.dwellTimer >= 0.55) {
        this.dwellTimer = 0;
        this.completeDwellAction(forklift, sim, world);
      }
      return { npcDriving: true, reversing: false };
    }

    // Drive along orthogonal highway waypoint queue
    const target = this.waypoints[0];
    if (!target) {
      this.onArrived(forklift, sim, world);
      return { npcDriving: true, reversing: false };
    }

    const dx = target.x - forklift.position.x;
    const dz = target.z - forklift.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.72) {
      this.waypoints.shift();
      this.stuckTimer = 0;
      if (this.waypoints.length === 0) {
        this.onArrived(forklift, sim, world);
      }
      return { npcDriving: true, reversing: false };
    }

    const desiredHeading = Math.atan2(dx, dz);
    let angleDiff = ((desiredHeading - forklift.heading + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    if (Math.abs(angleDiff) > 0.35) {
      // Smooth pivot turn before accelerating
      const step = Math.sign(angleDiff) * Math.min(Math.abs(angleDiff), dt * 2.5);
      forklift.heading += step;
      forklift.applyAutopilotDrive(dt, time, 0.0, Math.sign(angleDiff) * 0.45, colliders);
      return { npcDriving: true, reversing: false };
    }

    const targetSpd = dist < 2.2 ? Math.max(1.8, dist * 1.4) : 4.6;
    const steer = THREE.MathUtils.clamp(angleDiff * 1.6, -0.5, 0.5);
    const { blocked } = forklift.applyAutopilotDrive(dt, time, targetSpd, steer, colliders);

    if (blocked) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 2.2 && this.stuckTimer < 4.5) {
        // Gentle lateral nudge back toward central highway
        const dirToHw = this.HIGHWAY_Z > forklift.position.z ? 1 : -1;
        forklift.position.z = THREE.MathUtils.clamp(
          forklift.position.z + dirToHw * dt * 1.5,
          -9,
          15,
        );
      } else if (this.stuckTimer >= 4.5) {
        // Skip blocked intermediate waypoint so NPC never freezes forever
        this.stuckTimer = 0;
        this.waypoints.shift();
        if (this.waypoints.length === 0) {
          this.onArrived(forklift, sim, world);
        }
      }
    } else {
      this.stuckTimer = 0;
    }

    return { npcDriving: true, reversing: false };
  }

  private onArrived(
    forklift: HeavyForklift,
    sim: FactorySimulation,
    world: FactoryWorld,
  ): void {
    this.dwellTimer = 0;
    if (this.state === 'to_raw_pallet') {
      this.state = 'loading_raw';
      this.statusText = '원자재 블록 팔레트 적재 중';
    } else if (this.state === 'to_hopper') {
      this.state = 'unloading_raw';
      this.statusText = '가공A 투입 호퍼 하역 중';
    } else if (this.state === 'to_finished_pallet') {
      this.state = 'loading_finished';
      this.statusText = '완조립 엔진 스키드 상차 중';
    } else if (this.state === 'to_shipping') {
      this.state = 'unloading_finished';
      this.statusText = '출하 트럭 도크 적재 중';
    } else {
      this.state = 'idle';
      this.statusText = 'NPC 자동공급 대기';
    }

    // Re-sync safety in case pallet disappeared before arrival
    if (
      (this.state === 'loading_raw' || this.state === 'loading_finished') &&
      this.targetPalletId !== null &&
      !sim.pallets.some((p) => p.id === this.targetPalletId && !p.pickedUp)
    ) {
      this.state = 'idle';
      this.targetPalletId = null;
      this.statusText = 'NPC 자동공급 대기';
    }
    void forklift;
    void world;
  }

  private completeDwellAction(
    forklift: HeavyForklift,
    sim: FactorySimulation,
    world: FactoryWorld,
  ): void {
    if (this.state === 'loading_raw') {
      const pal = sim.pallets.find((p) => p.id === this.targetPalletId && !p.pickedUp);
      if (pal) {
        forklift.attachPallet(pal);
        const drop = world.hopperDropPos;
        this.waypoints = this.pushHighwayRoute(forklift, drop.x, drop.z + 0.55);
        this.state = 'to_hopper';
        this.statusText = '가공A 호퍼로 블록 이송 중';
      } else {
        this.state = 'idle';
      }
      this.targetPalletId = null;
      return;
    }

    if (this.state === 'unloading_raw') {
      const pal = forklift.loadedPallet;
      if (pal) {
        forklift.loadedPallet = null;
        sim.removePallet(pal);
        sim.deliverRawUnitsToHopper(pal.units);
      }
      this.state = 'idle';
      this.statusText = '블록 공급 완료 · 대기';
      return;
    }

    if (this.state === 'loading_finished') {
      const pal = sim.pallets.find((p) => p.id === this.targetPalletId && !p.pickedUp);
      if (pal) {
        forklift.attachPallet(pal);
        this.waypoints = this.pushHighwayRoute(
          forklift,
          this.SHIPPING_DROP.x,
          this.SHIPPING_DROP.z,
          true,
        );
        this.state = 'to_shipping';
        this.statusText = '출하 도크로 엔진 이송 중';
      } else {
        this.state = 'idle';
      }
      this.targetPalletId = null;
      return;
    }

    if (this.state === 'unloading_finished') {
      const pal = forklift.loadedPallet;
      if (pal) {
        forklift.loadedPallet = null;
        sim.removePallet(pal);
        sim.deliverFinishedUnitToShipping();
      }
      this.state = 'idle';
      this.statusText = '완조립 엔진 출하 완료 · 대기';
    }
  }

  private findNearestPallet(
    pallets: CargoPallet[],
    kind: CargoPallet['kind'],
    forklift: HeavyForklift,
  ): CargoPallet | null {
    let best: CargoPallet | null = null;
    let bestDist = Infinity;
    for (const p of pallets) {
      if (p.kind !== kind || p.pickedUp) continue;
      const d = Math.hypot(p.position.x - forklift.position.x, p.position.z - forklift.position.z);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }
}
