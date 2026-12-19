import {
  ApprovedPEProcessPlan,
  ASSEMBLY_RULES,
  BLOCK_MACHINING_FEATURES,
  HEAD_MACHINING_FEATURES,
  OPTIMAL_ASSEMBLY_ORDER,
} from '../pe/peTypes';

export const ME_LAYOUT_STORAGE_KEY = 'plant04_me_layout_plan';
export const ME_LAYOUT_SCHEMA_VERSION = 2;

export type MEStationId = string;

export type MELineId = 'block_machining' | 'head_machining' | 'engine_assembly';

export const ME_LINE_LABELS: Record<MELineId, string> = {
  block_machining: '가공A · 실린더 블록 라인',
  head_machining: '가공B · 실린더 헤드 라인',
  engine_assembly: '조립C · I4 엔진 조립/EOL 라인',
};

export const ME_LINE_SHORT_LABELS: Record<MELineId, string> = {
  block_machining: '가공A · 블록',
  head_machining: '가공B · 헤드',
  engine_assembly: '조립C · 엔진+EOL',
};

export type AutomationGrade = 'full_auto' | 'semi_auto' | 'manual';

export type FixtureJigType = 'hydraulic_auto' | 'rollover_stand' | 'manual_toggle';

export type FeedingMethod = 'transfer_conveyor' | 'agv_kitting' | 'hoist_rail';

export type PokaYokeType = 'vision_servo' | 'barcode_sensor' | 'manual_gauge';

export type SafetyErgonomicsType = 'safety_fence' | 'light_curtain' | 'ergo_mat_andon';

export type LayoutTopologyId =
  | 'north_south_shops'
  | 'west_east_partition'
  | 'dual_straight_spines'
  | 'u_cellular_craft';

export type OptimizationGoal =
  | 'balanced_slp'
  | 'min_material_flow'
  | 'operator_ergonomics'
  | 'compact_capex';

export interface ZoneRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PartitionWallSpec {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  labelKo: string;
}

export interface LineAnchorSet {
  blockHopperPos: { x: number; z: number };
  blockWasherPos: { x: number; z: number };
  headLoaderPos: { x: number; z: number };
  headWasherPos: { x: number; z: number };
  assemblyEntryPos: { x: number; z: number };
  stagingPos: { x: number; z: number };
  partitionWalls: PartitionWallSpec[];
  machiningZoneRect: ZoneRect;
  assemblyZoneRect: ZoneRect;
}

export interface MEStationDesign {
  id: MEStationId;
  lineId: MELineId;
  lineSeqIndex: number; // Exact 0-based order from ApprovedPEProcessPlan
  opCode: string; // e.g., B-OP10, H-OP10, A-OP10, A-EOL
  sourcePeCode: string; // BLK-M1..M6, HD-M1..M5, SUB-01..09, EOL-10
  name: string;
  shortName: string;
  zoneCategory: 'wet_machining' | 'clean_assembly' | 'test_qc';
  peSourceSummary: string;
  grade: AutomationGrade;
  fixture: FixtureJigType;
  feeding: FeedingMethod;
  pokayoke: PokaYokeType;
  safety: SafetyErgonomicsType;
  // Floor placement in PLANT 04 world coordinates (44m x 34m hall)
  x: number;
  z: number;
  rotationY: number; // radians
}

export interface ComputedStationMetrics {
  cycleTimeSec: number;
  capexKUsd: number;
  operators: number;
  widthM: number;
  depthM: number;
  qualityScore: number;
  ergoScore: number;
  equipmentTitle: string;
}

export interface LayoutScoreBreakdown {
  topology: LayoutTopologyId;
  topologyNameKo: string;
  totalScore: number; // 0..100
  materialFlowMeters: number;
  operatorWalkMeters: number;
  floorUtilizationPct: number;
  bottleneckSec: number;
  blockBottleneckSec: number;
  headBottleneckSec: number;
  assemblyBottleneckSec: number;
  estimatedJph: number;
  totalCapexKUsd: number;
  totalOperators: number;
  machiningOperators: number;
  assemblyOperators: number;
  isWetCleanSeparated: boolean;
  clearanceConflicts: string[];
  recommendationReasonKo: string;
}

export interface ApprovedMELayoutPlan {
  schemaVersion: number;
  approvedAt: string;
  layoutCode: string;
  sourcePePlanCode: string;
  topology: LayoutTopologyId;
  topologyNameKo: string;
  anchors: LineAnchorSet;
  lineCounts: {
    block: number;
    head: number;
    assembly: number;
  };
  stations: MEStationDesign[];
  metrics: LayoutScoreBreakdown;
}

