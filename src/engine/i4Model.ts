import * as THREE from 'three';
import { AspirationMode, EngineTelemetry, MM_TO_SCENE } from './i4Physics';

export type BlockViewMode = 'xray' | 'solid' | 'core_only';

export type EngineSubAssemblyId =
  | 'block'
  | 'crankshaft'
  | 'pistons'
  | 'oil_pan'
  | 'head'
  | 'valvetrain'
  | 'timing'
  | 'intake'
  | 'exhaust_turbo';

export interface SubAssemblySpec {
  id: EngineSubAssemblyId;
  code: string;
  name: string;
  materialSpec: string;
  machiningTolerance: string;
  factoryStationPlan: string;
  explodeOffset: THREE.Vector3;
}

export const I4_SUB_ASSEMBLIES: SubAssemblySpec[] = [
  {
    id: 'block',
    code: 'SUB-01',
    name: '알루미늄 오픈데크 실린더 블록',
    materialSpec: 'A356-T6 열처리 알루미늄 주조 + 주철 슬리브 라이너',
    machiningTolerance: '보어 호닝 공차 ±0.008 mm · 데크 평탄도 0.03 mm 이내',
    factoryStationPlan: '공장 공정 #10 — 5축 CNC 보링 · 플랫폼 호닝 가공 셀',
    explodeOffset: new THREE.Vector3(0, 0, 0),
  },
  {
    id: 'crankshaft',
    code: 'SUB-02',
    name: '단조 180° 플랫플레인 크랭크샤프트',
    materialSpec: 'SCM440 고강도 합금강 단조 · 고주파 유도가열 저널 경화',
    machiningTolerance: '메인/핀 저널 진원도 0.004 mm · 동적 밸런싱 0.5 g·cm 이하',
    factoryStationPlan: '공장 공정 #20 — 크랭크 베드 안착 및 메인 베어링 캡 다축 체결',
    explodeOffset: new THREE.Vector3(0, -0.78, 0),
  },
  {
    id: 'pistons',
    code: 'SUB-03',
    name: '피스톤 · 3단 링 · H빔 커넥팅 로드 (×4)',
    materialSpec: '고실리콘 알루미늄 스커트 코팅 피스톤 + 파단분할 단조 로드',
    machiningTolerance: '피스톤-보어 유격 0.035 mm · 빅엔드 체결 45 Nm + 90°',
    factoryStationPlan: '공장 공정 #30 — 링 컴프레서 자동 삽입 및 로드 토크-앵글 체결',
    explodeOffset: new THREE.Vector3(0, 0.72, 0),
  },
  {
    id: 'oil_pan',
    code: 'SUB-04',
    name: '다이캐스팅 배플드 알루미늄 오일 팬',
    materialSpec: 'ADC12 고압 다이캐스팅 + 액상 실리콘 FIPG 실링',
    machiningTolerance: '플랜지 실링 비드 폭 3.2 ± 0.3 mm · 공압 리크 테스트',
    factoryStationPlan: '공장 공정 #35 — 하부 반전(Roll-over) 실런트 도포 및 볼팅',
    explodeOffset: new THREE.Vector3(0, -1.65, 0),
  },
  {
    id: 'head',
    code: 'SUB-05',
    name: '16V 펜트루프 실린더 헤드 & MLS 개스킷',
    materialSpec: 'AC4B 알루미늄 정밀 주조 + 3중 스테인리스 MLS 헤드 개스킷',
    machiningTolerance: '밸브 시트 동심도 0.015 mm · 헤드 볼트 소성영역 체결',
    factoryStationPlan: '공장 공정 #40 — 헤드 서브라인 시트 가공 및 블록 데크 합체',
    explodeOffset: new THREE.Vector3(0, 1.38, 0),
  },
  {
    id: 'valvetrain',
    code: 'SUB-06',
    name: 'DOHC 듀얼 캠샤프트 & 16밸브 · 점화계',
    materialSpec: '칠드 주철 중공 캠샤프트 + 내열 인코넬 배기 밸브 (흡8/배8)',
    machiningTolerance: '태핏 간극 흡기 0.20 / 배기 0.30 mm · 코일 플러그 절연 검증',
    factoryStationPlan: '공장 공정 #50 — 밸브 코터 압입 · 캠 캡 체결 및 헤드 커버 실링',
    explodeOffset: new THREE.Vector3(0, 2.35, 0),
  },
  {
    id: 'timing',
    code: 'SUB-07',
    name: '프론트 2:1 타이밍 체인 & VVT 스프로킷',
    materialSpec: '저마찰 사일런트 롤러 체인 + 유압 오토 텐셔너',
    machiningTolerance: 'TDC 캠-크랭크 위상 동기 오차 ±0.25° 이내',
    factoryStationPlan: '공장 공정 #60 — TDC 위상 정렬 비전 검사 및 텐셔너 핀 해제',
    explodeOffset: new THREE.Vector3(0, 0.15, -1.55),
  },
  {
    id: 'intake',
    code: 'SUB-08',
    name: '흡기 서지 플레넘 · 스로틀 & GDI 인젝터 레일',
    materialSpec: '경량 알루미늄 플레넘 + 350 bar 고압 직분사 레일',
    machiningTolerance: '고압 연료 라인 헬륨 리크 0.0 cc/min · 전자 스로틀 영점 보정',
    factoryStationPlan: '공장 공정 #70 — 흡기/연료 모듈 장착 및 기밀 시험',
    explodeOffset: new THREE.Vector3(-1.55, 0.35, 0),
  },
  {
    id: 'exhaust_turbo',
    code: 'SUB-09',
    name: '4-1 배기 매니폴드 & 트윈스크롤 터보차저',
    materialSpec: '내열 오스테나이트 주강 매니폴드 + 고속 빌렛 컴프레서 휠',
    machiningTolerance: '터보 코어 150,000 RPM 고속 밸런싱 · 웨이스트게이트 액추에이터 보정',
    factoryStationPlan: '공장 공정 #80 — 배기/과급 모듈 체결 및 콜드 테스트(Cold-Test) 출하',
    explodeOffset: new THREE.Vector3(1.65, 0.28, 0),
  },
];

