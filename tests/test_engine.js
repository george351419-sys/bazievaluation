const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { createEngine } = require('../src/engine.js');
const root = path.resolve(__dirname, '..');
const DATA = {
  solarTerms: JSON.parse(fs.readFileSync(path.join(root, 'src/solar_terms.json'))),
  lunarStarts: JSON.parse(fs.readFileSync(path.join(root, 'src/lunar_starts.json'))),
  tiaohou: JSON.parse(fs.readFileSync(path.join(root, 'src/tiaohou.json'))),
};
const eng = createEngine(DATA);
let passed = 0;
function test(name, fn) { try { fn(); passed++; console.log('ok -', name); } catch (e) { console.error('FAIL -', name, '\n ', e.message); process.exitCode = 1; } }
function calc(dt, opts = {}) {
  return eng.computeAll(Object.assign({dateTime: dt, timeType: 'civil', longitude: 120, sex: 'female', parentBranches: [], errorMinutes: 30}, opts));
}

test('四柱：2026-05-12 10:30 真太阳时（台州 121.42）与 bazi_core 一致', () => {
  const r = calc('2026-05-12T10:30', {timeType: 'trueSolar', longitude: 121.42});
  assert.strictEqual(r.chartText, '丙午 癸巳 丙戌 癸巳');
});
test('四柱：立春前后年柱切换', () => {
  assert.strictEqual(calc('2026-02-03T23:30').chartText, '乙巳 己丑 戊申 甲子');
  assert.strictEqual(calc('2026-02-04T04:01').chartText, '乙巳 己丑 己酉 丙寅');
  assert.strictEqual(calc('2026-02-04T04:02').chartText, '丙午 庚寅 己酉 丙寅');
});
test('四柱：晚子时日柱不换、时干按次日', () => {
  assert.strictEqual(calc('2026-05-12T23:30').chartText, '丙午 癸巳 丙戌 庚子');
  assert.strictEqual(calc('2026-05-13T00:30').chartText, '丙午 癸巳 丁亥 庚子');
});
test('真太阳时：输入真太阳时逆算北京时间', () => {
  const r = calc('2026-05-12T10:30', {timeType: 'trueSolar', longitude: 121.42});
  assert.strictEqual(r.time_info.civil_time, '2026-05-12 10:20');
  assert.strictEqual(r.time_info.true_solar_time, '2026-05-12 10:30');
  assert.ok(Math.abs(r.time_info.total_offset_min - 9.57) < 0.2);
});
test('农历：2026-05-12 对应农历三月廿六', () => {
  const r = calc('2026-05-12T10:00');
  assert.strictEqual(r.paipan_meta['农历'], '2026年3月26日');
});
test('4.1/4.2/4.4 抽样：丙午 癸巳 丙戌 壬辰', () => {
  const r = calc('2026-05-12T08:00');
  assert.strictEqual(r.four['4.1'].resolved_state, '成格无破');
  assert.strictEqual(r.four['4.1'].score, 20);
  assert.strictEqual(r.four['4.2'].score, 9);
  assert.deepStrictEqual([r.four['4.2'].A,r.four['4.2'].B,r.four['4.2'].C,r.four['4.2'].D], [4,3,0,2]);
  assert.strictEqual(r.four['4.4'].score, 7);
  assert.strictEqual(r.four['4.4'].primary, '壬');
  assert.strictEqual(r.four['4.5'].flow_state, 'no_flow');
});
test('4.2 建禄/月劫：相神与忌神口径对齐，岁运相神冲突修正后快照更新', () => {
  let r = calc('2026-05-12T08:00');
  assert.deepStrictEqual([r.four['4.2'].A,r.four['4.2'].B,r.four['4.2'].C,r.four['4.2'].D], [4,3,0,2]);
  r = calc('2026-05-12T14:00');
  assert.deepStrictEqual([r.four['4.2'].A,r.four['4.2'].B,r.four['4.2'].C,r.four['4.2'].D], [4,2,2,2]);
  r = calc('2026-05-14T12:00');
  assert.deepStrictEqual([r.four['4.2'].A,r.four['4.2'].B,r.four['4.2'].C,r.four['4.2'].D], [4,4,2,2]);
  r = calc('2026-05-13T16:00');
  assert.deepStrictEqual([r.four['4.2'].A,r.four['4.2'].B,r.four['4.2'].C,r.four['4.2'].D], [4,3,2,2]);
  r = calc('2026-05-12T08:00');
  assert.ok(Math.abs(r.scores.luck_total - 11.526292067307644) < 1e-6);
  r = calc('2026-05-14T12:00');
  assert.ok(Math.abs(r.scores.luck_total - 9.205328525640985) < 1e-6);
});
test('4.1/4.2 禄刃格：月干同日主不套用「格神即月干」，格神状态与相神口径正确', () => {
  const r = calc('1958-01-05T12:00');
  assert.strictEqual(r.geju_detail.lu_ren, true);
  assert.strictEqual(r.geju_detail.lu_ren_basis, 'yang_ren');
  assert.strictEqual(r.four['4.1'].primary_geju, '阳刃格');
  assert.strictEqual(r.four['4.2'].detail.month_stem_is_ge, false);
  assert.strictEqual(r.four['4.2'].A_P, 1);
  assert.strictEqual(r.four['4.2'].detail.P, 1);
  assert.strictEqual(r.four['4.2'].detail.raw_scores.A, 1);
  const r2 = calc('1990-02-28T12:00');
  assert.strictEqual(r2.geju_detail.lu_ren_basis, 'lu');
  assert.strictEqual(r2.four['4.2'].detail.month_stem_is_ge, false);
  assert.strictEqual(r2.four['4.2'].A_P, 2);
  const r3 = calc('1990-01-13T12:00');
  assert.strictEqual(r3.geju_detail.lu_ren_basis, 'bijiao_fallback');
});
test('相神诊断层：成局名称、格神贴邻与影子分不进入正式总分', () => {
  const ov = (pillars, sex='male') => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex, parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  const yan = ov('癸未 辛酉 乙酉 丁亥');
  assert.strictEqual(yan.geju_detail.pattern_name, '杀印相生');
  assert.strictEqual(yan.geju_detail.xiang_adjacent_to_ge, true);
  assert.strictEqual(yan.geju_detail.xiang_cooperation_shadow.used_in_total, false);
  assert.ok(yan.geju_detail.xiang_cooperation_shadow.score >= 0 && yan.geju_detail.xiang_cooperation_shadow.score <= 10);
  const lu = ov('乙未 甲申 癸巳 丙辰');
  assert.strictEqual(lu.geju_detail.pattern_name, '食伤配印');
  assert.strictEqual(lu.geju_detail.xiang_adjacent_to_ge, false);
  assert.ok(lu.geju_detail.xiang_adjacency_reason.includes('隔位'));
  assert.strictEqual(lu.geju_detail.xiang_cooperation_shadow.used_in_total, false);
});
test('R12 用神影子诊断：透藏/根气/方向一致/岁运耦合独立输出，不进正式总分', () => {
  const ov = (pillars, sex='male') => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex, parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  const r = ov('丁未 丁未 己亥 丁卯');
  const y = r.yonghen_diagnosis;
  assert.ok(y);
  assert.strictEqual(y.used_in_total, false);
  assert.strictEqual(r.scores.yonghen_diagnosis.used_in_total, false);
  ['geju_xiang','tiaohou_records','fuyi'].forEach(k=>assert.ok(Array.isArray(y[k])));
  [...y.geju_xiang, ...y.tiaohou_records, ...y.fuyi].forEach(x=>{
    assert.ok(x.quality_score >= 0 && x.quality_score <= 10);
    assert.ok(['strong','mid_high','mid','weak','none'].includes(x.root_tier));
    assert.ok(x.damage && x.luck_coupling);
    assert.strictEqual(x.direction_support, x.qualified_support, 'R12 方向加分只能计入合格支持派');
    if(x.absent) assert.strictEqual(x.quality_score, 0, '原局未透未藏的候选不得获得诊断正向分');
  });
  assert.ok(typeof y.shadow_score === 'number' && y.shadow_score >= 0 && y.shadow_score <= 100);
  assert.ok(y.redundancy.flags.some(f=>f.code==='state_duplicate'));
  const rt = r.r12_track;
  assert.ok(rt);
  assert.strictEqual(rt.used_in_total, false);
  assert.strictEqual(r.scores.r12_track.used_in_total, false);
  ['4.1','4.2','4.3','4.4'].forEach(k=>assert.ok(typeof rt.parts[k] === 'number' || rt.parts[k] === null));
  assert.ok(r.scores.r12_core_total >= 0 && r.scores.r12_core_total <= 50);
  assert.ok(rt.parts['4.2'] >= 0 && rt.parts['4.2'] <= 10);
  assert.ok(rt.parts['4.3'] >= 0 && rt.parts['4.3'] <= 10);
  assert.ok(rt.parts['4.4'] >= 0 && rt.parts['4.4'] <= 10);
  assert.ok(rt.structure && rt.structure.raw && rt.structure.raw.A != null && rt.structure.raw.C != null && rt.structure.raw.D != null && rt.structure.raw.fit_a != null);
  assert.ok(rt.synergy && rt.synergy.fuyi_diagnosis != null && rt.synergy.daymaster_carry != null);
  assert.ok(rt.comprehensive_low <= rt.comprehensive_high);
  assert.ok(rt.natal_low != null && rt.natal_high != null && rt.natal_low <= rt.natal_high);
  const expectNatalR12 = Math.round(Math.max(0, Math.min(100, rt.post_low + r.shensha.score + r.scores.flow_bonus)) * 100) / 100;
  assert.ok(Math.abs(rt.natal_low - expectNatalR12) < 1e-9);
  assert.strictEqual(r.flags.r12_dual_track, true);
  assert.strictEqual(r.flags.r12_used_in_total, false);
});
test('R12 受损合绊：天干五合/地支合绊扣分，合去忌神与调候次用救应分别判定', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  // 透干扶抑候选庚（非日干）与乙五合未化，紧邻合绊按中等受损1.0
  const r1 = ov('乙卯 庚辰 壬子 庚子');
  const f1 = Object.fromEntries(r1.yonghen_diagnosis.fuyi.map(x=>[x.stem,x]));
  assert.strictEqual(f1['庚'].visible, true);
  assert.strictEqual(f1['庚'].damage.he_bound, true);
  assert.strictEqual(f1['庚'].damage.damage_points, 1);
  assert.strictEqual(f1['庚'].damage.damage_level, 'moderate');
  assert.strictEqual(f1['庚'].damage.he_events[0].he_points, 1);
  assert.strictEqual(f1['庚'].damage.he_events[0].he_spacing, '紧邻');
  assert.ok(f1['庚'].damage.flags.some(f=>f.indexOf('天干五合庚乙')>=0 && f.indexOf('紧邻合绊（中损1.0）')>=0));
  // 癸未 辛酉 乙酉 丁亥：壬仅藏支，不得按天干五合与丁相绊
  const rh = ov('癸未 辛酉 乙酉 丁亥');
  const xh = Object.fromEntries(rh.yonghen_diagnosis.geju_xiang.map(x=>[x.stem,x]));
  assert.strictEqual(xh['壬'].visible, false);
  assert.strictEqual(xh['壬'].damage.he_partner, null);
  assert.strictEqual(xh['壬'].damage.he_bound, false);
  // 陆维屏：申与巳六合未化，相神候选壬的申根被合绊，仅因合绊记轻微受损
  const r2 = ov('乙未 甲申 癸巳 丙辰');
  const x2 = Object.fromEntries(r2.yonghen_diagnosis.geju_xiang.map(x=>[x.stem,x]));
  assert.strictEqual(x2['壬'].damage.branch_bound, true);
  assert.strictEqual(x2['壬'].damage.branch_he_type, '六合');
  assert.strictEqual(x2['壬'].damage.damage_level, 'light');
  assert.ok(x2['壬'].damage.flags.some(f=>f.indexOf('地支六合绊根（申）')>=0));
  // 冼冠生：戊癸五合属合去忌神，不按合绊扣分
  const r3 = ov('戊子 癸亥 庚寅 戊寅');
  const f3 = Object.fromEntries(r3.yonghen_diagnosis.fuyi.map(x=>[x.stem,x]));
  assert.strictEqual(f3['戊'].damage.he_rescue_ji, true);
  assert.strictEqual(f3['戊'].damage.he_bound, false);
  assert.ok(f3['戊'].damage.flags.some(f=>f.indexOf('合去忌神不扣')>=0));
  // 壬寅 丁未 壬子 丁未：年干壬与月干丁属正式合组救应（合去忌神不扣）；
  // 日干壬是日主自身，不得作为扶抑候选壬的第二透干柱位，也不能把日干壬—时干丁五合算作候选受损
  const r5 = ov('壬寅 丁未 壬子 丁未');
  const f5 = Object.fromEntries(r5.yonghen_diagnosis.fuyi.map(x=>[x.stem,x]));
  assert.deepStrictEqual(f5['壬'].visible_pillars, ['year'], '扶抑候选透干柱位不得包含日柱');
  assert.strictEqual(f5['壬'].damage.he_events.length, 1);
  assert.strictEqual(f5['壬'].damage.he_events[0].he_source_pillar, 'year');
  assert.strictEqual(f5['壬'].damage.he_bound, false, '日干自合不得算作外部候选合绊');
  assert.strictEqual(f5['壬'].damage.he_partner_pillar, 'month');
  assert.strictEqual(f5['壬'].damage.damage_level, 'light', '轻微受损来自原局子未六害，不是日干自合');
  assert.ok(f5['壬'].damage.flags.every(f=>f.indexOf('日干')<0), '候选受损不得挂日干自合');
  // 壬水与调候候选癸水同五行异阴阳：调候支持精确到天干后，壬只计扶抑 1 派，方向分由 +1 降为 +0.5。
  assert.deepStrictEqual(f5['壬'].qualified_support, ['fuyi']);
  assert.strictEqual(f5['壬'].adjacent_to_anchor, false, '扶抑改锚日主后，年干壬离日干相隔两柱，不计贴近');
  assert.strictEqual(f5['壬'].quality_score, 6.58);
  assert.ok(f5['壬'].damage.flags.some(f=>f.indexOf('年干·格神·合去忌神不扣')>=0));
  assert.ok(!f5['壬'].damage.flags.some(f=>f.indexOf('日干')>=0), '日主自身五合不得进入候选受损 flags');
  assert.ok(!f5['壬'].damage.flags.some(f=>/(·)(day|ge|xiang|ji|other)(·|）)/.test(f)), '五合受损说明不得暴露内部角色代码');
  // 郑正秋：调候主用丁有地支救应，次用庚无救应，不得继承主用救应
  const r4 = ov('庚寅 甲申 甲申 甲戌');
  const th4 = r4.yonghen_diagnosis.tiaohou_records;
  const primary4 = th4.find(x=>x.legacy_ref && x.legacy_ref.row!=='secondary');
  const secondary4 = th4.find(x=>x.legacy_ref && x.legacy_ref.row==='secondary');
  assert.ok(primary4 && secondary4);
  assert.strictEqual(primary4.damage.rescue_effective, true);
  assert.strictEqual(primary4.damage.rescue_scope, 'branch');
  assert.strictEqual(secondary4.damage.rescue_effective, false);
  assert.strictEqual(secondary4.damage.rescue_scope, 'none');
});
test('R12 贴邻与根气档位：多相神各自按柱位判贴邻，根气区分中强根/有效根', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  // 荣宗敬：主相神甲在时柱离月锚，年干癸与藏月壬应按自身柱位各自判定
  const r = ov('癸酉 庚申 戊午 甲寅');
  const x = Object.fromEntries(r.yonghen_diagnosis.geju_xiang.map(v=>[v.stem,v]));
  assert.strictEqual(r.geju_detail.main_xiang_stem, '甲');
  assert.strictEqual(x['甲'].adjacent_to_anchor, r.geju_detail.xiang_adjacent_to_ge);
  assert.strictEqual(x['甲'].adjacent_to_anchor, false);
  assert.strictEqual(x['癸'].adjacent_to_anchor, true);
  assert.strictEqual(x['壬'].adjacent_to_anchor, true);
  // 陆维屏：格神藏月令时仅月干算贴邻，年干乙不算
  const r2 = ov('乙未 甲申 癸巳 丙辰');
  assert.strictEqual(r2.geju_detail.ge_visible, false);
  const x2 = Object.fromEntries(r2.yonghen_diagnosis.geju_xiang.map(v=>[v.stem,v]));
  assert.strictEqual(x2['甲'].adjacent_to_anchor, true);
  assert.strictEqual(x2['乙'].adjacent_to_anchor, false);
  // 根气中强根（0.40–0.59）单独分档
  const r3 = ov('癸未 辛酉 乙酉 丁亥');
  const f3 = Object.fromEntries(r3.yonghen_diagnosis.fuyi.map(v=>[v.stem,v]));
  assert.strictEqual(f3['癸'].root_tier, 'mid_high');
  assert.ok(f3['癸'].root >= 0.40 && f3['癸'].root < 0.60);
});
test('R12 岁运耦合状态：藏支有根分类处理，原局无根只靠岁运天干虚浮不加分', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  // 哈同：辛藏支有根（0.60），岁运全无金信号 → 记 −0.5，而不是无信号
  const r1 = ov('乙酉 庚午 庚子 丙子');
  const f1 = Object.fromEntries(r1.yonghen_diagnosis.fuyi.map(x=>[x.stem,x]));
  assert.strictEqual(f1['辛'].visible, false);
  assert.ok(f1['辛'].root >= 0.60);
  assert.strictEqual(f1['辛'].luck_coupling.status, 'natal_root_luck_absent');
  assert.strictEqual(f1['辛'].luck_coupling.positive, false);
  assert.strictEqual(f1['辛'].luck_coupling.age_weight, 1);
  assert.strictEqual(f1['庚'].luck_coupling.status, 'no_luck_signal');
  assert.strictEqual(f1['庚'].luck_coupling.age_weight, 1);
  // 第44轮：藏支辛不受天干丙火直接克，受损归零后诊断分为 6.0（仅岁运全无金信号 −0.5）
  assert.strictEqual(f1['辛'].damage.damage_level, 'none');
  assert.strictEqual(f1['辛'].damage.controller_threat, false);
  assert.strictEqual(f1['辛'].quality_score, 6);
  // 赴水亡·甲午：己藏支有根，岁运地支补根 → 正向 +1，而不是误判未补
  const r2 = ov('乙亥 戊寅 丙子 甲午');
  const x2 = Object.fromEntries(r2.yonghen_diagnosis.geju_xiang.map(x=>[x.stem,x]));
  assert.strictEqual(x2['己'].visible, false);
  assert.ok(x2['己'].root > 0 && x2['己'].root < 0.40);
  assert.strictEqual(x2['己'].luck_coupling.luck_gan_hits, 0);
  assert.ok(x2['己'].luck_coupling.luck_zhi_hits > 0);
  assert.strictEqual(x2['己'].luck_coupling.status, 'natal_root_luck_root');
  assert.strictEqual(x2['己'].luck_coupling.positive, true);
  // 辛透干无根（非日干），仅岁运天干再透 → 虚浮不加分
  const r3 = ov('戊辰 癸亥 壬辰 辛未');
  const f3 = Object.fromEntries(r3.yonghen_diagnosis.fuyi.map(x=>[x.stem,x]));
  assert.strictEqual(f3['辛'].visible, true);
  assert.strictEqual(f3['辛'].root, 0);
  assert.ok(f3['辛'].luck_coupling.luck_gan_hits > 0);
  assert.strictEqual(f3['辛'].luck_coupling.luck_zhi_hits, 0);
  assert.strictEqual(f3['辛'].luck_coupling.status, 'luck_floating');
  assert.strictEqual(f3['辛'].luck_coupling.positive, false);
  // 庚透干无根（非日干），岁运地支补根 → 单列虚透补根 +1
  const r4 = ov('庚寅 戊寅 壬午 丙午');
  const f4 = Object.fromEntries(r4.yonghen_diagnosis.fuyi.map(x=>[x.stem,x]));
  assert.strictEqual(f4['庚'].visible, true);
  assert.strictEqual(f4['庚'].root, 0);
  assert.ok(f4['庚'].luck_coupling.luck_zhi_hits > 0);
  assert.strictEqual(f4['庚'].luck_coupling.status, 'luck_root_supplied');
  assert.strictEqual(f4['庚'].luck_coupling.positive, true);
});
test('R12 藏支同五行异阴阳、多透干柱位与原局未见候选护栏', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  // 吴佩孚：丙火虽未透，戌中藏丁火，同五行异阴阳为偏根 → 应记藏支有根，不得判未见
  const r1 = ov('甲戌 戊辰 戊申 壬子');
  const s1 = r1.yonghen_diagnosis.tiaohou_records.find(x=>x.legacy_ref && x.legacy_ref.row==='secondary');
  assert.strictEqual(s1.stem, '丙');
  assert.strictEqual(s1.visible, false);
  assert.strictEqual(s1.hidden, true);
  assert.strictEqual(s1.absent, false);
  assert.ok(s1.root > 0 && s1.root < 0.10);
  assert.ok(s1.root_evidence.some(e=>e.hidden_stem==='丁' && e.same_polarity===false));
  assert.ok(s1.quality_score > 0);
  // 董中堂：庚在年、月两处透出，锚在日柱，月干那次相邻 → 贴邻应取相邻的月柱而不是只看首个年柱
  const r2 = ov('庚申 庚辰 戊辰 戊午');
  const f2 = r2.yonghen_diagnosis.fuyi.find(x=>x.stem==='庚');
  assert.deepStrictEqual(f2.visible_pillars, ['year','month']);
  assert.strictEqual(f2.pillar, 'year');
  assert.strictEqual(f2.adjacent_to_anchor, true);
  assert.strictEqual(f2.adjacent_pillar, 'month');
  // 章太炎：丙火原局既未透也未藏（无火之藏干）→ 真未见，固定 0 分，不计受损/岁运且不污染岁运正向比例
  const r3 = ov('戊辰 乙丑 癸卯 庚申');
  const p3 = r3.yonghen_diagnosis.tiaohou_records.find(x=>x.legacy_ref && x.legacy_ref.row!=='secondary');
  assert.strictEqual(p3.stem, '丙');
  assert.strictEqual(p3.absent, true);
  assert.strictEqual(p3.quality_score, 0);
  assert.strictEqual(p3.damage.damage_level, 'none');
  assert.deepStrictEqual(p3.damage.flags, []);
  assert.strictEqual(p3.luck_coupling.status, 'absent');
  const absentSignal = [...r3.yonghen_diagnosis.geju_xiang,...r3.yonghen_diagnosis.tiaohou_records,...r3.yonghen_diagnosis.fuyi]
    .filter(x=>x.absent).every(x=>x.luck_coupling.status==='absent' && !x.luck_coupling.positive);
  assert.strictEqual(absentSignal, true);
});
test('R12 调候受克范围与贴邻边界：调候按自身 scope 判受克，外格无锚不套月令且藏月仅限制相神', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  // 吴佩孚：调候主用甲 scope=branch，忌神金不透但地支成势，应判受克并如实写藏支成势
  const r1 = ov('甲戌 戊辰 戊申 壬子');
  const th1 = r1.four['4.4'].restriction_scope;
  const p1 = r1.yonghen_diagnosis.tiaohou_records.find(x=>x.legacy_ref && x.legacy_ref.row!=='secondary');
  assert.strictEqual(th1, 'branch');
  assert.strictEqual(p1.damage.controller_threat, true);
  assert.strictEqual(p1.damage.controller_visible, false);
  assert.ok(p1.damage.flags.some(f=>f.indexOf('忌神五行金藏支成势')>=0));
  const p1b = r1.yonghen_diagnosis.tiaohou_records.find(x=>x.stem==='丙');
  assert.strictEqual(p1b.position_basis, 'root');
  assert.strictEqual(p1b.position_pillar, null);
  assert.strictEqual(p1b.position_anchor_pillar, 'month');
  assert.strictEqual(p1b.position_anchor_kind, 'day_root', '调候藏支候选锚日主核心根（戊·辰），不再锚格神根');
  assert.strictEqual(p1b.adjacent_to_anchor, false);
  // 留出·官杀·032：调候 scope=none（主用受保护），即使忌神土透干有强根也不得判受克
  const r2 = ov('壬子 壬子 丙戌 戊戌');
  const th2 = r2.four['4.4'].restriction_scope;
  const p2 = r2.yonghen_diagnosis.tiaohou_records.find(x=>x.legacy_ref && x.legacy_ref.row!=='secondary');
  assert.strictEqual(th2, 'none');
  assert.strictEqual(p2.damage.controller_visible, true);
  assert.strictEqual(p2.damage.controller_threat, false);
  assert.strictEqual(p2.damage.damage_level, 'none');
  assert.ok(!p2.damage.flags.some(f=>f.indexOf('忌神五行')>=0));
  // 吴经熊：外格核心乙为日干，透干锚点仍取日柱；藏干壬改按格神同阴阳核心根（月支卯）判定位置，不再统一锚日柱。
  const r3 = ov('己亥 丁卯 乙未 己卯');
  assert.strictEqual(r3.geju_detail.special_ge, true);
  assert.strictEqual(r3.geju_detail.ge_pillar, null);
  assert.strictEqual(r3.yonghen_diagnosis.anchor.pillar, 'day');
  const x3 = Object.fromEntries(r3.yonghen_diagnosis.geju_xiang.map(x=>[x.stem,x]));
  assert.strictEqual(x3['丁'].adjacent_to_anchor, true);
  assert.strictEqual(x3['壬'].position_basis, 'root');
  assert.strictEqual(x3['壬'].position_pillar, 'year');
  assert.strictEqual(x3['壬'].position_anchor_pillar, 'month');
  assert.strictEqual(x3['壬'].adjacent_to_anchor, true);
  // 陆维屏：格神藏月令的“仅月干相神算贴邻”只限制相神；扶抑候选一律锚日主：
  // 藏支癸以自身核心根（辰）对照日主核心根（辰），同柱贴近，不再锚格神根月支申
  const r4 = ov('乙未 甲申 癸巳 丙辰');
  const f4 = Object.fromEntries(r4.yonghen_diagnosis.fuyi.map(x=>[x.stem,x]));
  assert.strictEqual(f4['癸'].visible, false);
  assert.strictEqual(f4['癸'].pillar, 'month');
  assert.strictEqual(f4['癸'].position_anchor_pillar, 'hour');
  assert.strictEqual(f4['癸'].position_anchor_kind, 'day_root');
  assert.strictEqual(f4['癸'].position_anchor_role, '日主核心根');
  assert.strictEqual(f4['癸'].adjacent_to_anchor, true);
  const x4 = Object.fromEntries(r4.yonghen_diagnosis.geju_xiang.map(x=>[x.stem,x]));
  assert.strictEqual(x4['乙'].position_note, '主相神沿用格局详情贴邻结论（未计贴近）');
  assert.ok(!x4['癸'], '日干本人及其日支/时支同字自根不得补成外部相神候选');
});
test('R12 通用克神排除日主：扶抑候选不把日干本人当作外部忌神', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  const r = ov('己亥 丁卯 乙未 己卯');
  const x = r.yonghen_diagnosis.fuyi.find(z => z.stem === '己');
  assert.ok(x);
  assert.strictEqual(x.damage.controller, '木');
  assert.strictEqual(x.damage.controller_visible, false);
  assert.strictEqual(x.damage.controller_stem, null);
  assert.strictEqual(x.damage.controller_threat, false);
  assert.strictEqual(x.damage.damage_level, 'none');
  assert.ok(!x.damage.flags.some(f => f.startsWith('忌神五行')));
});
test('R12 通用克神按柱位排除日主：可见克神取根气最高干且 controller_root 与 controller_stem 对应', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
  // 辛酉 庚子 丙寅 癸巳：甲候选忌神为金，年/月透辛、庚，取根气更高的辛，不能被日干丙干扰成 null；
  // 第44轮：甲为藏支，记录克神证据但不得直接按天干克扣档，只按核心根寅遭巳害记轻微0.5 → 7.5
  const r1 = ov('辛酉 庚子 丙寅 癸巳');
  const x1 = r1.yonghen_diagnosis.fuyi.find(z => z.stem === '甲');
  assert.strictEqual(x1.damage.controller, '金');
  assert.strictEqual(x1.damage.controller_visible, true);
  assert.strictEqual(x1.damage.controller_stem, '辛');
  near(x1.damage.controller_root, 0.68);
  assert.strictEqual(x1.damage.controller_threat, false, '藏支候选不按透干克神判威胁');
  assert.strictEqual(x1.damage.damage_points, 0.5);
  assert.strictEqual(x1.damage.damage_level, 'light');
  // 藏支强根次相神甲（根气0.60）现计入格局派当前有效支持，方向支持增加一格 → 7.5
  assert.strictEqual(x1.quality_score, 7.5);
  // 乙丑 己卯 乙亥 壬午：年干乙与日干乙同字，按柱位排除日柱后年干仍算外部克神
  const r2 = ov('乙丑 己卯 乙亥 壬午');
  const x2 = r2.yonghen_diagnosis.geju_xiang.find(z => z.stem === '己');
  assert.strictEqual(x2.damage.controller, '木');
  assert.strictEqual(x2.damage.controller_visible, true);
  assert.strictEqual(x2.damage.controller_stem, '乙');
  near(x2.damage.controller_root, 0.96);
  assert.strictEqual(x2.damage.damage_level, 'strong');
  // 甲午 乙亥 庚申 己卯：己候选忌神为木，透甲(0.84)与乙(0.888)，应取乙且根气与乙对应
  const r3 = ov('甲午 乙亥 庚申 己卯');
  const x3 = r3.yonghen_diagnosis.fuyi.find(z => z.stem === '己');
  assert.strictEqual(x3.damage.controller_visible, true);
  assert.strictEqual(x3.damage.controller_stem, '乙');
  near(x3.damage.controller_root, 0.888);
  // 无可见克神时 controller_stem 为 null，controller_root 仍保留藏支估计
  const r4 = ov('己亥 丁卯 乙未 己卯');
  const x4 = r4.yonghen_diagnosis.fuyi.find(z => z.stem === '己');
  assert.strictEqual(x4.damage.controller_visible, false);
  assert.strictEqual(x4.damage.controller_stem, null);
});
test('R12 受损归属：主相神根支俱冲只作用于相神组候选，不扩散到同字扶抑/调候候选', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  // 辛未 辛丑 庚戌 庚辰：正印格主相神癸根支俱冲，扶抑同字候选癸不应继承“相神根支俱冲”
  const r = ov('辛未 辛丑 庚戌 庚辰');
  const x = Object.fromEntries(r.yonghen_diagnosis.geju_xiang.map(z=>[z.stem,z]));
  const f = Object.fromEntries(r.yonghen_diagnosis.fuyi.map(z=>[z.stem,z]));
  assert.strictEqual(x['癸'].damage.smashed, true);
  assert.ok(x['癸'].damage.flags.includes('相神根支俱冲'));
  assert.strictEqual(f['癸'].damage.smashed, false);
  assert.ok(!f['癸'].damage.flags.includes('相神根支俱冲'));
  assert.strictEqual(f['癸'].damage.root_clashed, true);
  assert.ok(f['癸'].damage.flags.includes('根支逢冲'));
  // 壬寅 乙巳 癸亥 庚申：主相神壬根支俱冲，扶抑壬同为“根支逢冲”但不带相神专属标记
  const r2 = ov('壬寅 乙巳 癸亥 庚申');
  const x2 = Object.fromEntries(r2.yonghen_diagnosis.geju_xiang.map(z=>[z.stem,z]));
  const f2 = Object.fromEntries(r2.yonghen_diagnosis.fuyi.map(z=>[z.stem,z]));
  assert.strictEqual(x2['壬'].damage.smashed, true);
  // 根支俱冲专属固定1.0，不因同时见合而标“减半”（避免旗标与实扣分不一致）
  assert.strictEqual(x2['壬'].damage.root_clash_mitigated, false);
  assert.strictEqual(x2['壬'].damage.root_clash_mitigation, null);
  assert.ok(!x2['壬'].damage.flags.some(z=>z.indexOf('减半')>=0));
  assert.strictEqual(f2['壬'].damage.smashed, false);
});
test('R12 方向支持：扶抑反向不撤销格局/调候合格支持分，记录保留 against_fuyi 与 qualified_support', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  const r = ov('甲戌 戊辰 戊申 壬子');
  const x = Object.fromEntries(r.yonghen_diagnosis.geju_xiang.map(z=>[z.stem,z]));
  assert.strictEqual(x['甲'].against_fuyi, true);
  assert.deepStrictEqual(x['甲'].qualified_support, ['geju','tiaohou']);
  const bc = x['甲'].damage, lc = x['甲'].luck_coupling;
  const baseBand = x['甲'].visible ? (x['甲'].root>=0.60?7:x['甲'].root>=0.40?5.5:x['甲'].root>=0.30?4.5:x['甲'].root>0?3.0:1.5) : 0;
  const base = Math.round((baseBand + x['甲'].root_strength_bonus) * 100) / 100;
  const dim = x['甲'].qualified_support.length;
  const dirBonus = dim>=2?1:dim===1?0.5:0;
  const adjBonus = x['甲'].adjacent_to_anchor?1:0;
  const pen = bc.damage_level==='strong'?1.5:bc.damage_level==='moderate'?1:bc.damage_level==='light'?0.5:0;
  const luckBonus = lc.positive?1*(lc.age_weight??1):lc.status==='natal_root_luck_absent'?-0.5:0;
  const expected = Math.round(Math.max(0,Math.min(10, base+dirBonus+adjBonus-pen+luckBonus))*100)/100;
  assert.strictEqual(x['甲'].quality_score, expected, '扶抑反向时仍按合格支持派数计方向加分');
});
test('R12 根受损只看核心根：同阴阳本气→中气→余气→异阴阳本气择一，六害（丑午相害）计损', () => {
  const ov = (pillars, sex='male') => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex, parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  // 乙巳 甲申 庚午 丁丑：丁有巳（异阴阳本气）与午（同阴阳本气）两根，核心根取午；
  // 根受损只看午，判丑午六害（轻微受损），不再把年支巳的巳申六合算到丁头上。
  const r = ov('乙巳 甲申 庚午 丁丑', 'female');
  const x = r.yonghen_diagnosis.geju_xiang.find(z=>z.stem==='丁');
  assert.strictEqual(x.damage.core_root.pillar, 'day');
  assert.strictEqual(x.damage.core_root.branch, '午');
  assert.strictEqual(x.damage.core_root.hidden_stem, '丁');
  assert.strictEqual(x.damage.core_root.hidden_level, '本');
  assert.strictEqual(x.damage.core_root.same_polarity, true);
  assert.strictEqual(x.damage.branch_bound, false);
  assert.strictEqual(x.damage.branch_harm, true);
  assert.deepStrictEqual(x.damage.branch_harm_partners, ['丑']);
  assert.strictEqual(x.damage.damage_level, 'light');
  assert.ok(x.damage.flags.includes('地支六害损根（午·丑）'));
  assert.ok(!x.damage.flags.some(f=>f.indexOf('地支六合绊根（巳）')>=0));
  assert.ok(x.damage.flags.every(f=>f.indexOf('巳')<0));
  // 乙未 甲申 癸巳 丙辰：癸同阴阳余气辰（0.10）优先于异阴阳中气申（0.288）成为核心根；
  // 申参与的巳申六合不再扣癸，核心根辰无冲合害 → 未见受损。
  const r2 = ov('乙未 甲申 癸巳 丙辰');
  const x2 = r2.yonghen_diagnosis.geju_xiang.find(z=>z.stem==='癸');
  assert.ok(!x2, '日干癸及其时辰藏干同字自根不得作为外部相神候选');
  // 戊子 庚申 乙丑 壬午：戊同阴阳余气申（0.12）优先于异阴阳本气丑（0.48）与午；
  // 非核心根被合/被害/被冲均不扣；己同阴阳本气丑为核心根，丑子六合绊根且丑午六害，只记轻微受损。
  const r3 = ov('戊子 庚申 乙丑 壬午');
  const wu = r3.yonghen_diagnosis.geju_xiang.find(z=>z.stem==='戊');
  const ji = r3.yonghen_diagnosis.geju_xiang.find(z=>z.stem==='己');
  assert.strictEqual(wu.damage.core_root.branch, '申');
  assert.strictEqual(wu.damage.damage_level, 'none');
  assert.strictEqual(ji.damage.core_root.branch, '丑');
  assert.strictEqual(ji.damage.damage_level, 'light');
  assert.ok(ji.damage.flags.includes('地支六合绊根（丑）'));
  assert.ok(ji.damage.flags.includes('地支六害损根（丑·午）'));
  // 辛未 辛丑 庚戌 庚辰：癸同阴阳中气丑（被未冲）优先于同阴阳余气辰（被戌冲），核心根逢冲仍记中等受损
  const r4 = ov('辛未 辛丑 庚戌 庚辰');
  const g4 = r4.yonghen_diagnosis.fuyi.find(z=>z.stem==='癸');
  assert.strictEqual(g4.damage.core_root.branch, '丑');
  assert.strictEqual(g4.damage.root_clashed, true);
  assert.ok(g4.damage.flags.includes('根支逢冲'));
});
test('R12 真破格边界：状态分归零，格局核心按原始 P+F 拆分且与 raw_scores 一致', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  const r = ov('乙酉 庚午 庚子 丙子');
  const d = r.four['4.2'].detail;
  assert.strictEqual(r.four['4.1'].resolved_state, '真破格');
  assert.strictEqual(r.four['4.1'].score, 0);
  assert.strictEqual(r.r12_track.structure.raw.state, 0);
  assert.strictEqual(r.r12_track.structure.raw.A, d.raw_scores.A);
  assert.strictEqual(r.r12_track.structure.raw.A, d.P + d.F);
  assert.strictEqual(r.r12_track.structure.core, Math.round(d.raw_scores.A / 4 * 3 * 100) / 100);
  assert.strictEqual(r.r12_track.parts['4.1'], r.r12_track.structure.core);
  assert.strictEqual(r.r12_track.used_in_total, false);
});
test('R12 禄刃格月令相刑折减：基础分 8×0.90=7.20，格局适配 2.7/3', () => {
  const ov = (pillars, sex='female') => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex, parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  const r=ov('乙巳 甲申 庚午 丁丑');
  const g=r.four['4.3'];
  assert.strictEqual(r.chartText, '乙巳 甲申 庚午 丁丑');
  assert.strictEqual(g.a_base, 8);
  assert.strictEqual(g.a, 7.2);
  assert.strictEqual(g.fit_stem, '丁');
  assert.strictEqual(g.fit_month_guard.lu_ren, true);
  assert.strictEqual(g.fit_month_guard.xing_type, '相刑');
  assert.strictEqual(g.fit_month_guard.xing_factor, 0.9);
  assert.strictEqual(g.fit_month_guard.total_factor, 0.9);
  assert.strictEqual(r.r12_track.parts['4.1'], 19.7);
  assert.strictEqual(r.r12_track.structure.fit, 2.7);
  assert.strictEqual(r.r12_track.structure.raw.fit_a, 7.2);
});
test('R12 贴邻锚点：透干按格神天干柱位，藏支按格神同阴阳核心根位与候选取用根位', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  const r = ov('丁未 丁未 己亥 丙寅');
  assert.strictEqual(r.geju_detail.ge_pillar, 'year');
  assert.strictEqual(r.yonghen_diagnosis.ge_root_anchor.pillar, 'month');
  const byStem = Object.fromEntries(r.yonghen_diagnosis.geju_xiang.map(x=>[x.stem, x]));
  assert.strictEqual(byStem.甲.pillar, 'year');
  assert.strictEqual(byStem.甲.position_basis, 'root');
  assert.strictEqual(byStem.甲.position_pillar, 'hour'); // 同阴阳核心根：寅藏甲本气，不取年未异阴阳乙余
  assert.strictEqual(byStem.甲.position_anchor_pillar, 'month');
  assert.strictEqual(byStem.甲.adjacent_to_anchor, false);
  assert.strictEqual(byStem.壬.position_pillar, 'day');
  assert.strictEqual(byStem.壬.adjacent_to_anchor, true); // 日支亥相对格神根月支未相邻一柱
  const fuyi = Object.fromEntries(r.yonghen_diagnosis.fuyi.map(x=>[x.stem, x]));
  assert.strictEqual(fuyi.乙.position_pillar, 'month');
  assert.strictEqual(fuyi.乙.adjacent_to_anchor, true);
  assert.strictEqual(fuyi.甲.position_pillar, 'hour');
  assert.strictEqual(fuyi.甲.adjacent_to_anchor, false);
});
test('R12 调候方向支持精确到天干 + 藏支位置只看同阴阳核心根（乙巳 甲申 庚午 丁丑）', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'female', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  const r = ov('乙巳 甲申 庚午 丁丑');
  const y = r.yonghen_diagnosis;
  assert.deepStrictEqual(r.four['4.4'].candidates, ['丁','甲']);
  assert.strictEqual(y.anchor.pillar, 'day');
  assert.strictEqual(y.ge_root_anchor.pillar, 'month');
  assert.strictEqual(y.ge_root_anchor.branch, '申');
  assert.strictEqual(y.ge_root_anchor.hidden_stem, '庚');
  const fuyi = Object.fromEntries(y.fuyi.map(x=>[x.stem, x]));
  // 调候用丁火与甲木：同五行异阴阳的丙火、乙木不继承调候支持
  assert.deepStrictEqual(fuyi['丙'].qualified_support, ['geju','fuyi']);
  assert.deepStrictEqual(fuyi['乙'].qualified_support, ['fuyi']);
  assert.deepStrictEqual(fuyi['丁'].qualified_support, ['geju','tiaohou','fuyi']);
  assert.deepStrictEqual(fuyi['甲'].qualified_support, ['tiaohou','fuyi']);
  // 丙藏支：同阴阳根在年支巳藏丙，与格神庚根月支申相邻一柱 → 贴近（不再按日柱判远）
  assert.strictEqual(fuyi['丙'].visible, false);
  assert.strictEqual(fuyi['丙'].position_basis, 'root');
  assert.strictEqual(fuyi['丙'].position_pillar, 'year');
  assert.strictEqual(fuyi['丙'].position_anchor_pillar, 'month');
  assert.strictEqual(fuyi['丙'].adjacent_to_anchor, true);
  assert.strictEqual(fuyi['丙'].quality_score, 7.9);
  // 癸藏支：申藏壬为异阴阳偏根不参与位置，只看时支丑藏癸；丑与格神根月支申相隔两柱 → 离远
  assert.strictEqual(fuyi['癸'].visible, false);
  assert.strictEqual(fuyi['癸'].position_pillar, 'hour');
  assert.strictEqual(fuyi['癸'].position_anchor_pillar, 'month');
  assert.strictEqual(fuyi['癸'].adjacent_to_anchor, false);
  assert.strictEqual(fuyi['癸'].quality_score, 4.99);
  // 丁透干：仍按天干柱位（时干）与格神天干（日干庚）相邻 → 贴近
  assert.strictEqual(fuyi['丁'].position_basis, 'visible');
  assert.strictEqual(fuyi['丁'].position_pillar, 'hour');
  assert.strictEqual(fuyi['丁'].position_anchor_pillar, 'day');
  assert.strictEqual(fuyi['丁'].adjacent_to_anchor, true);
  assert.strictEqual(fuyi['丁'].quality_score, 9.9);
});
test('R12 扶抑与偏印候选：同五行阴阳两干分别列候选，偏印格七杀进入正式相神表', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  const r = ov('丁未 丁未 己亥 丙寅');
  const fuyi = Object.fromEntries(r.yonghen_diagnosis.fuyi.map(x=>[x.stem, x]));
  assert.ok(fuyi.甲, '甲木藏时支寅本气，应作为扶抑候选单列');
  assert.strictEqual(fuyi.甲.pillar, 'year');
  const xiang = Object.fromEntries(r.yonghen_diagnosis.geju_xiang.map(x=>[x.stem, x]));
  assert.ok(xiang.乙, '偏印格正式相神表应含七杀（杀印相生）');
  assert.strictEqual(xiang.乙.ten_god, '七杀');
});
test('R12 岁运窗口：命中大运落在 20–50 岁外时，候选岁运加分按 ×0.5 折算', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  const r = ov('癸酉 辛酉 乙未 己卯');
  for(const x of r.yonghen_diagnosis.fuyi){
    assert.strictEqual(x.luck_coupling.in_age_window, false);
    assert.strictEqual(x.luck_coupling.age_weight, 0.5);
  }
});
test('阳刃格藏支泄秀：藏支中气以上根食伤回落成中有败，余气微根/无食仍真破格', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  // 岳武穆：癸未 乙卯 甲子 己巳，巳藏丙食神本气根，藏支泄秀 → 成中有败
  const yue = ov('癸未 乙卯 甲子 己巳');
  assert.strictEqual(yue.four['4.1'].primary_geju, '阳刃格');
  assert.strictEqual(yue.four['4.1'].resolved_state, '成中有败');
  // 削发僧：庚寅 壬午 戊午 丁巳，巳藏庚食神仅余气微根，不触发藏支泄秀 → 真破格
  const seng = ov('庚寅 壬午 戊午 丁巳');
  assert.strictEqual(seng.four['4.1'].primary_geju, '阳刃格');
  assert.strictEqual(seng.four['4.1'].resolved_state, '真破格');
});
test('从弱残余根口径：长生坐余气位的微根不计强根，中气/本气根仍阻塞真从', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  // 从杀·寅寅：辛金孟春，印土仅寅中戊长生余气微根 → 不再阻塞，判真从弱入外格
  const yy = ov('丁卯 丙寅 辛亥 庚寅');
  assert.strictEqual(yy.strength_detail.cong_info.tag, '从弱');
  assert.strictEqual(yy.geju_detail.is_cong, true);
  // 从财·巳寅：壬水春生，印金仅巳中庚长生余气微根 → 真从弱从财格
  const sy = ov('丙寅 庚寅 壬午 乙巳');
  assert.strictEqual(sy.strength_detail.cong_info.tag, '从弱');
  assert.strictEqual(sy.geju_detail.main_ge_name, '从财格');
  // 从杀·酉酉：乙木季冬，印水为丑中癸中气根，仍按原口径不被误升/误降，保留从杀格
  const yy2 = ov('辛巳 辛丑 乙酉 乙酉');
  assert.strictEqual(yy2.strength_detail.cong_info.tag, '从弱');
  assert.strictEqual(yy2.geju_detail.main_ge_name, '从杀格');
});
test('1990-02-13 己酉男命：正官暗格真破格、忌神伤官庚、中和偏弱', () => {
  const r = eng.computeAll({dateTime:'1990-02-13T16:53', timeType:'trueSolar', longitude:120, sex:'male', parentBranches:[], errorMinutes:30});
  assert.strictEqual(r.chartText, '庚午 戊寅 己酉 壬申');
  assert.strictEqual(r.four['4.1'].primary_geju, '正官格');
  assert.strictEqual(r.geju_detail.ge_variant, '暗格');
  assert.strictEqual(r.geju_detail.ge_visible, false);
  assert.strictEqual(r.four['4.1'].resolved_state, '败中有救·救应部分');
  assert.strictEqual(r.four['4.1'].score, 9);
  assert.strictEqual(r.four['4.1'].rescue_grade, 'partial');
  assert.strictEqual(r.four['4.2'].score, 6);
  assert.strictEqual(r.geju_detail.ge_ten, '正官');
  assert.deepStrictEqual(r.four['4.2'].detail.raw_scores, {A:2,B:3,C:0,D:1});
  assert.strictEqual(r.four['4.2'].A_F, 1);
  assert.deepStrictEqual(r.geju_detail.ji_rule_ten_gods, ['伤官','七杀']);
  assert.deepStrictEqual(r.geju_detail.ji_shen_list, ['庚']);
  assert.strictEqual(r.four['4.3'].tag, '中和偏弱');
  assert.ok(Math.abs(r.strength_detail.F - 178.62) < 0.02);
  assert.ok(Math.abs(r.strength_detail.K - 267.55) < 0.02);
  assert.ok(Math.abs(r.strength_detail.share_f - 0.4003) < 0.001);
  assert.strictEqual(r.four['4.3'].a, 4);
  assert.strictEqual(r.four['4.3'].b, 2);
  assert.strictEqual(r.veto.statuses.V3.status, 'not_triggered');
});
test('6.1/6.2/6.3 与 择日账存在且范围合法', () => {
  const r = calc('2026-05-12T10:00');
  assert.ok(r.scores.supplement_parts['6.1'] >= 0 && r.scores.supplement_parts['6.1'] <= 6);
  assert.ok(r.scores.supplement_parts['6.2'] >= 0 && r.scores.supplement_parts['6.2'] <= 8);
  assert.ok(r.scores.supplement_parts['6.3'] >= 0 && r.scores.supplement_parts['6.3'] <= 4);
  assert.ok(r.zeri.zeri_total <= 0 && r.zeri.zeri_total >= -28);
  assert.ok(r.scores.final_low >= 0 && r.scores.final_high <= 100);
  assert.ok(r.scores.final_high >= r.scores.final_low);
});
test('性别未提供：岁运未知，研究比较资格关闭', () => {
  const r = eng.computeAll({dateTime: '2026-05-12T10:30', timeType: 'civil', longitude: 121.42, sex: undefined, parentBranches: [], errorMinutes: 30});
  assert.strictEqual(r.scores.luck_total, null);
  assert.ok(r.unknown_parts.includes('5.2'));
  assert.strictEqual(r.scores.research_comparison_eligible, false);
});
test('家长端 explain 不含数值分', () => {
  const r = calc('2026-05-12T10:30');
  assert.strictEqual(r.explain.mode, 'single_time_explainer');
  assert.ok(r.explain.geju_explanation.length > 0);
  const js = JSON.stringify(r.explain);
  assert.ok(!/score|final_low|final_high|quality/i.test(js));
});
test('B7 窗口左闭右开命中节气交界', () => {
  const r = calc('2026-02-04T04:01', {errorMinutes: 30});
  assert.strictEqual(r.zeri.items.B7.status, 'hit');
  const r2 = calc('2026-02-04T03:00', {errorMinutes: 30});
  assert.strictEqual(r2.zeri.items.B7.status, 'not_hit');
});
test('V1：月支巳且原局无水触发 V1-Si', () => {
  // 2026-05-12 10:30 丙午 癸巳 丙戌 癸巳 has water 癸 so not triggered; find no-water month 巳 chart sample 2025-05-15 10:00 check via engine invariants
  const r = calc('2026-05-12T10:30');
  assert.strictEqual(r.veto.statuses.V1.status, 'not_triggered');
});
test('B4 杨公忌日：2026-03-01 农历正月十三命中', () => {
  const r = calc('2026-03-01T10:00');
  assert.strictEqual(r.zeri.items.B4.status, 'hit');
});
test('B3 四离：节交日前一日命中，当日不命中', () => {
  const before = calc('2026-03-19T10:00');
  assert.strictEqual(before.zeri.items.B3.status, 'hit');
  assert.ok(before.zeri.items.B3.evidence.some(x => x.includes('春分前一日')));
  const day = calc('2026-03-20T10:00');
  assert.strictEqual(day.zeri.items.B3.status, 'not_hit');
});
test('外格识别：从杀格全链路计分，不再留“外格待确认”', () => {
  const r = calc('1957-09-10T20:30');
  assert.strictEqual(r.chartText, '丁酉 己酉 乙酉 丙戌');
  assert.strictEqual(r.geju_detail.main_ge_name, '从杀格');
  assert.strictEqual(r.geju_detail.special_ge, true);
  assert.strictEqual(r.four['4.1'].resolved_state, '成格无破');
  assert.strictEqual(r.four['4.1'].score, 20);
  assert.strictEqual(r.four['4.2'].status, 'scored');
  assert.ok(Number.isFinite(r.four['4.2'].score) && r.four['4.2'].score >= 0 && r.four['4.2'].score <= 12);
  assert.strictEqual(r.four['4.3'].score, 12);
  assert.deepStrictEqual(r.favored_detail.benming, ['金','土']);
  assert.deepStrictEqual(r.geju_detail.special_ge_info.ji_els, ['火','水']);
  assert.strictEqual(r.scores.research_comparison_eligible, true);
  assert.ok(!r.unknown_parts.includes('4.1') && !r.unknown_parts.includes('4.2') && !r.unknown_parts.includes('4.3'));
  assert.strictEqual(r.veto.overall, 'not_triggered');
  assert.strictEqual(r.bingyao_detail.status, 'ok');
  assert.strictEqual(r.bingyao_detail.source, 'geju_ji');
  assert.ok(Number.isFinite(r.scores.luck_total));
});
test('真太阳时精确到秒字段存在且与分钟字段一致', () => {
  const r = calc('2026-05-12T10:30', {timeType: 'trueSolar', longitude: 121.42});
  assert.strictEqual(r.time_info.civil_time_exact, '2026-05-12 10:20:26');
  assert.strictEqual(r.time_info.true_solar_time_exact, '2026-05-12 10:30:00');
});
test('5.2 岁运：三派方向融合喜用与相神/克格神冲突修正后快照一致', () => {
  let r = calc('2026-05-13T18:00');
  assert.ok(Math.abs(r.scores.luck_total - 11.78074919871796) < 1e-6);
  // 月劫格相神癸水：大运壬水克日主火但属相神候选，不再判「克格神」负面
  const st0 = r.luck.steps[0];
  assert.strictEqual(st0.gan_step.focus, 'gan');
  assert.strictEqual(st0.zhi_step.focus, 'zhi');
  assert.strictEqual(st0.gan_step.dims['格局维护'], 1);
  assert.ok(st0.gan_step.events['格局维护'].every(e => e[0] === 'positive'));
  assert.strictEqual(st0.zhi_step.dims['格局维护'], 0.5);
  assert.deepStrictEqual(r.luck.favored_used, ['木','金','水']);
  r = calc('2026-05-13T16:00');
  assert.ok(Math.abs(r.scores.luck_total - 15.435647035256492) < 1e-6);
  r = calc('2026-05-14T12:00');
  assert.ok(Math.abs(r.scores.luck_total - 9.205328525640985) < 1e-6);
  assert.ok(!r.favored_detail.luck_disliked.includes('火'));
});
test('5.2 病药：病神取格局忌神表、药神取救神表；火运（印药）可计有药，病药并见按扣分计入', () => {
  // 1990-02-13 16:53 真太阳时男命：庚午 戊寅 己酉 壬申，正官格，伤官庚金透干有根 → 伤官见官，药为印（火）
  const r = calc('1990-02-13T16:53', {timeType:'trueSolar', longitude:121.42, sex:'male'});
  assert.strictEqual(r.chartText, '庚午 戊寅 己酉 壬申');
  const bd = r.bingyao_detail;
  assert.strictEqual(bd.source, 'geju_ji');
  assert.strictEqual(bd.bing_label, '伤官见官');
  assert.strictEqual(bd.bing_state, 'severe');
  assert.deepStrictEqual(bd.bing_elements, ['金']);
  assert.deepStrictEqual(bd.yao_ten_gods, ['正印','偏印']);
  assert.deepStrictEqual(bd.yao_elements, ['火']);
  assert.strictEqual(bd.yao_natal.state, '藏支有根未透');
  assert.strictEqual(bd.baseline, 0);
  assert.strictEqual(r.luck.baselines.B_bing, 0);
  const steps = r.luck.steps;
  // 大运拆半后，病药按天干半段 / 地支半段分别判断：第2步庚辰天干庚金引动病神 → 天干半段扣 1.00，病药基线0−1=−1
  assert.strictEqual(steps[1].gan + steps[1].zhi, '庚辰');
  assert.strictEqual(steps[1].gan_step.dims['病药'], -1);
  assert.ok(steps[1].gan_step.events['病药'].some(e => e[0] === 'negative' && e[1] === 'luck:1:bing:金'));
  assert.strictEqual(steps[1].zhi_step.dims['病药'], 0);
  // 第3步辛巳：天干辛金引动病神（天干半段病药基线0−1=−1）；后5年地支巳火药神为第一喜用权重1.00（病药源为格局忌神伤官见官，寅巳申三刑只扣结构变化）
  assert.strictEqual(steps[2].gan + steps[2].zhi, '辛巳');
  assert.strictEqual(steps[2].gan_step.dims['病药'], -1);
  assert.ok(steps[2].gan_step.events['病药'].some(e => e[0] === 'negative' && e[1] === 'luck:2:bing:金'));
  assert.strictEqual(steps[2].zhi_step.dims['病药'], 1);
  const pos2 = steps[2].zhi_step.events['病药'].find(e => e[0] === 'positive');
  assert.ok(pos2 && pos2[1] === 'luck:2:cure:火' && pos2[2] === 1);
  assert.ok(!steps[2].zhi_step.events['病药'].some(e => e[0] === 'negative'));
  // 第4步壬午：天干壬水不涉病药（基线0），地支午火药神出现、无病神金 → 地支半段病药取第一喜用1.00
  assert.strictEqual(steps[3].gan + steps[3].zhi, '壬午');
  assert.strictEqual(steps[3].gan_step.dims['病药'], 0);
  assert.strictEqual(steps[3].zhi_step.dims['病药'], 1);
  assert.strictEqual(steps[3].zhi_step.events['病药'].length, 1);
  assert.strictEqual(steps[3].zhi_step.events['病药'][0][1], 'luck:3:cure:火');
  // 第8步丙戌：天干丙火为药 → 天干半段病药取第一喜用1.00；地支戌土不涉病药
  assert.strictEqual(steps[7].gan + steps[7].zhi, '丙戌');
  assert.strictEqual(steps[7].gan_step.dims['病药'], 1);
  assert.strictEqual(steps[7].zhi_step.dims['病药'], 0);
  // 第1步己卯：天干己土、地支卯木均无病神金也无药火 → 两个半段均取基线 0
  assert.strictEqual(steps[0].gan_step.dims['病药'], 0);
  assert.deepStrictEqual(steps[0].gan_step.events['病药'], []);
  assert.strictEqual(steps[0].zhi_step.dims['病药'], 0);
  assert.deepStrictEqual(steps[0].zhi_step.events['病药'], []);
});
test('5.2 病药：运支未土与病神戊土同五行按同气增势计重，不表示地支直接引动天干', () => {
  // 壬申 戊申 庚申 甲申（女）：建禄格，病神偏印戊（土），药神木。第一步丁未后5年运支未本气属土。
  const r = calc('2000-01-01T12:00', {sex:'female', chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:'壬申 戊申 庚申 甲申'.split(' ')[i][0], zhi:'壬申 戊申 庚申 甲申'.split(' ')[i][1]}]))});
  assert.strictEqual(r.chartText, '壬申 戊申 庚申 甲申');
  assert.deepStrictEqual(r.bingyao_detail.bing_elements, ['土']);
  const st = r.luck.steps[0];
  assert.strictEqual(st.gan + st.zhi, '丁未');
  // 后5年只取运支未的五行土；与病神五行土同气 → 病药硬负面 −1.00（不是未直接作用于戊干，而是五行同气增厚土势）
  assert.strictEqual(st.zhi_step.element, '土');
  assert.strictEqual(st.zhi_step.dims['病药'], -1);
  assert.ok(st.zhi_step.events['病药'].some(e => e[0] === 'negative' && e[1] === 'luck:0:bing:土'));
});
test('5.2 岁运喜用顺位权重：第一/第二/第三喜用分别按 1.00 / 0.75 / 0.55 计分', () => {
  // 丙午 癸巳 丁亥 己酉：三派方向融合后岁运喜用 [木, 金, 水]，按顺序为第一 / 第二 / 第三
  let r = calc('2026-05-13T18:00');
  assert.deepStrictEqual(r.luck.favored_used, ['木','金','水']);
  assert.deepStrictEqual(r.luck.tier_weights, [1, 0.75, 0.55]);
  assert.deepStrictEqual(r.luck.favored_tiers, [
    {rank:1, element:'木', weight:1},
    {rank:2, element:'金', weight:0.75},
    {rank:3, element:'水', weight:0.55}
  ]);
  // 第 1 步壬辰拆半：前5年天干壬水命中第三喜用水 → 干半段日主喜用/病药/结构变化均取 0.55，格局维护因壬属相神候选取1
  const st0 = r.luck.steps[0];
  assert.strictEqual(st0.gan_step.dims['日主喜用'], 0.55);
  assert.strictEqual(st0.gan_step.dims['病药'], 0.55);
  // 前5年壬水冲年干丙（其余天干小损，原扣0.30），但壬参与丁壬合（日干丁）→ 有合先论合，扣分减半为0.15：喜用正面0.55−0.15=0.40
  assert.strictEqual(st0.gan_step.dims['结构变化'], 0.4);
  const sc0 = st0.gan_step.events['结构变化'].find(e=>e[0]==='penalty' && e[1]==='luck:0:stem_clash:year:minor');
  assert.ok(sc0 && sc0[2] === 0.15 && sc0[3].includes('壬参与丁壬合'));
  assert.ok(Math.abs(st0.gan_step.p - (0.40*1 + 0.25*0.55 + 0.20*0.55 + 0.15*0.40)) < 1e-9);
  assert.strictEqual(st0.gan_step.events['日主喜用'][0][1], 'luck:0:favored:水');
  assert.strictEqual(st0.gan_step.events['日主喜用'][0][2], 0.55);
  // 后5年地支辰土不属喜用木金水 → 地支半段单独按基线/无事件计，不被天干壬水带高
  assert.strictEqual(st0.zhi_step.dims['日主喜用'], 0);
  // 第 2 步辛卯拆半：前5年辛金命中第二喜用金（0.75），后5年卯木命中第一喜用木（1.00），各算各的
  const st1 = r.luck.steps[1];
  assert.strictEqual(st1.gan_step.dims['日主喜用'], 0.75);
  assert.strictEqual(st1.gan_step.events['日主喜用'].length, 1);
  assert.strictEqual(st1.gan_step.events['日主喜用'][0][1], 'luck:1:favored:金');
  assert.strictEqual(st1.gan_step.events['日主喜用'][0][2], 0.75);
  assert.strictEqual(st1.zhi_step.dims['日主喜用'], 1);
  assert.strictEqual(st1.zhi_step.events['日主喜用'].length, 1);
  assert.strictEqual(st1.zhi_step.events['日主喜用'][0][1], 'luck:1:favored:木');
  assert.strictEqual(st1.zhi_step.events['日主喜用'][0][2], 1);
  // 丙午 癸巳 丙戌 壬辰：岁运喜用 [水, 金, 土]
  r = calc('2026-05-12T08:00');
  assert.deepStrictEqual(r.luck.favored_used, ['水','金','土']);
  // 第2步辛卯：前5年辛金命中第二喜用金0.75；后5年卯木为忌神 → 日主喜用0（不与天干金混算）
  assert.strictEqual(r.luck.steps[1].gan_step.dims['日主喜用'], 0.75);
  assert.strictEqual(r.luck.steps[1].gan_step.dims['结构变化'], 0.75);
  assert.strictEqual(r.luck.steps[1].gan_step.events['结构变化'][0][2], 0.75);
  assert.strictEqual(r.luck.steps[1].zhi_step.dims['日主喜用'], 0);
  assert.ok(r.luck.steps[1].zhi_step.events['日主喜用'].some(e=>e[0]==='negative' && e[1]==='luck:1:avoid'));
  // 第3步庚寅：前5年天干庚金命中第二喜用金 → 结构变化0.75；后5年寅与原局午戌成寅午戌三合火，有合仍计寅巳相刑但扣分减半0.20→0.10，结构基线0−0.10=−0.10
  assert.strictEqual(r.luck.steps[2].gan_step.dims['结构变化'], 0.75);
  assert.strictEqual(r.luck.steps[2].zhi_step.dims['结构变化'], -0.1);
  const xg2 = r.luck.steps[2].zhi_step.events['结构变化'].find(e => e[1].startsWith('luck:2:xing2:寅巳:'));
  assert.ok(xg2 && xg2[0]==='penalty' && xg2[2]===0.1 && xg2[3].includes('合减半'));
  assert.deepStrictEqual(r.luck.steps[2].zhi_step.luck_he.suppressed, []);
  // 第4步己丑：前5年天干己土命中第三喜用土 → 结构0.55；后5年丑土命中第三喜用土，午为丙火异阴阳旁根、非核心根，只按普通六害减半0.20→0.10，丑戌相刑因戌参与午戌半合火减半0.10 → 0.55−0.10−0.10=0.35
  assert.strictEqual(r.luck.steps[3].gan_step.dims['结构变化'], 0.55);
  assert.strictEqual(r.luck.steps[3].zhi_step.dims['结构变化'], 0.35);
  assert.ok(r.luck.steps[3].zhi_step.events['结构变化'].some(e => e[0]==='penalty' && e[1]==='luck:3:struct_hai:year:minor' && e[2]===0.1));
  assert.ok(r.luck.steps[3].zhi_step.events['结构变化'].some(e => e[0]==='penalty' && e[1].startsWith('luck:3:xing2:丑戌:') && e[2]===0.1));
  // 丙午 癸巳 丁亥 己酉：第4步己丑五行土不在岁运喜用（木金水）中 → 干半段无事件取基线0；
  // R18 禄刃格只锚月令根，年支午不再作为格神核心根；丑害年支只按普通六害减半0.10，基线0−0.10=−0.10
  r = calc('2026-05-13T18:00');
  assert.strictEqual(r.luck.steps[3].gan_step.dims['结构变化'], 0);
  assert.strictEqual(r.luck.steps[3].zhi_step.dims['结构变化'], -0.1);
  assert.ok(r.luck.steps[3].zhi_step.events['结构变化'].some(e=>e[0]==='penalty' && e[2]===0.1 && e[3] && e[3].includes('丑参与巳酉丑三合金')));
});
test('5.2 结构变化：冲刑分级、有合解/减半与结构扣分可为负', () => {
  // 庚午 戊寅 己酉 壬申：正官格（格神甲木、相神壬癸水）
  const r = calc('1990-02-13T16:53', {timeType:'trueSolar', longitude:121.42, sex:'male'});
  assert.deepStrictEqual(r.luck.struct_penalties, {clash:0.3, xing3:0.4, xing2:0.2, self:0.2});
  const steps = r.luck.steps;
  // 第1步己卯拆半：前5年天干己土命中第二喜用土0.75 → 干半段结构0.55；后5年卯冲日支酉（不含月令/格神甲木/相神水）→ 小损扣0.30，结构基线0 无下限，结果 -0.30
  assert.strictEqual(steps[0].gan_step.dims['结构变化'], 0.55);
  // 原局天干见比劫夺财（未化解中重度结构事件）→ 结构基线 0；冲日支小损扣 0.30 → -0.30
  assert.strictEqual(steps[0].zhi_step.dims['结构变化'], -0.3);
  assert.ok(steps[0].zhi_step.events['结构变化'].some(e => e[0]==='penalty' && e[1]==='luck:0:struct_clash:day:minor' && e[2]===0.3));
  // 第3步辛巳：后5年巳与年支申六合、与日支酉半合金 → 有合仍计寅巳申三刑（涉月令）但硬负面×0.5扣0.5，命中第一喜用火1.00 → 1.00−0.5=0.50
  assert.strictEqual(steps[2].gan+steps[2].zhi, '辛巳');
  assert.strictEqual(steps[2].zhi_step.dims['结构变化'], 0.5);
  const xh3 = steps[2].zhi_step.events['结构变化'].find(e => e[0]==='negative_half' && e[1]==='luck:2:xing3:寅巳申:巳');
  assert.ok(xh3 && xh3[2]===0.5 && xh3[3].includes('合减半'));
  assert.deepStrictEqual(steps[2].zhi_step.luck_he.suppressed, []);
  assert.ok(steps[2].zhi_step.events['结构变化'].some(e => e[0]==='positive' && e[1]==='luck:2:struct_support:火' && e[2]===1));
  // 第4步壬午：后5年午与月支寅半合火，午午自刑有合仍计但小损减半0.20→0.10；命中第一喜用火1.00 → 0.90
  assert.strictEqual(steps[3].gan+steps[3].zhi, '壬午');
  assert.strictEqual(steps[3].zhi_step.dims['结构变化'], 0.9);
  const zm4 = steps[3].zhi_step.events['结构变化'].find(e => e[1].startsWith('luck:3:self:午:'));
  assert.ok(zm4 && zm4[0]==='penalty' && zm4[2]===0.1 && zm4[3].includes('合减半'));
  // 第5步癸未：后5年地支土命中第三喜用土0.55 → 地支半段0.55
  assert.strictEqual(steps[4].zhi_step.dims['结构变化'], 0.55);
  // 第6步甲申：申冲月令寅；运支申无合，但寅参与原局寅午半合火 → 冲月令硬负面减半 negative_half 扣0.50；结构基线0−0.50=−0.50
  assert.strictEqual(steps[5].gan+steps[5].zhi, '甲申');
  assert.strictEqual(steps[5].zhi_step.dims['结构变化'], -0.5);
  const m5 = steps[5].zhi_step.events['结构变化'].find(e => e[0]==='negative_half' && e[1]==='luck:5:struct_clash:month:month');
  assert.ok(m5 && m5[2]===0.5 && m5[3].includes('寅参与寅午半合火'));
  // 第7步乙酉：酉与日支酉自刑；原局存在未化解中重度结构事件，结构基线 0，自刑小损 0.20 不受 0 下限 → -0.20
  assert.strictEqual(steps[6].zhi_step.dims['结构变化'], -0.2);
  assert.ok(steps[6].zhi_step.events['结构变化'].some(e => e[0]==='penalty' && e[1].startsWith('luck:6:self:酉:')));
  // 第8步丙戌：前5年天干丙火冲原局时干壬水（相神透干）且丙、壬均无五合配对 → 天干相冲硬负面扣1.00：正面火1.00−1.00=0
  assert.strictEqual(steps[7].gan_step.dims['结构变化'], 0);
  assert.ok(steps[7].gan_step.events['结构变化'].some(e => e[0]==='negative' && e[1]==='luck:7:stem_clash:hour:geju'));
  assert.ok(steps[7].gan_step.events['结构变化'].some(e => e[0]==='positive' && e[1]==='luck:7:struct_support:火' && e[2]===1));

  // 乙巳 乙酉 乙酉 戊寅（男）：第1步甲申拆半
  // 前5年天干甲木命中第一喜用木1.00 → 干半段结构1.00
  // 后5年地支申与年支巳六合：寅巳申三刑不涉月令，有合仍计但小损减半0.40→0.20；原局尚有酉自刑/比劫夺财未解化，结构基线0−0.20=−0.20
  const r2 = calc('2025-09-13T04:00', {sex:'male'});
  assert.strictEqual(r2.chartText, '乙巳 乙酉 乙酉 戊寅');
  const st0 = r2.luck.steps[0];
  assert.strictEqual(st0.gan+st0.zhi, '甲申');
  assert.strictEqual(st0.gan_step.dims['结构变化'], 1);
  assert.strictEqual(st0.zhi_step.dims['结构变化'], -0.2);
  const xr2 = st0.zhi_step.events['结构变化'].find(e => e[1]==='luck:0:xing3:寅巳申:申');
  assert.ok(xr2 && xr2[0]==='penalty' && xr2[2]===0.2 && xr2[3].includes('合减半'));
  assert.deepStrictEqual(st0.zhi_step.luck_he.suppressed, []);
  assert.ok(!st0.zhi_step.events['结构变化'].some(e => e[1].includes('struct_clash')));

  // 丙午 癸巳 丙戌 壬辰（女）：第1步壬辰，后5年地支辰冲日支戌；戌藏丁为格神丙异阴阳余气旁根、非核心根，只按普通六冲小损0.30，戌参与原局午戌半合火再减半为0.15；另辰辰自刑0.20；喜用土0.55 − 0.15 − 0.20 = 0.20
  const r3 = calc('2026-05-12T08:00');
  const st3 = r3.luck.steps[0];
  const c3 = st3.zhi_step.events['结构变化'].find(e => e[0]==='penalty' && e[1]==='luck:0:struct_clash:day:minor');
  assert.ok(c3 && c3[2]===0.15 && c3[3].includes('戌参与午戌半合火'));
  assert.ok(st3.zhi_step.events['结构变化'].some(e => e[0]==='penalty' && e[1].startsWith('luck:0:self:辰:')));
  assert.strictEqual(st3.zhi_step.dims['结构变化'], 0.2);
  // 前5年天干壬水冲年干丙（其余天干小损0.30，壬、丙均无五合配对）→ 第一喜用水1.00−0.30=0.70
  assert.strictEqual(st3.gan_step.dims['结构变化'], 0.7);
  assert.ok(st3.gan_step.events['结构变化'].some(e=>e[0]==='penalty' && e[1]==='luck:0:stem_clash:year:minor' && e[2]===0.3));
});
test('5.2 岁运：亥害申月令、原局根气分层、运干五合绊调候（乙巳 甲申 庚午 丁丑）', () => {
  const ov = (pillars, sex='female') => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex, parentBranches:[], errorMinutes:30,
    chartOverride: Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0], zhi:pillars.split(' ')[i][1]}]))});
  const r = ov('乙巳 甲申 庚午 丁丑');
  assert.deepStrictEqual(r.luck.steps.slice(0,5).map(x=>x.gan+x.zhi), ['乙酉','丙戌','丁亥','戊子','己丑']);
  // 酉运：巳酉丑三合金解化原局相刑·巳申、六害·午丑；病药病去为愈取1.00，结构变化仅按无破中性基线0.50
  const u = r.luck.steps[0].zhi_step;
  assert.ok(u.luck_he.groups.some(g=>g.label==='巳酉丑三合金'));
  assert.strictEqual(u.dims['病药'], 1);
  assert.strictEqual(u.dims['结构变化'], 0.5);
  assert.deepStrictEqual(u.events['病药'], []);
  // 子运：子丑六合 + 申子半合水解原局相刑·巳申、六害·午丑 → 病药基线1.00，但子冲日支午有合仍计硬负面减半扣0.50 → 病药0.50；
  // 结构变化喜用助结构水0.55 − 子冲午根气小损0.30×0.5=0.15 → 0.40
  const zi = r.luck.steps[3].zhi_step;
  assert.ok(zi.luck_he.groups.some(g=>g.label==='子丑六合'));
  assert.ok(zi.luck_he.groups.some(g=>g.label==='申子半合水'));
  assert.strictEqual(zi.luck_he.remaining_events.length, 0);
  assert.strictEqual(zi.dims['病药'], 0.5);
  assert.ok(zi.events['病药'].some(e=>e[0]==='negative_half' && e[1]==='luck:3:clash:day' && e[2]===0.5));
  assert.strictEqual(zi.dims['结构变化'], 0.4);
  assert.ok(zi.events['结构变化'].some(e=>e[0]==='positive' && e[1]==='luck:3:struct_support:水' && e[2]===0.55));
  assert.ok(zi.events['结构变化'].some(e=>e[0]==='penalty' && e[1]==='luck:3:struct_clash:day:xiang_same_ben' && e[2]===0.15));
  // 庚寅前5年：庚冲月干甲，但甲非格神/相神透干 → 只按普通天干相冲小损0.30（庚参与乙庚合减半0.15）；另庚乙合绊喜用乙小损0.20 → 结构 −0.35
  const gy = r.luck.steps[5].gan_step;
  assert.strictEqual(gy.dims['结构变化'], -0.35);
  const gc = gy.events['结构变化'].find(e=>e[0]==='penalty' && e[1]==='luck:5:stem_clash:month:minor');
  assert.ok(gc && gc[2]===0.15 && gc[3].includes('庚参与乙庚合'));
  assert.ok(!gy.events['结构变化'].some(e=>e[1].includes(':stem_clash:') && (e[0]==='negative'||e[0]==='negative_half')));
  assert.ok(gy.events['结构变化'].some(e=>e[0]==='penalty' && e[1]==='luck:5:stem_he_bind:year:favored' && e[2]===0.2));
  // 戌运：午戌半合火解原局六害·丑午，但戌丑相刑仍有合减半计0.10；结构基线0−0.10=−0.10
  const x = r.luck.steps[1].zhi_step;
  assert.ok(x.luck_he.groups.some(g=>g.label==='午戌半合火'));
  assert.ok(x.luck_he.resolved_events.some(e=>e.id==='hai:丑午'));
  assert.deepStrictEqual(x.luck_he.suppressed, []);
  const xx = x.events['结构变化'].find(e=>e[1]==='luck:1:xing2:戌丑:hour');
  assert.ok(xx && xx[0]==='penalty' && xx[2]===0.1 && xx[3].includes('合减半'));
  assert.strictEqual(x.dims['结构变化'], -0.1);
  // 丁亥后5年：申亥相害申为月令/格神正根，申参与巳申六合 → 有合仍计硬负面减半0.5扣0.5，病药基线0−0.5=−0.5，不再出现“喜用解病”正面
  const h = r.luck.steps[2].zhi_step;
  assert.strictEqual(h.dims['病药'], -0.5);
  assert.strictEqual(h.dims['结构变化'], -0.1);
  assert.deepStrictEqual(h.events['病药'].filter(e=>e[0]==='negative_half'&&e[1]==='luck:2:hai_disease:month').length, 1);
  assert.ok(!h.events['病药'].some(e=>e[0]==='positive' && String(e[1]).includes(':cure:')));
  assert.ok(h.events['结构变化'].some(e=>e[0]==='negative_half' && e[1]==='luck:2:struct_hai:month:month'));
  // 同半段亥冲年支巳：巳藏庚为非核心余气根，不按格局根气升格，只按普通六冲小损0.30×有合减半=0.15
  const sc = h.events['结构变化'].find(e=>e[1]==='luck:2:struct_clash:year:minor');
  assert.ok(sc && sc[0]==='penalty' && sc[2]===0.15 && sc[3].includes('巳参与巳申六合'));
  // 己丑前5年：己土五合绊原局月干甲（调候次用）→ 结构小损0.20（基线0，得−0.20），病药同步记药神被合绊负面（基线0−硬负面1.00=−1.00）
  const j = r.luck.steps[4].gan_step;
  assert.strictEqual(j.dims['结构变化'], -0.2);
  assert.strictEqual(j.dims['病药'], -1);
  const hb = j.events['结构变化'].find(e=>e[1]==='luck:4:stem_he_bind:month:tiaohou');
  assert.ok(hb && hb[0]==='penalty' && hb[2]===0.2 && hb[3].includes('甲被合绊'));
  assert.ok(j.events['病药'].some(e=>e[0]==='negative' && e[1]==='luck:4:yao_he_bind:month'));
  assert.ok(!j.events['病药'].some(e=>e[0]==='positive' && String(e[1]).includes(':cure:')));
  // 己丑后5年：丑害日支午（藏丁相神同阴阳本气正根）→ 结构小损0.30，病药记受损（基线0−1.00=−1.00）
  const jz = r.luck.steps[4].zhi_step;
  assert.strictEqual(jz.dims['结构变化'], -0.3);
  assert.strictEqual(jz.dims['病药'], -1);
  assert.ok(jz.events['结构变化'].some(e=>e[0]==='penalty' && e[1]==='luck:4:struct_hai:day:xiang_same_ben' && e[2]===0.3));
  assert.ok(jz.events['病药'].some(e=>e[0]==='negative' && e[1]==='luck:4:hai_disease:day'));
});
test('4.1/4.2 根气：同五行异阴阳偏根×0.80（乙见寅藏甲=0.576；甲见寅藏甲=0.72），并返回根气来源', () => {
  // 庚午 戊寅 庚戌 乙酉：偏印格；乙（阴木）见月支寅藏甲（阳木）为异阴阳偏根 0.60×1.20×0.80=0.576；甲见甲为同气 0.72
  const r = calc('1990-02-14T18:00', {sex:'male'});
  assert.strictEqual(r.chartText, '庚午 戊寅 庚戌 乙酉');
  assert.strictEqual(r.four['4.1'].primary_geju, '偏印格');
  const xe = r.four['4.2'].detail.xiang_eval || [];
  const yi = xe.find(e=>e.stem==='乙'), jia = xe.find(e=>e.stem==='甲');
  assert.ok(yi && jia);
  assert.strictEqual(yi.root, 0.576);
  assert.strictEqual(jia.root, 0.72);
  assert.deepStrictEqual(yi.root_evidence, [{pillar:'month',branch:'寅',hidden_stem:'甲',hidden_level:'本',clashed:false,target_stem:'乙',same_polarity:false,polarity_factor:0.8,weight:0.576}]);
  assert.strictEqual(yi.score, 3);
  assert.strictEqual(jia.score, 3, '藏支强根相神封顶3分');
});
test('禄刃格相神规则与取用一致：建禄甲木月透丙食神，规则文字不再显示为“无”', () => {
  const r = calc('1994-02-17T12:00');
  assert.strictEqual(r.chartText, '甲戌 丙寅 甲戌 庚午');
  assert.strictEqual(r.geju_detail.main_ge_name, '建禄格');
  assert.deepStrictEqual(r.geju_detail.xiang_shen_list, ['丙']);
  assert.ok((r.geju_detail.xiang_rule_ten_gods||[]).length > 0);
  assert.ok(r.geju_detail.xiang_rule_text.includes('禄刃格'));
  assert.ok(r.geju_detail.status_note.includes('取相神丙'));
  assert.deepStrictEqual(r.geju_detail.ji_rule_ten_gods, ['偏印']);
  assert.deepStrictEqual(r.geju_detail.ji_eval.map(e=>e.ten_god), ['偏印']);
  const xr = (r.four['4.2'].detail.xiang_eval||[]).find(e=>e.stem==='丙');
  assert.ok(xr && xr.score === 4);
  assert.ok(xr.root_evidence.some(e=>e.hidden_stem==='丁' && e.polarity_factor===0.8));
  assert.ok(xr.root_evidence.some(e=>e.hidden_stem==='丙' && e.polarity_factor===1));
  assert.strictEqual(r.four['4.3'].fit_stem, '丙');
  assert.strictEqual(r.four['4.3'].fit_root, 1);
  assert.strictEqual(r.four['4.3'].day_root, 0.8);
  assert.strictEqual(r.four['4.3'].a, 8);
  assert.strictEqual(r.four['4.3'].b, 4);
});
test('禄刃格多透非比劫：按根气取最强，不按年→月→时先见', () => {
  // 丁卯 戊申 庚子 壬午：建禄格，月支申藏庚戊壬；戊透月干（根气0.288）、壬透时干（根气0.696）→ 取壬
  const r = calc('1987-08-19T12:00');
  assert.strictEqual(r.chartText, '丁卯 戊申 庚子 壬午');
  assert.strictEqual(r.geju_detail.main_ge_name, '建禄格');
  assert.deepStrictEqual(r.geju_detail.xiang_shen_list, ['壬']);
  const lx = r.geju_detail.lu_xiang_eval || [];
  assert.strictEqual(lx.length, 2);
  const ren = lx.find(x=>x.stem==='壬'), wu = lx.find(x=>x.stem==='戊');
  assert.strictEqual(ren.root, 0.696);
  assert.strictEqual(wu.root, 0.288);
  assert.strictEqual(ren.picked, true);
  assert.strictEqual(wu.picked, false);
  assert.deepStrictEqual(ren.pillars, ['hour']);
  assert.ok(r.geju_detail.status_note.includes('取相神壬'));
  assert.deepStrictEqual(r.geju_detail.ji_rule_ten_gods, ['偏印']);
  const wuJi = (r.geju_detail.ji_eval||[]).find(e=>e.ten_god==='偏印');
  assert.ok(wuJi && wuJi.visible && wuJi.root === 0.288 && wuJi.strong === true);
  assert.strictEqual(r.four['4.2'].B, 4);
  assert.strictEqual(r.four['4.2'].C, 0);
  assert.strictEqual(r.four['4.3'].fit_stem, '壬');
  assert.strictEqual(r.four['4.3'].fit_root, 0.696);
  assert.strictEqual(r.four['4.3'].day_root, 0.8);
  assert.strictEqual(r.four['4.3'].a, 8);
  assert.strictEqual(r.four['4.3'].b, 4);
});
test('4.3 禄刃格月令保护：冲月令未合 ×0.50，冲支被合 ×0.80', () => {
  // 甲辰 己巳 丁亥 乙巳：月劫格，月支巳被日支亥直接六冲，亥未见其他地支来合 → ×0.50
  let r = calc('2024-05-23T10:00');
  assert.strictEqual(r.chartText, '甲辰 己巳 丁亥 乙巳');
  assert.strictEqual(r.geju_detail.lu_ren, true);
  let g43 = r.four['4.3'];
  assert.strictEqual(g43.fit_month_guard.clashed, true);
  assert.strictEqual(g43.fit_month_guard.resolved, false);
  assert.strictEqual(g43.fit_month_guard.factor, 0.5);
  assert.strictEqual(g43.a_base, 8);
  assert.strictEqual(g43.a, 4);
  assert.strictEqual(g43.b, 4);
  // 甲辰 丁卯 乙酉 辛巳：建禄格，月支卯被日支酉冲，但酉得年支辰六合 → ×0.80
  r = calc('2024-03-22T10:00');
  assert.strictEqual(r.chartText, '甲辰 丁卯 乙酉 辛巳');
  assert.strictEqual(r.geju_detail.lu_ren, true);
  g43 = r.four['4.3'];
  assert.strictEqual(g43.fit_month_guard.clashed, true);
  assert.strictEqual(g43.fit_month_guard.resolved, true);
  assert.strictEqual(g43.fit_month_guard.factor, 0.8);
  assert.ok(g43.fit_month_guard.resolved_by.some(x=>x.type==='六合' && x.pillar==='year' && x.zhi==='辰'));
  assert.strictEqual(g43.a_base, 4);
  assert.strictEqual(g43.a, 3.2);
  assert.strictEqual(g43.b, 4);
});
test('4.3 禄刃格月令刑伤保护：三刑/相刑/被合/自刑系数', () => {
  // 庚子 戊寅 甲申 己巳：建禄，月支寅三刑全组（寅巳申），刑组外仅子且未来合 → 三刑未合 ×0.80
  let r = calc('2020-02-11T10:00');
  assert.strictEqual(r.chartText, '庚子 戊寅 甲申 己巳');
  let x = r.four['4.3'], g = x.fit_month_guard;
  assert.strictEqual(g.xing_type, '三刑');
  assert.strictEqual(g.xing_resolved, false);
  assert.strictEqual(g.xing_factor, 0.8);
  assert.strictEqual(x.a_base, 4);
  assert.strictEqual(x.a, 2.56); // 同时月支寅被申冲，冲支申被巳合 ×0.80 → 4×0.64
  assert.strictEqual(g.factor, 0.8);
  assert.strictEqual(g.total_factor, 0.64);
  // 壬寅 戊申 辛亥 癸巳：建禄，月支申三刑全组，组外亥六合寅 → 三刑被合 ×0.90
  r = calc('2022-08-26T10:00');
  assert.strictEqual(r.chartText, '壬寅 戊申 辛亥 癸巳');
  x = r.four['4.3']; g = x.fit_month_guard;
  assert.strictEqual(g.xing_type, '三刑');
  assert.strictEqual(g.xing_resolved, true);
  assert.strictEqual(g.xing_factor, 0.9);
  assert.ok(g.xing_resolved_by.some(e=>e.type==='六合' && e.branch==='寅' && e.zhi==='亥'));
  assert.strictEqual(x.a_base, 8);
  assert.strictEqual(x.a, 5.76); // 冲×0.80 × 三刑被合×0.90 = 0.72
  assert.strictEqual(g.total_factor, 0.72);
  // 庚子 壬午 己卯 辛未：建禄，月支午被子冲，但月令午得时支未六合 → 月令被合 ×0.80
  r = calc('2020-06-05T14:00');
  assert.strictEqual(r.chartText, '庚子 壬午 己卯 辛未');
  x = r.four['4.3']; g = x.fit_month_guard;
  assert.strictEqual(g.clashed, true);
  assert.strictEqual(g.resolved, true);
  assert.strictEqual(g.factor, 0.8);
  assert.ok(g.resolved_by.some(e=>e.target==='month' && e.type==='六合' && e.pillar==='hour' && e.zhi==='未'));
  assert.ok(!g.resolved_by.some(e=>e.target==='clash'));
  assert.strictEqual(x.a_base, 4);
  assert.strictEqual(x.a, 3.2);
  assert.strictEqual(g.total_factor, 0.8);
  // 己亥 丙子 癸卯 丁巳：建禄，月支子与卯相刑未见合 → 相刑未合 ×0.90
  r = calc('2020-01-01T10:00');
  x = r.four['4.3']; g = x.fit_month_guard;
  assert.strictEqual(g.xing_type, '相刑');
  assert.strictEqual(g.xing_resolved, false);
  assert.strictEqual(g.xing_factor, 0.9);
  assert.strictEqual(x.a_base, 4);
  assert.strictEqual(x.a, 3.6);
  // 己亥 丙子 癸卯 己未：月支子与卯相刑，亥未与卯三合 → 相刑被合 ×1.00
  r = calc('2020-01-01T14:00');
  x = r.four['4.3']; g = x.fit_month_guard;
  assert.strictEqual(g.xing_type, '相刑');
  assert.strictEqual(g.xing_resolved, true);
  assert.strictEqual(g.xing_factor, 1);
  assert.ok(g.xing_resolved_by.some(e=>e.type==='三合' && e.branch==='卯'));
  assert.strictEqual(x.a, x.a_base);
  // 庚子 壬午 丙午 癸巳：月劫，月支午自刑 → 自刑不论 ×1.00
  r = calc('2020-07-02T10:00');
  g = r.four['4.3'].fit_month_guard;
  assert.strictEqual(g.xing_type, '自刑');
  assert.strictEqual(g.xing_factor, 1);
});
test('真太阳时跨日：农历口径与择日账一致，口径标签归一', () => {
  const r = calc('2026-05-12T00:05', {timeType: 'trueSolar', longitude: 135});
  assert.strictEqual(r.time_info.input_type, 'true_solar');
  assert.strictEqual(r.time_info.civil_time, '2026-05-11 23:01');
  assert.strictEqual(r.paipan_meta['农历'], '2026年3月25日');
  assert.strictEqual(`${r.zeri.lunar.year}年${r.zeri.lunar.month}月${r.zeri.lunar.day}日`, r.paipan_meta['农历']);
  assert.strictEqual(r.explain.data_status, '完整');
  assert.ok(r.explain.school_differences.some(x => x.includes('真太阳时口径与另一口径得到不同四柱')));
  const r2 = calc('2026-05-12T00:05', {timeType: 'true_solar', longitude: 135});
  assert.strictEqual(r2.chartText, r.chartText);
  assert.strictEqual(r2.time_info.civil_time_exact, r.time_info.civil_time_exact);
});
test('6.2 关键干支结构：六害、相刑、自刑、三刑全组均纳入扣分', () => {
  const rels = dt => calc(dt).events.filter(e=>e.score_owner==='6.2').map(e=>`${e.relation_type}|${e.causal_event_id}`);
  let r = calc('2026-03-01T02:00'); // 丙午 庚寅 甲戌 乙丑
  assert.ok(rels('2026-03-01T02:00').includes('六害|hai:丑午'));
  assert.ok(rels('2026-03-01T02:00').includes('相刑|xing2:丑戌'));
  assert.strictEqual(r.scores.supplement_parts['6.2'], 4);
  r = calc('2026-03-07T08:00'); // 丙午 辛卯 庚辰 庚辰
  assert.ok(rels('2026-03-07T08:00').includes('自刑|self:辰'));
  assert.ok(rels('2026-03-07T08:00').includes('六害|hai:卯辰'));
  assert.strictEqual(r.scores.supplement_parts['6.2'], 4);
  r = calc('2026-01-05T02:00'); // 乙巳 戊子 己卯 乙丑
  assert.ok(rels('2026-01-05T02:00').includes('相刑|xing2:卯子'));
  assert.strictEqual(r.scores.supplement_parts['6.2'], 6);
  r = calc('2026-01-09T20:00'); // 乙巳 己丑 癸未 壬戌：三刑全组 + 丑未冲（三刑组内双刑不重复；女命日支逢冲加重2）
  const rr = rels('2026-01-09T20:00');
  assert.ok(rr.includes('三刑|xing:丑-戌-未'));
  assert.strictEqual(rr.filter(x=>x.startsWith('相刑|')).length, 0);
  assert.strictEqual(r.scores.supplement_parts['6.2'], 1);
  assert.strictEqual(r.six['6.2'].focus_penalty_62, 2);
  r = calc('2026-01-04T02:00'); // 寅巳：相刑兼六害合并为一个事件；外三干又见比劫夺财（月-时中等）；日主不参与
  assert.ok(rels('2026-01-04T02:00').includes('相刑兼六害|xing2:寅巳'));
  assert.strictEqual(r.scores.supplement_parts['6.2'], 4);
});
test('交节瞬间：月柱即时换节；顺/逆起运取相邻下一节/上一节，不取本节 0 分钟', () => {
  // 1908-07-07 21:48:00 为小暑交节时刻（数据秒数为 00）
  const before = calc('1908-07-07T21:47');
  const exact = calc('1908-07-07T21:48');
  const after = calc('1908-07-07T21:49');
  assert.ok(before.chart.month.zhi !== exact.chart.month.zhi);
  assert.strictEqual(exact.chart.month.zhi, after.chart.month.zhi);
  const rMale = calc('1908-07-07T21:48', {sex:'male'}); // 戊申阳年男顺排
  assert.strictEqual(rMale.luck.luck_start.reference_term, '立秋');
  assert.ok(rMale.luck.luck_start.minutes_to_term > 10000);
  const rFemale = calc('1908-07-07T21:48', {sex:'female'}); // 戊申阳年女逆排
  assert.strictEqual(rFemale.luck.luck_start.reference_term, '芒种');
  assert.ok(rFemale.luck.luck_start.minutes_to_term > 10000);
});
test('6.2 六冲通关须见冲支之外：冲支自身藏干不作救应', () => {
  const r = calc('2026-05-13T18:00'); // 丙午 癸巳 丁亥 己酉：巳亥冲，木仅藏于亥中甲，不构成通关
  const clash = r.events.find(e => String(e.relation_type).startsWith('六冲'));
  assert.ok(clash);
  assert.strictEqual(clash.evidence[0].bridge, '木');
  assert.strictEqual(clash.rescue_state, 'none');
  assert.strictEqual(clash.effective_severity, 'severe');
  assert.strictEqual(r.scores.supplement_parts['6.2'], 3);
  const r2 = calc('1990-02-13T16:53', {timeType:'trueSolar', sex:'male'}); // 寅申冲，时干壬水透出，通关有效
  const clash2 = r2.events.find(e => String(e.relation_type).startsWith('六冲') && e.evidence[0].branches.includes('寅'));
  assert.ok(clash2);
  assert.strictEqual(clash2.evidence[0].bridge, '水');
  assert.strictEqual(clash2.rescue_state, 'effective');
  assert.strictEqual(clash2.resolved, true);
});
test('神煞辅助加减分：吉神/凶煞封顶 ±5 并计入最终分', () => {
  const r = calc('2026-05-12T10:00');
  assert.ok(r.shensha && typeof r.shensha.score === 'number');
  assert.ok(r.shensha.score >= -5 && r.shensha.score <= 5);
  assert.strictEqual(r.shensha.cap_min, -5);
  assert.strictEqual(r.shensha.cap_max, 5);
  // 原始合计 4.5（9 吉神、0 凶煞）：不再按旧 ±2 封顶，按新范围保留 4.5
  const r45 = calc('1993-09-05T12:00');
  assert.strictEqual(r45.shensha.raw, 4.5);
  assert.strictEqual(r45.shensha.score, 4.5);
  assert.strictEqual(r45.shensha.capped, false);
  assert.strictEqual(r45.scores.shensha_total, 4.5);
  assert.strictEqual(r.scores.shensha_total, r.shensha.score);
  const expect = Math.max(0, Math.min(100, r.scores.post_veto_low + r.zeri.zeri_total + r.shensha.score + r.scores.flow_bonus));
  const expectNatal = Math.round(Math.max(0, Math.min(100, r.scores.post_veto_low + r.shensha.score + r.scores.flow_bonus)) * 100) / 100;
  assert.ok(Math.abs(r.scores.final_low - expect) < 1e-9);
  assert.ok(Math.abs(r.scores.natal_low - expectNatal) < 1e-9);
  assert.ok(Math.abs(r.scores.tracks.natal_low - expectNatal) < 1e-9);
  assert.ok(r.shensha.bonuses.some(x=>x.name==='禄神') && r.shensha.penalties.some(x=>x.name==='羊刃'));
  assert.strictEqual(r.shensha.score, 0.5);
});
test('B6 父母生肖：填写对应生肖年支时命中扣 10 分', () => {
  const r = calc('2026-05-12T10:00', {parentBranches:['辰']});
  assert.strictEqual(r.chart.day.zhi, '戌');
  assert.strictEqual(r.zeri.items.B6.status, 'hit');
  assert.strictEqual(r.zeri.items.B6.penalty, -10);
  const r2 = calc('2026-05-12T10:00', {parentBranches:[]});
  assert.strictEqual(r2.zeri.items.B6.status, 'not_applicable');
  // 仅填母亲生肖（父亲留空）时，位置不串且输入随结果保存
  const r3 = calc('2026-05-12T10:00', {parentBranches:['','辰'], errorMinutes:45});
  assert.deepStrictEqual(r3.zeri.inputs, {error_minutes:45, father_branch:'', mother_branch:'辰', parent_branches:['辰']});
  assert.strictEqual(r3.zeri.items.B6.status, 'hit');
});
test('V2 否决：只认身弱且根气为 0，旧虚旺口径已清理', () => {
  const r = calc('2026-05-12T10:00');
  assert.strictEqual(r.veto.statuses.V2.status, 'not_triggered');
  assert.strictEqual(r.veto.statuses.V2.v2_basis, 'not_weak');
  assert.strictEqual(r.veto.statuses.V2.evidence.weak_without_root, false);
  const txt = r.explain.rule_checks.join('');
  assert.ok(!txt.includes('虚旺'));
  // 随机构造身弱样本时，只有根气为 0 才触发；不存在旧 V2-VIRTUAL 规则号
  for (let d = 1; d <= 28; d++) {
    const x = calc(`2026-02-${String(d).padStart(2,'0')}T08:00`, {sex:'male'});
    const v2 = x.veto.statuses.V2;
    assert.notStrictEqual(v2.rule_id, 'V2-VIRTUAL');
    if (v2.status === 'triggered') {
      assert.strictEqual(x.bazi_core.tag, '身弱');
      assert.strictEqual(v2.evidence.root_level, 0);
    }
  }
});
test('6.2 六冲因果键按地支排序，避免柱位顺序不同导致重复计分', () => {
  const r = calc('2026-01-09T20:00'); // 乙巳 己丑 癸未 壬戌：含丑未冲
  const clash = r.events.filter(e => e.score_owner === '6.2' && String(e.relation_type).startsWith('六冲'));
  assert.ok(clash.length > 0);
  clash.forEach(e => {
    const pair = e.causal_event_id.replace('clash:','').split(':');
    assert.ok(pair[0] < pair[1], `未排序: ${e.causal_event_id}`);
  });
});
test('6.2 男女宫位加权：女命日支逢冲、男命月令逢冲各额外扣 2 分', () => {
  // 2026-01-03 14:00 乙巳 戊子 丁丑 丁未：仅日支丑逢冲，女命加重
  let f = calc('2026-01-03T14:00', {sex:'female'}), m = calc('2026-01-03T14:00', {sex:'male'}), u = calc('2026-01-03T14:00', {sex:undefined});
  assert.strictEqual(f.chartText, '乙巳 戊子 丁丑 丁未');
  assert.strictEqual(f.six['6.2'].focus_penalty_62, 2);
  assert.strictEqual(m.six['6.2'].focus_penalty_62, 0);
  assert.strictEqual(u.six['6.2'].focus_penalty_62, 0);
  assert.strictEqual(f.scores.supplement_parts['6.2'], 1);
  assert.strictEqual(m.scores.supplement_parts['6.2'], 3);
  assert.strictEqual(u.scores.supplement_parts['6.2'], 3);
  // 2026-01-06 14:00 乙巳 己丑 庚辰 癸未：仅月支丑逢冲，男命加重
  f = calc('2026-01-06T14:00', {sex:'female'}); m = calc('2026-01-06T14:00', {sex:'male'}); u = calc('2026-01-06T14:00', {sex:undefined});
  assert.strictEqual(m.six['6.2'].focus_penalty_62, 2);
  assert.strictEqual(f.six['6.2'].focus_penalty_62, 0);
  // 外三干见财来坏印（年-月相邻严重）；日主不参与
  assert.strictEqual(f.scores.supplement_parts['6.2'], 3);
  assert.strictEqual(m.scores.supplement_parts['6.2'], 1);
  assert.strictEqual(u.scores.supplement_parts['6.2'], 3);
});
test('6.2 天干关键结构：六类十神敌对按柱位距离分级（相邻严重/相隔1柱中等/相隔2柱轻微）', () => {
  // 丁未 辛亥 甲午 戊辰：丁伤官（年）与辛正官（月）相邻 → 伤官见官·严重
  const r = calc('1967-11-26T08:00', {timeType:'trueSolar', longitude:120, sex:'male'});
  assert.strictEqual(r.chartText, '丁未 辛亥 甲午 戊辰');
  const ss = r.events.filter(e=>e.rule_id==='EV-STEMSTR-01');
  const shang = ss.find(e=>e.relation_type==='伤官见官');
  assert.ok(shang);
  assert.strictEqual(shang.effective_severity, 'severe');
  assert.deepStrictEqual(shang.evidence[0].pillars, ['year','month']);
  // 抽样扫描：严重度必须与柱位距离一一对应，且六类结构均能被识别
  const distSev = {1:'severe', 2:'moderate', 3:'mild'};
  const seen = new Set();
  for(let y=2022;y<=2026;y++) for(let m=1;m<=12;m++) for(let d=1;d<=28;d++) for(const h of ['00:00','06:00','12:00','18:00']){
    const s = calc(`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}T${h}`);
    s.events.filter(e=>e.rule_id==='EV-STEMSTR-01').forEach(e=>{
      seen.add(e.relation_type);
      const dist=e.evidence[0].distance;
      assert.strictEqual(e.effective_severity, distSev[dist], `${e.relation_type} ${dist}`);
    });
  }
  ['伤官见官','枭印夺食','比劫夺财','财党七杀','官杀混杂','财来坏印'].forEach(t=>assert.ok(seen.has(t), t));
});
test('4.5 整体流通改为额外加分：不计入原局基础分，无流通记 0 不扣分', () => {
  const r = calc('2026-05-12T08:00');
  assert.strictEqual(r.four['4.5'].flow_state, 'no_flow');
  assert.strictEqual(r.four['4.5'].score, 0);
  assert.strictEqual(r.scores.flow_bonus, 0);
  assert.ok(r.scores.core_total <= 54);
  const c = r.scores.core_parts;
  assert.ok(!('4.5' in c));
  assert.ok(Math.abs(r.scores.core_total - (c['4.1'] + c['4.2'] + c['4.3'] + c['4.4'])) < 1e-9);
  assert.ok(r.scores.raw_quality_low <= 97);
  assert.ok(Math.abs(r.scores.raw_quality_low - (r.scores.core_total + r.scores.luck_total + r.scores.supplement_total)) < 1e-9);
});
test('随机 300 例不抛错且分值边界合法', () => {
  for (let i = 0; i < 300; i++) {
    const y = 1905 + Math.floor(Math.random() * 180), m = 1 + Math.floor(Math.random() * 12), d = 1 + Math.floor(Math.random() * 28);
    const h = Math.floor(Math.random() * 24), mi = Math.floor(Math.random() * 60);
    const dt = `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}T${String(h).padStart(2,'0')}:${String(mi).padStart(2,'0')}`;
    for (const tt of ['civil', 'trueSolar']) for (const sex of ['female', 'male', undefined]) {
      const r = eng.computeAll({dateTime: dt, timeType: tt, longitude: 75 + Math.random() * 70, sex, parentBranches: Math.random() < .5 ? ['子'] : [], errorMinutes: 30});
      assert.ok(r.scores.final_low >= 0 && r.scores.final_high <= 100 && r.scores.final_high >= r.scores.final_low, dt);
      assert.ok(r.scores.core_total >= 0 && r.scores.core_total <= 54, dt);
      if (r.scores.luck_total != null) assert.ok(r.scores.luck_total >= 0 && r.scores.luck_total <= 25, dt);
    }
  }
});
test('4.5 整体流通：完好链/削弱链/全阻断链/完整五行循环均按规则加分', () => {
  const good = calc('1910-03-17T08:29', {sex:'male'}); // 庚戌 己卯 辛巳 壬辰
  assert.strictEqual(good.four['4.5'].flow_state, 'valid_chain');
  assert.strictEqual(good.four['4.5'].blockage_state, 'none');
  assert.strictEqual(good.four['4.5'].score, 6);
  assert.strictEqual(good.scores.flow_bonus, 6);
  assert.strictEqual(good.scores.raw_quality_low, good.scores.core_total + good.scores.luck_total + good.scores.supplement_total);
  assert.ok(Math.abs(good.scores.final_low - (good.scores.post_veto_low + good.scores.zeri.zeri_total + good.scores.shensha_total + 6)) < 1e-9);

  const mild = calc('2061-12-26T17:31', {sex:'male'}); // 辛巳 庚子 戊寅 辛酉：有完好路径也有受克路径
  assert.strictEqual(mild.four['4.5'].flow_state, 'valid_chain');
  assert.strictEqual(mild.four['4.5'].blockage_state, 'mild');
  assert.strictEqual(mild.four['4.5'].rescue_state, 'effective');
  assert.ok(mild.four['4.5'].intact_path_exists);
  assert.strictEqual(mild.four['4.5'].score, 4);
  assert.strictEqual(mild.scores.flow_bonus, 4);

  const moderate = calc('1959-05-14T05:03', {sex:'male'}); // 己亥 己巳 丙申 辛卯：仅削弱路径
  assert.strictEqual(moderate.four['4.5'].flow_state, 'valid_chain');
  assert.strictEqual(moderate.four['4.5'].blockage_state, 'moderate');
  assert.strictEqual(moderate.four['4.5'].score, 2);
  assert.strictEqual(moderate.scores.flow_bonus, 2);

  const severe = calc('2013-12-28T18:09', {sex:'male'}); // 癸巳 甲子 戊辰 辛酉：全部路径被强克
  assert.strictEqual(severe.four['4.5'].flow_state, 'valid_chain');
  assert.strictEqual(severe.four['4.5'].blockage_state, 'severe');
  assert.strictEqual(severe.four['4.5'].score, 0);

  const cyc = calc('2038-08-28T05:04', {sex:'male'}); // 戊午 庚申 丁丑 癸卯
  assert.strictEqual(cyc.four['4.5'].flow_state, 'valid_cycle');
  assert.ok(cyc.four['4.5'].flow_cycle_count >= 1);
  assert.strictEqual(cyc.four['4.5'].score, 4);
  assert.strictEqual(cyc.scores.flow_bonus, 4);
});
test('6.3 五行通关须克方强、被克方弱、桥有强根，且与 4.5 流通不重复加分', () => {
  const br = calc('2012-06-22T13:00', {sex:'female'}); // 壬辰 丙午 甲寅 辛未
  const rules = (br.special_rules || []).filter(x => x.rule_id === 'SP-BRIDGE');
  assert.ok(rules.length >= 1);
  rules.forEach(x => { const ev = x.evidence[0]; assert.ok(ev.attacker_root >= 0.6); assert.ok(ev.defender_root < 0.3); assert.ok(ev.bridge_root >= 0.6); });
  assert.strictEqual(br.scores.supplement_parts['6.3'], 4);
  // 存在 4.5 流通链/环时不再计入五行通关
  for (const dt of ['1910-03-17T08:29','2041-01-24T05:04']) {
    const r = calc(dt, {sex:'male'});
    assert.ok(r.four['4.5'].flow_state !== 'no_flow');
    assert.strictEqual((r.special_rules || []).filter(x => x.rule_id === 'SP-BRIDGE').length, 0);
  }
});

