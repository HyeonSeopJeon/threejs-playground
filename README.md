# I4 Engine OEM Pipeline: R&D Lab → Production Engineering → PLANT 04

자동차 파워트레인 개발의 실제 3단계 조직 프로세스를 Three.js + TypeScript 멀티페이지 웹앱으로 구현한 프로젝트입니다.

## 배포 주소 (GitHub Pages — PC & 모바일 지원)

1. **01. R&D 엔진 연구소 (`lab.html`)**: https://hyeonseopjeon.github.io/threejs-playground/lab.html
2. **02. 생산기술 공정설계 스튜디오 (`pe.html`)**: https://hyeonseopjeon.github.io/threejs-playground/pe.html
3. **03. PLANT 04 양산 공장 (`index.html`)**: https://hyeonseopjeon.github.io/threejs-playground/

## 3단계 조직별 역할

1. **R&D 파워트레인 연구소 (`lab.html`)**
   - 2.0L DOHC 16V 직렬 4기통(I4) 1-3-4-2 4행정 기구학·투시(X-Ray)·분해(BOM)·다이나모미터 4단계 양산 인증
2. **생산기술본부 공정설계 스튜디오 (`pe.html`)**
   - **가공 공정 설계 (CAM)**: 실린더 블록(6부위)·실린더 헤드(5부위) 3D 가공 위치 지정, 기준면(Datum)·황삭→정삭 선행 규칙 검증, 3D CNC 스핀들 툴패스 시뮬레이션
   - **조립 순서 설계 (DFA)**: 9대 서브어셈블리(`SUB-01`~`SUB-09`) 조립 순서 배치, 물리 간섭 실시간 감지 및 3D 1~9단계 조립 드라이런 재생
   - **라인 밸런싱 (LOB) & 공장 이관 승인**: 택트 타임 대비 스테이션 사이클 차트 검증 후 승인 공정표(`PE-I4-...`)를 PLANT 04로 이관
3. **PLANT 04 양산 공장 (`index.html`)**
   - R&D 인증 엔진 제원 및 생산기술 승인 공정표 기반의 4공정 I4 가공·조립 라인, 3인칭 오퍼레이터, 지게차 탑승 및 2층 관제실(SCADA/CCTV) 운영

## 로컬 실행 및 빌드

```bash
npm install
npm run dev
npm run build
```
