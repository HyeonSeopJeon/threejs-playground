import { ActivePlantEngineSpec } from '../engine/i4SpecStore';
import {
  computeStationMetrics,
  LineAnchorSet,
  loadApprovedMELayout,
  MEStationDesign,
  PartitionWallSpec,
} from '../me/meTypes';
import { loadApprovedPEPlan } from '../pe/peTypes';
import {
  CameraMode,
  CargoPallet,
  InputState,
  InteractionOption,
  MachineState,
  WaypointInfo,
} from '../types';

export interface HudCallbacks {
  onToggleScada: () => void;
  onCycleCamera: () => void;
  onSelectCamera: (mode: CameraMode) => void;
  onToggleLinePower: () => void;
  onChangeLineSpeed: (speed: number) => void;
  onRemoteCool: () => void;
  onRemoteRecalibrate: () => void;
  onSpawnRawPallet: () => void;
  onToggleNpcForklift: () => void;
  onTriggerDrillFault: () => void;
  onToggleAudio: () => boolean;
  onVehicleAction: () => void;
  onContinueFreeOps: () => void;
  onRestartShift: () => void;
}

export class HudController {
  public readonly input: InputState = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    brake: false,
    cameraYawDelta: 0,
    cameraPitchDelta: 0,
  };

  private keys = new Set<string>();
  private touchEnabled = false;
  private scadaOpen = false;

  // Multi-touch pointer tracking
  private joystickPointerId: number | null = null;
  private lookPointerId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private joyVecX = 0;
  private joyVecY = 0;
  private touchSprintActive = false;

  // Interaction / Hold-to-repair tracking
  private activeOption: InteractionOption | null = null;
  private isHoldingInteract = false;
  private holdTimer = 0;

  // DOM References
  private radarCanvas: HTMLCanvasElement;
  private radarCtx: CanvasRenderingContext2D;
  private radarZoneEl: HTMLElement;
  private cashEl: HTMLElement;
  private cashAnchorEl: HTMLElement;
  private quotaEl: HTMLElement;
  private hopperEl: HTMLElement;
  private timerEl: HTMLElement;

  private barHealthEl: HTMLElement;
  private barHeatEl: HTMLElement;
  private barQuotaEl: HTMLElement;

  private promptWrapEl: HTMLElement;
  private promptKeyEl: HTMLElement;
  private promptTitleEl: HTMLElement;
  private promptSubEl: HTMLElement;
  private repairWrapEl: HTMLElement;
  private repairFillEl: HTMLElement;

  private faultBannerEl: HTMLElement;
  private faultTextEl: HTMLElement;

  private subtitleTagEl: HTMLElement;
  private subtitleEl: HTMLElement;

  private cctvOverlayEl: HTMLElement;
  private cctvLabelEl: HTMLElement;
  private cctvTimeEl: HTMLElement;
  private camModeShortEl: HTMLElement;

  private scadaDrawerEl: HTMLElement;
  private scadaPowerBtn: HTMLButtonElement;
  private scadaPressMetricEl: HTMLElement;
  private scadaWelderMetricEl: HTMLElement;
  private scadaCargoMetricEl: HTMLElement;
  private scadaNpcStatEl: HTMLElement;
  private scadaNpcBtn: HTMLButtonElement;

  private touchControlsEl: HTMLElement;
  private joyZoneEl: HTMLElement;
  private joyStickEl: HTMLElement;
  private touchBtnAction: HTMLButtonElement;
  private touchActionLabel: HTMLElement;
  private touchBtnVehicle: HTMLButtonElement;
  private touchVehicleLabel: HTMLElement;
  private touchBtnSprint: HTMLButtonElement;

  private shiftModalEl: HTMLElement;

  constructor(
    private canvas: HTMLCanvasElement,
    private callbacks: HudCallbacks,
  ) {
    this.radarCanvas = document.getElementById('radar-canvas') as HTMLCanvasElement;
    const ctx = this.radarCanvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable for radar');
    this.radarCtx = ctx;

    this.radarZoneEl = document.getElementById('radar-zone-label')!;
    this.cashEl = document.getElementById('cash-display')!;
    this.cashAnchorEl = document.getElementById('floating-cash-anchor')!;
    this.quotaEl = document.getElementById('quota-display')!;
    this.hopperEl = document.getElementById('hopper-display')!;
    this.timerEl = document.getElementById('timer-display')!;

    this.barHealthEl = document.getElementById('bar-line-health')!;
    this.barHeatEl = document.getElementById('bar-press-heat')!;
    this.barQuotaEl = document.getElementById('bar-quota-prog')!;

    this.promptWrapEl = document.getElementById('context-prompt')!;
    this.promptKeyEl = document.getElementById('prompt-key')!;
    this.promptTitleEl = document.getElementById('prompt-title')!;
    this.promptSubEl = document.getElementById('prompt-subtitle')!;
    this.repairWrapEl = document.getElementById('repair-progress-wrap')!;
    this.repairFillEl = document.getElementById('repair-progress-fill')!;

    this.faultBannerEl = document.getElementById('fault-alert-banner')!;
    this.faultTextEl = document.getElementById('fault-alert-text')!;

    this.subtitleTagEl = document.getElementById('mission-step-tag')!;
    this.subtitleEl = document.getElementById('mission-subtitle')!;

    this.cctvOverlayEl = document.getElementById('cctv-overlay')!;
    this.cctvLabelEl = document.getElementById('cctv-cam-label')!;
    this.cctvTimeEl = document.getElementById('cctv-timestamp')!;
    this.camModeShortEl = document.getElementById('cam-mode-short')!;

    this.scadaDrawerEl = document.getElementById('scada-drawer')!;
    this.scadaPowerBtn = document.getElementById('scada-power-btn') as HTMLButtonElement;
    this.scadaPressMetricEl = document.getElementById('scada-press-temp')!;
    this.scadaWelderMetricEl = document.getElementById('scada-welder-stat')!;
    this.scadaCargoMetricEl = document.getElementById('scada-cargo-stat')!;
    this.scadaNpcStatEl = document.getElementById('scada-npc-forklift-stat')!;
    this.scadaNpcBtn = document.getElementById('btn-toggle-npc-forklift') as HTMLButtonElement;

    this.touchControlsEl = document.getElementById('touch-controls')!;
    this.joyZoneEl = document.getElementById('joystick-zone')!;
    this.joyStickEl = document.getElementById('joystick-stick')!;
    this.touchBtnAction = document.getElementById('touch-btn-action') as HTMLButtonElement;
    this.touchActionLabel = document.getElementById('touch-action-label')!;
    this.touchBtnVehicle = document.getElementById('touch-btn-vehicle') as HTMLButtonElement;
    this.touchVehicleLabel = document.getElementById('touch-vehicle-label')!;
    this.touchBtnSprint = document.getElementById('touch-btn-sprint') as HTMLButtonElement;

    this.shiftModalEl = document.getElementById('shift-complete-modal')!;

    this.bindKeyboard();
    this.bindCanvasLook();
    this.bindButtons();
    this.bindTouchJoystick();

    const prefersTouch =
      'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth <= 900;
    this.setTouchMode(prefersTouch);
  }

  public showHud(): void {
    document.getElementById('hud-root')?.classList.remove('hidden');
  }

  public setTouchMode(enabled: boolean): void {
    this.touchEnabled = enabled;
    document.body.classList.toggle('touch-mode', enabled);
    this.touchControlsEl.classList.toggle('hidden', !enabled);
    document.getElementById('btn-toggle-touch')?.classList.toggle('active', enabled);
  }

  public toggleScada(force?: boolean): boolean {
    this.scadaOpen = force !== undefined ? force : !this.scadaOpen;
    this.scadaDrawerEl.classList.toggle('hidden', !this.scadaOpen);
    document.getElementById('btn-toggle-scada')?.classList.toggle('active', this.scadaOpen);
    return this.scadaOpen;
  }

  public isScadaVisible(): boolean {
    return this.scadaOpen;
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat && (e.code === 'KeyF' || e.code === 'Tab' || e.code === 'KeyV')) {
        return;
      }
      this.keys.add(e.code);

      if (e.code === 'Tab') {
        e.preventDefault();
        this.callbacks.onToggleScada();
      } else if (e.code === 'KeyV') {
        this.callbacks.onCycleCamera();
      } else if (e.code === 'KeyF') {
        this.callbacks.onVehicleAction();
      } else if (e.code === 'KeyE') {
        this.beginInteractPress();
      } else if (this.scadaOpen) {
        if (e.code === 'Digit1') this.callbacks.onSelectCamera('cctv_1');
        if (e.code === 'Digit2') this.callbacks.onSelectCamera('cctv_2');
        if (e.code === 'Digit3') this.callbacks.onSelectCamera('cctv_3');
        if (e.code === 'Digit4') this.callbacks.onSelectCamera('cctv_4');
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyE') {
        this.endInteractPress();
      }
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.endInteractPress();
    });
  }

  private bindCanvasLook(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.lookPointerId !== null) return;
      this.lookPointerId = e.pointerId;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.canvas.setPointerCapture(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) return;
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;

      this.input.cameraYawDelta -= dx * 0.0052;
      this.input.cameraPitchDelta = Math.max(
        -0.4,
        Math.min(0.4, this.input.cameraPitchDelta + dy * 0.0038),
      );
    });

    const endLook = (e: PointerEvent) => {
      if (e.pointerId === this.lookPointerId) {
        this.lookPointerId = null;
      }
    };
    this.canvas.addEventListener('pointerup', endLook);
    this.canvas.addEventListener('pointercancel', endLook);
  }

  private bindTouchJoystick(): void {
    const maxRadius = 38;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = this.joyZoneEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      this.joyStickEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      this.joyVecX = dx / maxRadius;
      this.joyVecY = -dy / maxRadius; // up is +1 forward
    };

    const resetStick = () => {
      this.joystickPointerId = null;
      this.joyVecX = 0;
      this.joyVecY = 0;
      this.joyStickEl.style.transform = 'translate3d(0, 0, 0)';
    };

    this.joyZoneEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.joystickPointerId = e.pointerId;
      this.joyZoneEl.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });

    this.joyZoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joystickPointerId) return;
      updateStick(e.clientX, e.clientY);
    });

    this.joyZoneEl.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.joystickPointerId) resetStick();
    });
    this.joyZoneEl.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.joystickPointerId) resetStick();
    });

    // Touch action button (supports hold-to-repair and instant click)
    this.touchBtnAction.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.beginInteractPress();
    });
    this.touchBtnAction.addEventListener('pointerup', () => this.endInteractPress());
    this.touchBtnAction.addEventListener('pointercancel', () => this.endInteractPress());

    this.touchBtnVehicle.addEventListener('click', () => {
      this.callbacks.onVehicleAction();
    });

    this.touchBtnSprint.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.touchSprintActive = true;
      this.touchBtnSprint.classList.add('active');
    });
    const endSprint = () => {
      this.touchSprintActive = false;
      this.touchBtnSprint.classList.remove('active');
    };
    this.touchBtnSprint.addEventListener('pointerup', endSprint);
    this.touchBtnSprint.addEventListener('pointercancel', endSprint);
  }

  private bindButtons(): void {
    document.getElementById('btn-toggle-scada')?.addEventListener('click', () => {
      this.callbacks.onToggleScada();
    });
    document.getElementById('btn-close-scada')?.addEventListener('click', () => {
      this.toggleScada(false);
    });
    document.getElementById('btn-cycle-cam')?.addEventListener('click', () => {
      this.callbacks.onCycleCamera();
    });
    document.getElementById('btn-toggle-touch')?.addEventListener('click', () => {
      this.setTouchMode(!this.touchEnabled);
    });
    document.getElementById('btn-toggle-audio')?.addEventListener('click', () => {
      const enabled = this.callbacks.onToggleAudio();
      const label = document.getElementById('audio-label');
      if (label) label.textContent = enabled ? '음향 ON' : '음향 OFF';
    });

    // Camera matrix in SCADA
    document.querySelectorAll<HTMLButtonElement>('.cctv-select-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.cam as CameraMode;
        if (mode) this.callbacks.onSelectCamera(mode);
      });
    });

    this.scadaPowerBtn.addEventListener('click', () => {
      this.callbacks.onToggleLinePower();
    });

    document.querySelectorAll<HTMLButtonElement>('.speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spd = parseFloat(btn.dataset.speed || '1');
        document.querySelectorAll('.speed-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.callbacks.onChangeLineSpeed(spd);
      });
    });

    document.getElementById('btn-remote-cool')?.addEventListener('click', () => {
      this.callbacks.onRemoteCool();
    });
    document.getElementById('btn-remote-recal')?.addEventListener('click', () => {
      this.callbacks.onRemoteRecalibrate();
    });
    document.getElementById('btn-spawn-pallet')?.addEventListener('click', () => {
      this.callbacks.onSpawnRawPallet();
    });
    this.scadaNpcBtn.addEventListener('click', () => {
      this.callbacks.onToggleNpcForklift();
    });
    document.getElementById('btn-drill-fault')?.addEventListener('click', () => {
      this.callbacks.onTriggerDrillFault();
    });

    document.getElementById('btn-continue-free')?.addEventListener('click', () => {
      this.shiftModalEl.classList.add('hidden');
      this.callbacks.onContinueFreeOps();
    });
    document.getElementById('btn-restart-shift')?.addEventListener('click', () => {
      this.shiftModalEl.classList.add('hidden');
      this.callbacks.onRestartShift();
    });
  }

  private beginInteractPress(): void {
    if (!this.activeOption) return;
    if (!this.activeOption.holdDuration || this.activeOption.holdDuration <= 0) {
      this.activeOption.execute();
      return;
    }
    this.isHoldingInteract = true;
    this.holdTimer = 0;
  }

  private endInteractPress(): void {
    this.isHoldingInteract = false;
    this.holdTimer = 0;
    this.repairFillEl.style.width = '0%';
  }

  public pollInput(dt: number): { isRepairing: boolean } {
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky -= 1;

    if (kx !== 0 && ky !== 0) {
      const inv = 1 / Math.SQRT2;
      kx *= inv;
      ky *= inv;
    }

    // Combine keyboard with virtual joystick
    const mx = Math.abs(this.joyVecX) > 0.04 ? this.joyVecX : kx;
    const my = Math.abs(this.joyVecY) > 0.04 ? this.joyVecY : ky;

    this.input.moveX = Math.max(-1, Math.min(1, mx));
    this.input.moveY = Math.max(-1, Math.min(1, my));
    this.input.sprint =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprintActive;
    this.input.brake = this.keys.has('Space') || this.touchSprintActive;

    // Hold-to-repair progression
    let repairingNow = false;
    if (
      this.isHoldingInteract &&
      this.activeOption &&
      this.activeOption.holdDuration &&
      this.activeOption.holdDuration > 0
    ) {
      repairingNow = true;
      this.holdTimer += dt;
      const ratio = Math.min(1, this.holdTimer / this.activeOption.holdDuration);
      this.repairWrapEl.classList.remove('hidden');
      this.repairFillEl.style.width = `${(ratio * 100).toFixed(1)}%`;
      if (ratio >= 1) {
        const opt = this.activeOption;
        this.endInteractPress();
        opt.execute();
      }
    } else if (!this.activeOption?.holdDuration) {
      this.repairWrapEl.classList.add('hidden');
    }

    return { isRepairing: repairingNow };
  }

  public consumeCameraDeltas(): { yaw: number; pitch: number } {
    const out = { yaw: this.input.cameraYawDelta, pitch: this.input.cameraPitchDelta };
    this.input.cameraYawDelta = 0;
    this.input.cameraPitchDelta = 0;
    return out;
  }

  public setInteractionOption(
    option: InteractionOption | null,
    vehicleHint: { show: boolean; label: string },
  ): void {
    if (this.activeOption?.id !== option?.id) {
      this.endInteractPress();
    }
    this.activeOption = option;

    if (option) {
      this.promptWrapEl.classList.remove('hidden');
      this.promptWrapEl.dataset.accent = option.accent;
      this.promptKeyEl.textContent = option.keyHint;
      this.promptTitleEl.textContent = option.title;
      this.promptSubEl.textContent = option.subtitle;
      this.repairWrapEl.classList.toggle('hidden', !option.holdDuration);

      this.touchBtnAction.disabled = false;
      this.touchActionLabel.textContent = option.mobileLabel;
    } else if (vehicleHint.show) {
      this.promptWrapEl.classList.remove('hidden');
      this.promptWrapEl.dataset.accent = 'cyan';
      this.promptKeyEl.textContent = 'F';
      this.promptTitleEl.textContent = vehicleHint.label;
      this.promptSubEl.textContent =
        'NPC 자동공급 중 — [F] 탑승 시 플레이어가 직접 운전합니다 (하차 시 NPC 복귀).';
      this.repairWrapEl.classList.add('hidden');

      this.touchBtnAction.disabled = true;
      this.touchActionLabel.textContent = '대기';
    } else {
      this.promptWrapEl.classList.add('hidden');
      this.touchBtnAction.disabled = true;
      this.touchActionLabel.textContent = '대기';
    }

    this.touchBtnVehicle.classList.toggle('hidden', !vehicleHint.show);
    this.touchVehicleLabel.textContent = vehicleHint.label;
    const sprintLbl = document.getElementById('touch-sprint-label');
    if (sprintLbl) {
      sprintLbl.textContent = vehicleHint.label === '지게차 하차' ? '브레이크' : '질주';
    }
  }

  public spawnCashPopup(delta: number): void {
    const el = document.createElement('div');
    el.className = 'cash-popup';
    el.textContent = `${delta >= 0 ? '+' : '-'}$${Math.abs(delta).toLocaleString()}`;
    this.cashAnchorEl.appendChild(el);
    window.setTimeout(() => el.remove(), 1550);
  }

  public setMissionText(stepTag: string, htmlSubtitle: string): void {
    this.subtitleTagEl.textContent = stepTag;
    this.subtitleEl.innerHTML = htmlSubtitle;
  }

  public setActiveEngineSpec(spec: ActivePlantEngineSpec): void {
    const badgeEl = document.getElementById('intro-spec-badge');
    const codeEl = document.getElementById('intro-spec-code');
    const statsEl = document.getElementById('intro-spec-stats');
    const scadaSpecEl = document.getElementById('scada-active-spec');
    const peLineEl = document.getElementById('intro-pe-plan-line');
    const meLineEl = document.getElementById('intro-me-layout-line');

    const aspLabel = spec.aspiration === 'turbo' ? 'TWIN-SCROLL TURBO' : 'NATURALLY ASPIRATED';
    if (badgeEl) {
      badgeEl.textContent = spec.fromLabCertification
        ? '01 R&D 연구소 양산 인증 스펙 이관됨'
        : '01 R&D OEM 기준 스펙 (연구소에서 커스텀 인증 가능)';
      badgeEl.classList.toggle('is-certified', spec.fromLabCertification);
    }
    if (codeEl) {
      codeEl.textContent = `${spec.engineCode} (${aspLabel})`;
    }
    if (statsEl) {
      statsEl.textContent = `${spec.displacementCc.toLocaleString()}cc (${spec.boreMm}×${spec.strokeMm}mm) · ${spec.peakPowerPs} PS / ${spec.peakTorqueNm} Nm`;
    }

    const pePlan = loadApprovedPEPlan();
    if (peLineEl) {
      if (pePlan) {
        peLineEl.textContent = `✓ 02 선행생기 공정표: ${pePlan.planCode} (블록 ${pePlan.blockSequence.length}OP · 헤드 ${pePlan.headSequence.length}OP · 조립 9단계)`;
        peLineEl.style.color = '#58c47c';
      } else {
        peLineEl.textContent =
          '02 선행생기 공정표: 표준 블록·헤드 가공 및 9단계 조립 루팅 적용 중';
        peLineEl.style.color = '#59a9d4';
      }
    }

    const mePlan = loadApprovedMELayout();
    if (meLineEl) {
      if (mePlan) {
        const lc = mePlan.lineCounts;
        meLineEl.textContent = `✓ 03 현업생기 분리배치: ${mePlan.layoutCode} (${mePlan.topologyNameKo} · 블록 ${lc.block} / 헤드 ${lc.head} / 조립 ${lc.assembly})`;
        meLineEl.style.color = '#f3c64f';

        const stCnc =
          mePlan.stations.find((s) => s.id === 'blk_cyl_hone') ??
          mePlan.stations.find((s) => s.lineId === 'block_machining');
        const stAssy =
          mePlan.stations.find((s) => s.id === 'assy_head') ??
          mePlan.stations.find((s) => s.lineId === 'engine_assembly');
        const r1 = document.getElementById('scada-row1-title');
        const r2 = document.getElementById('scada-row2-title');
        if (r1 && stCnc) r1.textContent = `${stCnc.opCode} ${computeStationMetrics(stCnc).equipmentTitle}`;
        if (r2 && stAssy) r2.textContent = `${stAssy.opCode} ${computeStationMetrics(stAssy).equipmentTitle}`;
      } else {
        meLineEl.textContent =
          '03 현업생기 분리배치: 남북 동(棟) 완전 분리형 (가공A 6 · 가공B 5 · 조립C 10 = 21공정)';
        meLineEl.style.color = '#adb6c2';
      }
    }

    if (scadaSpecEl) {
      if (mePlan) {
        scadaSpecEl.textContent = `${spec.engineCode} · ${mePlan.layoutCode} (${mePlan.topologyNameKo})`;
      } else if (pePlan) {
        scadaSpecEl.textContent = `${spec.engineCode} · ${pePlan.planCode} (LOB ${pePlan.lineBalancePct}%)`;
      } else {
        scadaSpecEl.textContent = `${spec.engineCode} · ${spec.peakPowerPs} PS / ${spec.peakTorqueNm} Nm`;
      }
    }
  }

  public updateCameraUi(mode: CameraMode, elapsedSeconds: number): void {
    const isCctv = mode.startsWith('cctv_');
    this.cctvOverlayEl.classList.toggle('hidden', !isCctv);

    const names: Record<CameraMode, string> = {
      chase_near: '3인칭 근접',
      chase_far: '3인칭 광각',
      tactical_high: '쿼터뷰',
      cctv_1: 'CAM 01 // 3-LINE SEPARATED OVERVIEW',
      cctv_2: 'CAM 02 // LINE A BLOCK MACHINING',
      cctv_3: 'CAM 03 // LINE C CLEAN ASSEMBLY',
      cctv_4: 'CAM 04 // LINE C EOL COLD-TEST & DOCK',
    };

    this.camModeShortEl.textContent = isCctv ? mode.toUpperCase().replace('_', ' ') : names[mode];

    if (isCctv) {
      this.cctvLabelEl.textContent = names[mode];
      const mins = Math.floor(elapsedSeconds / 60)
        .toString()
        .padStart(2, '0');
      const secs = Math.floor(elapsedSeconds % 60)
        .toString()
        .padStart(2, '0');
      this.cctvTimeEl.textContent = `PLANT-04 I4 // SHIFT 01:${mins}:${secs}`;
    }

    document.querySelectorAll<HTMLButtonElement>('.cctv-select-btn').forEach((btn) => {
      const target = btn.dataset.cam;
      const active =
        target === mode || (target === 'chase_near' && mode === 'chase_far');
      btn.classList.toggle('active', active);
    });
  }

  public updateTelemetry(params: {
    revenue: number;
    shippedCount: number;
    quotaTarget: number;
    hopperCount: number;
    outboundReadyCount: number;
    elapsedSeconds: number;
    linePowered: boolean;
    machines: MachineState[];
    activeFaultMessage: string | null;
    npcForkliftEnabled: boolean;
    npcForkliftStatus: string;
  }): void {
    this.cashEl.textContent = `$${params.revenue.toLocaleString()}`;
    this.quotaEl.textContent = `${params.shippedCount} / ${params.quotaTarget}`;
    this.hopperEl.textContent = `${params.hopperCount} EA`;

    const mins = Math.floor(params.elapsedSeconds / 60)
      .toString()
      .padStart(2, '0');
    const secs = Math.floor(params.elapsedSeconds % 60)
      .toString()
      .padStart(2, '0');
    this.timerEl.textContent = `${mins}:${secs}`;

    const avgHealth =
      params.machines.reduce((acc, m) => acc + m.health, 0) /
      Math.max(1, params.machines.length);
    const cnc = params.machines.find((m) => m.id === 'cnc');
    const assembly = params.machines.find((m) => m.id === 'assembly');
    const cncHeatPct = cnc ? Math.min(100, Math.max(8, ((cnc.temp - 25) / 80) * 100)) : 25;
    const quotaPct = Math.min(100, (params.shippedCount / Math.max(1, params.quotaTarget)) * 100);

    this.barHealthEl.style.width = `${avgHealth.toFixed(0)}%`;
    this.barHeatEl.style.width = `${cncHeatPct.toFixed(0)}%`;
    this.barHeatEl.style.backgroundColor =
      cnc && cnc.temp > 82 ? '#df4b40' : '#e5a93c';
    this.barQuotaEl.style.width = `${quotaPct.toFixed(0)}%`;

    if (params.activeFaultMessage) {
      this.faultBannerEl.classList.remove('hidden');
      this.faultTextEl.textContent = params.activeFaultMessage;
    } else {
      this.faultBannerEl.classList.add('hidden');
    }

    this.scadaPowerBtn.textContent = params.linePowered
      ? 'I4 엔진 생산 라인 가동 중 (ON)'
      : 'I4 엔진 생산 라인 정지됨 (OFF — 클릭하여 가동)';
    this.scadaPowerBtn.classList.toggle('power-on', params.linePowered);
    this.scadaPowerBtn.classList.toggle('power-off', !params.linePowered);

    if (cnc) {
      const cStatus =
        cnc.fault === 'overheat'
          ? '스핀들 과열 경보!'
          : cnc.isWorking
            ? '보어 호닝 가공 중'
            : cnc.temp > 78
              ? '고온 주의'
              : '정상 대기';
      this.scadaPressMetricEl.textContent = `${cnc.temp.toFixed(0)}°C · ${cStatus}`;
      this.scadaPressMetricEl.style.color =
        cnc.fault !== 'none' ? '#df4b40' : '#adb6c2';
    }

    if (assembly) {
      const aStatus =
        assembly.fault === 'jam'
          ? '너트러너 토크 걸림!'
          : assembly.fault === 'calibration'
            ? '서보 위상 오차!'
            : assembly.isWorking
              ? '크랭크·16V 헤드 조립 중'
              : '대기 · 정상';
      this.scadaWelderMetricEl.textContent = aStatus;
      this.scadaWelderMetricEl.style.color =
        assembly.fault !== 'none' ? '#df4b40' : '#adb6c2';
    }

    this.scadaCargoMetricEl.textContent = `블록 호퍼 ${params.hopperCount} · 출하대기 ${params.outboundReadyCount}`;
    this.scadaNpcStatEl.textContent = params.npcForkliftStatus;
    this.scadaNpcStatEl.style.color = params.npcForkliftEnabled ? '#59c4ff' : '#adb6c2';
    this.scadaNpcBtn.textContent = params.npcForkliftEnabled ? '자동 ON' : '자동 OFF';
  }

  public showShiftComplete(stats: {
    revenue: number;
    elapsedSeconds: number;
    repairs: number;
    integrity: number;
  }): void {
    const mins = Math.floor(stats.elapsedSeconds / 60)
      .toString()
      .padStart(2, '0');
    const secs = Math.floor(stats.elapsedSeconds % 60)
      .toString()
      .padStart(2, '0');

    let medal = 'GOLD MEDAL // 최우수 오퍼레이터';
    if (stats.elapsedSeconds > 260 || stats.integrity < 75) {
      medal = 'SILVER MEDAL // 우수 교대 완수';
    }
    if (stats.integrity < 55) {
      medal = 'BRONZE MEDAL // 교대 완료';
    }

    document.getElementById('complete-medal')!.textContent = medal;
    document.getElementById('summary-revenue')!.textContent = `$${stats.revenue.toLocaleString()}`;
    document.getElementById('summary-time')!.textContent = `${mins}:${secs}`;
    document.getElementById('summary-repairs')!.textContent = `${stats.repairs}회`;
    document.getElementById('summary-integrity')!.textContent = `${stats.integrity.toFixed(0)}%`;

    this.shiftModalEl.classList.remove('hidden');
  }

  public renderRadar(params: {
    focusX: number;
    focusZ: number;
    focusHeading: number;
    cameraYaw: number;
    inForklift: boolean;
    forkliftX: number;
    forkliftZ: number;
    machines: MachineState[];
    placedStations?: MEStationDesign[];
    blockFlowPoints?: Array<{ x: number; z: number }>;
    headFlowPoints?: Array<{ x: number; z: number }>;
    assemblyFlowPoints?: Array<{ x: number; z: number }>;
    partitionWalls?: PartitionWallSpec[];
    anchors?: LineAnchorSet;
    pallets: CargoPallet[];
    waypoint: WaypointInfo | null;
    time: number;
  }): void {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;

    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#0e141b';
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.58;
    const scale = 5.1;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(params.cameraYaw);
    ctx.translate(-params.focusX * scale, -params.focusZ * scale);

    ctx.fillStyle = '#18212c';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(-22 * scale, -17 * scale, 44 * scale, 34 * scale);
    ctx.strokeRect(-22 * scale, -17 * scale, 44 * scale, 34 * scale);

    // Wet Machining vs Clean Assembly Zone shading
    if (params.anchors) {
      const m = params.anchors.machiningZoneRect;
      ctx.fillStyle = 'rgba(78, 168, 222, 0.14)';
      ctx.fillRect(m.minX * scale, m.minZ * scale, (m.maxX - m.minX) * scale, (m.maxZ - m.minZ) * scale);

      const a = params.anchors.assemblyZoneRect;
      ctx.fillStyle = 'rgba(88, 196, 124, 0.14)';
      ctx.fillRect(a.minX * scale, a.minZ * scale, (a.maxX - a.minX) * scale, (a.maxZ - a.minZ) * scale);
    }

    ctx.fillStyle = 'rgba(229, 169, 60, 0.08)';
    ctx.fillRect(-19 * scale, 3.4 * scale, 38 * scale, 4.3 * scale);

    ctx.fillStyle = 'rgba(89, 169, 212, 0.16)';
    ctx.strokeStyle = 'rgba(89, 169, 212, 0.5)';
    ctx.lineWidth = 1;
    ctx.fillRect(-6 * scale, -16 * scale, 12 * scale, 5.2 * scale);
    ctx.strokeRect(-6 * scale, -16 * scale, 12 * scale, 5.2 * scale);

    ctx.fillStyle = 'rgba(88, 196, 124, 0.14)';
    ctx.fillRect(-20 * scale, 5.5 * scale, 7.5 * scale, 8.5 * scale);

    ctx.fillStyle = 'rgba(229, 169, 60, 0.15)';
    ctx.fillRect(12.5 * scale, 4.5 * scale, 7.5 * scale, 9.5 * scale);

    // 3 Separated Conveyor Lines (Line A Blue / Line B Violet / Line C Green)
    const drawRadarPoly = (pts: Array<{ x: number; z: number }> | undefined, color: string) => {
      if (!pts || pts.length < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 4.5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x * scale, pt.z * scale);
        else ctx.lineTo(pt.x * scale, pt.z * scale);
      });
      ctx.stroke();
    };
    drawRadarPoly(params.blockFlowPoints, 'rgba(78, 168, 222, 0.65)');
    drawRadarPoly(params.headFlowPoints, 'rgba(155, 133, 245, 0.65)');
    drawRadarPoly(params.assemblyFlowPoints, 'rgba(88, 196, 124, 0.65)');

    // Clean-Room Glass Partition Wall
    if (params.partitionWalls) {
      ctx.strokeStyle = '#9ce6ff';
      ctx.lineWidth = 2.6;
      for (const pw of params.partitionWalls) {
        ctx.beginPath();
        ctx.moveTo(pw.x1 * scale, pw.z1 * scale);
        ctx.lineTo(pw.x2 * scale, pw.z2 * scale);
        ctx.stroke();
      }
    }

    // All 21 Placed Station Footprints on Radar (color-coded by line!)
    if (params.placedStations) {
      for (const st of params.placedStations) {
        ctx.fillStyle =
          st.lineId === 'block_machining'
            ? 'rgba(78, 168, 222, 0.8)'
            : st.lineId === 'head_machining'
              ? 'rgba(155, 133, 245, 0.8)'
              : st.id === 'assy_eol_test'
                ? 'rgba(229, 169, 60, 0.85)'
                : 'rgba(88, 196, 124, 0.82)';
        ctx.fillRect(st.x * scale - 4, st.z * scale - 3.5, 8, 7);
      }
    }

    // GPS Route Line to Active Waypoint (Rockstar signature!)
    if (params.waypoint) {
      ctx.save();
      const routeColors: Record<WaypointInfo['color'], string> = {
        yellow: '#f3c64f',
        green: '#58c47c',
        red: '#df4b40',
        cyan: '#59a9d4',
      };
      ctx.strokeStyle = routeColors[params.waypoint.color];
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(params.focusX * scale, params.focusZ * scale);
      // Orthogonal industrial aisle routing via z = 5.5 corridor if separated
      const midZ = 5.2;
      if (Math.abs(params.focusX - params.waypoint.x) > 7) {
        ctx.lineTo(params.focusX * scale, midZ * scale);
        ctx.lineTo(params.waypoint.x * scale, midZ * scale);
      }
      ctx.lineTo(params.waypoint.x * scale, params.waypoint.z * scale);
      ctx.stroke();
      ctx.restore();
    }

    // Pallets
    for (const p of params.pallets) {
      if (p.pickedUp) continue;
      ctx.fillStyle = p.kind === 'raw_steel' ? '#58c47c' : '#f3c64f';
      ctx.fillRect(p.position.x * scale - 3, p.position.z * scale - 3, 6, 6);
    }

    // Machines
    for (const m of params.machines) {
      const mx = m.position.x * scale;
      const mz = m.position.z * scale;
      if (m.fault !== 'none') {
        const pulse = 5 + Math.sin(params.time * 9) * 2.5;
        ctx.fillStyle = 'rgba(223, 75, 64, 0.35)';
        ctx.beginPath();
        ctx.arc(mx, mz, pulse + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#df4b40';
      } else if (m.temp > 78) {
        ctx.fillStyle = '#e5a93c';
      } else {
        ctx.fillStyle = '#6ad18a';
      }
      ctx.beginPath();
      ctx.arc(mx, mz, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Unoccupied Forklift Blip
    if (!params.inForklift) {
      ctx.save();
      ctx.translate(params.forkliftX * scale, params.forkliftZ * scale);
      ctx.fillStyle = '#59a9d4';
      ctx.strokeStyle = '#0b0e12';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.strokeRect(-4.5, -4.5, 9, 9);
      ctx.restore();
    }

    // Active Mission Waypoint Blip
    if (params.waypoint) {
      const wx = params.waypoint.x * scale;
      const wz = params.waypoint.z * scale;
      const colorMap: Record<WaypointInfo['color'], string> = {
        yellow: '#f3c64f',
        green: '#58c47c',
        red: '#df4b40',
        cyan: '#59a9d4',
      };
      const ringR = 7 + Math.sin(params.time * 6) * 2;
      ctx.strokeStyle = colorMap[params.waypoint.color];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wx, wz, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = colorMap[params.waypoint.color];
      ctx.beginPath();
      ctx.arc(wx, wz, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Camera FOV Cone at Center
    ctx.save();
    ctx.translate(cx, cy);
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 44);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 44, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fill();

    // Player Heading Arrow
    const relHeading = -params.focusHeading + params.cameraYaw;
    ctx.rotate(relHeading);
    ctx.fillStyle = params.inForklift ? '#59a9d4' : '#ffffff';
    ctx.strokeStyle = '#0b0e12';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3.2);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Update Zone Name Label
    this.radarZoneEl.textContent = this.resolveZoneName(
      params.focusX,
      params.focusZ,
      params.anchors,
    );
  }

  private resolveZoneName(x: number, z: number, anchors?: LineAnchorSet): string {
    if (z < -9.5 && Math.abs(x) < 7.5) return '2층 중앙 관제실';
    if (x < -12.5 && z > 5.0) return '주조 블록 입고 도크';
    if (x > 13.5 && z > 5.0 && z < 13.0) return 'I4 엔진 출하 베이';
    if (anchors) {
      const m = anchors.machiningZoneRect;
      if (x >= m.minX && x <= m.maxX && z >= m.minZ && z <= m.maxZ) {
        return '습식 가공동 (가공A·B)';
      }
      const a = anchors.assemblyZoneRect;
      if (x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ) {
        return '청정 조립동 (조립C·EOL)';
      }
    }
    return '지게차 주 물류 통로';
  }
}
