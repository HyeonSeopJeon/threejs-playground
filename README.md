# PLANT 04 & R&D POWERTRAIN LAB (Three.js + TypeScript)

중공업 조립 공장 시뮬레이션(**PLANT 04**)과 양산 적용 전 엔진 설계·기구학·내구를 사전 검증하는 **R&D 직렬 4기통(I4) 엔진 시뮬레이터 연구소** 멀티페이지 웹앱입니다.

## 배포 주소 (GitHub Pages)

- **R&D I4 엔진 연구소 시뮬레이터 (`/lab.html`)**: https://hyeonseopjeon.github.io/threejs-playground/lab.html
- **PLANT 04 공장 오퍼레이터 시뮬레이션 (`/`)**: https://hyeonseopjeon.github.io/threejs-playground/

## 주요 모듈

1. **R&D I4 2.0L DOHC 16V 엔진 시뮬레이터 (`lab.html`, `src/engine/`)**
   - 1-3-4-2 점화 순서 720° 4행정 슬라이더-크랭크 기구학 및 2:1 DOHC 16밸브 실시간 연동
   - 블록 투시(X-Ray) · 외장 완성 · 내부 코어 뷰 전환 및 9대 핵심 서브어셈블리(`SUB-01`~`SUB-09`) 공정별 분해(Exploded BOM) & 가공 공차 인스펙터
   - 자연흡기(NA) ↔ GDI 트윈스크롤 터보 전환, 보어×스트로크, 부스트, 점화 진각, 공연비(AFR) 실시간 튜닝 및 다이노 토크·마력 곡선
   - 4단계 양산 이관 자동 인증 시험(기구학 간섭 → 아이들 유압 → 풀로드 다이노 스윕 → 열·노킹·2차 진동 판정)
2. **PLANT 04 중공업 공장 오퍼레이터 시뮬레이션 (`index.html`, `src/world/`, `src/sim/`)**
   - 3인칭 캐릭터 현장 조작, 중장비 지게차 탑승, 돌발 설비 수리 및 2층 중앙 관제실(SCADA/4채널 CCTV) 하이브리드

## 로컬 실행 및 빌드

```bash
npm install
npm run dev
npm run build
```
