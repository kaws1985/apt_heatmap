// 수집된 실거래 원자료 → 히트맵용 JSON (site/data/heatmap.json)
//
// 단지별로 계산하는 값
//  - 등락률: 같은 단지·같은 전용면적(㎡ 반올림)끼리 평당가 중앙값을 비교해
//           최근 3개월 거래건수로 가중평균
//      ch3 = 최근 90일 vs 직전 90일
//      ch1 = 최근 90일 vs 1년 전 같은 90일
//  - 크기: 최근 12개월 거래대금(v), 거래건수(c)
//  - 해제 거래는 전부 제외, 직거래는 가격 계산에서 제외(설정)
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, RAW_DIR, OUT_FILE, writeJSON, dayNum } from './lib.mjs';

const cfg = loadConfig();
const regionName = Object.fromEntries(cfg.regions.map((r) => [r.code, r.name]));
const PYEONG = 3.305785;

// 1) 원자료 읽기 (trades = 통계용, allTrades = 체결창 표시용: 해제 포함)
const trades = [];
const allTrades = [];
for (const r of cfg.regions) {
  const dir = path.join(RAW_DIR, r.code);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    for (const t of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) {
      if (!t.price || !t.area) continue;
      t.day = dayNum(t.y, t.m, t.d);
      allTrades.push(t);
      if (!t.cancel) trades.push(t);
    }
  }
}
if (trades.length === 0) {
  console.log('원자료가 없어 기존 heatmap.json을 그대로 둡니다.');
  process.exit(0);
}

// 2) 기준일 = 가장 최근 계약일
const asOfDay = trades.reduce((m, t) => (t.day > m ? t.day : m), 0);
const W = {
  recent: [asOfDay - 89, asOfDay],
  prev3: [asOfDay - 179, asOfDay - 90],
  prev1y: [asOfDay - 454, asOfDay - 365],
  y12: [asOfDay - 364, asOfDay],
};
const inW = (t, w) => t.day >= w[0] && t.day <= w[1];

// 3) 단지별 묶기
const cxId = (t) => `${t.sgg}|${t.seq || t.umd + '|' + t.apt}`;
const complexes = new Map();
for (const t of trades) {
  const id = cxId(t);
  let c = complexes.get(id);
  if (!c) {
    c = { id, n: t.apt, sgg: t.sgg, umd: t.umd, by: t.by, list: [] };
    complexes.set(id, c);
  }
  c.list.push(t);
}

const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

function change(list, base) {
  // 면적별 평당가 중앙값 비교 → 최근 거래건수 가중평균
  const groups = new Map();
  for (const t of list) {
    if (cfg.excludeDirectDeals && t.direct) continue;
    const k = Math.round(t.area);
    const g = groups.get(k) || { r: [], b: [] };
    const ppa = t.price / (t.area / PYEONG);
    if (inW(t, W.recent)) g.r.push(ppa);
    else if (inW(t, base)) g.b.push(ppa);
    groups.set(k, g);
  }
  let wsum = 0, acc = 0;
  for (const g of groups.values()) {
    if (!g.r.length || !g.b.length) continue;
    const pct = median(g.r) / median(g.b) - 1;
    acc += pct * g.r.length; wsum += g.r.length;
  }
  return wsum ? Math.round((acc / wsum) * 1000) / 10 : null; // % 소수1자리
}

const out = [];
for (const c of complexes.values()) {
  const y12 = c.list.filter((t) => inW(t, W.y12));
  if (!y12.length) continue;
  const last = c.list.reduce((a, b) => (b.day > a.day ? b : a));
  out.push({
    id: c.id,
    n: c.n,
    sgg: c.sgg,
    umd: c.umd,
    by: c.by,
    v: y12.reduce((s, t) => s + t.price, 0),       // 12개월 거래대금(만원)
    c: y12.length,                                   // 12개월 거래건수
    r: c.list.filter((t) => inW(t, W.recent)).length, // 최근 90일 건수
    ch3: change(c.list, W.prev3),
    ch1: change(c.list, W.prev1y),
    lp: last.price, la: Math.round(last.area * 10) / 10,
    ld: `${last.y}-${String(last.m).padStart(2, '0')}-${String(last.d).padStart(2, '0')}`,
  });
}

const asOf = new Date(asOfDay * 86400000).toISOString().slice(0, 10);
const kst = new Date(Date.now() + 9 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 16);
writeJSON(OUT_FILE, {
  asOf,
  generatedAt: kst + ' KST',
  sample: process.env.SAMPLE === '1',
  regions: cfg.regions.filter((r) => out.some((o) => o.sgg === r.code)),
  complexes: out,
});
// 5) 체결창용: 구별 파일 site/data/trades/{시군구코드}.json
//    { 단지id: [[YYYYMMDD, 가격(만원), 전용면적×10, 층, 플래그(1=직거래,2=해제)], ...최신순] }
const bySgg = new Map();
for (const t of allTrades) {
  const g = bySgg.get(t.sgg) || new Map();
  const id = cxId(t);
  if (!g.has(id)) g.set(id, []);
  g.get(id).push(t);
  bySgg.set(t.sgg, g);
}
const tradesDir = path.join(path.dirname(OUT_FILE), 'trades');
fs.rmSync(tradesDir, { recursive: true, force: true });
for (const [sgg, g] of bySgg) {
  const obj = {};
  for (const [id, list] of g) {
    list.sort((a, b) => b.day - a.day || b.price - a.price);
    obj[id] = list.map((t) => [t.y * 10000 + t.m * 100 + t.d, t.price, Math.round(t.area * 10), t.floor,
      (t.direct ? 1 : 0) | (t.cancel ? 2 : 0)]);
  }
  writeJSON(path.join(tradesDir, `${sgg}.json`), obj);
}

// 6) 수급 게이지: data/rone/*.json → site/data/supply.json (최근 52주)
{
  const roneDir = path.join(path.dirname(RAW_DIR), 'rone');
  const supply = {};
  for (const kind of Object.keys(cfg.rone || {})) {
    const f = path.join(roneDir, `${kind}.json`);
    if (!fs.existsSync(f)) continue;
    const st = JSON.parse(fs.readFileSync(f, 'utf8'));
    const weeks = Object.keys(st.desc).sort().slice(-52);
    if (!weeks.length) continue;
    supply[kind] = {
      name: st.name,
      asOf: st.desc[weeks[weeks.length - 1]],
      weeks: weeks.map((w) => st.desc[w]),
      series: Object.fromEntries(Object.entries(st.series).map(([full, m]) => [full, weeks.map((w) => m[w] ?? null)])),
    };
  }
  const zones = Object.fromEntries(cfg.regions.map((r) => [r.code, r.zone]));
  writeJSON(path.join(path.dirname(OUT_FILE), 'supply.json'), { zones, ...supply });
  console.log(`supply.json: ${Object.keys(supply).join(', ') || '수급 데이터 없음'}`);
}

console.log(`heatmap.json 생성: 단지 ${out.length}개, 거래 ${trades.length}건, 기준일 ${asOf}`);