export const TOPOLOGY_LABELS: Record<LayoutTopologyId, string> = {
  north_south_shops: '남북 동(棟) 완전 분리형 (북측 가공동 ‖ 중앙통로 ‖ 남측 U자 조립동)',
  west_east_partition: '좌우 격벽 분리형 (서측 습식 가공동 ‖ 유리격벽 ‖ 동측 청정 조립동)',
  dual_straight_spines: '병렬 고속 직선형 (북측 블록·헤드 가공 ‖ 남측 직선 조립 스파인)',
  u_cellular_craft: '3-셀룰러 수작업 협업형 (블록 U-셀 · 헤드 U-셀 ‖ 격벽 ‖ 조립 U-셀)',
};

export const TOPOLOGY_SHORT_TAGS: Record<LayoutTopologyId, string> = {
  north_south_shops: 'NS-SHOPS',
  west_east_partition: 'WE-PART',
  dual_straight_spines: 'DUAL-SPINE',
  u_cellular_craft: '3U-CELL',
};

interface StationSpecMeta {
  baseCycleSecByGrade: Record<AutomationGrade, number>;
  machineNamesByGrade: Record<AutomationGrade, string>;
  capexKUsdByGrade: Record<AutomationGrade, number>;
  operatorsByGrade: Record<AutomationGrade, number>;
  footprintByGrade: Record<AutomationGrade, { width: number; depth: number }>;
}

const SINGLE_OP_FOOTPRINT: Record<AutomationGrade, { width: number; depth: number }> = {
  full_auto: { width: 1.95, depth: 1.7 },
  semi_auto: { width: 1.8, depth: 1.6 },
  manual: { width: 1.68, depth: 1.52 },
};

