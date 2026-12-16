export const ME_LAYOUT_STORAGE_KEY = 'plant04_me_layout_plan';

export type MEStationId =
  | 'st10_block_cnc'
  | 'st20_head_cnc'
  | 'st30_short_block'
  | 'st40_long_block'
  | 'st50_dress_up'
  | 'st60_eol_test';

export type AutomationGrade = 'full_auto' | 'semi_auto' | 'manual';

export type FixtureJigType = 'hydraulic_auto' | 'rollover_stand' | 'manual_toggle';

export type FeedingMethod = 'transfer_conveyor' | 'agv_kitting' | 'hoist_rail';

export type PokaYokeType = 'vision_servo' | 'barcode_sensor' | 'manual_gauge';

export type SafetyErgonomicsType = 'safety_fence' | 'light_curtain' | 'ergo_mat_andon';

export type LayoutTopologyId =
  | 'spine_straight'
  | 't_subline_merge'
  | 'u_cellular'
  | 'l_segmented';

export type OptimizationGoal =
  | 'balanced_slp'
  | 'min_material_flow'
  | 'operator_ergonomics'
  | 'compact_capex';

export interface MEStationProcessCatalog {
  id: MEStationId;
  opCode: string;
  name: string;
  shortName: string;
  zoneCategory: 'wet_machining' | 'clean_assembly' | 'test_qc';
  peSourceSummary: string;
  machineNamesByGrade: Record<AutomationGrade, string>;
  baseCycleSecByGrade: Record<AutomationGrade, number>;
  capexKUsdByGrade: Record<AutomationGrade, number>;
  operatorsByGrade: Record<AutomationGrade, number>;
  footprintByGrade: Record<AutomationGrade, { width: number; depth: number }>;
}

export interface MEStationDesign {
  id: MEStationId;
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
  estimatedJph: number;
  totalCapexKUsd: number;
  totalOperators: number;
  clearanceConflicts: string[];
  recommendationReasonKo: string;
}

export interface ApprovedMELayoutPlan {
  approvedAt: string;
  layoutCode: string;
  sourcePePlanCode: string;
  topology: LayoutTopologyId;
  topologyNameKo: string;
  hopperPos: { x: number; z: number };
  stagingPos: { x: number; z: number };
  stations: MEStationDesign[];
  metrics: LayoutScoreBreakdown;
}

