import { EngineSubAssemblyId } from '../engine/i4Model';

export const PE_PROCESS_STORAGE_KEY = 'plant04_pe_process_plan';

export type MachiningPartId = 'cylinder_block' | 'cylinder_head';

export interface MachiningFeatureSpec {
  id: string;
  part: MachiningPartId;
  code: string;
  name: string;
  zoneLabel: string;
  machineType: string;
  toolSpec: string;
  toleranceSpec: string;
  baseCycleSec: number;
  prerequisites: string[]; // Feature IDs that MUST be machined earlier (datum / rough-before-finish)
  prereqReasonKo: string;
  // 3D highlight position on the part model (in local part coordinates)
  markerPos: [number, number, number];
  toolpathPoints: Array<[number, number, number]>;
}

export const BLOCK_MACHINING_FEATURES: MachiningFeatureSpec[] = [
  {
    id: 'blk_deck_mill',
    part: 'cylinder_block',
    code: 'BLK-M1',
    name: '상면 데크 정밀 면삭 (Deck Milling)',
    zoneLabel: '블록 최상단 헤드 접합 데크면',
    machineType: '5축 수직 머시닝센터 (VMC)',
    toolSpec: 'PCD Ø125 페이스 밀 커터',
    toleranceSpec: '평탄도 0.025 mm · Ra 0.8 μm',
    baseCycleSec: 28,
    prerequisites: [],
    prereqReasonKo: '전체 보어/홀 가공의 기준면(Datum A)을 먼저 확보합니다.',
    markerPos: [0, 1.04, 0],
    toolpathPoints: [
      [-1.7, 1.06, -0.45],
      [1.7, 1.06, -0.45],
      [1.7, 1.06, 0],
      [-1.7, 1.06, 0],
      [-1.7, 1.06, 0.45],
      [1.7, 1.06, 0.45],
    ],
  },
  {
    id: 'blk_main_bore',
    part: 'cylinder_block',
    code: 'BLK-M2',
    name: '크랭크 메인 저널 라인 보링',
    zoneLabel: '하부 크랭크케이스 5개 메인 베어링 새들',
    machineType: '수평 라인 보링 머신',
    toolSpec: '초경 다단 라인 보링 바 (Ø54)',
    toleranceSpec: '동축도 0.008 mm · 진원도 0.004 mm',
    baseCycleSec: 34,
    prerequisites: ['blk_deck_mill'],
    prereqReasonKo: '상면 데크 기준면(Datum A) 가공 후 하부 크랭크 축 중심선을 직각 정렬해야 합니다.',
    markerPos: [0, -0.78, 0.72],
    toolpathPoints: [
      [-2.1, -0.75, 0],
      [-1.05, -0.75, 0],
      [0, -0.75, 0],
      [1.05, -0.75, 0],
      [2.1, -0.75, 0],
    ],
  },
  {
    id: 'blk_cyl_rough',
    part: 'cylinder_block',
    code: 'BLK-M3',
    name: '4기통 실린더 보어 조보링 (Rough Boring)',
    zoneLabel: '1~4번 실린더 주철 슬리브 내경',
    machineType: '4축 다축 실린더 보링 셀',
    toolSpec: 'CBN 황삭 보링 헤드 (Ø85.85)',
    toleranceSpec: '내경 공차 ±0.030 mm · 직각도 0.015 mm',
    baseCycleSec: 36,
    prerequisites: ['blk_deck_mill', 'blk_main_bore'],
    prereqReasonKo: '데크 기준면 및 크랭크 메인 축선 확보 후 4기통 보어를 수직 조보링해야 합니다.',
    markerPos: [-1.18, 0.45, 0.1],
    toolpathPoints: [
      [-1.44, 1.25, 0],
      [-1.44, -0.15, 0],
      [-0.48, 1.25, 0],
      [-0.48, -0.15, 0],
      [0.48, 1.25, 0],
      [0.48, -0.15, 0],
      [1.44, 1.25, 0],
      [1.44, -0.15, 0],
    ],
  },
  {
    id: 'blk_cyl_hone',
    part: 'cylinder_block',
    code: 'BLK-M4',
    name: '실린더 보어 플랫폼 호닝 (Plateau Honing)',
    zoneLabel: '1~4번 실린더 내벽 크로스해치 연마',
    machineType: '트윈 스핀들 호닝 머신',
    toolSpec: '다이아몬드 호닝 스톤 (Ø86.000)',
    toleranceSpec: '내경 ±0.006 mm · 크로스해치 45°',
    baseCycleSec: 40,
    prerequisites: ['blk_cyl_rough'],
    prereqReasonKo: '조보링(BLK-M3) 완료 후 최종 사상 호닝을 수행해야 내경 진원도와 오일 유막이 확보됩니다.',
    markerPos: [0.48, 0.45, 0.1],
    toolpathPoints: [
      [-1.44, 1.1, 0],
      [-1.44, -0.1, 0],
      [-0.48, 1.1, 0],
      [-0.48, -0.1, 0],
      [0.48, 1.1, 0],
      [0.48, -0.1, 0],
      [1.44, 1.1, 0],
      [1.44, -0.1, 0],
    ],
  },
  {
    id: 'blk_bolt_tap',
    part: 'cylinder_block',
    code: 'BLK-M5',
    name: '헤드 볼트 체결 홀 드릴 & M10 탭핑',
    zoneLabel: '데크 양측 10개 실린더 헤드 볼트 보스',
    machineType: '고속 드릴·탭 머시닝센터',
    toolSpec: '초경 드릴 Ø8.5 + 롤링 탭 M10×1.25',
    toleranceSpec: '위치도 Ø0.05 mm · 나사 유효깊이 38 mm',
    baseCycleSec: 26,
    prerequisites: ['blk_deck_mill'],
    prereqReasonKo: '상면 데크 면삭(BLK-M1) 이후 볼트 홀 깊이와 수직도가 정확히 관리됩니다.',
    markerPos: [-1.72, 1.04, 0.56],
    toolpathPoints: [
      [-1.72, 1.14, -0.56],
      [-0.86, 1.14, -0.56],
      [0, 1.14, -0.56],
      [0.86, 1.14, -0.56],
      [1.72, 1.14, -0.56],
      [1.72, 1.14, 0.56],
      [0.86, 1.14, 0.56],
      [0, 1.14, 0.56],
      [-0.86, 1.14, 0.56],
      [-1.72, 1.14, 0.56],
    ],
  },
  {
    id: 'blk_oil_gallery',
    part: 'cylinder_block',
    code: 'BLK-M6',
    name: '메인 오일 갤러리 & 워터재킷 건드릴',
    zoneLabel: '블록 측면 고압 윤활 유로 홀',
    machineType: '심공 건드릴링 머신',
    toolSpec: '건드릴 Ø11.0 × 480L (고압 절삭유)',
    toleranceSpec: '직진도 0.08 mm/300mm · 버(Burr) 제거',
    baseCycleSec: 30,
    prerequisites: ['blk_main_bore'],
    prereqReasonKo: '메인 베어링 보링(BLK-M2) 이후 오일 공급 포트를 관통 가공해야 유로 단차가 없습니다.',
    markerPos: [0, -0.15, -0.78],
    toolpathPoints: [
      [-2.15, -0.15, -0.76],
      [-1.1, -0.15, -0.76],
      [0, -0.15, -0.76],
      [1.1, -0.15, -0.76],
      [2.15, -0.15, -0.76],
    ],
  },
];

