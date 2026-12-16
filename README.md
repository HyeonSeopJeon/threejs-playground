# I4 Powertrain 4-Stage OEM Pipeline (Three.js + TypeScript)

자동차 파워트레인 개발부터 양산 공장 가동까지의 4단계 엔지니어링 조직 워크플로우(**R&D 연구소 → 선행생산기술 → 현업생산기술 → 양산 공장**)를 Three.js + TypeScript 멀티페이지 웹앱으로 구현한 프로젝트입니다.

## 4단계 배포 URL (GitHub Pages — PC & 모바일 지원)

1. **01. R&D 파워트레인 연구소 (`lab.html`)**: https://hyeonseopjeon.github.io/threejs-playground/lab.html
2. **02. 선행생산기술 스튜디오 (`pe.html` — 선행생기)**: https://hyeonseopjeon.github.io/threejs-playground/pe.html
3. **03. 현업생산기술 스튜디오 (`me.html` — 현업생기)**: https://hyeonseopjeon.github.io/threejs-playground/me.html
4. **04. PLANT 04 양산 공장 (`index.html`)**: https://hyeonseopjeon.github.io/threejs-playground/

## 단계별 핵심 기능

1. **01. R&D 연구소 (`lab.html`)** — 2.0L DOHC 16V 직렬 4기통(1-3-4-2) 기구학·투시/분해(BOM) 및 4단계 다이나모미터 양산 인증
2. **02. 선행생기 (`pe.html`)** — 실린더 블록(6부위)·실린더 헤드(5부위) 가공 부위/루팅(CAM) 기준면 검증 및 9대 부품 조립 순서·물리 간섭(DFA) 설계
3. **03. 현업생기 (`me.html`)**
   - **공정별 설비 · 수작업 공정 3D 제작**: 분배된 6대 공정(`OP-10`~`OP-60`)별로 **전자동 설비(5축 CNC / 6축 로봇)**, **반자동 협업(호이스트 서보 토크암)**, **수작업 공정(숙련공 워크벤치·툴 발란서·부품 키팅 랙·안돈 타워)** 및 지그·피딩·포카요케·안전 사양을 조합해 3D 스테이션 제작
   - **공장 내 최적 배치 레이아웃 자동 생성 (SLP)**: 설비/수작업 구성 비중과 면적에 따라 4대 레이아웃 위상(`T자형 서브라인 합류`, `U자형 작업자 셀룰러`, `직선형 고속 트랜스퍼`, `L자형 습식·청정 분리`)을 평가해 물류 반송 거리·작업자 보행 동선·안전 통로 간섭이 최적화된 3D 공장 배치를 자동 생성
4. **04. PLANT 04 양산 공장 (`index.html`)** — 현업생기에서 제작·배치한 실제 3D 설비와 수작업 스테이션, 컨베이어 경로 및 레이더 미니맵 위에서 3인칭 오퍼레이터·지게차·2층 SCADA/CCTV를 운영하는 현장 시뮬레이션