const EQUIPMENT_TITLE_MAP: Record<string, Record<AutomationGrade, string>> = {
  // Block Machining (BLK-M1..M6)
  blk_deck_mill: {
    full_auto: '5축 데크 정밀 면삭 VMC',
    semi_auto: '반자동 데크 밀링 & 지브 로딩 셀',
    manual: '수동 범용 페이스 밀링 정반',
  },
  blk_main_bore: {
    full_auto: '수평 크랭크 메인 라인보링 CNC',
    semi_auto: '반자동 메인 저널 보링 스테이션',
    manual: '수동 라인 보링바 & 다이얼 게이지대',
  },
  blk_cyl_rough: {
    full_auto: '4축 실린더 보어 조보링 전용기',
    semi_auto: '반자동 보어 조보링 & 호이스트 셀',
    manual: '수동 단축 보어 황삭 가공대',
  },
  blk_cyl_hone: {
    full_auto: '트윈 스핀들 플랫폼 호닝 CNC',
    semi_auto: '반자동 호닝 & 에어마이크로 셀',
    manual: '수동 보어 호닝 & 정반 조도 측정대',
  },
  blk_bolt_tap: {
    full_auto: '고속 10축 볼트홀 드릴·탭 센터',
    semi_auto: '반자동 인덱스 드릴·롤링탭 셀',
    manual: '수동 레이디얼 드릴 & 핸드탭 작업대',
  },
  blk_oil_gallery: {
    full_auto: '고압 심공 오일갤러리 건드릴 CNC',
    semi_auto: '반자동 건드릴링 & 디버링 셀',
    manual: '수동 유로 홀 가공 & 에어블로우 작업대',
  },
  // Head Machining (HD-M1..M5)
  hd_deck_mill: {
    full_auto: '5축 헤드 연소실 데크 면삭 VMC',
    semi_auto: '반자동 헤드 데크 밀링 셀',
    manual: '수동 헤드 하부면 평면 정반 작업대',
  },
  hd_valve_seat: {
    full_auto: '16V 시트·가이드 전용 정밀 보링기',
    semi_auto: '반자동 밸브시트 리머 & 진공기밀 셀',
    manual: '수동 밸브시트 래핑 & 리크 검사대',
  },
  hd_cam_bore: {
    full_auto: '트윈스핀들 DOHC 캠 라인보링기',
    semi_auto: '반자동 캠 베어링 보링 스테이션',
    manual: '수동 캠 저널 정밀 정렬 작업대',
  },
  hd_port_flange: {
    full_auto: '5축 흡·배기 포트 플랜지 밀링 셀',
    semi_auto: '반자동 인덱스 플랜지 가공 스테이션',
    manual: '수동 포트 플랜지 밀링·스터드 작업대',
  },
  hd_plug_gdi: {
    full_auto: '5축 점화플러그·GDI 홀 드릴링 센터',
    semi_auto: '반자동 GDI 노즐 홀 가공 셀',
    manual: '수동 점화웰·나사 탭 정밀 작업대',
  },
  // Engine Assembly (SUB-01..09 + EOL)
  assy_block: {
    full_auto: '자동 블록 투입 & 레이저 각인 셀',
    semi_auto: '호이스트 블록 안착 & 바코드 스캔대',
    manual: '수작업 블록 클램핑 & 시리얼 각인대',
  },
  assy_crankshaft: {
    full_auto: '6축 크랭크 안착 로봇 & 5축 너트러너',
    semi_auto: '반자동 롤오버 & 메인캡 서보 토크암',
    manual: '수작업 크랭크 조립 & 토크렌치 벤치',
  },
  assy_pistons: {
    full_auto: '6축 피스톤·링 자동압입 로봇 셀',
    semi_auto: '반자동 링 컴프레서 & 서보 체결 셀',
    manual: '수작업 피스톤 링 삽입 크래프트 벤치',
  },
  assy_oil_pan: {
    full_auto: '자동 FIPG 비드 도포 & 오일팬 체결 셀',
    semi_auto: '반자동 실링 건 & 오일팬 볼트암',
    manual: '수작업 오일팬 실링 & 크로스 토크대',
  },
  assy_head: {
    full_auto: '6축 헤드 도킹 로봇 & 10축 소성체결',
    semi_auto: '에어발란서 헤드 도킹 & 다축 체결대',
    manual: '수작업 개스킷·16V 헤드 합체 벤치',
  },
  assy_valvetrain: {
    full_auto: 'DOHC 듀얼 캠·16V 자동 장착 로봇',
    semi_auto: '반자동 캠 캡 체결 & 태핏 측정 셀',
    manual: '수작업 캠샤프트·점화코일 정밀 조립대',
  },
  assy_timing: {
    full_auto: '비전 TDC 정렬 & 자동 타이밍 체인 셀',
    semi_auto: '비전 가이드 & 타이밍 텐셔너 작업대',
    manual: '수작업 2:1 타이밍 위상 동기화 벤치',
  },
  assy_intake: {
    full_auto: '자동 흡기 매니폴드·GDI 레일 로봇',
    semi_auto: '서보 토크암 & 연료라인 기밀 셀',
    manual: '수작업 흡기 플레넘·하네스 의장 벤치',
  },
  assy_exhaust_turbo: {
    full_auto: '배기·트윈스크롤 터보 자동 장착 셀',
    semi_auto: '호이스트 어시스트 터보 모듈 의장대',
    manual: '수작업 배기·터보 차지파이프 의장대',
  },
  assy_eol_test: {
    full_auto: '전자동 모터링 콜드테스트 & 리크 부스',
    semi_auto: '반자동 퀵커플러 스핀 테스트 벤치',
    manual: '수작업 공압 리크 · 내시경 최종 검사대',
  },
};

