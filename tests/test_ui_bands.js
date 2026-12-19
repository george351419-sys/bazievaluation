const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'src/ui.html'), 'utf8');
const built = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

// 提取并执行 UI 中的分段函数，验证边界值
const blockMatch = src.match(/const SCORE_BANDS = \[[\s\S]*?\nfunction scoreLegendHTML/);
assert(blockMatch, '未找到 SCORE_BANDS / scoreBand');
const block = blockMatch[0].replace(/\nfunction scoreLegendHTML$/, '');
const scoreBand = new Function(`${block}; return scoreBand;`)();

const cases = [
  [0, 1], [33.999, 1], [34, 2], [59.999, 2], [60, 3], [69.999, 3],
  [70, 4], [74.999, 4], [75, 5], [100, 5]
];
for (const [v, id] of cases) {
  assert.strictEqual(scoreBand(v).id, id, `分数 ${v} 应落入第 ${id} 段`);
}
assert.strictEqual(scoreBand(NaN).id, 0);

for (const label of ['低于 34', '34–60', '60–70', '70–75', '75 以上', 'P20–P50', 'P50–P80', 'P80–P90', 'P90以上']) {
  assert(src.includes(label), `UI 缺少分段说明：${label}`);
  assert(built.includes(label), `构建产物缺少分段说明：${label}`);
}
for (const cls of ['score-band-1', 'score-band-2', 'score-band-3', 'score-band-4', 'score-band-5']) {
  assert(built.includes(cls), `构建产物缺少颜色类：${cls}`);
}
assert(built.includes('scoreLegendHTML()'), '结果渲染未插入颜色图例');
assert(src.includes('不同颜色代表当前口径分数在近5年全部时辰中的百分位区间'), '缺少百分位说明');
assert(src.includes('class="key-extra"') && src.includes('<em>${esc(xiangLabel)}</em>') && src.includes("'顺势喜用'"), '格局卡缺少相神/外格顺势喜用补充行');
assert(src.includes('<em>扶抑所需</em>') && src.includes('fus.fuyi_favored'), '身强身弱卡缺少扶抑所需五行补充行');
assert(src.includes('backup_xiang_shen') && src.includes('备选：'), '格局卡/明细缺少备选相神展示');
assert(src.includes('备选相神默认不命中主路线忌神') && src.includes('实际核验忌神'), '规则说明缺少备选相神豁免口径');
for (const token of ['data-app-tab="timing"','data-app-tab="bazi"','id="baziForm"','id="bzChartInput"','id="bzDetailBtn"','ENGINE.findTimeForChart','viewBazi']) {
  assert(src.includes(token), `八字评分页缺少关键结构：${token}`);
}
// 八字评分页：默认出生地北京市 + 底部分项评分细则
assert(/province:'北京市', city:'北京', longitude:116\.41/.test(src), '八字评分默认出生地应为北京市');
assert(src.includes('value="116.41"'), '八字评分经度默认值应为北京 116.41');
assert(src.includes('id="baziRules"'), '八字评分页缺少底部评分细则卡片');
assert(src.includes('function scoreRulesHTML') && src.includes('${scoreRulesHTML(r, c.complete)}') && src.includes('scoreRulesHTML(r, complete)'), '评分细则须由弹窗与八字评分页共用同一份渲染');
assert(src.includes('function renderBaziRules'), '缺少底部评分细则渲染函数');
assert(src.includes('xiang_rank') && src.includes('主相神') && src.includes('次相神'), '缺少相神主次展示');
assert(src.includes('hostile_pair') && src.includes('pure_control') && src.includes('十神敌对对'), '备选相神须按五行相克/十神敌对对判定');
assert(src.includes('五行能量占比') && src.includes('占比≥68%'), '6.1 缺少能量占比口径说明');
for (const t of ['原局评分','岁运评分','结构补充','规则封顶','择日口径','神煞口径','百分位色带']) {
  assert(src.includes(t), `评分细则缺少条目：${t}`);
}
// PWA / 离线链路：图标资源存在，构建脚本复制 PNG，且应用源码与产物不残留外部字体依赖
const buildPy = fs.readFileSync(path.join(root, 'build.py'), 'utf8');
for (const asset of ['icon-192.png', 'icon-512.png']) {
  assert(fs.existsSync(path.join(root, asset)), `PWA 图标缺失：${asset}`);
  assert(buildPy.includes(asset), `build.py 未复制 ${asset}`);
}
assert(!src.includes('miaoda.feishu.cn') && !built.includes('miaoda.feishu.cn'), '应用不应残留外部字体域名');

console.log('ui score bands tests passed');
