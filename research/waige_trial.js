// 第92轮 离线试算：暗冲/遥刑/虚官外格簇 — 结构谓词分离度 + 全量 397 例外部命中扫描
// 只读引擎/回归数据，不改 src/engine.js。
const { CASES, rows } = require('../famous_bazi_check.js');

const HIDDEN = { 子:'癸', 丑:'己癸辛', 寅:'甲丙戊', 卯:'乙', 辰:'戊乙癸', 巳:'丙戊庚', 午:'丁己', 未:'己丁乙', 申:'庚壬戊', 酉:'辛', 戌:'戊辛丁', 亥:'壬甲' };
const rowByName = new Map(rows.map(r => [r.name, r]));
function parse(p) { const a=p.trim().split(/\s+/); return {g:[a[0][0],a[1][0],a[2][0],a[3][0]], z:[a[0][1],a[1][1],a[2][1],a[3][1]], raw:a}; }
function cnt(z, ch){ return z.filter(x=>x===ch).length; }
function stemsOf(par, chars){ return par.g.filter(x=>chars.includes(x)); }
function hiddenAll(par){ return par.z.flatMap(z=>HIDDEN[z].split('')); }

// ---------- 锚点：古籍冠名暗冲/遥刑/虚官外格（正=古籍定性成格/贵命；反=古籍定性破格/不贵；瑕=带破格因素仍曾贵）----------
const ANCHORS = [
  ['王守仁·亥亥','倒飞天禄马','正'],['丞相·丑癸','倒飞天禄马','正'],['曹廊中·子壬','倒飞天禄马','正'],['丐者·亥亥','倒飞天禄马','反'],
  ['蔡妃·子子','飞天禄马','正'],['横行正使·子寅','飞天禄马','正'],['飞天填实·午丙','飞天禄马','反'],
  ['王都统制·丑丑','井栏叉','正'],['王封君·卯辰','井栏叉','正'],['井栏生员·子戌','井栏叉','反'],
  ['叶侍郎·丑丑','丑遥巳','正'],['王通判·丑丑','丑遥巳','正'],['白手·丑亥','丑遥巳','正'],
  ['娄参政·寅寅','刑合格','正'],['潘节使·未寅','刑合格','正'],['陈侍郎·戌寅','刑合格','正'],['蹭蹬·未寅','刑合格','反'],
  ['罗御史·子子','子遥巳','瑕'],['赌博人·子子','子遥巳','反'],
  ['鼠贵·未丙','六乙鼠贵','正'],['鼠贵·卯丙','六乙鼠贵','正'],['鼠贵·丑丙','六乙鼠贵','正'],['胥吏·子子','六乙鼠贵','反'],
  ['毕甫遇·子子','六阴朝阳','正'],['王郡玉·未子','六阴朝阳','正'],['张知院·酉子','六阴朝阳','正'],['西王大尉·丑子','六阴朝阳','正'],
  ['骑龙背生员·辰辰','壬骑龙背','反'],
  ['拱贵王郎中·子子','拱贵','正'],
  ['史春坊·午申','合禄','正'],['郑知府·寅申','合禄','正'],['吴知县·申申','合禄','正'],['和同知·丑申','合禄','正'],
  ['新安伯·亥子','趋乾','正'],['丁都督·辰戊','勾陈得位','正'],['李都丑·亥壬','玄武当权','正'],
  ['王耕山·庚子','财官双美','正'],['董正郎·丁巳','财官双美','正'],
  ['山御史·戌癸','年时上官星','正'],['杨洪六公·亥丁','年时上官星','正'],['黄希宪·巳辛','年时上官星','正'],
];
const anchorMap = new Map(ANCHORS.map(([n,t,p])=>[n,{type:t,pol:p}]));

