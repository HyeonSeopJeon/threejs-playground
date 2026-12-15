export type AspirationMode = 'na' | 'turbo';

export type BoreStrokePresetId = 'square_20' | 'oversquare_20' | 'undersquare_20';

export interface BoreStrokePreset {
  id: BoreStrokePresetId;
  label: string;
  boreMm: number;
  strokeMm: number;
  rodLengthMm: number;
  displacementCc: number;
}

export const BORE_STROKE_PRESETS: Record<BoreStrokePresetId, BoreStrokePreset> = {
  square_20: {
    id: 'square_20',
    label: '표준 스퀘어 (86.0 × 86.0 mm · 1,998 cc)',
    boreMm: 86.0,
    strokeMm: 86.0,
    rodLengthMm: 143.0,
    displacementCc: 1998,
  },
  oversquare_20: {
    id: 'oversquare_20',
    label: '고회전 숏스트로크 (88.0 × 82.0 mm · 1,995 cc)',
    boreMm: 88.0,
    strokeMm: 82.0,
    rodLengthMm: 145.0,
    displacementCc: 1995,
  },
  undersquare_20: {
    id: 'undersquare_20',
    label: '고토크 롱스트로크 (84.0 × 90.0 mm · 1,995 cc)',
    boreMm: 84.0,
    strokeMm: 90.0,
    rodLengthMm: 141.0,
    displacementCc: 1995,
  },
};

export type StrokePhaseName = 'power' | 'exhaust' | 'intake' | 'compression';

export interface CylinderKinematics {
  index: number; // 0..3 (Cyl #1..#4)
  cylinderNumber: number; // 1..4
  crankThrowOffsetRad: number; // 0, PI, PI, 0
  cycleDeg: number; // 0..720 within this cylinder's 4-stroke cycle (0 = firing TDC)
  phase: StrokePhaseName;
  phaseLabelKo: string;
  crankPinX: number; // scene meters
  crankPinY: number; // scene meters
  pistonY: number; // wrist pin height above crank centerline (scene meters)
  rodAngleRad: number; // connecting rod tilt angle
  intakeValveLift: number; // 0..1 normalized lift
  exhaustValveLift: number; // 0..1 normalized lift
  combustionIntensity: number; // 0..1 glow during power stroke
  compressionIntensity: number; // 0..1 pressure build during compression
  intakeMistIntensity: number; // 0..1 air-fuel charge during intake
  exhaustPulseIntensity: number; // 0..1 hot gas during exhaust
  sparkActive: boolean;
  instantPressureBar: number;
}

export interface EngineTuningParams {
  running: boolean;
  targetRpm: number; // 800..7200
  throttlePct: number; // 10..100
  aspiration: AspirationMode;
  targetBoostBar: number; // 0.2..1.5 (used when turbo)
  ignitionAdvanceDeg: number; // 6..38 BTDC
  targetAfr: number; // 11.5..15.8
  geometryPreset: BoreStrokePresetId;
  timeScale: number; // 1.0, 0.1, 0.02, or 0 (manual scrub)
  manualCycleDeg: number; // 0..720 when timeScale === 0
}

export interface EngineTelemetry {
  currentRpm: number;
  cycleDeg: number; // Master Cyl #1 0..720 deg
  torqueNm: number;
  powerPs: number;
  powerKw: number;
  manifoldPressureBar: number; // absolute or gauge: boostGaugeBar (-0.6..+1.5)
  coolantTempC: number;
  oilPressureBar: number;
  meanPistonSpeedMs: number;
  secondOrderVibG: number;
  knockIndex: number; // 0..100 (>35 warning, >65 critical detonation)
  peakCylinderPressureBar: number;
  volumetricEfficiencyPct: number;
  thermalLoadPct: number;
  valveToPistonClearanceMm: number;
  cylinders: CylinderKinematics[];
}

export interface DynoCurvePoint {
  rpm: number;
  torqueNm: number;
  powerPs: number;
}

export interface CertifiedEngineSpec {
  certifiedAt: string;
  engineCode: string;
  aspiration: AspirationMode;
  displacementCc: number;
  boreMm: number;
  strokeMm: number;
  compressionRatio: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  peakPowerPs: number;
  peakPowerRpm: number;
  redlineRpm: number;
  maxKnockIndex: number;
  maxCoolantTempC: number;
  minValveClearanceMm: number;
}

