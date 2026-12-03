// 테스트용 가짜 원자료 생성기 (실제 API 키 없이 화면 확인용)
// 실행: node scripts/sample.mjs && SAMPLE=1 node scripts/build.mjs
// 실제 데이터를 받기 시작하면 data/raw/ 를 지우고 fetch.mjs 를 돌리면 됩니다.
import { loadConfig, recentMonths, rawPath, writeJSON } from './lib.mjs';

let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const cfg = loadConfig();
const months = recentMonths(cfg.historyMonths + 1).slice(1).reverse(); // 지난달까지
const base = { '11680': 7500, '11650': 7200, '11710': 5800, '11170': 6000, '11200': 5200, '11440': 4800,
  '11740': 4300, '11215': 4600, '11590': 4200, '11470': 4400, '41450': 3600, '41310': 2900, '41360': 2100 };
const umds = ['가동', '나동', '다동', '라동', '마동', '바동'];
const areas = [59.9, 84.9, 114.8];

for (const r of cfg.regions) {
  const b = base[r.code] || 2800 + rnd() * 1200;
  const trend = (rnd() - 0.4) * 0.012; // 월 추세
  const nCx = 25 + Math.floor(rnd() * 50);
  const cx = Array.from({ length: nCx }, (_, i) => ({
    apt: `${r.name.replace(/[구시]$/, '')} 샘플단지${i + 1}`,
    seq: `${r.code}-${i}`,
    umd: umds[Math.floor(rnd() * umds.length)],
    by: 1985 + Math.floor(rnd() * 38),
    k: 0.6 + rnd() * 0.9,
    own: (rnd() - 0.5) * 0.01,
    size: Math.pow(rnd(), 2.2) * 8 + 0.2,
  }));
  months.forEach((ym, mi) => {
    const rows = [];
    for (const c of cx) {
      const n = Math.floor(c.size * rnd() * 1.6);
      for (let j = 0; j < n; j++) {
        const area = areas[Math.floor(rnd() * 3)];
        const ppa = b * c.k * (1 + (trend + c.own) * mi) * (0.93 + rnd() * 0.14);
        rows.push({ apt: c.apt, seq: c.seq, umd: c.umd, sgg: r.code, area,
          floor: 1 + Math.floor(rnd() * 25), price: Math.round((ppa * area) / 3.305785 / 100) * 100,
          y: Number(ym.slice(0, 4)), m: Number(ym.slice(4)), d: 1 + Math.floor(rnd() * 27),
          by: c.by, cancel: rnd() < 0.02, direct: rnd() < 0.05 });
      }
    }
    writeJSON(rawPath(r.code, ym), rows);
  });
}
console.log('샘플 원자료 생성 완료');
