// R18 剩余 403 条半三合改分记录：古籍锚点与跨层叠加审计。
// 基线：halfBind=false；离线变体：halfBind=true 且同合组根冲缓解已由护栏跳过。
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
const PILLAR_POS = { year: 0, month: 1, day: 2, hour: 3 };
const STEM_EL = {甲:'木',乙:'木',丙:'火',丁:'火',戊:'土',己:'土',庚:'金',辛:'金',壬:'水',癸:'水'};
const SANHE = { 水:['申','子','辰'], 木:['亥','卯','未'], 火:['寅','午','戌'], 金:['巳','酉','丑'] };

function parsePillars(str) {
  const a = str.trim().split(/\s+/);
  const o = {};
  ['year','month','day','hour'].forEach((p, i) => { o[p] = { gan: a[i][0], zhi: a[i][1] }; });
  return o;
}
function round2(x) { return Math.round(x * 100) / 100; }
function round1(x) { return Math.round(x * 10) / 10; }
function mean(a) { return a.length ? round2(a.reduce((s, x) => s + x, 0) / a.length) : null; }
function auc(pos, neg) {
  if (!pos.length || !neg.length) return null;
  let win = 0;
  for (const p of pos) for (const n of neg) win += p > n ? 1 : p === n ? 0.5 : 0;
  return Math.round(win / (pos.length * neg.length) * 1000) / 1000;
}
function recordMap(records) {
  return new Map((records || []).map(x => [`${x.element}:${x.stem}:${x.ten_god}`, x]));
}
function comboOf(label) {
  const m = String(label || '').match(/半三合([木火土金水])/);
  return m ? m[1] : null;
}
function classifyOverlap(o) {
  if (o.baseline_root_clashed) return 'root_clash';
  if (o.baseline_stem_he_bound) return 'stem_he';
  if (o.baseline_controller_threat) return 'controller';
  return 'new_only';
}

function computeCase(c, flags, dataset) {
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
    name, source, cat, tier, dataset: dataset || c.dataset || 'dev', pillars: r.chartText,
    groups,
    consistency_score: diag.consistency_score,
    luck_positive_ratio: diag.luck_positive_ratio,
    shadow_score: diag.shadow_score,
  };
}

function enrichRecord(base, guarded, old, groupLabel) {
  const bd = base.damage || {}, gd = guarded.damage || {};
  const core = gd.core_root || {};
  const branches = gd.branch_he_branches || [];
  const coreBranch = core.branch;
  const partnerPillar = branches.find(b => b !== coreBranch);
  const comboEl = comboOf(gd.branch_he_type);
  const chart = parsePillars(base.pillars);
  const stemLeadPillars = Object.entries(chart).filter(([, p]) => STEM_EL[p.gan] === comboEl).map(([k]) => k);
  const coreIdx = PILLAR_POS[core.pillar];
  const partnerIdx = partnerPillar ? PILLAR_POS[Object.keys(chart).find(p => chart[p].zhi === partnerPillar)] : null;
  const adjacent = coreIdx != null && partnerIdx != null && Math.abs(coreIdx - partnerIdx) <= 1;
  const stemLead = stemLeadPillars.length > 0;
  // 四柱天干（含日干）中同五行透出即记化神透干；仅日主一柱透出时单独标记，便于口径敏感性复核。
  const stemLeadOnlyDay = stemLeadPillars.length === 1 && stemLeadPillars[0] === 'day';
  const elementMatch = base.element === comboEl;
  const zhong = comboEl ? SANHE[comboEl][1] === coreBranch : false;
  const reasons = [];
  if (!adjacent) reasons.push('半合两支遥隔，非相贴');
  if (!stemLead) reasons.push('化神天干未透干');
  if (!elementMatch) reasons.push('半合五行与候选五行不一致');
  if (!zhong) reasons.push('核心根为长生/墓库，另一半为中神旺支');
  const strictPass = adjacent && stemLead && elementMatch;
  const oldOverlap = old ? classifyOverlap(old.overlap) : 'unknown';
  const category = oldOverlap;
  const layer = oldOverlap === 'stem_he' ? '天干五合跨层' : oldOverlap === 'controller' ? '控制器克损跨层' : '无既有损伤新增';
  const proposed = strictPass
    ? (category === 'new_only' ? 'retain_light' : 'retain_cross_layer')
    : (category === 'new_only' ? 'remove_half_bind' : 'remove_cross_layer_half_bind');
  return {
    name: base.name, tier: base.tier, dataset: base.dataset, pillars: base.pillars,
    group: groupLabel, stem: base.stem, element: base.element, ten_god: base.ten_god,
    visible: !!base.visible, root: round2(Number(base.root) || 0),
    baseline_quality: Number(base.quality_score), guarded_quality: Number(guarded.quality_score),
    baseline_points: bd.damage_points, guarded_points: gd.damage_points,
    combo: comboEl, core_pillar: core.pillar, core_branch: coreBranch, partner_branch: partnerPillar,
    pillar_distance: partnerIdx != null && coreIdx != null ? Math.abs(coreIdx - partnerIdx) : null,
    adjacent, stem_lead: stemLead, stem_lead_pillars: stemLeadPillars, stem_lead_only_day: stemLeadOnlyDay,
    element_match: elementMatch, core_is_zhong: zhong,
    category, layer, strict_pass: strictPass, proposed, anchor_reasons: reasons,
    baseline_flags: bd.flags || [], guarded_flags: gd.flags || [],
    baseline_controller_threat: old?.overlap?.baseline_controller_threat,
    baseline_stem_he_bound: old?.overlap?.baseline_stem_he_bound,
  };
}