// ---------- 古籍谓词：返回 {fire, breaks[], notes[]} ----------
const PRED = {
  '倒飞天禄马': p => {
    if (p.g[2] !== '癸') return {fire:false, why:'非癸日'};
    const nH = cnt(p.z,'亥'), breaks=[];
    if (nH < 2) return {fire:false, why:`亥仅${nH}位(须亥多≥2)`};
    if (p.z.includes('巳')) breaks.push('巳填实');
    if (stemsOf(p,['戊','己']).length) breaks.push('戊己官杀透干羁绊');
    return {fire:true, breaks, notes:[`亥×${nH}`]};
  },
  '飞天禄马': p => {
    if (!['庚','壬'].includes(p.g[2])) return {fire:false, why:'非庚/壬日'};
    const nZ = cnt(p.z,'子'), breaks=[];
    if (nZ < 3) return {fire:false, why:`子仅${nZ}位(须子多≥3)`};
    if (p.z.includes('午')) breaks.push('午填实');
    if (stemsOf(p,['丙','丁']).length) breaks.push('丙丁透(减分)');
    return {fire:true, breaks, notes:[`子×${nZ}`]};
  },
  '井栏叉': p => {
    if (p.g[2] !== '庚') return {fire:false, why:'非庚日'};
    if (!['申','子','辰'].every(x=>p.z.includes(x))) return {fire:false, why:'申子辰不全'};
    const breaks=[];
    if (p.z.includes('巳')||p.z.includes('午')) breaks.push('巳午填实');
    if (stemsOf(p,['丙','丁']).length) {
      if (p.z.includes('戌')||p.z.includes('巳')||p.z.includes('午')) breaks.push('丙丁透+火支填实');
      else breaks.push('丙丁透(减分)');
    }
    if (p.g.filter(x=>x==='癸').length) breaks.push('癸透泄气(减分)');
    return {fire:true, breaks, notes:['申子辰全']};
  },
  '丑遥巳': p => {
    if (!['辛','癸'].includes(p.g[2])) return {fire:false, why:'非辛/癸日'};
    const nU = cnt(p.z,'丑'), breaks=[];
    if (nU < 3) return {fire:false, why:`丑仅${nU}位(须多丑≥3)`};
    if (p.z.includes('子')) breaks.push('子合绊丑');
    if (p.z.includes('巳')) breaks.push('巳填实');
    if (p.g[2]==='辛' && stemsOf(p,['丙','丁']).length) breaks.push('丙丁透(减分)');
    if (p.g[2]==='癸' && stemsOf(p,['戊','己']).length) breaks.push('戊己透(减分)');
    return {fire:true, breaks, notes:[`丑×${nU}`]};
  },
  '刑合格': p => {
    if (p.g[2] !== '癸') return {fire:false, why:'非癸日'};
    if (!(p.g[3]==='甲' && p.z[3]==='寅')) return {fire:false, why:'非甲寅时'};
    const breaks=[];
    if (p.z.includes('巳')) breaks.push('巳填实');
    if (p.z.includes('申')) breaks.push('申冲寅/庚填实');
    if (stemsOf(p,['戊','己']).length) breaks.push('戊己官星透干羁绊');
    return {fire:true, breaks, notes:['癸日甲寅时']};
  },
  '子遥巳': p => {
    const day = p.g[2]+p.z[2], hour = p.g[3]+p.z[3];
    if (day !== '甲子' || hour !== '甲子') return {fire:false, why:'非甲子日甲子时'};
    const breaks=[];
    if (p.z.some(z=>['申','酉','丑','午'].includes(z))) breaks.push('申酉丑午绊冲');
    if (stemsOf(p,['庚','辛']).length) breaks.push('庚辛透');
    return {fire:true, breaks, notes:['甲子日甲子时']};
  },
  '六乙鼠贵': p => {
    if (p.g[2] !== '乙') return {fire:false, why:'非乙日'};
    if (!(p.g[3]==='丙' && p.z[3]==='子')) return {fire:false, why:'非丙子时'};
    const breaks=[];
    if (p.z.includes('午')) breaks.push('午冲子');
    if (p.z.some(z=>['申','酉','丑'].includes(z))) breaks.push('申酉丑(减分)');
    if (stemsOf(p,['庚','辛']).length) breaks.push('庚辛透(减分)');
    return {fire:true, breaks, notes:['乙日丙子时']};
  },
  '六阴朝阳': p => {
    if (p.g[2] !== '辛') return {fire:false, why:'非辛日'};
    if (!(p.g[3]==='戊' && p.z[3]==='子')) return {fire:false, why:'非戊子时'};
    const breaks=[];
    if (cnt(p.z,'子')>1) breaks.push('子多');
    if (p.z.includes('午')) breaks.push('午冲破');
    if (stemsOf(p,['丙','丁']).length) breaks.push('丙丁官杀显露');
    return {fire:true, breaks, notes:['辛日戊子时']};
  },
  '壬骑龙背': p => {
    if (p.g[2] !== '壬' || p.z[2] !== '辰') return {fire:false, why:'非壬辰日'};
    const nC = cnt(p.z,'辰'), breaks=[];
    if (nC < 2) return {fire:false, why:'辰不聚'};
    if (p.z.includes('戌')) breaks.push('戌填实');
    if (stemsOf(p,['戊','己','丁']).length) breaks.push('官杀透');
    return {fire:true, breaks, notes:[`辰×${nC}`]};
  },
  '拱贵': p => {
    // 日时两支夹一位：甲寅日甲子时夹丑（辛官/贵）；仅纳入已验证的甲日寅子夹丑
    const day = p.g[2]+p.z[2], hour = p.g[3]+p.z[3];
    if (!(day==='甲寅' && hour==='甲子')) return {fire:false, why:'非甲寅日甲子时'};
    const breaks=[];
    if (p.z.includes('丑')) breaks.push('丑填实');
    if (p.z.includes('未')) breaks.push('未冲丑');
    return {fire:true, breaks, notes:['夹丑']};
  },
  '合禄': p => {
    const dg=p.g[2], hz=p.g[3]+p.z[3];
    if (hz !== '庚申') return {fire:false, why:'非庚申时'};
    if (!['戊','癸'].includes(dg)) return {fire:false, why:'非戊/癸日'};
    const breaks=[];
    const yangXian = dg==='戊' ? ['甲','乙'] : ['戊','己'];
    if (stemsOf(p, yangXian).length) breaks.push('官杀透');
    return {fire:true, breaks, notes:[`${dg}日庚申时`]};
  },
  '趋乾': p => {
    if (p.g[2] !== '甲') return {fire:false, why:'非甲日'};
    const nH = cnt(p.z,'亥');
    if (nH < 2) return {fire:false, why:`亥仅${nH}位`};
    const breaks=[];
    if (p.z.includes('巳')) breaks.push('巳冲亥');
    return {fire:true, breaks, notes:[`亥×${nH}`]};
  },
  '勾陈得位': p => {
    if (!['戊','己'].includes(p.g[2])) return {fire:false, why:'非戊己日'};
    if (!['亥','卯','未'].every(x=>p.z.includes(x))) return {fire:false, why:'亥卯未官局不全'};
    const breaks=[];
    if (p.z.includes('酉')) breaks.push('酉冲卯');
    return {fire:true, breaks, notes:['亥卯未全']};
  },
  '玄武当权': p => {
    if (!['壬','癸'].includes(p.g[2])) return {fire:false, why:'非壬癸日'};
    if (!['寅','午','戌'].every(x=>p.z.includes(x))) return {fire:false, why:'寅午戌财局不全'};
    const breaks=[];
    if (p.z.includes('子')) breaks.push('子冲午');
    return {fire:true, breaks, notes:['寅午戌全']};
  },
  '财官双美': p => {
    const day = p.g[2]+p.z[2];
    if (!['壬午','癸巳'].includes(day)) return {fire:false, why:'非壬午/癸巳日'};
    // 古籍：壬午癸巳为禄马同乡；取财官透干有根为用，无冲破
    const breaks=[];
    if (day==='壬午' && (p.z.includes('子')||p.z.includes('丑'))) breaks.push('子冲丑害午');
    if (day==='癸巳' && (p.z.includes('亥')||p.z.includes('寅'))) breaks.push('亥冲寅害巳');
    return {fire:true, breaks, notes:[day+'日']};
  },
  '年时上官星': p => ({fire:false, why:'虚官口径未形式化(时上财库/年上透官混合)'}),
};