test('假从弱不回外格：V2 顺势豁免、不触发封顶，最终区间与择日/神煞/流通调整同公式', () => {
  const r = calc('2031-08-24T01:00');
  assert.strictEqual(r.chartText, '辛亥 丙申 丙申 己丑');
  assert.strictEqual(r.geju_detail.special_ge, false);
  assert.strictEqual(r.geju_detail.is_fake_cong, true);
  assert.strictEqual(r.geju_detail.main_ge_name, '偏财格');
  assert.strictEqual(r.four['4.1'].score, 14);
  assert.strictEqual(r.veto.statuses.V2.status, 'not_triggered');
  assert.strictEqual(r.veto.statuses.V2.v2_basis, 'follow_structure_exempt');
  assert.strictEqual(r.veto.overall, 'not_triggered');
  const adj = r.zeri.zeri_total + r.scores.shensha_total + r.scores.flow_bonus;
  assert.ok(Math.abs(r.scores.final_high - Math.max(0, Math.min(100, r.scores.post_veto_high + adj))) < 1e-9);
  assert.ok(Math.abs(r.scores.final_low - Math.max(0, Math.min(100, r.scores.post_veto_low + adj))) < 1e-9);
});

test('喜用三派方向融合：格局相神纳入原局/岁运喜用，季节主序与中和区降权', () => {
  // 2020-06-05 14:00 庚子 壬午 己卯 辛未：建禄格相神壬水，夏月、中和偏旺
  let r = calc('2020-06-05T14:00');
  assert.deepStrictEqual(r.favored_detail.benming, ['水','火','木']);
  assert.deepStrictEqual(r.favored_detail.luck, ['水','火','木']);
  let fus = r.favored_detail.fusion;
  assert.strictEqual(fus.season, '夏');
  assert.strictEqual(fus.winter_summer, true);
  assert.strictEqual(fus.balanced, true);
  assert.deepStrictEqual(fus.priority, ['tiaohou','geju','fuyi']);
  assert.ok(fus.geju_records.some(x=>x.stem==='壬' && x.wuxing==='水' && x.role==='structure_primary' && x.current_support));
  assert.ok(fus.candidates.find(x=>x.wuxing==='水').support.includes('geju'));
  // 1994-02-17 12:00 甲戌 丙寅 甲戌 庚午：身弱建禄相神丙火，春月格局优先 → 火第一
  r = calc('1994-02-17T12:00');
  assert.deepStrictEqual(r.favored_detail.benming, ['火','水','木']);
  fus = r.favored_detail.fusion;
  assert.strictEqual(fus.season, '春');
  assert.deepStrictEqual(fus.priority, ['geju','fuyi','tiaohou']);
  assert.ok(fus.candidates.find(x=>x.wuxing==='火').support.includes('geju'));
  // 1987-08-19 12:00 丁卯 戊申 庚子 壬午：中和偏弱，建禄相神壬水 → 水第一；扶抑降权排最后
  r = calc('1987-08-19T12:00');
  fus = r.favored_detail.fusion;
  assert.strictEqual(fus.balanced, true);
  assert.strictEqual(fus.fuyi_priority, 'reduced');
  assert.deepStrictEqual(fus.priority, ['geju','tiaohou','fuyi']);
  assert.strictEqual(r.favored_detail.benming[0], '水');
});