export const ME_STATION_CATALOG: MEStationProcessCatalog[] = [
  {
    id: 'st10_block_cnc',
    opCode: 'OP-10',
    name: '실린더 블록 가공 공정',
    shortName: 'OP-10 블록가공',
    zoneCategory: 'wet_machining',
    peSourceSummary: '선행생기 BLK-M1~M6 (데크 면삭 · 메인저널 · 4기통 보어 조보링/호닝 · 탭 · 유로)',
    machineNamesByGrade: {
      full_auto: '5축 트윈스핀들 CNC 보링·호닝 머시닝센터',
      semi_auto: '반자동 인덱스 CNC & 지브호이스트 로딩 셀',
      manual: '수동 범용 수직 보링기 & 정반 보어게이지 작업대',
    },
    baseCycleSecByGrade: { full_auto: 35, semi_auto: 43, manual: 55 },
    capexKUsdByGrade: { full_auto: 420, semi_auto: 235, manual: 95 },
    operatorsByGrade: { full_auto: 0, semi_auto: 1, manual: 2 },
    footprintByGrade: {
      full_auto: { width: 3.1, depth: 2.5 },
      semi_auto: { width: 2.8, depth: 2.3 },
      manual: { width: 2.5, depth: 2.1 },
    },
  },
  {
    id: 'st20_head_cnc',
    opCode: 'OP-20',
    name: '실린더 헤드 가공 공정',
    shortName: 'OP-20 헤드가공',
    zoneCategory: 'wet_machining',
    peSourceSummary: '선행생기 HD-M1~M5 (연소실 면삭 · 16밸브 시트/가이드 · DOHC 캠 보링 · GDI 홀)',
    machineNamesByGrade: {
      full_auto: '5축 고속 헤드 머시닝 & 16V 시트 보링 셀',
      semi_auto: '반자동 헤드 밀링 & 밸브시트 리머 스테이션',
      manual: '수동 헤드 가공 & 진공 시트 기밀 수작업대',
    },
    baseCycleSecByGrade: { full_auto: 33, semi_auto: 41, manual: 52 },
    capexKUsdByGrade: { full_auto: 380, semi_auto: 210, manual: 88 },
    operatorsByGrade: { full_auto: 0, semi_auto: 1, manual: 1 },
    footprintByGrade: {
      full_auto: { width: 2.9, depth: 2.4 },
      semi_auto: { width: 2.6, depth: 2.2 },
      manual: { width: 2.4, depth: 2.0 },
    },
  },
  {
    id: 'st30_short_block',
    opCode: 'OP-30',
    name: '쇼트블록 조립 공정 (크랭크·피스톤)',
    shortName: 'OP-30 쇼트블록',
    zoneCategory: 'clean_assembly',
    peSourceSummary: '선행생기 SUB-01~04 (블록 클램핑 → 크랭크샤프트 → 4피스톤·링·로드 → 오일팬 실링)',
    machineNamesByGrade: {
      full_auto: '6축 피스톤 자동삽입 로봇 & 다축 너트러너 셀',
      semi_auto: '반자동 롤오버 스탠드 & 서보 EC 토크암 스테이션',
      manual: '수작업 피스톤 링 삽입 & 수동 토크렌치 조립벤치',
    },
    baseCycleSecByGrade: { full_auto: 36, semi_auto: 41, manual: 50 },
    capexKUsdByGrade: { full_auto: 355, semi_auto: 175, manual: 54 },
    operatorsByGrade: { full_auto: 0, semi_auto: 1, manual: 2 },
    footprintByGrade: {
      full_auto: { width: 3.0, depth: 2.5 },
      semi_auto: { width: 2.6, depth: 2.2 },
      manual: { width: 2.4, depth: 2.0 },
    },
  },
  {
    id: 'st40_long_block',
    opCode: 'OP-40',
    name: '롱블록 합체 공정 (16V 헤드·DOHC 캠)',
    shortName: 'OP-40 헤드합체',
    zoneCategory: 'clean_assembly',
    peSourceSummary: '선행생기 SUB-05~06 (MLS 개스킷 · 16V 헤드 도킹 · 10축 볼트 · DOHC 캠/코일)',
    machineNamesByGrade: {
      full_auto: '6축 헤드 도킹 로봇 & 10축 동시 소성체결 셀',
      semi_auto: '에어발란서 호이스트 어시스트 & 다축 체결 스테이션',
      manual: '수작업 실린더 헤드 안착 & 태핏 간극 수동 조정대',
    },
    baseCycleSecByGrade: { full_auto: 35, semi_auto: 40, manual: 49 },
    capexKUsdByGrade: { full_auto: 390, semi_auto: 190, manual: 62 },
    operatorsByGrade: { full_auto: 0, semi_auto: 1, manual: 2 },
    footprintByGrade: {
      full_auto: { width: 3.0, depth: 2.5 },
      semi_auto: { width: 2.7, depth: 2.2 },
      manual: { width: 2.4, depth: 2.0 },
    },
  },
  {
    id: 'st50_dress_up',
    opCode: 'OP-50',
    name: '타이밍 · 흡배기/터보 의장 공정',
    shortName: 'OP-50 의장조립',
    zoneCategory: 'clean_assembly',
    peSourceSummary: '선행생기 SUB-07~09 (2:1 타이밍 체인 · 흡기 GDI 레일 · 배기/트윈스크롤 터보)',
    machineNamesByGrade: {
      full_auto: '비전 TDC 위상정렬 & 자동 드레스업 갠트리 셀',
      semi_auto: '비전 위상 가이드 & 툴발란서 협업 의장 스테이션',
      manual: '수작업 타이밍·터보·연료하네스 숙련 의장 워크벤치',
    },
    baseCycleSecByGrade: { full_auto: 36, semi_auto: 39, manual: 44 },
    capexKUsdByGrade: { full_auto: 330, semi_auto: 150, manual: 48 },
    operatorsByGrade: { full_auto: 0, semi_auto: 1, manual: 2 },
    footprintByGrade: {
      full_auto: { width: 2.8, depth: 2.4 },
      semi_auto: { width: 2.6, depth: 2.1 },
      manual: { width: 2.4, depth: 1.95 },
    },
  },
  {
    id: 'st60_eol_test',
    opCode: 'OP-60',
    name: 'EOL 콜드테스트 · 최종 품질검사',
    shortName: 'OP-60 콜드검사',
    zoneCategory: 'test_qc',
    peSourceSummary: '완조립 I4 엔진 모터링 회전 토크 · 압축/오일 기밀 · NVH 파형 최종 판정',
    machineNamesByGrade: {
      full_auto: '전자동 서보 모터링 콜드테스트 & 헬륨 리크 부스',
      semi_auto: '반자동 퀵커플러 스핀 테스트 벤치',
      manual: '수작업 공압 리크 · 내시경/토크 마킹 품질 검사대',
    },
    baseCycleSecByGrade: { full_auto: 32, semi_auto: 38, manual: 47 },
    capexKUsdByGrade: { full_auto: 345, semi_auto: 180, manual: 64 },
    operatorsByGrade: { full_auto: 0, semi_auto: 1, manual: 1 },
    footprintByGrade: {
      full_auto: { width: 2.8, depth: 2.3 },
      semi_auto: { width: 2.6, depth: 2.1 },
      manual: { width: 2.3, depth: 1.95 },
    },
  },
];