function getStationSpecMeta(design: MEStationDesign): StationSpecMeta {
  const names = EQUIPMENT_TITLE_MAP[design.id] ?? {
    full_auto: `${design.sourcePeCode} 전자동 전용 설비 셀`,
    semi_auto: `${design.sourcePeCode} 반자동 협업 스테이션`,
    manual: `${design.sourcePeCode} 수작업 정밀 워크벤치`,
  };

  if (design.lineId === 'block_machining') {
    const feat = BLOCK_MACHINING_FEATURES.find((f) => f.id === design.id);
    const baseCt = feat?.baseCycleSec ?? 32;
    return {
      baseCycleSecByGrade: {
        full_auto: Math.max(24, Math.round(baseCt * 0.96)),
        semi_auto: Math.round(baseCt * 1.18),
        manual: Math.round(baseCt * 1.48),
      },
      machineNamesByGrade: names,
      capexKUsdByGrade: { full_auto: 195, semi_auto: 112, manual: 46 },
      operatorsByGrade: { full_auto: 0, semi_auto: 1, manual: 1 },
      footprintByGrade: SINGLE_OP_FOOTPRINT,
    };
  }

  if (design.lineId === 'head_machining') {
    const feat = HEAD_MACHINING_FEATURES.find((f) => f.id === design.id);
    const baseCt = feat?.baseCycleSec ?? 30;
    return {
      baseCycleSecByGrade: {
        full_auto: Math.max(23, Math.round(baseCt * 0.95)),
        semi_auto: Math.round(baseCt * 1.18),
        manual: Math.round(baseCt * 1.46),
      },
      machineNamesByGrade: names,
      capexKUsdByGrade: { full_auto: 175, semi_auto: 98, manual: 42 },
      operatorsByGrade: { full_auto: 0, semi_auto: 1, manual: 1 },
      footprintByGrade: SINGLE_OP_FOOTPRINT,
    };
  }

  if (design.id === 'assy_eol_test') {
    return {
      baseCycleSecByGrade: { full_auto: 32, semi_auto: 38, manual: 47 },
      machineNamesByGrade: names,
      capexKUsdByGrade: { full_auto: 280, semi_auto: 145, manual: 58 },
      operatorsByGrade: { full_auto: 0, semi_auto: 1, manual: 1 },
      footprintByGrade: SINGLE_OP_FOOTPRINT,
    };
  }

  const rule = ASSEMBLY_RULES.find((r) => `assy_${r.id}` === design.id);
  const baseCt = rule?.cycleTimeSec ?? 32;
  return {
    baseCycleSecByGrade: {
      full_auto: Math.max(21, Math.round(baseCt * 0.88)),
      semi_auto: Math.round(baseCt * 1.04),
      manual: Math.round(baseCt * 1.24),
    },
    machineNamesByGrade: names,
    capexKUsdByGrade: { full_auto: 155, semi_auto: 82, manual: 28 },
    operatorsByGrade: { full_auto: 0, semi_auto: 1, manual: 1 },
    footprintByGrade: SINGLE_OP_FOOTPRINT,
  };
}

export function computeStationMetrics(design: MEStationDesign): ComputedStationMetrics {
  const meta = getStationSpecMeta(design);
  let ct = meta.baseCycleSecByGrade[design.grade];
  let capex = meta.capexKUsdByGrade[design.grade];
  const operators = meta.operatorsByGrade[design.grade];
  let widthM = meta.footprintByGrade[design.grade].width;
  let depthM = meta.footprintByGrade[design.grade].depth;

  if (design.fixture === 'hydraulic_auto') {
    ct -= 2.0;
    capex += 14;
  } else if (design.fixture === 'rollover_stand') {
    ct -= 1.0;
    capex += 8;
  } else {
    ct += 2.2;
  }

  if (design.feeding === 'transfer_conveyor') {
    ct -= 1.4;
    capex += 10;
  } else if (design.feeding === 'agv_kitting') {
    capex += 9;
    depthM += 0.08;
  } else {
    ct += 0.8;
    capex += 6;
  }

  let qualityScore = design.grade === 'full_auto' ? 96 : design.grade === 'semi_auto' ? 93 : 89;
  if (design.pokayoke === 'vision_servo') {
    qualityScore += 3.5;
    capex += 16;
  } else if (design.pokayoke === 'barcode_sensor') {
    qualityScore += 1.8;
    capex += 6;
  } else {
    ct += 1.2;
  }

  let ergoScore = design.grade === 'full_auto' ? 95 : 86;
  if (design.safety === 'safety_fence') {
    widthM += 0.16;
    depthM += 0.16;
    capex += 7;
    ergoScore += design.grade === 'manual' ? -4 : 3;
  } else if (design.safety === 'light_curtain') {
    capex += 9;
    ergoScore += 4;
  } else {
    capex += 4;
    ergoScore += design.grade !== 'full_auto' ? 9 : -3;
  }

  return {
    cycleTimeSec: Math.max(18, Number(ct.toFixed(1))),
    capexKUsd: Math.round(capex),
    operators,
    widthM: Number(widthM.toFixed(2)),
    depthM: Number(depthM.toFixed(2)),
    qualityScore: Math.min(99.8, Number(qualityScore.toFixed(1))),
    ergoScore: Math.min(99, Math.max(70, Math.round(ergoScore))),
    equipmentTitle: meta.machineNamesByGrade[design.grade],
  };
}

function defaultEquipmentConfigForOp(id: string, lineId: MELineId): Pick<
  MEStationDesign,
  'grade' | 'fixture' | 'feeding' | 'pokayoke' | 'safety'
