// 60 天 × 13 时辰 = 780 次 computeAll 性能预算（Node 18+，本地预算 25s）
const path = require('path');
const assert = require('assert');
const root = path.resolve(__dirname, '..');
const { createEngine } = require(path.join(root, 'src/engine.js'));
const { eachDate, daySampleDateTimes } = require(path.join(root, 'src/core/calendar.js'));
const data = {
  solarTerms: require(path.join(root, 'src/solar_terms.json')),
  lunarStarts: require(path.join(root, 'src/lunar_starts.json')),
  tiaohou: require(path.join(root, 'src/tiaohou.json')),
  cities: require(path.join(root, 'src/cities.json')),
};
const BUDGET_MS = Number(process.env.PERF_BUDGET_MS || 25000);
const eng = createEngine(data);
const dates = eachDate('2026-03-01', '2026-04-29');
assert.strictEqual(dates.length, 60, '应恰好 60 天');
const slots = dates.flatMap(d => daySampleDateTimes(d));
assert.strictEqual(slots.length, 780, '应恰好 780 个时辰');
const t0 = Date.now();
let n = 0;
for (const dateTime of slots) {
  const r = eng.computeAll({ dateTime, timeType: 'civil', longitude: 116.41, latitude: 39.9, sex: 'male', parentBranches: [], errorMinutes: 30 });
  assert(Number.isFinite(r.scores.final_low) && Number.isFinite(r.scores.final_high), `${dateTime} 综合分非有限数`);
  assert(r.scores.tracks && Number.isFinite(r.scores.tracks.mingju_quality_low), `${dateTime} 缺三轨口径`);
  n++;
}
const elapsed = Date.now() - t0;
console.log(`perf zeri: ${n} slots in ${elapsed}ms (avg ${(elapsed / n).toFixed(2)}ms/slot, budget ${BUDGET_MS}ms)`);
assert(elapsed <= BUDGET_MS, `性能超预算：${elapsed}ms > ${BUDGET_MS}ms`);
