// 第 95 轮：古籍命例分类评分统计（平均 / 中位 / 最低 / 最高；样本 474 例复算）
// 直接读取 famous_bazi_check.js 的 rows（引擎实时复算结果），生成《古籍命例分类评分统计.md》
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const { rows } = require(path.join(root, 'famous_bazi_check.js'));

const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const med = a => { a = [...a].sort((x, y) => x - y); const n = a.length; return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; };
const fmt = x => x.toFixed(1);

function pack(list) {
  const scores = list.map(r => r.final);
  const maxR = list.reduce((a, b) => (b.final > a.final ? b : a));
  const minR = list.reduce((a, b) => (b.final < a.final ? b : a));
  return { n: list.length, avg: avg(scores), med: med(scores), min: Math.min(...scores), max: Math.max(...scores), minName: minR.name, maxName: maxR.name };
}

function table(title, groups) {
  let md = `### ${title}\n\n| 分类 | 例数 | 平均分 | 中位分 | 最低分 | 最高分 |\n| --- | ---: | ---: | ---: | ---: | ---: |\n`;
  for (const [label, list] of groups) {
    if (!list.length) continue;
    const s = pack(list);
    md += `| ${label} | ${s.n} | ${fmt(s.avg)} | ${fmt(s.med)} | ${fmt(s.min)}（${s.minName}） | ${fmt(s.max)}（${s.maxName}） |\n`;
  }
  return md + '\n';
}

// 格局大类
function geFamily(r) {
  if (r.ge.includes('专旺')) return '专旺格（曲直/炎上/润下/从革等）';
  if (r.ge.startsWith('两气成象')) return '两气成象格';
  if (r.ge.startsWith('化')) return '化气格';
  if (r.ge.startsWith('从')) return '从格（从财/从杀/从儿/从弱/从强）';
  if (['建禄格', '月劫格', '阳刃格'].includes(r.ge)) return '禄刃格（建禄/月劫/阳刃）';
  return '正格八格（官杀财印食伤）';
}
const FAMILY_ORDER = ['正格八格（官杀财印食伤）', '禄刃格（建禄/月劫/阳刃）', '从格（从财/从杀/从儿/从弱/从强）', '化气格', '专旺格（曲直/炎上/润下/从革等）', '两气成象格'];
const familyGroups = FAMILY_ORDER.map(f => [f, rows.filter(r => geFamily(r) === f)]);
const F = Object.fromEntries(familyGroups.map(([k, v]) => [k, pack(v)]));

// 格局明细（按例数降序；例数 < 3 的标注 *）
const geMap = new Map();
rows.forEach(r => { if (!geMap.has(r.ge)) geMap.set(r.ge, []); geMap.get(r.ge).push(r); });
const geGroups = [...geMap.entries()].sort((a, b) => b[1].length - a[1].length)
  .map(([k, v]) => [v.length >= 3 ? k : `${k} *`, v]);

const statusOrder = ['成格', '成中有败', '败中有救·救应有效', '败中有救·救应部分', '真破格'];
const wangOrder = ['身旺', '中和偏旺', '中和偏弱', '身弱'];
const sourceOrder = ['滴天髓', '子平真诠', '神峰通考', '千里命稿', '三命通会', '传世记载', '故宫档案'];
const tierLabel = { 1: 'T1 顶级（权臣/帝王/封疆/泰斗/巨富）', 2: 'T2 高位（要员/名宿/名家/富商）', 3: 'T3 低位（专业成名/中下小官/失意/贫夭）' };

const newNames = new Set(rows.slice(-29).map(r => r.name)); // 第 95 轮追加在 CASES 末尾
const newRows = rows.filter(r => newNames.has(r.name));
const oldRows = rows.filter(r => !newNames.has(r.name));
const all = pack(rows), oldP = pack(oldRows), newP = pack(newRows);
const statusP = Object.fromEntries(statusOrder.map(s => [s, pack(rows.filter(r => r.geStatus === s))]));
const wangP = Object.fromEntries(wangOrder.map(w => [w, pack(rows.filter(r => r.wang === w))]));
const sourceP = Object.fromEntries(sourceOrder.map(s => [s, pack(rows.filter(r => r.source === s))]));
const tierP = [1, 2, 3].map(t => pack(rows.filter(r => r.tier === t)));

