import {
  computeStationMetrics,
  LayoutScoreBreakdown,
  LayoutTopologyId,
  MEStationDesign,
  MEStationId,
  OptimizationGoal,
  TOPOLOGY_LABELS,
} from './meTypes';

export interface GeneratedTopologyCandidate {
  topology: LayoutTopologyId;
  hopperPos: { x: number; z: number };
  stagingPos: { x: number; z: number };
  stations: MEStationDesign[];
  score: LayoutScoreBreakdown;
}

// Fixed architectural keep-out zones inside PLANT 04 (44m x 34m hall)
const KEEP_OUT_ZONES = [
  { name: '2층 중앙 관제실 & 계단', minX: -8.6, maxX: 7.0, minZ: -16.5, maxZ: -9.8 },
  { name: '서측 원자재 입고 도크', minX: -21.5, maxX: -13.2, minZ: 6.2, maxZ: 16.5 },
  { name: '동측 완제품 출하 트레일러', minX: 15.8, maxX: 21.9, minZ: 7.0, maxZ: 12.2 },
  { name: '지게차 주 물류 통로', minX: -12.5, maxX: 13.5, minZ: 3.4, maxZ: 7.8 },
];

/**
 * Generates adaptive station coordinates for a given topology, spacing stations dynamically
 * according to their actual equipment/manual footprint (widthM x depthM).
 */
export function applyTopologyCoordinates(
  baseStations: MEStationDesign[],
  topology: LayoutTopologyId,
): {
  stations: MEStationDesign[];
  hopperPos: { x: number; z: number };
  stagingPos: { x: number; z: number };
} {
  const cloned = baseStations.map((s) => ({ ...s }));
  const byId = new Map<MEStationId, MEStationDesign>();
  cloned.forEach((s) => byId.set(s.id, s));

  const m = new Map<MEStationId, ReturnType<typeof computeStationMetrics>>();
  cloned.forEach((s) => m.set(s.id, computeStationMetrics(s)));

  const st10 = byId.get('st10_block_cnc')!;
  const st20 = byId.get('st20_head_cnc')!;
  const st30 = byId.get('st30_short_block')!;
  const st40 = byId.get('st40_long_block')!;
  const st50 = byId.get('st50_dress_up')!;
  const st60 = byId.get('st60_eol_test')!;

  if (topology === 'spine_straight') {
    // High-speed straight transfer line West -> East along z = -3.0
    const zLine = -3.0;
    const order = [st10, st20, st30, st40, st50, st60];
    let cursorX = -9.4;
    order.forEach((st, idx) => {
      const w = m.get(st.id)!.widthM;
      if (idx > 0) {
        const prevW = m.get(order[idx - 1].id)!.widthM;
        cursorX += (prevW + w) * 0.5 + 1.15;
      }
      st.x = Number(cursorX.toFixed(2));
      st.z = zLine;
      st.rotationY = 0;
    });

    return {
      stations: cloned,
      hopperPos: { x: -12.8, z: zLine },
      stagingPos: { x: 15.2, z: -1.2 },
    };
  }

  if (topology === 't_subline_merge') {
    // Authentic Engine Plant Sub-Line Merge:
    // Block Main Spine along z = -2.3; Head Machining Sub-Line isolated North-East at (2.8, -6.8)
    // feeding machined 16V Cylinder Heads directly South into OP-40 Long-Block Marriage (2.8, -2.3)!
    st10.x = -8.4;
    st10.z = -2.3;
    st10.rotationY = 0;

    st30.x = -2.8;
    st30.z = -2.3;
    st30.rotationY = 0;

    // Head Sub-line positioned cleanly East of Mezzanine & North of OP-40 (outside Mezzanine keep-out!)
    st20.x = 8.8;
    st20.z = -7.0;
    st20.rotationY = 0;

    st40.x = 2.8;
    st40.z = -2.3;
    st40.rotationY = 0;

    st50.x = 8.0;
    st50.z = -2.3;
    st50.rotationY = 0;

    st60.x = 12.8;
    st60.z = -2.3;
    st60.rotationY = 0;

    return {
      stations: cloned,
      hopperPos: { x: -12.2, z: -2.3 },
      stagingPos: { x: 15.3, z: -0.8 },
    };
  }

  if (topology === 'u_cellular') {
    // Ergonomic U-Shape Cellular Flow:
    // Compact central operator island at z = -3.1 so manual/semi-auto workers share tools & kitting racks!
    // North leg (West -> East at z = -5.5), turning South-East, returning/exiting along z = -0.6!
    st10.x = -8.6;
    st10.z = -5.5;
    st10.rotationY = 0;

    st20.x = -3.2;
    st20.z = -5.5;
    st20.rotationY = 0;

    st30.x = 2.2;
    st30.z = -5.5;
    st30.rotationY = 0;

    st40.x = 7.6;
    st40.z = -5.5;
    st40.rotationY = -Math.PI * 0.5;

    st50.x = 7.6;
    st50.z = -0.5;
    st50.rotationY = 0;

    st60.x = 12.4;
    st60.z = -0.5;
    st60.rotationY = 0;

    return {
      stations: cloned,
      hopperPos: { x: -12.2, z: -5.2 },
      stagingPos: { x: 15.2, z: 1.2 },
    };
  }

  // l_segmented: Wet CNC Machining Zone on West-North leg, Clean Assembly Zone along South-Central leg
  st10.x = -11.4;
  st10.z = -5.8;
  st10.rotationY = -Math.PI * 0.5;

  st20.x = -11.4;
  st20.z = -1.2;
  st20.rotationY = 0;

  st30.x = -5.6;
  st30.z = -1.2;
  st30.rotationY = 0;

  st40.x = 0.2;
  st40.z = -1.2;
  st40.rotationY = 0;

  st50.x = 6.0;
  st50.z = -1.2;
  st50.rotationY = 0;

  st60.x = 11.6;
  st60.z = -1.2;
  st60.rotationY = 0;

  return {
    stations: cloned,
    hopperPos: { x: -14.8, z: -5.8 },
    stagingPos: { x: 15.0, z: 0.6 },
  };
}