function auditSet(cases, dataset) {
  if (dataset !== 'dev' && dataset !== 'holdout') throw new Error(`未知数据集标签：${dataset}`);
  const baseline = cases.map(c => computeCase(c, { luRenMonthRoot: true, halfBind: false }, dataset));
  const guarded = cases.map(c => computeCase(c, { luRenMonthRoot: true, halfBind: true }, dataset));
  const records = [];
  baseline.forEach((b, i) => {
    for (const group of GROUPS) {
      for (const [key, bRec] of b.groups[group]) {
        const gRec = guarded[i].groups[group].get(key);
        if (!gRec) continue;
        const old = oldAuditMap.get(`${b.name}|${b.pillars}|${GROUP_LABEL[group]}|${bRec.element}|${bRec.stem}|${bRec.ten_god}`);
        const enriched = enrichRecord({ ...bRec, name: b.name, tier: b.tier, dataset: b.dataset, pillars: b.pillars }, gRec, old, GROUP_LABEL[group]);
        if (round2(gRec.quality_score - bRec.quality_score) !== 0) records.push(enriched);
      }
    }
  });
  return records;
}

const oldAudit = JSON.parse(fs.readFileSync(path.join(root, 'research/r18_half_bind_overlap_audit.json'), 'utf8'));
const oldAuditMap = new Map(oldAudit.records.map(x => [
  `${x.name}|${x.pillars}|${x.group}|${x.element}|${x.stem}|${x.ten_god}`, x
]));

const dev = auditSet(CASES, 'dev');
const holdout = auditSet(HOLDOUT_CASES, 'holdout');
const all = [...dev, ...holdout];

// 离线窄口径模拟：未通过锚点复核的记录，移除新增半三合 0.50 轻损；损伤档位随之回退一档。
function narrowCase(baseCase, guardedCase, options = {}) {
  const allRecords = [];
  for (const g of GROUPS) {
    for (const [key, bRec] of baseCase.groups[g]) {
      const gRec = guardedCase.groups[g].get(key);
      if (!gRec) continue;
      const old = oldAuditMap.get(`${baseCase.name}|${baseCase.pillars}|${GROUP_LABEL[g]}|${bRec.element}|${bRec.stem}|${bRec.ten_god}`);
      const enriched = enrichRecord({ ...bRec, name: baseCase.name, tier: baseCase.tier, dataset: baseCase.dataset, pillars: baseCase.pillars }, gRec, old, GROUP_LABEL[g]);
      const keepHalfBind = enriched.strict_pass && !(options.excludeDayLead && enriched.stem_lead_only_day);
      let quality = Number(gRec.quality_score);
      if (!keepHalfBind && round2(gRec.quality_score - bRec.quality_score) !== 0) {
        quality = round2(quality + 0.5);
      }
      allRecords.push({ ...gRec, quality_score: quality });
    }
  }
  return allRecords;
}