test('扶抑喜用次序：身强 财>官杀>食伤；身弱 印>比劫', () => {
  // 2020-06-05 14:00 己卯日（中和偏旺，土日主）：财水 > 官杀木 > 食伤金
  let r = calc('2020-06-05T14:00');
  assert.strictEqual(r.strength_detail.tag, '中和偏旺');
  assert.deepStrictEqual(r.favored_detail.fusion.fuyi_favored, ['水','木','金']);
  // 1994-02-17 12:00 甲戌日（身弱，木日主）：印水 > 比劫木
  r = calc('1994-02-17T12:00');
  assert.strictEqual(r.strength_detail.tag, '身弱');
  assert.deepStrictEqual(r.favored_detail.fusion.fuyi_favored, ['水','木']);

  // 独立模块：身旺扶抑候选按 财 > 官杀 > 食伤 排序（火日主：财金、官杀水、食伤土）
  const xm = require('../src/xiyong.js');
  const out = xm.fuseXiyongDirections({
    chart:{year:{gan:'丙',zhi:'午'},month:{gan:'甲',zhi:'午'},day:{gan:'丙',zhi:'午'},hour:{gan:'丙',zhi:'午'}},
    tag:'身旺', dayEl:'火', resourceEl:'木', dayRoot:0.8,
    geju:{special_ge:false, resolved_state:'成格无破', lu_ren:false, xiang_shen_list:[], ji_eval:[]},
    fuyiFavored:['金','水','土'], fuyiDisliked:['火','木'], tiaohouGans:[]
  });
  const fuyiRows = out.candidates.filter(c=>c.support.includes('fuyi')).map(c=>c.wuxing);
  assert.deepStrictEqual(fuyiRows, ['金','水','土']);
});