export const HEAD_MACHINING_FEATURES: MachiningFeatureSpec[] = [
  {
    id: 'hd_deck_mill',
    part: 'cylinder_head',
    code: 'HD-M1',
    name: '헤드 하부 연소실 데크 정밀 면삭',
    zoneLabel: '실린더 블록 MLS 개스킷 접합 하부면',
    machineType: '5축 고속 머시닝센터',
    toolSpec: 'PCD Ø125 정삭 페이스 밀',
    toleranceSpec: '평탄도 0.020 mm · Ra 0.6 μm',
    baseCycleSec: 26,
    prerequisites: [],
    prereqReasonKo: '실린더 헤드 전 공정의 1차 기준면(Datum A)을 먼저 면삭합니다.',
    markerPos: [0, -0.44, 0.45],
    toolpathPoints: [
      [-1.75, -0.48, -0.48],
      [1.75, -0.48, -0.48],
      [1.75, -0.48, 0.48],
      [-1.75, -0.48, 0.48],
    ],
  },
  {
    id: 'hd_valve_seat',
    part: 'cylinder_head',
    code: 'HD-M2',
    name: '16밸브 시트 링 & 밸브 가이드 동심 가공',
    zoneLabel: '4개 펜트루프 연소실 내 흡기8/배기8 밸브 시트',
    machineType: '밸브 시트·가이드 전용 정밀 보링기',
    toolSpec: '3단 경사 CBN 시트 커터 + 리머',
    toleranceSpec: '시트-가이드 동심도 0.012 mm · 기밀 100%',
    baseCycleSec: 42,
    prerequisites: ['hd_deck_mill'],
    prereqReasonKo: '하부 데크 기준면(HD-M1) 확보 후 16개 밸브 시트 깊이와 동심도를 가공해야 압축 누설이 없습니다.',
    markerPos: [-0.48, -0.35, -0.35],
    toolpathPoints: [
      [-1.44, 0.35, -0.32],
      [-1.44, -0.22, -0.32],
      [-1.44, 0.35, 0.32],
      [-1.44, -0.22, 0.32],
      [-0.48, 0.35, -0.32],
      [-0.48, -0.22, -0.32],
      [0.48, 0.35, 0.32],
      [0.48, -0.22, 0.32],
      [1.44, 0.35, -0.32],
      [1.44, -0.22, -0.32],
    ],
  },
  {
    id: 'hd_cam_bore',
    part: 'cylinder_head',
    code: 'HD-M3',
    name: 'DOHC 듀얼 캠샤프트 저널 라인 보링',
    zoneLabel: '헤드 상단 흡기·배기 캠 베어링 브릿지',
    machineType: '트윈 스핀들 캠 라인 보링기',
    toolSpec: 'PCD 듀얼 라인 보링 바 (Ø26)',
    toleranceSpec: '동축도 0.008 mm · 표면조도 Ra 0.4 μm',
    baseCycleSec: 34,
    prerequisites: ['hd_deck_mill'],
    prereqReasonKo: '하부 데크 기준면(HD-M1)과 평행하게 듀얼 캠 저널 축선을 정밀 보링합니다.',
    markerPos: [0, 0.62, 0.42],
    toolpathPoints: [
      [-2.05, 0.58, -0.44],
      [2.05, 0.58, -0.44],
      [2.05, 0.58, 0.44],
      [-2.05, 0.58, 0.44],
    ],
  },
  {
    id: 'hd_port_flange',
    part: 'cylinder_head',
    code: 'HD-M4',
    name: '흡기 · 배기 매니폴드 측면 플랜지 밀링',
    zoneLabel: '헤드 좌측 흡기 포트 & 우측 배기 포트 면',
    machineType: '5축 인덱스 머시닝센터',
    toolSpec: '초경 숄더 밀 Ø63 + 스터드 탭',
    toleranceSpec: '플랜지 평탄도 0.04 mm · 기밀면 확보',
    baseCycleSec: 28,
    prerequisites: ['hd_deck_mill'],
    prereqReasonKo: '하부 기준면 고정 후 90° 인덱싱하여 흡·배기 매니폴드 장착면을 가공합니다.',
    markerPos: [0.48, 0.05, 0.84],
    toolpathPoints: [
      [-1.7, 0.05, 0.86],
      [1.7, 0.05, 0.86],
      [1.7, 0.05, -0.86],
      [-1.7, 0.05, -0.86],
    ],
  },
  {
    id: 'hd_plug_gdi',
    part: 'cylinder_head',
    code: 'HD-M5',
    name: '중앙 점화플러그 & GDI 고압 인젝터 홀 가공',
    zoneLabel: '1~4번 연소실 중앙 점화웰 및 직분사 노즐 홀',
    machineType: '5축 정밀 드릴링 센터',
    toolSpec: '스텝 드릴 + M12 점화플러그 탭',
    toleranceSpec: '분사각 오차 ±0.2° · 시일면 Ra 0.8 μm',
    baseCycleSec: 29,
    prerequisites: ['hd_valve_seat'],
    prereqReasonKo: '밸브 시트 가공(HD-M2) 이후 중앙 점화·인젝터 홀을 가공해야 얇은 연소실 격벽 간섭을 방지합니다.',
    markerPos: [0.48, 0.54, 0],
    toolpathPoints: [
      [-1.44, 0.72, 0],
      [-1.44, 0.12, 0],
      [-0.48, 0.72, 0],
      [-0.48, 0.12, 0],
      [0.48, 0.72, 0],
      [0.48, 0.12, 0],
      [1.44, 0.72, 0],
      [1.44, 0.12, 0],
    ],
  },
];

