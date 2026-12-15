import * as THREE from 'three';

export type CameraMode =
  | 'chase_near'
  | 'chase_far'
  | 'tactical_high'
  | 'cctv_1'
  | 'cctv_2'
  | 'cctv_3'
  | 'cctv_4';

export type MachineId = 'cnc' | 'assembly' | 'dressup' | 'eol';

export type FaultType = 'none' | 'overheat' | 'jam' | 'calibration';

export interface MachineState {
  id: MachineId;
  name: string;
  shortName: string;
  position: THREE.Vector3;
  interactPos: THREE.Vector3;
  temp: number; // 25..110 C
  health: number; // 0..100
  fault: FaultType;
  cycleProgress: number; // 0..1
  isWorking: boolean;
}

export type WorkpieceStage =
  | 'raw_block_casting'
  | 'machined_block'
  | 'long_block_assy'
  | 'dressed_i4_engine'
  | 'tested_i4_engine';

export interface WorkpieceItem {
  id: number;
  progress: number; // 0..1 along conveyor line (x = -10.2 to +12.8)
  stage: WorkpieceStage;
  processedCnc: boolean;
  processedAssembly: boolean;
  processedDressUp: boolean;
  processedEol: boolean;
  cycleHold?: number;
  mesh: THREE.Group;
}

export type PalletKind = 'raw_steel' | 'finished_goods';

export interface CargoPallet {
  id: number;
  kind: PalletKind;
  units: number; // 1..3
  position: THREE.Vector3;
  rotationY: number;
  pickedUp: boolean;
  mesh: THREE.Group;
}

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  label?: string;
}

export type MissionPhaseId =
  | 'boot_line'
  | 'forklift_supply'
  | 'resolve_incident'
  | 'ship_quota'
  | 'free_shift';

export interface WaypointInfo {
  x: number;
  z: number;
  color: 'yellow' | 'green' | 'red' | 'cyan';
  label: string;
  radius?: number;
}

export interface InputState {
  moveX: number; // -1..1 (left/right)
  moveY: number; // -1..1 (back/forward, +1 is forward)
  sprint: boolean;
  brake: boolean;
  cameraYawDelta: number;
  cameraPitchDelta: number;
}

export interface InteractionOption {
  id: string;
  keyHint: string;
  mobileLabel: string;
  title: string;
  subtitle: string;
  accent: 'amber' | 'green' | 'red' | 'cyan';
  holdDuration?: number; // seconds, 0 or undefined = instant
  execute: () => void;
}