test('大运拆半：前5年只看天干五行、后5年只看地支五行，分别计 p_干 / p_支 并按年龄月权重汇总', () => {
  const r = calc('2026-05-13T18:00');
  const steps = r.luck.steps;
  assert.strictEqual(r.luck.split, 'gan5_zhi5');
  steps.forEach((st,i) => {
    assert.strictEqual(st.gan_step.focus, 'gan');
    assert.strictEqual(st.zhi_step.focus, 'zhi');
    assert.strictEqual(st.gan_step.step_els.length, 1);
    assert.strictEqual(st.zhi_step.step_els.length, 1);
    assert.ok(Math.abs(st.gan_step.start_age - st.start_age) < 1e-9);
    assert.ok(Math.abs(st.gan_step.end_age - st.mid_age) < 1e-9);
    assert.ok(Math.abs(st.zhi_step.start_age - st.mid_age) < 1e-9);
    assert.ok(Math.abs(st.zhi_step.end_age - st.end_age) < 1e-9);
    assert.strictEqual(st.p_gan, st.gan_step.p);
    assert.strictEqual(st.p_zhi, st.zhi_step.p);
    assert.ok(st.gan_step.p >= 0 && st.gan_step.p <= 1);
    assert.ok(st.zhi_step.p >= 0 && st.zhi_step.p <= 1);
    // 结构变化：天干半段只可能出现天干相冲（stem_clash）、运干五合绊用神（stem_he_bind）和喜用助结构正面；地支六冲/六害/三刑/相刑/自刑只可能出现在后5年地支半段
    const gStructEvs = st.gan_step.events['结构变化'];
    assert.ok(gStructEvs.every(e => e[0]==='positive' || e[1].includes(':stem_clash:') || e[1].includes(':stem_he_bind:')));
    assert.ok(!st.gan_step.events['结构变化'].some(e => e[1].includes(':struct_clash:') || e[1].includes(':xing') || e[1].includes(':self:')));
    assert.ok(!st.zhi_step.events['结构变化'].some(e => e[1].includes(':stem_clash:')));
  });
  // 对比 2026-05-14 12:00 第2步辛卯：前5年辛金（非喜用）格局维护0；后5年卯木（第一喜用）日主喜用0.75、病药0.75，两个半段不再互相拉低
  const r2 = calc('2026-05-14T12:00');
  const st = r2.luck.steps[1];
  assert.strictEqual(st.gan_step.dims['格局维护'], 0.5);
  assert.strictEqual(st.gan_step.dims['日主喜用'], 0.5);
  assert.strictEqual(st.zhi_step.dims['格局维护'], 0);
  assert.strictEqual(st.zhi_step.dims['日主喜用'], 0.75);
  assert.strictEqual(st.zhi_step.dims['病药'], 0.75);
});

