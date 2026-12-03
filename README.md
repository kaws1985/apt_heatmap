# 아파트 실거래 히트맵

국토부 실거래가를 매일 자동으로 받아, 주식 히트맵처럼 보여주는 웹사이트입니다.
한 번 세팅하면 **매일 오전 6시 23분(한국시간)에 자동으로 수집 → 가공 → 사이트 갱신**까지 됩니다.
서버 비용은 0원입니다 (GitHub Actions + GitHub Pages 무료).

## 처음 한 번만 하는 일 (약 10분)

### 1. 국토부 API 인증키 받기
1. https://www.data.go.kr 가입·로그인
2. 검색창에 **"국토교통부_아파트 매매 실거래가 자료"** → **활용신청** (보통 바로 승인)
3. 마이페이지 → 개발계정 → 해당 API → **일반 인증키(Decoding)** 복사

### 2. GitHub에 올리기
1. https://github.com 가입 → 오른쪽 위 **+ → New repository**
   - 이름 예: `apt-heatmap`, **Public** 선택 (무료 Pages 사용 조건), 나머지 그대로 → Create
2. 생성된 화면의 **"uploading an existing file"** 클릭 → 이 폴더 안의 파일·폴더 전부 끌어다 놓기 → Commit
   - `.github` 폴더가 안 올라가면: Add file → Create new file → 이름에 `.github/workflows/update.yml` 입력 후 내용 붙여넣기

### 3. 키 등록 + 사이트 켜기
1. 저장소 **Settings → Secrets and variables → Actions → New repository secret**
   - Name: `MOLIT_KEY` / Secret: 1번에서 복사한 키
2. **Settings → Pages → Source: GitHub Actions** 선택

### 4. 첫 실행
**Actions 탭 → "실거래 히트맵 자동 업데이트" → Run workflow**
- 첫 실행은 24개월치를 받느라 5~10분 걸립니다. 이후엔 매일 최근 3개월만 갱신(1~2분).
- 끝나면 `https://<내아이디>.github.io/apt-heatmap/` 에서 확인.

이후로는 손댈 것이 없습니다.

## 바꾸고 싶을 때

| 무엇 | 어디 |
|---|---|
| 지역 추가/삭제 | `config/regions.json` (법정동 시군구코드 5자리) |
| 하단 사이트 이름 | `site/index.html` 맨 아래 `BRAND` |
| 업데이트 시각 | `.github/workflows/update.yml` 의 cron (UTC 기준) |
| 직거래 포함 여부 | `config/regions.json` 의 `excludeDirectDeals` |

내 도메인 연결: Settings → Pages → Custom domain.

## 계산 방식
- **등락률**: 같은 단지·같은 전용면적끼리 평당가 중앙값 비교, 최근 거래건수로 가중평균
  - 3개월 전 대비 = 최근 90일 vs 직전 90일 / 1년 전 대비 = 최근 90일 vs 1년 전 같은 90일
- **박스 크기**: 최근 12개월 거래대금(또는 거래건수)
- 해제 거래 제외, 직거래는 가격 비교에서 제외
- 신고 기한이 계약 후 30일이라 최근 한 달은 잠정치

## 문제가 생기면
- Actions 탭에서 빨간 X가 뜬 실행을 눌러 로그 확인
- `처음부터 연속 실패` → 인증키 오타 또는 활용신청 승인 전 (승인 후 1시간 정도 지나야 되는 경우도 있음)
- 일부 지역만 실패하면 기존 데이터로 계속 배포되고 다음 날 다시 시도합니다.

## 로컬에서 샘플로 확인
```
node scripts/sample.mjs && SAMPLE=1 node scripts/build.mjs
cd site && python3 -m http.server   # http://localhost:8000
```
(확인 후 `data/raw/` 폴더는 지우세요. 실제 데이터와 섞이면 안 됩니다.)