// Firing order 1 - 3 - 4 - 2:
// Cyl #1 fires at 0 deg, Cyl #3 fires at 180 deg, Cyl #4 fires at 360 deg, Cyl #2 fires at 540 deg
const CYL_FIRE_OFFSETS_DEG = [0, 540, 180, 360] as const;
const CYL_THROW_OFFSETS_RAD = [0, Math.PI, Math.PI, 0] as const;

// Scene visual scale: 1 mm = 0.012 scene units (so 86 mm stroke = 1.032 units, big & crisp in 3D!)
export const MM_TO_SCENE = 0.012;

export class I4EngineSimulator {
  public params: EngineTuningParams = {
    running: true,
    targetRpm: 2400,
    throttlePct: 75,
    aspiration: 'turbo',
    targetBoostBar: 1.1,
    ignitionAdvanceDeg: 17,
    targetAfr: 12.8,
    geometryPreset: 'square_20',
    timeScale: 1.0,
    manualCycleDeg: 0,
  };

  public currentRpm = 900;
  public masterCycleDeg = 0; // 0..720
  public coolantTempC = 86;
  public turboSpoolRatio = 0.2;

  public getPreset(): BoreStrokePreset {
    return BORE_STROKE_PRESETS[this.params.geometryPreset];
  }

  public getCompressionRatio(): number {
    return this.params.aspiration === 'turbo' ? 10.0 : 12.0;
  }

  /**
   * Computes theoretical full-load or current-throttle torque (Nm) & power (PS) at any RPM
   * given the current aspiration, boost, AFR, ignition advance, and bore/stroke geometry.
   */
  public evaluatePerformanceAtRpm(
    rpm: number,
    throttlePct = this.params.throttlePct,
    overrideSpool?: number,
  ): {
    torqueNm: number;
    powerPs: number;
    powerKw: number;
    boostBar: number;
    vePct: number;
    knockIdx: number;
  } {
    const preset = this.getPreset();
    const dispLiters = preset.displacementCc / 1000;
    const throttle = Math.max(0.08, throttlePct / 100);

    // Bore/stroke breathing factor: oversquare breathes better above 5200 RPM, undersquare adds low-end
    const strokeRatio = preset.strokeMm / preset.boreMm; // 1.0 square, <1 oversquare, >1 undersquare
    const peakVeRpm = strokeRatio < 0.97 ? 5600 : strokeRatio > 1.03 ? 4100 : 4800;

    // Volumetric efficiency curve across RPM (DOHC VVT profile)
    const rpmNorm = (rpm - peakVeRpm) / 2900;
    let ve = 0.94 - 0.17 * rpmNorm * rpmNorm;
    if (rpm < 1800) {
      ve -= ((1800 - rpm) / 1800) * 0.1;
    }
    ve = Math.max(0.58, Math.min(0.98, ve));

    // Manifold Gauge Pressure (bar)
    let boostBar = -(1 - throttle) * 0.58; // vacuum at part throttle
    if (this.params.aspiration === 'turbo') {
      // Twin-scroll turbo boost threshold ~1,450 RPM, full boost by ~2,350 RPM
      const spoolCurve = Math.max(0, Math.min(1, (rpm - 1250) / 1150));
      const highRpmTaper = rpm > 5800 ? Math.max(0.76, 1 - (rpm - 5800) * 0.00015) : 1.0;
      const effectiveSpool = overrideSpool !== undefined ? overrideSpool : spoolCurve;
      const availableBoost = this.params.targetBoostBar * effectiveSpool * highRpmTaper * throttle;
      boostBar = availableBoost - (1 - throttle) * 0.42;
    }

    const absPressureRatio = Math.max(0.35, 1.0 + boostBar);

    // AFR efficiency factor (max torque around 12.6:1, stoich 14.7:1, drops if overly rich <11.5 or lean >15.2)
    const afr = this.params.targetAfr;
    let afrFactor = 1.0 - Math.pow((afr - 12.7) / 4.6, 2) * 0.22;
    if (afr > 14.9) {
      afrFactor -= (afr - 14.9) * 0.14;
    }

    // Optimal MBT Ignition Advance depends on RPM and boost load
    const optimalMbtDeg =
      14 +
      ((rpm - 1000) / 6000) * 18 -
      Math.max(0, boostBar) * 6.5 -
      (this.getCompressionRatio() - 10) * 1.4;

    const timingDelta = this.params.ignitionAdvanceDeg - optimalMbtDeg;
    const timingFactor = Math.max(0.62, 1.0 - Math.pow(timingDelta / 18, 2) * 0.28);

    // Knock / Detonation calculation: excessive advance + high boost + lean AFR + high temp
    let knockIdx = 0;
    if (timingDelta > 2.5) {
      knockIdx += (timingDelta - 2.5) * 6.2;
    }
    if (boostBar > 0.7 && afr > 13.4) {
      knockIdx += (boostBar - 0.7) * (afr - 13.2) * 26;
    }
    if (this.coolantTempC > 100) {
      knockIdx += (this.coolantTempC - 100) * 2.2;
    }
    knockIdx *= throttle;
    knockIdx = Math.max(0, Math.min(100, knockIdx));

    // Severe knock pulls power via ECU knock retard / mechanical loss
    const knockPenalty = knockIdx > 35 ? Math.max(0.68, 1 - (knockIdx - 35) * 0.005) : 1.0;

    // Friction loss grows quadratically with mean piston speed
    const pistonSpeed = (2 * (preset.strokeMm / 1000) * rpm) / 60;
    const frictionLossBar = 0.85 + 0.0052 * pistonSpeed * pistonSpeed;

    // Indicated BMEP (bar) -> Net BMEP
    const crGain = 1 + (this.getCompressionRatio() - 10) * 0.032;
    const imepBar = 11.4 * ve * absPressureRatio * throttle * afrFactor * timingFactor * crGain * knockPenalty;
    const bmepBar = Math.max(0.6, imepBar - frictionLossBar);

    // 4-stroke Torque (Nm) = (BMEP_bar * 100 * Displacement_L) / (4 * PI)
    const torqueNm = (bmepBar * 100 * dispLiters) / (4 * Math.PI);
    const powerKw = (torqueNm * rpm) / 9549;
    const powerPs = powerKw * 1.35962;

    return {
      torqueNm,
      powerPs,
      powerKw,
      boostBar,
      vePct: ve * 100,
      knockIdx,
    };
  }

