// 국토교통부 아파트 매매 실거래가 API 수집기
// - 처음 실행: 최근 historyMonths(기본 24개월) 전부 받음
// - 이후 실행: 최근 refreshMonths(기본 3개월)만 다시 받음 (늦은 신고·해제 반영)
// 필요 환경변수: MOLIT_KEY (공공데이터포털 '일반 인증키(Decoding)')
import fs from 'node:fs';
import { loadConfig, recentMonths, rawPath, writeJSON } from './lib.mjs';

const ENDPOINT = 'https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade';
const KEY = (process.env.MOLIT_KEY || '').trim();
// Encoding 키(%2B 등 포함)를 넣었으면 그대로, Decoding 키면 인코딩해서 사용
const KEY_PARAM = /%[0-9A-Fa-f]{2}/.test(KEY) ? KEY : encodeURIComponent(KEY);
if (!KEY) {
  console.error('MOLIT_KEY 환경변수가 없습니다. GitHub 저장소 Settings → Secrets 에 등록하세요.');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseXML(xml) {
  const code = (xml.match(/<resultCode>([^<]*)<\/resultCode>/) || [])[1];
  const msg = (xml.match(/<resultMsg>([^<]*)<\/resultMsg>/) || [])[1];
  if (code && !/^0+$/.test(code.trim())) throw new Error(`API 오류 ${code}: ${msg}`);
  if (!code && /SERVICE_KEY|SERVICE ERROR|errMsg/i.test(xml)) {
    throw new Error('API 키 오류: ' + xml.slice(0, 300));
  }
  const total = Number((xml.match(/<totalCount>(\d+)<\/totalCount>/) || [])[1] || 0);
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const o = {};
    for (const f of m[1].matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)) o[f[1]] = f[2].trim();
    items.push(o);
  }
  return { total, items };
}

function normalize(o, code) {
  return {
    apt: o.aptNm,
    seq: o.aptSeq || '',
    umd: o.umdNm,
    sgg: code,
    area: Number(o.excluUseAr),
    floor: Number(o.floor),
    price: Number(String(o.dealAmount).replace(/,/g, '')), // 만원
    y: Number(o.dealYear), m: Number(o.dealMonth), d: Number(o.dealDay),
    by: Number(o.buildYear) || null,
    cancel: !!(o.cdealType && o.cdealType.trim()),            // 해제 거래
    direct: (o.dealingGbn || '').includes('직거래'),
  };
}

async function fetchPage(code, ym, page) {
  const url = `${ENDPOINT}?serviceKey=${KEY_PARAM}&LAWD_CD=${code}&DEAL_YMD=${ym}&pageNo=${page}&numOfRows=1000`;
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      return parseXML(text);
    } catch (e) {
      lastErr = e;
      await sleep(1500 * attempt);
    }
  }
  throw lastErr;
}

async function fetchMonth(code, ym) {
  const all = [];
  let page = 1, total = Infinity;
  while (all.length < total) {
    const { total: t, items } = await fetchPage(code, ym, page);
    total = t;
    all.push(...items);
    if (items.length === 0) break;
    page++;
    await sleep(200);
  }
  return all.map((o) => normalize(o, code));
}

const cfg = loadConfig();
const months = recentMonths(cfg.historyMonths);
const refresh = new Set(months.slice(0, cfg.refreshMonths));

let ok = 0, fail = 0, skipped = 0;
for (const r of cfg.regions) {
  for (const ym of months) {
    const file = rawPath(r.code, ym);
    if (fs.existsSync(file) && !refresh.has(ym)) { skipped++; continue; }
    try {
      const rows = await fetchMonth(r.code, ym);
      writeJSON(file, rows);
      ok++;
      console.log(`✓ ${r.name} ${ym}: ${rows.length}건`);
    } catch (e) {
      fail++;
      console.error(`✗ ${r.name} ${ym}: ${e.message}`);
      if (ok === 0 && fail >= 5) {
        console.error('처음부터 연속 실패 — 인증키 또는 API 접속 문제로 보입니다. 중단합니다.');
        process.exit(1);
      }
    }
    await sleep(150);
  }
}
console.log(`완료: 수집 ${ok}, 건너뜀 ${skipped}, 실패 ${fail}`);
// 일부 실패는 허용 (기존 데이터로 계속 배포). 전부 실패면 오류.
if (ok === 0 && fail > 0) process.exit(1);