const nLow = rows.filter(r => [1, 2].includes(r.tier) && r.final < 56).length;
const nHigh = rows.filter(r => r.tier === 3 && r.final > 64).length;

let md = '';
md += '# 古籍命例分类评分统计（第 95 轮复算）\n\n';
md += '> 口径：以当前正式引擎（`src/engine.js`，已落地第 94 轮 4 条窄规则 + 第 95 轮两气成象干支本气补判）对 474 例回归样本实时复算的 `final` 总分为准；中位分为升序中位数（偶数例取中间两值平均）。分数只反映原局静态评分，不含大运流年，不构成命理预测或历史归因。\n\n';
md += `## 一、总体\n\n- 样本 **${all.n} 例**（原 445 例 + 第 95 轮据《滴天髓阐微》形象/方局/坎离/干支总论补录 29 例，四柱全部通过阴阳/五虎遁/五鼠遁校验）。\n- 全样本：平均 **${fmt(all.avg)}**，中位 **${fmt(all.med)}**，最低 **${fmt(all.min)}**（${all.minName}），最高 **${fmt(all.max)}**（${all.maxName}）。\n`;
md += `- 原 445 例：平均 ${fmt(oldP.avg)}，中位 ${fmt(oldP.med)}；新增 29 例：平均 ${fmt(newP.avg)}，中位 ${fmt(newP.med)}。\n`;
md += `- 档位分层：T1 ${fmt(tierP[0].avg)}（中位 ${fmt(tierP[0].med)}，${tierP[0].n} 例）、T2 ${fmt(tierP[1].avg)}（中位 ${fmt(tierP[1].med)}，${tierP[1].n} 例）、T3 ${fmt(tierP[2].avg)}（中位 ${fmt(tierP[2].med)}，${tierP[2].n} 例）。\n`;
md += `- 背离口径：假低（T1/T2 final<56）${nLow} 例，假高（T3 final>64）${nHigh} 例。\n\n`;
md += '## 二、按档位\n\n';
md += table('档位（T1/T2/T3）', [1, 2, 3].map(t => [tierLabel[t], rows.filter(r => r.tier === t)]));
md += '## 三、按格局\n\n';
md += table('格局大类', familyGroups);
md += '注：`*` 为例数 < 3 的小样本格局，仅列参考，不宜据此下结论。\n\n';
md += table('格局明细（按例数降序）', geGroups);
md += '## 四、按格局状态 / 旺衰\n\n';
md += table('格局成败状态', statusOrder.map(s => [s, rows.filter(r => r.geStatus === s)]));
md += table('旺衰档位', wangOrder.map(w => [w, rows.filter(r => r.wang === w)]));
md += '## 五、按文献来源 / V3 否决\n\n';
md += table('文献来源', sourceOrder.map(s => [s, rows.filter(r => r.source === s)]));
md += table('V3 真破格否决', [['未触发', rows.filter(r => r.veto !== 'triggered')], ['触发 V3', rows.filter(r => r.veto === 'triggered')]]);
md += '## 六、第 95 轮新增 29 例分层（第 95 轮复算）\n\n';
md += table('新增批次按档位', [1, 2, 3].map(t => [tierLabel[t], newRows.filter(r => r.tier === t)]));

