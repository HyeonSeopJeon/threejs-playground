import * as THREE from 'three';
import {
  EngineSubAssemblyId,
  I4_SUB_ASSEMBLIES,
  I4Engine3DModel,
} from '../engine/i4Model';
import { AspirationMode, I4EngineSimulator } from '../engine/i4Physics';
import { ASSEMBLY_RULES } from './peTypes';

export class PEAssembly3DView {
  public readonly root = new THREE.Group();
  private engineModel: I4Engine3DModel;
  private dummySim = new I4EngineSimulator();

  private sequence: EngineSubAssemblyId[] = [];
  private activeStepIndex = 8; // 0..8 (number of steps assembled = activeStepIndex + 1)
  private insertAnimT = 1; // 0 -> 1 animation for the current step's part flying in
  public isPlaying = false;
  private playTimer = 0;
  private aspiration: AspirationMode = 'turbo';

  private insertionGuideArrow!: THREE.Group;

  constructor(scene: THREE.Scene) {
    scene.add(this.root);

    // Mount the real 9-subassembly I4 Engine 3D model inside our PE Assembly viewport root
    const tempHolder = new THREE.Scene();
    this.engineModel = new I4Engine3DModel(tempHolder);
    this.root.add(this.engineModel.root);
    this.engineModel.setBlockViewMode('solid');

    // Scale slightly down so the full assembly stand fits comfortably in the PE camera frame
    this.engineModel.root.scale.setScalar(0.85);
    this.engineModel.root.position.set(0, -1.8, 0);

    // Directional Assembly Insertion Guide Arrow
    this.insertionGuideArrow = new THREE.Group();
    const arrowMat = new THREE.MeshBasicMaterial({ color: '#f3c64f' });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 12), arrowMat);
    shaft.position.y = 0.55;
    this.insertionGuideArrow.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.34, 14), arrowMat);
    tip.rotation.x = Math.PI;
    tip.position.y = 0.08;
    this.insertionGuideArrow.add(tip);
    this.insertionGuideArrow.visible = false;
    this.root.add(this.insertionGuideArrow);

    // Put pistons/crank at static TDC reference pose for clean assembly inspection
    this.dummySim.params.running = false;
    this.dummySim.params.timeScale = 0;
    this.dummySim.params.manualCycleDeg = 0;
  }

  public setAspiration(asp: AspirationMode): void {
    this.aspiration = asp;
  }

  public setSequenceAndStep(
    sequence: EngineSubAssemblyId[],
    stepIndex: number,
    animateInsertion = true,
  ): { conflictMessage: string | null } {
    this.sequence = [...sequence];
    this.activeStepIndex = Math.max(0, Math.min(sequence.length - 1, stepIndex));
    this.insertAnimT = animateInsertion ? 0 : 1;

    const currentId = this.sequence[this.activeStepIndex];
    const installedBefore = new Set(this.sequence.slice(0, this.activeStepIndex));

    const rule = ASSEMBLY_RULES.find((r) => r.id === currentId);
    let conflictMessage: string | null = null;
    if (rule) {
      if (this.activeStepIndex === 0 && currentId !== 'block') {
        conflictMessage = '베이스 지그에 실린더 블록(SUB-01)이 없어 부품을 고정할 수 없습니다!';
      } else {
        for (const req of rule.mustBeAfter) {
          if (!installedBefore.has(req)) {
            conflictMessage = rule.violationHintKo;
            break;
          }
        }
      }
    }

    this.applyVisibilityAndOffsets(conflictMessage !== null);
    return { conflictMessage };
  }

  public startDryRun(sequence: EngineSubAssemblyId[]): void {
    this.sequence = [...sequence];
    this.activeStepIndex = 0;
    this.insertAnimT = 0;
    this.isPlaying = true;
    this.playTimer = 0;
  }

  public stopDryRun(): void {
    this.isPlaying = false;
  }

  public getActiveStepIndex(): number {
    return this.activeStepIndex;
  }

  private applyVisibilityAndOffsets(hasConflict: boolean): void {
    const installedSet = new Set(this.sequence.slice(0, this.activeStepIndex + 1));
    const activeId = this.sequence[this.activeStepIndex];

    const mountGroup = this.engineModel.engineMountGroup;
    for (const spec of I4_SUB_ASSEMBLIES) {
      const child = mountGroup.getObjectByName(spec.id);
      if (!child) continue;

      const visible = installedSet.has(spec.id);
      child.visible = visible;

      if (!visible) continue;

      if (spec.id === activeId) {
        // Ease-out smooth fly-in along the part's explodeOffset insertion axis!
        const ease = 1 - Math.pow(1 - this.insertAnimT, 3);
        const dir =
          spec.explodeOffset.lengthSq() > 0.01
            ? spec.explodeOffset.clone().multiplyScalar(1.35)
            : new THREE.Vector3(0, 1.5, 0);
        child.position.copy(dir).multiplyScalar(1 - ease);

        // Position guide arrow above active assembly part while flying in
        this.insertionGuideArrow.visible = this.insertAnimT < 0.96;
        const worldPos = child.position.clone().multiplyScalar(0.85);
        this.insertionGuideArrow.position.set(worldPos.x, worldPos.y + 3.0, worldPos.z);
        const arrowColor = hasConflict ? '#df4b40' : '#f3c64f';
        this.insertionGuideArrow.children.forEach((c) => {
          ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(arrowColor);
        });
      } else {
        child.position.set(0, 0, 0);
      }
    }

    // Highlight active part (gold for valid insertion, red for collision/precedence error!)
    this.engineModel.setSelectedSubAssembly(activeId);
    if (hasConflict) {
      const activeObj = mountGroup.getObjectByName(activeId);
      activeObj?.traverse((node) => {
        if (node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial) {
          node.material.emissive.set('#df4b40');
          node.material.emissiveIntensity = 0.65;
        }
      });
    }
  }

  public update(
    dt: number,
    time: number,
    onDryRunStep?: (stepIdx: number, conflict: string | null, finished: boolean) => void,
  ): void {
    const tel = this.dummySim.step(0);
    this.engineModel.update(dt, time, tel, this.aspiration, 20, 143);

    const currentId = this.sequence[this.activeStepIndex];
    const installedBefore = new Set(this.sequence.slice(0, this.activeStepIndex));
    const rule = ASSEMBLY_RULES.find((r) => r.id === currentId);
    const hasConflict =
      (this.activeStepIndex === 0 && currentId !== 'block') ||
      Boolean(rule?.mustBeAfter.some((req) => !installedBefore.has(req)));

    if (this.insertAnimT < 1) {
      this.insertAnimT = Math.min(1, this.insertAnimT + dt * 1.35);
    }
    this.applyVisibilityAndOffsets(hasConflict);

    if (this.isPlaying && this.sequence.length > 0) {
      this.playTimer += dt;
      if (this.playTimer >= 1.15) {
        this.playTimer = 0;
        if (this.activeStepIndex + 1 >= this.sequence.length) {
          this.isPlaying = false;
          onDryRunStep?.(this.activeStepIndex, null, true);
        } else {
          const nextIdx = this.activeStepIndex + 1;
          const { conflictMessage } = this.setSequenceAndStep(this.sequence, nextIdx, true);
          if (conflictMessage) {
            // Pause dry-run immediately on physical assembly interference!
            this.isPlaying = false;
          }
          onDryRunStep?.(nextIdx, conflictMessage, false);
        }
      }
    }
  }
}