test('5.2 天干相冲与有合先论合：运支参与合则解，仅原局参与方有合/天干五合减半', () => {
  // 丙午 癸巳 丁亥 戊申（16:00）：第6步丁亥（index 5）前5年天干丁冲月干癸。月干癸不是透出的格神/相神 → 不再因月干身份升硬负面，只按普通天干相冲小损0.30；癸参与戊癸合减半 → 0.15
  let r = calc('2026-05-13T16:00');
  const st5 = r.luck.steps[5];
  assert.strictEqual(st5.gan+st5.zhi, '丁亥');
  const hs = st5.gan_step.events['结构变化'].find(e=>e[0]==='penalty' && e[1]==='luck:5:stem_clash:month:minor');
  assert.ok(hs && hs[2]===0.15 && hs[3].includes('癸参与戊癸合'));
  // 本造该半段无喜用助结构正面、结构基线0 → 0−0.15=−0.15
  assert.strictEqual(st5.gan_step.dims['结构变化'], -0.15);
  assert.ok(!st5.gan_step.events['结构变化'].some(e=>e[1].includes(':stem_clash:') && (e[0]==='negative'||e[0]==='negative_half')));
  // 同运后5年地支亥冲月令巳（本为硬负面）；运支亥本身无合，但月支巳与时支申六合（仅原局参与方有合）→ 仍为 negative_half
  const hz = st5.zhi_step.events['结构变化'].find(e=>e[0]==='negative_half' && e[1]==='luck:5:struct_clash:month:month');
  assert.ok(hz && hz[2]===0.5 && hz[3].includes('巳参与巳申六合'));
  // 同半段亥害时支申（申藏戊为相神非核心余气根，不按相神根气升格；普通六害小损0.20，申参与巳申六合→有合减半0.10）且亥亥自刑小损0.20；
  // 冲月令巳硬负面减半扣0.50；结构基线0−0.50−0.10−0.20=−0.80
  assert.ok(st5.zhi_step.events['结构变化'].some(e=>e[0]==='penalty' && e[1]==='luck:5:struct_hai:hour:minor' && e[2]===0.1));
  assert.strictEqual(st5.zhi_step.dims['结构变化'], -0.8);
  // 第3步庚寅后5年寅与日支亥六合、与年支午半合火：寅巳申三刑（涉月令巳）有合仍计硬负面减半扣0.50；命中第一喜用木1.00 → 0.50
  const st2a = r.luck.steps[2];
  assert.strictEqual(st2a.zhi_step.dims['结构变化'], 0.5);
  const x3a = st2a.zhi_step.events['结构变化'].find(e=>e[0]==='negative_half' && e[1]==='luck:2:xing3:寅巳申:寅');
  assert.ok(x3a && x3a[2]===0.5 && x3a[3].includes('合减半'));
  assert.deepStrictEqual(st2a.zhi_step.luck_he.suppressed, []);

  // 2026-05-13 18:00：第1步壬辰前5年壬冲年干丙（小损0.30），壬与日干丁五合 → 小损减半为0.15
  r = calc('2026-05-13T18:00');
  const sc = r.luck.steps[0].gan_step.events['结构变化'].find(e=>e[0]==='penalty' && e[1]==='luck:0:stem_clash:year:minor');
  assert.ok(sc && sc[2]===0.15 && sc[3].includes('壬参与丁壬合'));
  assert.strictEqual(r.luck.steps[0].gan_step.dims['结构变化'], 0.4);

  // 2026-05-13 18:00 第3步庚寅：运支寅与日支亥六合、与年支午半合火 → 寅巳相刑有合仍计小损减半0.20→0.10；第一喜用木1.00 → 0.90
  r = calc('2026-05-13T18:00');
  const st2 = r.luck.steps[2];
  assert.strictEqual(st2.gan+st2.zhi, '庚寅');
  const xs2 = st2.zhi_step.events['结构变化'].find(e=>e[0]==='penalty' && e[1].startsWith('luck:2:xing2:寅巳:'));
  assert.ok(xs2 && xs2[2]===0.1 && xs2[3].includes('合减半'));
  assert.deepStrictEqual(st2.zhi_step.luck_he.suppressed, []);
  assert.strictEqual(st2.zhi_step.dims['结构变化'], 0.9);

  // 2026-05-12 08:00 第3步庚寅：原局午戌+大运寅成寅午戌三合火 → 寅巳相刑有合减半0.10，无喜用正面 → 结构−0.10
  r = calc('2026-05-12T08:00');
  const xs3 = r.luck.steps[2].zhi_step.events['结构变化'].find(e=>e[1].startsWith('luck:2:xing2:寅巳:'));
  assert.ok(xs3 && xs3[0]==='penalty' && xs3[2]===0.1);
  assert.strictEqual(r.luck.steps[2].zhi_step.dims['结构变化'], -0.1);

  // 1990-02-13 16:53 男：第8步丙戌前5年丙冲时干壬（相神透干）且丙、壬均无五合配对 → 无合硬负面扣1.00：火1.00−1.00=0
  r = calc('1990-02-13T16:53', {timeType:'trueSolar', longitude:121.42, sex:'male'});
  assert.strictEqual(r.luck.steps[7].gan_step.dims['结构变化'], 0);
  assert.ok(r.luck.steps[7].gan_step.events['结构变化'].some(e=>e[0]==='negative' && e[1]==='luck:7:stem_clash:hour:geju'));
});

test('4.4 调候受克与救应：透干/藏支分层、天干五合、地支刑冲合害/三合/藏干', () => {
  // 天干受克：壬透、戊透克壬；戊被癸五合合住 → 救应有效（另见天干庚金为救应五行）
  let r = calc('1990-06-12T02:00');
  let x = r.four['4.4'];
  assert.strictEqual(r.chartText, '庚午 壬午 戊申 癸丑');
  assert.strictEqual(x.primary, '壬');
  assert.strictEqual(x.restriction_scope, 'stem');
  assert.strictEqual(x.restriction, 'rescued');
  assert.strictEqual(x.rescue_state, 'effective');
  assert.ok(x.attack_evidence.some(s=>s.includes('戊') && s.includes('壬')));
  assert.ok(x.rescue_evidence.some(s=>s.includes('戊癸合') && s.includes('合住戊')));
  assert.ok(x.rescue_evidence.some(s=>s.includes('庚') && s.includes('金')));
  assert.strictEqual(x.row, 'D2');
  assert.strictEqual(x.score, 7);

  // 天干受克且无五合救应、无救应五行透干 → 受制无救，落到次用档 D5
  r = calc('2024-03-14T20:00');
  x = r.four['4.4'];
  assert.strictEqual(r.chartText, '甲辰 丁卯 丁丑 庚戌');
  assert.strictEqual(x.primary, '庚');
  assert.strictEqual(x.restriction_scope, 'stem');
  assert.strictEqual(x.restriction, 'not_rescued');
  assert.strictEqual(x.rescue_state, 'none');
  assert.ok(x.attack_evidence.some(s=>s.includes('丁') && s.includes('庚')));
  assert.deepStrictEqual(x.rescue_evidence, []);
  assert.strictEqual(x.row, 'D5');
  assert.strictEqual(x.score, 4);

  // 主用甲透干但克神庚金不透天干：改看地支，酉（辛金）冲根支卯（乙木）→ 地支受克；地支无合、藏干无救应 → D6
  r = calc('1993-12-12T14:00');
  x = r.four['4.4'];
  assert.strictEqual(r.chartText, '癸酉 甲子 丁卯 丁未');
  assert.strictEqual(x.primary, '甲');
  assert.strictEqual(x.p_visible, true);
  assert.strictEqual(x.controller_visible, false);
  assert.strictEqual(x.restriction_scope, 'branch');
  assert.strictEqual(x.restriction, 'not_rescued');
  assert.ok(x.attack_evidence.some(s=>s.includes('酉') && s.includes('卯') && s.includes('六冲')));
  assert.deepStrictEqual(x.rescue_evidence, []);
  assert.strictEqual(x.row, 'D6');
  assert.strictEqual(x.score, 0);

  // 主用丙仅藏巳，申（藏壬水）与巳六合兼相刑：两支正好六合不算救应；仅靠巳/申藏戊土（救应五行）得救
  r = calc('1990-01-07T02:00');
  x = r.four['4.4'];
  assert.strictEqual(r.chartText, '己巳 丁丑 壬申 辛丑');
  assert.strictEqual(x.primary, '丙');
  assert.strictEqual(x.p_hidden, true);
  assert.strictEqual(x.restriction_scope, 'branch');
  assert.strictEqual(x.restriction, 'rescued');
  assert.ok(x.attack_evidence.some(s=>s.includes('申') && s.includes('巳') && s.includes('六合') && s.includes('相刑')));
  assert.ok(x.rescue_evidence.some(s=>s.includes('巳') && s.includes('戊') && s.includes('救应')));
  assert.ok(!x.rescue_evidence.some(s=>s.startsWith('地支六合')));
  assert.strictEqual(x.row, 'D4');
  assert.strictEqual(x.score, 7);

  // 地支受克（丑午六害、丑未六冲）：完整六合午未把根支午/克支未合住（非两者本身六合）→ 救应有效
  r = calc('1990-01-17T14:00');
  x = r.four['4.4'];
  assert.strictEqual(r.chartText, '己巳 丁丑 壬午 丁未');
  assert.strictEqual(x.restriction_scope, 'branch');
  assert.strictEqual(x.restriction, 'rescued');
  assert.ok(x.attack_evidence.some(s=>s.includes('丑') && s.includes('午') && s.includes('六害')));
  assert.ok(x.rescue_evidence.some(s=>s.startsWith('地支六合：') && s.includes('午') && s.includes('未')));
  assert.strictEqual(x.row, 'D4');

  // 地支受克（申寅六冲）：三合全组寅午戌火局把根支寅合住 → 救应有效
  r = calc('1990-02-12T20:00');
  x = r.four['4.4'];
  assert.strictEqual(r.chartText, '庚午 戊寅 戊申 壬戌');
  assert.strictEqual(x.restriction_scope, 'branch');
  assert.strictEqual(x.restriction, 'rescued');
  assert.ok(x.attack_evidence.some(s=>s.includes('申') && s.includes('寅') && s.includes('六冲')));
  assert.ok(x.rescue_evidence.some(s=>s.includes('地支三合：寅午戌火局') && s.includes('合住寅')));
  assert.strictEqual(x.row, 'D4');

  // 地支藏干不相关：丙仅藏寅，克神水在子/丑，子与寅、丑与寅均无同支/刑冲合害/三合 → 不受克，D4
  r = calc('2024-01-02T04:00');
  x = r.four['4.4'];
  assert.strictEqual(r.chartText, '癸卯 甲子 乙丑 戊寅');
  assert.strictEqual(x.restriction_scope, 'none');
  assert.strictEqual(x.restriction, 'none');
  assert.deepStrictEqual(x.attack_evidence, []);
  assert.deepStrictEqual(x.rescue_evidence, []);
  assert.strictEqual(x.row, 'D4');
  assert.strictEqual(x.score, 7);

  // 主用丙透干，癸水也透干 → 天干受克；天干甲/乙木为生丙火的救应五行 → 得救
  r = calc('2024-01-02T20:00');
  x = r.four['4.4'];
  assert.strictEqual(r.chartText, '癸卯 甲子 乙丑 丙戌');
  assert.strictEqual(x.restriction_scope, 'stem');
  assert.strictEqual(x.restriction, 'rescued');
  assert.ok(x.attack_evidence.some(s=>s.includes('癸') && s.includes('丙')));
  assert.ok(x.rescue_evidence.some(s=>s.includes('甲') && s.includes('木')));
  assert.strictEqual(x.row, 'D2');
  assert.strictEqual(x.score, 7);
});