interface CylinderVisualNodes {
  pistonGroup: THREE.Group;
  rodGroup: THREE.Group;
  rodBeamMesh: THREE.Mesh;
  chamberVolumeMat: THREE.MeshBasicMaterial;
  sparkLight: THREE.PointLight;
  sparkTipMat: THREE.MeshBasicMaterial;
  intakeValves: THREE.Group[];
  exhaustValves: THREE.Group[];
}

export class I4Engine3DModel {
  public readonly root = new THREE.Group();
  public readonly engineMountGroup = new THREE.Group();

  private subGroups = new Map<EngineSubAssemblyId, THREE.Group>();
  private baseOffsets = new Map<EngineSubAssemblyId, THREE.Vector3>();
  private highlightableMaterials = new Map<
    EngineSubAssemblyId,
    THREE.MeshStandardMaterial[]
  >();

  // Dynamic kinematic nodes
  private crankRotatingGroup = new THREE.Group();
  private intakeCamShaft = new THREE.Group();
  private exhaustCamShaft = new THREE.Group();
  private camGearIn!: THREE.Group;
  private camGearEx!: THREE.Group;
  private crankPulley!: THREE.Group;
  private throttleButterfly!: THREE.Mesh;

  private naHeaderGroup = new THREE.Group();
  private turboUnitGroup = new THREE.Group();
  private turboImpeller!: THREE.Group;
  private exhaustHotMaterials: THREE.MeshStandardMaterial[] = [];

  private blockCastingMat!: THREE.MeshStandardMaterial;
  private headCastingMat!: THREE.MeshStandardMaterial;
  private valveCoverMesh!: THREE.Mesh;

  private cylNodes: CylinderVisualNodes[] = [];

  public readonly crankCenterY = 1.55;
  public readonly cylZ = [-1.728, -0.576, 0.576, 1.728]; // 96 mm bore pitch * 0.012
  private currentExplode = 0;
  private targetExplode = 0;
  private selectedId: EngineSubAssemblyId | null = null;
  private viewMode: BlockViewMode = 'xray';

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.buildDynoTestStand();

    this.root.add(this.engineMountGroup);
    for (const spec of I4_SUB_ASSEMBLIES) {
      const g = new THREE.Group();
      g.name = spec.id;
      this.subGroups.set(spec.id, g);
      this.baseOffsets.set(spec.id, new THREE.Vector3(0, 0, 0));
      this.highlightableMaterials.set(spec.id, []);
      this.engineMountGroup.add(g);
    }

    this.buildBlockAssembly();
    this.buildCrankshaftAssembly();
    this.buildPistonsAndRodsAssembly();
    this.buildOilPanAssembly();
    this.buildCylinderHeadAssembly();
    this.buildValvetrainAssembly();
    this.buildTimingDriveAssembly();
    this.buildIntakeAssembly();
    this.buildExhaustAndTurboAssembly();

