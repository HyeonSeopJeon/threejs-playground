# PLANT 04 (I4 Engine Line) & R&D POWERTRAIN LAB

R&D 연구소에서 직렬 4기통(I4 2.0L DOHC 16V) 엔진을 설계·분해·다이노 인증 검증한 뒤, 검증 완료된 엔진 스펙을 실제 **PLANT 04 가공·조립 생산라인**에 적용해 운영하는 Three.js + TypeScript 멀티페이지 시뮬레이션 웹앱입니다.

## 배포 주소 (GitHub Pages — PC & 모바일 지원)

- **PLANT 04 — I4 엔진 가공·조립 공장 (`/`)**: https://hyeonseopjeon.github.io/threejs-playground/
- **R&D LAB — I4 2.0L DOHC 16V 엔진 시뮬레이터 (`/lab.html`)**: https://hyeonseopjeon.github.io/threejs-playground/lab.html

## R&D → 생산기술 → 공장 적용 워크플로우

1. **1단계 — R&D 연구소 설계 및 양산 인증 (`lab.html`)**
   - 1-3-4-2 4행정 슬라이더-크랭크 기구학, 2:1 DOHC 16밸브 리프트 및 720° 수동 크랭크 검증
   - 9대 핵심 서브어셈블리(`SUB-01`~`SUB-09`) 투시(X-Ray)·분해(Exploded BOM) 및 가공 공차 확인
   - 자연흡기(NA) ↔ GDI 트윈스크롤 터보, 보어×스트로크, 부스트·점화 진각·AFR 튜닝 및 4단계 양산 인증 다이노 스윕 (`localStorage`를 통해 인증 제원 자동 이관)

2. **2단계 — PLANT 04 I4 엔진 가공·조립 생산라인 (`index.html`)**
   - R&D 연구소에서 인증 완료된 엔진 코드·과급 방식(터보/NA)·출력 제원이 공장 라인에 자동 반영
   - **4공정 자동화 트랜스퍼 라인**: 알루미늄 주조 블록 호퍼 투입 → **OP-10 5축 CNC 보링·호닝** → **OP-30 크랭크·피스톤·16V 헤드 6축 로봇 조립** → **OP-70 타이밍·흡배기·터보/NA 드레스업 갠트리** → **OP-80 EOL 콜드테스트 스핀 검사** → 완조립 I4 엔진 스키드 출하
   - 3인칭 오퍼레이터 조작, 후륜 조향 지게차 탑승(`[F]`), 현장 수리(`[E]` 홀드), 2층 중앙 관제실(SCADA/4채널 CCTV `[Tab]`), Rockstar 스타일 미니맵 레이더 및 모바일 가상 조이스틱 지원

## 로컬 실행 및 빌드

```bash
npm install
npm run dev
npm run build
```