md += '## 七、关键发现\n\n';
const topGe = geGroups.filter(([, v]) => v.length >= 5).map(([k, v]) => [k, pack(v).avg]).sort((a, b) => b[1] - a[1]);
md += `1. **档位区分整体偏弱**：T1 ${fmt(tierP[0].avg)}、T2 ${fmt(tierP[1].avg)}，T1/T2 差 ${fmt(tierP[1].avg - tierP[0].avg)}；T3 ${fmt(tierP[2].avg)} 仅低约 ${fmt(Math.min(tierP[0].avg, tierP[1].avg) - tierP[2].avg)} 分。高位正格藏透/印护/官印相生路线仍被真破格或配合分项压低（假低 ${nLow}），低位破败/合绊造被成格路线抬到 70–85（假高 ${nHigh}）。\n`;
md += `2. **成败状态是最干净的区分轴**：成格 ${fmt(statusP['成格'].avg)} > 成中有败 ${fmt(statusP['成中有败'].avg)} > 败中有救·救应有效 ${fmt(statusP['败中有救·救应有效'].avg)} > 败中有救·救应部分 ${fmt(statusP['败中有救·救应部分'].avg)} > 真破格 ${fmt(statusP['真破格'].avg)}，五档单调且落差约 ${fmt(statusP['成格'].avg - statusP['真破格'].avg)} 分；问题主要在「成格」内部把贫夭/破败造也判成格。\n`;
md += `3. **特殊格局均分与识别覆盖**：专旺 ${fmt(F['专旺格（曲直/炎上/润下/从革等）'].avg)}、从格 ${fmt(F['从格（从财/从杀/从儿/从弱/从强）'].avg)}、化气 ${fmt(F['化气格'].avg)} 高于正格八格 ${fmt(F['正格八格（官杀财印食伤）'].avg)}；两气成象 ${fmt(F['两气成象格'].avg)}（第 95 轮补入相克低分锚点后均值回落），其中相克两气与日主受克路线仍偏紧。\n`;
md += `4. **格局均分（例数≥5）最高/最低**：最高 ${topGe.slice(0, 3).map(([k, v]) => `${k} ${fmt(v)}`).join('、')}；最低 ${topGe.slice(-3).map(([k, v]) => `${k} ${fmt(v)}`).join('、')}。\n`;
md += `5. **旺衰维度几乎无区分度**：${wangOrder.map(w => `${w} ${fmt(wangP[w].avg)}`).join('、')}，极差 ${fmt(Math.max(...wangOrder.map(w => wangP[w].avg)) - Math.min(...wangOrder.map(w => wangP[w].avg)))}；单靠身强身弱无法解释分数高低，需回到格局成败与救应。\n`;
md += `6. **来源差异**：滴天髓 ${fmt(sourceP['滴天髓'].avg)}（${sourceP['滴天髓'].n} 例）、子平真诠 ${fmt(sourceP['子平真诠'].avg)}、神峰通考 ${fmt(sourceP['神峰通考'].avg)}、千里命稿 ${fmt(sourceP['千里命稿'].avg)}、三命通会 ${fmt(sourceP['三命通会'].avg)}；各书判语宽严与选例倾向不同（神峰多反面锚点），不宜直接比较书的质量。\n`;
const newLowN = newRows.filter(r => [1,2].includes(r.tier) && r.final < 56).length;
const newHighN = newRows.filter(r => r.tier === 3 && r.final > 64).length;
const newHighTop = newRows.filter(r => r.tier === 3 && r.final > 64).sort((a,b)=>b.final-a.final).slice(0,3).map(r=>`${r.name} ${fmt(r.final)}`).join('、');
md += `7. **第 95 轮新增 29 例的增量提示**：新增 T1 2 例均分 ${fmt(pack(newRows.filter(r => r.tier === 1)).avg)}、中位 ${fmt(pack(newRows.filter(r => r.tier === 1)).med)}；新增 T3 8 例均分 ${fmt(pack(newRows.filter(r => r.tier === 3)).avg)}，出现 ${newHighN} 例假高（${newHighTop}），另有 ${newLowN} 例 T1/T2 新假低；说明「成格即高分」与相克两气耗身、财多身弱、官星虚脱等病仍未充分计低。\n\n`;
md += '复现：`node research/category_stats.js`；全样本明细与背离清单见《名人八字评分对照.md》。\n';

fs.writeFileSync(path.join(root, '古籍命例分类评分统计.md'), md);
fs.writeFileSync(path.join(__dirname, 'category_stats.json'), JSON.stringify({
  overall: all, old: oldP, new: newP, tier: tierP,
  family: F,
  ge: Object.fromEntries(geGroups.map(([k, v]) => [k, pack(v)])),
  status: statusP, wang: wangP, source: sourceP,
  falseLow: nLow, falseHigh: nHigh,
}, null, 1));
console.log('written 古籍命例分类评分统计.md', md.length, 'bytes');