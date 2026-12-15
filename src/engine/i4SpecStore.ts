import { CertifiedEngineSpec } from './i4Physics';

export const CERTIFIED_ENGINE_STORAGE_KEY = 'plant04_certified_i4_spec';

export interface ActivePlantEngineSpec extends CertifiedEngineSpec {
  fromLabCertification: boolean;
}

export const DEFAULT_OEM_I4_SPEC: ActivePlantEngineSpec = {
  certifiedAt: 'OEM-BASELINE',
  engineCode: 'LSHI-G4KT 2.0T-GDI',
  aspiration: 'turbo',
  displacementCc: 1998,
  boreMm: 86.0,
  strokeMm: 86.0,
  compressionRatio: 10.0,
  peakTorqueNm: 352,
  peakTorqueRpm: 2800,
  peakPowerPs: 254,
  peakPowerRpm: 5800,
  redlineRpm: 6800,
  maxKnockIndex: 0,
  maxCoolantTempC: 96,
  minValveClearanceMm: 2.45,
  fromLabCertification: false,
};

export function loadActiveEngineSpec(): ActivePlantEngineSpec {
  try {
    const raw = localStorage.getItem(CERTIFIED_ENGINE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_OEM_I4_SPEC };
    const parsed = JSON.parse(raw) as Partial<CertifiedEngineSpec>;
    if (!parsed.engineCode || !parsed.aspiration) {
      return { ...DEFAULT_OEM_I4_SPEC };
    }
    return {
      ...DEFAULT_OEM_I4_SPEC,
      ...parsed,
      fromLabCertification: true,
    };
  } catch {
    return { ...DEFAULT_OEM_I4_SPEC };
  }
}
