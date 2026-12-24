// R17 离线试算：R12 天干候选柱位差2（隔一位）的克神折半口径。
// 不改正式默认基线：globalThis.__R17_FLAGS.dist2Half 仅在本试算脚本临时置 true；R12 仍为影子诊断，不进入正式总分。
const fs = require('fs');
const path = require('path');
const { createEngine } = require('../src/engine.js');

const root = path.resolve(__dirname, '..');
const DATA = {
  solarTerms: JSON.parse(fs.readFileSync(path.join(root, 'src/solar_terms.json'), 'utf8')),
  lunarStarts: JSON.parse(fs.readFileSync(path.join(root, 'src/lunar_starts.json'), 'utf8')),
  tiaohou: JSON.parse(fs.readFileSync(path.join(root, 'src/tiaohou.json'), 'utf8')),
  cities: JSON.parse(fs.readFileSync(path.join(root, 'src/cities.json'), 'utf8')),
};
const eng = createEngine(DATA);

const { CASES } = require('../famous_bazi_check.js');
const { HOLDOUT_CASES } = require('../holdout_cases.js');

const GROUPS = ['geju_xiang', 'tiaohou_records', 'fuyi'];
const GROUP_LABEL = { geju_xiang: '相神', tiaohou_records: '调候', fuyi: '扶抑' };