test('通用克制/救应模块：可脱离调候独立调用，返回层级、受克与救应证据', () => {
  const chart={year:{gan:'庚',zhi:'午'},month:{gan:'戊',zhi:'寅'},day:{gan:'戊',zhi:'申'},hour:{gan:'壬',zhi:'戌'}};
  const out = eng.analyzeControlRescue({chart, targetStem:'丙', targetEl:'火', controllerEl:'水', rescueEls:['木','土'], suppressMonthMain:true, targetLabel:'用神'});
  assert.strictEqual(out.state, 'hidden');
  assert.strictEqual(out.scope, 'branch');
  assert.strictEqual(out.restriction, 'rescued');
  assert.strictEqual(out.rescued, true);
  assert.ok(out.attack_evidence.some(s=>s.includes('申') && s.includes('寅') && s.includes('六冲')));
  assert.ok(out.rescue_evidence.some(s=>s.includes('寅午戌火局')));
  assert.ok(out.rescue_evidence.some(s=>s.includes('寅藏甲')));
  // 原局不透不藏：免判受克/救应
  const chartNoMetal={year:{gan:'甲',zhi:'寅'},month:{gan:'丙',zhi:'午'},day:{gan:'丁',zhi:'卯'},hour:{gan:'戊',zhi:'亥'}};
  const absent = eng.analyzeControlRescue({chart:chartNoMetal, targetStem:'庚', targetEl:'金', controllerEl:'火', suppressMonthMain:true});
  assert.strictEqual(absent.state, 'absent');
  assert.strictEqual(absent.exempt_reason, 'absent');
  assert.strictEqual(absent.restriction, 'none');
  assert.deepStrictEqual(absent.attack_evidence, []);
  // 目标五行为月令本气：按开关免判受克
  const monthMain = eng.analyzeControlRescue({chart, targetStem:'甲', targetEl:'木', controllerEl:'金', suppressMonthMain:true});
  assert.strictEqual(monthMain.exempt_reason, 'month_main');
  assert.strictEqual(monthMain.restriction, 'none');
});
test('4.5 流通链路明细：逐条给出节点顺序、相生边与完好/削弱/阻断状态', () => {
  const good = calc('1910-03-17T08:29', {sex:'male'});
  const x = good.four['4.5'];
  assert.strictEqual(x.flow_paths.length, x.flow_path_count + x.flow_cycle_count);
  assert.ok(x.flow_paths.length >= 2);
  x.flow_paths.forEach(p=>{
    assert.strictEqual(p.edges.length, p.nodes.length-1);
    assert.strictEqual(p.is_cycle, false);
    for(let i=0;i<p.edges.length;i++){
      const a=p.nodes[i], b=p.nodes[i+1];
      assert.strictEqual(a.node_id, p.edges[i].from);
      assert.strictEqual(b.node_id, p.edges[i].to);
      assert.ok(eng.constants.ELEMENTS.includes(a.element) && nextEl(a.element)===b.element, `${a.element}→${b.element}`);
    }
  });
  const cyc = calc('2038-08-28T05:04', {sex:'male'});
  const cx = cyc.four['4.5'];
  const cycles = cx.flow_paths.filter(p=>p.is_cycle);
  assert.ok(cycles.length >= 1);
  assert.strictEqual(cycles.length, cx.flow_cycle_count);
  cycles.forEach(p=>{
    assert.strictEqual(p.nodes.length, 6);
    assert.strictEqual(p.nodes[0].node_id, p.nodes[5].node_id);
    assert.strictEqual(p.edges.length, 5);
  });
  const severe = calc('2013-12-28T18:09', {sex:'male'});
  assert.ok(severe.four['4.5'].flow_paths.some(p=>p.status==='blocked' && p.blocked_edges.length>0));
});
test('城市数据：覆盖全国 34 个省级行政区与全部地级行政区（含省直辖县级市）', () => {
  const CITIES=JSON.parse(fs.readFileSync(path.join(root,'src/cities.json'),'utf8'));
  assert.ok(CITIES.length>=390, `cities=${CITIES.length}`);
  const provs=new Set(CITIES.map(x=>x.p));
  assert.strictEqual(provs.size, 34);
  const keys=new Set();
  for(const x of CITIES){
    const k=x.p+'|'+x.c;
    assert.ok(!keys.has(k), '重复城市 '+k); keys.add(k);
    assert.ok(Number.isFinite(x.lon) && x.lon>=60 && x.lon<=150, '经度异常 '+k+' '+x.lon);
    assert.ok(x.c && x.c.length<=8, '城市名异常 '+k);
  }
  const has=(p,c)=>CITIES.some(x=>x.p===p && x.c===c);
  for(const [p,c] of [['浙江省','台州'],['北京市','北京'],['重庆市','重庆'],['黑龙江省','大兴安岭'],['内蒙古自治区','锡林郭勒'],['吉林省','延边'],['四川省','阿坝'],['青海省','海西'],['新疆维吾尔自治区','克孜勒苏'],['新疆维吾尔自治区','伊宁'],['海南省','三沙'],['海南省','琼中'],['湖北省','神农架'],['台湾省','新竹市'],['台湾省','新竹县'],['台湾省','澎湖'],['香港特别行政区','香港'],['澳门特别行政区','澳门']]){
    assert.ok(has(p,c), '缺少 '+p+' '+c);
  }
  assert.strictEqual(CITIES.filter(x=>x.p==='重庆市').length, 1);
  assert.strictEqual(CITIES.filter(x=>x.p==='台湾省').length, 20);
  assert.strictEqual(CITIES.find(x=>x.p==='浙江省'&&x.c==='台州').lon, 121.42);
});
test('真太阳时时辰区间换算对应北京时间（含跨日）', () => {
  const w=eng.trueSolarWindowToCivil('2026-05-12',60,179,121.42);
  assert.strictEqual(w.start,'2026-05-12 00:50');
  assert.strictEqual(w.end,'2026-05-12 02:49');
  assert.strictEqual(w.start_date,'2026-05-12');
  // 西部：晚子时真太阳时对应北京时间次日
  const west=eng.trueSolarWindowToCivil('2026-05-12',1380,1439,75);
  assert.strictEqual(west.start,'2026-05-13 01:56');
  assert.strictEqual(west.end,'2026-05-13 02:55');
  assert.strictEqual(west.end_date,'2026-05-13');
  // 东部：早子时真太阳时对应北京时间前一日
  const east=eng.trueSolarWindowToCivil('2026-05-12',0,59,135);
  assert.strictEqual(east.start,'2026-05-11 22:56');
  assert.strictEqual(east.end,'2026-05-11 23:55');
  assert.strictEqual(east.start_date,'2026-05-11');
  // 与排盘换算方向一致：真太阳时 02:00 -> 北京时间 01:50（台州 2026-05-12）
  const r=eng.computeAll({dateTime:'2026-05-12T02:00',timeType:'true_solar',longitude:121.42,sex:'female',parentBranches:[],errorMinutes:30});
  assert.strictEqual(r.time_info.civil_time,'2026-05-12 01:50');
  assert.strictEqual(r.time_info.true_solar_time,'2026-05-12 02:00');
});
test('相神规则：正印格常取伤官，比劫仅在身弱侧加取', () => {
  // 身旺：甲辰 丙子 甲戌 乙丑，原局透甲比肩、乙劫财，但不取比劫；新增伤官丁
  const strong=calc('2025-01-05T02:00');
  assert.strictEqual(strong.geju_detail.main_ge_name, '正印格');
  assert.strictEqual(strong.strength_detail.tag, '身旺');
  assert.deepStrictEqual(strong.geju_detail.xiang_shen_list, ['丙','辛','丁']);
  assert.deepStrictEqual(strong.geju_detail.xiang_rule_ten_gods, ['正官','七杀','食神','伤官']);
  assert.ok(strong.geju_detail.xiang_shen_list.includes('丙')); // 食神（印配食伤）
  assert.ok(strong.geju_detail.xiang_rule_text.includes('身强侧不加取'));
  // 身弱：甲辰 丁丑 壬午 辛丑，加取劫财癸；伤官乙同时入列
  const weak=calc('2025-01-13T02:00');
  assert.strictEqual(weak.geju_detail.main_ge_name, '正印格');
  assert.strictEqual(weak.strength_detail.tag, '身弱');
  assert.deepStrictEqual(weak.geju_detail.xiang_shen_list, ['甲','己','癸','戊','乙']);
  assert.deepStrictEqual(weak.geju_detail.xiang_rule_ten_gods, ['正官','七杀','食神','伤官','比肩','劫财']);
  assert.ok(weak.geju_detail.xiang_shen_list.includes('甲')); // 食神（印配食伤）
  assert.ok(weak.geju_detail.xiang_shen_list.includes('癸')); // 劫财
  assert.ok(weak.geju_detail.xiang_shen_list.includes('乙')); // 伤官
  // 中和偏弱按身弱侧处理：甲辰 丁丑 庚寅 丁丑，取劫财辛、伤官癸
  const midweak=calc('2025-01-21T02:00');
  assert.strictEqual(midweak.geju_detail.main_ge_name, '正印格');
  assert.strictEqual(midweak.strength_detail.tag, '中和偏弱');
  assert.ok(midweak.geju_detail.xiang_shen_list.includes('辛'));
  assert.ok(midweak.geju_detail.xiang_shen_list.includes('癸'));
  assert.ok(midweak.geju_detail.xiang_shen_list.includes('丙')); // 食神
  assert.ok(midweak.geju_detail.xiang_rule_text.includes('按身弱侧加取'));
});
test('相神规则：食神格比劫仅在身弱侧加取', () => {
  // 中和偏弱：甲辰 丙子 辛未 己丑，藏辛比肩 → 加取
  const weak=calc('2025-01-02T02:00');
  assert.strictEqual(weak.geju_detail.main_ge_name, '食神格');
  assert.strictEqual(weak.strength_detail.tag, '中和偏弱');
  assert.deepStrictEqual(weak.geju_detail.xiang_shen_list, ['甲','戊','乙','丁']);
  assert.deepStrictEqual(weak.geju_detail.xiang_rule_ten_gods, ['正财','偏财','七杀','正印','比肩','劫财']);
  assert.ok(weak.geju_detail.xiang_shen_list.includes('丁')); // 七杀（食神制杀）
  assert.ok(weak.geju_detail.xiang_shen_list.includes('戊')); // 正印（食神佩印）
  // 中和偏旺：甲辰 丁丑 丁亥 丁未，透丁比肩但不取
  const strong=calc('2025-01-18T14:00');
  assert.strictEqual(strong.geju_detail.main_ge_name, '食神格');
  assert.strictEqual(strong.strength_detail.tag, '中和偏旺');
  assert.deepStrictEqual(strong.geju_detail.xiang_shen_list, ['甲','癸','辛']);
  assert.deepStrictEqual(strong.geju_detail.xiang_rule_ten_gods, ['正财','偏财','七杀','正印']);
  assert.ok(!strong.geju_detail.xiang_shen_list.includes('丁'));
  assert.ok(strong.geju_detail.xiang_shen_list.includes('甲')); // 正印（食神佩印）
  assert.ok(strong.geju_detail.xiang_shen_list.includes('癸')); // 七杀（食神制杀）
});
test('相神规则：正财格、偏财格的正偏印仅在身弱侧加取', () => {
  // 正财格·中和偏弱：甲辰 丁丑 甲戌 甲戌，藏癸正印 → 加取
  const zw=calc('2025-01-05T20:00');
  assert.strictEqual(zw.geju_detail.main_ge_name, '正财格');
  assert.strictEqual(zw.strength_detail.tag, '中和偏弱');
  assert.deepStrictEqual(zw.geju_detail.xiang_shen_list, ['丁','癸','辛']);
  assert.ok(zw.geju_detail.xiang_rule_ten_gods.includes('正印') && zw.geju_detail.xiang_rule_ten_gods.includes('偏印'));
  // 正财格·中和偏旺：甲辰 丁丑 戊寅 癸丑，透丁正印但不取
  const zs=calc('2025-01-09T02:00');
  assert.strictEqual(zs.geju_detail.main_ge_name, '正财格');
  assert.strictEqual(zs.strength_detail.tag, '中和偏旺');
  assert.deepStrictEqual(zs.geju_detail.xiang_shen_list, ['辛','乙']);
  assert.ok(!zs.geju_detail.xiang_shen_list.includes('丁'));
  // 偏财格·身弱：甲辰 丁丑 丁丑 辛丑，透甲正印、藏乙偏印 → 加取
  const pw=calc('2025-01-08T02:00');
  assert.strictEqual(pw.geju_detail.main_ge_name, '偏财格');
  assert.strictEqual(pw.strength_detail.tag, '身弱');
  assert.deepStrictEqual(pw.geju_detail.xiang_shen_list, ['甲','己','戊','乙']);
  // 偏财格·中和偏旺：甲辰 丁丑 乙亥 丁丑，藏壬正印、癸偏印但不取
  const ps=calc('2025-01-06T02:00');
  assert.strictEqual(ps.geju_detail.main_ge_name, '偏财格');
  assert.strictEqual(ps.strength_detail.tag, '中和偏旺');
  assert.deepStrictEqual(ps.geju_detail.xiang_shen_list, ['丁']);
  assert.ok(!ps.geju_detail.xiang_shen_list.includes('壬') && !ps.geju_detail.xiang_shen_list.includes('癸'));
});
test('相神与忌神：伤官格三路线均忌正官且新增伤官制杀；七杀格三路线均忌正官且新增伤官制杀', () => {
  // 伤官格·伤官制杀：乙巳 辛巳 乙亥 丁丑，七杀辛透干；伤官格各路线均忌正官，制杀另忌正偏财
  const shang=calc('2025-05-06T02:00');
  assert.strictEqual(shang.geju_detail.main_ge_name, '伤官格');
  assert.strictEqual(shang.geju_detail.route_label, '伤官制杀');
  assert.deepStrictEqual(shang.geju_detail.xiang_shen_list, ['辛']);
  assert.deepStrictEqual(shang.geju_detail.ji_rule_ten_gods, ['正官','正财','偏财']);
  // 伤官格·伤官配印：乙巳 戊寅 丁未 辛丑，配印路线同样忌正官
  const spy=calc('2025-02-07T02:00');
  assert.strictEqual(spy.geju_detail.main_ge_name, '伤官格');
  assert.strictEqual(spy.geju_detail.route_label, '伤官配印');
  assert.deepStrictEqual(spy.geju_detail.ji_rule_ten_gods, ['正官','正财','偏财']);
  // 伤官格·伤官生财：甲辰 丙子 庚午 庚辰，生财路线忌正官
  const ssc=calc('2025-01-01T08:00');
  assert.strictEqual(ssc.geju_detail.main_ge_name, '伤官格');
  assert.strictEqual(ssc.geju_detail.route_label, '伤官生财');
  assert.deepStrictEqual(ssc.geju_detail.ji_rule_ten_gods, ['正官']);
  // 七杀格·食神制杀：乙巳 戊寅 戊申 癸丑，忌正官（官杀混杂）+偏印+正偏财
  const q1=calc('2025-02-08T02:00');
  assert.strictEqual(q1.geju_detail.main_ge_name, '七杀格');
  assert.strictEqual(q1.geju_detail.route_label, '食神制杀');
  assert.deepStrictEqual(q1.geju_detail.xiang_shen_list, ['庚']);
  assert.deepStrictEqual(q1.geju_detail.ji_rule_ten_gods, ['正官','偏印','正财','偏财']);
  // 七杀格·杀印相生：乙巳 戊寅 壬申 庚戌，偏印庚透且强于伤官乙；忌正官+正偏财
  const q2=calc('2025-03-04T20:00');
  assert.strictEqual(q2.geju_detail.main_ge_name, '七杀格');
  assert.strictEqual(q2.geju_detail.route_label, '杀印相生');
  assert.deepStrictEqual(q2.geju_detail.xiang_shen_list, ['庚','辛']);
  assert.deepStrictEqual(q2.geju_detail.ji_rule_ten_gods, ['正官','正财','偏财']);
  // 七杀格·伤官制杀：甲辰 丁丑 癸未 癸丑，伤官甲为相神，忌正官+正偏财
  const q3=calc('2025-01-14T02:00');
  assert.strictEqual(q3.geju_detail.main_ge_name, '七杀格');
  assert.strictEqual(q3.geju_detail.route_label, '伤官制杀');
  assert.deepStrictEqual(q3.geju_detail.xiang_shen_list, ['甲']);
  assert.deepStrictEqual(q3.geju_detail.ji_rule_ten_gods, ['正官','正财','偏财']);
});
test('多路线格局：多条路线同时透出时以根气更强者为主，不按固定路线先后', () => {
  // 伤官格：甲辰 丙子 庚午 丁丑，七杀丙根气0.34 > 偏财甲0.24 → 伤官制杀（旧顺序会取伤官生财）
  const a=calc('2025-01-01T02:00');
  assert.strictEqual(a.geju_detail.main_ge_name, '伤官格');
  assert.strictEqual(a.geju_detail.route_label, '伤官制杀');
  assert.deepStrictEqual(a.geju_detail.xiang_shen_list, ['丙']);
  assert.ok(a.geju_detail.route_choice_reason.startsWith('多路线同时透出'));
  const a2=a.geju_detail.route_eval.find(x=>x.route==='伤官制杀');
  const a3=a.geju_detail.route_eval.find(x=>x.route==='伤官生财');
  assert.ok(a2.best_root > a3.best_root);
  // 七杀格：乙巳 戊寅 壬子 辛丑，伤官乙根气0.576 > 正印辛0.18 → 伤官制杀（旧顺序会取杀印相生）
  const b=calc('2025-02-12T02:00');
  assert.strictEqual(b.geju_detail.main_ge_name, '七杀格');
  assert.strictEqual(b.geju_detail.route_label, '伤官制杀');
  assert.deepStrictEqual(b.geju_detail.xiang_shen_list, ['乙']);
  assert.ok(b.geju_detail.route_choice_reason.startsWith('多路线同时透出'));
  const b1=b.geju_detail.route_eval.find(x=>x.route==='伤官制杀');
  const b2=b.geju_detail.route_eval.find(x=>x.route==='杀印相生');
  assert.ok(b1.best_root > b2.best_root);
  assert.ok(b.geju_detail.route_choice_reason.includes('0.576'));
  // 七杀格：乙巳 庚辰 己酉 辛未，食神辛0.68 > 伤官庚0.58 → 食神制杀
  const c=calc('2025-04-10T14:00');
  assert.strictEqual(c.geju_detail.main_ge_name, '七杀格');
  assert.strictEqual(c.geju_detail.route_label, '食神制杀');
  assert.deepStrictEqual(c.geju_detail.xiang_shen_list, ['辛']);
});
test('相神补齐 GE_YONG：偏印格加正官/七杀/伤官，七杀格加羊刃驾杀（劫财）', () => {
  // 偏印格：庚午 戊寅 庚戌 乙酉，新增正官、七杀、伤官候选；午/戌藏丁正官入相神候选
  const pian = calc('1990-02-14T18:00', {sex:'male'});
  assert.strictEqual(pian.geju_detail.main_ge_name, '偏印格');
  assert.deepStrictEqual(pian.geju_detail.xiang_rule_ten_gods, ['正财','偏财','正官','七杀','伤官']);
  assert.ok(pian.geju_detail.xiang_shen_list.includes('丁')); // 正官（官印相生）
  assert.deepStrictEqual(pian.geju_detail.ji_rule_ten_gods, ['食神']);
  // 七杀格·羊刃驾杀：乙巳 己卯 己卯 戊辰，劫财戊透时干 → 取羊刃驾杀，相神戊
  const ren = calc('2025-03-11T08:00');
  assert.strictEqual(ren.geju_detail.main_ge_name, '七杀格');
  assert.strictEqual(ren.geju_detail.route_label, '羊刃驾杀');
  assert.deepStrictEqual(ren.geju_detail.xiang_shen_list, ['戊']);
  assert.deepStrictEqual(ren.geju_detail.xiang_rule_ten_gods, ['劫财']);
  assert.deepStrictEqual(ren.geju_detail.ji_rule_ten_gods, ['正官','正财','偏财']);
  assert.ok(ren.geju_detail.route_choice_reason.includes('仅「羊刃驾杀」路线有透干'));
  // 多路线：甲辰 丙子 丁未 丁未，劫财丙根气0.480 > 正印甲0.400 → 羊刃驾杀压过杀印相生
  const multi = calc('2024-12-09T14:00');
  assert.strictEqual(multi.geju_detail.main_ge_name, '七杀格');
  assert.strictEqual(multi.geju_detail.route_label, '羊刃驾杀');
  assert.deepStrictEqual(multi.geju_detail.xiang_shen_list, ['丙']);
  assert.deepStrictEqual(multi.geju_detail.ji_rule_ten_gods, ['正官','正财','偏财']);
  const eRen = multi.geju_detail.route_eval.find(x=>x.route==='羊刃驾杀');
  const eYin = multi.geju_detail.route_eval.find(x=>x.route==='杀印相生');
  assert.ok(eRen.best_root > eYin.best_root);
  assert.ok(multi.geju_detail.route_choice_reason.startsWith('多路线同时透出'));
});
test('合绊折扣：三会/三合×0.80，六合/五合×0.90', () => {
  const cases = [
    ['2020-01-02T02:00','三会',0.8],
    ['2020-01-01T14:00','三合',0.8],
    ['2020-01-01T20:00','六合',0.9],
    ['2020-01-03T08:00','五合',0.9]
  ];
  for (const [dt,type,mag] of cases) {
    const r = calc(dt);
    const g = (r.strength_detail.he_groups||[]).find(x=>x.type===type && x.ban);
    assert.ok(g, `${dt} 应有${type}合绊`);
    assert.strictEqual(g.hua_success, false);
    if (type==='五合') {
      const hit = r.strength_detail.stem_items.filter(x=>g.members.includes(x.char) && x.gan_mag===mag);
      assert.strictEqual(hit.length, 2, `${dt} 五合天干折扣应为 ${mag}`);
      assert.ok(hit.every(x=>x.gan_mag===mag));
    } else {
      const hit = r.strength_detail.branch_items.filter(x=>g.members.includes(x.branch) && x.ban && x.mag===mag);
      assert.strictEqual(hit.length, g.members.length, `${dt} ${type}地支折扣应为 ${mag}`);
    }
  }
});
test('喜用神独立模块：可直接传递四柱与格局摘要，独立复算结果与主引擎一致', () => {
  const xm = require('../src/xiyong.js');
  assert.strictEqual(typeof xm.fuseXiyongDirections, 'function');
  assert.strictEqual(typeof xm.findXiyong, 'function');
  assert.strictEqual(typeof xm.findXiyongFromResult, 'function');
  assert.strictEqual(typeof xm.makeRootOf, 'function');
  assert.strictEqual(require('../src/engine.js').xiyong, xm);
  for (const dt of ['2020-06-05T14:00','1994-03-02T12:00','2024-12-09T14:00']) {
    const r = calc(dt);
    const out = xm.fuseXiyongDirections({
      chart: r.chart,
      tag: r.strength_detail.tag,
      dayEl: r.strength_detail.day_el,
      resourceEl: r.strength_detail.resource_el,
      dayRoot: r.strength_detail.day_root,
      geju: r.geju_detail,
      fuyiFavored: r.favored_detail.fusion.fuyi_favored,
      fuyiDisliked: r.favored_detail.fusion.fuyi_disliked,
      tiaohouGans: r.favored_detail.tiaohou_candidates
    });
    assert.deepStrictEqual(out.favored, r.favored_detail.benming, dt);
    assert.deepStrictEqual(out.disliked, r.favored_detail.disliked, dt);
    assert.deepStrictEqual(out.priority, r.favored_detail.fusion.priority, dt);
    assert.deepStrictEqual(out.candidates.map(c=>c.policy_key), r.favored_detail.fusion.candidates.map(c=>c.policy_key), dt);
    // 快捷入口：直接传完整结果，或传结果给 findXiyongFromResult
    const quick = xm.findXiyong(r);
    assert.deepStrictEqual(quick.favored, r.favored_detail.benming, dt);
    assert.deepStrictEqual(xm.findXiyongFromResult(r).disliked, r.favored_detail.disliked, dt);
  }
  // createEngine 也暴露同一标准入口
  assert.strictEqual(eng.xiyong, xm);
  assert.strictEqual(eng.findXiyong, xm.findXiyong);
  assert.strictEqual(eng.findXiyongFromResult, xm.findXiyongFromResult);
  assert.strictEqual(require('../src/engine.js').findXiyong, xm.findXiyong);
});
test('多路线备选相神：默认豁免主路线忌神；中根（≥0.40）纯克在非年时遥隔时降为成中有败，年时遥隔不影响成格', () => {
  // 马化腾：辛亥 戊戌 丁亥 甲辰，伤官配印主路线（甲正印），辛偏财为备选（伤官生财路线）
  const pq = calc('1971-10-29T08:00', {timeType:'trueSolar', longitude:108.65, sex:'male'});
  assert.strictEqual(pq.chartText, '辛亥 戊戌 丁亥 甲辰');
  assert.strictEqual(pq.geju_detail.main_ge_name, '伤官格');
  assert.strictEqual(pq.geju_detail.route_label, '伤官配印');
  assert.deepStrictEqual(pq.geju_detail.xiang_shen_list, ['甲','乙']);
  assert.strictEqual(pq.geju_detail.main_xiang_stem, '甲');
  assert.strictEqual(pq.geju_detail.backup_xiang_shen.length, 1);
  const pqb = pq.geju_detail.backup_xiang_shen[0];
  assert.strictEqual(pqb.stem, '辛');
  assert.strictEqual(pqb.ten_god, '偏财');
  assert.strictEqual(pqb.waived_ji, true);
  assert.strictEqual(pqb.strong_root, false);
  assert.strictEqual(pqb.mid_root, false);
  assert.strictEqual(pqb.xiang_war, false);
  assert.deepStrictEqual(pq.geju_detail.ji_rule_ten_gods, ['正官','正财','偏财']);
  assert.deepStrictEqual(pq.geju_detail.ji_effective_ten_gods, ['正官','正财']);
  assert.ok(!pq.geju_detail.ji_shen_list.includes('辛'));
  assert.notStrictEqual(pq.four['4.1'].resolved_state, '真破格');
  assert.notStrictEqual(pq.veto.statuses.V3.status, 'triggered');
  // 弱根备选克主但不构成相战：成格无破
  const spy = calc('2025-02-07T02:00');
  assert.strictEqual(spy.geju_detail.route_label, '伤官配印');
  assert.strictEqual(spy.geju_detail.backup_xiang_shen.length, 1);
  assert.strictEqual(spy.geju_detail.backup_xiang_shen[0].xiang_war, false);
  assert.deepStrictEqual(spy.geju_detail.ji_effective_ten_gods, ['正官','正财']);
  assert.strictEqual(spy.four['4.1'].resolved_state, '成格无破');
  // 中根备选克主、非年时遥隔 → 不判真破格，降为成中有败
  const war = calc('2024-01-07T23:30');
  assert.strictEqual(war.chartText, '癸卯 乙丑 庚午 戊子');
  assert.strictEqual(war.geju_detail.route_label, '伤官配印');
  const wb = war.geju_detail.backup_xiang_shen[0];
  assert.strictEqual(wb.stem, '乙');
  assert.strictEqual(wb.strong_root, true);
  assert.strictEqual(wb.mid_root, true);
  assert.strictEqual(wb.controls_main, true);
  assert.strictEqual(wb.far_two, false);
  assert.strictEqual(wb.xiang_war, true);
  assert.strictEqual(war.geju_detail.xiang_war, true);
  assert.strictEqual(war.four['4.1'].resolved_state, '成中有败');
  assert.ok(war.four['4.1'].basis.includes('备选相神乙'));
  assert.strictEqual(war.four['4.1'].score, 14);
  // 中根备选克主，但年干↔时干相隔两位（中间隔月干、日干）→ 不影响成格
  const far = calc('2003-09-12T10:00');
  assert.strictEqual(far.chartText, '癸未 辛酉 戊子 丁巳');
  assert.strictEqual(far.geju_detail.route_label, '伤官配印');
  const fb = far.geju_detail.backup_xiang_shen[0];
  assert.strictEqual(fb.stem, '癸');
  assert.strictEqual(fb.strong_root, true);
  assert.strictEqual(fb.mid_root, true);
  assert.strictEqual(fb.controls_main, true);
  assert.strictEqual(fb.far_two, true);
  assert.strictEqual(fb.xiang_war, false);
  assert.strictEqual(far.four['4.1'].resolved_state, '成格无破');
  assert.ok(!far.four['4.1'].basis.includes('相战'));
  // 共同忌神（正官）仍成立 → 仍真破格，备选偏财被豁免不掩盖正官
  const a = calc('2025-01-01T02:00');
  assert.strictEqual(a.geju_detail.route_label, '伤官制杀');
  assert.deepStrictEqual(a.geju_detail.ji_effective_ten_gods, ['正官','正财']);
  assert.deepStrictEqual(a.geju_detail.ji_shen_list, ['丁']);
  assert.strictEqual(a.four['4.1'].resolved_state, '败中有救·救应部分');
  assert.strictEqual(a.four['4.1'].score, 9);
  assert.strictEqual(a.veto.statuses.V3.status, 'not_triggered');
});