export const TOPOLOGY_LABELS: Record<LayoutTopologyId, string> = {
  t_subline_merge: 'T자형 블록·헤드 서브라인 합류 레이아웃',
  u_cellular: 'U자형 작업자 협업 셀룰러 레이아웃',
  spine_straight: '직선형 고속 트랜스퍼 스파인 레이아웃',
  l_segmented: 'L자형 가공(Wet)·조립(Clean) 분리 레이아웃',
};

export function computeStationMetrics(design: MEStationDesign): ComputedStationMetrics {
  const cat = ME_STATION_CATALOG.find((c) => c.id === design.id)!;
  let ct = cat.baseCycleSecByGrade[design.grade];
  let capex = cat.capexKUsdByGrade[design.grade];
  const operators = cat.operatorsByGrade[design.grade];
  let widthM = cat.footprintByGrade[design.grade].width;
  let depthM = cat.footprintByGrade[design.grade].depth;

  // Fixture adjustments
  if (design.fixture === 'hydraulic_auto') {
    ct -= 2.0;
    capex += 22;
  } else if (design.fixture === 'rollover_stand') {
    ct -= 1.0;
    capex += 12;
  } else {
    ct += 2.5;
  }

  // Feeding adjustments
  if (design.feeding === 'transfer_conveyor') {
    ct -= 1.5;
    capex += 18;
  } else if (design.feeding === 'agv_kitting') {
    capex += 14;
    depthM += 0.15;
  } else {
    ct += 1.0;
    capex += 8;
  }

  // Poka-Yoke quality adjustments
  let qualityScore = design.grade === 'full_auto' ? 96 : design.grade === 'semi_auto' ? 93 : 89;
  if (design.pokayoke === 'vision_servo') {
    qualityScore += 3.5;
    capex += 25;
  } else if (design.pokayoke === 'barcode_sensor') {
    qualityScore += 1.8;
    capex += 9;
  } else {
    ct += 1.5;
  }

  // Safety & Ergonomics adjustments
  let ergoScore = design.grade === 'full_auto' ? 95 : 86;
  if (design.safety === 'safety_fence') {
    widthM += 0.22;
    depthM += 0.22;
    capex += 10;
    ergoScore += design.grade === 'manual' ? -4 : 3;
  } else if (design.safety === 'light_curtain') {
    capex += 14;
    ergoScore += 4;
  } else {
    // Ergo mat + Andon tower excels for manual & semi-auto operators
    capex += 5;
    ergoScore += design.grade !== 'full_auto' ? 9 : -3;
  }

  return {
    cycleTimeSec: Math.max(22, Number(ct.toFixed(1))),
    capexKUsd: Math.round(capex),
    operators,
    widthM: Number(widthM.toFixed(2)),
    depthM: Number(depthM.toFixed(2)),
    qualityScore: Math.min(99.8, Number(qualityScore.toFixed(1))),
    ergoScore: Math.min(99, Math.max(70, Math.round(ergoScore))),
    equipmentTitle: cat.machineNamesByGrade[design.grade],
  };
}

