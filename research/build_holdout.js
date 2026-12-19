// 第 98 轮：从《滴天髓阐微》未入 474 例开发集的合法候选里构建 120 例留出集。
// 说明：475–594 等后续规则迭代不得使用本留出集调参；tier 为原文关键词粗标（官爵/功名/贫夭），
// 仅用于泛化验收与校准统计，不宣称为人工精标命理判级。
const fs = require('fs');
const path = require('path');
const { CASES } = require('../famous_bazi_check.js');
const used = new Set(CASES.map(c => c[5]));
const raw = require('./raw/dts_new_candidates.json');
const GAN = '甲乙丙丁戊己庚辛壬癸';
const ZHI = '子丑寅卯辰巳午未申酉戌亥';

function validPillars(p) {
  if (p.length !== 4) return false;
  for (const x of p) {
    if (x.length !== 2 || !GAN.includes(x[0]) || !ZHI.includes(x[1])) return false;
    if (GAN.indexOf(x[0]) % 2 !== ZHI.indexOf(x[1]) % 2) return false;
  }
  const eM = ((GAN.indexOf(p[0][0]) % 5) * 2 + 2 + ((ZHI.indexOf(p[1][1]) - 2 + 12) % 12)) % 10;
  if (GAN.indexOf(p[1][0]) !== eM) return false;
  const eH = ((GAN.indexOf(p[2][0]) % 5) * 2 + ZHI.indexOf(p[3][1])) % 10;
  const late = ZHI.indexOf(p[3][1]) === 0 && GAN.indexOf(p[3][0]) === ((((GAN.indexOf(p[2][0]) + 1) % 10) % 5) * 2) % 10;
  if (GAN.indexOf(p[3][0]) !== eH && !late) return false;
  return true;
}

const PAT = {
  T1: { w: 2.0, re: /尚书|丞相|中堂|宰相|大学士|总督|巡抚|封疆|状元|榜眼|探花|会元|解元|翰林|侍郎|御史|给事中|将军|提督|总兵|大魁天下|大贵|极品|极贵|公侯|封侯|大富|巨富|富甲|官至卿|位至卿/g },
  T2: { w: 1.5, re: /中乡榜|乡榜|举人|进士|知县|知府|知州|太守|郡守|州牧|同知|通判|主事|司马|参军|县尉|教授|教谕|训导|编修|检讨|生员|秀才|贡生|登科|中式|授职|作幕|幕僚|发财|发福|数万|十余万|数十万|万金|小康|温饱|寿至|白手成家/g },
  T3: { w: 1.2, re: /贫|夭|早卒|不寿|不禄|早亡|身亡|死亡|饿死|冻死|破败|破耗|败尽|荡然|无存|克妻|克子|无子|孤苦|困苦|冻饿|为僧|削发|乞丐|残疾|废疾|病亡|刑丧|一败涂地|家业萧条|家业渐消|落魄|潦倒|穷困|困顿|未售|不第|不能选|不显|自缢|投河|投井|遭刑|横死|无成|一无所成|家破人亡/g },
};
function countMatches(text, re) { const m = text.match(re); return m ? m.length : 0; }

const pool = [];
raw.forEach((c, idx) => {
  const p = c.pillars.trim().split(/\s+/);
  const key = p.join(' ');
  if (!validPillars(p) || used.has(key)) return;
  if (pool.some(x => x.pillars === key)) return;
  const t = c.tail;
  const s = {};
  for (const tier of Object.keys(PAT)) s[tier] = countMatches(t, PAT[tier].re) * PAT[tier].w;
  const sorted = Object.entries(s).sort((a, b) => b[1] - a[1]);
  if (sorted[0][1] < 1.2) return;
  const ambiguous = /前造|此则|彼则|反遭|不知/.test(t);
  pool.push({
    rawIdx: idx, chap: c.chap, pillars: key, tier: sorted[0][0],
    score: +sorted[0][1].toFixed(2), margin: +(sorted[0][1] - sorted[1][1]).toFixed(2),
    ambiguous, sex: (c.chap === '女命' || /女命|女造|妇人/.test(t)) ? 'female' : 'male',
    verdict: t.trim(),
  });
});

const byTier = tier => pool.filter(x => x.tier === tier)
  .sort((a, b) => (Number(a.ambiguous) - Number(b.ambiguous)) || (b.margin - a.margin) || (b.score - a.score) || (a.rawIdx - b.rawIdx));
const t1 = byTier('T1').slice(0, 13);
const t2 = byTier('T2').slice(0, 65);
const t3 = byTier('T3').slice(0, 42);
const selected = [...t1, ...t2, ...t3].map((x, i) => ({
  ...x,
  name: `留出·${x.chap}·${String(i + 1).padStart(3, '0')}`,
}));

if (selected.length !== 120) throw new Error(`holdout 应为 120 例，实际 ${selected.length}`);
const dup = new Set(selected.map(x => x.pillars));
if (dup.size !== selected.length) throw new Error('holdout 四柱重复');

const tuples = selected.map(x => [x.name, '滴天髓阐微（留出集）', `留出·${x.chap}`, Number(x.tier[1]), x.sex, x.pillars, x.verdict.slice(0, 120)]);
const meta = {
  version: 1,
  createdAt: '2026-12-19',
  total: selected.length,
  tiers: { T1: t1.length, T2: t2.length, T3: t3.length },
  sex: { male: selected.filter(x => x.sex === 'male').length, female: selected.filter(x => x.sex === 'female').length },
  tierMethod: '原文关键词加权粗标：T1 官爵词×2.0 / T2 功名任职词×1.5 / T3 贫夭破败词×1.2，取最高分且≥1.2；不参与 474 例开发集调参，仅作留出泛化验收。',
  source: '《滴天髓阐微》未入 474 例的合法候选；四柱均通过阴阳、五虎遁、五鼠遁校验；与开发集四柱无重复。',
  chapters: Object.fromEntries([...new Set(selected.map(x => x.chap))].map(ch => [ch, selected.filter(x => x.chap === ch).length])),
};

fs.writeFileSync(path.join(__dirname, '..', 'holdout_cases.json'), JSON.stringify({ meta, cases: selected }, null, 2) + '\n');
fs.writeFileSync(path.join(__dirname, '..', 'holdout_cases.js'),
  '// 第 98 轮：120 例留出集（《滴天髓阐微》未入 474 例开发集的合法候选；关键词粗标 tier，仅作泛化验收）\n' +
  `const HOLDOUT_META = ${JSON.stringify(meta, null, 2)};\n\n` +
  `const HOLDOUT_CASES = ${JSON.stringify(tuples, null, 2)};\n\n` +
  'if (typeof module !== \'undefined\' && module.exports) module.exports = { HOLDOUT_CASES, HOLDOUT_META };\n');
console.log('holdout built', meta);
