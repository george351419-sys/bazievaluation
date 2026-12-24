// R18 离线试算：禄刃格月令刃支优先、半三合轻绊根口径。
// 不改默认基线结论：脚本临时切换 globalThis.__R18_FLAGS；R12 仍为影子诊断，不进入正式总分。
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
function auc(pos, neg) {
  if (!pos.length || !neg.length) return null;
  let win = 0;
  for (const p of pos) for (const n of neg) win += p > n ? 1 : p === n ? 0.5 : 0;
  return Math.round(win / (pos.length * neg.length) * 1000) / 1000;
}
function recordMap(records) {
  return new Map((records || []).map(x => [`${x.element}:${x.stem}`, x]));
}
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
    luRen: !!r.geju_detail?.lu_ren,
    legacy: {
      luck: round2(Number(r.scores?.luck_total) || 0),
      raw: round2(Number(r.scores?.raw_quality_low) || 0),
      natal: round2(Number(r.scores?.natal_low) || 0),
    },
    r12: {
      core: round2(Number(r.scores?.r12_core_total) || 0),
      shadow: round2(Number(diag.shadow_score) || 0),
      xiang: bestOf(groups, 'geju_xiang'),
      tiaohou: bestOf(groups, 'tiaohou_records'),
      fuyi_diagnosis: bestOf(groups, 'fuyi'),
    },
    groups,
    luckEvents: (r.luck?.steps || []).flatMap((s, i) => [
      ...Object.entries(s.gan_step?.events || {}).map(([dim, ev]) => ({ half: 'gan', index: i, dim, ev })),
      ...Object.entries(s.zhi_step?.events || {}).map(([dim, ev]) => ({ half: 'zhi', index: i, dim, ev })),
    ]),
  };
}

function summarize(rows, key) {
  const high = rows.filter(r => [1, 2].includes(r.tier)).map(r => r.variant[key]);
  const t3 = rows.filter(r => r.tier === 3).map(r => r.variant[key]);
  const baseHigh = rows.filter(r => [1, 2].includes(r.tier)).map(r => r.baseline[key]);
  const baseT3 = rows.filter(r => r.tier === 3).map(r => r.baseline[key]);
  return {
    n: rows.length,
    baseline_mean: mean(rows.map(r => r.baseline[key])),
    variant_mean: mean(rows.map(r => r.variant[key])),
    delta_mean: mean(rows.map(r => round2(r.variant[key] - r.baseline[key]))),
    baseline_auc_high_vs_t3: auc(baseHigh, baseT3),
    variant_auc_high_vs_t3: auc(high, t3),
    tier_means: [1, 2, 3].map(t => ({
      tier: t,
      n: rows.filter(r => r.tier === t).length,
      baseline: mean(rows.filter(r => r.tier === t).map(r => r.baseline[key])),
      variant: mean(rows.filter(r => r.tier === t).map(r => r.variant[key])),
      delta: mean(rows.filter(r => r.tier === t).map(r => round2(r.variant[key] - r.baseline[key]))),
    })),
  };
}

function compareRows(cases, dataset, variantFlags, focus) {
  const baseline = cases.map(c => computeCase(c, { luRenMonthRoot: false, halfBind: false }));
  const variant = cases.map(c => computeCase(c, variantFlags));
  const affected = [];
  const rows = baseline.map((b, i) => {
    const v = variant[i];
    const legacyDelta = round2(v.legacy.raw - b.legacy.raw);
    const luckDelta = round2(v.legacy.luck - b.legacy.luck);
    const r12Delta = round2(v.r12.shadow - b.r12.shadow);
    const luckChanged = JSON.stringify(b.luckEvents) !== JSON.stringify(v.luckEvents);
    if (Math.abs(legacyDelta) > 1e-6 || Math.abs(luckDelta) > 1e-6 || Math.abs(r12Delta) > 1e-6 || luckChanged) {
      affected.push({
        name: b.name, tier: b.tier, dataset, pillars: b.pillars, luRen: b.luRen,
        legacy_delta: legacyDelta, luck_delta: luckDelta, r12_delta: r12Delta,
        baseline_raw: b.legacy.raw, variant_raw: v.legacy.raw,
        baseline_luck: b.legacy.luck, variant_luck: v.legacy.luck,
        baseline_shadow: b.r12.shadow, variant_shadow: v.r12.shadow,
      });
    }
    return { name: b.name, tier: b.tier, baseline: b.legacy, variant: v.legacy, baselineR12: b.r12, variantR12: v.r12 };
  });
  const wrappedRows = rows.map(r => ({ ...r, baseline: { ...r.baseline, ...r.baselineR12 }, variant: { ...r.variant, ...r.variantR12 } }));

  const halfBindRecords = [];
  if (focus === 'halfBind') {
    baseline.forEach((b, i) => {
      for (const group of GROUPS) {
        for (const [key, bRec] of b.groups[group]) {
          const vRec = variant[i].groups[group].get(key);
          if (!vRec) continue;
          const bD = bRec.damage || {}, vD = vRec.damage || {};
          if (Boolean(bD.branch_bound) !== Boolean(vD.branch_bound) || Number(bRec.quality_score) !== Number(vRec.quality_score)) {
            halfBindRecords.push({
              name: b.name, tier: b.tier, dataset, pillars: b.pillars, group: GROUP_LABEL[group],
              stem: bRec.stem, ten_god: bRec.ten_god,
              baseline_bound: bD.branch_bound, variant_bound: vD.branch_bound,
              baseline_branches: bD.branch_he_branches, variant_branches: vD.branch_he_branches,
              baseline_quality: Number(bRec.quality_score), variant_quality: Number(vRec.quality_score),
              quality_delta: round2(Number(vRec.quality_score) - Number(bRec.quality_score)),
            });
          }
        }
      }
    });
  }

  return {
    rows: wrappedRows,
    affected,
    halfBindRecords,
    summary: {
      raw: summarize(wrappedRows, 'raw'),
      luck: summarize(wrappedRows, 'luck'),
      natal: summarize(wrappedRows, 'natal'),
      shadow: summarize(wrappedRows, 'shadow'),
    },
  };
}

