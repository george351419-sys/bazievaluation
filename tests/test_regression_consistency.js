// 回归集元数据一致性护栏：
// 样本四柱合法 / 无重复 / 档位齐全 / 分项键齐全；final 与引擎复算一致；
// gen_report.js 的背离词典与假低、假高名单一一对应（无缺项、无孤儿键）；引擎改动若导致样本行陈旧可被本测试捕获。
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.resolve(__dirname, '..');

const { createEngine } = require(path.join(root, 'src/engine.js'));
const data = {
  solarTerms: require(path.join(root, 'src/solar_terms.json')),
  lunarStarts: require(path.join(root, 'src/lunar_starts.json')),
  tiaohou: require(path.join(root, 'src/tiaohou.json')),
  cities: require(path.join(root, 'src/cities.json')),
};
const eng = createEngine(data);
const { rows } = require(path.join(root, 'famous_bazi_check.js'));
const GAN = '甲乙丙丁戊己庚辛壬癸';
const ZHI = '子丑寅卯辰巳午未申酉戌亥';

function parsePillars(s) {
  const a = s.trim().split(/\s+/);
  const o = {};
  ['year', 'month', 'day', 'hour'].forEach((n, i) => { o[n] = { gan: a[i][0], zhi: a[i][1] }; });
  return o;
}

// 1) 结构合法性
const seen = new Map();
rows.forEach(r => {
  const p = r.pillars.trim().split(/\s+/);
  assert.strictEqual(p.length, 4, `${r.name}: 四柱应为 4 柱`);
  p.forEach(x => {
    assert(x.length === 2 && GAN.includes(x[0]) && ZHI.includes(x[1]), `${r.name}: 非法干支 ${x}`);
  });
  assert([1, 2, 3].includes(r.tier), `${r.name}: 档位非法`);
  assert(r.sex === 'male' || r.sex === 'female', `${r.name}: sex 非法`);
  assert(r.source, `${r.name}: 缺 source`);
  ['g41', 'p42', 'dm43', 'th44', 'c61', 'c62', 'c63'].forEach(k => assert(k in r.parts, `${r.name}: 缺 part ${k}`));
  assert(!seen.has(r.pillars), `${r.name}: 与 ${seen.get(r.pillars)} 四柱重复`);
  seen.set(r.pillars, r.name);
  assert.strictEqual(r.dayMaster, p[2][0], `${r.name}: dayMaster 与日干不符`);
});
assert.strictEqual(rows.length, 474, '样本数应为 474');

