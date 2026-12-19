import {
  computeStationMetrics,
  LayoutScoreBreakdown,
  LayoutTopologyId,
  LineAnchorSet,
  MEStationDesign,
  OptimizationGoal,
  TOPOLOGY_LABELS,
  ZoneRect,
} from './meTypes';

export interface GeneratedTopologyCandidate {
  topology: LayoutTopologyId;
  anchors: LineAnchorSet;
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

function linspace(start: number, end: number, count: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [Number(start.toFixed(2))];
  const step = (end - start) / (count - 1);
  return Array.from({ length: count }, (_, i) => Number((start + step * i).toFixed(2)));
}

function insideRect(x: number, z: number, rect: ZoneRect): boolean {
  return x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
}

export function splitStationsByLine(stations: MEStationDesign[]): {
  blockList: MEStationDesign[];
  headList: MEStationDesign[];
  assyList: MEStationDesign[];
} {
  const blockList = stations
    .filter((s) => s.lineId === 'block_machining')
    .sort((a, b) => a.lineSeqIndex - b.lineSeqIndex);
  const headList = stations
    .filter((s) => s.lineId === 'head_machining')
    .sort((a, b) => a.lineSeqIndex - b.lineSeqIndex);
  const assyList = stations
    .filter((s) => s.lineId === 'engine_assembly')
    .sort((a, b) => a.lineSeqIndex - b.lineSeqIndex);
  return { blockList, headList, assyList };
}

/**
 * Places ALL PE-distributed stations into 3 physically separated production lines
 * (Line A: Cylinder Block Wet Machining, Line B: Cylinder Head Wet Machining,
 *  Line C: Clean Engine Assembly + EOL) with zero-collision geometry in the 44m x 34m hall.
 */
export function applyTopologyCoordinates(
  baseStations: MEStationDesign[],
  topology: LayoutTopologyId,
): {
  stations: MEStationDesign[];
  anchors: LineAnchorSet;
} {
  const cloned = baseStations.map((s) => ({ ...s }));
  const { blockList, headList, assyList } = splitStationsByLine(cloned);

  if (topology === 'north_south_shops') {
    // North Wet Machining Shop (Line A Block + Line B Head) || Forklift Highway || Partition Wall || South Clean U-Assembly Shop (Line C)
    const blockXs = linspace(-14.2, 0.8, blockList.length);
    blockList.forEach((st, i) => {
      st.x = blockXs[i];
      st.z = -1.8;
      st.rotationY = 0;
    });

    const headXs = linspace(-14.2, -2.2, headList.length);
    headList.forEach((st, i) => {
      st.x = headXs[i];
      st.z = -6.6;
      st.rotationY = 0;
    });

    const leg1Count = Math.ceil(assyList.length / 2);
    const leg1 = assyList.slice(0, leg1Count);
    const leg2 = assyList.slice(leg1Count);
    const leg1Xs = linspace(9.4, -2.6, leg1.length);
    leg1.forEach((st, i) => {
      st.x = leg1Xs[i];
      st.z = 10.2;
      st.rotationY = 0;
    });
    const leg2Xs = linspace(-2.6, 9.4, leg2.length);
    leg2.forEach((st, i) => {
      st.x = leg2Xs[i];
      st.z = 14.3;
      st.rotationY = Math.PI;
    });

    return {
      stations: cloned,
      anchors: {
        blockHopperPos: { x: -17.4, z: -1.8 },
        blockWasherPos: { x: 4.2, z: -1.8 },
        headLoaderPos: { x: -17.4, z: -6.6 },
        headWasherPos: { x: 1.2, z: -6.6 },
        assemblyEntryPos: { x: 11.4, z: 10.2 },
        stagingPos: { x: 13.6, z: 14.2 },
        partitionWalls: [
          {
            x1: -11.8,
            z1: 8.3,
            x2: 12.6,
            z2: 8.3,
            labelKo: '청정 조립동 방진 유리 격벽 · AGV 에어샤워',
          },
        ],
        machiningZoneRect: { minX: -19.8, maxX: 6.8, minZ: -8.6, maxZ: 2.2 },
        assemblyZoneRect: { minX: -11.8, maxX: 12.6, minZ: 8.4, maxZ: 16.2 },
      },
    };
  }

  if (topology === 'west_east_partition') {
    // West Wet Machining Shop || Vertical Clean-Room Glass Partition (x=-0.8) || East Clean Assembly Shop
    const blockXs = linspace(-16.2, -3.2, blockList.length);
    blockList.forEach((st, i) => {
      st.x = blockXs[i];
      st.z = -1.8;
      st.rotationY = 0;
    });

    const headXs = linspace(-15.6, -3.6, headList.length);
    headList.forEach((st, i) => {
      st.x = headXs[i];
      st.z = -6.8;
      st.rotationY = 0;
    });

    const leg1Count = Math.ceil(assyList.length / 2);
    const leg1 = assyList.slice(0, leg1Count);
    const leg2 = assyList.slice(leg1Count);
    const leg1Xs = linspace(2.8, 14.0, leg1.length);
    leg1.forEach((st, i) => {
      st.x = leg1Xs[i];
      st.z = -6.8;
      st.rotationY = 0;
    });
    const leg2Xs = linspace(14.0, 2.8, leg2.length);
    leg2.forEach((st, i) => {
      st.x = leg2Xs[i];
      st.z = -1.8;
      st.rotationY = Math.PI;
    });

    return {
      stations: cloned,
      anchors: {
        blockHopperPos: { x: -19.0, z: -1.8 },
        blockWasherPos: { x: -0.8, z: -1.8 },
        headLoaderPos: { x: -19.0, z: -6.8 },
        headWasherPos: { x: -0.8, z: -6.8 },
        assemblyEntryPos: { x: 1.0, z: -6.8 },
        stagingPos: { x: 2.8, z: 1.3 },
        partitionWalls: [
          {
            x1: -0.8,
            z1: -9.0,
            x2: -0.8,
            z2: 2.6,
            labelKo: '습식 가공동 ‖ 청정 조립동 유리 격벽 & 세척 게이트',
          },
        ],
        machiningZoneRect: { minX: -19.8, maxX: -1.0, minZ: -8.8, maxZ: 2.4 },
        assemblyZoneRect: { minX: -0.6, maxX: 19.4, minZ: -8.8, maxZ: 2.4 },
      },
    };
  }

  if (topology === 'dual_straight_spines') {
    // High-Speed Parallel Straight Spines: North Block & Head Straight Lines || South Full-Straight Assembly Spine
    const blockXs = linspace(-13.8, 2.2, blockList.length);
    blockList.forEach((st, i) => {
      st.x = blockXs[i];
      st.z = -1.8;
      st.rotationY = 0;
    });

    const headXs = linspace(-13.8, -1.0, headList.length);
    headList.forEach((st, i) => {
      st.x = headXs[i];
      st.z = -6.8;
      st.rotationY = 0;
    });

    const assyXs = linspace(-10.8, 12.6, assyList.length);
    assyList.forEach((st, i) => {
      st.x = assyXs[i];
      st.z = 13.6;
      st.rotationY = Math.PI;
    });

    return {
      stations: cloned,
      anchors: {
        blockHopperPos: { x: -17.4, z: -1.8 },
        blockWasherPos: { x: 5.4, z: -1.8 },
        headLoaderPos: { x: -17.4, z: -6.8 },
        headWasherPos: { x: 2.4, z: -6.8 },
        assemblyEntryPos: { x: -12.0, z: 13.6 },
        stagingPos: { x: 16.4, z: 14.0 },
        partitionWalls: [
          {
            x1: -12.4,
            z1: 9.2,
            x2: 14.8,
            z2: 9.2,
            labelKo: '고속 직선 조립동 방진 유리 격벽',
          },
        ],
        machiningZoneRect: { minX: -19.8, maxX: 7.4, minZ: -8.8, maxZ: 2.2 },
        assemblyZoneRect: { minX: -12.4, maxX: 15.0, minZ: 9.4, maxZ: 16.2 },
      },
    };
  }

  // u_cellular_craft: 3 Compact Independent U-Cells (Block U-Cell, Head U-Cell || Partition || Assembly U-Cell)
  const blkLeg1Count = Math.ceil(blockList.length / 2);
  const blkLeg1 = blockList.slice(0, blkLeg1Count);
  const blkLeg2 = blockList.slice(blkLeg1Count);
  const blkXs1 = linspace(-16.2, -10.8, blkLeg1.length);
  blkLeg1.forEach((st, i) => {
    st.x = blkXs1[i];
    st.z = -6.4;
    st.rotationY = 0;
  });
  const blkXs2 = linspace(-10.8, -16.2, blkLeg2.length);
  blkLeg2.forEach((st, i) => {
    st.x = blkXs2[i];
    st.z = -1.6;
    st.rotationY = Math.PI;
  });

  const hdLeg1Count = Math.ceil(headList.length / 2);
  const hdLeg1 = headList.slice(0, hdLeg1Count);
  const hdLeg2 = headList.slice(hdLeg1Count);
  const hdXs1 = linspace(-5.4, 0.0, hdLeg1.length);
  hdLeg1.forEach((st, i) => {
    st.x = hdXs1[i];
    st.z = -6.4;
    st.rotationY = 0;
  });
  const hdXs2 = linspace(0.0, -2.7, hdLeg2.length);
  hdLeg2.forEach((st, i) => {
    st.x = hdXs2[i];
    st.z = -1.6;
    st.rotationY = Math.PI;
  });

  const assyLeg1Count = Math.ceil(assyList.length / 2);
  const assyLeg1 = assyList.slice(0, assyLeg1Count);
  const assyLeg2 = assyList.slice(assyLeg1Count);
  const assyXs1 = linspace(4.8, 15.6, assyLeg1.length);
  assyLeg1.forEach((st, i) => {
    st.x = assyXs1[i];
    st.z = -6.6;
    st.rotationY = 0;
  });
  const assyXs2 = linspace(15.6, 4.8, assyLeg2.length);
  assyLeg2.forEach((st, i) => {
    st.x = assyXs2[i];
    st.z = -1.6;
    st.rotationY = Math.PI;
  });

  return {
    stations: cloned,
    anchors: {
      blockHopperPos: { x: -19.0, z: -6.4 },
      blockWasherPos: { x: -18.8, z: -1.6 },
      headLoaderPos: { x: -8.0, z: -6.4 },
      headWasherPos: { x: -5.4, z: -1.6 },
      assemblyEntryPos: { x: 3.4, z: -6.6 },
      stagingPos: { x: 4.8, z: 1.4 },
      partitionWalls: [
        {
          x1: 2.2,
          z1: -9.0,
          x2: 2.2,
          z2: 2.6,
          labelKo: '셀룰러 가공·조립 청정 유리 격벽',
        },
      ],
      machiningZoneRect: { minX: -19.8, maxX: 1.6, minZ: -8.8, maxZ: 2.2 },
      assemblyZoneRect: { minX: 2.4, maxX: 19.6, minZ: -8.8, maxZ: 2.2 },
    },
  };
}

/**
 * Evaluates a placed 3-line separated layout for material flow distance across
 * Line A (Block), Line B (Head), inter-shop AGV transfer, Line C (Assembly + EOL),
 * operator walking distance, exact AABB clearance conflicts, and wet/clean isolation.
 */
export function evaluateLayout(
  stations: MEStationDesign[],
  topology: LayoutTopologyId,
  anchors: LineAnchorSet,
  goal: OptimizationGoal = 'balanced_slp',
): LayoutScoreBreakdown {
  const metricsMap = new Map<string, ReturnType<typeof computeStationMetrics>>();
  stations.forEach((s) => metricsMap.set(s.id, computeStationMetrics(s)));

  const { blockList, headList, assyList } = splitStationsByLine(stations);
  const dist = (a: { x: number; z: number }, b: { x: number; z: number }) =>
    Math.hypot(a.x - b.x, a.z - b.z);

  // Line A: Hopper -> Block stations -> Block Washer
  let lineAFlow = 0;
  if (blockList.length > 0) {
    lineAFlow += dist(anchors.blockHopperPos, blockList[0]);
    for (let i = 0; i < blockList.length - 1; i++) {
      lineAFlow += dist(blockList[i], blockList[i + 1]);
    }
    lineAFlow += dist(blockList[blockList.length - 1], anchors.blockWasherPos);
  }

  // Line B: Head Loader -> Head stations -> Head Washer
  let lineBFlow = 0;
  if (headList.length > 0) {
    lineBFlow += dist(anchors.headLoaderPos, headList[0]);
    for (let i = 0; i < headList.length - 1; i++) {
      lineBFlow += dist(headList[i], headList[i + 1]);
    }
    lineBFlow += dist(headList[headList.length - 1], anchors.headWasherPos);
  }

  // Inter-shop clean AGV handoff: Block Washer -> Assembly Start, Head Washer -> Head Marriage
  const headMarriageSt = assyList.find((s) => s.id === 'assy_head') ?? assyList[0];
  let agvHandoffFlow = 0;
  if (assyList.length > 0) {
    agvHandoffFlow += dist(anchors.blockWasherPos, assyList[0]) * 0.65;
  }
  if (headMarriageSt) {
    agvHandoffFlow += dist(anchors.headWasherPos, headMarriageSt) * 0.65;
  }

  // Line C: Assembly Start -> EOL -> Staging
  let lineCFlow = 0;
  if (assyList.length > 0) {
    for (let i = 0; i < assyList.length - 1; i++) {
      lineCFlow += dist(assyList[i], assyList[i + 1]);
    }
    lineCFlow += dist(assyList[assyList.length - 1], anchors.stagingPos);
  }

  const rawDock = { x: -15.6, z: 8.2 };
  const shipDock = { x: 14.2, z: 9.5 };
  const forkliftHaul =
    dist(rawDock, anchors.blockHopperPos) * 0.25 + dist(anchors.stagingPos, shipDock) * 0.35;
  const materialFlowMeters = Number(
    (lineAFlow + lineBFlow + agvHandoffFlow + lineCFlow + forkliftHaul).toFixed(1),
  );

  // Operator walking distance calculated per line (dedicated machining vs assembly operators)
  const calcLineWalk = (list: MEStationDesign[]) => {
    const staffed = list.filter((s) => metricsMap.get(s.id)!.operators > 0);
    if (staffed.length <= 1) return staffed.length === 1 ? 1.5 : 0;
    let sum = 0;
    for (let i = 0; i < staffed.length - 1; i++) {
      sum += dist(staffed[i], staffed[i + 1]);
    }
    return sum;
  };
  const walkA = calcLineWalk(blockList);
  const walkB = calcLineWalk(headList);
  const walkC = calcLineWalk(assyList);
  const operatorWalkMeters = Number((walkA + walkB + walkC).toFixed(1));

  // Per-line metrics & bottleneck
  let totalStationArea = 0;
  let totalCapexKUsd = 0;
  let machiningOperators = 0;
  let assemblyOperators = 0;
  let blockBottleneckSec = 0;
  let headBottleneckSec = 0;
  let assemblyBottleneckSec = 0;
  let fullAutoCount = 0;
  let manualOrSemiCount = 0;

  for (const s of stations) {
    const sm = metricsMap.get(s.id)!;
    totalStationArea += sm.widthM * sm.depthM;
    totalCapexKUsd += sm.capexKUsd;
    if (s.lineId === 'block_machining') {
      machiningOperators += sm.operators;
      blockBottleneckSec = Math.max(blockBottleneckSec, sm.cycleTimeSec);
    } else if (s.lineId === 'head_machining') {
      machiningOperators += sm.operators;
      headBottleneckSec = Math.max(headBottleneckSec, sm.cycleTimeSec);
    } else {
      assemblyOperators += sm.operators;
      assemblyBottleneckSec = Math.max(assemblyBottleneckSec, sm.cycleTimeSec);
    }
    if (s.grade === 'full_auto') fullAutoCount++;
    else manualOrSemiCount++;
  }

  const totalOperators = machiningOperators + assemblyOperators;
  const bottleneckSec = Math.max(blockBottleneckSec, headBottleneckSec, assemblyBottleneckSec, 18);

  const usableProdFloorM2 = 420;
  const floorUtilizationPct = Math.min(
    96,
    Math.round(((totalStationArea * 2.1) / usableProdFloorM2) * 100),
  );

  // Exact oriented AABB clearance checking + Wet/Clean zone contamination checking
  const clearanceConflicts: string[] = [];
  let isWetCleanSeparated = true;

  for (let i = 0; i < stations.length; i++) {
    const a = stations[i];
    const ma = metricsMap.get(a.id)!;
    const rotSwapA = Math.abs(Math.sin(a.rotationY)) > 0.7;
    const hwA = (rotSwapA ? ma.depthM : ma.widthM) * 0.5;
    const hdA = (rotSwapA ? ma.widthM : ma.depthM) * 0.5;

    if (a.x - hwA < -20.5 || a.x + hwA > 20.5 || a.z - hdA < -16.0 || a.z + hdA > 15.5) {
      clearanceConflicts.push(`${a.opCode} 외벽 안전 이격거리 부족`);
    }

    for (const ko of KEEP_OUT_ZONES) {
      if (
        a.x + hwA > ko.minX &&
        a.x - hwA < ko.maxX &&
        a.z + hdA > ko.minZ &&
        a.z - hdA < ko.maxZ
      ) {
        clearanceConflicts.push(`${a.opCode} ↔ ${ko.name} 구역 간섭`);
      }
    }

    // Wet/Clean zone isolation enforcement
    if (a.zoneCategory === 'wet_machining' && insideRect(a.x, a.z, anchors.assemblyZoneRect)) {
      isWetCleanSeparated = false;
      clearanceConflicts.push(`${a.opCode}(습식가공) 청정 조립동 침범`);
    }
    if (
      (a.zoneCategory === 'clean_assembly' || a.zoneCategory === 'test_qc') &&
      insideRect(a.x, a.z, anchors.machiningZoneRect)
    ) {
      isWetCleanSeparated = false;
      clearanceConflicts.push(`${a.opCode}(청정조립) 습식 가공동 침범`);
    }

    for (let j = i + 1; j < stations.length; j++) {
      const b = stations[j];
      const mb = metricsMap.get(b.id)!;
      const rotSwapB = Math.abs(Math.sin(b.rotationY)) > 0.7;
      const hwB = (rotSwapB ? mb.depthM : mb.widthM) * 0.5;
      const hdB = (rotSwapB ? mb.widthM : mb.depthM) * 0.5;

      if (
        Math.abs(a.x - b.x) < hwA + hwB + 0.22 &&
        Math.abs(a.z - b.z) < hdA + hdB + 0.22
      ) {
        clearanceConflicts.push(`${a.opCode} ↔ ${b.opCode} 설비 정비 간격 부족`);
      }
    }
  }

  // Multi-objective SLP score adapted to equipment vs manual mix across the 3 separated lines
  const flowScore = Math.max(40, 100 - Math.max(0, materialFlowMeters - 62) * 0.78);
  const walkScore =
    totalOperators <= 2
      ? 96
      : Math.max(42, 100 - Math.max(0, operatorWalkMeters - 26) * 0.95);
  const capexScore = Math.max(45, 100 - Math.max(0, totalCapexKUsd - 1800) * 0.015);

  const manualRatio = manualOrSemiCount / Math.max(1, stations.length);
  const autoRatio = fullAutoCount / Math.max(1, stations.length);

  let synergyBonus = 0;
  let recommendationReasonKo = '';

  if (topology === 'dual_straight_spines') {
    if (autoRatio >= 0.75) {
      synergyBonus += 14;
      recommendationReasonKo =
        '전자동 설비 비중이 매우 높아 북측 직선 가공(A·B)과 남측 고속 직선 조립(C) 스파인이 반송 저항과 병목을 최소화합니다.';
    } else {
      synergyBonus -= 2;
      recommendationReasonKo =
        '직선형 스파인으로 물류 흐름이 단순하지만 수작업·반자동 스테이션이 많을 때 작업자 보행 동선이 길어집니다.';
    }
  } else if (topology === 'u_cellular_craft') {
    if (manualRatio >= 0.58) {
      synergyBonus += 14;
      recommendationReasonKo =
        '수작업·반자동 비중이 높아 블록·헤드·조립 3개의 독립 U자 셀룰러가 각 라인 작업자 보행 동선과 공구 공유 효율을 극대화합니다.';
    } else {
      synergyBonus -= 3;
      recommendationReasonKo =
        '작업자 협업 동선에는 최적이나 전자동 설비 위주 라인에서는 턴테이블/굴절 구간이 증가합니다.';
    }
  } else if (topology === 'west_east_partition') {
    if (autoRatio < 0.75 && manualRatio < 0.58) {
      synergyBonus += 10;
    } else {
      synergyBonus += 4;
    }
    recommendationReasonKo =
      '서측 습식 가공동(A·B)과 동측 청정 조립동(C)을 중앙 유리 격벽과 고압 세척 게이트로 직결해 가공품 이송 거리와 오염 차단성을 동시에 확보합니다.';
  } else {
    // north_south_shops
    if (autoRatio < 0.75 && manualRatio < 0.58) {
      synergyBonus += 12;
    } else {
      synergyBonus += 3;
    }
    recommendationReasonKo =
      '북측 습식 가공동(블록·헤드)과 남측 청정 U자 조립동(엔진 조립·EOL)을 지게차 주 통로로 완전히 분리한 표준 하이브리드 파워트레인 배치입니다.';
  }

  let weighted =
    flowScore * 0.36 + walkScore * 0.34 + capexScore * 0.14 + 16 + synergyBonus;

  if (goal === 'min_material_flow') {
    weighted = flowScore * 0.64 + walkScore * 0.18 + 16 + synergyBonus * 0.55;
  } else if (goal === 'operator_ergonomics') {
    weighted = walkScore * 0.6 + flowScore * 0.22 + 16 + synergyBonus;
  } else if (goal === 'compact_capex') {
    weighted = capexScore * 0.48 + flowScore * 0.32 + 18 + synergyBonus * 0.5;
  }

  weighted -= clearanceConflicts.length * 16;
  const totalScore = Math.max(15, Math.min(99, Math.round(weighted)));
  const estimatedJph = Number((3600 / bottleneckSec).toFixed(1));

  return {
    topology,
    topologyNameKo: TOPOLOGY_LABELS[topology],
    totalScore,
    materialFlowMeters,
    operatorWalkMeters,
    floorUtilizationPct,
    bottleneckSec,
    blockBottleneckSec,
    headBottleneckSec,
    assemblyBottleneckSec,
    estimatedJph,
    totalCapexKUsd,
    totalOperators,
    machiningOperators,
    assemblyOperators,
    isWetCleanSeparated,
    clearanceConflicts,
    recommendationReasonKo,
  };
}

/**
 * Evaluates all 4 separated 3-line factory topologies against the engineer's
 * current per-operation equipment/manual specs and ranks them by SLP score.
 */
export function generateOptimalFactoryLayouts(
  currentStations: MEStationDesign[],
  goal: OptimizationGoal,
): GeneratedTopologyCandidate[] {
  const topologies: LayoutTopologyId[] = [
    'north_south_shops',
    'west_east_partition',
    'dual_straight_spines',
    'u_cellular_craft',
  ];

  const candidates: GeneratedTopologyCandidate[] = topologies.map((topo) => {
    const placed = applyTopologyCoordinates(currentStations, topo);
    const score = evaluateLayout(placed.stations, topo, placed.anchors, goal);
    return {
      topology: topo,
      anchors: placed.anchors,
      stations: placed.stations,
      score,
    };
  });

  candidates.sort((a, b) => b.score.totalScore - a.score.totalScore);
  return candidates;
}
