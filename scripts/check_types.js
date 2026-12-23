// 无外部依赖的类型契约检查：校验 engine.js 实际导出 vs engine.d.ts 声明、package.json types 路径。
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.join(__dirname, '..');
const eng = require(path.join(root, 'src/engine.js'));
const dts = fs.readFileSync(path.join(root, 'src/engine.d.ts'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
assert.strictEqual(pkg.types, 'src/engine.d.ts');
assert(fs.existsSync(path.join(root, pkg.types)));
for (const name of ['createEngine', 'xiyong', 'findXiyong', 'constants']) {
  assert(name in eng, `engine.js 缺导出 ${name}`);
  assert(new RegExp(`export (function|const) ${name}\\b`).test(dts), `engine.d.ts 缺声明 ${name}`);
}
for (const iface of ['ComputeInput', 'ComputeResult', 'Engine', 'Scores', 'ScoreTracks', 'GeQualityShadow', 'FindTimeResult', 'ChartFourPillars', 'FindTimeOptions', 'XiyongDirectionResult', 'YonghenRecord', 'YonghenDiagnosis', 'R12Damage', 'R12LuckCoupling', 'R12HeEvent', 'R12CoreRoot']) {
  assert(new RegExp(`export interface ${iface}\\b`).test(dts), `engine.d.ts 缺 interface ${iface}`);
}
assert(dts.includes('findTimeForChart(targetChart: ChartFourPillars, options?: FindTimeOptions): FindTimeResult'), 'findTimeForChart 声明须与实际双参签名一致');
assert(dts.includes('findXiyongFromResult(result: ComputeResult, opts?: Record<string, unknown>): XiyongDirectionResult'), 'findXiyongFromResult 声明须返回结构化喜用结果');
const sample = eng.createEngine({
  solarTerms: require(path.join(root, 'src/solar_terms.json')),
  lunarStarts: require(path.join(root, 'src/lunar_starts.json')),
  tiaohou: require(path.join(root, 'src/tiaohou.json')),
  cities: require(path.join(root, 'src/cities.json')),
}).computeAll({ dateTime: '2026-03-01T12:00', timeType: 'civil', longitude: 116.41, sex: 'male', parentBranches: [], errorMinutes: 30 });
for (const k of ['chart', 'bazi_core', 'scores', 'geju_detail', 'ge_quality_shadow']) {
  assert(k in sample, `computeAll 结果缺字段 ${k}`);
}
for (const k of ['mingju_quality_low', 'mingju_quality_high', 'zeri_score', 'comprehensive_low', 'comprehensive_high']) {
  assert(k in sample.scores.tracks, `scores.tracks 缺字段 ${k}`);
  assert(dts.includes(k), `engine.d.ts 缺字段声明 ${k}`);
}
assert(dts.includes('used_in_total') && dts.includes('used_in_total: false'), 'engine.d.ts 缺影子分使用标记');
assert(dts.includes('schoolPreference') && dts.includes("'balanced'"), 'engine.d.ts 缺流派偏好字段');
assert.strictEqual(typeof sample.flags, 'object', 'flags 实际应为对象');
assert.strictEqual(typeof sample.scores.zeri, 'object', 'scores.zeri 实际应为择日明细对象');
// R12 候选记录受损/岁运字段契约：damage 与 luck_coupling 已细化为 R12Damage / R12LuckCoupling
const yhSample = sample.yonghen_diagnosis;
assert(yhSample && Array.isArray(yhSample.geju_xiang) && yhSample.geju_xiang.length > 0, '样例应有 R12 相神候选记录');
for (const k of ['controller', 'controller_stem', 'controller_visible', 'controller_root', 'controller_threat', 'he_partner_pillar', 'he_role', 'he_bound', 'he_events', 'smashed', 'root_clashed', 'branch_bound', 'branch_he_type', 'branch_harm', 'branch_harm_partners', 'core_root', 'rescue_effective', 'rescue_scope', 'damage_level', 'flags']) {
  assert(k in yhSample.geju_xiang[0].damage, `R12Damage 缺字段 ${k}`);
}
for (const k of ['status', 'luck_gan_hits', 'luck_zhi_hits', 'positive', 'age_weight']) {
  assert(k in yhSample.geju_xiang[0].luck_coupling, `R12LuckCoupling 缺字段 ${k}`);
}
for (const k of ['position_basis', 'position_pillar', 'position_anchor_pillar', 'position_note', 'adjacent_to_anchor', 'adjacent_pillar']) {
  assert(k in yhSample.geju_xiang[0], `YonghenRecord 缺位置字段 ${k}`);
}
assert('ge_root_anchor' in yhSample, 'YonghenDiagnosis 缺 ge_root_anchor 字段');
assert(/damage: R12Damage;/.test(dts) && /luck_coupling: R12LuckCoupling;/.test(dts), 'YonghenRecord 需引用细化后的 R12Damage / R12LuckCoupling');
assert(/position_basis: 'visible' \| 'root' \| null;/.test(dts) && /ge_root_anchor: R12CoreRoot \| null;/.test(dts), 'engine.d.ts 需声明位置分轨与格神根锚点字段');
assert(!Array.isArray(sample.flags), 'flags 不能声明为数组');
assert(dts.includes('flags: Record<string, unknown>') && dts.includes('zeri: Record<string, unknown>'), 'engine.d.ts 的 flags/zeri 类型需与实际对象对齐');
// 用神流派偏好（第 98 轮真实参数）：同一命例在调候优先下喜用排序应可与三派综合不同
const eng2 = eng.createEngine({
  solarTerms: require(path.join(root, 'src/solar_terms.json')),
  lunarStarts: require(path.join(root, 'src/lunar_starts.json')),
  tiaohou: require(path.join(root, 'src/tiaohou.json')),
  cities: require(path.join(root, 'src/cities.json')),
});
const chartOverride = { year: {gan:'甲', zhi:'戌'}, month: {gan:'戊', zhi:'辰'}, day: {gan:'戊', zhi:'申'}, hour: {gan:'壬', zhi:'子'} };
const base = eng2.computeAll({ dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', chartOverride, parentBranches:[], errorMinutes:30, schoolPreference:'balanced' });
const tiao = eng2.computeAll({ dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', chartOverride, parentBranches:[], errorMinutes:30, schoolPreference:'tiaohou' });
assert.deepStrictEqual(base.bazi_core.favored, ['木','土','火']);
assert.deepStrictEqual(tiao.bazi_core.favored, ['木','火','水']);
assert.strictEqual(base.favored_detail.fusion.school_preference, 'balanced');
assert.strictEqual(tiao.favored_detail.fusion.school_preference, 'tiaohou');
const tiaoFromResult = eng2.findXiyongFromResult(tiao);
assert.strictEqual(tiaoFromResult.school_preference, 'tiaohou');
assert.deepStrictEqual(tiaoFromResult.favored, tiao.bazi_core.favored);
assert(Array.isArray(tiaoFromResult.favored) && Array.isArray(tiaoFromResult.disliked) && typeof tiaoFromResult.version === 'string', 'findXiyongFromResult 返回结构应与 XiyongDirectionResult 对齐');
// findTimeForChart 真实双参签名：四柱对象 + {preferYear}，返回 matches 明细
const ft = eng2.findTimeForChart({ year:{gan:'甲',zhi:'辰'}, month:{gan:'甲',zhi:'戌'}, day:{gan:'丁',zhi:'酉'}, hour:{gan:'庚',zhi:'戌'} }, { preferYear: 2000 });
assert.strictEqual(ft.found, true, 'findTimeForChart 应能找到合法四柱代表时刻');
for (const k of ['date', 'sample', 'dateTime', 'weekday', 'year', 'candidate_count', 'matches']) assert(k in ft, `findTimeForChart 返回缺字段 ${k}`);
assert(Array.isArray(ft.matches) && ft.matches.every(m => m.date && m.sample && m.weekday && typeof m.year === 'number'), 'findTimeForChart matches 明细结构不符');
const ftBad = eng2.findTimeForChart({ year:{gan:'甲',zhi:'子'}, month:{gan:'甲',zhi:'寅'}, day:{gan:'甲',zhi:'子'}, hour:{gan:'乙',zhi:'丑'} }, { preferYear: 2000 });
assert.strictEqual(ftBad.found, false, '不合干支规则的四柱应返回 found:false');
assert(typeof ftBad.error === 'string' && ftBad.error.length > 0, '非法四柱应给出 error 说明');
console.log('type contract & school preference tests passed');
