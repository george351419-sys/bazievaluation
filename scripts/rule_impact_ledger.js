#!/usr/bin/env node
// 规则影响台账：每次修改引擎后运行，自动记录 474 例基线与三轨指标相对上一版的漂移。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const { rows } = require(path.join(ROOT, 'famous_bazi_check.js'));

const enginePath = path.join(ROOT, 'src', 'engine.js');
const engineMd5 = crypto.createHash('md5').update(fs.readFileSync(enginePath)).digest('hex');
const now = new Date();
const localDate = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
const DATE = process.argv[2] || localDate;

function mean(a){ return a.length ? a.reduce((s,x)=>s+x,0)/a.length : 0; }
function round1(x){ return Math.round(x*10)/10; }
function round3(x){ return Math.round(x*1000)/1000; }
function spearman(xs, ys){
  if (xs.length < 3) return 0;
  const rank = vals => { const idx = vals.map((v,i)=>[v,i]).sort((a,b)=>a[0]-b[0]); const r = Array(vals.length); for (let i=0;i<idx.length;){ let j=i; while (j+1<idx.length && idx[j+1][0]===idx[i][0]) j++; const rv=(i+j)/2+1; for(let k=i;k<=j;k++) r[idx[k][1]]=rv; i=j+1; } return r; };
  const rx=rank(xs), ry=rank(ys); const mx=mean(rx), my=mean(ry);
  let num=0,dx=0,dy=0; for(let i=0;i<rx.length;i++){ num+=(rx[i]-mx)*(ry[i]-my); dx+=(rx[i]-mx)**2; dy+=(ry[i]-my)**2; }
  return dx&&dy ? num/Math.sqrt(dx*dy) : 0;
}
function auc(pos, neg){ let w=0; for (const p of pos) for (const n of neg) w += p>n?1:p===n?0.5:0; return pos.length&&neg.length ? w/(pos.length*neg.length) : 0; }

const finals = rows.map(r => r.final);
const t1 = rows.filter(r=>r.tier===1), t2 = rows.filter(r=>r.tier===2), t3 = rows.filter(r=>r.tier===3);
const cur = {
  generated_at: DATE,
  engine_md5: engineMd5,
  n: rows.length,
  avg_all: round1(mean(finals)),
  avg_tier1: round1(mean(t1.map(r=>r.final))),
  avg_tier2: round1(mean(t2.map(r=>r.final))),
  avg_tier3: round1(mean(t3.map(r=>r.final))),
  spearman_tier_final: round3(spearman(rows.map(r=>r.tier), finals)),
  auc_good_vs_t3: round3(auc(rows.filter(r=>r.tier<=2).map(r=>r.final), t3.map(r=>r.final))),
  false_low_lt56: rows.filter(r=>r.tier<=2 && r.final<56).length,
  false_high_gt64: rows.filter(r=>r.tier===3 && r.final>64).length,
  mingju_avg: round1(mean(rows.map(r=>r.mingju))),
  zeri_avg: round1(mean(rows.map(r=>r.zeri))),
  zeri_negative: rows.filter(r=>r.zeri < 0).length,
  shadow_note: 'ge_quality_shadow 仅诊断，未进 final'
};
// famous_bazi_check rows 可能不携带 state/shadow；动态补充影子字段计数
try {
  const { createEngine } = require(path.join(ROOT, 'src', 'engine.js'));
  const data = { solarTerms: require(path.join(ROOT,'src','solar_terms.json')), lunarStarts: require(path.join(ROOT,'src','lunar_starts.json')), tiaohou: require(path.join(ROOT,'src','tiaohou.json')), cities: require(path.join(ROOT,'src','cities.json')) };
  const eng = createEngine(data);
  const sample = eng.computeAll({
    dateTime: '2026-03-01T12:00', timeType: 'civil', longitude: 116.41,
    sex: 'male', parentBranches: [], errorMinutes: 30
  });
  cur.engine_has_shadow = !!(sample.scores && sample.scores.tracks && sample.scores.ge_quality_shadow);
  cur.shadow_used_in_total = sample.scores.ge_quality_shadow ? sample.scores.ge_quality_shadow.used_in_total : null;
} catch (e) { cur.engine_has_shadow = false; cur.shadow_used_in_total = null; }

const histPath = path.join(ROOT, 'research', 'rule_ledger_history.json');
let hist = [];
if (fs.existsSync(histPath)) hist = JSON.parse(fs.readFileSync(histPath, 'utf8'));
const last = hist[hist.length - 1] || null;
const sameAsLast = !!(last && last.engine_md5 === engineMd5);
// 同一 engine_md5 幂等覆盖最后一条，并保留首次生成日期；漂移始终相对上一个不同引擎版本计算。
let prev = last;
if (sameAsLast) {
  prev = null;
  for (let i = hist.length - 2; i >= 0; i--) {
    if (hist[i].engine_md5 !== engineMd5) { prev = hist[i]; break; }
  }
  cur.generated_at = last.generated_at || cur.generated_at;
  hist[hist.length - 1] = cur;
} else {
  hist.push(cur);
}
fs.writeFileSync(histPath, JSON.stringify(hist, null, 2) + '\n');