const dev = compareRows(CASES, 'dev', { luRenMonthRoot: true, halfBind: false }, 'luRen');
const holdout = compareRows(HOLDOUT_CASES, 'holdout', { luRenMonthRoot: true, halfBind: false }, 'luRen');
const devHalf = compareRows(CASES, 'dev', { luRenMonthRoot: false, halfBind: true }, 'halfBind');
const holdoutHalf = compareRows(HOLDOUT_CASES, 'holdout', { luRenMonthRoot: false, halfBind: true }, 'halfBind');

const allAffected = [...dev.affected, ...holdout.affected];
const allHalf = [...devHalf.halfBindRecords, ...holdoutHalf.halfBindRecords];
const halfScoreChanged = allHalf.filter(x => x.quality_delta !== 0);
const halfFlagOnly = allHalf.filter(x => x.quality_delta === 0);
const groupCount = records => Object.fromEntries(GROUPS.map(g => [GROUP_LABEL[g], records.filter(x => x.group === GROUP_LABEL[g]).length]));
const result = {
  meta: {
    rule: 'R18 变体 A：禄刃格格局根只锚月令刃支；变体 B：核心根参与半三合时按轻微合绊 0.50 计损。',
    caution: 'R12 为影子诊断；本试算不修改 legacy 4.1/4.2/4.3/4.4 正式总分，也不代表规则已通过金标验收。',
    flags: 'globalThis.__R18_FLAGS.luRenMonthRoot；globalThis.__R18_FLAGS.halfBind。半三合变体默认关闭。',
  },
  luRen: {
    affected_records: allAffected.length,
    affected_cases: new Set(allAffected.map(x => x.name)).size,
    by_tier: [1, 2, 3].map(t => ({
      tier: t,
      cases: new Set(allAffected.filter(x => x.tier === t).map(x => x.name)).size,
    })),
    dev: dev.summary,
    holdout: holdout.summary,
    affected: allAffected.sort((a, b) => b.legacy_delta - a.legacy_delta),
  },
  halfBind: {
    flagged_records: allHalf.length,
    score_changed_records: halfScoreChanged.length,
    flag_only_records: halfFlagOnly.length,
    affected_cases: new Set(halfScoreChanged.map(x => x.name)).size,
    by_group: groupCount(allHalf),
    score_changed_by_group: groupCount(halfScoreChanged),
    flag_only_by_group: groupCount(halfFlagOnly),
    dev: devHalf.summary,
    holdout: holdoutHalf.summary,
    affected: allHalf.sort((a, b) => b.quality_delta - a.quality_delta),
  },
};

const outJson = path.join(root, 'research', 'r18_luren_month_root_half_bind_trial.json');
fs.writeFileSync(outJson, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  luRen_cases: result.luRen.affected_cases,
  half_bind_flagged: result.halfBind.flagged_records,
  half_bind_score_changed: result.halfBind.score_changed_records,
  dev_luRen: result.luRen.dev.raw,
  holdout_luRen: result.luRen.holdout.raw,
  dev_half: result.halfBind.dev.shadow,
  holdout_half: result.halfBind.holdout.shadow,
  json: outJson,
}, null, 2));