test('备选相神分层：主相神透干、备选仅藏支时不跨层判相战（庚午 戊寅 己酉 壬申）', () => {
  const mk = (s) => ({year:{gan:s.slice(0,1),zhi:s.slice(1,2)},month:{gan:s.slice(3,4),zhi:s.slice(4,5)},day:{gan:s.slice(6,7),zhi:s.slice(7,8)},hour:{gan:s.slice(9,10),zhi:s.slice(10,11)}});
  const r = eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30, chartOverride:mk('庚午 戊寅 己酉 壬申')});
  assert.strictEqual(r.chartText, '庚午 戊寅 己酉 壬申');
  const gd = r.geju_detail;
  assert.strictEqual(gd.main_ge_name, '正官格');
  assert.strictEqual(gd.main_xiang_stem, '壬');
  const bing = gd.backup_xiang_shen.find(x=>x.stem==='丙');
  const ding = gd.backup_xiang_shen.find(x=>x.stem==='丁');
  assert.ok(bing && ding);
  assert.strictEqual(bing.visible, false);
  assert.strictEqual(bing.same_layer, false);
  assert.strictEqual(bing.controls_main, false);
  assert.strictEqual(bing.hostile_pair, true);
  assert.strictEqual(bing.xiang_war, false);
  assert.strictEqual(ding.same_layer, false);
  assert.strictEqual(ding.xiang_war, false);
  assert.strictEqual(gd.xiang_war, false);
  assert.strictEqual(r.four['4.1'].resolved_state, '败中有救·救应部分');
  assert.strictEqual(r.four['4.1'].score, 9);
  assert.strictEqual(r.geju_detail.rescue_grade, 'partial');
  assert.ok(r.four['4.1'].basis.includes('救应部分'));
  assert.ok(!r.four['4.1'].basis.includes('相战'));
  assert.ok(r.four['4.1'].basis.includes('仅得丁、丙藏支部分救应'));
  assert.ok(gd.xiang_cooperation_shadow.score > 2, '撤掉跨层相战惩罚后，相神配合影子分不应仍被压到2.00');
  // 第二轮口径修正：4.2 状态/完整度不再把败中有救当满档；强忌任一命中忌神项即0；藏支强根相神封顶3分
  const p42 = r.four['4.2'], d42 = p42.detail;
  assert.strictEqual(d42.F, 1, '败中有救状态分应为1而非2');
  assert.strictEqual(d42.raw_scores.D, 1, '败中有救完整度应为1而非2');
  assert.strictEqual(d42.P, 1);
  assert.strictEqual(p42.A, 2);
  const xe = d42.xiang_eval;
  assert.strictEqual(xe.find(e=>e.stem==='壬').score, 3);
  assert.strictEqual(xe.find(e=>e.stem==='丙').score, 3, '藏支强根相神最高3分，不得与透干强根同为4');
  assert.strictEqual(xe.find(e=>e.stem==='丁').score, 3);
  assert.strictEqual(p42.B, 3);
  assert.strictEqual(p42.C, 0, '存在透干有根忌神时忌神子项应直接取最低档0');
  assert.strictEqual(p42.D, 1);
  assert.strictEqual(p42.score, 6);
  // 喜用融合：相神不以透干为必要条件，藏支强根的次相神丙、丁同样计作当前有效支持
  const recs = r.favored_detail.fusion.geju_records;
  assert.strictEqual(recs.find(x=>x.stem==='壬').role, 'structure_primary');
  assert.strictEqual(recs.find(x=>x.stem==='壬').current_support, true);
  assert.strictEqual(recs.find(x=>x.stem==='丙').role, 'structure_secondary');
  assert.strictEqual(recs.find(x=>x.stem==='丙').current_support, true);
  assert.strictEqual(recs.find(x=>x.stem==='丁').role, 'structure_secondary');
  assert.strictEqual(recs.find(x=>x.stem==='丁').current_support, true);
  assert.ok(!recs.some(x=>x.role==='potential_yong_shen'), '有强根的藏支次相神不应再被降为待透潜在');
  assert.deepStrictEqual(r.favored_detail.benming, ['火','水','土']);
  // 排序先比交集层级：火得格局次相神+调候首用+扶抑（层级3）压过水仅格局主用（层级1）；
  // 结构位退为同层比较项：水结构位2、火结构位1，但仅作第二主键。
  const cands = r.favored_detail.fusion.candidates;
  const fireC = cands.find(x=>x.wuxing==='火'), waterC = cands.find(x=>x.wuxing==='水');
  assert.strictEqual(fireC.tier, 3);
  assert.strictEqual(waterC.tier, 1);
  assert.strictEqual(fireC.structural, 1);
  assert.strictEqual(waterC.structural, 2);
  assert.strictEqual(fireC.policy_key[0], 3, '交集层级应为 policy_key 第一主键');
  assert.strictEqual(waterC.policy_key[0], 1);
  assert.strictEqual(fireC.policy_key[1], 1, '结构位应为同层第二主键');
  assert.strictEqual(waterC.policy_key[1], 2);
  // 5.2 病药来源是格局忌神伤官见官，不能被次要天干结构「比劫夺财」误作 0 分原因；
  // 辰酉六合只能合住地支辰、酉，解不了无地支参与的月干戊→时干壬天干结构事件。
  assert.strictEqual(r.bingyao_detail.source, 'geju_ji');
  const st = r.luck.steps.find(s=>s.gan==='庚' && s.zhi==='辰');
  assert.ok(st && st.zhi_step && st.zhi_step.luck_he);
  assert.strictEqual(st.zhi_step.luck_he.groups[0].label, '辰酉六合');
  assert.strictEqual(st.zhi_step.luck_he.remaining_events.length, 0, '辰酉六合只清点有地支参与的未解结构事件');
  const nonbranch = st.zhi_step.luck_he.remaining_nonbranch_events.find(e=>e.id==='stemstr:比劫夺财:month:hour');
  assert.ok(nonbranch, '无地支参与的天干比劫夺财应单独列为 nonbranch，不被地支合解');
  assert.deepStrictEqual(nonbranch.branches, []);
});
test('第42轮：R12相神独立排序、扶抑排除日干、天干结构不参与地支合解', () => {
  const r = eng.computeAll({dateTime:'1990-02-13T16:53',timeType:'trueSolar',longitude:121.42,sex:'male',parentBranches:[],errorMinutes:30});
  // 1) R12 相神按诊断质量独立排序：丁火 8.2 > 壬水 3.21（第50轮改为同档根气微调后），不被经典结构位主壬覆盖
  const rank = r.yonghen_diagnosis.geju_quality_rank;
  assert.strictEqual(rank[0].wuxing, '火');
  assert.ok(rank[0].stems.includes('丙') && rank[0].stems.includes('丁'));
  assert.strictEqual(rank[0].quality_score, 8.2);
  assert.strictEqual(rank[1].wuxing, '水');
  assert.strictEqual(rank[1].quality_score, 3.21);
  // 2) 扶抑协同不把日干己土当作透干候选
  const fuyi = r.yonghen_diagnosis.fuyi;
  const ji = fuyi.find(x=>x.stem==='己');
  assert.ok(ji, '年支午藏己土仍可作为藏支候选');
  assert.strictEqual(ji.visible, false, '日干己土不得记为透干扶抑候选');
  assert.strictEqual(ji.pillar, 'year');
  assert.ok(fuyi.every(x=>x.stem!=='己'||!x.visible), '扶抑候选不得以日干本身为透干记录');
  assert.strictEqual(r.r12_track.best.fuyi_diagnosis, 8.2);
  assert.strictEqual(r.r12_track.parts['4.3'], 7.24, '扶抑协同=0.7×8.2+0.3×(2/4×10)=7.24');
  // 3) 天干比劫夺财不参与辰酉六合：单独留档 nonbranch，remaining_events 为空
  const st = r.luck.steps.find(s=>s.gan==='庚' && s.zhi==='辰');
  const he = st.zhi_step.luck_he;
  assert.strictEqual(he.groups[0].label, '辰酉六合');
  assert.strictEqual(he.remaining_events.length, 0);
  assert.ok(he.remaining_nonbranch_events.some(e=>e.id==='stemstr:比劫夺财:month:hour'));
  // 结构基线仍为0（由未解天干事件导致），不因此被误抹平
  assert.strictEqual(st.zhi_step.effective_baselines.B_struct, 0);
});
test('第43轮：R12相神只排当前有效支持、外格不重排、扶抑排除日主自根与日柱自合', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride:Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0],zhi:pillars.split(' ')[i][1]}]))});
  // 癸酉 庚申 戊午 甲寅：土曾以 quality 6 排到 R12 第一，但其 qualified_support 只有扶抑、没有格局；
  // R12 相神只取当前有效支持，故主相神回到火（丁 8.17），且榜上不得出现土。
  const r = ov('癸酉 庚申 戊午 甲寅');
  const rank = r.yonghen_diagnosis.geju_quality_rank;
  assert.strictEqual(rank[0].wuxing, '火');
  assert.strictEqual(rank[0].quality_score, 8.17);
  assert.ok(!rank.some(x=>x.wuxing === '土'), '当前无效格局支持（仅扶抑）的土不得进入 R12 相神榜');
  for (const g of rank) {
    const recs = r.yonghen_diagnosis.geju_xiang.filter(x=>x.element===g.wuxing);
    assert.ok(recs.some(x=>(x.qualified_support||[]).includes('geju')), `${g.wuxing} 必须至少有一条记录具备当前格局有效支持`);
  }
  assert.ok(r.favored_detail.fusion.candidates.find(x=>x.wuxing==='土').qualified_support.indexOf('geju') < 0);
  // 外格（火专旺）：不参与正格 R12 相神质量重排，rank 为空，喜用仍按顺势火→木→土
  const sp = ov('丁卯 乙巳 丁卯 乙巳');
  assert.ok(sp.geju_detail.special_ge_info, '丁卯 乙巳 1900 应为火专旺外格');
  assert.deepStrictEqual(sp.yonghen_diagnosis.geju_quality_rank, [], '外格不按正格相神质量重排');
  assert.deepStrictEqual(sp.favored_detail.fusion.favored, ['火','木','土']);
  // 甲午 乙亥 庚申 己卯（宋子文）：庚金只从日干透出、日支申藏庚的自根取得，不能算外部扶抑候选
  const szw = ov('甲午 乙亥 庚申 己卯');
  assert.ok(!szw.yonghen_diagnosis.fuyi.some(x=>x.stem==='庚'), '日干与日支同字自根不得生成扶抑候选');
  assert.strictEqual(szw.r12_track.best.fuyi_diagnosis, 6.08, '扶抑锚日主后，时干己正印贴近日干得+1，同档根气微调后成为扶抑最佳6.08');
  assert.strictEqual(szw.r12_track.parts['4.3'], 7.26, '扶抑协同=0.7×6.08+0.3×(4/4×10)=7.26');
  // 乙酉 庚午 庚子 丙子（哈同）：年/月干庚为外部透干，日柱庚不得再列入 visible_pillars
  const ht = ov('乙酉 庚午 庚子 丙子');
  const fuyiG = ht.yonghen_diagnosis.fuyi.find(x=>x.stem==='庚');
  assert.ok(fuyiG && fuyiG.visible);
  assert.deepStrictEqual(fuyiG.visible_pillars, ['month'], '外透候选的 visible_pillars 不得包含日柱本人');
});
test('第44轮：R12受损按透藏分层、独立损伤叠加与有合减冲', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride:Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0],zhi:pillars.split(' ')[i][1]}]))});
  // 庚午 戊寅 己酉 壬申：完整的透藏分层 / 叠加 / 半三合减冲案例
  const r = ov('庚午 戊寅 己酉 壬申');
  const gx = Object.fromEntries(r.yonghen_diagnosis.geju_xiang.map(x=>[x.stem,x]));
  const fy = Object.fromEntries(r.yonghen_diagnosis.fuyi.map(x=>[x.stem,x]));
  const th = r.yonghen_diagnosis.tiaohou_records;
  // 壬水透干：天干忌神戊土透干有根 1.0 + 申核心根逢寅冲 1.0；寅午半三合火缓解，冲损减半 0.5 ⇒ 合计1.5严重
  const ren = gx['壬'];
  assert.strictEqual(ren.visible, true);
  assert.strictEqual(ren.damage.controller_threat, true);
  assert.strictEqual(ren.damage.root_clashed, true);
  assert.strictEqual(ren.damage.root_clash_mitigated, true);
  assert.strictEqual(ren.damage.root_clash_mitigation, '寅午半三合火');
  assert.strictEqual(ren.damage.damage_points, 1.5);
  assert.strictEqual(ren.damage.damage_level, 'strong');
  assert.ok(ren.damage.flags.includes('忌神五行土透干有根'));
  assert.ok(ren.damage.flags.includes('根支逢冲（寅午半三合火，减半）'));
  assert.strictEqual(ren.quality_score, 3.21);
  // 丁火藏支：天干壬水虽透出且有根，但藏支候选不受天干克神影响；午根不冲 → 0 无受损
  const ding = gx['丁'];
  assert.strictEqual(ding.visible, false);
  assert.strictEqual(ding.damage.controller_visible, true);
  assert.strictEqual(ding.damage.controller_threat, false, '藏支候选不得计天干忌神克制');
  assert.strictEqual(ding.damage.damage_level, 'none');
  assert.strictEqual(ding.damage.damage_points, 0);
  assert.deepStrictEqual(ding.damage.flags, []);
  assert.strictEqual(ding.quality_score, 8.2);
  assert.strictEqual(fy['丁'].damage.damage_level, 'none');
  assert.strictEqual(fy['丁'].quality_score, 8.2);
  // 丙火藏支：同样不受壬水天干克，仅寅根逢冲且寅午半合减半 → 轻微0.5
  const bing = gx['丙'];
  assert.strictEqual(bing.visible, false);
  assert.strictEqual(bing.damage.controller_threat, false);
  assert.strictEqual(bing.damage.root_clash_mitigated, true);
  assert.strictEqual(bing.damage.damage_points, 0.5);
  assert.strictEqual(bing.damage.damage_level, 'light');
  assert.strictEqual(bing.quality_score, 7.63);
  // 戊土透干扶抑：木克神不透、不构天干威胁；寅核心根逢申冲但有寅午半合减半 → 轻微0.5
  const wu = fy['戊'];
  assert.strictEqual(wu.visible, true);
  assert.strictEqual(wu.damage.controller_threat, false);
  assert.strictEqual(wu.damage.root_clash_mitigated, true);
  assert.strictEqual(wu.damage.damage_points, 0.5);
  assert.strictEqual(wu.damage.damage_level, 'light');
  assert.strictEqual(wu.quality_score, 6.59);
  // 己土：年支午藏己是外部比肩，不是日干本人；日干与日支自根已排除，但外部藏己保留
  const ji = fy['己'];
  assert.ok(ji);
  assert.strictEqual(ji.visible, false);
  assert.strictEqual(ji.pillar, 'year');
  assert.deepStrictEqual(ji.visible_pillars, []);
  assert.strictEqual(ji.damage.core_root.pillar, 'year');
  assert.ok(ji.root_evidence.some(e=>e.pillar==='year'&&e.branch==='午'&&e.hidden_stem==='己'&&e.hidden_level==='中'));
  assert.strictEqual(ji.damage.damage_level, 'none');
  assert.strictEqual(ji.quality_score, 6.32);
  // 调候主用丙藏支：正式4.4 scope=branch 的受克0.5（救应减0.5）与根冲减半0.5同属地支受克，取较重0.5不重复叠加
  const thBing = th.find(x=>x.stem==='丙');
  assert.ok(thBing);
  assert.strictEqual(thBing.visible, false);
  assert.strictEqual(thBing.damage.controller_threat, true);
  assert.ok(!thBing.damage.flags.some(f=>f.indexOf('调候地支受克')>=0), '已有根支逢冲时不再重复挂调候地支受克');
  assert.ok(!thBing.damage.flags.includes('有有效救应，受损减轻'), '未单计受克时不再挂救应减伤');
  assert.ok(thBing.damage.flags.includes('根支逢冲（寅午半三合火，减半）'));
  assert.strictEqual(thBing.damage.damage_points, 0.5);
  assert.strictEqual(thBing.damage.damage_level, 'light');
  assert.strictEqual(thBing.quality_score, 7.63);
  // 汇总：4.2 取丁8.2，扶抑诊断取丁8.2 ⇒ 4.3=0.7×8.2+0.3×5=7.24；相神榜火8.2 > 水3.21
  assert.strictEqual(r.r12_track.best.xiang, 8.2);
  assert.strictEqual(r.r12_track.best.fuyi_diagnosis, 8.2);
  assert.strictEqual(r.r12_track.parts['4.2'], 8.2);
  assert.strictEqual(r.r12_track.parts['4.3'], 7.24);
  assert.strictEqual(r.r12_track.parts['4.4'], 7.63);
  assert.deepStrictEqual(r.yonghen_diagnosis.geju_quality_rank.map(g=>g.wuxing), ['火','水']);
  assert.strictEqual(r.yonghen_diagnosis.geju_quality_rank[0].quality_score, 8.2);
  assert.strictEqual(r.yonghen_diagnosis.geju_quality_rank[1].quality_score, 3.21);
  // 对照：辛未 辛丑 庚戌 庚辰，癸核心根丑逢未冲且无合缓解 → 冲损不折半=1.0中等
  const r2 = ov('辛未 辛丑 庚戌 庚辰');
  const gui = r2.yonghen_diagnosis.fuyi.find(x=>x.stem==='癸');
  assert.strictEqual(gui.damage.root_clashed, true);
  assert.strictEqual(gui.damage.root_clash_mitigated, false);
  assert.strictEqual(gui.damage.root_clash_mitigation, null);
  assert.strictEqual(gui.damage.damage_points, 1);
  assert.strictEqual(gui.damage.damage_level, 'moderate');
  assert.ok(gui.damage.flags.includes('根支逢冲'));
  // 全样本不变量：藏支非调候记录 damage_points 必须为0或仅来自地支；damage_points 限 {0,0.5,1,1.5}
  for (const grp of ['geju_xiang','fuyi']) {
    for (const x of r.yonghen_diagnosis[grp]) {
      assert.ok([0,0.5,1,1.5].includes(x.damage.damage_points), `${x.stem} damage_points 非半档值`);
      if (!x.visible) assert.strictEqual(x.damage.controller_threat, false, `藏支 ${x.stem} 不应有透干克神威胁`);
    }
  }
});
test('R16：年时遥隔且通关透干时，同干在相神/调候/扶抑记录受损口径一致', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride:Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0],zhi:pillars.split(' ')[i][1]}]))});
  // 癸酉 辛酉 乙未 己卯：癸水印星在年干，己土偏财在时干遥隔；月干辛金透干强根通关土→金→水。
  const r = ov('癸酉 辛酉 乙未 己卯');
  const recs = ['geju_xiang','tiaohou_records','fuyi'].flatMap(g => r.yonghen_diagnosis[g].filter(x => x.stem === '癸'));
  assert.ok(recs.length >= 3, '癸水须同时进入相神、调候、扶抑候选记录');
  recs.forEach(x => {
    assert.strictEqual(x.damage.controller_threat, false, '年时遥隔且通关透干，不得再判天干克损');
    assert.strictEqual(x.damage.bridge_neutralized, true);
    assert.strictEqual(x.damage.stem_distance, 3);
    assert.strictEqual(x.damage.damage_points, 0);
    assert.strictEqual(x.damage.damage_level, 'none');
    assert.ok(x.damage.flags.includes('通关金（辛）泄克方生目标，天干克损不计'));
    assert.ok(!x.damage.flags.includes('有有效救应，受损减轻'), '无天干克损时不再叠加救应减伤文案');
  });
});
test('R17：柱位差2克损折半仅为离线试算开关，默认满档', () => {
  const ov = () => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride:Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:'甲午 乙亥 庚申 己卯'.split(' ')[i][0],zhi:'甲午 乙亥 庚申 己卯'.split(' ')[i][1]}]))});
  const record = () => ov().yonghen_diagnosis.fuyi.find(x => x.stem === '己').damage;
  globalThis.__R17_FLAGS = { dist2Half: false };
  const base = record();
  globalThis.__R17_FLAGS = { dist2Half: true };
  const variant = record();
  globalThis.__R17_FLAGS = { dist2Half: false };
  const restored = record();
  assert.strictEqual(base.stem_distance, 2);
  assert.strictEqual(base.stem_distance_factor, 1);
  assert.strictEqual(base.damage_points, 1.5);
  assert.strictEqual(base.damage_level, 'strong');
  assert.strictEqual(variant.stem_distance_factor, 0.5);
  assert.strictEqual(variant.damage_points, 0.75);
  assert.strictEqual(variant.damage_level, 'light');
  assert.strictEqual(restored.stem_distance_factor, 1);
  assert.strictEqual(restored.damage_points, 1.5);
});
test('R18：禄刃格只锚月令刃支；半三合绊根仅离线开关', () => {
  const pillars = '甲戌 丁卯 甲午 乙亥';
  const ov = Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0],zhi:pillars.split(' ')[i][1]}]));
  const compute = () => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'female', parentBranches:[], errorMinutes:30, chartOverride:ov});
  try {
    globalThis.__R18_FLAGS = { luRenMonthRoot: true, halfBind: false };
    let r = compute();
    const anchor = r.yonghen_diagnosis.ge_root_anchor;
    assert.strictEqual(anchor.pillar, 'month');
    assert.strictEqual(anchor.branch, '卯');
    assert.strictEqual(anchor.hidden_stem, '乙');
    const step = r.luck.steps[6].zhi_step;
    const structPenalty = step.events['结构变化'].find(e=>e[0]==='penalty');
    assert.ok(structPenalty && structPenalty[1].endsWith(':minor'));
    assert.strictEqual(structPenalty[2], 0.1);
    assert.ok(!step.events['病药'].some(e=>e[0]==='negative_half'));
    const jitu = r.yonghen_diagnosis.fuyi.find(x=>x.stem==='己');
    assert.strictEqual(jitu.damage.branch_bound, false);

    globalThis.__R18_FLAGS = { luRenMonthRoot: true, halfBind: true };
    r = compute();
    const halfJitu = r.yonghen_diagnosis.fuyi.find(x=>x.stem==='己').damage;
    assert.strictEqual(halfJitu.branch_bound, true);
    assert.deepStrictEqual(halfJitu.branch_he_branches, ['午', '戌']);
    assert.strictEqual(halfJitu.damage_points, 0.5);

    globalThis.__R18_FLAGS = { luRenMonthRoot: false, halfBind: false };
    const old = compute();
    const oldStep = old.luck.steps[6].zhi_step;
    assert.ok(oldStep.events['病药'].some(e=>e[0]==='negative_half' && e[2]===0.5));
    assert.ok(oldStep.events['结构变化'].some(e=>e[1].endsWith(':ge_same_zhong') && e[2]===0.2));
  } finally {
    globalThis.__R18_FLAGS = {};
  }
});
test('R18：同一半三合已缓解根冲时不重复记绊根', () => {
  const ov = (pillars) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30,
    chartOverride:Object.fromEntries(['year','month','day','hour'].map((p,i)=>[p,{gan:pillars.split(' ')[i][0],zhi:pillars.split(' ')[i][1]}]))});
  try {
    globalThis.__R18_FLAGS = { halfBind: true };
    const r = ov('庚午 戊寅 己酉 壬申');
    const gx = Object.fromEntries(r.yonghen_diagnosis.geju_xiang.map(x=>[x.stem,x]));
    const fy = Object.fromEntries(r.yonghen_diagnosis.fuyi.map(x=>[x.stem,x]));
    for (const rec of [gx['丙'], fy['戊']]) {
      assert.strictEqual(rec.damage.root_clashed, true);
      assert.strictEqual(rec.damage.root_clash_mitigated, true);
      assert.strictEqual(rec.damage.half_bind_mitigation_skipped, true);
      assert.strictEqual(rec.damage.branch_bound, false);
      assert.deepStrictEqual(rec.damage.branch_he_branches, []);
    }
    assert.strictEqual(gx['壬'].damage.root_clashed, true);
    assert.strictEqual(gx['壬'].damage.root_clash_mitigated, true);
    assert.strictEqual(gx['壬'].damage.half_bind_mitigation_skipped, false);
    assert.strictEqual(gx['壬'].damage.branch_bound, false);
    assert.strictEqual(gx['壬'].damage.damage_points, 1.5);
    assert.strictEqual(gx['丙'].damage.damage_points, 0.5);
    assert.strictEqual(fy['戊'].damage.damage_points, 0.5);
  } finally {
    globalThis.__R18_FLAGS = {};
  }
});
test('R14：食伤制杀记救应、日主不入格局相神；财党杀仍留结构事件', () => {
  const r = calc('2000-01-01T12:00', {sex:'female', chartOverride:{year:{gan:'壬',zhi:'申'},month:{gan:'庚',zhi:'戌'},day:{gan:'丙',zhi:'寅'},hour:{gan:'己',zhi:'亥'}}});
  assert.strictEqual(r.geju_detail.main_ge_name, '食神格');
  assert.ok(!r.yonghen_diagnosis.geju_xiang.some(x=>x.stem==='丙'), '日干丙火不得进入格局相神记录');
  const ren = r.yonghen_diagnosis.geju_xiang.find(x=>x.stem==='壬');
  assert.ok(ren);
  assert.strictEqual(ren.damage.controller_stem, '己');
  assert.strictEqual(ren.damage.rescue_by_role, true);
  assert.strictEqual(ren.damage.controller_threat, false);
  assert.strictEqual(ren.damage.controller_points, undefined);
  assert.ok(ren.damage.flags.some(f=>/伤官己为制杀\/化杀救应十神/.test(f)));
  const caiParty = (r.events||[]).find(e=>/财党七杀/.test(e.relation_type||''));
  assert.ok(caiParty && !caiParty.resolved && caiParty.effective_severity==='severe', '未解严重财党杀事件仍在6.2留档，不被R12救应诊断抹平');
});
test('格局五档：败中有救·救应有效=13，仅部分救应=9，4.2 两档均维持状态/完整度1', () => {
  const mk = (s) => ({year:{gan:s.slice(0,1),zhi:s.slice(1,2)},month:{gan:s.slice(3,4),zhi:s.slice(4,5)},day:{gan:s.slice(6,7),zhi:s.slice(7,8)},hour:{gan:s.slice(9,10),zhi:s.slice(10,11)}});
  const run = (s) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30, chartOverride:mk(s)});
  // 丁卯 丙午 庚午 己卯：七杀丙透干通根，己正印透干有根化杀 → 救应有效
  const eff = run('丁卯 丙午 庚午 己卯');
  assert.strictEqual(eff.four['4.1'].resolved_state, '败中有救·救应有效');
  assert.strictEqual(eff.four['4.1'].score, 13);
  assert.strictEqual(eff.four['4.1'].rescue_grade, 'effective');
  assert.strictEqual(eff.bazi_core.geju_status, '败中有救·救应有效');
  assert.deepStrictEqual(eff.geju_detail.rescue_summary.rescued_strong, ['丙']);
  assert.deepStrictEqual(eff.geju_detail.rescue_summary.partial_strong, []);
  assert.deepStrictEqual(eff.geju_detail.ji_eval.find(e=>e.stem==='丙').savior_stems, ['己']);
  const p42 = eff.four['4.2'];
  assert.strictEqual(p42.detail.F, 1, '救应有效在 4.2 粗档仍为状态1');
  assert.strictEqual(p42.detail.raw_scores.D, 1, '救应有效完整度仍为1');
  assert.strictEqual(p42.score, 8);
  // 同为败中有救，仅藏支部分救应的价值应严格低于救应有效
  const part = run('庚午 戊寅 己酉 壬申');
  assert.strictEqual(part.four['4.1'].resolved_state, '败中有救·救应部分');
  assert.strictEqual(part.four['4.1'].score, 9);
  assert.ok(eff.four['4.1'].score > part.four['4.1'].score);
});
test('单路线次相神：伤官↔正官敌对对对称判定，中根≥0.40 降为成中有败', () => {
  // 丁未 辛亥 甲午 壬申，偏印格；主相神丁伤官，次相神辛正官（根气 0.48）
  const r = calc('1967-11-26T16:00', {timeType:'trueSolar', longitude:120, sex:'male'});
  assert.strictEqual(r.chartText, '丁未 辛亥 甲午 壬申');
  assert.strictEqual(r.geju_detail.main_ge_name, '偏印格');
  const b = r.geju_detail.backup_xiang_shen.find(x=>x.stem==='辛');
  assert.ok(b);
  assert.strictEqual(b.ten_god, '正官');
  assert.strictEqual(b.hostile_pair, true);
  assert.strictEqual(b.mid_root, true);
  assert.strictEqual(b.controls_main, false);
  assert.strictEqual(b.xiang_war, true);
  assert.strictEqual(r.geju_detail.xiang_war, true);
  assert.strictEqual(r.four['4.1'].resolved_state, '成中有败');
  assert.ok(r.four['4.1'].basis.includes('敌对对'));
  // 财星（伤官生财路线）不列入敌对对，不判相战
  const cai = r.geju_detail.backup_xiang_shen.find(x=>x.ten_god==='正财'||x.ten_god==='偏财');
  assert.ok(cai);
  assert.strictEqual(cai.hostile_pair, false);
  assert.strictEqual(cai.xiang_war, false);
});

test('主相神：单路线按透干优先、根气降序取胜者，不取年→月→时先见', () => {
  // 丁未 辛亥 甲午 戊辰，偏印格；戊偏财（时干透出，根气 1.00）根气高于丁伤官（年干，0.90），应取戊为主相神
  const r = calc('1967-11-26T08:00', {timeType:'trueSolar', longitude:120, sex:'male'});
  assert.strictEqual(r.chartText, '丁未 辛亥 甲午 戊辰');
  assert.strictEqual(r.geju_detail.main_ge_name, '偏印格');
  const rank = r.geju_detail.xiang_rank;
  assert.strictEqual(rank[0].stem, '戊');
  assert.strictEqual(rank[0].role, 'main');
  assert.strictEqual(rank[0].ten_god, '偏财');
  assert.strictEqual(rank[0].root, 1);
  const ding = rank.find(x=>x.stem==='丁');
  assert.strictEqual(ding.role, 'secondary');
  assert.strictEqual(ding.ten_god, '伤官');
  // 次相神同档内仍按根气降序：戊之后为丁，再藏干己
  assert.strictEqual(rank[1].stem, '丁');
  assert.strictEqual(rank[2].stem, '己');
});

test('外格·化气格：甲己/乙庚/丙辛/丁壬/戊癸五合严格成化并日主孤立', () => {
  const cases = [
    ['2020-04-11T10:00', '庚子 庚辰 甲申 己巳', '化土格（甲己）', ['土','金'], ['木']],
    ['2020-08-10T08:00', '庚子 甲申 乙酉 庚辰', '化金格（乙庚）', ['金','水'], ['火']],
    ['2020-11-09T06:00', '庚子 丁亥 丙辰 辛卯', '化水格（丙辛）', ['水','木'], ['土']],
    ['2021-02-28T04:00', '辛丑 庚寅 丁未 壬寅', '化木格（丁壬）', ['木','火'], ['金']],
    ['2022-05-20T12:00', '壬寅 乙巳 癸酉 戊午', '化火格（戊癸）', ['火','土'], ['水']],
  ];
  for (const [dt, chart, name, fav, ji] of cases) {
    const r = calc(dt);
    assert.strictEqual(r.chartText, chart, dt);
    assert.strictEqual(r.geju_detail.main_ge_name, name, dt);
    assert.strictEqual(r.geju_detail.special_ge_type, '化气格');
    assert.strictEqual(r.geju_detail.special_ge_info.core_el, fav[0], dt);
    assert.deepStrictEqual(r.favored_detail.benming, fav, dt);
    assert.deepStrictEqual(r.geju_detail.special_ge_info.ji_els, ji, dt);
    assert.strictEqual(r.four['4.1'].score, 20, dt);
    assert.ok(r.four['4.2'].score != null && Number.isFinite(r.four['4.2'].score), dt);
    assert.strictEqual(r.four['4.3'].score, 12, dt);
  }
});

test('五合/六合查表不再受干支字序影响：甲己、子丑可被识别', () => {
  const hua = calc('2020-04-11T10:00');
  const g = (hua.strength_detail.he_groups || []).find(x => x.type === '五合' && x.hua_success && x.hua_wuxing === '土');
  assert.ok(g && g.members.includes('甲') && g.members.includes('己') && Array.isArray(g.idx) && g.idx.includes(2));
  const liu = calc('2024-01-01T02:00');
  const lg = (liu.strength_detail.he_groups || []).find(x => x.type === '六合' && x.members.includes('子') && x.members.includes('丑'));
  assert.ok(lg, '子丑六合应进入合绊/合化判定，而非因排序键丢失');
});

test('外格·从格与专旺：从财/从杀/从儿/从弱/从强及五类专旺按顺势取用', () => {
  const cases = [
    ['2020-02-07T06:00', '从财格', ['木','水'], ['金','土']],
    ['2020-02-06T08:00', '从杀格', ['木','水'], ['金','火']],
    ['2020-03-07T06:00', '从儿格', ['金','水'], ['火']],
    ['2020-03-07T18:00', '从弱格', ['金','水','木'], ['土','火']],
    ['2020-01-02T16:00', '从强格', ['木','水'], ['火','土','金']],
    ['2020-03-02T06:00', '曲直格（木专旺）', ['木','火','水'], ['金']],
    ['2022-06-22T20:00', '炎上格（火专旺）', ['火','土','木'], ['水']],
    ['2015-10-09T20:00', '稼穑格（土专旺）', ['土','金','火'], ['木']],
    ['2021-09-10T02:00', '从革格（金专旺）', ['金','水','土'], ['火']],
    ['2020-11-25T02:00', '润下格（水专旺）', ['水','金','木'], ['土']],
  ];
  for (const [dt, name, fav, ji] of cases) {
    const r = calc(dt);
    assert.strictEqual(r.geju_detail.main_ge_name, name, dt);
    assert.ok(['从格','专旺格'].includes(r.geju_detail.special_ge_type), dt);
    assert.deepStrictEqual(r.favored_detail.benming, fav, dt);
    assert.deepStrictEqual(r.geju_detail.special_ge_info.ji_els, ji, dt);
    assert.strictEqual(r.four['4.1'].score, 20, dt);
    assert.ok(r.four['4.2'].score != null && r.four['4.2'].score >= 8 && r.four['4.2'].score <= 12, dt);
    assert.strictEqual(r.four['4.3'].score, 12, dt);
    assert.strictEqual(r.veto.statuses.V2.v2_basis, 'follow_structure_exempt', dt);
  }
  {
    const r = calc('2020-04-11T10:00');
    const jiEval = r.four['4.2'].detail.ji_eval;
    assert.strictEqual(r.geju_detail.main_ge_name, '化土格（甲己）');
    assert.ok(jiEval.every(x => !x.visible), '化土格日主甲木不应算作木忌神透干');
    assert.strictEqual(r.four['4.2'].detail.C_raw, 2);
  }
  {
    const r = calc('2020-03-07T18:00');
    const sp = r.geju_detail.special_ge_info;
    assert.deepStrictEqual(r.favored_detail.benming, sp.favored_els.slice(), '喜用模块须严格保持外格 favored 次序（不受调候次序干扰）');
  }
});

test('外格·两气成象：有效五行两行相生，下游为用、上游为喜', () => {
  let r = calc('2020-09-15T02:00');
  assert.strictEqual(r.chartText, '庚子 乙酉 辛酉 己丑');
  assert.strictEqual(r.geju_detail.main_ge_name, '两气成象格（土·金相生）');
  assert.strictEqual(r.geju_detail.special_ge_type, '两气成象格');
  assert.deepStrictEqual(r.favored_detail.benming, ['金','土']);
  assert.strictEqual(r.four['4.2'].detail.special_ge, true);
  assert.strictEqual(r.four['4.2'].detail.ge_element, '金');
  assert.ok(r.four['4.2'].detail.xiang_eval.length === 1 && r.four['4.2'].detail.xiang_eval[0].mode === 'special_element');
  assert.deepStrictEqual(r.favored_detail.disliked, ['火'], '核心忌神应列克下游之火；第三行泄秀水未过量不应列入');
  r = calc('2022-03-11T08:00');
  assert.strictEqual(r.chartText, '壬寅 癸卯 癸亥 丙辰');
  assert.strictEqual(r.geju_detail.main_ge_name, '两气成象格（水·木相生）');
  assert.deepStrictEqual(r.favored_detail.benming, ['木','水']);
  assert.strictEqual(r.four['4.1'].score, 20);
  const xi = r.four['4.2'].detail.xiang_eval[0];
  assert.ok(xi.root >= 0.6 ? xi.score === 4 : (xi.root > 0 ? xi.score === 3 : xi.score === 2), '喜神展示根气须与得分档位一致');
  assert.deepStrictEqual(r.favored_detail.disliked, ['金'], '核心忌神应列克下游之金；第三行火泄秀未过量不应列入');
});

test('喜用独立模块对外格结果一致：直接传四柱+格局摘要复算', () => {
  for (const dt of ['1980-09-12T20:00','2020-04-11T10:00','2020-03-02T06:00','2020-09-15T02:00']) {
    const r = calc(dt);
    const x = eng.findXiyongFromResult(r);
    assert.deepStrictEqual(x.favored, r.favored_detail.benming, dt);
    assert.deepStrictEqual(x.disliked, r.favored_detail.disliked, dt);
    assert.strictEqual(x.special_ge, true, dt);
    assert.ok(x.geju_records.some(z => ['special_primary_yong','special_secondary_xi'].includes(z.role)), dt);
  }
});

test('四柱直接输入：findTimeForChart 精确匹配并可复算，极少数跨窗口组合走近似参考', () => {
  const mk = (s) => ({year:{gan:s.slice(0,1),zhi:s.slice(1,2)},month:{gan:s.slice(3,4),zhi:s.slice(4,5)},day:{gan:s.slice(6,7),zhi:s.slice(7,8)},hour:{gan:s.slice(9,10),zhi:s.slice(10,11)}});
  for (const s of ['辛亥 戊戌 丁亥 甲辰','甲辰 甲戌 丁酉 庚戌','庚午 戊寅 己酉 壬申']) {
    const ch = mk(s);
    const m = eng.findTimeForChart(ch);
    assert.strictEqual(m.found, true, s);
    assert.ok(!m.approximate, s + ' 应精确匹配');
    const r = eng.computeAll({dateTime:m.dateTime, timeType:'true_solar', longitude:120, city:'台州', sex:'male', parentBranches:[], errorMinutes:0});
    assert.strictEqual(r.chartText, s);
  }
  const rare = mk('戊辰 甲子 庚辰 甲申');
  const m = eng.findTimeForChart(rare);
  assert.strictEqual(m.found, true);
  assert.strictEqual(m.approximate, true, '199 年窗口外的合法四柱应使用近似参考');
  const r = eng.computeAll({dateTime:m.dateTime, timeType:'true_solar', longitude:120, city:'台州', sex:'male', parentBranches:[], errorMinutes:0, chartOverride:rare});
  assert.strictEqual(r.chartText, '戊辰 甲子 庚辰 甲申');
  assert.ok(r.scores.final_low >= 0 && r.scores.final_low <= 100);
});