const deltas = prev ? {
  avg_all: round1(cur.avg_all - prev.avg_all), avg_tier1: round1(cur.avg_tier1 - prev.avg_tier1),
  avg_tier2: round1(cur.avg_tier2 - prev.avg_tier2), avg_tier3: round1(cur.avg_tier3 - prev.avg_tier3),
  spearman: round3(cur.spearman_tier_final - prev.spearman_tier_final), auc: round3(cur.auc_good_vs_t3 - prev.auc_good_vs_t3),
  false_low: cur.false_low_lt56 - prev.false_low_lt56, false_high: cur.false_high_gt64 - prev.false_high_gt64
} : null;

const fmt = (v)=>v==null?'—':String(v);
const md = `# 规则影响台账\n\n` +
`> 自动生成：\`node scripts/rule_impact_ledger.js\`。每次改动引擎后运行；同一 \`engine_md5\` 幂等覆盖最后一条，不重复追加。\n\n` +
`## 当前快照（${cur.generated_at}）\n\n` +
`| 指标 | 当前值 | 相对上一版 |\n| --- | ---: | ---: |\n` +
`| 样本数 | ${cur.n} | — |\n` +
`| 引擎 md5 | \`${cur.engine_md5.slice(0,12)}\` | — |\n` +
`| 全样本均值 | ${cur.avg_all} | ${deltas?deltas.avg_all:'—'} |\n` +
`| T1 / T2 / T3 均值 | ${cur.avg_tier1} / ${cur.avg_tier2} / ${cur.avg_tier3} | ${deltas?`${deltas.avg_tier1} / ${deltas.avg_tier2} / ${deltas.avg_tier3}`:'—'} |\n` +
`| Spearman(层级, 综合分) | ${cur.spearman_tier_final} | ${deltas?deltas.spearman:'—'} |\n` +
`| AUC（T1+T2 vs T3） | ${cur.auc_good_vs_t3} | ${deltas?deltas.auc:'—'} |\n` +
`| 假低（<56）/ 假高（>64） | ${cur.false_low_lt56} / ${cur.false_high_gt64} | ${deltas?`${deltas.false_low} / ${deltas.false_high}`:'—'} |\n` +
`| 命局质量分均值 | ${cur.mingju_avg} | — |\n` +
`| 择日分均值 / 负分例数 | ${cur.zeri_avg} / ${cur.zeri_negative} | — |\n` +
`| 影子分接入 / 是否进正式总分 | ${cur.engine_has_shadow ? '已接入' : '未接入'} / ${cur.shadow_used_in_total === false ? '否（仅诊断）' : fmt(cur.shadow_used_in_total)} | — |\n\n` +
`## 已落地规则与影响说明\n\n` +
`| 轮次 | 变更 | 是否进正式总分 | 台账观察 |\n| --- | --- | --- | --- |\n` +
`| 第 98 轮 | 三轨拆分：命局质量分 / 择日分 / 综合分 | 否（口径拆分） | 校准仪表盘可见择日负分 ${cur.zeri_negative} 例 |\n` +
`| 第 98 轮 | 留出集 120 例 + 校准指标（AUC/KS/Bootstrap CI） | 否 | 开发集/留出集同名指标对照 |\n` +
`| 第 98 轮 | 成格质量连续影子分 \`ge_quality_shadow\` + 成对锚点 | 否（仅诊断） | 留出集 AUC 0.418，暂不并入总分 |\n` +
`| 第 113 轮 | 偏印格七杀（杀印相生）进入正式相神表与 4.2 B 档；藏支救应须来自未逢冲的中气/本气有效根，日主自根、根支逢冲或余气微根不计外部救应 | 是（4.2 B 档 / 4.1 救应门槛） | 开发集假低 ${cur.false_low_lt56}、假高 ${cur.false_high_gt64}；留出集假低 15、假高 17 |\n` +
`| 本轮 | 五行流通窄口径降档：完好无阻 +6、轻度阻断 +4、中度受阻 +2、全阻断/无流通 0 | 是（4.5 额外加分） | 开发集假低 ${cur.false_low_lt56}、假高 ${cur.false_high_gt64}；留出集假低 15、假高 17 |\n\n` +
`## 版本历史\n\n` +
`| 日期 | 引擎 md5 | 全样本均值 | T1/T2/T3 | Spearman | AUC | 假低/假高 |\n| --- | --- | ---: | --- | ---: | ---: | --- |\n` +
hist.map(h=>`| ${h.generated_at} | \`${h.engine_md5.slice(0,8)}\` | ${h.avg_all} | ${h.avg_tier1}/${h.avg_tier2}/${h.avg_tier3} | ${h.spearman_tier_final} | ${h.auc_good_vs_t3} | ${h.false_low_lt56}/${h.false_high_gt64} |`).join('\n') + `\n`;
fs.writeFileSync(path.join(ROOT, '规则影响台账.md'), md);
console.log('ledger updated:', JSON.stringify(cur));