> {
  if (lineId === 'block_machining' || lineId === 'head_machining') {
    if (id === 'blk_bolt_tap' || id === 'hd_port_flange') {
      return {
        grade: 'semi_auto',
        fixture: 'hydraulic_auto',
        feeding: 'transfer_conveyor',
        pokayoke: 'barcode_sensor',
        safety: 'light_curtain',
      };
    }
    return {
      grade: 'full_auto',
      fixture: 'hydraulic_auto',
      feeding: 'transfer_conveyor',
      pokayoke: 'vision_servo',
      safety: 'safety_fence',
    };
  }

  if (id === 'assy_oil_pan' || id === 'assy_head' || id === 'assy_eol_test') {
    return {
      grade: 'full_auto',
      fixture: 'hydraulic_auto',
      feeding: 'transfer_conveyor',
      pokayoke: 'vision_servo',
      safety: id === 'assy_eol_test' ? 'light_curtain' : 'safety_fence',
    };
  }

  if (id === 'assy_block' || id === 'assy_crankshaft' || id === 'assy_valvetrain') {
    return {
      grade: 'semi_auto',
      fixture: 'rollover_stand',
      feeding: 'transfer_conveyor',
      pokayoke: 'barcode_sensor',
      safety: 'ergo_mat_andon',
    };
  }

  return {
    grade: 'manual',
    fixture: 'rollover_stand',
    feeding: 'agv_kitting',
    pokayoke: 'barcode_sensor',
    safety: 'ergo_mat_andon',
  };
}

function shortenKoreanTitle(raw: string, fallback: string): string {
  const cleaned = raw.replace(/\([^)]*\)/g, '').trim();
  const words = cleaned.split(/\s+/);
  if (words.length <= 2) return cleaned.slice(0, 11) || fallback;
  return words.slice(0, 2).join(' ').slice(0, 11);
}

/**
 * Generates Shop-Floor ME stations directly mirroring EVERY operation and sequence order
 * distributed in Advanced PE (pe.html): Line A (Block Machining), Line B (Head Machining),
 * and Line C (Engine Assembly + EOL Cold-Test).
 */