export function createDefaultMEStations(): MEStationDesign[] {
  // Realistic hybrid automotive engine plant default:
  // Automated CNC Machining (OP-10, OP-20), Automated Head Marriage (OP-40) & Cold-Test (OP-60),
  // Semi-Auto Short-Block Rollover (OP-30), and Manual/Semi-Auto Craft Dress-Up (OP-50)!
  return [
    {
      id: 'st10_block_cnc',
      grade: 'full_auto',
      fixture: 'hydraulic_auto',
      feeding: 'transfer_conveyor',
      pokayoke: 'vision_servo',
      safety: 'safety_fence',
      x: -8.2,
      z: -2.4,
      rotationY: 0,
    },
    {
      id: 'st20_head_cnc',
      grade: 'full_auto',
      fixture: 'hydraulic_auto',
      feeding: 'transfer_conveyor',
      pokayoke: 'vision_servo',
      safety: 'safety_fence',
      x: -2.8,
      z: -6.8,
      rotationY: 0,
    },
    {
      id: 'st30_short_block',
      grade: 'semi_auto',
      fixture: 'rollover_stand',
      feeding: 'transfer_conveyor',
      pokayoke: 'barcode_sensor',
      safety: 'ergo_mat_andon',
      x: -2.8,
      z: -2.4,
      rotationY: 0,
    },
    {
      id: 'st40_long_block',
      grade: 'full_auto',
      fixture: 'hydraulic_auto',
      feeding: 'transfer_conveyor',
      pokayoke: 'vision_servo',
      safety: 'light_curtain',
      x: 2.8,
      z: -2.4,
      rotationY: 0,
    },
    {
      id: 'st50_dress_up',
      grade: 'manual',
      fixture: 'rollover_stand',
      feeding: 'agv_kitting',
      pokayoke: 'barcode_sensor',
      safety: 'ergo_mat_andon',
      x: 8.0,
      z: -2.4,
      rotationY: 0,
    },
    {
      id: 'st60_eol_test',
      grade: 'semi_auto',
      fixture: 'hydraulic_auto',
      feeding: 'transfer_conveyor',
      pokayoke: 'vision_servo',
      safety: 'light_curtain',
      x: 12.6,
      z: -2.4,
      rotationY: 0,
    },
  ];
}

export function loadApprovedMELayout(): ApprovedMELayoutPlan | null {
  try {
    const raw = localStorage.getItem(ME_LAYOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ApprovedMELayoutPlan>;
    if (!parsed.layoutCode || !Array.isArray(parsed.stations) || parsed.stations.length < 6) {
      return null;
    }
    return parsed as ApprovedMELayoutPlan;
  } catch {
    return null;
  }
}