export interface AssemblyRuleSpec {
  id: EngineSubAssemblyId;
  code: string;
  name: string;
  stationGroup: 'short_block' | 'long_block' | 'dress_up';
  cycleTimeSec: number;
  torqueOrCheckSpec: string;
  mustBeAfter: EngineSubAssemblyId[];
  violationHintKo: string;
}

export const ASSEMBLY_RULES: AssemblyRuleSpec[] = [
  {
    id: 'block',
    code: 'SUB-01',
    name: '가공 완료 알루미늄 실린더 블록 안착',
    stationGroup: 'short_block',
    cycleTimeSec: 22,
    torqueOrCheckSpec: '트랜스퍼 지그 핀 클램핑 · 바코드 시리얼 각인',
    mustBeAfter: [],
    violationHintKo: '실린더 블록(SUB-01)은 모든 부품의 기준 베이스이므로 반드시 1번 공정이어야 합니다.',
  },
  {
    id: 'crankshaft',
    code: 'SUB-02',
    name: '단조 크랭크샤프트 & 메인 베어링 캡 체결',
    stationGroup: 'short_block',
    cycleTimeSec: 34,
    torqueOrCheckSpec: '메인 볼트 55 Nm + 90° · 회전 토크 1.8 Nm 이하 검사',
    mustBeAfter: ['block'],
    violationHintKo: '실린더 블록(SUB-01)이 먼저 지그에 안착되어야 크랭크샤프트를 장착할 수 있습니다.',
  },
  {
    id: 'pistons',
    code: 'SUB-03',
    name: '피스톤 · 링 · H빔 커넥팅 로드 4기통 삽입',
    stationGroup: 'short_block',
    cycleTimeSec: 39,
    torqueOrCheckSpec: '링 컴프레서 압입 · 빅엔드 45 Nm + 90° · 돌출량 계측',
    mustBeAfter: ['block', 'crankshaft'],
    violationHintKo: '피스톤·로드는 크랭크샤프트(SUB-02)에 빅엔드를 체결해야 하며 실린더 헤드가 닫히기 전 삽입해야 합니다.',
  },
  {
    id: 'oil_pan',
    code: 'SUB-04',
    name: '배플드 알루미늄 오일 팬 FIPG 실링 체결',
    stationGroup: 'short_block',
    cycleTimeSec: 27,
    torqueOrCheckSpec: 'FIPG 비드 3.2 mm · 하부 볼트 12 Nm · 크랭크케이스 밀폐',
    mustBeAfter: ['block', 'crankshaft', 'pistons'],
    violationHintKo: '오일 팬(SUB-04)을 먼저 덮으면 크랭크샤프트(SUB-02)와 커넥팅 로드 빅엔드(SUB-03) 체결이 불가능합니다!',
  },
  {
    id: 'head',
    code: 'SUB-05',
    name: 'MLS 개스킷 & 가공 완료 16V 실린더 헤드 합체',
    stationGroup: 'long_block',
    cycleTimeSec: 35,
    torqueOrCheckSpec: '헤드 볼트 10축 3단 소성영역 체결 (40 Nm → 90° → 90°)',
    mustBeAfter: ['block', 'pistons'],
    violationHintKo: '실린더 헤드(SUB-05)를 먼저 덮으면 상부 데크로 피스톤(SUB-03)을 삽입할 수 없습니다!',
  },
  {
    id: 'valvetrain',
    code: 'SUB-06',
    name: 'DOHC 듀얼 캠샤프트 · 16밸브 · 점화 코일 장착',
    stationGroup: 'long_block',
    cycleTimeSec: 36,
    torqueOrCheckSpec: '캠 캡 14 Nm · 태핏 간극 확인 · 헤드 커버 실링',
    mustBeAfter: ['head'],
    violationHintKo: '실린더 헤드(SUB-05)가 장착되어야 상부 DOHC 캠샤프트 및 밸브트레인을 조립할 수 있습니다.',
  },
  {
    id: 'timing',
    code: 'SUB-07',
    name: '프론트 2:1 타이밍 체인 & VVT 위상 동기화',
    stationGroup: 'dress_up',
    cycleTimeSec: 38,
    torqueOrCheckSpec: '1번 실린더 TDC 마크 비전 정렬 ±0.25° · 텐셔너 핀 해제',
    mustBeAfter: ['crankshaft', 'valvetrain'],
    violationHintKo: '크랭크샤프트(SUB-02)와 DOHC 캠샤프트(SUB-06)가 모두 조립된 뒤 2:1 타이밍 체인을 걸어야 합니다.',
  },
  {
    id: 'intake',
    code: 'SUB-08',
    name: '흡기 서지 플레넘 · 전자 스로틀 & GDI 레일 장착',
    stationGroup: 'dress_up',
    cycleTimeSec: 30,
    torqueOrCheckSpec: '매니폴드 볼트 22 Nm · 고압 GDI 연료 라인 기밀 시험',
    mustBeAfter: ['head'],
    violationHintKo: '실린더 헤드(SUB-05)가 먼저 체결되어야 흡기 매니폴드 및 GDI 레일을 장착할 수 있습니다.',
  },
  {
    id: 'exhaust_turbo',
    code: 'SUB-09',
    name: '4-1 배기 매니폴드 & 트윈스크롤 터보/배기 모듈 장착',
    stationGroup: 'dress_up',
    cycleTimeSec: 33,
    torqueOrCheckSpec: '내열 스터드 너트 35 Nm · 오일 피드 라인 & 차지파이프 체결',
    mustBeAfter: ['head', 'intake'],
    violationHintKo: '실린더 헤드(SUB-05) 및 흡기 스로틀(SUB-08) 장착 이후 배기/터보 차지파이프를 최종 연결합니다.',
  },
];