// 2) 引擎复算一致（final / veto / 格局 / 分项）
rows.forEach(r => {
  const res = eng.computeAll({
    dateTime: '2000-01-01T12:00', timeType: 'civil', longitude: 120,
    sex: r.sex, chartOverride: parsePillars(r.pillars), parentBranches: [], errorMinutes: 30,
  });
  // R12 相神榜只收当前有效支持，外格为空；扶抑候选不得把日干/日支同字自根或日柱透干混入
  const diag = res.yonghen_diagnosis;
  if (diag) {
    const rank = diag.geju_quality_rank || [];
    if (res.geju_detail && res.geju_detail.special_ge_info) {
      assert.strictEqual(rank.length, 0, `${r.name}: 外格不应有正格 R12 相神质量榜`);
    } else {
      rank.forEach(g => assert((g.records || []).some(x => (x.qualified_support || []).includes('geju')), `${r.name}: ${g.wuxing} 无当前格局有效支持却进入 R12 榜`));
    }
    (diag.fuyi || []).forEach(x => {
      assert(!(x.visible_pillars || []).includes('day'), `${r.name}: 扶抑候选 ${x.stem} 透干柱位不得包含日柱`);
      if (x.stem === res.chart.day.gan && !x.visible) {
        assert((x.root_evidence || []).some(e => e.pillar !== 'day'), `${r.name}: 扶抑候选 ${x.stem} 不得只靠日支自根生成`);
      }
    });
    // 第44轮：藏支非调候记录不得计天干克神威胁；受损分档须与 damage_points 半档累加值一致；有合减冲须有依据
    [...(diag.geju_xiang || []), ...(diag.tiaohou_records || []), ...(diag.fuyi || [])].forEach(x => {
      // 第50轮：只保留根气证据里的异阴阳×0.80，不再另设×0.90；同档微调直接读取已折减根气值
      const root = Number(x.root) || 0;
      let threshold = null;
      if (root >= 0.60) threshold = 0.60;
      else if (root >= 0.40) threshold = 0.40;
      else if (root >= 0.30) threshold = 0.30;
      else if (root > 0) threshold = 0;
      const expBonus = threshold === null ? 0 : Math.max(0, Math.min(1, root) - threshold);
      const rsb = Number(x.root_strength_bonus);
      assert.ok(rsb >= 0 && rsb <= 0.4001, `${r.name}: ${x.stem} root_strength_bonus 应落在0–0.40（实际${rsb}）`);
      assert.ok(Math.abs(rsb - expBonus) < 1e-3, `${r.name}: ${x.stem} root_strength_bonus 与已折减根气值不一致（${rsb} vs ${expBonus}）`);
      assert.strictEqual(x.root_polarity_factor, undefined, `${r.name}: ${x.stem} 不应再带额外×0.90的 root_polarity_factor`);
      const d = x.damage || {};
      assert.ok([0, 0.5, 1, 1.5].includes(d.damage_points), `${r.name}: ${x.stem} damage_points 非半档值 ${d.damage_points}`);
      const expLvl = d.damage_points >= 1.5 ? 'strong' : d.damage_points >= 1 ? 'moderate' : d.damage_points >= 0.5 ? 'light' : 'none';
      assert.strictEqual(d.damage_level, expLvl, `${r.name}: ${x.stem} damage_level 与 damage_points 不一致`);
      if (!x.absent && !x.visible && x.role !== 'tiaohou') {
        assert.strictEqual(d.controller_threat, false, `${r.name}: 藏支候选 ${x.stem} 不得计天干忌神克`);
      }
      if (d.root_clash_mitigated) {
        assert.strictEqual(d.root_clashed, true, `${r.name}: 未逢冲却标记冲减半`);
        assert.strictEqual(d.smashed, false, `${r.name}: 相神根支俱冲固定1.0，不应标记普通根冲减半`);
        assert.ok(d.root_clash_mitigation && d.root_clash_mitigation.length, `${r.name}: 冲减半缺少合局说明`);
      }
      if (d.smashed) assert.ok(!(d.flags || []).some(z => z.indexOf('减半') >= 0), `${r.name}: 根支俱冲旗标不得混入减半`);
    });
  }
  const comp = Math.round((res.scores.final_low + res.scores.final_high) / 2 * 10) / 10;
  assert.strictEqual(comp, r.final, `${r.name}: final 与引擎复算不一致（${r.final} vs ${comp}）`);
  assert.strictEqual(res.veto.overall, r.veto, `${r.name}: veto 与引擎复算不一致`);
  assert.strictEqual(res.bazi_core.main_ge_name, r.ge, `${r.name}: 格局与引擎复算不一致`);
  assert.strictEqual(res.bazi_core.geju_status, r.geStatus, `${r.name}: 格局状态与引擎复算不一致`);
  const cp = res.scores.core_parts, sp = res.scores.supplement_parts;
  const expect = { g41: cp['4.1'], p42: cp['4.2'], dm43: cp['4.3'], th44: cp['4.4'], c61: sp['6.1'], c62: sp['6.2'], c63: sp['6.3'] };
  Object.keys(expect).forEach(k => assert(Math.abs((r.parts[k] ?? 0) - (expect[k] ?? 0)) <= 0.05, `${r.name}: part ${k} 与引擎复算不一致`));
});

// 3) 背离词典覆盖：假低 = T1/T2 final<56；假高 = T3 final>64，词典不得走通用兜底
const src = fs.readFileSync(path.join(root, 'gen_report.js'), 'utf8');
const keysOf = block => [...block.matchAll(/^\s*'([^']+)'\s*:/gm)].map(m => m[1]);
const lowKeys = new Set(keysOf(src.match(/const reasonLow = \{([\s\S]*?)\n\};/)[1]));
const highKeys = new Set(keysOf(src.match(/const reasonHigh = \{([\s\S]*?)\n\};/)[1]));
const falseLow = rows.filter(r => [1, 2].includes(r.tier) && r.final < 56).map(r => r.name);
const falseHigh = rows.filter(r => r.tier === 3 && r.final > 64).map(r => r.name);
falseLow.forEach(n => assert(lowKeys.has(n), `假低缺归因词典条目：${n}`));
falseHigh.forEach(n => assert(highKeys.has(n), `假高缺归因词典条目：${n}`));
// 反向：词典不得残留已不在假低/假高名单里的孤儿键（第 90 轮清理 12 条历史残留并加护栏）
const orphanLow = [...lowKeys].filter(n => !falseLow.includes(n));
const orphanHigh = [...highKeys].filter(n => !falseHigh.includes(n));
assert.deepStrictEqual(orphanLow, [], '假低归因词典存在孤儿键：' + orphanLow.join('、'));
assert.deepStrictEqual(orphanHigh, [], '假高归因词典存在孤儿键：' + orphanHigh.join('、'));

