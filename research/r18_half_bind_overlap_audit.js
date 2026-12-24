// R18 半三合改分记录重叠审计：与既有六害、根冲、正式合绊/合缓解是否重复叠加。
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
function recordMap(records) { return new Map((records || []).map(x => [`${x.element}:${x.stem}`, x])); }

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
  return { name, tier, dataset: c.dataset || 'dev', pillars: r.chartText, groups };
}

function damageSummary(rec) {
  const d = rec.damage || {};
  return {
    quality: Number(rec.quality_score),
    damage_points: d.damage_points,
    damage_level: d.damage_level,
    controller_threat: !!d.controller_threat,
    controller: d.controller,
    core_root: d.core_root,
    branch_bound: !!d.branch_bound,
    branch_he_type: d.branch_he_type,
    branch_he_branches: d.branch_he_branches || [],
    branch_harm: !!d.branch_harm,
    branch_harm_partners: d.branch_harm_partners || [],
    root_clashed: !!d.root_clashed,
    root_clash_mitigated: !!d.root_clash_mitigated,
    root_clash_mitigation: d.root_clash_mitigation,
    he_bound: !!d.he_bound,
    he_partner: d.he_partner,
    flags: d.flags || [],
  };
}

function sameHalfClashMitigation(bd, vd) {
  if (!bd.root_clashed || !Array.isArray(vd.branch_he_branches) || vd.branch_he_branches.length < 2) return false;
  const label = String(bd.root_clash_mitigation || '');
  return vd.branch_he_branches.every(b => label.includes(b));
}

function auditSet(cases, dataset) {
  const baseline = cases.map(c => computeCase(c, { luRenMonthRoot: false, halfBind: false }));
  const variant = cases.map(c => computeCase(c, { luRenMonthRoot: false, halfBind: true }));
  const records = [];
  baseline.forEach((b, i) => {
    for (const group of GROUPS) {
      for (const [key, bRec] of b.groups[group]) {
        const vRec = variant[i].groups[group].get(key);
        if (!vRec) continue;
        const bd = damageSummary(bRec), vd = damageSummary(vRec);
        const delta = round2(vd.quality - bd.quality);
        if (delta === 0) continue;
        records.push({
          name: b.name, tier: b.tier, dataset, pillars: b.pillars,
          group: GROUP_LABEL[group], stem: bRec.stem, element: bRec.element, ten_god: bRec.ten_god,
          baseline: bd, variant: vd, quality_delta: delta, damage_delta: round2(vd.damage_points - bd.damage_points),
          overlap: {
            baseline_branch_harm: bd.branch_harm,
            baseline_root_clashed: bd.root_clashed,
            baseline_formal_bound: bd.branch_bound,
            baseline_stem_he_bound: bd.he_bound,
            baseline_controller_threat: bd.controller_threat,
            variant_branch_harm: vd.branch_harm,
            variant_root_clashed: vd.root_clashed,
            variant_formal_bound: vd.branch_bound,
            root_clash_mitigated: bd.root_clash_mitigated || vd.root_clash_mitigated,
            root_clash_same_half: sameHalfClashMitigation(bd, vd),
          },
        });
      }
    }
  });
  return records;
}

const all = [...auditSet(CASES, 'dev'), ...auditSet(HOLDOUT_CASES, 'holdout')];

function countBy(pred) { return all.filter(pred).length; }
const groups = [...new Set(all.map(x => x.group))];
const byGroup = Object.fromEntries(groups.map(g => {
  const rows = all.filter(x => x.group === g);
  const has = f => rows.filter(f).length;
  return [g, {
    n: rows.length,
    baseline_harm: has(r => r.overlap.baseline_branch_harm),
    baseline_root_clash: has(r => r.overlap.baseline_root_clashed),
    root_clash_same_half: has(r => r.overlap.root_clash_same_half),
    baseline_formal_bound: has(r => r.overlap.baseline_formal_bound),
    baseline_stem_he_bound: has(r => r.overlap.baseline_stem_he_bound),
    baseline_controller_threat: has(r => r.overlap.baseline_controller_threat),
    variant_harm: has(r => r.overlap.variant_branch_harm),
    variant_root_clash: has(r => r.overlap.variant_root_clashed),
    variant_formal_bound: has(r => r.overlap.variant_formal_bound),
    root_clash_mitigated: has(r => r.overlap.root_clash_mitigated),
    baseline_any_existing: has(r => r.overlap.baseline_branch_harm || r.overlap.baseline_root_clashed || r.overlap.baseline_formal_bound || r.overlap.baseline_stem_he_bound || r.overlap.baseline_controller_threat),
    new_only: has(r => !(r.overlap.baseline_branch_harm || r.overlap.baseline_root_clashed || r.overlap.baseline_formal_bound || r.overlap.baseline_stem_he_bound || r.overlap.baseline_controller_threat)),
  }];
}));

const overlapAny = all.filter(x => x.overlap.baseline_branch_harm || x.overlap.baseline_root_clashed || x.overlap.baseline_formal_bound || x.overlap.baseline_stem_he_bound);
const branchExisting = overlapAny.length;
const controllerOnly = all.filter(x => x.overlap.baseline_controller_threat && !(x.overlap.baseline_branch_harm || x.overlap.baseline_root_clashed || x.overlap.baseline_formal_bound || x.overlap.baseline_stem_he_bound));
const newOnly = all.filter(x => !(x.overlap.baseline_branch_harm || x.overlap.baseline_root_clashed || x.overlap.baseline_formal_bound || x.overlap.baseline_stem_he_bound || x.overlap.baseline_controller_threat));

const samples = {
  baseline_harm: all.filter(x => x.overlap.baseline_branch_harm).slice(0, 12),
  baseline_root_clash: all.filter(x => x.overlap.baseline_root_clashed).slice(0, 12),
  baseline_formal_bound: all.filter(x => x.overlap.baseline_formal_bound).slice(0, 12),
  baseline_stem_he_bound: all.filter(x => x.overlap.baseline_stem_he_bound).slice(0, 12),
  controller_only: controllerOnly.slice(0, 12),
  new_only: newOnly.slice(0, 24),
};

const result = {
  meta: {
    rule: '半三合轻绊 0.50；本审计仅离线对比，不把 halfBind 切入默认。',
    overlapDefinition: '基线已存在六害/根冲/正式合绊/天干五合绊，视为既有损伤组；半三合叠加是否重复需结合 damage_points 封顶与档位复核。',
  },
  summary: {
    score_changed: all.length,
    branch_existing_overlap: branchExisting,
    controller_only: controllerOnly.length,
    new_only: newOnly.length,
    by_group: byGroup,
    damage_delta_dist: Object.fromEntries([...new Set(all.map(x => x.damage_delta))].sort().map(d => [String(d), all.filter(x => x.damage_delta === d).length])),
  },
  samples,
  records: all,
};

const outPath = path.join(root, 'research', 'r18_half_bind_overlap_audit.json');
fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  score_changed: all.length,
  branch_existing_overlap: branchExisting,
  controller_only: controllerOnly.length,
  new_only: newOnly.length,
  by_group: byGroup,
  damage_delta_dist: result.summary.damage_delta_dist,
  json: outPath,
}, null, 2));