export const OPTIMAL_ASSEMBLY_ORDER: EngineSubAssemblyId[] = [
  'block',
  'crankshaft',
  'pistons',
  'oil_pan',
  'head',
  'valvetrain',
  'timing',
  'intake',
  'exhaust_turbo',
];

export interface ValidationIssue {
  code: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface ApprovedPEProcessPlan {
  approvedAt: string;
  planCode: string;
  blockSequence: string[];
  headSequence: string[];
  assemblySequence: EngineSubAssemblyId[];
  bottleneckSec: number;
  targetTaktSec: number;
  lineBalancePct: number;
  estimatedYieldPct: number;
  cncSpeedMultiplier: number;
}

export function validateMachiningOrder(
  part: MachiningPartId,
  orderedIds: string[],
): ValidationIssue[] {
  const catalog =
    part === 'cylinder_block' ? BLOCK_MACHINING_FEATURES : HEAD_MACHINING_FEATURES;
  const issues: ValidationIssue[] = [];

  // Check completeness
  for (const feat of catalog) {
    if (!orderedIds.includes(feat.id)) {
      issues.push({
        code: feat.code,
        severity: 'error',
        message: `${feat.code} (${feat.name}) 공정이 누락되었습니다.`,
      });
    }
  }

  // Check datum & rough-before-finish precedence
  const indexMap = new Map<string, number>();
  orderedIds.forEach((id, idx) => indexMap.set(id, idx));

  for (const id of orderedIds) {
    const feat = catalog.find((f) => f.id === id);
    if (!feat) continue;
    const myIdx = indexMap.get(id)!;

    for (const reqId of feat.prerequisites) {
      const reqIdx = indexMap.get(reqId);
      const reqFeat = catalog.find((f) => f.id === reqId);
      if (reqIdx === undefined || reqIdx > myIdx) {
        issues.push({
          code: feat.code,
          severity: 'error',
          message: `[선행 위배] ${feat.code} 전에 ${reqFeat?.code ?? reqId} 선가공 필요 — ${feat.prereqReasonKo}`,
        });
      }
    }
  }

  return issues;
}

export function validateAssemblyOrder(
  orderedIds: EngineSubAssemblyId[],
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const posMap = new Map<EngineSubAssemblyId, number>();
  orderedIds.forEach((id, idx) => posMap.set(id, idx));

  if (orderedIds[0] !== 'block') {
    issues.push({
      code: 'SUB-01',
      severity: 'error',
      message: '[베이스 오류] 1번 공정은 반드시 실린더 블록(SUB-01) 안착이어야 합니다.',
    });
  }

  for (const id of orderedIds) {
    const rule = ASSEMBLY_RULES.find((r) => r.id === id);
    if (!rule) continue;
    const myIdx = posMap.get(id)!;
    for (const req of rule.mustBeAfter) {
      const reqIdx = posMap.get(req);
      if (reqIdx === undefined || reqIdx > myIdx) {
        const reqRule = ASSEMBLY_RULES.find((r) => r.id === req);
        issues.push({
          code: rule.code,
          severity: 'error',
          message: `[조립 간섭] ${rule.code}은(는) ${reqRule?.code ?? req} 이후 조립해야 합니다 — ${rule.violationHintKo}`,
        });
      }
    }
  }

  return issues;
}

export function loadApprovedPEPlan(): ApprovedPEProcessPlan | null {
  try {
    const raw = localStorage.getItem(PE_PROCESS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ApprovedPEProcessPlan>;
    if (!parsed.planCode || !Array.isArray(parsed.assemblySequence)) return null;
    return parsed as ApprovedPEProcessPlan;
  } catch {
    return null;
  }
}