function parsePillars(str) {
  const a = str.trim().split(/\s+/);
  const o = {};
  ['year', 'month', 'day', 'hour'].forEach((p, i) => { o[p] = { gan: a[i][0], zhi: a[i][1] }; });
  return o;
}
function round2(x) { return Math.round(x * 100) / 100; }
function mean(a) { return a.length ? round2(a.reduce((s, x) => s + x, 0) / a.length) : null; }
function median(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const mid = Math.floor((s.length - 1) / 2);
  return round2(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
}
function auc(pos, neg) {
  if (!pos.length || !neg.length) return null;
  let win = 0;
  for (const p of pos) for (const n of neg) win += p > n ? 1 : p === n ? 0.5 : 0;
  return Math.round(win / (pos.length * neg.length) * 1000) / 1000;
}

function recordMap(records) {
  return new Map((records || []).map(x => [`${x.element}:${x.stem}`, x]));
}

function computeCase(c, useHalf, dataset) {
  const [name, source, cat, tier, sex, pillars, verdict] = c;
  globalThis.__R17_FLAGS = { dist2Half: useHalf };
  const r = eng.computeAll({
    dateTime: '2000-01-01T12:00', timeType: 'civil', longitude: 120,
    sex, chartOverride: parsePillars(pillars), parentBranches: [], errorMinutes: 30,
  });
  const diag = r.yonghen_diagnosis || {};
  const groups = {};
  for (const group of GROUPS) groups[group] = recordMap(diag[group]);
  const best = arr => [...arr.values()].reduce((m, x) => Math.max(m, Number(x.quality_score) || 0), 0);
  const fuyiAdapt = Number(r.r12_track?.synergy?.daymaster_carry || 0) / 4 * 10;
  const xiang = best(groups.geju_xiang);
  const tiaohou = best(groups.tiaohou_records);
  const fuyiDiagnosis = best(groups.fuyi);
  const fuyi = round2(0.7 * fuyiDiagnosis + 0.3 * fuyiAdapt);
  const consistency = Number(diag.consistency_score || 0);
  const luckRatio = Number(diag.luck_positive_ratio || 0);
  const shadow = round2(100 * (0.3 * xiang / 10 + 0.2 * tiaohou / 10 + 0.2 * fuyiDiagnosis / 10 + 0.2 * consistency + 0.1 * luckRatio));
  globalThis.__R17_FLAGS = { dist2Half: false };
  return {
    name, tier, dataset, pillars: r.chartText,
    groups,
    best: { xiang, tiaohou, fuyi_diagnosis: fuyiDiagnosis, fuyi, shadow },
  };
}

function compareRows(cases, dataset) {
  const base = cases.map(c => computeCase(c, false, dataset));
  const variant = cases.map(c => computeCase(c, true, dataset));
  const affected = [];
  const rows = base.map((b, i) => {
    const v = variant[i];
    for (const group of GROUPS) {
      for (const [key, bRec] of b.groups[group]) {
        const vRec = v.groups[group].get(key);
        if (!vRec) continue;
        const d0 = bRec.damage || {};
        const d1 = vRec.damage || {};
        if (d0.stem_distance === 2 && d0.controller_threat && Number(bRec.quality_score) !== Number(vRec.quality_score)) {
          affected.push({
            name: b.name, tier: b.tier, dataset, group: GROUP_LABEL[group], stem: bRec.stem, ten_god: bRec.ten_god,
            pillars: b.pillars, root: Number(bRec.root), controller: d0.controller_stem, controller_root: Number(d0.controller_root),
            rescue: d0.rescue_effective, baseline_points: Number(d0.damage_points), variant_points: Number(d1.damage_points),
            baseline_level: d0.damage_level, variant_level: d1.damage_level,
            baseline_quality: Number(bRec.quality_score), variant_quality: Number(vRec.quality_score),
            quality_delta: round2(Number(vRec.quality_score) - Number(bRec.quality_score)),
          });
        }
      }
    }
    return { name: b.name, tier: b.tier, baseline: b.best, variant: v.best };
  });
  return { rows, affected };
}

function summarize(rows, key) {
  const high = rows.filter(r => [1, 2].includes(r.tier)).map(r => r.variant[key]);
  const t3 = rows.filter(r => r.tier === 3).map(r => r.variant[key]);
  const baselineHigh = rows.filter(r => [1, 2].includes(r.tier)).map(r => r.baseline[key]);
  const baselineT3 = rows.filter(r => r.tier === 3).map(r => r.baseline[key]);
  return {
    n: rows.length,
    mean: mean(rows.map(r => r.variant[key])),
    median: median(rows.map(r => r.variant[key])),
    baseline_mean: mean(rows.map(r => r.baseline[key])),
    delta_mean: mean(rows.map(r => round2(r.variant[key] - r.baseline[key]))),
    auc_high_vs_t3: auc(high, t3),
    baseline_auc_high_vs_t3: auc(baselineHigh, baselineT3),
    tier_means: [1, 2, 3].map(t => ({
      tier: t,
      n: rows.filter(r => r.tier === t).length,
      baseline: mean(rows.filter(r => r.tier === t).map(r => r.baseline[key])),
      variant: mean(rows.filter(r => r.tier === t).map(r => r.variant[key])),
      delta: mean(rows.filter(r => r.tier === t).map(r => round2(r.variant[key] - r.baseline[key]))),
    })),
  };
}

const dev = compareRows(CASES, 'dev');
const holdout = compareRows(HOLDOUT_CASES, 'holdout');
const allAffected = [...dev.affected, ...holdout.affected];
const affectedCases = new Set(allAffected.map(a => a.name));

const result = {
  meta: {
    rule: '柱位差2透干克神：现有满档 1.0/1.5；R17 离线变体为 0.5 折减，其他五合、根冲、合绊/六害分量不变。',
    caution: 'R12 为影子诊断；本试算不修改正式 legacy 总分，也不代表规则已通过金标验收。',
    default_off: '引擎内 R17 折减开关默认 false；只有本脚本在 computeCase 中临时设置 globalThis.__R17_FLAGS.dist2Half=true 才走折减。',
  },
  counts: {
    affected_records: allAffected.length,
    affected_cases: affectedCases.size,
    by_tier: [1, 2, 3].map(t => ({
      tier: t,
      records: allAffected.filter(a => a.tier === t).length,
      cases: new Set(allAffected.filter(a => a.tier === t).map(a => a.name)).size,
    })),
    by_group: Object.fromEntries(GROUPS.map(g => [GROUP_LABEL[g], allAffected.filter(a => a.group === GROUP_LABEL[g]).length])),
  },
  dev: {
    xiang: summarize(dev.rows, 'xiang'),
    tiaohou: summarize(dev.rows, 'tiaohou'),
    fuyi_diagnosis: summarize(dev.rows, 'fuyi_diagnosis'),
    fuyi: summarize(dev.rows, 'fuyi'),
    shadow: summarize(dev.rows, 'shadow'),
  },
  holdout: {
    xiang: summarize(holdout.rows, 'xiang'),
    tiaohou: summarize(holdout.rows, 'tiaohou'),
    fuyi_diagnosis: summarize(holdout.rows, 'fuyi_diagnosis'),
    fuyi: summarize(holdout.rows, 'fuyi'),
    shadow: summarize(holdout.rows, 'shadow'),
  },
  affected_records: allAffected.sort((a, b) => b.quality_delta - a.quality_delta),
};

const outJson = path.join(root, 'research', 'r17_dist2_controller_trial.json');
fs.writeFileSync(outJson, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  affected_records: result.counts.affected_records,
  affected_cases: result.counts.affected_cases,
  dev_shadow: result.dev.shadow,
  holdout_shadow: result.holdout.shadow,
  json: outJson,
}, null, 2));