/**
 * Evaluates a placed 6-station layout for Material Flow Distance, Operator Walking Ergonomics,
 * Safety/Aisle Collisions, Floor Utilization, Bottleneck Takt, and Multi-Objective SLP Score.
 */
export function evaluateLayout(
  stations: MEStationDesign[],
  topology: LayoutTopologyId,
  hopperPos: { x: number; z: number },
  stagingPos: { x: number; z: number },
  goal: OptimizationGoal = 'balanced_slp',
): LayoutScoreBreakdown {
  const metricsMap = new Map<MEStationId, ReturnType<typeof computeStationMetrics>>();
  stations.forEach((s) => metricsMap.set(s.id, computeStationMetrics(s)));

  const byId = new Map<MEStationId, MEStationDesign>();
  stations.forEach((s) => byId.set(s.id, s));

  const st10 = byId.get('st10_block_cnc')!;
  const st20 = byId.get('st20_head_cnc')!;
  const st30 = byId.get('st30_short_block')!;
  const st40 = byId.get('st40_long_block')!;
  const st50 = byId.get('st50_dress_up')!;
  const st60 = byId.get('st60_eol_test')!;

  const dist = (a: { x: number; z: number }, b: { x: number; z: number }) =>
    Math.hypot(a.x - b.x, a.z - b.z);

  // Material Flow Path:
  // In t_subline_merge, Block goes Hopper -> ST10 -> ST30 -> ST40 while Head goes ST20 -> ST40 in parallel!
  const rawDock = { x: -15.6, z: 8.2 };
  const shipDock = { x: 14.2, z: 9.5 };

  let internalTransferM = 0;
  if (topology === 't_subline_merge') {
    internalTransferM =
      dist(hopperPos, st10) +
      dist(st10, st30) +
      dist(st30, st40) +
      dist(st20, st40) * 0.75 +
      dist(st40, st50) +
      dist(st50, st60) +
      dist(st60, stagingPos);
  } else {
    internalTransferM =
      dist(hopperPos, st10) +
      dist(st10, st20) +
      dist(st20, st30) +
      dist(st30, st40) +
      dist(st40, st50) +
      dist(st50, st60) +
      dist(st60, stagingPos);
  }

  const forkliftHaulM = dist(rawDock, hopperPos) * 0.35 + dist(stagingPos, shipDock) * 0.5;
  const materialFlowMeters = Number((internalTransferM + forkliftHaulM).toFixed(1));

  // Operator Walking Distance between staffed stations (semi_auto & manual)
  const staffed = stations.filter((s) => metricsMap.get(s.id)!.operators > 0);
  let operatorWalkMeters = 4.0;
  for (let i = 0; i < staffed.length - 1; i++) {
    operatorWalkMeters += dist(staffed[i], staffed[i + 1]);
  }
  operatorWalkMeters = Number(operatorWalkMeters.toFixed(1));

  // Footprint, CAPEX, Operators & Bottleneck
  let totalStationArea = 0;
  let totalCapexKUsd = 0;
  let totalOperators = 0;
  let bottleneckSec = 0;
  let fullAutoCount = 0;
  let manualOrSemiCount = 0;

  for (const s of stations) {
    const sm = metricsMap.get(s.id)!;
    totalStationArea += sm.widthM * sm.depthM;
    totalCapexKUsd += sm.capexKUsd;
    totalOperators += sm.operators;
    bottleneckSec = Math.max(bottleneckSec, sm.cycleTimeSec);
    if (s.grade === 'full_auto') fullAutoCount++;
    else manualOrSemiCount++;
  }

  // Wet CNC vs Clean Assembly separation bonus
  const cncCentroidX = (st10.x + st20.x) * 0.5;
  const assyCentroidX = (st30.x + st40.x + st50.x) / 3;
  const wetCleanSeparation = Math.hypot(
    cncCentroidX - assyCentroidX,
    (st10.z + st20.z) * 0.5 - (st30.z + st40.z + st50.z) / 3,
  );

  const usableProdFloorM2 = 290;
  const floorUtilizationPct = Math.min(
    94,
    Math.round(((totalStationArea * 2.35) / usableProdFloorM2) * 100),
  );

  // Check geometric collisions (Station-vs-Station & Station-vs-KeepOut/Walls)
  const clearanceConflicts: string[] = [];
  for (let i = 0; i < stations.length; i++) {
    const a = stations[i];
    const ma = metricsMap.get(a.id)!;
    const hwA = (Math.abs(Math.sin(a.rotationY)) > 0.7 ? ma.depthM : ma.widthM) * 0.5;
    const hdA = (Math.abs(Math.sin(a.rotationY)) > 0.7 ? ma.widthM : ma.depthM) * 0.5;

    if (a.x - hwA < -20.5 || a.x + hwA > 20.5 || a.z - hdA < -16.0 || a.z + hdA > 15.5) {
      clearanceConflicts.push(`${a.id.toUpperCase()} 외벽 안전 이격거리 부족`);
    }

    for (const ko of KEEP_OUT_ZONES) {
      if (
        a.x + hwA > ko.minX &&
        a.x - hwA < ko.maxX &&
        a.z + hdA > ko.minZ &&
        a.z - hdA < ko.maxZ
      ) {
        clearanceConflicts.push(`${a.id.slice(0, 4).toUpperCase()} ↔ ${ko.name} 구역 간섭`);
      }
    }

    for (let j = i + 1; j < stations.length; j++) {
      const b = stations[j];
      const mb = metricsMap.get(b.id)!;
      const minSep = (Math.max(ma.widthM, ma.depthM) + Math.max(mb.widthM, mb.depthM)) * 0.48 + 0.5;
      if (dist(a, b) < minSep) {
        clearanceConflicts.push(
          `${a.id.slice(0, 4).toUpperCase()} ↔ ${b.id.slice(0, 4).toUpperCase()} 설비 정비 간격 부족`,
        );
      }
    }
  }

  // Compute Weighted SLP Score tailored to Equipment/Manual mix & Optimization Goal!
  const flowScore = Math.max(40, 100 - (materialFlowMeters - 26) * 1.45);
  const walkScore =
    staffed.length <= 1 ? 96 : Math.max(40, 100 - Math.max(0, operatorWalkMeters - 9) * 2.1);
  const capexScore = Math.max(45, 100 - Math.max(0, totalCapexKUsd - 800) * 0.025);

  // Domain Synergy Bonus (matching topology to the actual equipment vs manual craft mix!)
  let synergyBonus = 0;
  let recommendationReasonKo = '';

  if (topology === 'u_cellular') {
    if (manualOrSemiCount >= 4) {
      synergyBonus += 11;
      recommendationReasonKo =
        '수작업·반자동 공정 비중이 높아 U자형 중앙 작업자 협업 아일랜드 배치가 보행 동선과 공구 공유 효율을 극대화합니다.';
    } else {
      synergyBonus -= 4;
      recommendationReasonKo =
        'U자형 셀룰러 배치는 다기능 작업자 협업 동선을 단축하나 전자동 설비 위주 라인에서는 컨베이어 굴절이 추가됩니다.';
    }
  } else if (topology === 'spine_straight') {
    if (fullAutoCount >= 5) {
      synergyBonus += 10;
      recommendationReasonKo =
        '전자동 설비 비중이 높아 직선형 고속 트랜스퍼 스파인이 반송 저항을 최소화하고 지게차 직선 광폭 통로를 확보합니다.';
    } else {
      synergyBonus -= 2;
      recommendationReasonKo =
        '직선형 트랜스퍼 구조로 물류 흐름이 단순하지만 수작업 스테이션 간 작업자 이동 거리가 길어집니다.';
    }
  } else if (topology === 't_subline_merge') {
    if (fullAutoCount >= 2 && manualOrSemiCount >= 1) {
      synergyBonus += 9;
    }
    recommendationReasonKo =
      '실린더 헤드 CNC 가공을 서브라인으로 분리해 절삭유·진동을 격리하고 OP-40 헤드 합체 공정으로 직결하는 파워트레인 표준 최적 배치입니다.';
  } else {
    if (wetCleanSeparation > 9) synergyBonus += 6;
    recommendationReasonKo =
      '서측 습식(Wet) 주조 블록·헤드 절삭 가공 구역과 중앙 청정(Clean) 정밀 조립 구역을 L자로 구획하여 이물질 유입을 차단합니다.';
  }

  let weighted =
    flowScore * 0.38 + walkScore * 0.32 + capexScore * 0.15 + 15 + synergyBonus;

  if (goal === 'min_material_flow') {
    weighted = flowScore * 0.65 + walkScore * 0.18 + 15 + synergyBonus * 0.6;
  } else if (goal === 'operator_ergonomics') {
    weighted = walkScore * 0.62 + flowScore * 0.22 + 15 + synergyBonus;
  } else if (goal === 'compact_capex') {
    weighted = capexScore * 0.5 + flowScore * 0.3 + 18 + synergyBonus * 0.5;
  }

  weighted -= clearanceConflicts.length * 18;
  const totalScore = Math.max(15, Math.min(99, Math.round(weighted)));
  const estimatedJph = Number((3600 / Math.max(20, bottleneckSec)).toFixed(1));

  return {
    topology,
    topologyNameKo: TOPOLOGY_LABELS[topology],
    totalScore,
    materialFlowMeters,
    operatorWalkMeters,
    floorUtilizationPct,
    bottleneckSec,
    estimatedJph,
    totalCapexKUsd,
    totalOperators,
    clearanceConflicts,
    recommendationReasonKo,
  };
}

/**
 * Evaluates all 4 factory layout topologies against the engineer's exact automated/semi-auto/manual
 * station equipment configurations and returns them ranked from highest SLP score to lowest.
 */
export function generateOptimalFactoryLayouts(
  currentStations: MEStationDesign[],
  goal: OptimizationGoal,
): GeneratedTopologyCandidate[] {
  const topologies: LayoutTopologyId[] = [
    't_subline_merge',
    'u_cellular',
    'spine_straight',
    'l_segmented',
  ];

  const candidates: GeneratedTopologyCandidate[] = topologies.map((topo) => {
    const placed = applyTopologyCoordinates(currentStations, topo);
    const score = evaluateLayout(
      placed.stations,
      topo,
      placed.hopperPos,
      placed.stagingPos,
      goal,
    );
    return {
      topology: topo,
      hopperPos: placed.hopperPos,
      stagingPos: placed.stagingPos,
      stations: placed.stations,
      score,
    };
  });

  candidates.sort((a, b) => b.score.totalScore - a.score.totalScore);
  return candidates;
}
