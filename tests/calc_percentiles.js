// 近5年全时辰综合评分分布 → 百分位（用于更新 UI 的 SCORE_BANDS 分界）
// 口径：2022-01-01 ~ 2026-12-18，每日 13 个时辰采样点，真太阳时 120°E，男女各半，时间误差 0 分钟
const fs = require('fs');
const path = require('path');
const CT = require('../src/engine.js');
const eng = CT.createEngine(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data_bundle.json'), 'utf8')));
const SLOTS = ['00:30','02:00','04:00','06:00','08:00','10:00','12:00','14:00','16:00','18:00','20:00','22:00','23:30'];
const START = new Date(Date.UTC(2022, 0, 1));
const END = new Date(Date.UTC(2026, 11, 18));
const out = [];
for (let d = new Date(START); d <= END; d.setUTCDate(d.getUTCDate() + 1)) {
  const ymd = d.toISOString().slice(0, 10);
  for (const hm of SLOTS) {
    for (const sex of ['male', 'female']) {
      try {
        const r = eng.computeAll({dateTime: `${ymd}T${hm}`, timeType: 'true_solar', longitude: 120, city: '北京', sex, parentBranches: [], errorMinutes: 0});
        const v = r.scores.final_low;
        if (Number.isFinite(v)) out.push(v);
      } catch (e) {}
    }
  }
}
out.sort((a, b) => a - b);
const q = p => out[Math.min(out.length - 1, Math.floor(p * (out.length - 1)))];
const res = {n: out.length, p20: q(0.20), p50: q(0.50), p65: q(0.65), p80: q(0.80), p90: q(0.90), min: out[0], max: out[out.length - 1]};
console.log(JSON.stringify(res, null, 1));
