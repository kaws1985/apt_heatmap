// 공통 유틸: 설정 읽기, 날짜(KST), 파일 입출력
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RAW_DIR = path.join(ROOT, 'data', 'raw');
export const OUT_FILE = path.join(ROOT, 'site', 'data', 'heatmap.json');

export function loadConfig() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'regions.json'), 'utf8'));
}

// 한국시간 기준 오늘 (GitHub Actions는 UTC로 돌기 때문)
export function todayKST() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

// 최근 n개월의 YYYYMM 목록 (최신 → 과거)
export function recentMonths(n) {
  const t = todayKST();
  const out = [];
  let y = t.y, m = t.m;
  for (let i = 0; i < n; i++) {
    out.push(`${y}${String(m).padStart(2, '0')}`);
    m--; if (m === 0) { m = 12; y--; }
  }
  return out;
}

export function rawPath(code, ym) {
  return path.join(RAW_DIR, code, `${ym}.json`);
}

export function writeJSON(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj));
}

// 날짜를 일 단위 정수로 (기간 계산용)
export function dayNum(y, m, d) {
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}