// ---------- 评估锚点 ----------
const out = [];
for (const [name, type, pol] of ANCHORS) {
  const row = rowByName.get(name);
  if (!row) { console.error('MISSING', name); continue; }
  const par = parse(row.pillars);
  const r = PRED[type] ? PRED[type](par) : {fire:false, why:'无谓词'};
  out.push({name, type, pol, pillars:row.pillars, tier:row.tier, ge:row.ge, status:row.geStatus, final:row.final, veto:row.veto,
    fire:r.fire, breaks:r.breaks||[], why:r.why||'', notes:r.notes||[]});
}
console.log('=== 锚点逐例 ===');
for (const x of out) {
  console.log([x.type.padEnd(6), x.pol, x.name.padEnd(12), `T${x.tier}`, x.pillars, `${x.ge}/${x.status}`.padEnd(14), String(x.final).padStart(5), x.veto.padEnd(14), x.fire?'FIRE':'miss', x.why||'', (x.breaks||[]).join('；'), (x.notes||[]).join('；')].join(' | '));
}

// ---------- 汇总 ----------
const byType = {};
for (const x of out) {
  const b = byType[x.type] ||= {正:0,反:0,瑕:0,firePos:0,firePosClean:0,fireNeg:0,fireNegClean:0};
  b[x.pol]++;
  if (x.fire) { if (x.pol==='正'){b.firePos++; if(!x.breaks.length) b.firePosClean++;} if (x.pol==='反'){b.fireNeg++; if(!x.breaks.length) b.fireNegClean++;} if (x.pol==='瑕') b.fireXi=x.fire; }
}
console.log('\n=== 分格分离度（fire=谓词命中；clean=无破格/减分标记）===');
for (const [t,b] of Object.entries(byType)) console.log(`${t.padEnd(7)} 正${b.正} 反${b.反}${b.瑕?' 瑕'+b.瑕:''} | 正命中 ${b.firePos}/${b.正}（干净 ${b.firePosClean}） | 反命中 ${b.fireNeg}/${b.反}（干净误命中 ${b.fireNegClean}）`);

// ---------- 全量 397 外部命中扫描 ----------
console.log('\n=== 全量 397 例：非锚点命例命中任一谓词（外部假阳性扫描）===');
let ext=0;
for (const r of rows) {
  if (anchorMap.has(r.name)) continue;
  const par = parse(r.pillars);
  for (const [type, fn] of Object.entries(PRED)) {
    const res = fn(par);
    if (res.fire) { ext++; console.log(`${type.padEnd(6)} | ${r.name} | T${r.tier} | ${r.pillars} | ${r.ge}/${r.geStatus} | ${r.final} | ${r.verdict.slice(0,40)} | breaks:${(res.breaks||[]).join('；')||'无'}`); }
  }
}
console.log('外部命中总数:', ext);
module.exports = { ANCHORS, PRED, parse };
