// R18 离线试算：半三合“同合组不重复计绊根”护栏前后对比。
// 基线：halfBind=false；护栏变体：halfBind=true 且同半三合已缓解根冲时跳过绊根。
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
const oldAudit = JSON.parse(fs.readFileSync(path.join(root, 'research/r18_half_bind_overlap_audit.json'), 'utf8'));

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
function auc(pos, neg) {
  if (!pos.length || !neg.length) return null;
  let win = 0;
  for (const p of pos) for (const n of neg) win += p > n ? 1 : p === n ? 0.5 : 0;
  return Math.round(win / (pos.length * neg.length) * 1000) / 1000;
}
function recordMap(records) { return new Map((records || []).map(x => [`${x.element}:${x.stem}:${x.ten_god}`, x])); }
function bestOf(groups, group) {
  return [...(groups[group]?.values() || [])].reduce((m, x) => Math.max(m, Number(x.quality_score) || 0), 0);
}

function computeCase(c, flags) {
  const [name, source, cat, tier, sex, pillars, verdict] = c;
  globalThis.__R18_FLAGS = flags;
  const r = eng.computeAll({
    dateTime: '2000-01-01T12:00', timeType: 'civil', longitude: 120,
    sex, chartOverride: parsePillars(pillars), parentBranches: [], errorMinutes: 30,
  });
  const diag = r.yonghen_diagnosis || {};
  const groups = {};
  for (const g of GROUPS) groups[g] = recordMap(diag[g]);
  return {
    name, tier, dataset: c.dataset || 'dev', pillars: r.chartText,
    shadow: round2(Number(diag.shadow_score) || 0),
    groups,
  };
}

function summarize(rows, key) {
  const high = rows.filter(r => [1, 2].includes(r.tier)).map(r => r[key]);
  const t3 = rows.filter(r => r.tier === 3).map(r => r[key]);
  return {
    n: rows.length,
    mean: mean(rows.map(r => r[key])),
    auc_high_vs_t3: auc(high, t3),
    tier_means: [1, 2, 3].map(t => ({
      tier: t,
      n: rows.filter(r => r.tier === t).length,
      mean: mean(rows.filter(r => r.tier === t).map(r => r[key])),
    })),
  };
}

function runSet(cases, dataset) {
  const baseline = cases.map(c => computeCase(c, { luRenMonthRoot: true, halfBind: false }));
  const guarded = cases.map(c => computeCase(c, { luRenMonthRoot: true, halfBind: true }));
  const changed = [];
  const allGuarded = [];
  baseline.forEach((b, i) => {
    for (const group of GROUPS) {
      for (const [key, bRec] of b.groups[group]) {
        const gRec = guarded[i].groups[group].get(key);
        if (!gRec) continue;
        allGuarded.push({
          name: b.name, tier: b.tier, dataset, pillars: b.pillars, group: GROUP_LABEL[group],
          stem: bRec.stem, element: bRec.element, ten_god: bRec.ten_god,
          baseline_quality: Number(bRec.quality_score), guarded_quality: Number(gRec.quality_score),
          baseline_points: bRec.damage?.damage_points, guarded_points: gRec.damage?.damage_points,
          skipped: !!gRec.damage?.half_bind_mitigation_skipped,
          branch_bound: !!gRec.damage?.branch_bound,
          half_branches: gRec.damage?.branch_he_branches || [],
        });
        const delta = round2(Number(gRec.quality_score) - Number(bRec.quality_score));
        if (delta !== 0) changed.push({ ...allGuarded[allGuarded.length - 1], quality_delta: delta });
      }
    }
  });
  return {
    baseline: summarize(baseline, 'shadow'),
    guarded: summarize(guarded, 'shadow'),
    changed,
    allGuarded,
    rows: baseline.map((b, i) => ({ name: b.name, tier: b.tier, baseline: b.shadow, guarded: guarded[i].shadow })),
  };
}

const dev = runSet(CASES, 'dev');
const holdout = runSet(HOLDOUT_CASES, 'holdout');

const oldClash = oldAudit.records.filter(x => x.overlap.baseline_root_clashed);
const matchKey = x => `${x.name}|${x.pillars}|${x.group}|${x.element}|${x.stem}|${x.ten_god}`;
const guardedMap = new Map([...dev.allGuarded, ...holdout.allGuarded].map(x => [matchKey(x), x]));
const matchedRestored = [];
const unmatchedOldClash = [];
for (const old of oldClash) {
  const rec = guardedMap.get(matchKey(old));
  if (rec) {
    matchedRestored.push({
      name: old.name, dataset: old.dataset, pillars: old.pillars, group: old.group, stem: old.stem, element: old.element, ten_god: old.ten_god,
      old_baseline_quality: old.baseline.quality, old_halfbind_quality: old.variant.quality,
      current_baseline_quality: rec.baseline_quality,
      guarded_quality: rec.guarded_quality,
      restored_to_baseline: round2(rec.guarded_quality - rec.baseline_quality) === 0,
      quality_delta_vs_old_halfbind: round2(rec.guarded_quality - old.variant.quality),
      guarded_points: rec.guarded_points,
      skipped: rec.skipped,
    });
  } else {
    unmatchedOldClash.push({ ...old, old_quality_delta: old.quality_delta });
  }
}

const byGroup = records => Object.fromEntries(GROUPS.map(g => [GROUP_LABEL[g], records.filter(x => x.group === GROUP_LABEL[g]).length]));
const result = {
  meta: {
    rule: '护栏：同一半三合已作为根冲缓解时，不再重复记半三合绊根；halfBind 仍为离线开关，不进默认总分。',
    oldHalfBind: oldAudit.summary,
  },
  dev: { ...dev, changed_by_group: byGroup(dev.changed), restored: matchedRestored.filter(x => x.dataset === 'dev') },
  holdout: { ...holdout, changed_by_group: byGroup(holdout.changed), restored: matchedRestored.filter(x => x.dataset === 'holdout') },
  restored_summary: {
    old_clash_records: oldClash.length,
    matched: matchedRestored.length,
    restored_to_baseline: matchedRestored.filter(x => x.restored_to_baseline).length,
    not_restored: matchedRestored.filter(x => !x.restored_to_baseline).length,
    unmatched: unmatchedOldClash.length,
    by_group: byGroup(matchedRestored),
  },
  unmatched_old_clash: unmatchedOldClash,
};

const outPath = path.join(root, 'research', 'r18_half_bind_guard_trial.json');
fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  dev_baseline_shadow: dev.baseline,
  dev_guarded_shadow: dev.guarded,
  holdout_baseline_shadow: holdout.baseline,
  holdout_guarded_shadow: holdout.guarded,
  dev_changed: dev.changed.length,
  holdout_changed: holdout.changed.length,
  restored: result.restored_summary,
  json: outPath,
}, null, 2));
