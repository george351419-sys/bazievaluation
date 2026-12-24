const fs = require('fs');
const path = require('path');
const { createEngine } = require('../src/engine.js');

const root = path.resolve(__dirname, '..');
const DATA = {
  solarTerms: JSON.parse(fs.readFileSync(path.join(root, 'src/solar_terms.json'), 'utf8')),
  lunarStarts: JSON.parse(fs.readFileSync(path.join(root, 'src/lunar_starts.json'), 'utf8')),
  tiaohou: JSON.parse(fs.readFileSync(path.join(root, 'src/tiaohou.json'), 'utf8')),
};
const eng = createEngine(DATA);

const cases = [
  { name: '费中堂稼穑·丑未', sex: 'male', pillars: '己未 丁丑 戊子 己未', tier: 1, dataset: 'dev' },
  { name: '留出·衰旺·085', sex: 'male', pillars: '戊戌 丙辰 己巳 己巳', tier: 3, dataset: 'holdout' },
];

function parsePillars(str) {
  const a = str.trim().split(/\s+/);
  const o = {};
  ['year','month','day','hour'].forEach((p,i)=>{o[p]={gan:a[i][0],zhi:a[i][1]};});
  return o;
}

function compute(c, luRenMonthRoot) {
  globalThis.__R18_FLAGS = { luRenMonthRoot, halfBind: false };
  return eng.computeAll({
    dateTime: '2000-01-01T12:00', timeType: 'civil', longitude: 120,
    sex: c.sex, chartOverride: parsePillars(c.pillars), parentBranches: [], errorMinutes: 30,
  });
}

function dumpLuck(r) {
  return (r.luck?.steps || []).map((s, i) => ({
    i, zhi: s.zhi, gan: s.gan,
    zhi_dims: s.zhi_step?.dims, gan_dims: s.gan_step?.dims,
    zhi_events: s.zhi_step?.events, gan_events: s.gan_step?.events,
  }));
}

const out = cases.map(c => {
  const base = compute(c, false);
  const variant = compute(c, true);
  const luckDiff = [];
  dumpLuck(base).forEach((b, i) => {
    const v = dumpLuck(variant)[i];
    if (JSON.stringify(b) !== JSON.stringify(v)) luckDiff.push({ index: i, base: b, variant: v });
  });
  const yb = base.yonghen_diagnosis || {}, yv = variant.yonghen_diagnosis || {};
  return {
    ...c,
    baseline: {
      luck_total: base.scores.luck_total, raw: base.scores.raw_quality_low,
      geju: base.four['4.1']?.primary_geju, luRen: base.geju_detail?.lu_ren,
      anchor: yb.ge_root_anchor,
      geShen: base.geju_detail?.ge_shen,
    },
    variant: {
      luck_total: variant.scores.luck_total, raw: variant.scores.raw_quality_low,
      anchor: yv.ge_root_anchor,
    },
    luckDiff,
  };
});

const outPath = path.join(root, 'research', 'r18_negative_cases_review.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
console.log('json:', outPath);
