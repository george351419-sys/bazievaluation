// R14 离线复核：食神格「财党七杀 / 七杀误入相神 / 天干受克距离与通关」问题。
// 只读现有引擎诊断字段，不改正式总分；用于定位同类伪高与规则收紧口径。
const fs = require('fs');
const path = require('path');
const { createEngine } = require('../src/engine.js');
const { CASES } = require('../famous_bazi_check.js');
const { HOLDOUT_CASES } = require('../holdout_cases.js');

const root = path.resolve(__dirname, '..');
const DATA = {
  solarTerms: JSON.parse(fs.readFileSync(path.join(root, 'src/solar_terms.json'), 'utf8')),
  lunarStarts: JSON.parse(fs.readFileSync(path.join(root, 'src/lunar_starts.json'), 'utf8')),
  tiaohou: JSON.parse(fs.readFileSync(path.join(root, 'src/tiaohou.json'), 'utf8')),
  cities: JSON.parse(fs.readFileSync(path.join(root, 'src/cities.json'), 'utf8')),
};
const eng = createEngine(DATA);

function parsePillars(str) {
  const a = str.trim().split(/\s+/);
  const o = {};
  ['year', 'month', 'day', 'hour'].forEach((n, i) => { o[n] = { gan: a[i][0], zhi: a[i][1] }; });
  return o;
}

function eventsOf(r) {
  return Array.isArray(r.events) ? r.events.filter(e => !e.resolved && e.direction !== 'positive') : [];
}

function hasCaiPartySha(r) {
  return eventsOf(r).some(e => /财党七杀/.test(`${e.rule_id || ''} ${e.event_id || ''} ${e.relation_type || ''}`));
}

function damageAudit(r) {
  const y = r.yonghen_diagnosis || {};
  return (y.geju_xiang || []).map(rec => {
    const d = rec.damage || {};
    if (!d.controller_stem || !d.controller_threat) return null;
    const targetPos = (rec.visible_pillars || [rec.pillar]).filter(Boolean)[0];
    const ctrlPos = ['year', 'month', 'day', 'hour'].find(p => r.chartText.split(' ')[{ year: 0, month: 1, day: 2, hour: 3 }[p]].startsWith(d.controller_stem));
    const pos = { year: 0, month: 1, day: 2, hour: 3 };
    const dist = targetPos && ctrlPos ? Math.abs(pos[targetPos] - pos[ctrlPos]) : null;
    return {
      stem: rec.stem, ten_god: rec.ten_god, pillar: targetPos,
      controller: d.controller, controller_stem: d.controller_stem, controller_pillar: ctrlPos,
      controller_root: d.controller_root, controller_threat: d.controller_threat,
      damage_points: d.damage_points, distance: dist,
      rescue_by_role: !!d.rescue_by_role, bridge_neutralized: !!d.bridge_neutralized,
      bridge_stems: (d.bridge_stems || []).map(x => x.stem),
      flags: d.flags || [],
    };
  }).filter(Boolean);
}

function row(tuple, dataset) {
  const [name, source, cat, tier, sex, pillars, verdict] = tuple;
  const r = eng.computeAll({
    dateTime: '2000-01-01T12:00', timeType: 'civil', longitude: 120,
    sex, chartOverride: parsePillars(pillars), parentBranches: [], errorMinutes: 30,
  });
  const g = r.geju_detail || {};
  const xiang = (g.xiang_rank || []).map(x => ({ stem: x.stem, ten: x.ten_god, main: x.main, root: x.root }));
  const ji = (g.ji_eval || []).map(e => ({ ten: e.ten_god, stem: e.stem, strong: e.strong, rescue: e.rescue_state }));
  const ev = eventsOf(r).map(e => ({ code: e.rule_id || e.event_id, relation: e.relation_type, severity: e.effective_severity, owner: e.score_owner }));
  const divergence = tier === 3 && ((r.scores.tracks.mingju_quality_low + r.scores.tracks.mingju_quality_high) / 2 > 64 || r.scores.final_low > 64)
    ? '假高' : tier <= 2 && r.scores.final_low < 56 ? '假低' : '';
  return {
    dataset, name, source, cat, tier, sex, pillars: r.chartText, verdict, divergence,
    ge: g.main_ge_name || r.bazi_core.main_ge_name, state: g.resolved_state,
    wang: r.bazi_core.tag, day_root: Number(r.bazi_core.day_root) ?? null,
    final: Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10,
    mingju: Math.round((r.scores.tracks.mingju_quality_low + r.scores.tracks.mingju_quality_high) / 2 * 10) / 10,
    natal: Math.round((r.scores.tracks.natal_low + r.scores.tracks.natal_high) / 2 * 10) / 10,
    zeri: r.scores.tracks.zeri_score,
    xiang, ji, events: ev,
    caiPartySha: hasCaiPartySha(r),
    shaInXiang: (g.xiang_rank || []).some(x => x.ten_god === '七杀'),
    damage: damageAudit(r),
  };
}

const rows = [...CASES.map(c => row(c, 'dev')), ...HOLDOUT_CASES.map(c => row(c, 'holdout'))];
const target = row(['壬申 庚戌 丙寅 己亥', '人工复核', '待核', 3, 'female', '壬申 庚戌 丙寅 己亥', '人工复核'], 'target');
const suspect = rows.filter(r => r.ge === '食神格' && (r.caiPartySha || r.shaInXiang));

const summarize = list => {
  const by = (key, val) => list.filter(x => x[key] === val).length;
  return {
    n: list.length,
    tiers: [1, 2, 3].map(t => ({ tier: t, n: by('tier', t), falseHigh: list.filter(x => x.tier === t && x.divergence === '假高').length, falseLow: list.filter(x => x.tier === t && x.divergence === '假低').length })),
    states: [...new Set(list.map(x => x.state))].map(s => ({ state: s, n: by('state', s) })),
    caiPartySha: list.filter(x => x.caiPartySha).length,
    shaInXiang: list.filter(x => x.shaInXiang).length,
    divergence: list.filter(x => x.divergence).map(x => x.divergence),
  };
};

const report = {
  target,
  suspect_count: suspect.length,
  summary: summarize(suspect),
  all_食神格: summarize(rows.filter(r => r.ge === '食神格')),
  suspect: suspect.map(x => ({
    name: x.name, dataset: x.dataset, tier: x.tier, divergence: x.divergence, ge: x.ge, state: x.state,
    wang: x.wang, day_root: x.day_root, final: x.final, mingju: x.mingju, natal: x.natal, zeri: x.zeri,
    caiPartySha: x.caiPartySha,
    pillars: x.pillars, xiang: x.xiang, ji: x.ji, events: x.events, damage: x.damage, verdict: x.verdict,
  })),
};

fs.writeFileSync(path.join(root, 'research/r14_caisa_sha_audit.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify({ target: target && { pillars: target.pillars, state: target.state, xiang: target.xiang, ji: target.ji, events: target.events, damage: target.damage, final: target.final, mingju: target.mingju, natal: target.natal, zeri: target.zeri }, suspect_count: report.suspect_count, summary: report.summary }, null, 2));