function caseShadow(cases, variant, variantRecords, dataset) {
  const rows = [];
  cases.forEach((c) => {
    const base = computeCase(c, { luRenMonthRoot: true, halfBind: false }, dataset);
    const guarded = computeCase(c, { luRenMonthRoot: true, halfBind: true }, dataset);
    let shadow;
    if (variant === 'baseline') {
      shadow = base.shadow_score;
    } else if (variant === 'guarded') {
      shadow = guarded.shadow_score;
    } else {
      // 窄口径为离线模拟：仅保留形式通过记录的半合轻损，其余回补 0.50；日主单独领出版本额外回补仅日主领出的记录。
      // 引擎未直接出分，按回补后的各组最高分重算，精度对齐引擎 1 位小数。
      const excludeDayLead = variant === 'narrow_excluding_day_only_lead';
      const records = narrowCase(base, guarded, { excludeDayLead });
      const best = arr => arr.reduce((m, x) => Math.max(m, Number(x.quality_score) || 0), 0);
      const consistency = base.consistency_score;
      const luckRatio = base.luck_positive_ratio;
      shadow = round1((0.30 * best(records.filter(r => r.role === 'geju_xiang')) / 10 + 0.20 * best(records.filter(r => r.role === 'tiaohou')) / 10 + 0.20 * best(records.filter(r => r.role === 'fuyi')) / 10 + 0.20 * consistency + 0.10 * luckRatio) * 100);
    }
    rows.push({ name: base.name, tier: base.tier, shadow });
  });
  return {
    n: rows.length,
    mean: mean(rows.map(r => r.shadow)),
    auc_high_vs_t3: auc(rows.filter(r => [1,2].includes(r.tier)).map(r => r.shadow), rows.filter(r => r.tier === 3).map(r => r.shadow)),
    tier_means: [1,2,3].map(t => ({ tier: t, n: rows.filter(r => r.tier === t).length, mean: mean(rows.filter(r => r.tier === t).map(r => r.shadow)) })),
  };
}

const baselineDev = caseShadow(CASES, 'baseline', undefined, 'dev');
const guardedDev = caseShadow(CASES, 'guarded', undefined, 'dev');
const narrowDev = caseShadow(CASES, 'narrow', undefined, 'dev');
const narrowNoDayLeadDev = caseShadow(CASES, 'narrow_excluding_day_only_lead', undefined, 'dev');
const baselineHoldout = caseShadow(HOLDOUT_CASES, 'baseline', undefined, 'holdout');
const guardedHoldout = caseShadow(HOLDOUT_CASES, 'guarded', undefined, 'holdout');
const narrowHoldout = caseShadow(HOLDOUT_CASES, 'narrow', undefined, 'holdout');
const narrowNoDayLeadHoldout = caseShadow(HOLDOUT_CASES, 'narrow_excluding_day_only_lead', undefined, 'holdout');

