// 한국부동산원 R-ONE 주간 수급동향(매매·전세) 수집기
// - 수급지수: 100 = 균형, 100 초과 = 매수자 우위, 100 미만 = 매도자 우위
// - 처음: 2년치, 이후: 저장된 마지막 주부터 다시 받음 (수정치 반영)
// - RONE_KEY 가 없거나 오류가 나도 실패로 끝내지 않음 (히트맵 배포는 계속)
// 필요 환경변수: RONE_KEY (R-ONE 사이트 reb.or.kr/r-one 에서 발급받은 인증키)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadConfig, todayKST, writeJSON } from './lib.mjs';

const BASE = 'https://www.reb.or.kr/r-one/openapi/SttsApiTblData.do';
const KEY = (process.env.RONE_KEY || '').trim();
const OUT_DIR = path.join(ROOT, 'data', 'rone');
const KEEP = /^(서울|경기|수도권|전국)/; // 저장할 지역 (용량 절약)

if (!KEY) {
  console.log('RONE_KEY 없음 → 수급 게이지 수집을 건너뜁니다.');
  process.exit(0);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parse(xml) {
  const code = (xml.match(/<CODE>([^<]*)<\/CODE>/) || [])[1] || '';
  const msg = (xml.match(/<MESSAGE>([^<]*)<\/MESSAGE>/) || [])[1] || '';
  const total = Number((xml.match(/<list_total_count>(\d+)<\/list_total_count>/) || [])[1] || 0);
  const rows = [];
  for (const m of xml.matchAll(/<row>([\s\S]*?)<\/row>/g)) {
    const o = {};
    for (const f of m[1].matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)) o[f[1]] = f[2].trim();
    rows.push(o);
  }
  return { code, msg, total, rows };
}

async function fetchAll(statblId, startWeek) {
  const out = [];
  for (let page = 1; page < 100; page++) {
    const url = `${BASE}?KEY=${encodeURIComponent(KEY)}&STATBL_ID=${statblId}&DTACYCLE_CD=WK` +
      `&START_WRTTIME=${startWeek}&pIndex=${page}&pSize=1000`;
    let res;
    for (let i = 1; i <= 3; i++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
        res = parse(await r.text());
        break;
      } catch (e) {
        if (i === 3) throw e;
        await sleep(1500 * i);
      }
    }
    if (res.code && res.code.startsWith('ERROR')) throw new Error(`${res.code} ${res.msg}`);
    out.push(...res.rows);
    if (!res.rows.length || out.length >= res.total) break;
    await sleep(300);
  }
  return out;
}

const cfg = loadConfig();
const t = todayKST();
let failed = 0;
for (const [kind, statblId] of Object.entries(cfg.rone || {})) {
  const file = path.join(OUT_DIR, `${kind}.json`);
  const store = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { statblId, name: '', series: {}, desc: {} };
  const weeks = Object.keys(store.desc).sort();
  const start = weeks.length ? weeks[weeks.length - 1] : `${t.y - 2}01`;
  try {
    const rows = await fetchAll(statblId, start);
    let kept = 0;
    for (const r of rows) {
      const full = (r.CLS_FULLNM || r.CLS_NM || '').replace(/\s*>\s*/g, '>');
      const wk = r.WRTTIME_IDTFR_ID;
      const v = Number(r.DTA_VAL);
      if (!wk || !Number.isFinite(v) || !KEEP.test(full)) continue;
      (store.series[full] ||= {})[wk] = v;
      store.desc[wk] = r.WRTTIME_DESC || wk;
      store.name = r.ITM_NM || store.name;
      kept++;
    }
    store.statblId = statblId;
    writeJSON(file, store);
    console.log(`✓ ${kind}(${store.name}): 받은 행 ${rows.length}, 저장 ${kept}, 시작 주 ${start}, 지역 ${Object.keys(store.series).length}`);
  } catch (e) {
    failed++;
    console.error(`✗ ${kind}: ${e.message}`);
  }
}
if (failed) console.error('수급 데이터 일부 실패 — 기존 데이터로 계속 진행합니다.');