    this.setBlockViewMode('xray');
  }

  private registerMat(
    id: EngineSubAssemblyId,
    mat: THREE.MeshStandardMaterial,
  ): THREE.MeshStandardMaterial {
    this.highlightableMaterials.get(id)?.push(mat);
    return mat;
  }

  private buildDynoTestStand(): void {
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#18202a',
      roughness: 0.58,
      metalness: 0.65,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#5f6c7b',
      roughness: 0.35,
      metalness: 0.82,
    });
    const mountPadMat = new THREE.MeshStandardMaterial({
      color: '#d99326',
      roughness: 0.45,
      metalness: 0.2,
    });

    // Subtle Test-Cell Floor Platform
    const floorPad = new THREE.Mesh(
      new THREE.CylinderGeometry(4.8, 5.1, 0.12, 48),
      new THREE.MeshStandardMaterial({
        color: '#131922',
        roughness: 0.75,
        metalness: 0.22,
      }),
    );
    floorPad.position.y = -0.06;
    floorPad.receiveShadow = true;
    this.root.add(floorPad);

    // Outer calibrated ring accent
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.55, 4.63, 64),
      new THREE.MeshBasicMaterial({
        color: '#2c394a',
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.005;
    this.root.add(ring);

    // Dual Longitudinal Dyno Bed Rails
    for (const xSide of [-1.25, 1.25]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 6.2), frameMat);
      rail.position.set(xSide, 0.12, 0.35);
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.root.add(rail);

      // Vertical Engine Pedestal Towers
      for (const zMount of [-1.15, 1.15]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.15, 0.22), frameMat);
        post.position.set(xSide * 0.82, 0.72, zMount);
        post.castShadow = true;
        this.root.add(post);

        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.22), steelMat);
        arm.position.set(xSide * 0.64, 1.28, zMount);
        this.root.add(arm);

        const bush = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.11, 0.12, 12),
          mountPadMat,
        );
        bush.position.set(xSide * 0.54, 1.38, zMount);
        this.root.add(bush);
      }
    }

    // Rear Eddy-Current Dynamometer Absorption Unit (z = +3.35)
    const dynoUnit = new THREE.Group();
    dynoUnit.position.set(0, this.crankCenterY, 3.45);
    this.root.add(dynoUnit);

    const statorDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 0.92, 28),
      new THREE.MeshStandardMaterial({
        color: '#203042',
        roughness: 0.42,
        metalness: 0.72,
      }),
    );
    statorDrum.rotation.x = Math.PI / 2;
    statorDrum.castShadow = true;
    dynoUnit.add(statorDrum);

    const dynoPedestal = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.35, 0.88),
      frameMat,
    );
    dynoPedestal.position.set(0, -0.88, 0);
    dynoPedestal.castShadow = true;
    dynoUnit.add(dynoPedestal);

    const couplingShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 1.1, 16),
      steelMat,
    );
    couplingShaft.rotation.x = Math.PI / 2;
    couplingShaft.position.z = -0.78;
    dynoUnit.add(couplingShaft);
  }

  private buildBlockAssembly(): void {
    const g = this.subGroups.get('block')!;

    this.blockCastingMat = this.registerMat(
      'block',
      new THREE.MeshStandardMaterial({
        color: '#9aa8b8',
        roughness: 0.28,
        metalness: 0.72,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      }),
    );

    const linerMat = this.registerMat(
      'block',
      new THREE.MeshStandardMaterial({
        color: '#5f6b7a',
        roughness: 0.24,
        metalness: 0.85,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      }),
    );

    // Main Upper Cylinder Block Jacket (y = 1.95 to 3.92)
    const blockBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 2.02, 4.65),
      this.blockCastingMat,
    );
    blockBox.position.set(0, 2.94, 0);
    g.add(blockBox);

    // Lower Crankcase Skirt (y = 1.25 to 1.95)
    const crankcase = new THREE.Mesh(
      new THREE.BoxGeometry(1.68, 0.75, 4.68),
      this.blockCastingMat,
    );
    crankcase.position.set(0, 1.58, 0);
    g.add(crankcase);

    // 4 Honed Cast-Iron Cylinder Bore Sleeves (open top & bottom)
    const boreRadius = 43 * MM_TO_SCENE; // 86mm diameter -> r=43mm -> 0.516
    for (let i = 0; i < 4; i++) {
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(boreRadius + 0.025, boreRadius + 0.025, 1.95, 28, 1, true),
        linerMat,
      );
      sleeve.position.set(0, 2.96, this.cylZ[i]);
      g.add(sleeve);

      // Machined Deck Bore Ring
      const deckRing = new THREE.Mesh(
        new THREE.RingGeometry(boreRadius + 0.01, boreRadius + 0.08, 28),
        new THREE.MeshStandardMaterial({
          color: '#cfd9e6',
          metalness: 0.88,
          roughness: 0.2,
          side: THREE.DoubleSide,
        }),
      );
      deckRing.rotation.x = -Math.PI / 2;
      deckRing.position.set(0, 3.955, this.cylZ[i]);
      g.add(deckRing);
    }

    // 5 Forged Main Bearing Caps underneath Crankshaft journals
    const capMat = this.registerMat(
      'block',
      new THREE.MeshStandardMaterial({
        color: '#465261',
        roughness: 0.45,
        metalness: 0.78,
      }),
    );
    const journalZ = [-2.3, -1.15, 0, 1.15, 2.3];
    for (const jz of journalZ) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.32, 0.22), capMat);
      cap.position.set(0, this.crankCenterY - 0.28, jz);
      g.add(cap);
    }
  }

  private buildCrankshaftAssembly(): void {
    const g = this.subGroups.get('crankshaft')!;
    this.crankRotatingGroup.position.set(0, this.crankCenterY, 0);
    g.add(this.crankRotatingGroup);

    const forgedSteelMat = this.registerMat(
      'crankshaft',
      new THREE.MeshStandardMaterial({
        color: '#b8c3d0',
        roughness: 0.22,
        metalness: 0.9,
      }),
    );
    const webMat = this.registerMat(
      'crankshaft',
      new THREE.MeshStandardMaterial({
        color: '#637080',
        roughness: 0.42,
        metalness: 0.82,
      }),
    );

    // Central Main Journals Spine
    const journalZ = [-2.3, -1.15, 0, 1.15, 2.3];
    for (const jz of journalZ) {
      const mainJ = new THREE.Mesh(
        new THREE.CylinderGeometry(0.19, 0.19, 0.28, 20),
        forgedSteelMat,
      );
      mainJ.rotation.x = Math.PI / 2;
      mainJ.position.z = jz;
      mainJ.castShadow = true;
      this.crankRotatingGroup.add(mainJ);
    }

    // Front Nose & Rear Flange Stub
    const nose = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.65, 16),
      forgedSteelMat,
    );
    nose.rotation.x = Math.PI / 2;
    nose.position.z = -2.55;
    this.crankRotatingGroup.add(nose);

    // 4 Crankpins (0 - 180 - 180 - 0 flat-plane) + 8 Counterweight Webs
    const throwOffsets = [0, Math.PI, Math.PI, 0];
    const rScene = 43 * MM_TO_SCENE; // 0.516

    for (let i = 0; i < 4; i++) {
      const zCenter = this.cylZ[i];
      const ang = throwOffsets[i];
      const py = Math.cos(ang) * rScene;
      const px = Math.sin(ang) * rScene;

      // Crankpin journal
      const pin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.42, 18),
        forgedSteelMat,
      );
      pin.rotation.x = Math.PI / 2;
      pin.position.set(px, py, zCenter);
      pin.castShadow = true;
      this.crankRotatingGroup.add(pin);

      // Pair of Counterweight Webs flanking each crankpin
      for (const zSide of [-0.3, 0.3]) {
        const web = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.04, 0.13), webMat);
        web.position.set(-px * 0.15, py * 0.15, zCenter + zSide);
        web.castShadow = true;
        this.crankRotatingGroup.add(web);
      }
    }

    // Rear Heavy Flywheel & Starter Ring Gear (z = +2.55)
    const flywheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.96, 0.96, 0.16, 32),
      webMat,
    );
    flywheel.rotation.x = Math.PI / 2;
    flywheel.position.z = 2.58;
    flywheel.castShadow = true;
    this.crankRotatingGroup.add(flywheel);

    const ringGear = new THREE.Mesh(
      new THREE.TorusGeometry(0.96, 0.045, 8, 36),
      forgedSteelMat,
    );
    ringGear.position.z = 2.58;
    this.crankRotatingGroup.add(ringGear);
  }

  private buildPistonsAndRodsAssembly(): void {
    const g = this.subGroups.get('pistons')!;

    const pistonAlloyMat = this.registerMat(
      'pistons',
      new THREE.MeshStandardMaterial({
        color: '#d4dde8',
        roughness: 0.22,
        metalness: 0.86,
      }),
    );
    const ringMat = this.registerMat(
      'pistons',
      new THREE.MeshStandardMaterial({
        color: '#2b333d',
        roughness: 0.3,
        metalness: 0.9,
      }),
    );
    const rodMat = this.registerMat(
      'pistons',
      new THREE.MeshStandardMaterial({
        color: '#8895a5',
        roughness: 0.34,
        metalness: 0.84,
      }),
    );

    const pistonRadius = 42.2 * MM_TO_SCENE; // 0.506
    const lScene = 143 * MM_TO_SCENE; // 1.716

    for (let i = 0; i < 4; i++) {
      const zPos = this.cylZ[i];

      // Piston Group positioned at (0, crankCenterY + pistonY, zPos)
      const pistonGroup = new THREE.Group();
      pistonGroup.position.set(0, this.crankCenterY + lScene, zPos);
      g.add(pistonGroup);

      // Crown & Skirt
      const crown = new THREE.Mesh(
        new THREE.CylinderGeometry(pistonRadius, pistonRadius, 0.54, 26),
        pistonAlloyMat,
      );
      crown.position.y = 0.14;
      crown.castShadow = true;
      pistonGroup.add(crown);

      // 3 Piston Compression / Oil Control Rings
      for (const ry of [0.33, 0.25, 0.17]) {
        const pRing = new THREE.Mesh(
          new THREE.CylinderGeometry(pistonRadius + 0.01, pistonRadius + 0.01, 0.025, 26),
          ringMat,
        );
        pRing.position.y = ry;
        pistonGroup.add(pRing);
      }

      // Wrist Pin (Gudgeon Pin)
      const wristPin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.095, 0.78, 14),
        rodMat,
      );
      wristPin.rotation.x = Math.PI / 2;
      wristPin.position.y = 0;
      pistonGroup.add(wristPin);

      // Connecting Rod Group anchored at Wrist Pin and rotating by rodAngleRad toward Crankpin!
      const rodGroup = new THREE.Group();
      rodGroup.position.set(0, this.crankCenterY + lScene, zPos);
      g.add(rodGroup);

      const rodBeamMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, lScene, 0.16),
        rodMat,
      );
      rodBeamMesh.position.y = -lScene * 0.5;
      rodBeamMesh.castShadow = true;
      rodGroup.add(rodBeamMesh);

      // Big-End Bearing Housing wrapping around Crankpin
      const bigEnd = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.25, 0.26, 18),
        rodMat,
      );
      bigEnd.rotation.x = Math.PI / 2;
      bigEnd.position.y = -lScene;
      rodGroup.add(bigEnd);

      // Dynamic Combustion / Gas Plasma Cylinder inside the Chamber (between Piston Crown & Head Deck)
      const chamberVolumeMat = new THREE.MeshBasicMaterial({
        color: '#ff9636',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const chamberGlow = new THREE.Mesh(
        new THREE.CylinderGeometry(pistonRadius * 0.95, pistonRadius * 0.95, 0.55, 20),
        chamberVolumeMat,
      );
      chamberGlow.position.set(0, 3.74, zPos);
      g.add(chamberGlow);

      const sparkLight = new THREE.PointLight('#ff9d42', 0, 2.8, 1.8);
      sparkLight.position.set(0, 3.88, zPos);
      g.add(sparkLight);

      const sparkTipMat = new THREE.MeshBasicMaterial({ color: '#475363' });

      this.cylNodes.push({
        pistonGroup,
        rodGroup,
        rodBeamMesh,
        chamberVolumeMat,
        sparkLight,
        sparkTipMat,
        intakeValves: [],
        exhaustValves: [],
      });
    }
  }

  private buildOilPanAssembly(): void {
    const g = this.subGroups.get('oil_pan')!;
    const panMat = this.registerMat(
      'oil_pan',
      new THREE.MeshStandardMaterial({
        color: '#2b3440',
        roughness: 0.52,
        metalness: 0.62,
      }),
    );

    const flange = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.12, 4.72), panMat);
    flange.position.set(0, 1.15, 0);
    flange.castShadow = true;
    g.add(flange);

    const sump = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.55, 3.85), panMat);
    sump.position.set(0, 0.82, 0.22);
    sump.castShadow = true;
    g.add(sump);

    // Cooling fins underneath sump
    for (let z = -1.3; z <= 1.7; z += 0.35) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.06, 0.06), panMat);
      fin.position.set(0, 0.52, z);
      g.add(fin);
    }
  }

  private buildCylinderHeadAssembly(): void {
    const g = this.subGroups.get('head')!;

    // Copper-edged MLS Head Gasket
    const gasketMat = this.registerMat(
      'head',
      new THREE.MeshStandardMaterial({
        color: '#b87642',
        roughness: 0.35,
        metalness: 0.82,
      }),
    );
    const gasket = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.035, 4.66), gasketMat);
    gasket.position.set(0, 3.97, 0);
    g.add(gasket);

    this.headCastingMat = this.registerMat(
      'head',
      new THREE.MeshStandardMaterial({
        color: '#adbac9',
        roughness: 0.28,
        metalness: 0.72,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );

    const headCasting = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.96, 4.65),
      this.headCastingMat,
    );
    headCasting.position.set(0, 4.47, 0);
    g.add(headCasting);
  }

  private buildValvetrainAssembly(): void {
    const g = this.subGroups.get('valvetrain')!;

    const camSteelMat = this.registerMat(
      'valvetrain',
      new THREE.MeshStandardMaterial({
        color: '#c2cdd9',
        roughness: 0.2,
        metalness: 0.9,
      }),
    );
    const lobeMat = this.registerMat(
      'valvetrain',
      new THREE.MeshStandardMaterial({
        color: '#e0a334',
        roughness: 0.28,
        metalness: 0.78,
      }),
    );
    const intakeValveMat = this.registerMat(
      'valvetrain',
      new THREE.MeshStandardMaterial({
        color: '#8bc4ea',
        roughness: 0.25,
        metalness: 0.85,
      }),
    );
    const exhaustValveMat = this.registerMat(
      'valvetrain',
      new THREE.MeshStandardMaterial({
        color: '#e09a5c',
        roughness: 0.28,
        metalness: 0.85,
      }),
    );
    const coilMat = this.registerMat(
      'valvetrain',
      new THREE.MeshStandardMaterial({
        color: '#1b212a',
        roughness: 0.45,
        metalness: 0.4,
      }),
    );

    // Intake Camshaft (-X bank, x = -0.46, y = 4.88) & Exhaust Camshaft (+X bank, x = +0.46, y = 4.88)
    this.intakeCamShaft.position.set(-0.46, 4.88, 0);
    this.exhaustCamShaft.position.set(0.46, 4.88, 0);
    g.add(this.intakeCamShaft);
    g.add(this.exhaustCamShaft);

    for (const camGroup of [this.intakeCamShaft, this.exhaustCamShaft]) {
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, 4.85, 16),
        camSteelMat,
      );
      shaft.rotation.x = Math.PI / 2;
      camGroup.add(shaft);
    }

    // Cam Lobe Phase angles matching 1-3-4-2 firing order
    const fireOffsetsDeg = [0, 540, 180, 360];

    for (let i = 0; i < 4; i++) {
      const zCenter = this.cylZ[i];
      const camPhaseRad = ((fireOffsetsDeg[i] * 0.5) * Math.PI) / 180;

      // 2 Intake + 2 Exhaust Valves per Cylinder
      for (const vSubZ of [-0.22, 0.22]) {
        // Intake Cam Lobe
        const inLobe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.27, 0.1), lobeMat);
        inLobe.position.set(0, 0.05, zCenter + vSubZ);
        const inLobePivot = new THREE.Group();
        inLobePivot.rotation.z = -camPhaseRad + 1.1;
        inLobePivot.add(inLobe);
        this.intakeCamShaft.add(inLobePivot);

        // Exhaust Cam Lobe
        const exLobe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.27, 0.1), lobeMat);
        exLobe.position.set(0, 0.05, zCenter + vSubZ);
        const exLobePivot = new THREE.Group();
        exLobePivot.rotation.z = -camPhaseRad - 0.8;
        exLobePivot.add(exLobe);
        this.exhaustCamShaft.add(exLobePivot);

        // Intake Poppet Valve (tilted +15 deg toward cylinder center)
        const inValveHolder = new THREE.Group();
        inValveHolder.position.set(-0.34, 4.46, zCenter + vSubZ);
        inValveHolder.rotation.z = -0.24;
        const inValveMove = new THREE.Group();
        inValveHolder.add(inValveMove);

        const inStem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, 0.68, 10),
          intakeValveMat,
        );
        inValveMove.add(inStem);
        const inHead = new THREE.Mesh(
          new THREE.CylinderGeometry(0.15, 0.04, 0.06, 16),
          intakeValveMat,
        );
        inHead.position.y = -0.34;
        inHead.rotation.x = Math.PI;
        inValveMove.add(inHead);
        g.add(inValveHolder);
        this.cylNodes[i].intakeValves.push(inValveMove);

        // Exhaust Poppet Valve (tilted -15 deg)
        const exValveHolder = new THREE.Group();
        exValveHolder.position.set(0.34, 4.46, zCenter + vSubZ);
        exValveHolder.rotation.z = 0.24;
        const exValveMove = new THREE.Group();
        exValveHolder.add(exValveMove);

        const exStem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, 0.68, 10),
          exhaustValveMat,
        );
        exValveMove.add(exStem);
        const exHead = new THREE.Mesh(
          new THREE.CylinderGeometry(0.135, 0.04, 0.06, 16),
          exhaustValveMat,
        );
        exHead.position.y = -0.34;
        exHead.rotation.x = Math.PI;
        exValveMove.add(exHead);
        g.add(exValveHolder);
        this.cylNodes[i].exhaustValves.push(exValveMove);
      }

      // Central Spark Plug & Coil-On-Plug Ignition Pack
      const coilStick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.065, 1.02, 12),
        coilMat,
      );
      coilStick.position.set(0, 4.66, zCenter);
      g.add(coilStick);

      const coilCap = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.16, 0.26),
        new THREE.MeshStandardMaterial({ color: '#c94a38', roughness: 0.4 }),
      );
      coilCap.position.set(0, 5.2, zCenter);
      g.add(coilCap);

      const sparkTip = new THREE.Mesh(
        new THREE.SphereGeometry(0.065, 10, 10),
        this.cylNodes[i].sparkTipMat,
      );
      sparkTip.position.set(0, 4.08, zCenter);
      g.add(sparkTip);
    }

    // DOHC Ribbed Valve Cover (translucent in X-Ray mode, solid matte charcoal/amber in Solid mode)
    const coverMat = this.registerMat(
      'valvetrain',
      new THREE.MeshStandardMaterial({
        color: '#222b36',
        roughness: 0.42,
        metalness: 0.55,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      }),
    );
    this.valveCoverMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 0.44, 4.58),
      coverMat,
    );
    this.valveCoverMesh.position.set(0, 5.14, 0);
    g.add(this.valveCoverMesh);
  }

  private buildTimingDriveAssembly(): void {
    const g = this.subGroups.get('timing')!;
    const gearMat = this.registerMat(
      'timing',
      new THREE.MeshStandardMaterial({
        color: '#9aa8b8',
        roughness: 0.28,
        metalness: 0.85,
      }),
    );
    const hubAccentMat = this.registerMat(
      'timing',
      new THREE.MeshStandardMaterial({
        color: '#d99326',
        roughness: 0.35,
        metalness: 0.65,
      }),
    );
    const chainMat = this.registerMat(
      'timing',
      new THREE.MeshStandardMaterial({
        color: '#2e3744',
        roughness: 0.45,
        metalness: 0.8,
      }),
    );

    const zFront = -2.62;

    const makeSprocket = (radius: number, spokeCount: number): THREE.Group => {
      const sp = new THREE.Group();
      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, 0.14, 28),
        gearMat,
      );
      rim.rotation.x = Math.PI / 2;
      sp.add(rim);

      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, 0.17, 16),
        hubAccentMat,
      );
      hub.rotation.x = Math.PI / 2;
      sp.add(hub);

      for (let s = 0; s < spokeCount; s++) {
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(0.06, radius * 1.85, 0.16),
          gearMat,
        );
        bar.rotation.z = (s / spokeCount) * Math.PI;
        sp.add(bar);
      }
      return sp;
    };

    // Dual Cam Sprockets (2x radius of Crank Sprocket for 2:1 ratio!)
    this.camGearIn = makeSprocket(0.42, 3);
    this.camGearIn.position.set(-0.46, 4.88, zFront);
    g.add(this.camGearIn);

    this.camGearEx = makeSprocket(0.42, 3);
    this.camGearEx.position.set(0.46, 4.88, zFront);
    g.add(this.camGearEx);

    this.crankPulley = makeSprocket(0.24, 2);
    this.crankPulley.position.set(0, this.crankCenterY, zFront);
    g.add(this.crankPulley);

    // Timing Chain Legs connecting Crank Pulley up to Intake & Exhaust Cam Sprockets
    const buildChainRun = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
    ) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      const run = new THREE.Mesh(new THREE.BoxGeometry(0.06, len, 0.13), chainMat);
      run.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, zFront);
      run.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
      g.add(run);
    };

    buildChainRun(-0.22, this.crankCenterY, -0.84, 4.88);
    buildChainRun(0.22, this.crankCenterY, 0.84, 4.88);
    buildChainRun(-0.46, 5.28, 0.46, 5.28);
  }

  private buildIntakeAssembly(): void {
    const g = this.subGroups.get('intake')!;
    const plenumMat = this.registerMat(
      'intake',
      new THREE.MeshStandardMaterial({
        color: '#8f9fb2',
        roughness: 0.34,
        metalness: 0.72,
      }),
    );
    const railMat = this.registerMat(
      'intake',
      new THREE.MeshStandardMaterial({
        color: '#4c8cb8',
        roughness: 0.3,
        metalness: 0.75,
      }),
    );

    // Surge Plenum Tank along -X side
    const plenum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.38, 4.15, 20),
      plenumMat,
    );
    plenum.rotation.x = Math.PI / 2;
    plenum.position.set(-1.38, 4.25, 0);
    plenum.castShadow = true;
    g.add(plenum);

    // 4 Curved Intake Runners into Cylinder Head Intake Ports
    for (let i = 0; i < 4; i++) {
      const runner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.78, 14),
        plenumMat,
      );
      runner.rotation.z = Math.PI / 2 - 0.22;
      runner.position.set(-1.02, 4.35, this.cylZ[i]);
      runner.castShadow = true;
      g.add(runner);
    }

    // Front Electronic Throttle Body & Animated Butterfly Plate
    const tbHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.42, 18),
      plenumMat,
    );
    tbHousing.rotation.x = Math.PI / 2;
    tbHousing.position.set(-1.38, 4.25, -2.26);
    g.add(tbHousing);

    this.throttleButterfly = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.23, 0.03, 16),
      new THREE.MeshStandardMaterial({ color: '#e5a93c', metalness: 0.8, roughness: 0.25 }),
    );
    this.throttleButterfly.position.set(-1.38, 4.25, -2.42);
    g.add(this.throttleButterfly);

    // High-Pressure GDI Fuel Rail + 4 Direct Injectors
    const fuelRail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 4.0, 12),
      railMat,
    );
    fuelRail.rotation.x = Math.PI / 2;
    fuelRail.position.set(-0.88, 4.68, 0);
    g.add(fuelRail);
  }

  private buildExhaustAndTurboAssembly(): void {
    const g = this.subGroups.get('exhaust_turbo')!;

    const headerMat = this.registerMat(
      'exhaust_turbo',
      new THREE.MeshStandardMaterial({
        color: '#7d6352',
        emissive: '#ff4d1a',
        emissiveIntensity: 0,
        roughness: 0.46,
        metalness: 0.72,
      }),
    );
    this.exhaustHotMaterials.push(headerMat);

    // 4 Primary Exhaust Header Runners converging to Collector at (1.36, 3.85, 0)
    for (let i = 0; i < 4; i++) {
      const zStart = this.cylZ[i];
      const p1 = new THREE.Vector3(0.75, 4.38, zStart);
      const p2 = new THREE.Vector3(1.32, 4.15, zStart * 0.55);
      const p3 = new THREE.Vector3(1.38, 3.75, 0);
      const curve = new THREE.CatmullRomCurve3([p1, p2, p3]);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 14, 0.145, 12, false),
        headerMat,
      );
      tube.castShadow = true;
      g.add(tube);
    }

    // A. Naturally Aspirated Downpipe Extension (visible when aspiration === 'na')
    g.add(this.naHeaderGroup);
    const naCollectorCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.38, 3.75, 0),
      new THREE.Vector3(1.42, 2.75, 0.5),
      new THREE.Vector3(1.25, 1.85, 2.1),
    ]);
    const naPipe = new THREE.Mesh(
      new THREE.TubeGeometry(naCollectorCurve, 16, 0.19, 12, false),
      headerMat,
    );
    this.naHeaderGroup.add(naPipe);

    // B. Twin-Scroll Turbocharger Assembly (visible when aspiration === 'turbo')
    g.add(this.turboUnitGroup);

    const turbineMat = this.registerMat(
      'exhaust_turbo',
      new THREE.MeshStandardMaterial({
        color: '#5c463a',
        emissive: '#ff521c',
        emissiveIntensity: 0,
        roughness: 0.5,
        metalness: 0.74,
      }),
    );
    this.exhaustHotMaterials.push(turbineMat);

    const compAluminumMat = this.registerMat(
      'exhaust_turbo',
      new THREE.MeshStandardMaterial({
        color: '#c6d3e1',
        roughness: 0.22,
        metalness: 0.88,
      }),
    );

    // Hot Turbine Volute Snail (rear z = +0.18)
    const turbineSnail = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.15, 14, 24),
      turbineMat,
    );
    turbineSnail.position.set(1.56, 3.45, 0.18);
    this.turboUnitGroup.add(turbineSnail);

    // Cold Aluminum Compressor Volute Snail (front z = -0.24)
    const compSnail = new THREE.Mesh(
      new THREE.TorusGeometry(0.35, 0.16, 14, 24),
      compAluminumMat,
    );
    compSnail.position.set(1.56, 3.45, -0.24);
    this.turboUnitGroup.add(compSnail);

    // Spinning Billet Compressor Impeller visible inside front intake mouth!
    this.turboImpeller = new THREE.Group();
    this.turboImpeller.position.set(1.56, 3.45, -0.32);
    this.turboUnitGroup.add(this.turboImpeller);

    const noseCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.18, 12),
      compAluminumMat,
    );
    noseCone.rotation.x = -Math.PI / 2;
    this.turboImpeller.add(noseCone);

    for (let b = 0; b < 8; b++) {
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.44, 0.08),
        new THREE.MeshStandardMaterial({ color: '#e5a93c', metalness: 0.85, roughness: 0.2 }),
      );
      blade.rotation.z = (b / 8) * Math.PI;
      blade.rotation.y = 0.35;
      this.turboImpeller.add(blade);
    }

    // Wastegate Actuator Canister & Charge Pipe arcing over top to Intake Throttle
    const actuator = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.28, 12),
      new THREE.MeshStandardMaterial({ color: '#d99326', metalness: 0.7, roughness: 0.3 }),
    );
    actuator.rotation.x = Math.PI / 2;
    actuator.position.set(1.94, 3.72, -0.15);
    this.turboUnitGroup.add(actuator);

    const chargeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.56, 3.85, -0.24),
      new THREE.Vector3(1.35, 5.45, -1.95),
      new THREE.Vector3(-1.38, 4.6, -2.32),
    ]);
    const chargePipe = new THREE.Mesh(
      new THREE.TubeGeometry(chargeCurve, 18, 0.13, 12, false),
      compAluminumMat,
    );
    this.turboUnitGroup.add(chargePipe);
  }

  public setBlockViewMode(mode: BlockViewMode): void {
    this.viewMode = mode;
    const blockGroup = this.subGroups.get('block')!;
    const headGroup = this.subGroups.get('head')!;
    const coverMat = this.valveCoverMesh.material as THREE.MeshStandardMaterial;

    if (mode === 'xray') {
      blockGroup.visible = true;
      headGroup.visible = true;
      this.valveCoverMesh.visible = true;
      this.blockCastingMat.transparent = true;
      this.blockCastingMat.opacity = 0.22;
      this.blockCastingMat.depthWrite = false;

      this.headCastingMat.transparent = true;
      this.headCastingMat.opacity = 0.25;
      this.headCastingMat.depthWrite = false;

      coverMat.transparent = true;
      coverMat.opacity = 0.2;
      coverMat.depthWrite = false;
    } else if (mode === 'solid') {
      blockGroup.visible = true;
      headGroup.visible = true;
      this.valveCoverMesh.visible = true;
      this.blockCastingMat.transparent = false;
      this.blockCastingMat.opacity = 1.0;
      this.blockCastingMat.depthWrite = true;

      this.headCastingMat.transparent = false;
      this.headCastingMat.opacity = 1.0;
      this.headCastingMat.depthWrite = true;

      coverMat.transparent = false;
      coverMat.opacity = 1.0;
      coverMat.depthWrite = true;
    } else {
      // core_only: Hide outer block, head casting, and valve cover to expose pure rotating & valvetrain assembly
      blockGroup.visible = false;
      headGroup.visible = false;
      this.valveCoverMesh.visible = false;
    }
  }

  public getBlockViewMode(): BlockViewMode {
    return this.viewMode;
  }

  public setExplodeAmount(ratio0to1: number): void {
    this.targetExplode = THREE.MathUtils.clamp(ratio0to1, 0, 1);
  }

  public setSelectedSubAssembly(id: EngineSubAssemblyId | null): void {
    this.selectedId = id;
    for (const [subId, mats] of this.highlightableMaterials.entries()) {
      const isSel = subId === id;
      for (const m of mats) {
        if (this.exhaustHotMaterials.includes(m) && !isSel) continue;
        m.emissive.set(isSel ? '#e5a93c' : '#000000');
        m.emissiveIntensity = isSel ? 0.38 : 0;
      }
    }
  }

  public pickSubAssemblyFromRay(
    raycaster: THREE.Raycaster,
  ): EngineSubAssemblyId | null {
    const hits = raycaster.intersectObjects(this.engineMountGroup.children, true);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur && cur !== this.engineMountGroup) {
        if (this.subGroups.has(cur.name as EngineSubAssemblyId)) {
          return cur.name as EngineSubAssemblyId;
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  public update(
    dt: number,
    time: number,
    telemetry: EngineTelemetry,
    aspiration: AspirationMode,
    throttlePct: number,
    rodLengthMm: number,
  ): void {
    // 1) Smooth Exploded View Interpolation
    this.currentExplode = THREE.MathUtils.lerp(
      this.currentExplode,
      this.targetExplode,
      Math.min(1, dt * 10),
    );
    for (const spec of I4_SUB_ASSEMBLIES) {
      const grp = this.subGroups.get(spec.id)!;
      grp.position.copy(spec.explodeOffset).multiplyScalar(this.currentExplode);
    }

    // 2) Switch NA vs Twin-Scroll Turbo 3D Hardware
    this.naHeaderGroup.visible = aspiration === 'na';
    this.turboUnitGroup.visible = aspiration === 'turbo';

    if (aspiration === 'turbo') {
      const turboSpinSpeed =
        2.0 + Math.max(0, telemetry.manifoldPressureBar + 0.3) * 32;
      this.turboImpeller.rotation.z -= turboSpinSpeed * dt;
    }

    // 3) Exhaust Manifold Thermal Glow under High Load (unless highlighted by BOM selection)
    if (this.selectedId !== 'exhaust_turbo') {
      const glow = Math.max(
        0,
        ((telemetry.coolantTempC - 92) / 26) * 0.55 +
          Math.max(0, telemetry.manifoldPressureBar) * 0.25,
      );
      for (const m of this.exhaustHotMaterials) {
        m.emissive.set('#ff471a');
        m.emissiveIntensity = Math.min(0.85, glow);
      }
    }

    // 4) Throttle Butterfly Opening
    this.throttleButterfly.rotation.x = (throttlePct / 100) * (Math.PI * 0.45);

    // 5) Crankshaft, 2:1 Camshafts & Timing Sprockets Rotation
    const crankRad = (telemetry.cycleDeg * Math.PI) / 180;
    const camRad = crankRad * 0.5;

    // Notice: crankpin X = r*sin(crankRad), Y = r*cos(crankRad) -> clockwise rotation around Z means rotation.z = -crankRad!
    this.crankRotatingGroup.rotation.z = -crankRad;
    this.crankPulley.rotation.z = -crankRad;

    this.intakeCamShaft.rotation.z = -camRad;
    this.exhaustCamShaft.rotation.z = -camRad;
    this.camGearIn.rotation.z = -camRad;
    this.camGearEx.rotation.z = -camRad;

    // 6) Subtle 2nd-Order Engine Block Vibration on Urethane Mounts
    const vibAmp = Math.min(0.018, telemetry.secondOrderVibG * 0.0028);
    this.engineMountGroup.position.y = Math.sin(time * 62) * vibAmp;
    this.engineMountGroup.rotation.z = Math.cos(time * 47) * vibAmp * 0.6;

    // 7) Exact Per-Cylinder Piston, Connecting Rod, 16 Valves & Combustion Chamber Visuals
    const lScene = rodLengthMm * MM_TO_SCENE;

    for (let i = 0; i < 4; i++) {
      const kin = telemetry.cylinders[i];
      const node = this.cylNodes[i];

      const wristWorldY = this.crankCenterY + kin.pistonY;
      node.pistonGroup.position.y = wristWorldY;
      node.rodGroup.position.y = wristWorldY;

      // Adapt connecting rod beam length if user switches Bore/Stroke geometry preset!
      node.rodBeamMesh.scale.y = lScene / (143 * MM_TO_SCENE);
      node.rodBeamMesh.position.y = -lScene * 0.5;
      if (node.rodGroup.children[1]) {
        node.rodGroup.children[1].position.y = -lScene;
      }

      // Connect wrist pin (0, wristWorldY) cleanly down to crankpin (crankPinX, crankCenterY + crankPinY)!
      // In Three.js right-handed coords, local -Y rotated by +alpha around Z moves to (+L*sin(alpha), -L*cos(alpha))!
      node.rodGroup.rotation.z = kin.rodAngleRad;

      // Valve Depression along local valve stem axis (-0.22 max travel)
      for (const iv of node.intakeValves) {
        iv.position.y = -kin.intakeValveLift * 0.22;
      }
      for (const ev of node.exhaustValves) {
        ev.position.y = -kin.exhaustValveLift * 0.22;
      }

      // Spark Plug Tip Flash
      if (kin.sparkActive) {
        node.sparkTipMat.color.set('#cceeff');
      } else {
        node.sparkTipMat.color.set('#3a4554');
      }

      // 4-Stroke Chamber Gas Color & Illumination
      if (kin.combustionIntensity > 0.03) {
        node.chamberVolumeMat.color.set('#ff8c2b');
        node.chamberVolumeMat.opacity = kin.combustionIntensity * 0.72;
        node.sparkLight.color.set('#ff9436');
        node.sparkLight.intensity = kin.combustionIntensity * 5.2;
      } else if (kin.sparkActive) {
        node.chamberVolumeMat.color.set('#99dcff');
        node.chamberVolumeMat.opacity = 0.55;
        node.sparkLight.color.set('#99dcff');
        node.sparkLight.intensity = 4.5;
      } else if (kin.intakeMistIntensity > 0.04) {
        node.chamberVolumeMat.color.set('#4db8ff');
        node.chamberVolumeMat.opacity = kin.intakeMistIntensity * 0.34;
        node.sparkLight.intensity = 0;
      } else if (kin.compressionIntensity > 0.05) {
        node.chamberVolumeMat.color.set('#f5c542');
        node.chamberVolumeMat.opacity = kin.compressionIntensity * 0.36;
        node.sparkLight.intensity = 0;
      } else if (kin.exhaustPulseIntensity > 0.05) {
        node.chamberVolumeMat.color.set('#9e7b66');
        node.chamberVolumeMat.opacity = kin.exhaustPulseIntensity * 0.28;
        node.sparkLight.intensity = 0;
      } else {
        node.chamberVolumeMat.opacity = 0;
        node.sparkLight.intensity = 0;
      }
    }
  }
}