// 4) 报告已生成且覆盖全部样本名
const md = fs.readFileSync(path.join(root, '名人八字评分对照.md'), 'utf8');
rows.forEach(r => assert(md.includes(`| ${r.name} |`), `报告缺样本行：${r.name}`));
assert(md.includes(`样本共 **${rows.length} 例**`), '报告样本数与回归集不一致');

console.log(`regression consistency passed: ${rows.length} 例 / 假低 ${falseLow.length} / 假高 ${falseHigh.length}`);
// 5) 干支规则校验：全部样本须符合 阴阳相配 / 五虎遁（月干随年干）/ 五鼠遁（时干随日干，子时兼容晚子时）
//    例外仅限「古籍原刻如此或原书待核」的白名单（第 87 轮逐条核对一手古籍页面后登记，不得新增）
const RULE_EXEMPT = {
  '哈同': '千里命稿原刻传抄待核（乙酉年庚午月不合五虎遁）',
  '传胪·己卯辰': '滴天髓·出身（清得尽）例1 传本即“戊辰 乙卯 己卯 丙辰”（己日辰时五鼠遁应为戊辰）',
  '从杀·寅寅': '滴天髓·假从例4 原刻即“丁卯 丙寅 辛亥 庚寅”（丁年寅月五虎遁应为壬寅）',
  '张都统·辰辰': '子平真诠·论建禄月劫 原刻即“甲子 丙子 癸丑 壬辰”（癸日辰时五鼠遁应为丙辰）',
  '高和尚·卯卯': '神峰通考·喜忌篇 原刻即“丙辰 甲午 乙未 丁卯”（乙日卯时五鼠遁应为己卯）',
  '罗御史·子子': '神峰通考·子遥巳格 原刻即“庚申 甲戌 甲子 甲子”（庚年戌月五虎遁应为丙戌）',
  '化木构成·卯卯': '千里命稿·外格篇化气格 原刻即“乙卯 丁卯 壬午 癸卯”（乙年卯月五虎遁应为己卯）',
  '合煞无功·午午': '子平真诠·论阳刃 原刻即“甲申 乙卯 甲寅 庚午”（甲年卯月五虎遁应为丁卯）'
};
const { CASES } = require(path.join(root, 'famous_bazi_check.js'));
const GAN_S = '甲乙丙丁戊己庚辛壬癸', ZHI_S = '子丑寅卯辰巳午未申酉戌亥';
function ruleError(pillars) {
  const a = pillars.trim().split(/\s+/), p = {};
  ['year', 'month', 'day', 'hour'].forEach((n, i) => { p[n] = { gan: a[i][0], zhi: a[i][1] }; });
  for (const k of ['year', 'month', 'day', 'hour']) {
    if (GAN_S.indexOf(p[k].gan) % 2 !== ZHI_S.indexOf(p[k].zhi) % 2) return `${k} 阴阳不配`;
  }
  const eM = ((GAN_S.indexOf(p.year.gan) % 5) * 2 + 2 + (ZHI_S.indexOf(p.month.zhi) - 2 + 12) % 12) % 10;
  if (GAN_S.indexOf(p.month.gan) !== eM) return `月干应为 ${GAN_S[eM]}${p.month.zhi}`;
  const eH = ((GAN_S.indexOf(p.day.gan) % 5) * 2 + ZHI_S.indexOf(p.hour.zhi)) % 10;
  const lateOk = ZHI_S.indexOf(p.hour.zhi) === 0 && GAN_S.indexOf(p.hour.gan) === ((((GAN_S.indexOf(p.day.gan) + 1) % 10) % 5) * 2) % 10;
  if (GAN_S.indexOf(p.hour.gan) !== eH && !lateOk) return `时干应为 ${GAN_S[eH]}${p.hour.zhi}`;
  return null;
}
const nonExempt = [], exemptHit = new Set();
rows.forEach(r => {
  const err = ruleError(r.pillars);
  if (!err) return;
  if (RULE_EXEMPT[r.name]) { exemptHit.add(r.name); return; }
  nonExempt.push(`${r.name}: ${r.pillars} → ${err}`);
});
assert.deepStrictEqual(nonExempt, [], '存在未登记的干支规则异常样本（疑录文错字）：\n' + nonExempt.join('\n'));
const staleExempt = Object.keys(RULE_EXEMPT).filter(n => !exemptHit.has(n));
assert.deepStrictEqual(staleExempt, [], '白名单中已不存在的样本应移除：' + staleExempt.join('、'));
console.log(`干支规则校验通过：${rows.length - exemptHit.size} 例合规，${exemptHit.size} 例白名单（7 古籍原刻 + 1 待核）`);