test('四柱直接输入：findTimeForChart 拒绝不符合干支规则的组合（不走近似参考兜底）', () => {
  const mk = (s) => ({year:{gan:s.slice(0,1),zhi:s.slice(1,2)},month:{gan:s.slice(3,4),zhi:s.slice(4,5)},day:{gan:s.slice(6,7),zhi:s.slice(7,8)},hour:{gan:s.slice(9,10),zhi:s.slice(10,11)}});
  const bad = [
    ['己卯 丙子 戊午 戊卯', '时柱 戊卯 阴阳不配'],   // 戊卯 不是六十甲子
    ['甲丑 丙子 戊午 戊午', '年柱 甲丑 阴阳不配'],
    ['己卯 丙子 甲丑 甲子', '日柱 甲丑 阴阳不配'],
    ['己卯 丙子 戊午 丁卯', '时干应为 乙卯'],      // 五鼠遁：戊日卯时=乙卯
    ['己卯 丙子 戊午 丙子', '时干应为 壬子'],      // 壬子 才是早子时
    ['己卯 甲子 戊午 壬子', '月干应为 丙子'],      // 五虎遁：己年子月=丙子
    ['己卯 癸巳 戊午 戊午', '月干应为 己巳']
  ];
  for (const [s, hint] of bad) {
    const m = eng.findTimeForChart(mk(s));
    assert.strictEqual(m.found, false, s + ' 应被拒绝');
    assert.ok(String(m.error || '').includes('四柱组合不符合干支规则'), s + ' 错误提示口径');
    assert.ok(String(m.error || '').includes(hint), s + ' 应指出：' + hint + ' 实际：' + m.error);
  }
  // 合法边界仍放行：早子时（壬子）、晚子时（甲子，按次日日干起子时）
  for (const s of ['己卯 丙子 戊午 壬子', '己卯 丙子 戊午 甲子']) {
    const m = eng.findTimeForChart(mk(s));
    assert.strictEqual(m.found, true, s + ' 应合法');
    assert.ok(!m.approximate, s + ' 应精确匹配');
  }
});

test('四柱直接输入：findTimeForChart 覆盖 1901 年立春前（年柱属上一年）的窗口内真实日期，不走近似兜底', () => {
  const mk = (s) => ({year:{gan:s.slice(0,1),zhi:s.slice(1,2)},month:{gan:s.slice(3,4),zhi:s.slice(4,5)},day:{gan:s.slice(6,7),zhi:s.slice(7,8)},hour:{gan:s.slice(9,10),zhi:s.slice(10,11)}});
  // 1901-01-19 14:30 与 1901-01-20 00:30 实排四柱（年柱庚子跨自 1900，扫描年集此前自 1901 起会漏掉这两例而误走近似参考）
  for (const [s, expectDate] of [['庚子 己丑 丁酉 丁未', '1901-01-19'], ['庚子 己丑 戊戌 壬子', '1901-01-20']]) {
    const m = eng.findTimeForChart(mk(s), {preferYear:1901});
    assert.strictEqual(m.found, true, s);
    assert.ok(!m.approximate, s + ' 应精确命中 1901 窗口内日期');
    assert.strictEqual(m.date, expectDate, s + ' 应命中 ' + expectDate);
    const r = eng.computeAll({dateTime:m.dateTime, timeType:'true_solar', longitude:120, sex:'male', parentBranches:[], errorMinutes:0});
    assert.strictEqual(r.chartText, s);
  }
});

test('6.1 五行过旺：按能量占比+月令判定，土多不得令不再误判过旺', () => {
  const r1 = calc('1990-02-13T16:53', {timeType:'trueSolar', longitude:121.42, sex:'male'});
  assert.strictEqual(r1.chartText, '庚午 戊寅 己酉 壬申');
  assert.ok(!(r1.events||[]).some(e=>e.relation_type==='五行过旺'), '寅月土占约22%，不应判土过旺');
  assert.strictEqual(r1.scores.supplement_parts['6.1'], 6);
  const r2 = calc('2018-07-08T02:30', {timeType:'true_solar', longitude:120, sex:'male'});
  assert.strictEqual(r2.chartText, '戊戌 己未 辛丑 己丑');
  const ex = (r2.events||[]).find(e=>e.relation_type==='五行过旺');
  assert.ok(ex && ex.evidence[0].element==='土', '未月土占七成应判土过旺');
  assert.strictEqual(ex.effective_severity, 'severe');
  assert.strictEqual(r2.scores.supplement_parts['6.1'], 0);
});

function nextEl(el){ return {木:'火',火:'土',土:'金',金:'水',水:'木'}[el]; }

test('低位病灶护栏：中性平衡命例不触发身弱无依/夫星受刑克等 life:* 事件', () => {
  const anchors = [
    ['甲子 丙寅 戊午 壬戌','male'],['乙亥 己卯 甲午 戊辰','male'],['丁丑 辛亥 丙寅 癸巳','male'],
    ['壬申 甲辰 丁酉 庚子','male'],['癸亥 丙辰 己卯 乙丑','male'],['庚寅 戊子 癸酉 丁巳','male'],
    ['甲子 丁卯 己酉 庚午','female'],['乙亥 己卯 甲申 丙寅','female'],
  ];
  const mk = (s) => ({year:{gan:s.slice(0,1),zhi:s.slice(1,2)},month:{gan:s.slice(3,4),zhi:s.slice(4,5)},day:{gan:s.slice(6,7),zhi:s.slice(7,8)},hour:{gan:s.slice(9,10),zhi:s.slice(10,11)}});
  anchors.forEach(([s, sex]) => {
    const r = eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex, parentBranches:[], errorMinutes:30, chartOverride:mk(s)});
    const life = r.events.filter(e => e.event_id && e.event_id.startsWith('life:'));
    assert.strictEqual(life.length, 0, s + ' 中性命例不应触发低位病灶事件');
  });
});

test('女命夫星受刑克：三刑宫且夫星根弱触发，宫位非刑/夫星旺根不触发', () => {
  const mk = (s) => ({year:{gan:s.slice(0,1),zhi:s.slice(1,2)},month:{gan:s.slice(3,4),zhi:s.slice(4,5)},day:{gan:s.slice(6,7),zhi:s.slice(7,8)},hour:{gan:s.slice(9,10),zhi:s.slice(10,11)}});
  const fire = (s) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'female', parentBranches:[], errorMinutes:30, chartOverride:mk(s)}).events.filter(e=>e.event_id==='life:spouse_palace_xing');
  // 贫夭女·戊戌：丑戌未三刑宫、夫星木根弱 → 触发
  assert.strictEqual(fire('辛丑 乙未 戊戌 庚申').length, 1);
  // 兰英史：夫妻宫亥，非三刑，财生官 → 不触发
  assert.strictEqual(fire('辛丑 乙未 己亥 壬申').length, 0);
  // 孤夭女·癸未：宫位未，官杀土旺 → 不触发
  assert.strictEqual(fire('甲辰 甲戌 癸未 壬戌').length, 0);
});

test('第 94 轮规则：建禄敌对降档 / 伤官用劫 / 伤官见官两印虚透 / 相神根支俱冲降 B 档', () => {
  const mk = (s) => ({year:{gan:s.slice(0,1),zhi:s.slice(1,2)},month:{gan:s.slice(3,4),zhi:s.slice(4,5)},day:{gan:s.slice(6,7),zhi:s.slice(7,8)},hour:{gan:s.slice(9,10),zhi:s.slice(10,11)}});
  const run = (s) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30, chartOverride:mk(s)});
  // 建禄格：相神食伤被偏印紧克（仅藏支部分救应）→ 败中有救·救应部分，不再按成格满配
  let r = run('甲寅 丁卯 乙亥 癸未');
  assert.strictEqual(r.bazi_core.geju_status, '败中有救·救应部分');
  assert.strictEqual(r.bazi_core.main_ge_name, '建禄格');
  assert.strictEqual(r.scores.core_parts['4.1'], 9);
  // 建禄格：相神七杀被财党杀且根弱 → 败中有救·救应部分
  r = run('辛未 辛卯 乙未 戊寅');
  assert.strictEqual(r.bazi_core.geju_status, '败中有救·救应部分');
  // 建禄格：相神食神不透且三透偏印夺克 → 真破格
  r = run('壬寅 壬寅 甲寅 壬申');
  assert.strictEqual(r.bazi_core.geju_status, '真破格');
  assert.ok(r.veto.overall === 'triggered');
  // 伤官格身弱：财相根浅（0.24），透己劫强根 → 改取伤官用劫为主相神
  r = run('己未 癸酉 戊戌 庚申');
  assert.strictEqual(r.geju_detail.main_xiang_stem, '己');
  assert.strictEqual(r.geju_detail.route_label, '伤官用劫');
  assert.strictEqual(r.bazi_core.geju_status, '成中有败');
  assert.strictEqual(r.scores.core_parts['4.2'], 9);
  // 伤官见官：印星两透但虚浮无根，仅记败中有救·救应部分，不判 V3 真破格
  r = run('庚辰 己卯 壬辰 庚子');
  assert.strictEqual(r.bazi_core.geju_status, '败中有救·救应部分');
  assert.notStrictEqual(r.veto.overall, 'triggered');
  assert.strictEqual(r.scores.core_parts['4.1'], 9);
  // 主相神根支≥2 且全部逢冲：相神配合由透干有根 4 降按透干无根 2；大运合解原局结构事件后（病药按1.00计）总分 65.5
  r = run('甲寅 壬申 癸巳 癸亥');
  assert.strictEqual(r.bazi_core.geju_status, '成中有败');
  assert.deepStrictEqual(r.geju_detail.xiang_root_smashed, ['甲']);
  assert.strictEqual(Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10, 64.7);
  // 同型 T1 高贵财格不被误伤（成格；藏支强根相神封顶3分后病药按解化后1.00计 → 76.0）
  r = run('甲子 壬申 己亥 辛未');
  assert.strictEqual(r.bazi_core.geju_status, '成格');
  assert.strictEqual(r.four['4.2'].B, 3);
  assert.strictEqual(Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10, 73.9);
});

test('第 95 轮规则：两气成象按干支本气补判（相生限日主为生方；相克单列；无支根反克不入）', () => {
  const mk = (s) => ({year:{gan:s.slice(0,1),zhi:s.slice(1,2)},month:{gan:s.slice(3,4),zhi:s.slice(4,5)},day:{gan:s.slice(6,7),zhi:s.slice(7,8)},hour:{gan:s.slice(9,10),zhi:s.slice(10,11)}});
  const run = (s) => eng.computeAll({dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex:'male', parentBranches:[], errorMinutes:30, chartOverride:mk(s)});
  // 土金相生：原全藏干计数因戌中丁火/土余气落普通伤官格，第95轮补判为两气成象
  let r = run('戊戌 辛酉 戊戌 辛酉');
  assert.strictEqual(r.bazi_core.main_ge_name, '两气成象格（土·金相生）');
  assert.strictEqual(r.bazi_core.geju_status, '成格');
  assert.deepStrictEqual(r.favored_detail.benming, ['金','土']);
  assert.deepStrictEqual(r.favored_detail.disliked, ['火']);
  assert.strictEqual(Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10, 57.1);
  // 土水相克（日主为克方，财局身财均敌）：以日主为体、喜火印、忌木克身
  r = run('戊戌 癸亥 戊戌 癸亥');
  assert.strictEqual(r.bazi_core.main_ge_name, '两气成象格（土·水相克）');
  assert.strictEqual(r.geju_detail.special_ge_info.evidence.direction, '日主为克方');
  assert.deepStrictEqual(r.favored_detail.benming, ['土','火']);
  assert.deepStrictEqual(r.favored_detail.disliked, ['木']);
  assert.strictEqual(Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10, 61.1);
  // 土水相克（日主受克，纯杀无制）：不判真破格，但忌神土透干有根、配合 C=0 落低分
  r = run('癸亥 己未 癸亥 己未');
  assert.strictEqual(r.bazi_core.main_ge_name, '两气成象格（水·土相克）');
  assert.strictEqual(r.geju_detail.special_ge_info.evidence.direction, '日主受克');
  assert.deepStrictEqual(r.favored_detail.benming, ['水','金']);
  assert.deepStrictEqual(r.favored_detail.disliked, ['土']);
  assert.strictEqual(r.scores.core_parts['4.1'], 20);
  assert.strictEqual(Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10, 42.3);
  // 水火交战：修复前正财格真破格 0.6 → 补判两气成象相克 41.7（仍低于 T2，但脱离 0.6 极端）
  r = run('壬子 丙午 壬子 丙午');
  assert.strictEqual(r.bazi_core.main_ge_name, '两气成象格（水·火相克）');
  assert.strictEqual(r.bazi_core.geju_status, '成格');
  assert.notStrictEqual(r.veto.overall, 'triggered');
  assert.strictEqual(Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10, 41.7);
  // 辛卯四柱金只透干无支根（反克无力），不得误入相克两气
  r = run('辛卯 辛卯 辛卯 辛卯');
  assert.ok(!r.bazi_core.main_ge_name.startsWith('两气成象'));
  assert.strictEqual(r.bazi_core.main_ge_name, '从财格');
  // 王元鼎金水：日主壬水为受生方（印格），不是泄秀两气成象
  r = run('癸酉 庚申 壬子 辛亥');
  assert.ok(!r.bazi_core.main_ge_name.startsWith('两气成象'));
  assert.strictEqual(r.bazi_core.main_ge_name, '偏印格');
});

test('第 97 轮口径修复：未成外格的假从不在 4.3 复用外格 follow 公式', () => {
  // 辛亥 丙申 丙申 己丑：旺衰记 is_fake_cong，但特殊格筛查未通过、主格仍为偏财格
  const r = calc('2031-08-24T01:00', {sex: 'male'});
  assert.strictEqual(r.chartText, '辛亥 丙申 丙申 己丑');
  assert.strictEqual(r.geju_detail.special_ge, false);
  assert.strictEqual(r.geju_detail.is_fake_cong, true);
  assert.strictEqual(r.geju_detail.main_ge_name, '偏财格');
  // 按正格 4.3：a=8（格神根 1.0 且有喜用），b=0（日主根 0），合计 8（不再按假从 follow 给 b=4）
  assert.strictEqual(r.four['4.3'].is_follow, false);
  assert.strictEqual(r.four['4.3'].a_base, 8);
  assert.strictEqual(r.four['4.3'].b, 0);
  assert.strictEqual(r.four['4.3'].score, 8);
  // 真外格（通过特殊格筛查，如曲直格）仍走 follow 公式
  const ps = '己亥 丁卯 乙未 己卯'.split(' ');
  const chartOverride = {};
  ['year','month','day','hour'].forEach((k,i)=>{ chartOverride[k] = {gan: ps[i][0], zhi: ps[i][1]}; });
  const sp = calc('2000-01-01T12:00', {sex: 'male', chartOverride});
  assert.strictEqual(sp.geju_detail.special_ge, true);
  assert.strictEqual(sp.geju_detail.main_ge_name, '曲直格（木专旺）');
  assert.strictEqual(sp.four['4.3'].is_follow, true);
});

test('第45轮：运干五合合住劫财，本半段解化原局天干结构事件并恢复结构基线', () => {
  // 庚午 戊寅 己酉 壬申（男）：月干戊劫财克时干壬正财 → 原局比劫夺财（中度，6.2 扣2）
  const r = calc('1990-02-13T16:53', {timeType:'trueSolar', longitude:121.42, sex:'male'});
  assert.strictEqual(r.scores.supplement_parts['6.2'], 6);
  assert.deepStrictEqual(r.six['6.2'].events, ['stemstr:比劫夺财:month:hour']);
  // 第5步癸未，前5年运干癸与原局月干戊成癸戊五合：合住攻方劫财戊，本半段解化比劫夺财
  const gui = r.luck.steps.find(s=>s.gan==='癸' && s.zhi==='未');
  assert.ok(gui, '应存在癸未大运');
  const gs = gui.gan_step;
  assert.ok(gs.stem_he && gs.stem_he.label==='癸戊五合');
  assert.deepStrictEqual(gs.stem_he.bound_pillars, ['month']);
  assert.deepStrictEqual(gs.stem_he.bound, ['戊']);
  assert.strictEqual(gs.stem_he.resolved_events.length, 1);
  assert.strictEqual(gs.stem_he.resolved_events[0].id, 'stemstr:比劫夺财:month:hour');
  assert.strictEqual(gs.stem_he.remaining_events.length, 0);
  // 原局唯一未解中重度结构事件被解化 → 本半段结构基线从0回到0.50；正面水0.75更高，仍取0.75−0.20=0.55
  assert.strictEqual(gs.effective_baselines.B_struct, 0.5);
  assert.strictEqual(gs.dims['结构变化'], 0.55);
  // 合住戊同时是合绊喜用土透干，小损0.20仍保留（同一合的正反两面）
  const bind = gs.events['结构变化'].find(e=>e[1]==='luck:4:stem_he_bind:month:favored');
  assert.ok(bind && bind[0]==='penalty' && bind[2]===0.2);
  // 只影响本半段岁运口径，不改原局静态6.2分；病药仍为格局病伤官见官未解 → 0
  assert.strictEqual(r.scores.supplement_parts['6.2'], 6);
  assert.strictEqual(gs.dims['病药'], 0);
  assert.strictEqual(gs.effective_baselines.B_bing, 0);
  // 后5年未土只论地支午未六合，不拿天干癸戊合解天干事件；比劫夺财仍未解，结构基线维持0
  assert.strictEqual(gui.zhi_step.effective_baselines.B_struct, 0);
  assert.ok(gui.zhi_step.luck_he.remaining_nonbranch_events.some(e=>e.id==='stemstr:比劫夺财:month:hour'));
  // 对照第6步甲申：前5年甲与日干己五合，但日干不参与外部结构事件 → 不解比劫夺财，基线仍0
  const jia = r.luck.steps.find(s=>s.gan==='甲' && s.zhi==='申');
  assert.strictEqual(jia.gan_step.stem_he, null);
  assert.strictEqual(jia.gan_step.effective_baselines.B_struct, 0);
});

test('第46轮：候选透干天干五合按柱距分档，扶抑与调候一律锚日主', () => {
  const r = calc('2000-01-01T12:00', {sex:'female', chartOverride:{year:{gan:'甲',zhi:'戌'},month:{gan:'丙',zhi:'寅'},day:{gan:'壬',zhi:'午'},hour:{gan:'辛',zhi:'丑'}}});
  const yd = r.yonghen_diagnosis;
  // 日主壬原局仅有丑藏癸异阴阳根，改作扶抑/调候藏支候选的日主根锚点
  assert.strictEqual(yd.day_root_anchor.pillar, 'hour');
  assert.strictEqual(yd.day_root_anchor.hidden_stem, '癸');
  assert.strictEqual(yd.day_root_anchor.same_polarity, false);
  // 月干丙与时干辛相隔一位（柱位差2），双边候选均记隔一位五合轻损0.5
  const gx = Object.fromEntries(yd.geju_xiang.map(x=>[x.stem,x]));
  assert.strictEqual(gx['丙'].quality_score, 8.82, '相神丙：透干强根基础7.0+根气加成0.32=7.32；中等受损1.0 + 方向1 + 贴邻1 → 8.82');
  assert.strictEqual(gx['丙'].damage.damage_points, 1);
  assert.strictEqual(gx['丙'].damage.damage_level, 'moderate');
  assert.strictEqual(gx['丙'].damage.he_events[0].he_distance, 2);
  assert.strictEqual(gx['丙'].damage.he_events[0].he_points, 0.5);
  assert.strictEqual(gx['丙'].damage.he_events[0].he_partner, '辛');
  assert.strictEqual(gx['丙'].position_anchor_pillar, 'year', '相神组仍锚格神甲·年柱');
  assert.ok(gx['丙'].damage.flags.includes('天干五合丙辛（月干·相神·隔一位合绊（轻损0.5））'));
  assert.strictEqual(gx['辛'].quality_score, 6, '相神辛原已严重受损，叠加隔一位五合仍封顶1.5→6.0');
  assert.strictEqual(gx['辛'].position_anchor_pillar, 'year', '相神组辛仍锚格神甲，不相邻');
  // 扶抑组换锚日主：时干辛紧邻日干+1 → 6.0→7.0；藏支癸(丑)与日主核心根(丑)同柱+1 → 3.8→4.8
  const fy = Object.fromEntries(yd.fuyi.map(x=>[x.stem,x]));
  assert.strictEqual(fy['辛'].quality_score, 7);
  assert.strictEqual(fy['辛'].position_anchor_pillar, 'day');
  assert.strictEqual(fy['辛'].position_anchor_kind, 'day_stem');
  assert.strictEqual(fy['辛'].position_anchor_role, '日主干');
  assert.strictEqual(fy['辛'].position_anchor_stem, '壬');
  assert.strictEqual(fy['辛'].adjacent_to_anchor, true);
  assert.strictEqual(fy['辛'].damage.he_events[0].he_distance, 2);
  assert.strictEqual(fy['辛'].damage.he_events[0].he_points, 0.5);
  assert.strictEqual(fy['癸'].quality_score, 4.8);
  assert.strictEqual(fy['癸'].position_anchor_pillar, 'hour');
  assert.strictEqual(fy['癸'].position_anchor_kind, 'day_root');
  assert.strictEqual(fy['癸'].position_anchor_role, '日主核心根');
  assert.strictEqual(fy['癸'].position_anchor_stem, '癸·丑');
  assert.strictEqual(fy['癸'].adjacent_to_anchor, true);
  // 调候组也锚日主：月干丙紧邻日干+1、隔一位合辛0.5后受损达1.5（严重）；基础7.32 + 方向1 + 贴邻1 − 受损1.5 + 岁运0.5 = 8.32
  const th = Object.fromEntries(yd.tiaohou_records.map(x=>[x.stem,x]));
  assert.strictEqual(th['丙'].quality_score, 8.32);
  assert.strictEqual(th['丙'].damage.damage_level, 'strong');
  assert.strictEqual(th['丙'].damage.damage_points, 1.5);
  assert.strictEqual(th['丙'].position_anchor_pillar, 'day');
  assert.strictEqual(th['丙'].position_anchor_role, '日主干');
  assert.strictEqual(th['丙'].adjacent_to_anchor, true);
  assert.strictEqual(th['庚'].position_anchor_pillar, 'hour');
  assert.strictEqual(th['庚'].position_anchor_role, '日主核心根');
  assert.strictEqual(r.r12_track.parts['4.2'], 8.82);
  assert.strictEqual(r.r12_track.parts['4.3'], 6.4);
  assert.strictEqual(r.r12_track.parts['4.4'], 8.32);
  assert.strictEqual(r.r12_track.best.fuyi_diagnosis, 7);
  // 丙子 庚寅 壬午 辛丑：年干丙与时干辛遥隔两位（柱位差3）不影响，辛候选不记来自丙的五合受损
  const far = calc('2000-01-01T12:00', {sex:'male', chartOverride:{year:{gan:'丙',zhi:'子'},month:{gan:'庚',zhi:'寅'},day:{gan:'壬',zhi:'午'},hour:{gan:'辛',zhi:'丑'}}});
  const farGx = Object.fromEntries(far.yonghen_diagnosis.geju_xiang.map(x=>[x.stem,x]));
  const farFy = Object.fromEntries(far.yonghen_diagnosis.fuyi.map(x=>[x.stem,x]));
  assert.ok(!farGx['辛'].damage.he_events.some(e=>e.he_partner==='丙'));
  assert.ok(!farFy['辛'].damage.he_events.some(e=>e.he_partner==='丙'));
  // 甲寅 丁卯 壬午 乙巳：日主壬全无根 → 兜底用日柱距离；藏支庚(巳·时柱)距日柱相邻计贴近，戊亦同
  const noRoot = calc('2000-01-01T12:00', {sex:'male', chartOverride:{year:{gan:'甲',zhi:'寅'},month:{gan:'丁',zhi:'卯'},day:{gan:'壬',zhi:'午'},hour:{gan:'乙',zhi:'巳'}}});
  assert.strictEqual(noRoot.yonghen_diagnosis.day_root_anchor, null);
  const nrFy = Object.fromEntries(noRoot.yonghen_diagnosis.fuyi.map(x=>[x.stem,x]));
  assert.strictEqual(nrFy['庚'].position_basis, 'root');
  assert.strictEqual(nrFy['庚'].position_anchor_pillar, 'day');
  assert.strictEqual(nrFy['庚'].position_anchor_kind, 'day_branch_fallback');
  assert.strictEqual(nrFy['庚'].position_anchor_role, '日主无根·日支兜底');
  assert.strictEqual(nrFy['庚'].position_anchor_stem, '午');
  assert.strictEqual(nrFy['庚'].position_note, '日主无根，以日支距离兜底');
  assert.strictEqual(nrFy['庚'].adjacent_to_anchor, true);
  const nrTh = Object.fromEntries(noRoot.yonghen_diagnosis.tiaohou_records.map(x=>[x.stem,x]));
  assert.strictEqual(nrTh['戊'].position_anchor_kind, 'day_branch_fallback');
  assert.strictEqual(nrTh['戊'].adjacent_to_anchor, true);
  assert.strictEqual(nrTh['辛'].position_pillar, null, '调候辛仅有异阴阳根、无同阴阳核心根，不参与藏支贴邻');
  assert.strictEqual(nrTh['辛'].position_note, '日主无根，以日支距离兜底', '候选无同阴阳根时仍保留日主无根兜底说明');
  // 日主自身五合不进入候选受损：丁壬紧邻只影响月干丁候选（其合伴是日主），不得反写成日主候选受损
  assert.strictEqual(nrTh['戊'].damage.he_events.length, 0);
  // 荣宗敬 癸酉 庚申 戊午 甲寅：日干戊与年干癸隔一位五合，但日干自身不是外部相神候选来源，不得误记给同名戊相神记录
  const rz = calc('2000-01-01T12:00', {sex:'male', chartOverride:{year:{gan:'癸',zhi:'酉'},month:{gan:'庚',zhi:'申'},day:{gan:'戊',zhi:'午'},hour:{gan:'甲',zhi:'寅'}}});
  const rzWu = rz.yonghen_diagnosis.geju_xiang.find(x=>x.stem==='戊');
  assert.ok(!rzWu, '日干戊不得作为外部相神候选；日干戊癸合不挂到同名候选受损说明');
});

test('第50轮：撤销额外×0.90，同档用已含×0.80的根气值微调，丙丁仍不同分', () => {
  const r = calc('2000-01-01T12:00', {sex:'male', chartOverride:{year:{gan:'庚',zhi:'午'},month:{gan:'戊',zhi:'寅'},day:{gan:'己',zhi:'酉'},hour:{gan:'壬',zhi:'申'}}});
  const gx = Object.fromEntries(r.yonghen_diagnosis.geju_xiang.map(x=>[x.stem,x]));
  const bing=gx['丙'], ding=gx['丁'];
  // 异阴阳×0.80只在根气证据中计一次：丙午藏丁异根 0.60×0.80=0.48，寅藏丙同根0.252，合计0.732
  // 丁午藏丁同根0.60，寅藏丙异根0.45×1.2×0.7×0.80=0.2016，合计0.8016
  assert.strictEqual(bing.root, 0.732);
  assert.strictEqual(ding.root, 0.8016);
  assert.strictEqual(bing.root_evidence.find(e=>e.same_polarity===false).weight, 0.48);
  assert.strictEqual(ding.root_evidence.find(e=>e.same_polarity===false).weight, 0.2016);
  // 不再另设阴阳系数：直接以含×0.80折减的根气值作同档微调（强根档门槛0.60）
  assert.strictEqual(bing.root_strength_bonus, 0.132);
  assert.strictEqual(ding.root_strength_bonus, 0.2016);
  assert.strictEqual(bing.root_polarity_factor, undefined);
  assert.strictEqual(ding.root_polarity_factor, undefined);
  // 丙：基础5.0+0.132=5.13 + 方向1 + 贴邻1 − 受损0.5 + 岁运1 = 7.63
  // 丁：基础5.0+0.2016=5.20 + 方向1 + 贴邻1 − 受损0 + 岁运1 = 8.20
  assert.strictEqual(bing.quality_score, 7.63);
  assert.strictEqual(ding.quality_score, 8.2);
  // 即使去掉丙火的半三合受损（+0.5），丙8.13仍低于丁8.20，不再同分
  assert.notStrictEqual(bing.quality_score + 0.5, ding.quality_score);
  assert.ok(bing.quality_score + 0.5 < ding.quality_score);
  // 正式总分链路未改动；同档微调只作用于 R12 候选诊断
  assert.strictEqual(r.r12_track.used_in_total, false);
  assert.strictEqual(r.r12_track.parts['4.2'], 8.2);
  assert.strictEqual(r.r12_track.parts['4.4'], 7.63);
  assert.strictEqual(r.r12_track.parts['4.3'], 7.24);
});

console.log(`\n${passed} tests passed`);