export function buildMEStationsFromPEPlan(
  pePlan: ApprovedPEProcessPlan | null,
  previous?: MEStationDesign[],
): MEStationDesign[] {
  const prevMap = new Map<string, MEStationDesign>();
  if (previous) {
    for (const p of previous) prevMap.set(p.id, p);
  }

  const blockIds =
    pePlan?.blockSequence?.length &&
    pePlan.blockSequence.every((id) => BLOCK_MACHINING_FEATURES.some((f) => f.id === id))
      ? pePlan.blockSequence
      : BLOCK_MACHINING_FEATURES.map((f) => f.id);

  const headIds =
    pePlan?.headSequence?.length &&
    pePlan.headSequence.every((id) => HEAD_MACHINING_FEATURES.some((f) => f.id === id))
      ? pePlan.headSequence
      : HEAD_MACHINING_FEATURES.map((f) => f.id);

  const assyIds =
    pePlan?.assemblySequence?.length &&
    pePlan.assemblySequence.every((id) => ASSEMBLY_RULES.some((r) => r.id === id))
      ? pePlan.assemblySequence
      : [...OPTIMAL_ASSEMBLY_ORDER];

  const out: MEStationDesign[] = [];

  // Line A: Cylinder Block Wet Machining Line
  blockIds.forEach((featId, idx) => {
    const feat = BLOCK_MACHINING_FEATURES.find((f) => f.id === featId)!;
    const prev = prevMap.get(feat.id);
    const def = defaultEquipmentConfigForOp(feat.id, 'block_machining');
    out.push({
      id: feat.id,
      lineId: 'block_machining',
      lineSeqIndex: idx,
      opCode: `B-OP${(idx + 1) * 10}`,
      sourcePeCode: feat.code,
      name: feat.name,
      shortName: shortenKoreanTitle(feat.name, feat.code),
      zoneCategory: 'wet_machining',
      peSourceSummary: `[선행생기 ${feat.code}] ${feat.zoneLabel} · ${feat.toolSpec} · ${feat.toleranceSpec}`,
      grade: prev?.grade ?? def.grade,
      fixture: prev?.fixture ?? def.fixture,
      feeding: prev?.feeding ?? def.feeding,
      pokayoke: prev?.pokayoke ?? def.pokayoke,
      safety: prev?.safety ?? def.safety,
      x: prev?.x ?? 0,
      z: prev?.z ?? 0,
      rotationY: prev?.rotationY ?? 0,
    });
  });

  // Line B: Cylinder Head Wet Machining Line
  headIds.forEach((featId, idx) => {
    const feat = HEAD_MACHINING_FEATURES.find((f) => f.id === featId)!;
    const prev = prevMap.get(feat.id);
    const def = defaultEquipmentConfigForOp(feat.id, 'head_machining');
    out.push({
      id: feat.id,
      lineId: 'head_machining',
      lineSeqIndex: idx,
      opCode: `H-OP${(idx + 1) * 10}`,
      sourcePeCode: feat.code,
      name: feat.name,
      shortName: shortenKoreanTitle(feat.name, feat.code),
      zoneCategory: 'wet_machining',
      peSourceSummary: `[선행생기 ${feat.code}] ${feat.zoneLabel} · ${feat.toolSpec} · ${feat.toleranceSpec}`,
      grade: prev?.grade ?? def.grade,
      fixture: prev?.fixture ?? def.fixture,
      feeding: prev?.feeding ?? def.feeding,
      pokayoke: prev?.pokayoke ?? def.pokayoke,
      safety: prev?.safety ?? def.safety,
      x: prev?.x ?? 0,
      z: prev?.z ?? 0,
      rotationY: prev?.rotationY ?? 0,
    });
  });

  // Line C: Clean Engine Assembly Line (exact DFA sequence) + Final EOL Cold-Test Station
  assyIds.forEach((subId, idx) => {
    const rule = ASSEMBLY_RULES.find((r) => r.id === subId)!;
    const stationId = `assy_${rule.id}`;
    const prev = prevMap.get(stationId);
    const def = defaultEquipmentConfigForOp(stationId, 'engine_assembly');
    out.push({
      id: stationId,
      lineId: 'engine_assembly',
      lineSeqIndex: idx,
      opCode: `A-OP${(idx + 1) * 10}`,
      sourcePeCode: rule.code,
      name: rule.name,
      shortName: shortenKoreanTitle(rule.name, rule.code),
      zoneCategory: 'clean_assembly',
      peSourceSummary: `[선행생기 ${rule.code}] ${rule.torqueOrCheckSpec}`,
      grade: prev?.grade ?? def.grade,
      fixture: prev?.fixture ?? def.fixture,
      feeding: prev?.feeding ?? def.feeding,
      pokayoke: prev?.pokayoke ?? def.pokayoke,
      safety: prev?.safety ?? def.safety,
      x: prev?.x ?? 0,
      z: prev?.z ?? 0,
      rotationY: prev?.rotationY ?? 0,
    });
  });

  // Append EOL Cold-Test QC booth at end of Line C
  const eolPrev = prevMap.get('assy_eol_test');
  const eolDef = defaultEquipmentConfigForOp('assy_eol_test', 'engine_assembly');
  out.push({
    id: 'assy_eol_test',
    lineId: 'engine_assembly',
    lineSeqIndex: assyIds.length,
    opCode: 'A-EOL',
    sourcePeCode: 'EOL-10',
    name: 'EOL 콜드테스트 · 압축/기밀 최종검사',
    shortName: '콜드테스트 검사',
    zoneCategory: 'test_qc',
    peSourceSummary: '완조립 I4 엔진 모터링 토크 · 압축/오일 기밀 · NVH 파형 최종 판정',
    grade: eolPrev?.grade ?? eolDef.grade,
    fixture: eolPrev?.fixture ?? eolDef.fixture,
    feeding: eolPrev?.feeding ?? eolDef.feeding,
    pokayoke: eolPrev?.pokayoke ?? eolDef.pokayoke,
    safety: eolPrev?.safety ?? eolDef.safety,
    x: eolPrev?.x ?? 0,
    z: eolPrev?.z ?? 0,
    rotationY: eolPrev?.rotationY ?? 0,
  });

  return out;
}

export function getStationCompactCode(st: MEStationDesign): string {
  if (st.id === 'assy_eol_test') return 'EOL';
  const prefix =
    st.lineId === 'block_machining' ? 'B' : st.lineId === 'head_machining' ? 'H' : 'A';
  return `${prefix}${st.lineSeqIndex + 1}`;
}

export function loadApprovedMELayout(): ApprovedMELayoutPlan | null {
  try {
    const raw = localStorage.getItem(ME_LAYOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ApprovedMELayoutPlan>;
    if (
      parsed.schemaVersion !== ME_LAYOUT_SCHEMA_VERSION ||
      !parsed.layoutCode ||
      !parsed.anchors ||
      !Array.isArray(parsed.stations) ||
      parsed.stations.length < 10
    ) {
      return null;
    }
    return parsed as ApprovedMELayoutPlan;
  } catch {
    return null;
  }
}