function countBy(records, pred) { return records.filter(pred).length; }
function groupCounts(records) {
  return Object.fromEntries(GROUPS.map(g => [GROUP_LABEL[g], records.filter(r => r.group === GROUP_LABEL[g]).length]));
}
const summary = {
  total: all.length,
  by_dataset: { dev: dev.length, holdout: holdout.length },
  by_dataset_strict_pass: { dev: countBy(dev, r => r.strict_pass), holdout: countBy(holdout, r => r.strict_pass) },
  by_category: Object.fromEntries(['new_only','stem_he','controller'].map(k => [k, countBy(all, r => r.category === k)])),
  by_proposal: Object.fromEntries(['retain_light','retain_cross_layer','remove_half_bind','remove_cross_layer_half_bind'].map(k => [k, countBy(all, r => r.proposed === k)])),
  strict_pass: countBy(all, r => r.strict_pass),
  adjacent: countBy(all, r => r.adjacent),
  stem_lead: countBy(all, r => r.stem_lead),
  stem_lead_includes_day: countBy(all, r => r.stem_lead && r.stem_lead_pillars.includes('day')),
  stem_lead_only_day: countBy(all, r => r.stem_lead_only_day),
  strict_pass_only_day_lead: countBy(all, r => r.strict_pass && r.stem_lead_only_day),
  strict_pass_excluding_day_only: countBy(all, r => r.strict_pass && !r.stem_lead_only_day),
  // 这里按“形式锚点是否通过”做窄口径离线影子模拟分类：形式通过=模拟保留半合轻损，未通过=模拟移除半合轻损。
  // retain_* 不是人工语义复核后的最终保留建议；人工复核以 r18_half_bind_manual_review.json 为准。
  by_formal_pass_excluding_day_only: Object.fromEntries(['retain_light','retain_cross_layer','remove_half_bind','remove_cross_layer_half_bind'].map(k => [k, countBy(all, r => {
    const pass = r.strict_pass && !r.stem_lead_only_day;
    const proposed = pass ? (r.category === 'new_only' ? 'retain_light' : 'retain_cross_layer') : (r.category === 'new_only' ? 'remove_half_bind' : 'remove_cross_layer_half_bind');
    return proposed === k;
  })])),
  narrow_simulation_note: 'by_proposal 与 by_formal_pass_excluding_day_only 的 retain_* 仅表示形式锚点通过时，离线窄口径影子模拟保留半合轻损；不代表人工语义复核最终建议。最终建议以人工复核 JSON 为准：40 条全部移除半合绊根，保留 0。',
  element_match: countBy(all, r => r.element_match),
  core_is_zhong: countBy(all, r => r.core_is_zhong),
  combo_distribution: Object.fromEntries(Object.keys(SANHE).map(el => [el, countBy(all, r => r.combo === el)])),
};

const result = {
  meta: {
    rule: '半三合窄口径锚点：两支会局需相贴、化神透干（四柱天干含日主）、五行与候选一致；核心根是否为中神旺支只作为强弱标记，不单独作为剔除条件。',
    boundary: '本审计只做离线证据整理；halfBind 默认关闭，R12 影子分不进入 legacy 正式总分链路。',
    oldAuditNote: '旧审计 38 条控制器含 18 条根冲同半合缓解记录；该 18 条已由同合组护栏跳过，剩余控制器跨层记录为 20 条。',
  },
  samples: {
    retain_light: all.filter(r => r.proposed === 'retain_light').slice(0, 20),
    remove_half_bind: all.filter(r => r.proposed === 'remove_half_bind').slice(0, 20),
    retain_cross_layer: all.filter(r => r.proposed === 'retain_cross_layer').slice(0, 20),
    remove_cross_layer_half_bind: all.filter(r => r.proposed === 'remove_cross_layer_half_bind').slice(0, 20),
  },
  summary,
  dev: { baseline: baselineDev, guarded: guardedDev, narrow: narrowDev, narrow_excluding_day_only_lead: narrowNoDayLeadDev, changed: dev, by_proposal: groupCounts(dev) },
  holdout: { baseline: baselineHoldout, guarded: guardedHoldout, narrow: narrowHoldout, narrow_excluding_day_only_lead: narrowNoDayLeadHoldout, changed: holdout, by_proposal: groupCounts(holdout) },
  records: all,
};

const outPath = path.join(root, 'research/r18_half_bind_anchor_audit.json');
fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  summary,
  dev: { baseline: baselineDev, guarded: guardedDev, narrow: narrowDev, narrow_excluding_day_only_lead: narrowNoDayLeadDev },
  holdout: { baseline: baselineHoldout, guarded: guardedHoldout, narrow: narrowHoldout, narrow_excluding_day_only_lead: narrowNoDayLeadHoldout },
  json: outPath,
}, null, 2));