  public generateDynoCurve(): DynoCurvePoint[] {
    const pts: DynoCurvePoint[] = [];
    for (let rpm = 1000; rpm <= 7200; rpm += 200) {
      const spool = Math.max(0, Math.min(1, (rpm - 1250) / 1150));
      const res = this.evaluatePerformanceAtRpm(rpm, this.params.throttlePct, spool);
      pts.push({
        rpm,
        torqueNm: res.torqueNm,
        powerPs: res.powerPs,
      });
    }
    return pts;
  }

  public step(dt: number): EngineTelemetry {
    const preset = this.getPreset();

    // Smooth RPM & Turbo Spool response
    const desiredRpm = this.params.running ? this.params.targetRpm : 0;
    const rpmAlpha = Math.min(1, dt * (desiredRpm > this.currentRpm ? 4.5 : 6.0));
    this.currentRpm += (desiredRpm - this.currentRpm) * rpmAlpha;
    if (this.currentRpm < 8 && !this.params.running) {
      this.currentRpm = 0;
    }

    const steadySpool =
      this.params.aspiration === 'turbo' && this.currentRpm > 900
        ? Math.max(0, Math.min(1, (this.currentRpm - 1250) / 1150)) *
          (this.params.throttlePct / 100)
        : 0;
    this.turboSpoolRatio += (steadySpool - this.turboSpoolRatio) * Math.min(1, dt * 3.4);

    // Advance Master 720° Crankshaft Cycle Angle
    if (this.params.timeScale === 0) {
      this.masterCycleDeg = ((this.params.manualCycleDeg % 720) + 720) % 720;
    } else if (this.currentRpm > 0) {
      const degPerSec = (this.currentRpm / 60) * 360 * this.params.timeScale;
      this.masterCycleDeg = (this.masterCycleDeg + degPerSec * dt) % 720;
    }

    const perf = this.evaluatePerformanceAtRpm(
      Math.max(800, this.currentRpm),
      this.params.throttlePct,
      this.turboSpoolRatio,
    );

    // Coolant Thermal Balance (thermostat opens at 88°C, rises under sustained high power/lean/boost)
    const heatIn =
      this.params.running
        ? (perf.powerKw / 190) * 18 + (this.params.targetAfr > 14.2 ? 3.5 : 0)
        : 0;
    const targetTemp = this.params.running ? Math.min(118, 85 + heatIn) : 34;
    this.coolantTempC += (targetTemp - this.coolantTempC) * Math.min(1, dt * 0.45);

    // Mean Piston Speed (m/s) = 2 * Stroke_m * RPM / 60
    const strokeM = preset.strokeMm / 1000;
    const meanPistonSpeedMs = (2 * strokeM * this.currentRpm) / 60;

    // Inline-4 2nd-Order Secondary Inertia Vibration Index (characteristic of flat-plane I4 without balance shaft!)
    const omega = (this.currentRpm * 2 * Math.PI) / 60;
    const rMeters = strokeM * 0.5;
    const lMeters = preset.rodLengthMm / 1000;
    const lambda = rMeters / lMeters;
    const reciprocatingMassKg = 0.44 * Math.pow(preset.boreMm / 86, 2);
    // Peak 2nd-order force across 4 cylinders = 4 * m * r * omega^2 * lambda
    const f2Newtons = 4 * reciprocatingMassKg * rMeters * omega * omega * lambda;
    const secondOrderVibG = f2Newtons / (145 * 9.81); // normalized against 145 kg dressed engine block mass

    // Oil Pressure (bar): ~1.6 bar at 850 RPM idle, regulated at ~4.8 bar by relief valve above 4,200 RPM
    const oilPressureBar = this.currentRpm < 100
      ? 0
      : Math.min(5.1, 1.15 + (this.currentRpm / 4200) * 3.75);

    // Peak Cylinder Pressure (bar)
    const peakCylinderPressureBar = this.currentRpm < 100
      ? 1.0
      : 32 + (perf.torqueNm / 380) * 68 + (perf.knockIdx > 40 ? 18 : 0);

    // Valve-to-Piston minimum clearance (mm) — tightens slightly at very high RPM valve float or high lift
    const valveFloatMm = this.currentRpm > 6700 ? ((this.currentRpm - 6700) / 500) * 0.55 : 0;
    const valveToPistonClearanceMm = Math.max(0.6, 2.45 - valveFloatMm);

    // Compute exact per-cylinder Slider-Crank Kinematics & 4-Stroke Thermodynamics
    const rScene = (preset.strokeMm * 0.5) * MM_TO_SCENE;
    const lScene = preset.rodLengthMm * MM_TO_SCENE;
    const crankRad = THREE_MathUtilsDegToRad(this.masterCycleDeg);

    const cylinders: CylinderKinematics[] = [];
    for (let i = 0; i < 4; i++) {
      const throwOffset = CYL_THROW_OFFSETS_RAD[i];
      const fireOffsetDeg = CYL_FIRE_OFFSETS_DEG[i];
      const cylCycleDeg = ((this.masterCycleDeg - fireOffsetDeg) % 720 + 720) % 720;

      const pinAngle = crankRad + throwOffset;
      const sinPin = Math.sin(pinAngle);
      const cosPin = Math.cos(pinAngle);

      const crankPinX = rScene * sinPin;
      const crankPinY = rScene * cosPin;
      const rodVertical = Math.sqrt(Math.max(0.0001, lScene * lScene - crankPinX * crankPinX));
      const pistonY = crankPinY + rodVertical;

      // Angle of connecting rod from piston down to crankpin
      const rodAngleRad = Math.asin(Math.max(-0.95, Math.min(0.95, crankPinX / lScene)));

      // Determine 4-Stroke Phase & Valve Lift Curves (with realistic cam overlap around 360° TDC!)
      let phase: StrokePhaseName = 'power';
      let phaseLabelKo = '폭발';
      if (cylCycleDeg < 180) {
        phase = 'power';
        phaseLabelKo = '폭발';
      } else if (cylCycleDeg < 360) {
        phase = 'exhaust';
        phaseLabelKo = '배기';
      } else if (cylCycleDeg < 540) {
        phase = 'intake';
        phaseLabelKo = '흡기';
      } else {
        phase = 'compression';
        phaseLabelKo = '압축';
      }

      // Smooth sinusoidal cam lobe lift profiles
      // Exhaust opens at 152° (BBDC) and closes at 372° (ATDC overlap)
      const exhaustValveLift = smoothCamLobe(cylCycleDeg, 152, 372);
      // Intake opens at 348° (BTDC overlap) and closes at 568° (ABDC)
      const intakeValveLift = smoothCamLobe(cylCycleDeg, 348, 568);

      // Spark plug fires near (720 - ignitionAdvanceDeg) wrapping through +12 deg ATDC
      const sparkStart = 720 - this.params.ignitionAdvanceDeg;
      const sparkActive =
        (this.currentRpm > 0 || this.params.timeScale === 0) &&
        (cylCycleDeg >= sparkStart || cylCycleDeg <= 12);

      // Combustion & gas visual intensities
      let combustionIntensity = 0;
      if (cylCycleDeg >= 0 && cylCycleDeg < 145) {
        combustionIntensity = Math.pow(1 - cylCycleDeg / 145, 1.65);
      }

      let exhaustPulseIntensity = 0;
      if (cylCycleDeg >= 165 && cylCycleDeg < 360) {
        exhaustPulseIntensity = Math.sin(((cylCycleDeg - 165) / 195) * Math.PI) * 0.85;
      }

      let intakeMistIntensity = 0;
      if (cylCycleDeg >= 360 && cylCycleDeg < 545) {
        intakeMistIntensity = Math.sin(((cylCycleDeg - 360) / 185) * Math.PI) * 0.9;
      }

      let compressionIntensity = 0;
      if (cylCycleDeg >= 540 && cylCycleDeg <= 720) {
        compressionIntensity = Math.pow((cylCycleDeg - 540) / 180, 1.8);
      }

      // Instantaneous cylinder pressure trace
      let instantPressureBar = 1.0 + Math.max(0, perf.boostBar);
      if (phase === 'compression') {
        instantPressureBar += compressionIntensity * 18 * (1 + Math.max(0, perf.boostBar) * 0.5);
      } else if (phase === 'power') {
        instantPressureBar += combustionIntensity * (peakCylinderPressureBar - 2);
      } else if (phase === 'exhaust') {
        instantPressureBar = 1.35 + exhaustPulseIntensity * 1.1;
      }

      cylinders.push({
        index: i,
        cylinderNumber: i + 1,
        crankThrowOffsetRad: throwOffset,
        cycleDeg: cylCycleDeg,
        phase,
        phaseLabelKo,
        crankPinX,
        crankPinY,
        pistonY,
        rodAngleRad,
        intakeValveLift,
        exhaustValveLift,
        combustionIntensity,
        compressionIntensity,
        intakeMistIntensity,
        exhaustPulseIntensity,
        sparkActive,
        instantPressureBar,
      });
    }

    return {
      currentRpm: this.currentRpm,
      cycleDeg: this.masterCycleDeg,
      torqueNm: this.currentRpm > 50 ? perf.torqueNm : 0,
      powerPs: this.currentRpm > 50 ? perf.powerPs : 0,
      powerKw: this.currentRpm > 50 ? perf.powerKw : 0,
      manifoldPressureBar: perf.boostBar,
      coolantTempC: this.coolantTempC,
      oilPressureBar,
      meanPistonSpeedMs,
      secondOrderVibG,
      knockIndex: this.currentRpm > 50 ? perf.knockIdx : 0,
      peakCylinderPressureBar,
      volumetricEfficiencyPct: perf.vePct,
      thermalLoadPct: Math.min(100, Math.max(0, ((this.coolantTempC - 70) / 48) * 100)),
      valveToPistonClearanceMm,
      cylinders,
    };
  }
}

function THREE_MathUtilsDegToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function smoothCamLobe(angleDeg: number, openDeg: number, closeDeg: number): number {
  if (angleDeg < openDeg || angleDeg > closeDeg) return 0;
  const u = (angleDeg - openDeg) / (closeDeg - openDeg);
  return Math.pow(Math.sin(u * Math.PI), 1.35);
}
