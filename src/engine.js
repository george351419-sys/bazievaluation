/* =====================================================================
 * 剖腹产择时系统 v3.1 · 纯前端 JS 规则引擎（实时版）
 * 说明：
 *  - 节气表（1900–2101）、农历月首表、调候表、城市经度表由离线数据内嵌；
 *  - 四柱、真太阳时、起运、4.5 流通、6.x、B1–B7、否决与计分为 JS 实现；
 *  - 4.3 旺衰能量账 / 4.1 取格与 4.2 忌神表移植自 bazixiyong V1.3.2 核心口径（JS_WS_FK_v1.3.2 / JS_GEJU_REF_v2），
 *    与 Python bazi_core 在边缘命例可能不同，页面会明确标注。
 * ===================================================================== */
(function(root, factory){
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.CTEngine = factory();
})(typeof self !== 'undefined' ? self : this, function(){
'use strict';
  // 格局成败五档：败中有救拆为救应有效（透干有根/合去忌神）与救应部分（仅藏支部分或虚透护伤）
  const GE_RESCUE_EFFECTIVE = '败中有救·救应有效';
  const GE_RESCUE_PARTIAL = '败中有救·救应部分';
  const isRescueStatus = st => st === GE_RESCUE_EFFECTIVE || st === GE_RESCUE_PARTIAL || st === '败中有救';
  // R94 规则开关（第 94 轮落地；可通过 globalThis.__R94_FLAGS 关闭单条规则做对照试算）
  const R94_FLAGS = Object.assign({ P01:true, P11A:true, P11B:true, P12A:true }, (typeof globalThis!=='undefined' && globalThis.__R94_FLAGS) || {});
  // R95 规则开关（第 95 轮落地：两气成象干支本气补判；可通过 globalThis.__R95_FLAGS 关闭对照）
  const R95_FLAGS = Object.assign({ twoLineSurface:true }, (typeof globalThis!=='undefined' && globalThis.__R95_FLAGS) || {});
  // R10 双轨影子口径：默认不替换正式总分；仅输出 alt_* 诊断字段，便于离线试算与回退。
  // alt_xiang10：相神 0–4 线性折到 0–10；alt_geju：原 4.1 状态分 + 移入的格局核心/忌神状态，按 20 分封顶。
  const R10_FLAGS = Object.assign({ dual_track_shadow:true, alt_used_in_total:false }, (typeof globalThis!=='undefined' && globalThis.__R10_FLAGS) || {});
  // R12 双轨：默认保留 legacy 4.1/4.2/4.3/4.4 正式总分；R12 只输出 r12_* 诊断轨道。
  // apply_to_total 为预留离线对照开关；当前保持关闭，正式链路未启用 R12 分项替换。
  const R12_FLAGS = Object.assign({ dual_track:true, apply_to_total:false }, (typeof globalThis!=='undefined' && globalThis.__R12_FLAGS) || {});

// 喜用神三派方向融合独立模块：Node 直接 require；浏览器由 build.py 内联为 CTXiyong
const XiyongModule = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
  ? require('./xiyong.js')
  : (typeof self !== 'undefined' ? self.CTXiyong : null);
if(!XiyongModule) throw new Error('喜用神模块 CTXiyong 未加载');

// 核心模块化：Node 直接 require；浏览器由 build.py 内联为 CTCore.*
const CoreChart = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
  ? require('./core/chart.js')
  : (typeof self !== 'undefined' && self.CTCore ? self.CTCore.chart : null);
const CoreScore = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
  ? require('./core/score.js')
  : (typeof self !== 'undefined' && self.CTCore ? self.CTCore.score : null);
if(!CoreChart || !CoreScore) throw new Error('核心模块 CTCore.chart / CTCore.score 未加载');

const STEMS = CoreChart.STEMS;
const BRANCHES = CoreChart.BRANCHES;
const ELEMENTS = CoreChart.ELEMENTS;
const STEM_EL = CoreChart.STEM_EL;
const HIDDEN = CoreChart.HIDDEN;
const BRANCH_MAIN_QI = {}; const BRANCH_EL = {};
BRANCHES.forEach(b => { BRANCH_MAIN_QI[b] = HIDDEN[b][0][0]; BRANCH_EL[b] = STEM_EL[BRANCH_MAIN_QI[b]]; });
const ROOT_WEIGHT = {本:0.6, 中:0.3, 余:0.1};
const ROOT_POLARITY_FACTOR = 0.8; // 同五行但藏干与所评天干阴阳不同：偏根折减
const NEXT_EL = {木:'火',火:'土',土:'金',金:'水',水:'木'};
const CONTROLS = {木:'土',土:'水',水:'火',火:'金',金:'木'};
const STEM_HE_PAIR = new Set(['甲己','己甲','乙庚','庚乙','丙辛','辛丙','丁壬','壬丁','戊癸','癸戊']);
const CONTROLLED_BY = {}; Object.keys(CONTROLS).forEach(k => CONTROLLED_BY[CONTROLS[k]] = k);
const PILLARS = CoreChart.PILLARS;
const ROLE_CN = CoreChart.ROLE_CN;
const JIE_NAMES = ['小寒','立春','惊蛰','清明','立夏','芒种','小暑','立秋','白露','寒露','立冬','大雪'];
const CLASH_PAIRS = [['子','午'],['丑','未'],['寅','申'],['卯','酉'],['辰','戌'],['巳','亥']];
const SIZHENG = ['子','午','卯','酉'];
const SIZHENG_PAIRS = [['子','午'],['卯','酉']];
const YANG_STEMS = new Set(['甲','丙','戊','庚','壬']);
const YANG_BRANCHES = new Set(['子','寅','辰','午','申','戌']);
const CLASH = new Set(); CLASH_PAIRS.forEach(([a,b]) => { CLASH.add(a+b); CLASH.add(b+a); });
const SIX_HE = [['子','丑'],['寅','亥'],['卯','戌'],['辰','酉'],['巳','申'],['午','未']];
const SAN_HE = {水:['申','子','辰'], 木:['亥','卯','未'], 火:['寅','午','戌'], 金:['巳','酉','丑']};
// 原局半三合（生旺 / 旺墓半合）标签：用于 R12 根支逢冲时判断是否「有合减半」。
const HALF_SANHE_LABEL = {};
Object.keys(SAN_HE).forEach(el=>{
  const [a,b,c] = SAN_HE[el];
  HALF_SANHE_LABEL[a+b] = HALF_SANHE_LABEL[b+a] = `半三合${el}`;
  HALF_SANHE_LABEL[b+c] = HALF_SANHE_LABEL[c+b] = `半三合${el}`;
});
const SAN_HUI = {水:['亥','子','丑'], 木:['寅','卯','辰'], 火:['巳','午','未'], 金:['申','酉','戌']};
const SAN_XING = [['寅','巳','申'],['丑','戌','未']];
const XING_PAIR = [['子','卯'],['寅','巳'],['巳','申'],['丑','戌'],['戌','未']];
const SELF_XING = ['辰','午','酉','亥'];
const LIU_HAI = [['子','未'],['丑','午'],['寅','巳'],['卯','辰'],['申','亥'],['酉','戌']];
const XING_CHONG = new Set(['寅申','申寅','丑未','未丑']);
const SS_GOOD = ['天乙贵人','天德贵人','月德贵人','文昌贵人','太极贵人','国印贵人','禄神','金舆','将星','红鸾','天喜'];
const SS_BAD = ['羊刃','劫煞','灾煞','孤辰','寡宿'];
const V1_RULES = {巳:['V1-Si','水'], 午:['V1-Wu','水'], 未:['V1-Wei','水'], 亥:['V1-Hai','火'], 子:['V1-Zi','火'], 丑:['V1-Chou','火']};
const YANG_GONG = new Set(['1-13','2-11','3-9','4-7','5-5','6-3','7-1','7-29','8-27','9-25','10-23','11-21','12-19']);
const SHI_E = new Set(['甲辰','乙巳','丙申','丁亥','戊戌','己丑','庚辰','辛巳','壬申','癸亥']);
const AGE_BANDS = [[0,6,.2],[6,18,.4],[18,20,.5],[20,23,.8],[23,39,1.2],[39,50,1.0],[50,55,.4]];
const AGE_WEIGHT_SUM = 499.2;
const YEAR_DAYS = 365.2425;

const pad2 = n => String(n).padStart(2,'0');
const clamp = CoreScore.clamp;
const round = CoreScore.round;
const roundEven = (x,d=2) => { const f=10**d, y=x*f, fl=Math.floor(y+1e-12), fr=y-fl; let r; if(Math.abs(fr-0.5)<1e-9) r = (fl%2===0)?fl:fl+1; else r = Math.round(y); return r/f; };
const uniq = arr => [...new Set(arr)];
const setEq = (a,b) => a.size === b.size && [...a].every(x => b.has(x));

function createEngine(DATA){
  const NAMES = DATA.solarTerms.names;
  const termYears = DATA.solarTerms.years;
  const termStartYear = DATA.solarTerms.start;
  const terms = [];
  termYears.forEach((yearArr, yi) => {
    yearArr.forEach((t, idx) => { if (t != null) terms.push({name:NAMES[idx], idx, time:t, year:termStartYear+yi}); });
  });
  terms.sort((a,b) => a.time - b.time);
  const termTimes = terms.map(t => t.time);
  const lunarStarts = DATA.lunarStarts;
  const lunarDays = lunarStarts.map(x => x[0]);
  const tiaohouTable = DATA.tiaohou;

  function lowerBound(arr, val){ let lo=0, hi=arr.length; while(lo<hi){ const mid=(lo+hi)>>1; if(arr[mid] < val) lo=mid+1; else hi=mid; } return lo; }
  function jdn(y,m,d){ const a=Math.floor((14-m)/12), y2=y+4800-a, m2=m+12*a-3; return d + Math.floor((153*m2+2)/5) + 365*y2 + Math.floor(y2/4) - Math.floor(y2/100) + Math.floor(y2/400) - 32045; }
  function epochDayFromYMD(y,m,d){ return Math.floor(Date.UTC(y, m-1, d) / 86400000); }
  function partsFromWall(wallSec){ const d = new Date(wallSec*1000); return {y:d.getUTCFullYear(), m:d.getUTCMonth()+1, d:d.getUTCDate(), hh:d.getUTCHours(), mi:d.getUTCMinutes(), ss:d.getUTCSeconds()}; }
  function wallFromParts(p){ return Math.floor(Date.UTC(p.y, p.m-1, p.d, p.hh||0, p.mi||0, p.ss||0)/1000); }
  function fmtWall(wallSec, sec=false){ const p=partsFromWall(wallSec); return `${p.y}-${pad2(p.m)}-${pad2(p.d)} ${pad2(p.hh)}:${pad2(p.mi)}${sec?':'+pad2(p.ss):''}`; }
  function parseInputLocal(str){
    const m = String(str).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if(!m) throw new Error('时间格式应为 YYYY-MM-DDTHH:mm');
    const p = {y:+m[1], m:+m[2], d:+m[3], hh:+m[4], mi:+m[5], ss:0};
    const check = new Date(Date.UTC(p.y, p.m-1, p.d, p.hh, p.mi));
    if(check.getUTCFullYear()!==p.y || check.getUTCMonth()+1!==p.m || check.getUTCDate()!==p.d || check.getUTCHours()!==p.hh || check.getUTCMinutes()!==p.mi) throw new Error('时间无效');
    if(p.y < 1901 || p.y > 2099) throw new Error('当前演示支持 1901–2099 年');
    return p;
  }
  function equationOfTimeMin(y,m,d,hh){
    const start = Date.UTC(y,0,1)/86400000, cur = Date.UTC(y,m-1,d)/86400000;
    const N = Math.floor(cur - start) + 1;
    const g = 2*Math.PI/365 * (N - 1 + (hh - 12)/24);
    return 229.18 * (0.000075 + 0.001868*Math.cos(g) - 0.032077*Math.sin(g) - 0.014615*Math.cos(2*g) - 0.040849*Math.sin(2*g));
  }
  function solarTimeOffsetMin(civilParts, lon){
    const N = Math.floor((Date.UTC(civilParts.y,civilParts.m-1,civilParts.d) - Date.UTC(civilParts.y,0,1))/86400000) + 1;
    const g = 2*Math.PI/365 * (N - 1 + ((civilParts.hh||0) + (civilParts.mi||0)/60 - 12)/24);
    const eot = 229.18 * (0.000075 + 0.001868*Math.cos(g) - 0.032077*Math.sin(g) - 0.014615*Math.cos(2*g) - 0.040849*Math.sin(2*g));
    return {lonMin: 4*(lon - 120), eotMin: eot, totalMin: 4*(lon - 120) + eot};
  }

  // 真太阳时时辰区间 -> 对应北京时间（民用时）区间；返回精确到分钟的起止日期/时刻
  function trueSolarMinuteToCivil(y,m,d,trueMin,lon){
    const trueWall=Date.UTC(y,m-1,d,0,0,0)/1000 + trueMin*60;
    let cw=trueWall;
    for(let i=0;i<4;i++){
      const off=solarTimeOffsetMin(partsFromWall(cw), lon).totalMin;
      cw=trueWall - off*60;
    }
    const rounded=Math.round(cw/60)*60;
    const p=partsFromWall(rounded);
    return {date:`${p.y}-${pad2(p.m)}-${pad2(p.d)}`, time:`${pad2(p.hh)}:${pad2(p.mi)}`, wall:rounded};
  }
  function trueSolarWindowToCivil(dateStr,startMin,endMin,lon){
    const m=String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if(!m) throw new Error('日期格式应为 YYYY-MM-DD');
    const y=+m[1], mo=+m[2], d=+m[3];
    const lonNum=Number(lon);
    if(!Number.isFinite(lonNum) || lonNum<60 || lonNum>150) throw new Error('经度需在 60–150°E 之间');
    const s=trueSolarMinuteToCivil(y,mo,d,startMin,lonNum);
    const e=trueSolarMinuteToCivil(y,mo,d,endMin,lonNum);
    return {start:`${s.date} ${s.time}`, end:`${e.date} ${e.time}`,
      start_date:s.date, start_time:s.time, end_date:e.date, end_time:e.time,
      start_wall:s.wall, end_wall:e.wall};
  }

  // ---------- 节气 ----------
  function prevTerm(instant){ const i = lowerBound(termTimes, instant) - 1; return i >= 0 ? terms[i] : null; }
  function nextTerm(instant){ const i = lowerBound(termTimes, instant); return i < terms.length ? terms[i] : null; }
  // 月令节气：取「≤ 当前时刻」的最近一个节（交节瞬间即进入新月令）
  function prevJie(instant){
    let i = lowerBound(termTimes, instant + 1) - 1;
    while(i >= 0 && terms[i].idx % 2 !== 0) i--;
    return i >= 0 ? terms[i] : null;
  }
  // 起运逆排：取「< 当前时刻」的上一节（出生恰逢交节时不取本节 0 分钟）
  function prevJieStrict(instant){
    let i = lowerBound(termTimes, instant) - 1;
    while(i >= 0 && terms[i].idx % 2 !== 0) i--;
    return i >= 0 ? terms[i] : null;
  }
  // 起运顺排：取「> 当前时刻」的下一节（出生恰逢交节时不取本节 0 分钟）
  function nextJie(instant){
    let i = lowerBound(termTimes, instant + 1);
    while(i < terms.length && terms[i].idx % 2 !== 0) i++;
    return i < terms.length ? terms[i] : null;
  }
  function termByName(year, name){
    const yi = year - termStartYear; if(yi < 0 || yi >= termYears.length) return null;
    const nameIdx = NAMES.indexOf(name); const t = termYears[yi][nameIdx];
    return t == null ? null : {name, idx:nameIdx, time:t, year};
  }
  function termsBetween(startSec, endSec){
    let i = lowerBound(termTimes, startSec); const out = [];
    while(i < terms.length && terms[i].time <= endSec){ out.push(terms[i]); i++; }
    return out;
  }
  function currentZhongQi(instant){
    // 当前月令（节）之后的下一个中气（奇数 index）
    const pj = prevJie(instant);
    if(!pj) return null;
    let i = lowerBound(termTimes, pj.time + 1);
    while(i < terms.length && terms[i].idx % 2 === 0) i++;
    return i < terms.length ? terms[i] : null;
  }

  // ---------- 四柱 ----------
  function yearPillar(instant){
    const y = partsFromPartsEpoch(instant).y;
    const lichun = termByName(y, '立春');
    const yy = (lichun && instant < lichun.time) ? y - 1 : y;
    return {year:yy, gan: STEMS[((yy - 4) % 10 + 10) % 10], zhi: BRANCHES[((yy - 4) % 12 + 12) % 12], ganIdx: ((yy - 4) % 10 + 10) % 10};
  }
  function partsFromPartsEpoch(epoch){ const p = partsFromWall(epoch + 8*3600); return p; }
  function monthPillar(instant){
    const yp = yearPillar(instant);
    const pj = prevJie(instant);
    if(!pj) throw new Error('节气表范围不足');
    const k = pj.idx / 2; // 0..11
    const branchIdx = (k + 1) % 12; // 小寒->丑1, 立春->寅2...
    // 从立春(寅2)起算的月序：offset = (branchIdx - 2 + 12) % 12
    const offset = (branchIdx - 2 + 12) % 12;
    const ganIdx = ((yp.ganIdx % 5) * 2 + 2 + offset) % 10;
    return {gan: STEMS[ganIdx], zhi: BRANCHES[branchIdx], jie: pj, ganIdx, branchIdx, monthOffset: offset};
  }
  function dayPillar(wallSec){
    const p = partsFromWall(wallSec);
    const idx = ((jdn(p.y, p.m, p.d) + 49) % 60 + 60) % 60;
    return {gan: STEMS[idx % 10], zhi: BRANCHES[idx % 12], idx, dateParts:p};
  }
  function hourPillar(wallSec, dayP){
    const p = partsFromWall(wallSec);
    const branchIdx = Math.floor(((p.hh + 1) % 24) / 2);
    const d = partsFromWall(wallSec);
    let dayGanIdx = STEMS.indexOf(dayP.gan);
    if(p.hh >= 23) dayGanIdx = (dayGanIdx + 1) % 10; // 晚子时：日柱不变，时干按次日日干起子时
    const ziStem = (dayGanIdx % 5) * 2;
    const ganIdx = (ziStem + branchIdx) % 10;
    return {gan: STEMS[ganIdx], zhi: BRANCHES[branchIdx], ganIdx, branchIdx};
  }
  function buildChart(physicalEpoch, wallClock){
    const y = yearPillar(physicalEpoch), m = monthPillar(physicalEpoch), d = dayPillar(wallClock), h = hourPillar(wallClock, d);
    return {year:{gan:y.gan,zhi:y.zhi}, month:{gan:m.gan,zhi:m.zhi}, day:{gan:d.gan,zhi:d.zhi}, hour:{gan:h.gan,zhi:h.zhi}};
  }
  function chartString(c){ return PILLARS.map(p => c[p].gan + c[p].zhi).join(' '); }
  function chartDateMeta(physicalEpoch, wallClock){
    return {civil: fmtWall(physicalEpoch + 8*3600), wall: fmtWall(wallClock)};
  }

  // ---------- 根气 / 存在 ----------
  function clashedPairs(chart){
    const out = [];
    for(let i=0;i<4;i++) for(let j=i+1;j<4;j++){
      const a=PILLARS[i], b=PILLARS[j];
      if(CLASH.has(chart[a].zhi + chart[b].zhi)) out.push([a,b]);
    }
    return out;
  }
  function elementPresence(chart){
    const vis = {}, hid = {};
    PILLARS.forEach(p => { vis[p] = STEM_EL[chart[p].gan]; hid[p] = HIDDEN[chart[p].zhi].map(([g,lv]) => [g, lv, STEM_EL[g]]); });
    return {vis, hid};
  }
  function bridgeWxEl(a,b){
    if(CONTROLS[a]===b) return NEXT_EL[a];
    if(CONTROLS[b]===a) return NEXT_EL[b];
    return null;
  }
  function presentElements(chart){
    const pres = elementPresence(chart); const s = new Set(Object.values(pres.vis));
    PILLARS.forEach(p => pres.hid[p].forEach(([g,lv,el]) => s.add(el)));
    return s;
  }
  function countElement(chart, el){
    const pres = elementPresence(chart);
    let v=0,h=0;
    PILLARS.forEach(p => { if(pres.vis[p]===el) v++; pres.hid[p].forEach(x => { if(x[2]===el) h++; }); });
    return {visible_count:v, hidden_count:h, total_count:v+h};
  }
  function makeRootCalculator(chart){
    const clashes = clashedPairs(chart); const clashed = new Set(); clashes.forEach(([a,b]) => {clashed.add(a);clashed.add(b);});
    const cache = {};
    // targetGan 传入所评天干时：同五行同阴阳按 1.0，同五行异阴阳（偏根）按 0.80 折减；不传则按五行汇总（不折减）
    return function rootOf(el, targetGan){
      const key = targetGan ? `${el}|${targetGan}` : el;
      if(cache[key] != null) return cache[key];
      let score = 0; const evidence = [];
      PILLARS.forEach(p => {
        const zhi = chart[p].zhi;
        HIDDEN[zhi].forEach(([gan, lv]) => {
          if(STEM_EL[gan] !== el) return;
          const samePolarity = !targetGan || yinYang(gan)===yinYang(targetGan);
          const polarityFactor = samePolarity ? 1 : ROOT_POLARITY_FACTOR;
          const w = ROOT_WEIGHT[lv] * (p==='month'?1.2:1) * (clashed.has(p)?0.7:1) * polarityFactor;
          score += w; evidence.push({pillar:p, branch:zhi, hidden_stem:gan, hidden_level:lv, clashed:clashed.has(p), target_stem:targetGan||null, same_polarity:samePolarity, polarity_factor:polarityFactor, weight:round(w,4)});
        });
      });
      const out = {root_level: round(Math.min(1, score), 4), evidence};
      cache[key] = out; return out;
    };
  }

  // ---------- 十神 / 旺衰 / 格局适配层 ----------
  function yinYang(gan){ return STEMS.indexOf(gan) % 2 === 0 ? '阳' : '阴'; }
  function tenGod(dayGan, other){
    const de = STEM_EL[dayGan], oe = STEM_EL[other], same = yinYang(dayGan) === yinYang(other);
    if(de === oe) return same ? '比肩' : '劫财';
    if(NEXT_EL[de] === oe) return same ? '食神' : '伤官';
    if(CONTROLS[de] === oe) return same ? '偏财' : '正财';
    if(CONTROLS[oe] === de) return same ? '七杀' : '正官';
    return same ? '偏印' : '正印';
  }
  function luBranch(dayGan){
    return {甲:'寅',乙:'卯',丙:'巳',丁:'午',戊:'巳',己:'午',庚:'申',辛:'酉',壬:'亥',癸:'子'}[dayGan];
  }
  // 取某五行的代表天干：优先原局透出的同五行天干；否则取与日主同阴阳的干（保证根气阴阳口径稳定）
  function repStemForEl(el, chart, dayGan){
    const vis=PILLARS.map(p=>chart[p].gan).filter(g=>STEM_EL[g]===el);
    if(vis.length) return vis.find(g=>yinYang(g)===yinYang(dayGan)) || vis[0];
    const cands=STEMS.filter(g=>STEM_EL[g]===el);
    return cands.find(g=>yinYang(g)===yinYang(dayGan)) || cands[0];
  }

  // ---------- 纳音 / 十二长生 / 空亡 ----------
  const NAYIN_NAMES = ['海中金','炉中火','大林木','路旁土','剑锋金','山头火','涧下水','城头土','白蜡金','杨柳木','泉中水','屋上土','霹雳火','松柏木','长流水','沙中金','山下火','平地木','壁上土','金箔金','覆灯火','天河水','大驿土','钗钏金','桑柘木','大溪水','沙中土','天上火','石榴木','大海水'];
  const NAYIN_MAP = {};
  for(let i=0;i<60;i++) NAYIN_MAP[STEMS[i%10]+BRANCHES[i%12]] = NAYIN_NAMES[Math.floor(i/2)];
  function nayin(gan,zhi){ return NAYIN_MAP[gan+zhi] || ''; }
  const STAGE_ORDER = ['长生','沐浴','冠带','临官','帝旺','衰','病','死','墓','绝','胎','养'];
  const STAGE_START = {甲:11,乙:6,丙:2,丁:9,戊:2,己:9,庚:5,辛:0,壬:8,癸:3}; // 亥午寅酉寅酉巳子申卯
  function stageOf(gan, zhi){
    const si = STEMS.indexOf(gan), bi = BRANCHES.indexOf(zhi);
    if(si < 0 || bi < 0) return '';
    const dir = (si % 2 === 0) ? 1 : -1;
    const offset = ((bi - STAGE_START[gan]) * dir % 12 + 12) % 12;
    return STAGE_ORDER[offset];
  }
  function xunOf(gan, zhi){
    let idx = -1;
    for(let i=0;i<60;i++) if(STEMS[i%10]===gan && BRANCHES[i%12]===zhi){ idx=i; break; }
    if(idx < 0) return {xun:null, void_branches:[]};
    const xun = Math.floor(idx/10);
    const names = ['甲子','甲戌','甲申','甲午','甲辰','甲寅'];
    const start = (10 - 2*xun + 12) % 12;
    return {xun: names[xun], void_branches:[BRANCHES[start], BRANCHES[(start+1)%12]]};
  }
  function xunKongOf(gan, zhi){ return xunOf(gan, zhi).void_branches; }

  // ---------- 神煞（常用条目，全部按原局年干/日干/年支/日支/月支查） ----------
  const SS_TIANYI = {甲:['丑','未'],戊:['丑','未'],庚:['丑','未'],乙:['子','申'],己:['子','申'],丙:['亥','酉'],丁:['亥','酉'],壬:['卯','巳'],癸:['卯','巳'],辛:['寅','午']};
  const SS_WENCHANG = {甲:'巳',乙:'午',丙:'申',戊:'申',丁:'酉',己:'酉',庚:'亥',辛:'子',壬:'寅',癸:'卯'};
  const SS_LUSHEN = {甲:'寅',乙:'卯',丙:'巳',戊:'巳',丁:'午',己:'午',庚:'申',辛:'酉',壬:'亥',癸:'子'};
  const SS_YANGREN = {甲:'卯',丙:'午',戊:'午',庚:'酉',壬:'子'};
  const SS_TAIJI = {甲:['子','午'],乙:['子','午'],丙:['卯','酉'],丁:['卯','酉'],戊:['辰','戌','丑','未'],己:['辰','戌','丑','未'],庚:['寅','亥'],辛:['寅','亥'],壬:['巳','申'],癸:['巳','申']};
  const SS_GUOYIN = {甲:'戌',乙:'亥',丙:'丑',丁:'寅',戊:'丑',己:'寅',庚:'辰',辛:'巳',壬:'未',癸:'申'};
  const SS_JINYU = {甲:'辰',乙:'巳',丙:'未',丁:'申',戊:'未',己:'申',庚:'戌',辛:'亥',壬:'丑',癸:'寅'};
  const SS_TIANDE = {寅:'丁',卯:'申',辰:'壬',巳:'辛',午:'亥',未:'甲',申:'癸',酉:'寅',戌:'丙',亥:'乙',子:'巳',丑:'庚'};
  const SS_SANHE_INFO = {
    寅:{key:'寅午戌',中心:'午',将星:'午',华盖:'戌',驿马:'申',劫煞:'亥',灾煞:'子',桃花:'卯',月德:'丙'},
    午:{key:'寅午戌',中心:'午',将星:'午',华盖:'戌',驿马:'申',劫煞:'亥',灾煞:'子',桃花:'卯',月德:'丙'},
    戌:{key:'寅午戌',中心:'午',将星:'午',华盖:'戌',驿马:'申',劫煞:'亥',灾煞:'子',桃花:'卯',月德:'丙'},
    申:{key:'申子辰',中心:'子',将星:'子',华盖:'辰',驿马:'寅',劫煞:'巳',灾煞:'午',桃花:'酉',月德:'壬'},
    子:{key:'申子辰',中心:'子',将星:'子',华盖:'辰',驿马:'寅',劫煞:'巳',灾煞:'午',桃花:'酉',月德:'壬'},
    辰:{key:'申子辰',中心:'子',将星:'子',华盖:'辰',驿马:'寅',劫煞:'巳',灾煞:'午',桃花:'酉',月德:'壬'},
    巳:{key:'巳酉丑',中心:'酉',将星:'酉',华盖:'丑',驿马:'亥',劫煞:'寅',灾煞:'卯',桃花:'午',月德:'庚'},
    酉:{key:'巳酉丑',中心:'酉',将星:'酉',华盖:'丑',驿马:'亥',劫煞:'寅',灾煞:'卯',桃花:'午',月德:'庚'},
    丑:{key:'巳酉丑',中心:'酉',将星:'酉',华盖:'丑',驿马:'亥',劫煞:'寅',灾煞:'卯',桃花:'午',月德:'庚'},
    亥:{key:'亥卯未',中心:'卯',将星:'卯',华盖:'未',驿马:'巳',劫煞:'申',灾煞:'酉',桃花:'子',月德:'甲'},
    卯:{key:'亥卯未',中心:'卯',将星:'卯',华盖:'未',驿马:'巳',劫煞:'申',灾煞:'酉',桃花:'子',月德:'甲'},
    未:{key:'亥卯未',中心:'卯',将星:'卯',华盖:'未',驿马:'巳',劫煞:'申',灾煞:'酉',桃花:'子',月德:'甲'}
  };
  const SS_HONGLUAN = {子:'卯',丑:'寅',寅:'丑',卯:'子',辰:'亥',巳:'戌',午:'酉',未:'申',申:'未',酉:'午',戌:'巳',亥:'辰'};
  const SS_TIANXI = {子:'酉',丑:'申',寅:'未',卯:'午',辰:'巳',巳:'辰',午:'卯',未:'寅',申:'丑',酉:'子',戌:'亥',亥:'戌'};
  const SS_GUCHEN = {亥:'寅',子:'寅',丑:'寅',寅:'巳',卯:'巳',辰:'巳',巳:'申',午:'申',未:'申',申:'亥',酉:'亥',戌:'亥'};
  const SS_GAUSU = {亥:'戌',子:'戌',丑:'戌',寅:'丑',卯:'丑',辰:'丑',巳:'辰',午:'辰',未:'辰',申:'未',酉:'未',戌:'未'};
  function shenshaForTarget(gan, zhi, chart){
    const out = [];
    const add = (name, basis) => { if(!out.some(x=>x.name===name)) out.push({name, basis}); };
    const dayGan = chart.day.gan, yearGan = chart.year.gan, dayZhi = chart.day.zhi, yearZhi = chart.year.zhi, monthZhi = chart.month.zhi;
    const stemRefs = [['日干', dayGan], ['年干', yearGan]];
    stemRefs.forEach(([label, st])=>{
      if((SS_TIANYI[st]||[]).includes(zhi)) add('天乙贵人', `${label}${st}见${zhi}`);
      if(SS_WENCHANG[st]===zhi) add('文昌贵人', `${label}${st}见${zhi}`);
      if((SS_TAIJI[st]||[]).includes(zhi)) add('太极贵人', `${label}${st}见${zhi}`);
      if(SS_GUOYIN[st]===zhi) add('国印贵人', `${label}${st}见${zhi}`);
    });
    if(SS_LUSHEN[dayGan]===zhi) add('禄神', `日干${dayGan}见${zhi}`);
    if(SS_YANGREN[dayGan]===zhi) add('羊刃', `日干${dayGan}见${zhi}`);
    if(SS_JINYU[dayGan]===zhi) add('金舆', `日干${dayGan}见${zhi}`);
    const td = SS_TIANDE[monthZhi];
    if(td && (td===gan || td===zhi)) add('天德贵人', `月支${monthZhi}见${td}`);
    const mInfo = SS_SANHE_INFO[monthZhi];
    if(mInfo && gan===mInfo.月德) add('月德贵人', `月支${monthZhi}（${mInfo.key}）见${mInfo.月德}`);
    const branchRefs = [['日支', dayZhi], ['年支', yearZhi]];
    branchRefs.forEach(([label, bz])=>{
      const info = SS_SANHE_INFO[bz]; if(!info) return;
      if(info.将星===zhi) add('将星', `${label}${bz}（${info.key}）见${zhi}`);
      if(info.华盖===zhi) add('华盖', `${label}${bz}（${info.key}）见${zhi}`);
      if(info.驿马===zhi) add('驿马', `${label}${bz}（${info.key}）见${zhi}`);
      if(info.劫煞===zhi) add('劫煞', `${label}${bz}（${info.key}）见${zhi}`);
      if(info.灾煞===zhi) add('灾煞', `${label}${bz}（${info.key}）见${zhi}`);
      if(info.桃花===zhi) add('桃花', `${label}${bz}（${info.key}）见${zhi}`);
    });
    if(SS_HONGLUAN[yearZhi]===zhi) add('红鸾', `年支${yearZhi}见${zhi}`);
    if(SS_TIANXI[yearZhi]===zhi) add('天喜', `年支${yearZhi}见${zhi}`);
    if(SS_GUCHEN[yearZhi]===zhi) add('孤辰', `年支${yearZhi}见${zhi}`);
    if(SS_GAUSU[yearZhi]===zhi) add('寡宿', `年支${yearZhi}见${zhi}`);
    const xk = xunKongOf(chart.day.gan, chart.day.zhi);
    if(xk.includes(zhi)) add('空亡', `日柱${chart.day.gan}${chart.day.zhi}旬空${xk.join('')}`);
    return out;
  }
  function collectShensha(chart){
    const byPillar = {};
    PILLARS.forEach(p => { byPillar[p] = shenshaForTarget(chart[p].gan, chart[p].zhi, chart); });
    return byPillar;
  }
  function evaluateShenshaAdjust(baziDetail){
    const present={};
    PILLARS.forEach(p=>((baziDetail.shensha||{})[p]||[]).forEach(s=>{ if(!present[s.name]) present[s.name]=[]; if(!present[s.name].includes(p)) present[s.name].push(p); }));
    const bonuses=SS_GOOD.filter(n=>present[n]).map(n=>({name:n,delta:0.5,pillars:present[n]}));
    const penalties=SS_BAD.filter(n=>present[n]).map(n=>({name:n,delta:-0.5,pillars:present[n]}));
    const raw=round(0.5*bonuses.length-0.5*penalties.length,2);
    const score=clamp(raw,-5,5);
    return {score:round(score,2),raw,cap_min:-5,cap_max:5,capped:score!==raw,bonuses,penalties,unscored:['桃花','驿马','华盖','空亡'],count_rule:'同一神煞在四柱多柱出现只计一次；大运神煞不计分',good_rule:'吉神每个 +0.5，最高 +5',bad_rule:'凶煞每个 -0.5，最低 -5'};
  }
  function buildBaziDetail(chart){
    const pillars = {};
    PILLARS.forEach(p => {
      const gan=chart[p].gan, zhi=chart[p].zhi;
      const pxk = xunOf(gan, zhi);
      pillars[p] = {
        gan, zhi, gan_el:STEM_EL[gan], zhi_el:BRANCH_EL[zhi],
        ten_god: p==='day' ? '日主' : tenGod(chart.day.gan, gan),
        branch_ten_god: tenGod(chart.day.gan, BRANCH_MAIN_QI[zhi]),
        hidden: HIDDEN[zhi].map(([g,lv])=>({gan:g, level:lv, el:STEM_EL[g], ten_god:tenGod(chart.day.gan, g)})),
        nayin: nayin(gan, zhi), xingyun: stageOf(chart.day.gan, zhi), zizuo: stageOf(gan, zhi),
        xunkong: pxk.void_branches, xun: pxk.xun
      };
    });
    const xk = xunOut(chart.day.gan, chart.day.zhi);
    return {
      day_gan: chart.day.gan, day_el: STEM_EL[chart.day.gan],
      pillars, shensha: collectShensha(chart),
      xunkong: { day: xk.void_branches, xun: xk.xun, hit_pillars: PILLARS.filter(p=>xk.void_branches.includes(chart[p].zhi)) }
    };
  }
  function xunOut(gan,zhi){ return xunOf(gan,zhi); }

  // ---------- 旺衰能量账（移植 bazixiyong V1.3.2 核心口径）----------
  const CS_10GAN = {甲:'亥',乙:'午',丙:'寅',丁:'酉',戊:'寅',己:'酉',庚:'巳',辛:'子',壬:'申',癸:'卯'};
  const LU_10GAN = {甲:'寅',乙:'卯',丙:'巳',丁:'午',戊:'巳',己:'午',庚:'申',辛:'酉',壬:'亥',癸:'子'};
  const YANGREN_10GAN = {甲:'卯',丙:'午',戊:'午',庚:'酉',壬:'子'};
  const YIN_DIWANG_10GAN = {乙:'寅',丁:'巳',己:'巳',辛:'申',癸:'亥'};
  const DIST_FACTOR = [0.8,0.9,1.0,0.9];
  const CLASH_PARTNER = {}; CLASH_PAIRS.forEach(([a,b])=>{ CLASH_PARTNER[a]=b; CLASH_PARTNER[b]=a; });
  const TIER_ENERGIES = {1:[100], 2:[70,30], 3:[60,30,10]};
  const ROOT_LEVEL_LABEL = {0:'无根',1:'余气/微根',2:'本气/长生强根',3:'中气根'};
  const ROOT_LEVEL_LEGACY = {0:0,1:0.25,2:0.8,3:0.45};
  function elRelation(wx, dayEl){
    if(wx===dayEl) return 'bi';
    if(NEXT_EL[wx]===dayEl) return 'yin';
    if(NEXT_EL[dayEl]===wx) return 'shishen';
    if(CONTROLS[wx]===dayEl) return 'guansha';
    if(CONTROLS[dayEl]===wx) return 'cai';
    return 'cai';
  }
  const STORE_WUXING = {辰:'水',戌:'火',丑:'金',未:'木'};
  function refRootLevel(zhis, wx, gan, opened, branchHua){
    let strong=false, middle=false, micro=false;
    zhis.forEach((zhi,i) => {
      if(branchHua && branchHua[i]){
        if(branchHua[i]===wx) strong=true;
        return;
      }
      HIDDEN[zhi].forEach(([g], p) => {
        if(STEM_EL[g]!==wx) return;
        if(p===0) strong=true;
        else if(gan && zhi===CS_10GAN[gan]) strong=true;
        else if(p===1) middle=true;
        else if(p===2 && opened && opened[i] && STORE_WUXING[zhi]===wx) middle=true;
        else micro=true;
      });
    });
    return strong ? 2 : (middle ? 3 : (micro ? 1 : 0));
  }
  // 从格残余强根判定（与 wangshuai._strong_root_gan 同口径）：合化支按化神全算；否则本气、十干长生（须该支真藏此干）、逢冲开库后的库中余气算强根。
  function strongRootElements(zhis, branchHua, opened){
    const out=new Set();
    zhis.forEach((zhi,i)=>{
      if(branchHua && branchHua[i]){ out.add(branchHua[i]); return; }
      HIDDEN[zhi].forEach(([g],p)=>{
        const w=STEM_EL[g];
        if(p===0){ out.add(w); }
        else if(p===1 && zhi===CS_10GAN[g]){ out.add(w); } // 长生且处中气位；长生坐余气位(p2)属微根，不计强根
        else if(p===2 && opened && opened[i] && STORE_WUXING[zhi]===w){ out.add(w); }
      });
    });
    return out;
  }
  function seasonFactors(monthZhi){
    const mk = e => {
      const o={}; o[e]=1.30; o[NEXT_EL[e]]=1.15; o[CONTROLLED_BY[e]]=0.85; o[CONTROLS[e]]=0.70;
      const producer = Object.keys(NEXT_EL).find(k=>NEXT_EL[k]===e); if(producer) o[producer]=1.00;
      return o;
    };
    const mainEl = BRANCH_EL[monthZhi];
    let f = mk(mainEl);
    if(['辰','未','戌','丑'].includes(monthZhi)){
      const second = {辰:'木',未:'火',戌:'金',丑:'水'}[monthZhi];
      const b = mk(second), blend={};
      ELEMENTS.forEach(w=>{ blend[w] = round(0.5*f[w] + 0.5*b[w], 4); });
      blend['土'] = 1.30;
      f = blend;
    }
    return f;
  }
  // ---------- 合局判定（移植 bazixiyong heju.py 核心：三会/三合/五合/六合 + 合绊 + 恋根校验）----------
  const SANHUI_REF = [
    {wx:'木', members:['寅','卯','辰'], wang:['寅','卯']},
    {wx:'火', members:['巳','午','未'], wang:['巳','午']},
    {wx:'金', members:['申','酉','戌'], wang:['申','酉']},
    {wx:'水', members:['亥','子','丑'], wang:['亥','子']}
  ];
  const SANHE_REF = [
    {wx:'水', members:['申','子','辰'], zhong:'子'},
    {wx:'木', members:['亥','卯','未'], zhong:'卯'},
    {wx:'火', members:['寅','午','戌'], zhong:'午'},
    {wx:'金', members:['巳','酉','丑'], zhong:'酉'}
  ];
  const WUHE_REF = {'甲己':'土','乙庚':'金','丙辛':'水','丁壬':'木','戊癸':'火'};
  const LIUHE_REF = {'子丑':'土','寅亥':'木','卯戌':'火','辰酉':'金','巳申':'水','午未':'土'};
  const HE_WANG_MONTH = {土:['辰','戌','丑','未'],金:['申','酉'],水:['亥','子'],木:['寅','卯'],火:['巳','午']};
  const CS_WX = {木:'亥',火:'寅',土:'寅',金:'巳',水:'申'};
  const LU_WX = {木:'寅',火:'巳',土:'巳',金:'申',水:'亥'};
  const REN_WX = {木:'卯',火:'午',土:'午',金:'酉',水:'子'};
  function heMembersPresent(zhis, members){
    const idx=[];
    for(const m of members){
      const cand = [1,2,0,3].find(i=>zhis[i]===m);
      if(cand===undefined) return null;
      idx.push(cand);
    }
    return idx;
  }
  function hasDiZhiRoot(zhis, wx, opts={}){
    const {exclude=new Set(), strongOnly=false, branchHua=null} = opts;
    for(let i=0;i<zhis.length;i++){
      if(exclude.has(i)) continue;
      if(branchHua && branchHua[i]){ if(branchHua[i]===wx) return true; continue; }
      const z=zhis[i];
      if(BRANCH_EL[z]===wx) return true;
      if(!strongOnly && CS_WX[wx]===z && HIDDEN[z].some(([g])=>STEM_EL[g]===wx)) return true;
    }
    return false;
  }
  function lianGenBlocked(zhis, gans, partZhiIdx, partGanIdx, huaWx, branchHua){
    const partZhiWx=new Set([...partZhiIdx].map(i=>BRANCH_EL[zhis[i]]));
    const partGanWx=new Set([...partGanIdx].map(i=>STEM_EL[gans[i]]));
    const target=[...new Set([...partZhiWx,...partGanWx])].filter(w=>w!==huaWx);
    const pool=[];
    for(let i=0;i<zhis.length;i++){ if(partZhiIdx.has(i)) continue; if(branchHua && branchHua[i]) continue; pool.push(zhis[i]); }
    for(const tw of target){
      const forb = tw==='土' ? ['辰','戌','丑','未'] : [LU_WX[tw], REN_WX[tw]];
      if(pool.some(z=>forb.includes(z))) return true;
    }
    return false;
  }
  function computeHejuRef(chart){
    const gans=PILLARS.map(p=>chart[p].gan), zhis=PILLARS.map(p=>chart[p].zhi), monthZhi=chart.month.zhi;
    const branchHua=[null,null,null,null], branchMag=[1,1,1,1], branchBan=[false,false,false,false], branchLock=[false,false,false,false];
    const ganHua=[null,null,null,null], ganMag=[1,1,1,1], ganLock=[false,false,false,false];
    const groups=[];
    for(const sh of SANHUI_REF){
      const idx=heMembersPresent(zhis,sh.members); if(!idx) continue;
      let ok=true, reasons=[];
      if(!sh.wang.includes(monthZhi)){ ok=false; reasons.push('月令非会局本气旺支'); }
      for(const z of sh.members){
        if(BRANCH_EL[z]===sh.wx && zhis.includes(CLASH_PARTNER[z])){ ok=false; reasons.push(`${z}被${CLASH_PARTNER[z]}冲`); break; }
      }
      const keWx=CONTROLLED_BY[sh.wx];
      if(gans.some(g=>STEM_EL[g]===keWx) && hasDiZhiRoot(zhis,keWx,{exclude:new Set(idx),strongOnly:true,branchHua})){ ok=false; reasons.push(`${keWx}透干克化神`); }
      if(lianGenBlocked(zhis,gans,new Set(idx),new Set(),sh.wx,branchHua)){ ok=false; reasons.push('恋根强根未化'); }
      idx.forEach(i=>branchLock[i]=true);
      if(ok){ idx.forEach(i=>{ branchHua[i]=sh.wx; branchMag[i]=1.8; }); groups.push({type:'三会',members:sh.members,idx:idx.slice(),hua_success:true,hua_wuxing:sh.wx}); }
      else { idx.forEach(i=>{ branchBan[i]=true; branchMag[i]=0.8; }); groups.push({type:'三会',members:sh.members,idx:idx.slice(),hua_success:false,ban:true,reason:reasons.join('；')}); }
      break;
    }
    for(const sh of SANHE_REF){
      const idx=heMembersPresent(zhis,sh.members); if(!idx) continue;
      if(idx.some(i=>branchLock[i])) continue;
      let ok=true, reasons=[];
      if(monthZhi!==sh.zhong){ ok=false; reasons.push(`月令非中神${sh.zhong}`); }
      if(zhis.includes(CLASH_PARTNER[sh.zhong])){ ok=false; reasons.push(`中神${sh.zhong}被冲`); }
      if(!gans.some(g=>STEM_EL[g]===sh.wx)){ ok=false; reasons.push(`化神${sh.wx}不透干`); }
      const keWx=CONTROLLED_BY[sh.wx];
      if(hasDiZhiRoot(zhis,keWx,{exclude:new Set(idx),strongOnly:true,branchHua})){ ok=false; reasons.push(`克化神${keWx}成强局`); }
      if(lianGenBlocked(zhis,gans,new Set(idx),new Set(),sh.wx,branchHua)){ ok=false; reasons.push('恋根强根未化'); }
      idx.forEach(i=>branchLock[i]=true);
      if(ok){ idx.forEach(i=>{ branchHua[i]=sh.wx; branchMag[i]=1.6; }); groups.push({type:'三合',members:sh.members,idx:idx.slice(),hua_success:true,hua_wuxing:sh.wx}); }
      else { idx.forEach(i=>{ branchBan[i]=true; branchMag[i]=0.8; }); groups.push({type:'三合',members:sh.members,idx:idx.slice(),hua_success:false,ban:true,reason:reasons.join('；')}); }
      break;
    }
    for(const [a,b] of [[0,1],[1,2],[2,3]]){
      const huaWx=WUHE_REF[gans[a]+gans[b]] || WUHE_REF[gans[b]+gans[a]]; if(!huaWx) continue;
      if(ganLock[a]||ganLock[b]) continue;
      let ok=true, reasons=[];
      if(!HE_WANG_MONTH[huaWx].includes(monthZhi)){ ok=false; reasons.push(`月令非${huaWx}旺地`); }
      if(!hasDiZhiRoot(zhis,huaWx,{branchHua})){ ok=false; reasons.push(`化神${huaWx}无根`); }
      const keWx=CONTROLLED_BY[huaWx];
      if(gans.some(g=>STEM_EL[g]===keWx) && hasDiZhiRoot(zhis,keWx,{branchHua})){ ok=false; reasons.push(`${keWx}透干克化神`); }
      if(lianGenBlocked(zhis,gans,new Set(),new Set([a,b]),huaWx,branchHua)){ ok=false; reasons.push('恋根强根未化'); }
      ganLock[a]=ganLock[b]=true;
      if(ok){ ganHua[a]=ganHua[b]=huaWx; ganMag[a]=ganMag[b]=1.4; groups.push({type:'五合',members:[gans[a],gans[b]],idx:[a,b],hua_success:true,hua_wuxing:huaWx}); }
      else { ganMag[a]=ganMag[b]=0.9; groups.push({type:'五合',members:[gans[a],gans[b]],idx:[a,b],hua_success:false,ban:true,reason:reasons.join('；')}); }
    }
    for(const [z1,z2] of [[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]]){
      const huaWx=LIUHE_REF[zhis[z1]+zhis[z2]] || LIUHE_REF[zhis[z2]+zhis[z1]]; if(!huaWx) continue;
      if(branchLock[z1]||branchLock[z2]) continue;
      let ok=true, reasons=[];
      if(!HE_WANG_MONTH[huaWx].includes(monthZhi)){ ok=false; reasons.push(`月令非${huaWx}旺地`); }
      if(!(gans.some(g=>STEM_EL[g]===huaWx) || hasDiZhiRoot(zhis,huaWx,{branchHua}))){ ok=false; reasons.push(`化神${huaWx}无根`); }
      for(const zi of [z1,z2]){
        const cz=CLASH_PARTNER[zhis[zi]];
        if(zhis.some((z,j)=>z===cz && !branchHua[j])){ ok=false; reasons.push(`${zhis[zi]}被${cz}冲`); break; }
      }
      if(lianGenBlocked(zhis,gans,new Set([z1,z2]),new Set(),huaWx,branchHua)){ ok=false; reasons.push('恋根强根未化'); }
      branchLock[z1]=branchLock[z2]=true;
      if(ok){ branchHua[z1]=branchHua[z2]=huaWx; branchMag[z1]=branchMag[z2]=1.3; groups.push({type:'六合',members:[zhis[z1],zhis[z2]],idx:[z1,z2],hua_success:true,hua_wuxing:huaWx}); }
      else { branchBan[z1]=branchBan[z2]=true; branchMag[z1]=branchMag[z2]=0.9; groups.push({type:'六合',members:[zhis[z1],zhis[z2]],idx:[z1,z2],hua_success:false,ban:true,reason:reasons.join('；')}); }
    }
    return {branchHua,branchMag,branchBan,branchLock,ganHua,ganMag,ganLock,groups};
  }

  function computeWangshuaiEnergy(chart){
    const dayGan=chart.day.gan, dayEl=STEM_EL[dayGan];
    const zhis=PILLARS.map(p=>chart[p].zhi);
    const sf=seasonFactors(chart.month.zhi);
    const he=computeHejuRef(chart);
    const clashRaw = PILLARS.map((p,i)=> {
      const opp=CLASH_PARTNER[chart[p].zhi];
      return PILLARS.some((q,j)=> j!==i && chart[q].zhi===opp && !he.branchHua[i] && !he.branchHua[j]);
    });
    const openedStore = PILLARS.map((p,i)=> !!STORE_WUXING[chart[p].zhi] && clashRaw[i] && !he.branchHua[i]);
    let F=0,K=0; const stemItems=[], branchItems=[];
    const relNames={bi:'比劫',yin:'印星',shishen:'食伤',guansha:'官杀',cai:'财星'};
    PILLARS.forEach((p,i)=>{
      const gan=chart[p].gan, wx0=STEM_EL[gan], wx=he.ganHua[i]||wx0, rel=elRelation(wx,dayEl);
      const lv=refRootLevel(zhis,wx,gan,openedStore,he.branchHua);
      const rootFactor = lv===2?1.0 : lv===3?0.8 : lv===1?0.6 : 0.2;
      const before=60*he.ganMag[i]*rootFactor, contrib=before*sf[wx];
      const isF = rel==='bi'||rel==='yin';
      if(isF) F+=contrib; else K+=contrib;
      stemItems.push({pillar:p, char:gan, element:wx, original_element:wx0, transformed:!!he.ganHua[i], relation:rel, category:relNames[rel], side:isF?'F':'K',
        gan_mag:he.ganMag[i], root_level:lv, root_label:ROOT_LEVEL_LABEL[lv], root_factor:rootFactor, base:60, before_season:round(before,2), season_factor:sf[wx], contribution:round(contrib,4)});
    });
    PILLARS.forEach((p,i)=>{
      const zhi=chart[p].zhi, tierE=TIER_ENERGIES[HIDDEN[zhi].length];
      const dist=DIST_FACTOR[i];
      const chongRaw = clashRaw[i] ? 0.5 : 1.0;
      const bMag = he.branchMag[i] || 1.0;
      // 本地口径：合绊系数三会/三合 0.80、六合/五合 0.90（较参考实现调高）；同时有合绊与冲时 ban_priority 只取合绊系数
      const chongF = (chongRaw>=1 || bMag>=1) ? bMag*chongRaw : bMag;
      const items=[];
      if(he.branchHua[i]){
        const wx=he.branchHua[i], rel=elRelation(wx,dayEl), isF=rel==='bi'||rel==='yin';
        const base=100*chongF*dist, contrib=base*sf[wx];
        if(isF) F+=contrib; else K+=contrib;
        items.push({hidden:'化神'+wx, level:'化', element:wx, relation:rel, category:relNames[rel], side:isF?'F':'K',
          tier:100, transformed:true, dist_factor:dist, chong_factor:chongF, before_season:round(base,2), season_factor:sf[wx], contribution:round(contrib,4)});
      } else {
        HIDDEN[zhi].forEach(([g,hidLv],idx)=>{
          const wx=STEM_EL[g], rel=elRelation(wx,dayEl), isF=rel==='bi'||rel==='yin';
          const storeUp = openedStore[i] && idx===2 && STORE_WUXING[zhi]===wx;
          const tier = storeUp ? 30 : tierE[idx];
          const base=tier*dist*chongF;
          const contrib=base*sf[wx];
          if(isF) F+=contrib; else K+=contrib;
          items.push({hidden:g, level:storeUp?'中':hidLv, element:wx, relation:rel, category:relNames[rel], side:isF?'F':'K',
            tier, store_opened:storeUp, dist_factor:dist, chong_factor:chongF, before_season:round(base,2), season_factor:sf[wx], contribution:round(contrib,4)});
        });
      }
      branchItems.push({pillar:p, branch:zhi, dist_factor:dist, chong_factor:chongF, chonged:clashRaw[i], ban:he.branchBan[i], mag:bMag, items});
    });
    const total=F+K, shareF=total>0?F/total:1, shareK=total>0?K/total:0;
    const eps=1e-9;
    let tag;
    if(shareF >= 0.60-eps) tag='身旺';
    else if(shareF >= 0.50-eps) tag='中和偏旺';
    else if(shareF >= 0.40-eps) tag='中和偏弱';
    else tag='身弱';
    const lv=refRootLevel(zhis,dayEl,dayGan,openedStore,he.branchHua);
    const activeRoots=[];
    PILLARS.forEach((p,pi)=>{
      if(he.branchHua[pi]){
        if(he.branchHua[pi]===dayEl) activeRoots.push({pillar:p,branch:chart[p].zhi,hidden:'化神'+dayEl,level:'化',transformed:true,chong:clashRaw[pi],store_opened:false,is_changsheng:false});
        return;
      }
      HIDDEN[chart[p].zhi].forEach(([g,hidLv],idx)=>{
        if(STEM_EL[g]===dayEl){
          const storeUp=openedStore[pi] && idx===2 && STORE_WUXING[chart[p].zhi]===dayEl;
          activeRoots.push({pillar:p,branch:chart[p].zhi,hidden:g,level:storeUp?'中':hidLv,chong:clashRaw[pi],store_opened:storeUp,is_changsheng:chart[p].zhi===CS_10GAN[dayGan]});
        }
      });
    });
    // ---- 从格判定（bazixiyong V1.3.2：真从门槛 85%，印根政策 fake，日主有实根一律只作假从/不升格）----
    const strongRoots=strongRootElements(zhis,he.branchHua,openedStore);
    const resourceEl=Object.keys(NEXT_EL).find(el=>NEXT_EL[el]===dayEl);
    const kEls=new Set([NEXT_EL[dayEl], CONTROLS[dayEl], CONTROLLED_BY[dayEl]]);
    const residualBiRoot=strongRoots.has(dayEl);
    const residualYinRoot=strongRoots.has(resourceEl);
    const residualKRoot=[...strongRoots].some(w=>kEls.has(w));
    const potentialKRoot=zhis.some((z,i)=>!he.branchHua[i] && STORE_WUXING[z] && kEls.has(STORE_WUXING[z]));
    let congTag=null, congReason='';
    if(shareF <= 0.15 + 1e-9){
      if(lv===0){
        if(residualYinRoot || residualBiRoot){ congTag='假从弱'; congReason=residualYinRoot?'克泄耗占比达从弱门槛，但印星有强根 → 假从弱':'克泄耗占比达从弱门槛，但日主仍有比劫强根 → 假从弱'; }
        else { congTag='从弱'; congReason='克泄耗占比≥85%、日主无有效根、无印比强根 → 真从弱'; }
      } else if(lv===1){
        congTag='假从弱'; congReason='克泄耗占比达从弱门槛，但日主仍有微根（余气）→ 假从弱';
      } else {
        congReason='克泄耗占比虽高，但日主有中气/强根承接 → 不从';
      }
    } else if(shareF >= 0.85 - 1e-9){
      const supported=(lv===2 || lv===3);
      if(supported){
        if(residualKRoot){ congTag='假从强'; congReason='印比占比≥85%且日主有实根，但克泄耗仍有强根 → 假从强'; }
        else if(potentialKRoot){ congReason='印比占比≥85%，但地支库中藏潜在克泄耗根 → 保守不升真从强'; }
        else { congTag='从强'; congReason='印比占比≥85%、日主有实根承接、克泄耗无强根 → 真从强'; }
      } else {
        congReason='印比占比虽高，但日主仅微根/无根，无法承接 → 不判从强';
      }
    }
    const congInfo={is_cong:congTag==='从弱'||congTag==='从强', is_fake_cong:congTag==='假从弱'||congTag==='假从强', tag:congTag,
      residual_bi_root:residualBiRoot, residual_yin_root:residualYinRoot, residual_k_root:residualKRoot, potential_k_root:potentialKRoot,
      strong_root_elements:[...strongRoots], threshold:0.85, reason:congReason};
    return {tag, F:roundEven(F,2), K:roundEven(K,2), F_raw:F, K_raw:K, share_f:roundEven(shareF,4), share_k:roundEven(shareK,4),
      ratio_fk: K>0?roundEven(F/K,4):99, season_factors:sf, stem_items:stemItems, branch_items:branchItems,
      he_groups:he.groups, branch_hua:he.branchHua, branch_mag:he.branchMag, gan_hua:he.ganHua,
      day_root_level:lv, day_root_label:ROOT_LEVEL_LABEL[lv], day_root:ROOT_LEVEL_LEGACY[lv],
      day_root_evidence:activeRoots, opened_store:openedStore, cong_info:congInfo,
      thresholds:{share_f_strong:0.60, share_f_mid_strong:0.50, share_f_mid_weak:0.40, cong_threshold:0.85},
      rules_version:'bazixiyong_v1.3.2_fk_core'};
  }

  // ---------- 格局规则表（对照 bazixiyong geju.py）----------
  // xiang：无论身强身弱都可取的相神；xiang_weak：仅日主身弱侧（中和偏弱/身弱）加取的相神
  const GE_ROUTE_REF = {
    正官: {good:true, routes:null, xiang:['正财','偏财','正印','偏印'], ji:['伤官','七杀']},
    正财: {good:true, routes:null, xiang:['食神','伤官','正官'], xiang_weak:['正印','偏印'], ji:['比肩','劫财']},
    偏财: {good:true, routes:null, xiang:['食神','伤官','正官'], xiang_weak:['正印','偏印'], ji:['比肩','劫财']},
    正印: {good:true, routes:null, xiang:['正官','七杀','食神','伤官'], xiang_weak:['比肩','劫财'], ji:['正财','偏财']},
    食神: {good:true, routes:null, xiang:['正财','偏财','七杀','正印'], xiang_weak:['比肩','劫财'], ji:['偏印']},
    七杀: {good:false, routes:{食神制杀:{xiang:['食神'],ji:['正官','偏印','正财','偏财']}, 杀印相生:{xiang:['正印','偏印'],ji:['正官','正财','偏财']}, 伤官制杀:{xiang:['伤官'],ji:['正官','正财','偏财']}, 羊刃驾杀:{xiang:['劫财'],ji:['正官','正财','偏财']}}},
    伤官: {good:false, routes:{伤官配印:{xiang:['正印','偏印'],ji:['正官','正财','偏财']}, 伤官生财:{xiang:['正财','偏财'],ji:['正官']}, 伤官制杀:{xiang:['七杀'],ji:['正官','正财','偏财']}}},
    偏印: {good:false, routes:null, xiang:['正财','偏财','正官','七杀','伤官'], ji:['食神']}
  };
  // 十神敌对对（对称判定，不分五行方向）：伤官见官、比劫夺财、枭神夺食、官杀混杂、贪财坏印等经典敌对关系；
  // 路线条件性忌神（如伤官生财、杀印相生中的财/印）不列入敌对对，避免误伤顺用路线。
  const HOSTILE_TG_PAIR = new Set([
    ['伤官','正官'],
    ['比肩','正财'],['比肩','偏财'],['劫财','正财'],['劫财','偏财'],
    ['食神','偏印'],
    ['正官','七杀'],
    ['正印','正财'],['正印','偏财'],
    ['正财','七杀'],['偏财','七杀'],
  ].map(([a,b])=>[a,b].sort().join('|')));
  // 天干关键结构（十神敌对对，对称判定、不分五行方向）：返回结构名称或 null
  const STEM_STRUCTURE_PAIRS = [
    {name:'伤官见官', a:'伤官', b:'正官'},
    {name:'枭印夺食', a:'偏印', b:'食神'},
    {name:'比劫夺财', anyA:['比肩','劫财'], anyB:['正财','偏财']},
    {name:'财党七杀', anyA:['正财','偏财'], b:'七杀'},
    {name:'官杀混杂', a:'正官', b:'七杀'},
    {name:'财来坏印', a:'正印', anyB:['正财','偏财']},
  ];
  function matchStemStructure(tg1, tg2){
    for(const s of STEM_STRUCTURE_PAIRS){
      const aSet=s.a?[s.a]:s.anyA, bSet=s.b?[s.b]:s.anyB;
      if((aSet.includes(tg1)&&bSet.includes(tg2))||(aSet.includes(tg2)&&bSet.includes(tg1))) return s.name;
    }
    return null;
  }
  const SAVIOUR_REF = {
    '正官|伤官':['正印','偏印'],
    '正财|比肩':['食神','伤官'], '正财|劫财':['食神','伤官'],
    '偏财|比肩':['食神','伤官'], '偏财|劫财':['食神','伤官'],
    '正印|正财':['比肩','劫财'], '正印|偏财':['比肩','劫财'],
    '七杀|偏印':['正财','偏财'], '食神|偏印':['正财','偏财'], '偏印|食神':['正财','偏财']
  };
  // 按忌神十神归类的通用救应十神（制忌 / 化忌 / 合去之外的成格救应）：
  // 官杀混杂 → 印化杀、食伤制杀；枭印夺食 → 财制枭护食；财坏印 → 比劫制财护印；比劫夺财 → 食伤泄劫生财；伤官见官 → 印制伤护官。
  const RESCUE_BY_JI = {
    '伤官':['正印','偏印'],
    '七杀':['正印','偏印','食神','伤官'],
    '正官':['正印','偏印'],
    '比肩':['食神','伤官'], '劫财':['食神','伤官'],
    '正财':['比肩','劫财'], '偏财':['比肩','劫财'],
    '偏印':['正财','偏财'],
    '正印':['正财','偏财']
  };

  // 多路线格局（七杀/伤官）：先看哪条路线有透干；多路线同时透出时，按各路线透干字中最高的根气取强为主
  // 根气相同比该路线透干次数，仍相同按最先透干位置（年→月→时），最后按路线表顺序
  function chooseRouteInfo(rule, dayGan, nonDayStems, rootOf){
    const routeKeys=Object.keys(rule.routes||{});
    const posList=['year','month','hour'];
    const evals=routeKeys.map((rk,idx)=>{
      const rt=rule.routes[rk];
      const cands=[];
      nonDayStems.forEach((g,pi)=>{
        if((rt.xiang||[]).includes(tenGod(dayGan,g))){
          const rr=rootOf(STEM_EL[g], g).root_level;
          cands.push({stem:g, ten_god:tenGod(dayGan,g), pillar:posList[pi], root:round(rr,4)});
        }
      });
      cands.sort((a,b)=> b.root-a.root || posList.indexOf(a.pillar)-posList.indexOf(b.pillar));
      return {route:rk, active:cands.length>0, visible_count:cands.length,
        best_root:cands.length?cands[0].root:0, best_stem:cands.length?cands[0].stem:null,
        best_pillar:cands.length?cands[0].pillar:null, candidates:cands, order:idx, route_spec:rt};
    });
    const active=evals.filter(x=>x.active);
    const cmp=(a,b)=> b.best_root-a.best_root || b.visible_count-a.visible_count ||
      posList.indexOf(a.best_pillar)-posList.indexOf(b.best_pillar) || a.order-b.order;
    const winner=active.length ? active.slice().sort(cmp)[0] : null;
    const chosen=winner ? winner.route : routeKeys[0];
    const pcn=p=>({year:'年干',month:'月干',hour:'时干'}[p]||p);
    let reason;
    if(!active.length){
      reason=`各路线均未透出，默认取「${chosen}」路线`;
    } else if(active.length===1){
      const a=active[0];
      reason=`仅「${a.route}」路线有透干（${a.candidates[0].ten_god}${a.best_stem}透${pcn(a.best_pillar)}，根气 ${a.best_root.toFixed(3)}），取「${a.route}」路线`;
    } else {
      const desc=active.slice().sort(cmp).map(a=>`${a.route}（${a.candidates[0].ten_god}${a.best_stem}透${pcn(a.best_pillar)}，根气 ${a.best_root.toFixed(3)}）`).join('；');
      const tie=active.filter(a=>a.best_root===winner.best_root).length>1;
      reason=`多路线同时透出，按根气比较：${desc} → 以「${chosen}」为主${tie?'（根气并列，按透干次数/透出位置取先）':''}`;
    }
    return {chosen, routeTable:rule.routes[chosen], evals, reason};
  }

  // 禄刃格没有八格固定路线：相神定出后，按相神十神的喜忌表取其所忌（如食神忌偏印枭神、正官忌伤官/七杀）
  function jiTemplatesForXiang(xt, dayGan, nonDayStems, rootOf){
    const rule = GE_ROUTE_REF[xt];
    if(!rule) return [];
    if(Array.isArray(rule.ji)) return rule.ji.slice();
    if(rule.routes){
      const rr = chooseRouteInfo(rule, dayGan, nonDayStems, rootOf);
      return (rr.routeTable.ji || []).slice();
    }
    return [];
  }

  // 4.3 禄刃格月令保护：直接六冲月令的支（冲支未合且月令未合×0.5；冲支被合或月令被合×0.8）与刑月令（三刑未合×0.8、被合×0.9；相刑未合×0.9、被合×1；自刑不论）
  function monthClashGuardForLuRen(chart){
    const monthZhi = chart.month.zhi, clashZhi = CLASH_PARTNER[monthZhi];
    const clashPillars = PILLARS.filter(p => p!=='month' && chart[p].zhi===clashZhi);
    const combineExternal = (involved, external, target) => {
      const out=[];
      for(const iz of involved){
        for(const c of external){
          if(LIUHE_REF[iz+c.zhi] || LIUHE_REF[c.zhi+iz]) out.push({target, type:'六合', branch:iz, pillar:c.pillar, zhi:c.zhi});
        }
      }
      for(const grp of SANHE_REF){
        const hit = grp.members.find(z=>involved.includes(z));
        if(!hit) continue;
        const need = grp.members.filter(z=>z!==hit);
        if(need.every(z=>external.some(c=>c.zhi===z))){
          const ps = external.filter(c=>need.includes(c.zhi));
          out.push({target, type:'三合', branch:hit, pillar:ps.map(x=>x.pillar).join('+'), zhi:ps.map(x=>x.zhi).join('')});
        }
      }
      for(const grp of SANHUI_REF){
        const hit = grp.members.find(z=>involved.includes(z));
        if(!hit) continue;
        const need = grp.members.filter(z=>z!==hit);
        if(need.every(z=>external.some(c=>c.zhi===z))){
          const ps = external.filter(c=>need.includes(c.zhi));
          out.push({target, type:'三会', branch:hit, pillar:ps.map(x=>x.pillar).join('+'), zhi:ps.map(x=>x.zhi).join('')});
        }
      }
      return out;
    };
    let factor=1, clashResolved=false, resolvedBy=[];
    if(clashPillars.length){
      const othersAll = PILLARS.filter(p => p!=='month');
      const clashExt = othersAll.filter(p=>chart[p].zhi!==clashZhi).map(p=>({pillar:p, zhi:chart[p].zhi}));
      const monthExt = othersAll.filter(p=>chart[p].zhi!==clashZhi && chart[p].zhi!==monthZhi).map(p=>({pillar:p, zhi:chart[p].zhi}));
      const byClash = combineExternal([clashZhi], clashExt, 'clash');
      const byMonth = combineExternal([monthZhi], monthExt, 'month');
      resolvedBy = [...byClash, ...byMonth];
      clashResolved = resolvedBy.length > 0;
      factor = clashResolved ? 0.8 : 0.5;
    }
    // 月令被刑：三刑全组 > 相刑双刑 > 自刑（自刑不论）
    const zhis = PILLARS.map(p=>chart[p].zhi);
    let xingType='none', xingInvolved=[], xingResolved=false, xingResolvedBy=[], xingFactor=1;
    const fullGroup = SAN_XING.find(g=>g.includes(monthZhi) && g.every(z=>zhis.includes(z)));
    if(fullGroup){
      xingType='三刑'; xingInvolved=fullGroup.slice();
      const external = PILLARS.filter(p=>p!=='month' && !fullGroup.includes(chart[p].zhi)).map(p=>({pillar:p, zhi:chart[p].zhi}));
      xingResolvedBy = combineExternal(xingInvolved, external, 'xing');
      xingResolved = xingResolvedBy.length > 0;
      xingFactor = xingResolved ? 0.9 : 0.8;
    } else {
      const pair = XING_PAIR.find(([a,b]) => (a===monthZhi && zhis.includes(b)) || (b===monthZhi && zhis.includes(a)));
      if(pair){
        xingType='相刑'; xingInvolved=pair.slice();
        const external = PILLARS.filter(p=>p!=='month' && !pair.includes(chart[p].zhi)).map(p=>({pillar:p, zhi:chart[p].zhi}));
        xingResolvedBy = combineExternal(xingInvolved, external, 'xing');
        xingResolved = xingResolvedBy.length > 0;
        xingFactor = xingResolved ? 1 : 0.9;
      } else if(SELF_XING.includes(monthZhi) && PILLARS.some(p=>p!=='month' && chart[p].zhi===monthZhi)){
        xingType='自刑'; xingInvolved=[monthZhi]; xingFactor=1;
      }
    }
    const clashed = clashPillars.length > 0;
    const totalFactor = round(factor * xingFactor, 4);
    return {lu_ren:true, clashed, resolved:clashResolved, factor, clash_factor:factor,
      month_zhi:monthZhi, clash_zhi:clashZhi, clash_pillars:clashPillars, resolved_by:resolvedBy,
      xing_type:xingType, xing_involved:xingInvolved, xing_resolved:xingResolved, xing_resolved_by:xingResolvedBy, xing_factor:xingFactor,
      total_factor:totalFactor};
  }
  // ---------- 外格 / 特殊格局前置筛查（对照 bazixiyong geju.py Step1.5）----------
  // 顺序：化气格 → 从格 / 专旺 → 两气成象。只有通过严格门槛才入外格；假从/不成立者回到八格流程，不再保留“外格待确认”。
  function effectiveQiHides(chart, ws, keepMonthOriginal=true){
    const monthZhi=chart.month.zhi;
    const monthHuaGroup=(ws.he_groups||[]).find(g=>g.hua_success && ['三会','三合'].includes(g.type) && (g.members||[]).includes(monthZhi));
    return PILLARS.map((p,i)=>{
      const z=chart[p].zhi, hua=ws.branch_hua ? ws.branch_hua[i] : null;
      // 对照 geju_rules._build_eff_hide：月令只有三合/三会成功才置换，六合不改提纲（keepMonthOriginal=false 时全支置换）
      if(i===1 && keepMonthOriginal && !monthHuaGroup) return {virtual:false, stems:HIDDEN[z].map(([g])=>g)};
      if(hua) return {virtual:true, stems:STEMS.filter(g=>STEM_EL[g]===hua)};
      return {virtual:false, stems:HIDDEN[z].map(([g])=>g)};
    });
  }
  function qiTableJS(chart, ws, keepMonthOriginal=true){
    const result={木:0,火:0,土:0,金:0,水:0};
    const gans=PILLARS.map(p=>chart[p].gan), zhis=PILLARS.map(p=>chart[p].zhi);
    const opposite={甲:'庚',庚:'甲',乙:'辛',辛:'乙',丙:'壬',壬:'丙',丁:'癸',癸:'丁'};
    gans.forEach((g,i)=>{
      const wx=(ws.gan_hua && ws.gan_hua[i]) || STEM_EL[g];
      result[wx]+=(opposite[g] && gans.includes(opposite[g]))?0.5:1;
    });
    const eff=effectiveQiHides(chart, ws, keepMonthOriginal);
    zhis.forEach((z,i)=>{
      const factor=zhis.includes(CLASH_PARTNER[z])?0.5:1;
      const block=eff[i];
      if(block.virtual){
        block.stems.forEach(g=>{ result[STEM_EL[g]]+=factor*(1/block.stems.length); });
      } else {
        block.stems.forEach((g,j)=>{ result[STEM_EL[g]]+=factor*(j===0?1:0.5); });
      }
    });
    return result;
  }
  function dayIsIsolatedForHua(chart, ws){
    const dayGan=chart.day.gan;
    const strongBranches=new Set([LU_10GAN[dayGan], YANGREN_10GAN[dayGan], YIN_DIWANG_10GAN[dayGan], CS_10GAN[dayGan]].filter(Boolean));
    const zhis=PILLARS.map(p=>chart[p].zhi);
    for(let i=0;i<4;i++){
      if(ws.branch_hua && ws.branch_hua[i]) continue;
      if(strongBranches.has(zhis[i])) return false;
    }
    // 对照 geju._day_is_isolated：日主孤立判定使用全支置换（含月令六合），与旺衰 branch_hua 同口径
    const effHides=PILLARS.map((p,i)=> ws.branch_hua && ws.branch_hua[i] ? STEMS.filter(g=>STEM_EL[g]===ws.branch_hua[i]) : HIDDEN[chart[p].zhi].map(([g])=>g));
    const gans=PILLARS.map(p=>chart[p].gan);
    for(let i=0;i<4;i++){
      if(i===2) continue;
      const g=gans[i];
      if(['比肩','劫财','正印','偏印'].includes(tenGod(dayGan,g)) && effHides.some(h=>h.includes(g))) return false;
    }
    return true;
  }
  function twoLineCheck(chart, ws){
    const counts=qiTableJS(chart, ws);
    const present={}; Object.keys(counts).forEach(w=>{ if(counts[w]>1e-9) present[w]=counts[w]; });
    const ordered=Object.keys(present).sort((a,b)=>present[b]-present[a]);
    if(ordered.length>=2 && ordered.length<=3){
      for(const a of ordered){
        const b=NEXT_EL[a];
        if(!(b in present) || Math.min(present[a], present[b])<2) continue;
        const other=ordered.filter(w=>w!==a && w!==b);
        if(other.length){
          const third=other[0];
          if(!(present[a]>=2 && present[b]>=2 && third===NEXT_EL[b] && present[third]<=Math.min(present[a],present[b]))) continue;
        }
        return {a, b, counts:present, third:other[0]||null};
      }
    }
    if(!R95_FLAGS.twoLineSurface) return null;
    // R95：两气成象按古法「天干 + 地支本气」补判（原 qiTableJS 含藏干中余气，会把经典两气格挤出）。
    // 条件：干支表面恰两行、各≥2且均衡（比≤1.5）、两行各透干且各得支根；相生限日主为生方（泄秀），相克单列。
    const dayEl=STEM_EL[chart.day.gan];
    const sc={木:0,火:0,土:0,金:0,水:0}, sb={木:0,火:0,土:0,金:0,水:0}, ss={木:0,火:0,土:0,金:0,水:0};
    PILLARS.forEach(p=>{ const se=STEM_EL[chart[p].gan], be=BRANCH_EL[chart[p].zhi]; ss[se]++; sb[be]++; sc[se]++; sc[be]++; });
    const sp=Object.keys(sc).filter(w=>sc[w]>0);
    if(sp.length!==2) return null;
    const [x,y]=sp;
    if(Math.min(sc[x],sc[y])<2 || Math.max(sc[x],sc[y])/Math.min(sc[x],sc[y])>1.5) return null;
    const bothGrounded=(u,v)=>ss[u]>0&&sb[u]>0&&ss[v]>0&&sb[v]>0;
    // 相克两气：两行均须各透干+各得支根（如辛卯四柱金无支根，属反克无力，不入）
    if(CONTROLS[x]===y || CONTROLS[y]===x){
      if(!bothGrounded(x,y)) return null;
      const other=x===dayEl?y:x;
      return {a:dayEl, b:other, counts:sc, third:null, surface:true, ke:true};
    }
    // 相生两气：日主须为生方（用食伤泄秀；受生则属印格，不入）
    if(NEXT_EL[dayEl]===y || NEXT_EL[dayEl]===x){
      const a=dayEl, b=a===x?y:x;
      if(!bothGrounded(a,b)) return null;
      return {a, b, counts:sc, third:null, surface:true};
    }
    return null;
  }
  function classifyZhuanwang(chart, ws, dayEl){
    const zhis=PILLARS.map(p=>chart[p].zhi), monthZhi=chart.month.zhi;
    const names={木:'曲直格（木专旺）',火:'炎上格（火专旺）',土:'稼穑格（土专旺）',金:'从革格（金专旺）',水:'润下格（水专旺）'};
    const huaGroup=(ws.he_groups||[]).find(g=>g.hua_success && ['三会','三合'].includes(g.type) && g.hua_wuxing===dayEl);
    let hit=false, basis='';
    if(huaGroup){ hit=true; basis=`地支${huaGroup.type}成${dayEl}局`; }
    else if(dayEl==='土'){
      const stores=zhis.filter(z=>['辰','戌','丑','未'].includes(z)).length;
      const mainCnt=zhis.filter(z=>BRANCH_EL[z]===dayEl).length;
      // 月令为土库且三库成势；或月令本气土、地支两支以上本气属土（火生土之势并入印比），皆可入稼穑
      if((['辰','戌','丑','未'].includes(monthZhi) && stores>=3) || (BRANCH_EL[monthZhi]===dayEl && mainCnt>=2)){
        hit=true; basis=`月令本气土旺${stores>=3?`、地支${stores}库成土势`:`、地支${mainCnt}支本气属土`}`;
      }
    } else {
      const monthMain=BRANCH_EL[monthZhi]===dayEl;
      const mainCnt=zhis.filter(z=>BRANCH_EL[z]===dayEl).length;
      if(monthMain && mainCnt>=2){ hit=true; basis=`月令本气${dayEl}旺、地支${mainCnt}支本气属${dayEl}`; }
    }
    return hit ? {name:names[dayEl], basis} : null;
  }
  function screenSpecialGe(chart, ws){
    const dayGan=chart.day.gan, dayEl=STEM_EL[dayGan];
    const resourceEl=Object.keys(NEXT_EL).find(el=>NEXT_EL[el]===dayEl);
    const supplyRel=(el)=>el===dayEl?'比劫':el===resourceEl?'印星':el===NEXT_EL[dayEl]?'食伤':el===CONTROLS[dayEl]?'财星':el===CONTROLLED_BY[dayEl]?'官杀':'';
    const base={special_ge:true, is_cong:true, favored_els:[], ji_els:[], conditional_ji_els:[], core_el:null, evidence:{}};

    // 1) 化气格：日主参与的相邻天干五合严格成化 + 日主孤立
    const hua=(ws.he_groups||[]).find(g=>g.type==='五合' && g.hua_success && ((g.idx && g.idx.includes(2)) || (!g.idx && false)));
    if(hua){
      const isolated=dayIsIsolatedForHua(chart, ws);
      if(isolated){
        const wx=hua.hua_wuxing;
        const huaNames={土:'化土格（甲己）',金:'化金格（乙庚）',水:'化水格（丙辛）',木:'化木格（丁壬）',火:'化火格（戊癸）'};
        const name=huaNames[wx]||'化气格';
        return Object.assign({}, base, {
          type:'化气格', subtype:'化气格', name, core_el:wx,
          favored_els:[wx, NEXT_EL[wx]], ji_els:[CONTROLLED_BY[wx]], conditional_ji_els:[],
          evidence:{hua_base:wx, hua_members:hua.members, hua_idx:hua.idx, isolated:true, day_root_level:ws.day_root_level, share_f:ws.share_f},
          note:`天干${hua.members.join('')}五合化${wx}成功且日主${dayGan}孤立（无禄刃帝旺长生强根、印比透干无根），入${name}，顺势用神取化神${wx}，喜神取${NEXT_EL[wx]}，忌克化神之${CONTROLLED_BY[wx]}`
        });
      }
    }

    // 2) 从格 / 专旺：必须旺衰真从（85% 门槛 + 无破从强根）
    const cong=ws.cong_info||{};
    if(cong.is_cong){
      if(cong.tag==='从弱'){
        const counts=qiTableJS(chart, ws, false); // 对照 _dominant_k_wx：qi_table 直接按 branch_hua 全支计入
        const groups={食伤:NEXT_EL[dayEl], 财:CONTROLS[dayEl], 官杀:CONTROLLED_BY[dayEl]};
        const scores={}; Object.keys(groups).forEach(k=>{ scores[k]=counts[groups[k]]||0; });
        const max=Math.max(...Object.values(scores));
        const winners=Object.keys(scores).filter(k=>Math.abs(scores[k]-max)<1e-9);
        let subtype='从弱格', coreEl=groups[winners[0]];
        let favored=[], ji=[dayEl, resourceEl], conditional=[];
        if(winners.length===1){
          const w=winners[0];
          if(w==='财'){
            subtype='从财格'; coreEl=groups['财']; favored=[groups['财'], groups['食伤']]; ji=[dayEl, resourceEl]; conditional=[{wuxing:CONTROLLED_BY[dayEl], reason:'官杀过强泄财时为忌'}];
          } else if(w==='官杀'){
            subtype='从杀格'; coreEl=groups['官杀']; favored=[groups['官杀'], groups['财']]; ji=[groups['食伤'], resourceEl]; conditional=[{wuxing:dayEl, reason:'印比有根成势、扶身抗杀时为忌'}];
          } else {
            subtype='从儿格'; coreEl=groups['食伤']; favored=[groups['食伤'], groups['财']]; ji=[resourceEl]; conditional=[{wuxing:CONTROLLED_BY[dayEl], reason:'与食伤交战且无财通关时为忌'}];
          }
        } else {
          const ordered=Object.keys(groups).sort((a,b)=>scores[b]-scores[a]);
          favored=ordered.map(k=>groups[k]);
          coreEl=favored[0];
        }
        return Object.assign({}, base, {
          type:'从格', subtype, name:subtype, core_el:coreEl,
          favored_els:uniq(favored), ji_els:uniq(ji), conditional_ji_els:conditional,
          evidence:{dom_scores:scores, winners, qi_counts:counts, day_root_level:ws.day_root_level, share_f:ws.share_f, residual_yin_root:cong.residual_yin_root},
          note:`旺衰判真从弱（克泄耗占比≥85%、日主无有效根、无印比强根）；克泄耗主导为${winners.join('、')}${winners.length>1?'（并列）':''} → ${subtype}；顺势用神${uniq(favored).join('、')}，破势忌神${uniq(ji).join('、')}`
        });
      }
      if(cong.tag==='从强'){
        const zw=classifyZhuanwang(chart, ws, dayEl);
        if(zw){
          return Object.assign({}, base, {
            type:'专旺格', subtype:'专旺格', name:zw.name, core_el:dayEl,
            favored_els:[dayEl, NEXT_EL[dayEl], resourceEl], ji_els:[CONTROLLED_BY[dayEl]], conditional_ji_els:[{wuxing:CONTROLS[dayEl], reason:'财星耗损旺气或生助官杀时为忌'}],
            evidence:{day_root_level:ws.day_root_level, share_f:ws.share_f, zhuanwang_basis:zw.basis, residual_k_root:cong.residual_k_root},
            note:`旺衰判真从强且${zw.basis}，入${zw.name}；顺势用神取日主${dayEl}，喜食伤${NEXT_EL[dayEl]}与印${resourceEl}，忌官杀${CONTROLLED_BY[dayEl]}，财${CONTROLS[dayEl]}为条件忌`
          });
        }
        return Object.assign({}, base, {
          type:'从格', subtype:'从强格', name:'从强格', core_el:dayEl,
          favored_els:[dayEl, resourceEl], ji_els:[NEXT_EL[dayEl], CONTROLS[dayEl], CONTROLLED_BY[dayEl]], conditional_ji_els:[],
          evidence:{day_root_level:ws.day_root_level, share_f:ws.share_f, residual_k_root:cong.residual_k_root},
          note:`旺衰判真从强（印比占比≥85%、日主有实根承接、克泄耗无强根）→ 从强格；顺势用神取日主${dayEl}，喜印${resourceEl}，忌食伤${NEXT_EL[dayEl]}、财${CONTROLS[dayEl]}、官杀${CONTROLLED_BY[dayEl]}`
        });
      }
    }

    // 3) 两气成象：全局有效五行只现两行（或允许一行下游泄秀），主体两行各≥2分且相生
    const two=twoLineCheck(chart, ws);
    if(two && two.ke){
      const {a,b,counts}=two;
      const keEl=CONTROLLED_BY[dayEl];
      return Object.assign({}, base, {
        type:'两气成象格', subtype:'两气成象格', name:`两气成象格（${a}·${b}相克）`, core_el:dayEl,
        favored_els:[dayEl, resourceEl], ji_els:[keEl], conditional_ji_els:[],
        evidence:{pair:[a,b],ke:true,direction:CONTROLS[dayEl]===b?'日主为克方':'日主受克',qi_counts:counts,surface:true},
        note:`干支表面${a}、${b}两行各半而成相克两气成象（${a}为日主，${CONTROLS[dayEl]===b?'日主为克方':'日主受克'}）；顺势以日主${dayEl}为体、喜印${resourceEl}化生，忌克身之${keEl}`
      });
    }
    if(two){
      const {a,b,third,counts}=two;
      const coreEl=b; // 下游为用
      let conditional=[];
      let thirdRole=null;
      if(third){
        if(third===NEXT_EL[b]) thirdRole={wuxing:third, role:'泄秀', condition:'适量顺势可用；过量耗损两行或使气势转向时为忌'};
        else if(CONTROLS[third]===b) thirdRole={wuxing:third, role:'克主体下游', condition:'克伤主体下游，条件不利'};
        else thirdRole={wuxing:third, role:'条件行', condition:'实际克耗两行、截断相生或使气势转向时为忌'};
        // 第三行若恰为克下游的核心忌，保留在核心逆势忌神中，不再重复列为条件忌
        if(third!==CONTROLS[b] && CONTROLS[third]!==b) conditional.push(thirdRole);
      }
      // 对照 geju_xiyong：两气成象的逆势核心忌神=克下游用神之行（即使原局未出现也要列出以约束岁运）
      const keYong=Object.keys(CONTROLS).find(w=>CONTROLS[w]===b);
      const jiEls=keYong && keYong!==a && keYong!==b ? [keYong] : [];
      return Object.assign({}, base, {
        type:'两气成象格', subtype:'两气成象格', name:`两气成象格（${a}·${b}相生）`, core_el:coreEl,
        favored_els:[b,a], ji_els:uniq(jiEls), conditional_ji_els:conditional,
        evidence:{pair:[a,b], downstream:b, third, qi_counts:counts, third_role:thirdRole},
        note:`全局有效五行${Object.keys(counts).join('、')}，主体${a}→${b}相生（各≥2分）${third?`，第三行${third}为${thirdRole.role}`:''} → 两气成象格；顺势用神取下游${b}，喜神取上游${a}${jiEls.length?`，忌克下游之${jiEls.join('、')}`:''}`
      });
    }
    return null;
  }

  function analyzeHeuristicCore(chart, rootOf){
    const dayGan = chart.day.gan, dayEl = STEM_EL[dayGan];
    const resourceEl = Object.keys(NEXT_EL).find(el => NEXT_EL[el] === dayEl);
    const ws = computeWangshuaiEnergy(chart);
    const tag = ws.tag, dayRoot = ws.day_root;
    const weakSide = ['中和偏弱','身弱'].includes(tag);
    const nonDayStems = [chart.year.gan, chart.month.gan, chart.hour.gan];
    const surface = nonDayStems.filter(g => STEM_EL[g]===dayEl || STEM_EL[g]===resourceEl).length;
    const monthZhi = chart.month.zhi, monthMainGan = BRANCH_MAIN_QI[monthZhi];
    const monthTen = tenGod(dayGan, monthMainGan);
    const stemTen = tenGod(dayGan, chart.month.gan);
    const hiddenStemsAll = PILLARS.flatMap(p=>HIDDEN[chart[p].zhi].map(([g])=>g));
    const special = screenSpecialGe(chart, ws);
    if(special){
      special.branch_hua = (ws.branch_hua||[]).slice();
      special.branch_hua_els = uniq((ws.branch_hua||[]).filter(Boolean));
      special.yong_el = special.favored_els[0] || null;
      special.xi_els = special.favored_els.slice(1);
      special.primary_ji_el = special.ji_els[0] || null;
    }
    const specialGeCandidate = !!special;
    const monthClashed = clashedPairs(chart).some(([a,b]) => (a==='month'||b==='month'));

    // ---- 取格（月令藏干透干优先；无有效透出取本气并标暗格）----
    const monthHide = HIDDEN[monthZhi].map(([g])=>g);
    const monthVisible = monthHide.filter(g => nonDayStems.includes(g));
    const bijiaoVisible = monthVisible.filter(g => ['比肩','劫财'].includes(tenGod(dayGan,g)));
    const validVisible = monthVisible.filter(g => !bijiaoVisible.includes(g));
    let candidate, anGe = false;
    if(validVisible.length === 1) candidate = validVisible[0];
    else if(validVisible.length >= 2) candidate = monthHide.find(g => validVisible.includes(g));
    else { candidate = monthMainGan; anGe = true; }
    const candidateTen = tenGod(dayGan, candidate);
    const geNMap = {正官:'正官格',七杀:'七杀格',正财:'正财格',偏财:'偏财格',正印:'正印格',偏印:'偏印格',食神:'食神格',伤官:'伤官格'};
    const luRen = candidateTen==='比肩' || candidateTen==='劫财' || monthZhi===LU_10GAN[dayGan] || monthZhi===YANGREN_10GAN[dayGan] || monthZhi===YIN_DIWANG_10GAN[dayGan];
    let geName, geStem, geVisible=false, geHidden=false, geRoot=0, geVariant='明格';
    let xiangTemplates=[], jiTemplates=[], xiangStems=[], routeLabel='', routeTable=null, routeEval=[], routeChoiceReason='', isYangRen=false, luRenBasis=null;
    let luXiangEval=[];
    let backupXiang=[], mainXiangStem=null, mainXiangPillar=null, p11aMainStem=null, xiangRootSmashed=[];
    if(luRen){
      if(monthZhi===LU_10GAN[dayGan]) { geName='建禄格'; luRenBasis='lu'; }
      else if(monthZhi===YANGREN_10GAN[dayGan]) { geName='阳刃格'; isYangRen=true; luRenBasis='yang_ren'; }
      else if(monthZhi===YIN_DIWANG_10GAN[dayGan]) { geName='月劫格'; luRenBasis='yin_diwang'; }
      else { geName='建禄格'; luRenBasis='bijiao_fallback'; }
      geStem=dayGan; geRoot=rootOf(dayEl, dayGan).root_level; geVariant='禄刃';
      geVisible=nonDayStems.includes(geStem); geHidden=hiddenStemsAll.includes(geStem);
      // 相神优先级：官杀 > 财 > 食伤 > 比劫；建禄/月劫月支所透非比劫优先。
      // 多透时按同一根气口径逐项算力量：根气最高者优先；同根气则透干次数多者优先；仍同则按年→月→时取先见。
      let pick = null;
      if(['建禄格','月劫格'].includes(geName)){
        const candMap = new Map();
        const posList = ['year','month','hour'];
        nonDayStems.forEach((g,i)=>{
          if(!monthHide.includes(g) || ['比肩','劫财'].includes(tenGod(dayGan,g))) return;
          if(!candMap.has(g)) candMap.set(g,{stem:g, ten_god:tenGod(dayGan,g), pillars:[], order:candMap.size});
          candMap.get(g).pillars.push(posList[i]);
        });
        luXiangEval = [...candMap.values()].map(x=>{
          const ri = rootOf(STEM_EL[x.stem], x.stem);
          return Object.assign({}, x, {root:round(ri.root_level,4),
            root_evidence:(ri.evidence||[]).map(e=>({pillar:e.pillar,branch:e.branch,hidden_stem:e.hidden_stem,hidden_level:e.hidden_level,clashed:e.clashed,target_stem:e.target_stem,same_polarity:e.same_polarity,polarity_factor:e.polarity_factor,weight:e.weight}))});
        }).sort((a,b)=> b.root-a.root || b.pillars.length-a.pillars.length || a.order-b.order);
        luXiangEval.forEach((x,i)=>{ x.picked = i===0; });
        pick = luXiangEval.length ? luXiangEval[0].stem : null;
      }
      const tiers = [['正官','七杀'],['正财','偏财'],['食神','伤官'],['比肩','劫财']];
      if(!pick){ for(const tier of tiers){ pick = nonDayStems.find(g=>tier.includes(tenGod(dayGan,g))); if(pick) break; } }
      if(!pick){
        const nonBijieMonth = monthHide.filter(g=>!['比肩','劫财'].includes(tenGod(dayGan,g)));
        pick = nonBijieMonth[0] || monthMainGan;
      }
      xiangStems = pick ? [pick] : [];
      xiangTemplates = ['正官','七杀','正财','偏财','食神','伤官','比肩','劫财'];
      routeLabel = '禄刃取相神';
      // 忌神随相神走：不再把建禄格无条件写成印为忌
      jiTemplates = xiangStems.length ? jiTemplatesForXiang(tenGod(dayGan, xiangStems[0]), dayGan, nonDayStems, rootOf) : [];
    } else {
      geName = geNMap[candidateTen] || (candidateTen+'格');
      geStem = candidate; geVisible = nonDayStems.includes(candidate); geHidden = hiddenStemsAll.includes(candidate);
      geRoot = rootOf(STEM_EL[candidate], candidate).root_level;
      geVariant = anGe ? '暗格' : '明格';
      const rule = GE_ROUTE_REF[candidateTen] || {xiang:[], ji:[], routes:null};
      if(rule.routes){
        const rr=chooseRouteInfo(rule, dayGan, nonDayStems, rootOf);
        routeLabel = rr.chosen; routeTable = rr.routeTable; routeEval = rr.evals; routeChoiceReason = rr.reason;
      } else {
        routeLabel = rule.good ? '顺用' : '逆用'; routeTable = rule;
      }
      xiangTemplates = routeTable ? routeTable.xiang.slice() : [];
      if(routeTable && routeTable.xiang_weak && weakSide) xiangTemplates = uniq([...xiangTemplates, ...routeTable.xiang_weak]);
      jiTemplates = routeTable ? routeTable.ji : [];
      // 相神：先透干（年/月/时），再按 月→年→日→时 的藏干补足
      const visXiang = nonDayStems.filter(g => xiangTemplates.includes(tenGod(dayGan,g)));
      const hidXiang=[]; ['month','year','day','hour'].forEach(p=>HIDDEN[chart[p].zhi].forEach(([g])=>{
        // 日支藏干若与日干同字，属于日主自根，不能补成外部相神候选。
        if(g!==dayGan && xiangTemplates.includes(tenGod(dayGan,g)) && !nonDayStems.includes(g) && !hidXiang.includes(g)) hidXiang.push(g);
      }));
      xiangStems = uniq([...visXiang, ...hidXiang]);
      if(R94_FLAGS.P11A && geName==='伤官格' && routeLabel==='伤官生财' && weakSide && xiangStems.length){
        const candMain = xiangStems[0];
        const candRoot = rootOf(STEM_EL[candMain], candMain).root_level;
        if(candRoot < 0.4){
          const yinBijie = nonDayStems.filter(g=>['比肩','劫财'].includes(tenGod(dayGan,g)) && rootOf(STEM_EL[g], g).root_level >= 0.6);
          if(yinBijie.length){
            p11aMainStem = yinBijie.slice().sort((a,b)=>rootOf(STEM_EL[b],b).root_level-rootOf(STEM_EL[a],a).root_level)[0];
            xiangStems = uniq([p11aMainStem, ...xiangStems]);
            routeChoiceReason = (routeChoiceReason?routeChoiceReason+'；':'') + `身弱财相${candMain}根浅（${round(candRoot,2)}），透比劫${p11aMainStem}有强根，改取「伤官用劫」`;
            routeLabel = '伤官用劫';
          }
        }
      }
    }
    // 备选相神：多路线格局取其它已激活路线的透干相神；单路线格局取次相神。
    // 备选与主相神构成五行相克或十神敌对对（对称、无五合牵制），且有中根（≥0.40）、非年时遥隔两位 → 降为成中有败。
    const PILLAR_POS = {year:0, month:1, day:2, hour:3};
    const isMulti = !luRen && routeTable && routeEval.length;
    const scoreXiang = (st, i) => {
      const ri = rootOf(STEM_EL[st], st);
      const visIdx = nonDayStems.indexOf(st);
      const visible = visIdx >= 0;
      const grade = visible ? (ri.root_level>=0.60?4:(ri.root_level>0?3:2)) : (ri.root_level>=0.60?3:1);
      return {stem:st, grade, root:ri.root_level, visible, pillar_order:visible?visIdx:9, order:i};
    };
    // 排序口径：档位（强度 tier）→ 同档内透干优先（可见先于藏干）→ 根气降序 → 柱位 → 先见
    const rankXiang = (arr) => arr.slice().sort((a,b)=>
      b.grade-a.grade || (b.visible?1:0)-(a.visible?1:0) || b.root-a.root || a.pillar_order-b.pillar_order || a.order-b.order);
    if(isMulti){
      const chosenEval = routeEval.find(x=>x.route===routeLabel) || null;
      // 所选路线有透干相神时取该路线透干字最高根气者；否则回落排序胜者（不兜底为先见）
      mainXiangStem = (chosenEval && chosenEval.best_stem) || null;
      if(chosenEval && chosenEval.best_pillar) mainXiangPillar = chosenEval.best_pillar;
      else if(mainXiangStem){
        const di = nonDayStems.indexOf(mainXiangStem);
        mainXiangPillar = di >= 0 ? ['year','month','hour'][di] : null;
      }
      if(p11aMainStem){
        mainXiangStem = p11aMainStem;
        const di = nonDayStems.indexOf(mainXiangStem);
        mainXiangPillar = di >= 0 ? ['year','month','hour'][di] : null;
      }
    } else {
      // 单路线：按「透干优先、根气降序」取排序胜者为主相神，而非年→月→时先见
      const ranked = rankXiang(xiangStems.map(scoreXiang));
      mainXiangStem = ranked[0] ? ranked[0].stem : null;
      if(mainXiangStem){
        const di = nonDayStems.indexOf(mainXiangStem);
        mainXiangPillar = di >= 0 ? ['year','month','hour'][di] : null;
      }
    }
    const mainEl = mainXiangStem ? STEM_EL[mainXiangStem] : null;
    const mainPos = mainXiangPillar != null ? PILLAR_POS[mainXiangPillar] : null;
    const mainMainTen = mainXiangStem ? tenGod(dayGan, mainXiangStem) : null;
    const backupMap = new Map();
    if(isMulti){
      routeEval.forEach(ev=>{
        if(ev.route===routeLabel || !ev.active) return;
        ev.candidates.forEach(c=>{
          if(!backupMap.has(c.stem)){
            backupMap.set(c.stem, {stem:c.stem, ten_god:c.ten_god, element:STEM_EL[c.stem], root:round(c.root,4), route:ev.route, pillars:[]});
          }
          const rec = backupMap.get(c.stem);
          if(!rec.pillars.includes(c.pillar)) rec.pillars.push(c.pillar);
        });
      });
    } else if(!luRen){
      xiangStems.filter(st=>st!==mainXiangStem).forEach(st=>{
        const ri = rootOf(STEM_EL[st], st);
        const visIdx = nonDayStems.indexOf(st);
        const pillar = visIdx >= 0 ? ['year','month','hour'][visIdx] : null;
        backupMap.set(st, {stem:st, ten_god:tenGod(dayGan,st), element:STEM_EL[st], root:round(ri.root_level,4), route:'本路线', pillars:pillar?[pillar]:[]});
      });
    }
    const mainVisible = !!mainXiangStem && nonDayStems.includes(mainXiangStem);
    backupXiang = [...backupMap.values()].map(x=>{
      const visible = nonDayStems.includes(x.stem);
      const sameLayer = visible === mainVisible; // 天干只与天干论关系，地支只与地支论关系；一透一藏不同层不构成直接相战
      const posList = x.pillars.map(p=>PILLAR_POS[p]).filter(n=>n!=null);
      const farTwo = sameLayer && visible && mainPos != null && posList.length > 0 && posList.every(p=>Math.abs(p-mainPos) === 3);
      const strongRoot = x.root >= 0.60;
      const midRoot = x.root >= 0.40;
      const controlsMain = !!(mainEl && CONTROLS[x.element] === mainEl);
      const heWithMain = !!(mainXiangStem && STEM_HE_PAIR.has(x.stem + mainXiangStem));
      const hostilePair = !!(mainMainTen && HOSTILE_TG_PAIR.has([x.ten_god, mainMainTen].sort().join('|')));
      const pureControl = sameLayer && (controlsMain || hostilePair) && !heWithMain;
      const waivedJi = !!(routeTable && (routeTable.ji || []).includes(x.ten_god));
      return Object.assign({}, x, {
        visible, same_layer: sameLayer,
        strong_root: strongRoot, mid_root: midRoot, controls_main: controlsMain, hostile_pair: hostilePair,
        pure_control: pureControl, he_with_main: heWithMain, far_two: farTwo,
        xiang_war: !!(sameLayer && visible && midRoot && pureControl && !farTwo), waived_ji: waivedJi
      });
    });
    if(backupXiang.length){
      const backupTgs = new Set(backupXiang.map(x=>x.ten_god));
      jiTemplates = jiTemplates.filter(tg=>!backupTgs.has(tg));
    }
    const jiRuleTemplates = routeTable && routeTable.ji ? routeTable.ji.slice() : jiTemplates.slice();
    const geEl = STEM_EL[geStem];
    const geTen = tenGod(dayGan, geStem);
    // 相神/救应候选：以原局相神列表为口径，区分「有气」与「透干有根」
    const xiangRooted = xiangStems.some(st => rootOf(STEM_EL[st], st).root_level > 0);
    const xiangStrongPresent = xiangStems.some(st => nonDayStems.includes(st) && rootOf(STEM_EL[st], st).root_level > 0);
    const rescuePresent = luRen ? (xiangStems.length > 0) : xiangRooted;

    // ---- 忌神逐项判定（只取透干；透干有根=有力，透干无根=虚透）----
    const jiEval=[];
    for(const tg of jiTemplates){
      const stems = nonDayStems.filter(g=>tenGod(dayGan,g)===tg);
      if(!stems.length){
        jiEval.push({ten_god:tg, stem:null, visible:false, root:0, strong:false, weak:false, threat:false, rescued:null, savior:null, savior_stems:[], note:'原局未透干'});
        continue;
      }
      stems.forEach(st=>{
        const r = rootOf(STEM_EL[st], st).root_level;
        const strong = r > 0, weak = !strong;
        const xiangTen = luRen && xiangStems.length ? tenGod(dayGan, xiangStems[0]) : null;
        const refSaviour = SAVIOUR_REF[`${geName.replace('格','')}|${tg}`] || SAVIOUR_REF[`${candidateTen}|${tg}`] || (xiangTen ? SAVIOUR_REF[`${xiangTen}|${tg}`] : null) || null;
        let rescueTen = uniq([...(refSaviour||[]), ...(RESCUE_BY_JI[tg]||[])]);
        // 杀/官格中财党杀为忌：相神食伤制杀成势时，杀被制则财党杀之患解除，认作连环救应（食伤既制杀、又泄财势）
        if(['正财','偏财'].includes(tg) && ['七杀格','正官格'].includes(geName) && xiangStems.some(x=>['食神','伤官'].includes(tenGod(dayGan,x)))){
          rescueTen = uniq([...rescueTen, '食神','伤官']);
        }
        let rescued = null, rescueState=null, saviorStems=[], hiddenSavior=[], heRescue=null;
        if(strong){
          saviorStems = nonDayStems.filter(g => g!==st && rescueTen.includes(tenGod(dayGan,g)) && rootOf(STEM_EL[g], g).root_level > 0);
          // 天干五合合去 / 合绊忌神：忌神被另一干合住，亦成救应
          heRescue = nonDayStems.find(g => g!==st && controlWuhePair(st,g)) || null;
          // 藏支救应：救神不透天干，但须来自外部未逢冲的支中中气/本气有效根，才记部分救应；
          // 日主自根、根支逢冲或仅余气微根，不构成可托底的外部救神。
          hiddenSavior = PILLARS.flatMap(p=>HIDDEN[chart[p].zhi].map(([g])=>({g,p})))
            .filter(x => {
              if(x.g===st || (x.p==='day' && x.g===dayGan)) return false;
              if(!rescueTen.includes(tenGod(dayGan,x.g))) return false;
              const evidence=(rootOf(STEM_EL[x.g], x.g).evidence||[]);
              return evidence.some(e=>!e.clashed && e.weight>=0.30);
            })
            .map(x=>x.g);
          rescueState = (saviorStems.length>0 || !!heRescue) ? 'effective' : (hiddenSavior.length ? 'partial' : 'none');
          rescued = rescueState !== 'none';
        }
        const rescueNote = rescueState==='effective' ? '透干有根，已得救应' : rescueState==='partial' ? '藏支有根，部分救应' : '透干且有根，无有效救应';
        jiEval.push({ten_god:tg, stem:st, visible:true, root:round(r,4), strong, weak, threat:true, rescued, rescue_state:rescueState,
          savior: rescueTen.length ? rescueTen.join('/') : null, savior_stems:saviorStems, hidden_savior_stems:hiddenSavior, he_rescue:heRescue,
          note: strong ? rescueNote : '透干无根，威胁有限'});
      });
    }
    const strongJi = jiEval.filter(e=>e.strong), weakJi = jiEval.filter(e=>e.weak);
    const xiangRootedStems = xiangStems.filter(st => rootOf(STEM_EL[st], st).root_level > 0);
    const xiangStrongStems = xiangStems.filter(st => nonDayStems.includes(st) && rootOf(STEM_EL[st], st).root_level > 0);
    const saviorStrongStems = uniq(jiEval.flatMap(e => (e.savior_stems||[])));
    const rescuedStrong = strongJi.filter(e=>e.rescue_state==='effective');
    const partialStrong = strongJi.filter(e=>e.rescue_state==='partial');
    const unresolvedStrong = strongJi.filter(e=>e.rescue_state==='none');
    // 合绊方向诊断（R11 影子口径，不改正式成败/扣分）：区分“合去忌神”“合绊相神”“中性逢合”，并记录隔位、根气与是否救神入局。
    const heDirection = [];
    const hePos=[['year','month'],['month','hour'],['year','hour']];
    hePos.forEach(([pa,pb])=>{
      const a=chart[pa].gan, b=chart[pb].gan;
      if(!controlWuhePair(a,b)) return;
      const evA=jiEval.find(e=>e.stem===a), evB=jiEval.find(e=>e.stem===b);
      const aJi=!!(evA&&evA.strong), bJi=!!(evB&&evB.strong);
      const aXiang=xiangStems.includes(a), bXiang=xiangStems.includes(b);
      const aGe=geStem===a, bGe=geStem===b;
      const aSavior=!!(evB&&(evB.savior_stems||[]).includes(a));
      const bSavior=!!(evA&&(evA.savior_stems||[]).includes(b));
      const rescueJi=(aJi&&bSavior)||(bJi&&aSavior)||(aJi&&evA.he_rescue===b)||(bJi&&evB.he_rescue===a);
      const banXiang=!rescueJi&&(aXiang||bXiang)&&!(aGe||bGe);
      const rootA=rootOf(STEM_EL[a],a).root_level, rootB=rootOf(STEM_EL[b],b).root_level;
      heDirection.push({
        pair:[a,b], pillars:[pa,pb], distance:Math.abs(PILLAR_POS[pa]-PILLAR_POS[pb]),
        a:{stem:a, ji:aJi, xiang:aXiang, ge:aGe, savior:bSavior, root:round(rootA,4)},
        b:{stem:b, ji:bJi, xiang:bXiang, ge:bGe, savior:aSavior, root:round(rootB,4)},
        rescue_ji:rescueJi, ban_xiang:banXiang, rooted:Math.max(rootA,rootB)>=0.40,
        direction: rescueJi ? 'rescue_ji' : (banXiang ? 'ban_xiang' : ((aXiang||bXiang)&&(aGe||bGe) ? 'ge_xiang_he' : 'neutral_he'))
      });
    });
    const fmtJi = arr => arr.map(e=>`${e.stem}（${e.ten_god}）`).join('、');
    let geStatus, statusNote;
    if(luRen){
      if(isYangRen && !nonDayStems.some(g=>['正官','七杀'].includes(tenGod(dayGan,g)))){
        // 阳刃无官杀制：再看食伤泄秀生财路线。仅当食伤透干有根（泄秀），方按泄秀生财成格；
        // 财星单独有根不足以解刃无制，仍保持真破格，避免误把刃旺财被劫的贫乏造抬成格。
        // 泄秀须食伤中气以上有根（root_level≥0.3），仅余气/微根（≈0.1）不足以泄秀成用。
        const xieXiu = nonDayStems.filter(g=>['食神','伤官'].includes(tenGod(dayGan,g)) && rootOf(STEM_EL[g], g).root_level >= 0.3);
        // 藏支食伤：中气以上有根而未透干，泄秀力弱，仅落「成中有败」，不抬成格
        const hiddenXie = [];
        PILLARS.forEach(p=>HIDDEN[chart[p].zhi].forEach(([h])=>{
          if(nonDayStems.includes(h)) return;
          if(['食神','伤官'].includes(tenGod(dayGan,h)) && rootOf(STEM_EL[h], h).root_level >= 0.3 && !hiddenXie.includes(h)) hiddenXie.push(h);
        }));
        if(xieXiu.length){
          geStatus='成格';
          statusNote=`阳刃格无官杀制刃，然食伤${xieXiu.join('、')}透干有根泄秀，生财成用 → 泄秀生财路线成格`;
        } else if(hiddenXie.length){
          geStatus='成中有败';
          statusNote=`阳刃格无官杀制刃，食伤${hiddenXie.join('、')}藏支中气以上有根泄秀，然未透干、泄秀力弱 → 成中有败`;
        } else {
          geStatus='真破格'; statusNote='阳刃格无官杀制刃，亦无食伤透干或藏支中气以上根泄秀 → 真破格';
        }
      } else {
        geStatus='成格';
        const luJi = jiEval.filter(e=>e.visible);
        const xiangTenNow = xiangStems.length ? tenGod(dayGan, xiangStems[0]) : '';
        statusNote = xiangStems.length
          ? `禄刃格按相神规则取相神${xiangStems.join('、')}，定成格${luJi.length?`；相神${xiangTenNow}所忌${fmtJi(luJi)}透出（仅影响「格局配合·忌神」评分，不破格）`:''}`
          : `禄刃格全局无可用相神，定成格，待运补足`;
        if(R94_FLAGS.P01 && !isYangRen && ['建禄格','月劫格'].includes(geName) && xiangStems.length && strongJi.length){
          const mainStem0 = xiangStems[0];
          const mainTen0 = tenGod(dayGan, mainStem0);
          const mainRoot0 = rootOf(STEM_EL[mainStem0], mainStem0).root_level;
          const mainVis0 = nonDayStems.includes(mainStem0);
          const hostile0 = strongJi.filter(e=>{
            if(e.rescue_state==='effective') return false;
            if(mainTen0==='食神' && e.ten_god==='偏印') return true;
            if(mainTen0==='七杀' && ['正财','偏财'].includes(e.ten_god)) return true;
            if(mainTen0==='正官' && e.ten_god==='伤官') return true;
            return false;
          });
          if(hostile0.length && (mainRoot0 < 0.6 || hostile0.length >= 2)){
            if(hostile0.some(e=>e.rescue_state==='none') || (hostile0.length>=2 && !mainVis0)){
              geStatus='真破格';
              statusNote=`禄刃格相神${mainStem0}（${mainTen0}）受${fmtJi(hostile0)}${hostile0.length>=2?'多透夺克':'紧克/党杀'}且相神不透、救应不足 → 真破格`;
            } else {
              geStatus=GE_RESCUE_PARTIAL;
              statusNote=`禄刃格相神${mainStem0}（${mainTen0}）受${fmtJi(hostile0)}紧克/党杀（相神根气${round(mainRoot0,2)}，忌神仅藏支部分救应） → ${GE_RESCUE_PARTIAL}`;
            }
          }
        }
      }
    } else if(strongJi.length){
      if(unresolvedStrong.length){
        let p11bSaved = false;
        if(R94_FLAGS.P11B && geName==='伤官格' && unresolvedStrong.some(e=>e.ten_god==='正官')){
          const yinAll = nonDayStems.filter(g=>['正印','偏印'].includes(tenGod(dayGan,g)));
          if(yinAll.length>=2 && yinAll.every(g=>rootOf(STEM_EL[g], g).root_level===0)){
            geStatus=GE_RESCUE_PARTIAL;
            statusNote=`伤官见官，官星${fmtJi(unresolvedStrong)}有力；印星${yinAll.join('、')}两透虚浮（无根）护伤，不判真破格 → ${GE_RESCUE_PARTIAL}`;
            p11bSaved = true;
          }
        }
        if(!p11bSaved){
          geStatus='真破格';
          const noSav = unresolvedStrong.filter(e=>!e.savior).map(e=>e.stem);
          const partNote = partialStrong.length ? `；另忌神${fmtJi(partialStrong)}仅藏支部分救应` : '';
          statusNote = `忌神${fmtJi(unresolvedStrong)}透干且有根，${noSav.length?'无有力救神':'救神未透或无力'} → 真破格${partNote}`;
        }
      } else {
        // 全部强忌均有救且至少一项为透干有根/合去忌神的有效救应 → 救应有效；只要有一项仅部分救应 → 救应部分
        const rescueGrade = (rescuedStrong.length>0 && partialStrong.length===0) ? 'effective' : 'partial';
        geStatus = rescueGrade==='effective' ? GE_RESCUE_EFFECTIVE : GE_RESCUE_PARTIAL;
        const effSav = uniq(rescuedStrong.flatMap(e=>e.savior_stems));
        const effHe = uniq(rescuedStrong.map(e=>e.he_rescue).filter(Boolean));
        const partSav = uniq(partialStrong.flatMap(e=>e.hidden_savior_stems||[]));
        const savParts=[];
        if(rescuedStrong.length) savParts.push(effSav.length ? `得${effSav.join('、')}透干救应` : (effHe.length ? `得${effHe.join('、')}合绊救应` : '得有效救应'));
        if(partialStrong.length) savParts.push(`${rescuedStrong.length?'并得':'仅得'}${partSav.join('、')}藏支部分救应`);
        statusNote = `忌神${fmtJi(strongJi)}虽有力，但${savParts.join('，') || '救应不足'} → ${geStatus}`;
      }
    } else if(weakJi.length){
      geStatus='成中有败'; statusNote=`忌神${fmtJi(weakJi)}透干无根，成中有败`;
    } else {
      geStatus='成格';
      statusNote = xiangStems.length ? '格神有气、相神到位、无有力忌神 → 成格' : '格神有气、无有力忌神，但相神不显 → 成格';
    }
    if(!luRen && geStatus==='成格'){
      if(geVariant==='暗格'){ geStatus='成中有败'; statusNote='格神未透干（暗格），不能判「成格无破」→ 成中有败'; }
      else if(geRoot < 0.3){
        if(rescuePresent){
          const weakEff = xiangStrongStems.length>0 || saviorStrongStems.length>0;
          geStatus = weakEff ? GE_RESCUE_EFFECTIVE : GE_RESCUE_PARTIAL;
          statusNote=`格神根气不足（${round(geRoot,2)}），${weakEff?'有透干有根救应':'仅有藏支救应'} → ${geStatus}`;
        }
        else { geStatus='成中有败'; statusNote=`格神根气不足（${round(geRoot,2)}），且无救应 → 成中有败`; }
      } else if(monthClashed){
        geStatus='成中有败'; statusNote='格神虽透且有根，但月支逢冲 → 成中有败';
      }
    }
    if(R94_FLAGS.P12A && !luRen && !specialGeCandidate && mainXiangStem && ['成格','成中有败'].includes(geStatus)){
      const mri = rootOf(STEM_EL[mainXiangStem], mainXiangStem);
      const ev0 = (mri.evidence||[]).filter(x=>x.weight>0);
      const cb0 = uniq(ev0.filter(x=>x.clashed).map(x=>x.branch));
      const ub0 = uniq(ev0.filter(x=>!x.clashed).map(x=>x.branch));
      if(cb0.length>=2 && ub0.length===0){
        xiangRootSmashed = [mainXiangStem];
        statusNote=(statusNote?statusNote+'；':'')+`主相神${mainXiangStem}根支${cb0.join('、')}俱逢冲且无未冲之根（根气${round(mri.root_level,2)}），相神根气按透干无根计`;
      }
    }
    const xiangWarItems = backupXiang.filter(x=>x.xiang_war);
    if(!specialGeCandidate && xiangWarItems.length){
      const relLabel = x => x.hostile_pair
        ? `与主相神${mainMainTen}构成敌对对（${x.ten_god}↔${mainMainTen}）`
        : `克主相神${mainXiangStem}`;
      const warTxt = xiangWarItems.map(x=>`${x.stem}（${x.ten_god}，根气${x.root.toFixed(3)}）${relLabel(x)}`).join('、');
      if(geStatus==='成格'){
        geStatus='成中有败';
        statusNote=`备选相神${warTxt}，有中根（≥0.40）且与主相神相克/敌对相战（非年时遥隔） → 成中有败`;
      } else if(geStatus==='成中有败' || isRescueStatus(geStatus)){
        statusNote=`${statusNote}；另备选相神${warTxt}与主相神相战（不判真破格）`;
      } else if(geStatus==='真破格'){
        statusNote=`${statusNote}；备选相神${warTxt}与主相神相战（已有他项真破格，维持真破格）`;
      }
    }
    // 外格 / 特殊格局：按 Step1.5 门槛定格；未通过者走八格流程（假从只记 is_fake_cong，不再列“外格待确认”）
    const specialGe = !!special;
    const specialStem = special ? repStemForEl(special.core_el, chart, dayGan) : null;
    const specialXiangStems = special ? uniq((special.favored_els||[]).slice(1).map(el=>repStemForEl(el,chart,dayGan))) : [];
    const specialXiangEls = special ? (special.favored_els||[]).slice(1) : [];
    const geBasis = special
      ? `${special.note}。日主有效根档 ${ws.day_root_label}、F占比 ${(ws.share_f*100).toFixed(1)}%，外格门槛全部满足 → 成格无破。`
      : (luRen
        ? `月令${monthZhi}为${geName}；格神取日主${geStem}，相神候选：${xiangStems.join('、')||'无'}；${statusNote}。`
        : `月令${monthZhi}藏${monthHide.join('、')}；${validVisible.length?`透干候选${validVisible.join('、')}，取${candidate}（${candidateTen}）`:`无有效透出（透比劫${bijiaoVisible.join('、')||'无'}不取格），取本气${candidate}（${candidateTen}），标为暗格`} → <b>${geName}</b>；${statusNote}。`);
    const xiangRuleText = special
      ? `外格顺势取用：用神${special.favored_els[0]}${special.favored_els.length>1?`、喜神${special.favored_els.slice(1).join('、')}`:''}；逆势忌神${special.ji_els.join('、')||'无'}`
      : (luRen
        ? '禄刃格：建禄/月劫优先取月支藏干在年/月/时干透出的非比劫十神；多透时逐项按根气口径计算力量，取根气最高者，根气相同取透干次数较多者，仍相同按年→月→时取先见；否则与阳刃格同按 官杀→财→食伤→比劫 顺序取透干十神；均无则补月支藏干非比劫（本→中→余）或月令本气'
        : (routeTable && routeTable.xiang_weak && routeTable.xiang_weak.length
          ? `${routeTable.xiang.join('、')}；日主身弱侧（中和偏弱/身弱）时加取${routeTable.xiang_weak.join('、')}，身强侧不加取（当前${tag} → ${weakSide?'按身弱侧加取':'按身强侧不加取'}）`
          : (xiangTemplates.length ? xiangTemplates.join('、') : '无')));
    // 4.3 格局适配读「格局用字」的根：八格取格神；禄刃格格神为日主，取相神避免与日主承载重复；外格取顺势核心五行根气
    const fitStem = special ? specialStem : ((luRen && xiangStems.length) ? xiangStems[0] : geStem);
    const fitRootInfo = special ? rootOf(special.core_el) : rootOf(STEM_EL[fitStem], fitStem);
    const fitRoot = fitRootInfo.root_level;
    const fitRole = special ? `外格核心（${special.core_el}）` : ((luRen && xiangStems.length) ? '禄刃格所取相神' : '格神（格局核心）');
    const neutralGuard={lu_ren:false, clashed:false, resolved:false, factor:1, clash_factor:1, month_zhi:monthZhi, clash_zhi:null, clash_pillars:[], resolved_by:[], xing_type:'none', xing_involved:[], xing_resolved:false, xing_resolved_by:[], xing_factor:1, total_factor:1};
    const fitMonthGuard = (!special && luRen) ? monthClashGuardForLuRen(chart) : neutralGuard;
    // ---- 相神主次：按「透干优先、根气降序」定主相神与次相神 ----
    let xiangRank = [];
    if(!special && xiangStems.length){
      xiangRank = xiangStems.map((st,i)=>{
        const ri = rootOf(STEM_EL[st], st);
        const sc = scoreXiang(st,i);
        const pillar = sc.pillar_order < 9 ? ['year','month','hour'][sc.pillar_order] : null;
        return {stem:st, ten_god:tenGod(dayGan,st), element:STEM_EL[st], root:round(ri.root_level,4), visible:sc.pillar_order<9, pillar, grade:sc.grade, pillar_order:sc.pillar_order, order:i};
      });
      xiangRank = rankXiang(xiangRank);
      const mainStem = (mainXiangStem && xiangRank.some(x=>x.stem===mainXiangStem)) ? mainXiangStem : xiangRank[0].stem;
      xiangRank.forEach(x=>{ x.main = x.stem===mainStem; x.role = x.main ? 'main' : 'secondary'; });
      xiangRank.sort((a,b)=> (b.main?1:0)-(a.main?1:0) || b.grade-a.grade || (b.visible?1:0)-(a.visible?1:0) || b.root-a.root || a.pillar_order-b.pillar_order || a.order-b.order);
    }

    // ---- 诊断层：格神贴邻、成局名称、相神配合影子分（仅诊断，不进入正式总分）----
    const mainRank = !special ? xiangRank.find(x=>x.main) || xiangRank[0] : null;
    const shadowXiangStem = special ? (specialXiangStems[0] || null) : (mainRank ? mainRank.stem : null);
    const shadowXiangPillar = shadowXiangStem
      ? (nonDayStems.indexOf(shadowXiangStem) >= 0 ? ['year','month','hour'][nonDayStems.indexOf(shadowXiangStem)] : null)
      : null;
    const shadowVisible = !!shadowXiangStem && nonDayStems.includes(shadowXiangStem);
    const shadowRoot = shadowXiangStem ? round(rootOf(STEM_EL[shadowXiangStem], shadowXiangStem).root_level, 4) : 0;
    let gePillar = null;
    if(special){
      if(specialStem && nonDayStems.includes(specialStem)) gePillar = ['year','month','hour'][nonDayStems.indexOf(specialStem)];
    } else if(luRen){
      gePillar = 'day';
    } else if(nonDayStems.includes(geStem)){
      gePillar = ['year','month','hour'][nonDayStems.indexOf(geStem)];
    } else if(monthHide.includes(geStem)){
      gePillar = 'month';
    }
    const gePillarRole = special ? '外格核心' : (luRen ? '日主（禄刃格神）' : (gePillar==='month' && !geVisible ? '月令藏干' : '透干格神'));
    let xiangAdjacent = null, xiangAdjacencyReason = '无主相神，未判定贴邻';
    if(gePillar && shadowXiangPillar){
      if(gePillar==='month' && !geVisible){
        xiangAdjacent = shadowXiangPillar==='month';
        xiangAdjacencyReason = xiangAdjacent
          ? '格神藏于月令，月干相神贴邻月令'
          : '格神藏于月令，相神在年/时为隔位';
      } else if(Math.abs(PILLAR_POS[gePillar] - PILLAR_POS[shadowXiangPillar]) === 1){
        xiangAdjacent = true;
        xiangAdjacencyReason = `相神与${gePillarRole}相邻（${gePillar}–${shadowXiangPillar}）`;
      } else {
        xiangAdjacent = false;
        xiangAdjacencyReason = `相神与${gePillarRole}相隔（${gePillar}–${shadowXiangPillar}）`;
      }
    }
    const patternNameMap = {
      '正印|正官':'官印相生', '偏印|正官':'官印相生', '正官|正印':'官印相生', '正官|偏印':'官印相生',
      '正印|七杀':'杀印相生', '偏印|七杀':'杀印相生', '七杀|正印':'杀印相生', '七杀|偏印':'杀印相生',
      '正印|食神':'食伤配印', '正印|伤官':'食伤配印', '偏印|食神':'食伤配印', '偏印|伤官':'食伤配印',
      '七杀|食神':'食神制杀', '七杀|伤官':'伤官制杀', '七杀|劫财':'羊刃驾杀',
      '伤官|正印':'伤官配印', '伤官|偏印':'伤官配印', '伤官|正财':'伤官生财', '伤官|偏财':'伤官生财', '伤官|七杀':'伤官制杀',
      '食神|正财':'食神生财', '食神|偏财':'食神生财', '食神|七杀':'食神制杀', '食神|正印':'食神佩印', '食神|偏印':'食神佩印',
      '正财|食神':'食伤生财', '正财|伤官':'食伤生财', '偏财|食神':'食伤生财', '偏财|伤官':'食伤生财',
      '正财|正印':'财格佩印', '正财|偏印':'财格佩印', '偏财|正印':'财格佩印', '偏财|偏印':'财格佩印',
      '正官|正财':'财生官', '正官|偏财':'财生官', '正财|正官':'财生官', '偏财|正官':'财生官',
      '偏印|正财':'财星坏印', '偏印|偏财':'财星坏印',
      '食神|比肩':'比劫夺食', '食神|劫财':'比劫夺食', '正印|劫财':'比劫帮印'
    };
    const mainTen = special ? null : (mainRank ? mainRank.ten_god : null);
    let patternName = special ? null : (routeLabel && !['顺用','逆用','禄刃取相神'].includes(routeLabel) ? routeLabel : patternNameMap[`${geTen}|${mainTen}`] || null);
    if(luRen && mainTen){
      if(['正官','七杀'].includes(mainTen)) patternName = '禄刃用官杀';
      else if(['正财','偏财'].includes(mainTen)) patternName = '禄刃用财';
      else if(['食神','伤官'].includes(mainTen)) patternName = '禄刃泄秀';
      else if(['正印','偏印'].includes(mainTen)) patternName = '禄刃用印';
      else if(['比肩','劫财'].includes(mainTen)) patternName = '禄刃帮身';
    }
    const shadowSmashed = !special && !!shadowXiangStem && xiangRootSmashed.includes(shadowXiangStem);
    const shadowWar = !special && backupXiang.some(x=>x.xiang_war);
    let shadowBase = 0;
    if(shadowXiangStem){
      if(shadowVisible) shadowBase = 6 + 3 * shadowRoot + (xiangAdjacent ? 1 : 0);
      else shadowBase = Math.min(3, 2 + 2 * shadowRoot);
      if(shadowSmashed || shadowWar) shadowBase = Math.min(shadowBase, 2);
    }
    const shadowScore = Math.round(Math.min(10, Math.max(0, shadowBase)) * 100) / 100;
    const xiangCooperationShadow = {
      score: shadowScore,
      visible: shadowVisible,
      root: shadowRoot,
      adjacent_to_ge: xiangAdjacent,
      smashed: !!shadowSmashed,
      war: !!shadowWar,
      used_in_total: false,
      basis: shadowXiangStem
        ? `透干${shadowVisible?'是':'否'}；根气${shadowRoot.toFixed(2)}；${xiangAdjacencyReason}${shadowSmashed?'；根支俱冲':''}${shadowWar?'；备选相神相战':''}`
        : '原局无可用相神候选'
    };
    const routeDiagnosis = {
      weak_side: weakSide,
      chosen_route: routeLabel,
      visible_xiang: xiangStems.filter(g=>nonDayStems.includes(g)),
      hidden_xiang: xiangStems.filter(g=>!nonDayStems.includes(g)),
      inactive_routes: routeEval.filter(x=>!x.active).map(x=>({
        route:x.route,
        expected_xiang:(x.route_spec&&x.route_spec.xiang)||[]
      })),
      reason: routeChoiceReason
    };
    const geju = {
      main_ge_name: special ? special.name : geName,
      ge_status: special ? '成格' : geStatus,
      rescue_grade: (!special && geStatus===GE_RESCUE_EFFECTIVE) ? 'effective' : ((!special && geStatus===GE_RESCUE_PARTIAL) ? 'partial' : null),
      special_ge: specialGe,
      special_ge_type: special ? special.type : null,
      special_ge_info: special || null,
      ge_shen: special ? specialStem : geStem, ge_ten: special ? tenGod(dayGan,specialStem) : geTen,
      xiang_shen_list: special ? specialXiangStems : xiangStems,
      xiang_shen_els: special ? specialXiangEls : xiangStems.map(g => STEM_EL[g]),
      xiang_rule_ten_gods: special ? [] : xiangTemplates.slice(), xiang_rule_text: xiangRuleText,
      ji_rule_ten_gods: special ? [] : jiRuleTemplates.slice(), ji_effective_ten_gods: special ? [] : jiTemplates.slice(),
      ji_shen_list: special ? [] : uniq(jiEval.filter(e=>e.visible).map(e=>e.stem)),
      ji_eval: special ? [] : jiEval,
      main_xiang_stem: special ? null : mainXiangStem, main_xiang_pillar: special ? null : mainXiangPillar,
      backup_xiang_shen: special ? [] : backupXiang, xiang_rank: special ? [] : xiangRank,
      xiang_root_smashed: special ? [] : xiangRootSmashed,
      ge_pillar: gePillar, ge_pillar_role: gePillarRole, xiang_pillar: shadowXiangPillar,
      xiang_adjacent_to_ge: xiangAdjacent, xiang_adjacency_reason: xiangAdjacencyReason,
      pattern_name: patternName, xiang_cooperation_shadow: xiangCooperationShadow,
      xiang_war: !special && backupXiang.some(x=>x.xiang_war),
      rescue_summary: special ? {rescued_strong:[], partial_strong:[], unresolved_strong:[], saviour_ten_gods:[]} : {rescued_strong:rescuedStrong.map(e=>e.stem), partial_strong:partialStrong.map(e=>e.stem), unresolved_strong:unresolvedStrong.map(e=>e.stem), saviour_ten_gods:uniq(jiEval.map(e=>e.savior).filter(Boolean))},
      route_label: special ? '外格顺势' : routeLabel, route_eval: special ? [] : routeEval, route_choice_reason: special ? '' : routeChoiceReason, route_diagnosis: special ? null : routeDiagnosis, he_direction: special ? [] : heDirection, is_yang_ren: special ? false : isYangRen, lu_xiang_eval: special ? [] : luXiangEval,
      is_cong: special ? true : false, is_fake_cong: special ? false : !!ws.cong_info.is_fake_cong,
      basis: geBasis,
      adapter: 'JS_GEJU_REF_v2',
      ge_visible: special ? PILLARS.some(p=>STEM_EL[chart[p].gan]===special.core_el) : geVisible,
      ge_hidden: special ? PILLARS.some(p=>HIDDEN[chart[p].zhi].some(([g])=>STEM_EL[g]===special.core_el)) || (ws.branch_hua||[]).includes(special.core_el) : geHidden,
      ge_root: special ? round(fitRoot,4) : round(geRoot,4),
      fit_stem: fitStem, fit_role: fitRole, fit_root: round(fitRoot,4),
      fit_root_evidence: (fitRootInfo.evidence||[]).map(e=>({pillar:e.pillar,branch:e.branch,hidden_stem:e.hidden_stem,hidden_level:e.hidden_level,clashed:e.clashed,target_stem:e.target_stem,same_polarity:e.same_polarity,polarity_factor:e.polarity_factor,weight:e.weight})),
      fit_month_guard: fitMonthGuard,
      ge_variant: special ? '外格' : geVariant, ge_visible_candidates: special ? [] : monthVisible.slice(), ge_valid_visible: special ? [] : validVisible.slice(), bijiao_visible: special ? [] : bijiaoVisible.slice(), an_ge: special ? false : anGe,
      rescue_present: special ? true : rescuePresent, rescue_strong_present: special ? true : (xiangStrongStems.length>0 || saviorStrongStems.length>0),
      xiang_rooted_stems: special ? specialXiangEls.map(el=>repStemForEl(el,chart,dayGan)) : xiangRootedStems,
      xiang_strong_stems: special ? [] : xiangStrongStems, savior_strong_stems: special ? [] : saviorStrongStems,
      month_clashed: monthClashed,
      month_zhi: monthZhi, month_hide: monthHide, month_main_gan: monthMainGan, month_ten: monthTen, month_stem_ten: stemTen,
      lu_ren: special ? false : luRen, lu_ren_basis: special ? null : luRenBasis,
      status_note: special ? special.note : statusNote
    };
    // ---- 扶抑原始喜忌（未融合调候/格局；供三派方向融合使用）----
    let fuyiFav = [], fuyiDis = [];
    if(['身旺','中和偏旺'].includes(tag)){
      // 身强扶抑次序：财 > 官杀 > 食伤
      fuyiFav = [CONTROLS[dayEl], CONTROLLED_BY[dayEl], NEXT_EL[dayEl]];
      fuyiDis = [dayEl, resourceEl];
    } else {
      // 身弱扶抑次序：印 > 比劫
      fuyiFav = [resourceEl, dayEl];
      fuyiDis = [NEXT_EL[dayEl], CONTROLS[dayEl], CONTROLLED_BY[dayEl]];
    }
    return {tag, dayRoot, day_root_level:ws.day_root_level, day_root_label:ws.day_root_label,
            F:ws.F, K:ws.K, share_f:ws.share_f, share_k:ws.share_k, ratio_fk:ws.ratio_fk,
            season_factors:ws.season_factors, stem_items:ws.stem_items, branch_items:ws.branch_items, he_groups:ws.he_groups, branch_hua:ws.branch_hua, branch_mag:ws.branch_mag, gan_hua:ws.gan_hua,
            thresholds:ws.thresholds, cong_info:ws.cong_info, wangshuai_rules_version:ws.rules_version,
            support: round(ws.F/60,2), dayEl, resourceEl, geju, fuyi_favored:fuyiFav, fuyi_disliked:fuyiDis, favored:fuyiFav.slice(), disliked:fuyiDis.slice(), surface,
            support_factors:[], day_root_evidence:ws.day_root_evidence,
            wangshuai_note:'bazixiyong V1.3.2 旺衰能量账移植（F/K 能量、季节系数、藏干分层、冲折、四库开库、三会/三合/五合/六合与合绊、根档分档）'};
  }

  // ---------- 4.4 调候（使用内嵌《穷通宝鉴》表）----------
  function getTiaohouEntry(dayGan, monthZhi, physicalEpoch){
    const entries = tiaohouTable.filter(x => x.g === dayGan && x.z === monthZhi);
    if(!entries.length) return null;
    if(entries.length === 1) return entries[0];
    // 乙酉：段A/段B 按秋分
    const segEntries = entries.filter(x => x.seg);
    if(segEntries.length){
      const y = partsFromPartsEpoch(physicalEpoch).y;
      const qiufen = termByName(y, '秋分') || termByName(y-1, '秋分');
      const before = qiufen && physicalEpoch < qiufen.time;
      return segEntries.find(x => x.seg === (before ? '段A' : '段B')) || segEntries[0];
    }
    // general_segments：乙午（夏至）、癸辰（谷雨）
    const e = entries[0];
    if(e.segs && e.segs.length){
      const mq = currentZhongQi(physicalEpoch);
      const before = mq && physicalEpoch < mq.time;
      const seg = e.segs[before ? 0 : (e.segs.length-1)];
      return {g:e.g, z:e.z, gen:seg.gans, quote:e.quote, cond:e.cond || []};
    }
    return e;
  }
  function stemState(chart, gan){
    const el=STEM_EL[gan];
    let vis=false, hid=false;
    PILLARS.forEach(p => {
      if(chart[p].gan===gan) vis=true;
      if(HIDDEN[chart[p].zhi].some(([g]) => STEM_EL[g]===el)) hid=true;
    });
    return vis ? '透干' : (hid ? '仅藏' : '原局无');
  }
  // ---------- 通用模块：克制与救应分层判定（可复用于调候质量及其他用神/五行受克场景） ----------
  // 入参 opts：
  //   chart 四柱；targetEl 被评五行；targetStem 被评具体天干（可选，用于天干五合与透藏判定）；
  //   state 可显式传 'visible' | 'hidden' | 'absent'；缺省按原局透干/藏支自动判定；
  //   controllerEl 克目标五行（缺省 CONTROLLED_BY[targetEl]）；
  //   rescueEls 救应五行数组（缺省 [生目标者, 克克神者] = [NEXT_EL[controllerEl], NEXT_EL[targetEl]]）；
  //   suppressMonthMain 目标五行为月令本气时是否免判受克（默认 false）；
  //   targetLabel 证据中的目标称呼（默认“用神”）。
  // 返回 scope('stem'|'branch'|'none')、restriction('none'|'rescued'|'not_rescued')、证据数组及全部判定字段。
  function controlWuhePair(a,b){
    return Object.keys(WUHE_REF).find(k => (k[0]===a && k[1]===b) || (k[0]===b && k[1]===a)) || null;
  }
  function controlLiuhePair(a,b){
    return SIX_HE.some(([x,y]) => (x===a && y===b) || (x===b && y===a));
  }
  function controlBranchRelations(a,b,allZhis){
    const rel=[];
    if(a===b) rel.push('同支');
    if(CLASH.has(a+b)) rel.push('六冲');
    if(controlLiuhePair(a,b)) rel.push('六合');
    if(LIU_HAI.some(([x,y]) => (x===a && y===b) || (x===b && y===a))) rel.push('六害');
    if(XING_PAIR.some(([x,y]) => (x===a && y===b) || (x===b && y===a))) rel.push('相刑');
    if(a!==b){
      for(const grp of Object.values(SAN_HE)){
        if(grp.includes(a) && grp.includes(b) && grp.every(z=>allZhis.includes(z))){ rel.push('三合'); break; }
      }
    }
    return rel;
  }
  function analyzeControlRescue(opts){
    const chart=opts.chart;
    const targetEl=opts.targetEl, targetStem=opts.targetStem||null;
    const controllerEl=opts.controllerEl||CONTROLLED_BY[targetEl];
    const rescueEls=opts.rescueEls||[NEXT_EL[controllerEl], NEXT_EL[targetEl]]; // 生目标者（亦泄克神） + 克克神者（亦泄目标）
    const targetLabel=opts.targetLabel||'用神';
    const suppressMonthMain=!!opts.suppressMonthMain;
    const stems=PILLARS.map(p=>chart[p].gan), zhis=PILLARS.map(p=>chart[p].zhi), zset=uniq(zhis);
    const hiddenEls=(z,el)=>uniq(HIDDEN[z].filter(([g])=>STEM_EL[g]===el).map(([g])=>g));
    let state=opts.state;
    if(!state){
      const vis = targetStem ? stems.includes(targetStem) : stems.some(s=>STEM_EL[s]===targetEl);
      const hid = zhis.some(z=>hiddenEls(z,targetEl).length>0);
      state = vis ? 'visible' : (hid ? 'hidden' : 'absent');
    }
    // 目标角色天干：调候传具体天干时只用该天干（同五行另一天干可作外援合住克干）；未传时取该五行全部透干
    const targetRoleChars = targetStem ? [targetStem] : uniq(stems.filter(s=>STEM_EL[s]===targetEl));
    const controllerStems=uniq(stems.filter(s=>STEM_EL[s]===controllerEl));
    const targetBranches=uniq(zhis.filter(z=>hiddenEls(z,targetEl).length));
    const controllerBranches=uniq(zhis.filter(z=>hiddenEls(z,controllerEl).length));
    const controllerPresent=controllerStems.length>0||controllerBranches.length>0;
    let scope='none', exemptReason=null;
    const attack_evidence=[], rescue_evidence=[], attackPairs=[];
    const addEv=(arr,s)=>{ if(!arr.includes(s)) arr.push(s); };
    const monthMainEl=BRANCH_EL[chart.month.zhi];
    if(state==='absent') exemptReason='absent';
    else if(suppressMonthMain && targetEl===monthMainEl) exemptReason='month_main';
    // 1) 是否被克制：先分清克在“天干”还是“地支”
    if(!exemptReason){
      if(state==='visible' && controllerStems.length){
        scope='stem';
        addEv(attack_evidence, `天干透${controllerStems.join('、')}（${controllerEl}）克${targetStem||targetEl}（${targetEl}）`);
      } else {
        for(const cb of controllerBranches){
          for(const rb of targetBranches){
            const rel = controlBranchRelations(cb, rb, zset);
            if(!rel.length) continue;
            attackPairs.push({cb, rb, rel});
            addEv(attack_evidence, `${cb}（藏${hiddenEls(cb,controllerEl).join('、')}${controllerEl}）与${targetLabel}根支${rb}（藏${hiddenEls(rb,targetEl).join('、')}${targetEl}）为${rel.join('、')}关系`);
          }
        }
        if(attackPairs.length) scope='branch';
      }
    }
    // 2) 是否被救应：天干受克看天干；地支受克看地支
    if(scope==='stem'){
      // 天干五合把目标干或克干之一合住；两者本身正好相合不算
      for(const pt of targetRoleChars){
        for(const s of uniq(stems)){
          if(s!==pt && !controllerStems.includes(s) && controlWuhePair(pt,s)) addEv(rescue_evidence, `天干五合：${pt}${s}合（合住${pt}）`);
        }
      }
      for(const c of controllerStems){
        for(const s of uniq(stems)){
          if(s!==c && !targetRoleChars.includes(s) && controlWuhePair(c,s)) addEv(rescue_evidence, `天干五合：${c}${s}合（合住${c}）`);
        }
      }
      for(const s of uniq(stems)){
        if(rescueEls.includes(STEM_EL[s])) addEv(rescue_evidence, `天干见救应五行${s}（${STEM_EL[s]}）`);
      }
    } else if(scope==='branch'){
      for(const ap of attackPairs){
        const cb=ap.cb, rb=ap.rb;
        // 六合：合住根支或克支的一方；若两者正好六合则不算
        for(const target of uniq([rb,cb])){
          const counterpart = target===rb ? cb : rb;
          for(const other of zset){
            if(other===target || other===counterpart) continue;
            if(controlLiuhePair(target,other)) addEv(rescue_evidence, `地支六合：${target}${other}合（合住${target}）`);
          }
        }
        // 三合：完整三合局把其中一方合住；两者同在一局（正好合住）不算
        for(const sh of SANHE_REF){
          if(!sh.members.every(z=>zset.includes(z))) continue;
          const hasR=sh.members.includes(rb), hasC=sh.members.includes(cb);
          if(!hasR && !hasC) continue;
          if(rb!==cb && hasR && hasC) continue;
          const target = hasR ? rb : cb;
          addEv(rescue_evidence, `地支三合：${sh.members.join('')}${sh.wx}局（合住${target}）`);
        }
        // 藏干救应：目标根支藏干、克支藏干出现救应五行
        for(const [z, role] of [[rb,`${targetLabel}根支`],[cb,'克支']]){
          for(const [g] of HIDDEN[z]){
            const el=STEM_EL[g];
            if(rescueEls.includes(el)) addEv(rescue_evidence, `${role}${z}藏${g}（${el}）为救应五行`);
          }
        }
      }
    }
    const rescuePresent = rescue_evidence.length>0;
    const restriction = scope==='none' ? 'none' : (rescuePresent ? 'rescued' : 'not_rescued');
    return {state, scope, restriction, rescued:restriction==='rescued', exempt_reason:exemptReason,
      controller_el:controllerEl, controller_stems:controllerStems, controller_branches:controllerBranches, target_branches:targetBranches,
      controller_visible:controllerStems.length>0, controller_present:controllerPresent,
      rescue_els:rescueEls, rescue_present:rescuePresent, attack_evidence, rescue_evidence};
  }
  function evaluateTiaohouJS(chart, physicalEpoch, rootOf){
    const th = getTiaohouEntry(chart.day.gan, chart.month.zhi, physicalEpoch);
    const EMPTY_EXTRA = {restriction_scope:'none', attack_evidence:[], rescue_evidence:[], controller_visible:false, controller_stems:[], controller_branches:[], root_branches:[]};
    if(!th || !th.gen || !th.gen.length){
      return Object.assign({score:5, status:'scored', primary:'—', primary_state:'原局无', primary_root:0, secondary:null, secondary_state:'—', secondary_root:0, restriction:'none', rescue_state:'not_applicable', row:'D0', quote:'', quote_full:'', candidates:[], primary_el:null, secondary_el:null, controller:null, controller_present:false, rescue_els:[], rescue_present:false, month_main_el:BRANCH_EL[chart.month.zhi], p_visible:false, p_hidden:false, note:'调候表无匹配条目，按中性计'}, EMPTY_EXTRA);
    }
    const order = uniq(th.gen);
    const primary = order[0], secondary = order[1] || null;
    const pState = stemState(chart, primary), pEl = STEM_EL[primary], pRoot = rootOf(pEl, primary).root_level;
    const pVisible = pState==='透干', pHidden = pState==='仅藏';
    const controller = CONTROLLED_BY[pEl];
    const rescueEls = [NEXT_EL[controller], NEXT_EL[pEl]];
    const monthMainEl = BRANCH_EL[chart.month.zhi];
    const cr = analyzeControlRescue({chart, targetStem:primary, targetEl:pEl, state:pVisible?'visible':(pHidden?'hidden':'absent'), controllerEl:controller, rescueEls, suppressMonthMain:true, targetLabel:'用神'});
    const scope = cr.scope, restriction = cr.restriction;
    const rescueState = scope==='none' ? 'not_applicable' : (cr.rescued ? 'effective' : 'none');
    const sState = secondary ? stemState(chart, secondary) : '原局无';
    const sRoot = secondary ? rootOf(STEM_EL[secondary], secondary).root_level : 0;
    let score, row;
    if(pVisible && pRoot >= 0.6 && restriction==='none') {score=10;row='D1';}
    else if(pVisible && pRoot < 0.6 && (restriction==='none'||restriction==='rescued')) {score=7;row='D2';}
    else if(pVisible && pRoot >= 0.6 && restriction==='rescued') {score=7;row='D3';}
    else if(pHidden && (restriction==='none'||restriction==='rescued')) {score=7;row='D4';}
    else if(secondary && sState==='透干' && sRoot >= 0.6) {score=4;row='D5';}
    else {score=0;row='D6';}
    return {score, row, primary, primary_state:pState, primary_root:round(pRoot,4), secondary, secondary_state:sState, secondary_root:round(sRoot,4), restriction, rescue_state:rescueState, restriction_scope:scope, attack_evidence:cr.attack_evidence, rescue_evidence:cr.rescue_evidence, controller_visible:cr.controller_visible, controller_stems:cr.controller_stems, controller_branches:cr.controller_branches, root_branches:cr.target_branches, quote:(th.quote||'').slice(0,120), quote_full:th.quote||'', candidates:order, primary_el:pEl, secondary_el:secondary?STEM_EL[secondary]:null, controller, controller_present:cr.controller_present, rescue_els:rescueEls, rescue_present:cr.rescue_present, month_main_el:monthMainEl, p_visible:pVisible, p_hidden:pHidden, note:'调候表：穷通宝鉴_调候用神表_定本.md（内嵌前端）'};
  }
  // 成格质量影子分实现位于 src/core/score.js（第 98 轮）；本处只保留兼容别名
  const computeGeQualityShadowJS = CoreScore.computeGeQualityShadow;
  // ---------- 4.1 / 4.2 / 4.3 ----------
  const GE_SCORE = CoreScore.GE_SCORE;
  // 4.2 状态/完整度细分档：成格无破=2；成中有败与败中有救两子档=1；真破格=0（4.1 按 20/14/13/9/0 区分五档）
  const stateQualityScore = st => st === '成格无破' ? 2 : (st === '成中有败' || isRescueStatus(st)) ? 1 : 0;
  function evaluateGejuJS(heu){
    const raw = heu.geju.ge_status;
    const map = {成格:'成格无破', 成格无破:'成格无破', 成中有败:'成中有败', 败中有救:GE_RESCUE_PARTIAL, 败中有救_有效:GE_RESCUE_EFFECTIVE, 败中有救_部分:GE_RESCUE_PARTIAL, [GE_RESCUE_EFFECTIVE]:GE_RESCUE_EFFECTIVE, [GE_RESCUE_PARTIAL]:GE_RESCUE_PARTIAL, 真破格:'真破格', 破格:'真破格'};
    const resolved = map[raw];
    if(!resolved) return {primary_geju:heu.geju.main_ge_name, raw_state:raw, resolved_state:'格局待定', geju_unknown_type:'rule_missing', score:null, geju_evaluable:false, geju_rankable:false, geju_requires_school_branch:false, basis:heu.geju.basis};
    return {primary_geju:heu.geju.main_ge_name, raw_state:raw, resolved_state:resolved, rescue_grade:heu.geju.rescue_grade||(resolved===GE_RESCUE_EFFECTIVE?'effective':resolved===GE_RESCUE_PARTIAL?'partial':null), geju_unknown_type:'none', score:GE_SCORE[resolved], geju_evaluable:true, geju_rankable:true, geju_requires_school_branch:false, special_ge:!!heu.geju.special_ge, special_ge_type:heu.geju.special_ge_type||null, special_ge_info:heu.geju.special_ge_info||null, basis:heu.geju.basis};
  }
  // 外格「格局配合」：A 核心五行气势 + B 顺势喜神 + C 逆势忌神 + D 完整度（同 0–4/0–4/0–2/0–2 量纲）
  function evaluateSpecialPeiheJS(chart, geju, gj, rootOf){
    const sp=gj.special_ge_info||{};
    const state=geju.resolved_state;
    const dayGan=chart.day.gan, dayEl=STEM_EL[dayGan];
    const visibleStems=PILLARS.map(p=>chart[p].gan);
    // 合化成功的支整支置换为化神五行，原藏干作废（与旺衰/上游 _build_eff_hide 同口径）
    const hiddenStemsAll=PILLARS.flatMap((p,i)=>{
      if(sp.branch_hua && sp.branch_hua[i]) return [];
      return HIDDEN[chart[p].zhi].map(([g])=>g);
    });
    const stemsOfEl=el=>STEMS.filter(g=>STEM_EL[g]===el);
    const presence=(el, opts={})=>{
      const pool=opts.excludeDay ? visibleStems.filter((g,i)=>i!==2) : visibleStems;
      const visStems=pool.filter(g=>STEM_EL[g]===el);
      const hid=hiddenStemsAll.some(g=>STEM_EL[g]===el) || ((sp.branch_hua_els||[]).includes(el));
      const roots=stemsOfEl(el).map(g=>({stem:g, root:rootOf(el,g).root_level}));
      const root=Math.max(0,...roots.map(x=>x.root));
      const strongRoot=roots.some(x=>x.root>=0.6) || root>=0.6;
      let score=0;
      if(visStems.length && root>=0.6) score=4;
      else if(visStems.length && root>0) score=3;
      else if(visStems.length) score=2;
      else if(hid && root>=0.6) score=3;
      else if(hid) score=1;
      return {element:el, visible:visStems.length>0, stems:visStems, hidden:hid, root:round(root,4), strong_root:strongRoot, score};
    };
    const coreEl=sp.core_el;
    const corePres=presence(coreEl);
    // P：核心五行透干且强根=2；透干，或藏而有根(≥0.30)，或外格核心即日主五行且有根=1；否则0
    let P=0;
    if(corePres.visible && corePres.root>=0.6) P=2;
    else if(corePres.visible || (corePres.hidden && corePres.root>=0.3) || (coreEl===dayEl && corePres.root>0)) P=1;
    let F=0;
    if(P>0) F=stateQualityScore(state);
    const A_raw=P+F;
    // B：顺势喜神（favored_els[1..]）取最高项
    const xiEls=(sp.favored_els||[]).slice(1);
    const xiEval=xiEls.map(el=>{
      const pr=presence(el);
      // 取该五行根气最高的天干作代表（并列优先客位透干、再同阴阳），确保展示根气与得分档位一致
      let st=repStemForEl(el, chart, dayGan), rootInfo=rootOf(el, st), bestRoot=rootInfo.root_level;
      stemsOfEl(el).forEach(g=>{
        const ri=rootOf(el,g), rv=ri.root_level;
        const better=rv>bestRoot+1e-9;
        const tie=Math.abs(rv-bestRoot)<=1e-9;
        const stVis=visibleStems.includes(st), gVis=visibleStems.includes(g);
        const stSame=yinYang(st)===yinYang(dayGan), gSame=yinYang(g)===yinYang(dayGan);
        if(better || (tie && ((gVis&&!stVis) || (gVis===stVis && gSame&&!stSame)))){
          st=g; rootInfo=ri; bestRoot=rv;
        }
      });
      return Object.assign({}, pr, {stem:st, ten_god:tenGod(dayGan,st), root:round(rootInfo.root_level,4),
        root_evidence:(rootInfo.evidence||[]).map(x=>({pillar:x.pillar,branch:x.branch,hidden_stem:x.hidden_stem,hidden_level:x.hidden_level,clashed:x.clashed,target_stem:x.target_stem,same_polarity:x.same_polarity,polarity_factor:x.polarity_factor,weight:x.weight})),
        mode:'special_element'});
    });
    const B_raw=xiEval.reduce((m,x)=>Math.max(m,x.score),0);
    // C：逆势忌神核心（ji_els）只看是否透干及有根；有根重忌=0，虚透轻忌=1，未透=2
    const jiEval=(sp.ji_els||[]).map(el=>{
      // 忌神只看客位透干；日主自身天干不算“忌神透干”（否则从财/从弱等日主五行忌神恒为虚透）
      const pr=presence(el, {excludeDay:true});
      const visStems=pr.stems;
      let pickStem=null, pickRoot=0;
      visStems.forEach(g=>{ const r=rootOf(el,g).root_level; if(r>=pickRoot){ pickRoot=r; pickStem=g; } });
      const visible=visStems.length>0;
      const strong=visible && pickRoot>0, weak=visible && !strong;
      const tgStem=pickStem || repStemForEl(el, chart, dayGan);
      return {element:el, stem:pickStem||'—', ten_god:tenGod(dayGan,tgStem), visible, root:round(pickRoot,4), strong, weak, threat:strong, weak_threat:weak,
        note:!visible?'原局未透干，逆势忌神未成势':(strong?'透干且有根，构成破势威胁':'透干无根，威胁有限')};
    });
    const anyThreat=jiEval.some(e=>e.threat);
    const anyWeak=jiEval.some(e=>e.visible && !e.threat);
    const C_raw=anyThreat?0:(anyWeak?1:2);
    const D_raw=stateQualityScore(state);
    const specialAltB10=R10_FLAGS.dual_track_shadow?round(B_raw/4*10,2):null;
    const specialAltTrack=R10_FLAGS.dual_track_shadow?{
      enabled:true, xiang_10:specialAltB10, geju_core_moved:null, ji_state_moved:null,
      completeness:D_raw, alt_geju_score:null, alt_peihe_score:round((specialAltB10||0)+D_raw,2),
      used_in_total:false, note:'外格保留 legacy 顺势/逆势计分；R10 仅输出相神 0–10 影子分，不移动核心与忌神项。'
    }:null;
    const detail={
      special_ge:true, special_ge_info:sp, ge_stem:gj.ge_shen, ge_element:coreEl, ge_visible:corePres.visible, ge_hidden:corePres.hidden, ge_root:round(corePres.root,4),
      P, F, A_raw, B_raw, C_raw, D_raw, month_stem_is_ge:false,
      xiang_stems:gj.xiang_shen_list||[], xiang_eval:xiEval, xiang_rule_ten_gods:[], xiang_rule_text:gj.xiang_rule_text||'',
      special_core_presence:corePres,
      ji_rule_ten_gods:[], ji_effective_ten_gods:[], ji_rule_elements:(sp.ji_els||[]).slice(), ji_effective_elements:(sp.ji_els||[]).slice(), ji_stems:jiEval.filter(e=>e.visible).map(e=>e.stem).filter(s=>s!=='—'),
      ji_eval:jiEval, ji_policy:'special_ge_ji', ji_threat:anyThreat, ji_weak_present:anyWeak,
      backup_xiang_shen:[], xiang_war:false, ge_variant:'外格', rescue_summary:gj.rescue_summary||{},
      D_state:state, raw_scores:{A:A_raw,B:B_raw,C:C_raw,D:D_raw}, pre_zero_total:A_raw+B_raw+C_raw+D_raw,
      alt_track:specialAltTrack
    };
    return {score:A_raw+B_raw+C_raw+D_raw, A:A_raw,B:B_raw,C:C_raw,D:D_raw, A_P:P, A_F:F, C_na_policy:anyThreat?null:(anyWeak?null:'no_threat_two'), status:'scored',
      note:'外格按顺势喜神与逆势忌神单独计分', rule_note:'外格「格局配合」：核心五行气势 + 顺势喜神 + 逆势忌神 + 完整度', detail};
  }
  function evaluatePeiheJS(chart, geju, heu, rootOf){
    if(!geju.geju_evaluable) return {score:null, status:'unknown', note:'格局不可评', detail:{reason:'geju_unknown'}};
    const gj = heu.geju, geStem = gj.ge_shen, xiang = gj.xiang_shen_list || [];
    if(gj.special_ge && gj.special_ge_info) return evaluateSpecialPeiheJS(chart, geju, gj, rootOf);
    const visibleStems = PILLARS.map(p=>chart[p].gan);
    const hiddenStemsAll = PILLARS.flatMap(p=>HIDDEN[chart[p].zhi].map(([g])=>g));
    const state = geju.resolved_state;
    const isTrueBreak = state === '真破格';
    // ---- A 核心：力量 P + 状态 F ----
    let P=0,F=0;
    let geVis=false, geHid=false, geRoot=0;
    if(geStem){
      geVis = visibleStems.includes(geStem); geHid = hiddenStemsAll.includes(geStem); geRoot = rootOf(STEM_EL[geStem], geStem).root_level;
      // 「格神即月干」只适用于八格明/暗格；禄刃格的格神是日主，月干同日主只是比劫透干，仍按透干+根气口径判 P
      if(geStem===chart.month.gan && !gj.lu_ren) P=2; else if(geVis && geRoot>=0.6) P=2; else if(geVis || (geHid && geRoot>=0.3)) P=1; else P=0;
      F = P===0 ? 0 : stateQualityScore(state);
    }
    const A_raw = P+F;
    // ---- B 相神 ----
    let B_raw=0;
    const xiangEval = [];
    for(const st of xiang){
      const rootInfo = rootOf(STEM_EL[st], st), vis = visibleStems.includes(st), hid = hiddenStemsAll.includes(st), r = rootInfo.root_level;
      let val = vis && r>=0.6 ? 4 : vis && r>0 ? 3 : vis ? 2 : (hid && r>=0.6 ? 3 : hid ? 1 : 0);
      if((gj.xiang_root_smashed||[]).includes(st)) val = Math.min(val, 2);
      xiangEval.push({stem:st, ten_god:tenGod(chart.day.gan, st), visible:vis, hidden:hid, root:round(r,4), root_evidence:(rootInfo.evidence||[]).map(x=>({pillar:x.pillar,branch:x.branch,hidden_stem:x.hidden_stem,hidden_level:x.hidden_level,clashed:x.clashed,target_stem:x.target_stem,same_polarity:x.same_polarity,polarity_factor:x.polarity_factor,weight:x.weight})), score:val, mode:'direct'});
      if(val>B_raw) B_raw=val;
    }
    // ---- C 忌神：按格局规则表逐项核验（透干且有根/透干无根/未透）----
    const jiRule = gj.ji_rule_ten_gods || [];
    const jiRaw = gj.ji_eval || [];
    const jiEval = [];
    if(jiRaw.length){
      for(const e of jiRaw){
        jiEval.push({ten_god:e.ten_god, stem:e.stem || '—', visible:!!e.visible, root:e.root||0,
          threat:!!e.strong, weak_threat:!!e.weak, strong:!!e.strong,
          rescued:e.rescued, rescue_state:e.rescue_state||'none', savior:e.savior, savior_stems:e.savior_stems||[], hidden_savior_stems:e.hidden_savior_stems||[], note:e.note||''});
      }
    } else if(jiRule.length){
      const nonDay = [chart.year.gan, chart.month.gan, chart.hour.gan];
      for(const tg of jiRule){
        const stems = nonDay.filter(g=>tenGod(chart.day.gan,g)===tg);
        if(!stems.length) jiEval.push({ten_god:tg, stem:'—', visible:false, root:0, threat:false, weak_threat:false, strong:false, note:'原局未透干'});
        else stems.forEach(st=>{ const r=rootOf(STEM_EL[st], st).root_level; const strong=r>0; jiEval.push({ten_god:tg, stem:st, visible:true, root:round(r,4), threat:strong, weak_threat:!strong, strong, note:strong?'透干且有根，构成威胁':'透干无根，威胁有限'}); });
      }
    }
    const anyThreat = jiEval.some(e=>e.threat);
    const anyWeak = jiEval.some(e=>e.visible && !e.threat);
    // C 忌神 0–2：只要存在透干有根的忌神即取最低档0；救应只决定4.1不判真破格，不在本项回升
    const C_raw = anyThreat ? 0 : (anyWeak ? 1 : 2);
    const C_na = anyThreat ? null : (anyWeak ? null : 'no_threat_two');
    const jiPolicy = jiRule.length || jiEval.length ? 'rule_table' : 'none_no_ji';
    // ---- D 完整度 ----
    let D_raw=0;
    D_raw=stateQualityScore(state);
    // R10 影子双轨：不替换正式分。B 相神 0–4 折到 0–10；C 忌神 0–2 折到 0–4 后并入格局成败；
    // 格局成败以 legacy 状态分为基准，叠加格局核心 A 与移入的忌神状态 C，按 20 分封顶。
    const altB10 = R10_FLAGS.dual_track_shadow ? round(B_raw/4*10, 2) : 0;
    const altC4 = R10_FLAGS.dual_track_shadow ? round(C_raw/2*4, 2) : 0;
    const altGejuScore = R10_FLAGS.dual_track_shadow ? clamp(round(GE_SCORE[state] + (A_raw-2) + (altC4-2), 2), 0, 20) : null;
    const altPeiheScore = R10_FLAGS.dual_track_shadow ? round(altB10 + D_raw, 2) : null;
    const altTrack = R10_FLAGS.dual_track_shadow ? {
      enabled:true,
      xiang_10:altB10,
      geju_core_moved:A_raw,
      ji_state_moved:C_raw,
      ji_state_moved_scaled:altC4,
      completeness:D_raw,
      alt_geju_score:altGejuScore,
      alt_peihe_score:altPeiheScore,
      used_in_total:false,
      note:'R10 影子口径：相神 0–10；格局核心与忌神状态并入格局成败 20 分。正式总分仍走 legacy 4.1/4.2。'
    } : null;
    const detail = {
      ge_stem:geStem, ge_visible:geVis, ge_hidden:geHid, ge_root:round(geRoot,4), P, F, A_raw,
      month_stem_is_ge: !gj.lu_ren && geStem===chart.month.gan,
      xiang_stems:xiang.slice(), xiang_eval:xiangEval, xiang_rule_ten_gods:gj.xiang_rule_ten_gods||[], xiang_rule_text:gj.xiang_rule_text||((gj.xiang_rule_ten_gods||[]).join('、')||'无'),
      ji_rule_ten_gods:jiRule.slice(), ji_effective_ten_gods:(gj.ji_effective_ten_gods||jiRule).slice(), ji_stems:jiEval.filter(e=>e.visible).map(e=>e.stem),
      ji_eval:jiEval, ji_policy:jiPolicy, ji_threat:anyThreat, ji_weak_present:anyWeak,
      backup_xiang_shen:gj.backup_xiang_shen||[], xiang_war:!!gj.xiang_war,
      ge_variant:gj.ge_variant||'明格', rescue_summary:gj.rescue_summary||{},
      D_state:state, raw_scores:{A:A_raw,B:B_raw,C:C_raw,D:D_raw}, pre_zero_total:A_raw+B_raw+C_raw+D_raw,
      alt_track:altTrack
    };
    if(isTrueBreak){
      return {score:0, A:0,B:0,C:0,D:0, A_P:P, A_F:F, C_na_policy:null, status:'not_applicable',
        note:'真破格：「格局配合」整项固定为 0，四个子项不再单独计分', rule_note:'格局配合对照 bazixiyong geju.py（忌神规则表）',
        detail:Object.assign({},detail,{reason:'true_break', raw_scores:{A:A_raw,B:B_raw,C:C_raw,D:D_raw}, alt_track:null})};
    }
    return {score:A_raw+B_raw+C_raw+D_raw, A:A_raw,B:B_raw,C:C_raw,D:D_raw, A_P:P, A_F:F, C_na_policy:C_na, status:'scored',
      rule_note:'格局配合对照 bazixiyong geju.py（忌神规则表）', detail};
  }
  // ---------- 喜用三派方向融合（独立模块 src/xiyong.js 的适配入口）----------
  // 原融合算法已抽到 xiyong.js，本处只负责从主引擎的旺衰/格局/调候结果组装入参。
  function computeXiyongFusion(physicalEpoch, chart, heu, geju, rootOf, schoolPreference){
    const thEntry=getTiaohouEntry(chart.day.gan, chart.month.zhi, physicalEpoch);
    return XiyongModule.fuseXiyongDirections({
      chart,
      schoolPreference: schoolPreference || 'balanced',
      tag: heu.tag,
      dayEl: heu.dayEl,
      resourceEl: heu.resourceEl,
      dayRoot: heu.dayRoot,
      geju: Object.assign({}, heu.geju, {resolved_state: geju.resolved_state}),
      fuyiFavored: heu.fuyi_favored,
      fuyiDisliked: heu.fuyi_disliked,
      tiaohouGans: (thEntry && thEntry.gen) ? thEntry.gen : [],
      rootOf,
      tenGod
    });
  }
  function evaluateDaymasterJS(geju, heu, presentSet){
    if(!geju.geju_evaluable) return {score:null, a:null,b:null, status:'unknown'};
    // 4.3 仅对已通过外格筛查的特殊格局使用顺势 follow 公式；未成外格的假从仍按正格「格局用字根气 + 日主根档」计分
    const dayRoot = heu.dayRoot, isFollow = !!heu.geju.special_ge && (heu.geju.is_cong || heu.geju.is_fake_cong);
    const fitStem = heu.geju.fit_stem || heu.geju.ge_shen || '—';
    const fitRole = heu.geju.fit_role || '格局核心';
    const fitRoot = heu.geju.fit_root!=null ? heu.geju.fit_root : (heu.geju.ge_root||0);
    const supportEls = heu.favored.filter(el => presentSet.has(el));
    const hasSupport = supportEls.length > 0;
    let aBase;
    if(geju.resolved_state==='真破格') aBase=0;
    else if(isFollow) aBase = (fitRoot>=0.6 || heu.geju.ge_status==='成格') ? 8 : 4;
    else if(fitRoot>=0.6 && hasSupport) aBase=8;
    else if(fitRoot>0 || hasSupport) aBase=4;
    else aBase=0;
    const guard = heu.geju.fit_month_guard || null;
    const guardFactor = (guard && guard.lu_ren) ? (guard.total_factor!=null ? guard.total_factor : ((guard.factor!=null?guard.factor:1) * (guard.xing_factor!=null?guard.xing_factor:1))) : 1;
    const a = round(aBase * guardFactor, 4);
    let b;
    if(isFollow) b = ['成格','成中有败'].includes(heu.geju.ge_status) ? 4 : 2;
    else if(dayRoot>=0.6) b=4; else if(dayRoot>0) b=2; else b=0;
    return {score:round(a+b,4), a, a_base:aBase, b, status:'scored', day_root:round(dayRoot,4), day_root_level:heu.day_root_level,
      fit_stem:fitStem, fit_role:fitRole, fit_root:round(fitRoot,4), fit_root_evidence:heu.geju.fit_root_evidence||[],
      fit_month_guard:guard,
      F:heu.F, K:heu.K,
      share_f:heu.share_f, fit_rule_id:'JS-WS-FK-v1.3.2', is_follow:isFollow, has_support:hasSupport, support_els:supportEls,
      ge_state:geju.resolved_state, tag:heu.tag, note:'4.3 JS 适配层（旺衰能量账 + product_policy_initial）'};
  }
  // ---------- R12 用神透藏 / 方向一致 / 岁运耦合影子诊断 ----------
  // 只输出离线诊断字段，不并入正式总分；用于复核相神、调候、扶抑是否只看根气，
  // 以及 4.1/4.2/4.3 之间是否存在状态、格神根气、相神忌神重复记账。
  function computeYonghenDiagnosisJS(input){
    const chart=input.chart, heu=input.heu, geju=input.geju, gejuDetail=input.gejuDetail||{}, peihe=input.peihe, dm=input.dm,
      tiaohou=input.tiaohou, xiyong=input.xiyong, luck=input.luck, rootOf=input.rootOf;
    const dayGan=chart.day.gan, dayEl=STEM_EL[dayGan];
    const visibleStems=PILLARS.map(p=>chart[p].gan);
    const hiddenStems=PILLARS.flatMap(p=>HIDDEN[chart[p].zhi].map(([g])=>g));
    const PILLAR_POS={year:0,month:1,day:2,hour:3};
    // 检查某个柱位地支是否参与原局有效合（六合 / 三合 / 三会 / 半三合）。
    // 只用于 R12「根支逢冲有合减半」：核心根自身有合，或其冲方的另一个地支有合，均算有合缓解。
    const branchCombineLabelForPillar=(pillar, heGroups)=>{
      if(!pillar||!chart[pillar]||!chart[pillar].zhi) return null;
      const branch=chart[pillar].zhi;
      const pi=PILLAR_POS[pillar];
      for(const g of (heGroups||[])){
        if(!['六合','三合','三会'].includes(g.type)) continue;
        if(Array.isArray(g.idx) && pi!=null && g.idx.includes(pi)){
          const members=(Array.isArray(g.members)&&g.members.length)
            ? g.members
            : g.idx.map(i=>chart[PILLARS[i]]&&chart[PILLARS[i]].zhi).filter(Boolean);
          return `${uniq(members).join('')}${g.type}${g.hua_wuxing||''}`;
        }
      }
      for(const p of PILLARS){
        if(p===pillar||!chart[p]||!chart[p].zhi) continue;
        const key=branch+chart[p].zhi;
        if(HALF_SANHE_LABEL[key]) return `${key}${HALF_SANHE_LABEL[key]}`;
      }
      return null;
    };
    const coreRootMitigationInfo=(coreRoot, heGroups)=>{
      if(!coreRoot||!coreRoot.pillar||!coreRoot.branch) return null;
      const own=branchCombineLabelForPillar(coreRoot.pillar, heGroups);
      if(own) return own;
      for(const p of PILLARS){
        if(p===coreRoot.pillar||!chart[p]||!chart[p].zhi) continue;
        if(!CLASH.has(coreRoot.branch+chart[p].zhi)) continue;
        const partner=branchCombineLabelForPillar(p, heGroups);
        if(partner) return partner;
      }
      return null;
    };
    let anchorPillar=gejuDetail.ge_pillar||geju.ge_pillar||null;
    if(!anchorPillar && gejuDetail.special_ge){
      const coreEl=(gejuDetail.special_ge_info&&gejuDetail.special_ge_info.core_el)||null;
      if(coreEl){
        const nonDayCore=PILLARS.find(p=>p!=='day' && STEM_EL[chart[p].gan]===coreEl);
        if(nonDayCore) anchorPillar=nonDayCore;
        else if(STEM_EL[chart.day.gan]===coreEl) anchorPillar='day';
      }
    }
    const rows=(xiyong&&xiyong.candidates)||[];
    const dims=(xiyong&&xiyong.dims)||{geju:[],tiaohou:[],fuyi:[]};
    const rowForEl=el=>rows.find(r=>r.wuxing===el);
    const rootTier=root=>{ root=Number(root)||0; return root>=0.6?'strong':root>=0.4?'mid_high':root>=0.3?'mid':root>0?'weak':'none'; };
    // 多根候选的「核心根」：根受损只判这一条，不因多条根中任意一条被冲/合/害就扣分。
    // 优先级：同阴阳本气 → 同阴阳中气 → 同阴阳余气 → 异阴阳本气 → 异阴阳中气 → 异阴阳余气；
    // 同一档内取计分权重更高者（月支×1.2、未被冲×1），再按年→月→日→时定序。
    const ROOT_LEVEL_RANK={本:0,中:1,余:2};
    const coreRootEvidence=evs=>{
      if(!Array.isArray(evs)||!evs.length) return null;
      const ordered=evs.map((e,i)=>({e,i})).sort((a,b)=>{
        const pa=a.e.same_polarity?0:1, pb=b.e.same_polarity?0:1;
        if(pa!==pb) return pa-pb;
        const la=ROOT_LEVEL_RANK[a.e.hidden_level]??9, lb=ROOT_LEVEL_RANK[b.e.hidden_level]??9;
        if(la!==lb) return la-lb;
        const wa=Number(a.e.weight)||0, wb=Number(b.e.weight)||0;
        if(wb!==wa) return wb-wa;
        return (PILLAR_POS[a.e.pillar]??9)-(PILLAR_POS[b.e.pillar]??9);
      });
      return ordered[0].e;
    };
    // 格神自身的同阴阳核心根：藏支候选的贴邻比较不再统一锚日柱，而以格神根所在支位为锚。
    const geStem=(gejuDetail.ge_shen&&STEM_EL[gejuDetail.ge_shen])?gejuDetail.ge_shen:null;
    const geRootEvs=geStem?(rootOf(STEM_EL[geStem],geStem).evidence||[]):[];
    const geSameRootEvs=geRootEvs.filter(e=>e.same_polarity===true);
    let geCoreRoot=coreRootEvidence(geSameRootEvs);
    // 禄刃格（尤其阳刃格）格局根只锚月令刃支；日主非月令藏根不升格为格局根锚点。
    if(gejuDetail.lu_ren && geCoreRoot && geCoreRoot.pillar!=='month'){
      geCoreRoot=geRootEvs.find(e=>e.pillar==='month') || null;
    }
    const geRootPillar=(geCoreRoot&&PILLAR_POS[geCoreRoot.pillar]!=null)?geCoreRoot.pillar:null;
    const geRootAnchor=geCoreRoot?{
      pillar:geCoreRoot.pillar, branch:geCoreRoot.branch, hidden_stem:geCoreRoot.hidden_stem,
      hidden_level:geCoreRoot.hidden_level, same_polarity:!!geCoreRoot.same_polarity, weight:round(geCoreRoot.weight,4)
    }:null;
    // 日主自身核心根：扶抑/调候藏支候选的位置锚点。日主完全无根时下游回退到日支柱位兜底。
    const dayRootEvs=(rootOf(dayEl,dayGan).evidence||[]);
    const dayCoreRoot=coreRootEvidence(dayRootEvs);
    const dayRootAnchor=dayCoreRoot?{
      pillar:dayCoreRoot.pillar, branch:dayCoreRoot.branch, hidden_stem:dayCoreRoot.hidden_stem,
      hidden_level:dayCoreRoot.hidden_level, same_polarity:!!dayCoreRoot.same_polarity, weight:round(dayCoreRoot.weight,4)
    }:null;
    // 调候方向支持精确到天干：调候用丁火时丙火不继承调候派，仅同字主/次用天干保留 tiaohou 支持。
    const tiaohouStems=(tiaohou&&Array.isArray(tiaohou.candidates)&&tiaohou.candidates.length)
      ? tiaohou.candidates.filter(s=>s&&s!=='—')
      : [tiaohou&&tiaohou.primary,tiaohou&&tiaohou.secondary].filter(s=>s&&s!=='—');
    const presence=(stem,opts={})=>{
      const el=STEM_EL[stem];
      const skipDay=!!opts.skip_day_pillar;
      // 扶抑协同：日干是日主自身，不能把透出的日干当作外部比劫候选；年/月/时干同字仍是外部透干。
      // 日支藏干仍参与 rootOf 计根（供其他五行或外部透干候选使用），但不能把日主自根单独列成比劫候选。
      const allVisiblePillars=PILLARS.filter(p=>chart[p].gan===stem);
      const visiblePillars=skipDay?allVisiblePillars.filter(p=>p!=='day'):allVisiblePillars;
      const visible=visiblePillars.length>0;
      // 藏支按五行判定：丙见藏干丁（异阴阳偏根）仍属藏支有根，不能误判为未见
      const hidden=hiddenStems.some(g=>STEM_EL[g]===el);
      if(!visible&&!hidden) return {visible:false,hidden:false,absent:true,root:0,root_tier:'none',pillar:null,visible_pillars:[],root_evidence:[]};
      const rootInfo=rootOf(el, stem);
      const root=rootInfo.root_level;
      const pillar=visible?visiblePillars[0]:((rootInfo.evidence||[])[0]&&rootInfo.evidence[0].pillar)||null;
      return {visible, hidden, absent:false, root:round(root,4), root_tier:rootTier(root), pillar, visible_pillars:visiblePillars, root_evidence:rootInfo.evidence||[]};
    };
    const recordForStem=(el, stem, opts={})=>{
      const pres=presence(stem,opts);
      const row=rowForEl(el);
      const visibleForEl=opts.skip_day_pillar
        ? (pres.visible_pillars||[]).map(p=>chart[p].gan)
        : visibleStems.filter(g=>STEM_EL[g]===el);
      const keepTiaohou=tiaohouStems.includes(stem);
      const filterDims=arr=>(arr||[]).filter(d=>d!=='tiaohou'||keepTiaohou);
      const qualified=filterDims(row&&row.qualified_support);
      const rawDims=filterDims(row&&row.support);
      const directionRoles=Object.assign({},(row&&row.roles)||{});
      if(!keepTiaohou) delete directionRoles.tiaohou;
      return {
        stem, element:el, ten_god:tenGod(dayGan,stem),
        visible:pres.visible, hidden:pres.hidden, absent:!pres.visible&&!pres.hidden,
        root:pres.root, root_tier:pres.root_tier, pillar:pres.pillar, visible_pillars:pres.visible_pillars||[],
        root_evidence:pres.root_evidence, visible_stems:visibleForEl,
        direction_support:qualified, qualified_support:qualified, raw_support:rawDims,
        direction_roles:directionRoles, against_fuyi:!!(row&&row.against_fuyi),
        legacy_ref:opts.legacy_ref||null
      };
    };
    const elementRecord=(el, opts={})=>{
      const visibleForEl=visibleStems.filter(g=>STEM_EL[g]===el);
      const stem=opts.preferred_stem&&STEM_EL[opts.preferred_stem]===el ? opts.preferred_stem
        : (visibleForEl.find(g=>yinYang(g)===yinYang(dayGan)) || visibleForEl[0] || repStemForEl(el,chart,dayGan));
      return recordForStem(el,stem,opts);
    };
    const elementRecords=(el, opts={})=>{
      const skipDay=!!opts.skip_day_pillar;
      const scope=PILLARS.filter(p=>!(skipDay&&p==='day'));
      const visibleForEl=scope.map(p=>chart[p].gan).filter(g=>STEM_EL[g]===el);
      // 扶抑候选来源：不含日干本身，也不含日支中与日干同字的自根（如庚日坐申、乙日坐卯）；
      // 日支中其他天干的藏干仍可作候选（如己日午藏丁火印星），且全盘藏支仍参与 rootOf 计根。
      const hiddenForEl=uniq(PILLARS.flatMap(p=>HIDDEN[chart[p].zhi].map(([g])=>({p,g})))
        .filter(({p,g})=>STEM_EL[g]===el && !(skipDay&&p==='day'&&g===dayGan)).map(({g})=>g));
      const rep=repStemForEl(el,chart,dayGan);
      const stems=uniq([...visibleForEl,...hiddenForEl,...(skipDay?[]:[rep])]);
      if(!stems.length) return skipDay?[]:[elementRecord(el,opts)];
      const recs=stems.map(st=>recordForStem(el,st,opts));
      return skipDay?recs.filter(x=>!x.absent):recs;
    };
    const damageForRecord=(rec, role)=>{
      const el=rec.element, controller=CONTROLLED_BY[el];
      // 日主本身不是外部忌神/克神：格局相神、扶抑候选的外部受克只查年、月、时干，日干不参与；
      // 调候主用/次用的天干受克仍沿用正式 4.4 的 scope 证据，避免把正式调候判定误改成外部规则。
      const formalTiaohou = role==='tiaohou' && (tiaohou.primary===rec.stem || (rec.legacy_ref && rec.legacy_ref.row==='secondary'));
      // 按柱位排除日柱（不是按字面排除）：年干与日干同字时，年干仍是外部克神。
      const ctrlVisibleStems=PILLARS.filter(pillar=>formalTiaohou || pillar!=='day').map(pillar=>chart[pillar].gan).filter(g=>STEM_EL[g]===controller);
      const ctrlRep=repStemForEl(controller,chart,dayGan);
      // 可见克神取根气最高的一柱（同根保留代表干），controller_root 始终与被选中的 controller_stem 对应；
      // 无可见克神时，非调候候选的 controller_stem 记为 null，不再把日干回填为克神，根气仍按代表干估藏支。
      const ctrlPick=ctrlVisibleStems.length
        ? ctrlVisibleStems.reduce((best,g)=>rootOf(controller,g).root_level>rootOf(controller,best).root_level?g:best, ctrlVisibleStems.includes(ctrlRep)?ctrlRep:ctrlVisibleStems[0])
        : null;
      const ctrlStem=ctrlPick!=null ? ctrlPick : (formalTiaohou ? ctrlRep : null);
      const ctrlVisible=ctrlVisibleStems.length>0;
      const ctrlRoot=ctrlPick!=null ? rootOf(controller,ctrlPick).root_level : rootOf(controller,ctrlRep).root_level;
      const recTen=rec.ten_god;
      const ctrlTen=ctrlStem?tenGod(dayGan,ctrlStem):null;
      const targetPillar=(rec.visible_pillars||[]).find(p=>p!=='day') || rec.pillar || null;
      const ctrlPillar=ctrlStem?PILLARS.find(p=>p!=='day' && chart[p].gan===ctrlStem):null;
      const stemDistance=targetPillar&&ctrlPillar?Math.abs(PILLAR_POS[targetPillar]-PILLAR_POS[ctrlPillar]):null;
      // R12 天干克害按柱距折减：贴邻/隔一位暂按既有满档口径，年时遥隔（柱位差3）不直接计天干克损。
      // R17 离线试算：dist2Half=true 时，隔一位（柱位差2）天干克损按 0.5 折减；默认 false，正式基线不变。
      const r17Flags = (typeof globalThis !== 'undefined' && globalThis.__R17_FLAGS) || {};
      const dist2Half = r17Flags.dist2Half === true;
      const stemDistanceFactor=stemDistance==null?1:(stemDistance>=3?0:(stemDistance===2&&dist2Half?0.5:1));
      const distanceExempt=stemDistance!=null&&stemDistance>=3;
      const jiTenSet=new Set(gejuDetail.ji_rule_ten_gods||[]);
      const rescueTenGods=(RESCUE_BY_JI[recTen]||[]);
      const shaRescue=recTen==='七杀' && ctrlTen && ['食神','伤官','正印','偏印'].includes(ctrlTen);
      const jiRescue=jiTenSet.has(recTen) && rescueTenGods.includes(ctrlTen);
      const rescueByRole=!formalTiaohou && ctrlTen && (shaRescue || jiRescue);
      const rescueRoleText=jiRescue ? '制忌/救应十神' : '制杀/化杀救应十神';
      const bridgeEl=NEXT_EL[controller];
      const bridgeStems=ctrlPick?PILLARS.filter(p=>p!=='day' && STEM_EL[chart[p].gan]===bridgeEl)
        .map(p=>({stem:chart[p].gan, pillar:p, root:rootOf(bridgeEl,chart[p].gan).root_level}))
        .filter(x=>x.root>=0.30):[];
      const bridgeNeutralized=bridgeStems.length>0 && NEXT_EL[bridgeEl]===el && (Number(rec.root)||0)<0.30 && ctrlRoot>=0.60;
      if(rec.absent){
        return {controller, controller_stem:ctrlStem, controller_visible:ctrlVisible, controller_root:round(ctrlRoot,4),
          controller_threat:false, he_partner:null, he_partner_pillar:null, he_source_pillar:null, he_role:null, he_bound:false, he_rescue_ji:false, he_hua:false, he_events:[],
          smashed:false, root_clashed:false, root_clash_mitigated:false, root_clash_mitigation:null,
          branch_bound:false, branch_he_type:null, branch_he_branches:[],
          branch_harm:false, branch_harm_partners:[], core_root:null,
          rescue_effective:false, rescue_scope:null, stem_distance:null, stem_distance_factor:1, bridge_el:null, bridge_stems:[], rescue_by_role:false, bridge_neutralized:false, damage_points:0, damage_level:'none', flags:[]};
      }
      let tiaohouAttacked=null;
      const visiblePillars=(rec.visible_pillars&&rec.visible_pillars.length)?rec.visible_pillars:(rec.visible&&rec.pillar?[rec.pillar]:[]);
      const heGroups=Array.isArray(heu.he_groups)?heu.he_groups:[];
      const heRoleFor=partner=>partner===dayGan?'day'
        : (heu.geju.ge_shen===partner?'ge'
        : ((heu.geju.xiang_shen_list||[]).includes(partner)?'xiang'
        : ((heu.geju.ji_shen_list||[]).includes(partner)?'ji':'other')));
      // 天干五合牵绊按柱距分档（候选记录口径）：紧邻=中等受损 1.0；隔一位=轻微受损 0.5；隔两位=不影响。
      // 紧邻仍沿用正式能量账五合组（保留 ganLock 争合锁定与合去忌神/合化成功不扣的例外）；
      // 隔一位的非相邻配对正式能量账不列组，单独按合克/牵绊记轻微受损，若任一方已被正式五合锁定则不重复计。
      const formalWenheByPair=new Map();
      const lockedWenheIdx=new Set();
      for(const g of heGroups){
        if(g.type!=='五合' || !Array.isArray(g.idx) || g.idx.length!==2) continue;
        const key=g.idx.slice().sort((a,b)=>a-b).join('-');
        formalWenheByPair.set(key,g);
        g.idx.forEach(i=>lockedWenheIdx.add(i));
      }
      const heEvents=[];
      for(let i=0;i<PILLARS.length;i++){
        for(let j=i+1;j<PILLARS.length;j++){
          const gi=chart[PILLARS[i]].gan, gj=chart[PILLARS[j]].gan;
          if(!(WUHE_REF[gi+gj]||WUHE_REF[gj+gi])) continue;
          const dist=j-i;
          if(dist>2) continue; // 隔两位：不影响
          let srcPos=null, partnerPos=null;
          // 日干本身不是外部透干候选来源：避免日主自合被误记为同名相神/调候候选的牵绊。
          if(gi===rec.stem && PILLARS[i]!=='day' && visiblePillars.includes(PILLARS[i]) && gj!==rec.stem){ srcPos=i; partnerPos=j; }
          else if(gj===rec.stem && PILLARS[j]!=='day' && visiblePillars.includes(PILLARS[j]) && gi!==rec.stem){ srcPos=j; partnerPos=i; }
          if(srcPos==null) continue;
          const formal=formalWenheByPair.get(`${i}-${j}`);
          if(dist===1 && !formal) continue; // 被 ganLock 挤掉的相邻争合配对不重复计
          if(dist===2 && (lockedWenheIdx.has(i)||lockedWenheIdx.has(j))) continue;
          const heSourcePillar=PILLARS[srcPos], hePartnerPillar=PILLARS[partnerPos], hePartner=chart[hePartnerPillar].gan;
          const heInfo=(gejuDetail.he_direction||[]).find(h=>Array.isArray(h.pair)&&h.pair.includes(rec.stem)&&h.pair.includes(hePartner)
            && Array.isArray(h.pillars)&&h.pillars.includes(heSourcePillar)&&h.pillars.includes(hePartnerPillar));
          const heRescueJi=dist===1?!!(heInfo&&heInfo.rescue_ji):false;
          const heHua=dist===1?!!(formal&&formal.hua_success):false;
          const recordOnly=heRescueJi||heHua||(dist===1&&formal&&!formal.ban);
          const hePoints=recordOnly?0:(dist===1?1.0:0.5);
          heEvents.push({he_partner:hePartner, he_partner_pillar:hePartnerPillar, he_source_pillar:heSourcePillar,
            he_role:heRoleFor(hePartner), he_bound:hePoints>0, he_rescue_ji:heRescueJi, he_hua:heHua,
            he_distance:dist, he_spacing:dist===1?'紧邻':'隔一位', he_points:hePoints});
        }
      }
      const primaryHe=heEvents.slice().sort((a,b)=>(b.he_points||0)-(a.he_points||0))[0]||null;
      const hePartner=primaryHe?primaryHe.he_partner:null, hePartnerPillar=primaryHe?primaryHe.he_partner_pillar:null,
        heSourcePillar=primaryHe?primaryHe.he_source_pillar:null, heRole=primaryHe?primaryHe.he_role:null;
      const heRescueJi=primaryHe?primaryHe.he_rescue_ji:false, heHua=primaryHe?primaryHe.he_hua:false, heBound=primaryHe?primaryHe.he_bound:false;
      // 「相神根支俱冲」是主相神专属条件：只作用于相神组（且 stem===main_xiang_stem 已在 xiang_root_smashed 内），
      // 不向同字的扶抑/调候候选扩散，避免给非相神候选误贴“相神根支俱冲”并重复扣档。
      const smashed=role==='geju_xiang' && (heu.geju.xiang_root_smashed||[]).includes(rec.stem);
      const rootEvs=rec.root_evidence||[];
      const coreRoot=coreRootEvidence(rootEvs);
      const rootClashed=!!(coreRoot&&coreRoot.clashed);
      // 根支逢冲遇原局六合/三合/三会/半三合缓解：核心根自身有合，或冲方参与合，均把冲损减半（×0.5）。
      // 「相神根支俱冲」已按专属1.0计，不套用普通根冲减半，也不显示“减半”旗标以免与实际扣分不符。
      const rootClashMitigation=(rootClashed&&!smashed)?coreRootMitigationInfo(coreRoot, heGroups):null;
      const rootClashMitigated=!!rootClashMitigation;
      const branchBanGroups=heGroups.filter(g=>g.ban && ['六合','三合','三会'].includes(g.type));
      const r18Flags=globalThis.__R18_FLAGS||{};
      const r18HalfBind=!!r18Flags.halfBind;
      // 同一条半三合已作为根冲缓解时，不再重复记为半三合绊根；避免同一合组先减半、再叠加 0.50 轻损。
      let halfBindMitigationSkipped=false;
      // 地支合绊/六害/逢冲等根受损，只看核心根所在支；非核心的其余根不参与受损判定（多根并存本身已计入根气总分）。
      let branchHeType=null; const branchHeBranches=[];
      if(coreRoot){
        const pi=PILLAR_POS[coreRoot.pillar];
        if(pi!=null){
          const hitGroup=branchBanGroups.find(g=>Array.isArray(g.idx) && g.idx.includes(pi));
          if(hitGroup){
            branchHeType=hitGroup.type; if(coreRoot.branch) branchHeBranches.push(coreRoot.branch);
          } else if(r18HalfBind && coreRoot.branch){
            const halfPartner=PILLARS.find(p=>p!==coreRoot.pillar && HALF_SANHE_LABEL[coreRoot.branch+chart[p].zhi]);
            if(halfPartner){
              const halfBranches=[coreRoot.branch, chart[halfPartner].zhi];
              const sameHalfClashMitigation=rootClashed && rootClashMitigated
                && String(rootClashMitigation||'').includes('半三合')
                && halfBranches.every(b=>String(rootClashMitigation||'').includes(b));
              if(sameHalfClashMitigation){
                halfBindMitigationSkipped=true;
              } else {
                branchHeType=HALF_SANHE_LABEL[coreRoot.branch+chart[halfPartner].zhi];
                branchHeBranches.push(coreRoot.branch, chart[halfPartner].zhi);
              }
            }
          }
        }
      }
      const branchBound=branchHeBranches.length>0;
      const branchHarmPartners=[];
      if(coreRoot && coreRoot.branch){
        for(const hp of PILLARS){
          if(hp===coreRoot.pillar) continue;
          const hz=chart[hp].zhi;
          if(!hz) continue;
          const isHai=LIU_HAI.some(([a,b])=>(a===coreRoot.branch&&b===hz)||(b===coreRoot.branch&&a===hz));
          if(isHai && !branchHarmPartners.includes(hz)) branchHarmPartners.push(hz);
        }
      }
      const branchHarm=branchHarmPartners.length>0;
      const coreRootInfo=coreRoot?{pillar:coreRoot.pillar, branch:coreRoot.branch, hidden_stem:coreRoot.hidden_stem, hidden_level:coreRoot.hidden_level, same_polarity:coreRoot.same_polarity, weight:coreRoot.weight}:null;
      let rescueEffective=false, rescueScope=null;
      if(role==='tiaohou'){
        const isSecondary=rec.legacy_ref && rec.legacy_ref.row==='secondary';
        if(isSecondary){
          const ctrlEl=CONTROLLED_BY[el];
          const cr=analyzeControlRescue({chart, targetStem:rec.stem, targetEl:el, state:rec.visible?'visible':(rec.hidden?'hidden':'absent'), controllerEl:ctrlEl, rescueEls:[NEXT_EL[ctrlEl],NEXT_EL[el]], suppressMonthMain:true, targetLabel:'调候次用'});
          rescueEffective=cr.rescued;
          rescueScope=cr.scope;
        } else if(tiaohou.primary===rec.stem){
          rescueEffective=tiaohou.rescue_state==='effective';
          rescueScope=tiaohou.restriction_scope||'none';
        }
        if(rescueScope!=null) tiaohouAttacked=rescueScope!=='none';
      } else if(rescueByRole){
        rescueEffective=true;
        rescueScope='role_rescue';
      }
      // 受损层级：藏支目标只受地支根损影响（忌神透干不直接克它）；透干目标才同时计天干克神。
      // 天干克制、核心根逢冲、根支合绊/六害按独立损伤组累加，0.5 轻微 / 1.0 中等 / ≥1.5 严重（封顶1.5）。
      const roleResolved=rescueByRole || bridgeNeutralized;
      const stemDistanceNeutralized=!roleResolved && distanceExempt && rec.visible;
      const controller_threat=role==='tiaohou' && tiaohouAttacked!=null ? (tiaohouAttacked && !roleResolved && (!rec.visible || !distanceExempt)) : (rec.visible && ctrlVisible && ctrlRoot>0 && !roleResolved && !distanceExempt);
      const rootPoints=smashed?1.0:(rootClashed?(rootClashMitigated?0.5:1.0):0);
      const stemHePoints=heEvents.reduce((m,e)=>Math.max(m,Number(e.he_points)||0),0);
      const lightBranchPoints=(branchBound||branchHarm)?0.5:0;
      const branchPoints=rootPoints+lightBranchPoints;
      let controllerPoints=0;
      if(controller_threat){
        const ctrlBase=(ctrlVisible && ctrlRoot>=0.6)?1.5:1.0;
        const adjusted=rescueEffective?Math.max(0.5,ctrlBase-0.5):ctrlBase;
        if(rec.visible) controllerPoints=round(adjusted*stemDistanceFactor,2);
        // 藏支调候的正式 scope=branch 仍属「地支受克」：只与根支冲合害取较重，不把同一份地支受克叠加两次。
        else if(role==='tiaohou') controllerPoints=Math.max(0,adjusted-branchPoints);
      }
      const damage_points=round(Math.min(1.5,controllerPoints+stemHePoints+branchPoints),2);
      const damage_level=damage_points>=1.5?'strong':damage_points>=1?'moderate':damage_points>=0.5?'light':'none';
      const controllerLevel=ctrlVisible?(ctrlRoot>=0.6?'透干强根':'透干有根'):'藏支成势';
      const controllerFlag=controller_threat && (rec.visible || controllerPoints>0)
        ? (formalTiaohou && !rec.visible
          ? `调候地支受克（忌神五行${controller}${controllerLevel}）`
          : `忌神五行${controller}${controllerLevel}`)
        : null;
      const distanceFlag=rec.visible && distanceExempt && !bridgeNeutralized
        ? '年时遥隔，天干克力不直接计入' : (rec.visible && controllerPoints>0 && stemDistance!=null && stemDistance>1
        ? `天干相隔${stemDistance}柱，克力折减${stemDistanceFactor}` : null);
      return {
        controller, controller_stem:ctrlStem, controller_visible:ctrlVisible, controller_root:round(ctrlRoot,4),
        controller_threat, he_partner:hePartner, he_partner_pillar:hePartnerPillar, he_source_pillar:heSourcePillar, he_role:heRole, he_bound:heBound, he_rescue_ji:heRescueJi, he_hua:heHua, he_events:heEvents,
        smashed, root_clashed:rootClashed, root_clash_mitigated:rootClashMitigated, root_clash_mitigation:rootClashMitigation,
        branch_bound:branchBound, branch_he_type:branchHeType, branch_he_branches:branchHeBranches,
        half_bind_mitigation_skipped:halfBindMitigationSkipped,
        branch_harm:branchHarm, branch_harm_partners:branchHarmPartners, core_root:coreRootInfo,
        rescue_effective:rescueEffective, rescue_scope:rescueScope,
        stem_distance:stemDistance, stem_distance_factor:stemDistanceFactor, distance_neutralized:stemDistanceNeutralized, bridge_el:bridgeEl,
        bridge_stems:bridgeStems, rescue_by_role:rescueByRole, bridge_neutralized:bridgeNeutralized,
        damage_points, damage_level,
        flags:[
          ...(controllerFlag?[controllerFlag]:[]),
          ...(rescueByRole?[`${ctrlTen}${ctrlStem}为${rescueRoleText}，不按${recTen}受克计损`]:[]),
          ...(bridgeNeutralized?[`通关${bridgeEl}（${bridgeStems.map(x=>x.stem).join('、')}）泄克方生目标，天干克损不计`]:[]),
          ...(distanceFlag?[distanceFlag]:[]),
          ...(controllerPoints>0 && rescueEffective?['有有效救应，受损减轻']:[]),
          ...heEvents.map(ev=>{const pl={year:'年',month:'月',day:'日',hour:'时'}[ev.he_source_pillar]||''; const roleCn={day:'日主',ge:'格神',xiang:'相神',ji:'忌神',other:'他干'}[ev.he_role]||'他干'; const effect=ev.he_rescue_ji?'·合去忌神不扣':ev.he_hua?'·合化不扣':ev.he_points>=1?'·紧邻合绊（中损1.0）':ev.he_points>0?'·隔一位合绊（轻损0.5）':''; return `天干五合${rec.stem}${ev.he_partner}（${pl}干·${roleCn}${effect}）`;}),
          ...(branchBound?[`地支${branchHeType}绊根（${branchHeBranches.join('、')}）`]:[]),
          ...(halfBindMitigationSkipped?['半三合已缓解根冲，不重复记绊根']:[]),
          ...(branchHarm?[`地支六害损根（${coreRoot.branch}·${branchHarmPartners.join('、')}）`]:[]),
          ...(smashed?['相神根支俱冲']:[]),
          ...(rootClashed?[rootClashMitigated?`根支逢冲（${rootClashMitigation}，减半）`:'根支逢冲']:[])
        ]
      };
    };
    const luckCoupling=rec=>{
      if(rec.absent) return {status:'absent', luck_gan_hits:0, luck_zhi_hits:0, positive:false, age_weight:1, in_age_window:false};
      if(!luck||!luck.steps) return {status:'unknown', luck_gan_hits:0, luck_zhi_hits:0, positive:false, age_weight:1};
      const ganHits=luck.steps.filter(s=>s.gan_step&&s.gan_step.element===rec.element).length;
      const zhiHits=luck.steps.filter(s=>s.zhi_step&&s.zhi_step.element===rec.element).length;
      const total=ganHits+zhiHits;
      const inAgeWindow=s=>s.start_age<50 && s.end_age>20;
      const hitSteps=luck.steps.filter(s=>(s.gan_step&&s.gan_step.element===rec.element)||(s.zhi_step&&s.zhi_step.element===rec.element));
      const ageWeight=hitSteps.length ? (hitSteps.some(inAgeWindow)?1:0.5) : 1;
      let status;
      if(total===0) status=(!rec.visible && rec.root>0) ? 'natal_root_luck_absent' : 'no_luck_signal';
      else if(!rec.visible){
        if(rec.root<=0) status='luck_floating';
        else if(ganHits>0) status='natal_root_luck_transparent';
        else status='natal_root_luck_root';
      } else if(rec.root>0){
        if(zhiHits>0) status='natal_visible_luck_root';
        else status='natal_visible_luck_transparent';
      } else {
        if(zhiHits>0) status='luck_root_supplied';
        else status='luck_floating';
      }
      const positive=['natal_root_luck_transparent','natal_root_luck_root','natal_visible_luck_root','natal_visible_luck_transparent','luck_root_supplied'].includes(status);
      return {status, luck_gan_hits:ganHits, luck_zhi_hits:zhiHits, positive, age_weight:ageWeight, in_age_window:hitSteps.some(inAgeWindow)};
    };
    // R12 位置关系按候选组分别锚定：
    // - 相神组（geju_xiang）：仍锚格神——透干看格神天干柱位，藏支看格神同阴阳核心根柱位；
    // - 扶抑组/调候组：一律锚日主——透干看离日干（日柱）远近距离；藏支看候选同阴阳核心根位
    //   离日主核心根所在柱位远近；日主完全无根时以日支柱位兜底，不再借格神锚点。
    const positionForRecord=(rec,role)=>{
      const personalAnchor=(role==='fuyi'||role==='tiaohou');
      if(rec.absent) return {basis:null, pillar:null, anchor:null, adjacentPillar:null, adjacent:false, note:null, anchor_kind:null, anchor_role:null, anchor_stem:null};
      if(rec.visible){
        const vp=(rec.visible_pillars&&rec.visible_pillars.length)?rec.visible_pillars:(rec.pillar?[rec.pillar]:[]);
        const cand=vp.filter(p=>PILLAR_POS[p]!=null);
        if(personalAnchor){
          const anchor='day';
          const anchor_role='日主干', anchor_stem=dayGan;
          if(!cand.length) return {basis:'visible', pillar:null, anchor, adjacentPillar:null, adjacent:false, note:null, anchor_kind:'day_stem', anchor_role, anchor_stem};
          const nearest=cand.slice().sort((a,b)=>Math.abs(PILLAR_POS[a]-PILLAR_POS[anchor])-Math.abs(PILLAR_POS[b]-PILLAR_POS[anchor]) || PILLAR_POS[a]-PILLAR_POS[b])[0];
          const nearHits=cand.filter(p=>Math.abs(PILLAR_POS[p]-PILLAR_POS[anchor])<=1)
            .sort((a,b)=>Math.abs(PILLAR_POS[a]-PILLAR_POS[anchor])-Math.abs(PILLAR_POS[b]-PILLAR_POS[anchor]) || PILLAR_POS[a]-PILLAR_POS[b]);
          const hit=nearHits[0]||null;
          return {basis:'visible', pillar:hit||nearest, anchor, adjacentPillar:hit, adjacent:!!hit, note:null, anchor_kind:'day_stem', anchor_role, anchor_stem};
        }
        const anchor=anchorPillar&&PILLAR_POS[anchorPillar]!=null?anchorPillar:null;
        if(!anchor||!cand.length) return {basis:'visible', pillar:cand[0]||null, anchor, adjacentPillar:null, adjacent:false, note:null, anchor_kind:'ge_stem', anchor_role:null, anchor_stem:null};
        const nearest=cand.slice().sort((a,b)=>Math.abs(PILLAR_POS[a]-PILLAR_POS[anchor])-Math.abs(PILLAR_POS[b]-PILLAR_POS[anchor]) || PILLAR_POS[a]-PILLAR_POS[b])[0];
        if(role==='geju_xiang' && gejuDetail.main_xiang_stem && rec.stem===gejuDetail.main_xiang_stem && gejuDetail.xiang_adjacent_to_ge!=null){
          if(!gejuDetail.xiang_adjacent_to_ge){
            const firstP=cand[0]||nearest;
            const d=Math.abs(PILLAR_POS[anchor]-PILLAR_POS[firstP]);
            return {basis:'visible', pillar:firstP, anchor, adjacentPillar:null, adjacent:false,
              note:d<=1?'主相神沿用格局详情贴邻结论（未计贴近）':null, anchor_kind:'ge_stem', anchor_role:null, anchor_stem:null};
          }
          return {basis:'visible', pillar:nearest, anchor, adjacentPillar:nearest, adjacent:true, note:null, anchor_kind:'ge_stem', anchor_role:null, anchor_stem:null};
        }
        if(role==='geju_xiang' && anchor==='month' && gejuDetail.ge_visible===false){
          const hit=cand.includes('month')?'month':null;
          const shown=hit||nearest;
          const d=Math.abs(PILLAR_POS[anchor]-PILLAR_POS[shown]);
          return {basis:'visible', pillar:shown, anchor, adjacentPillar:hit, adjacent:!!hit,
            note:!hit&&d<=1?'格神藏月令，仅月干相神算贴邻':null, anchor_kind:'ge_stem', anchor_role:null, anchor_stem:null};
        }
        let best=null, bestDist=99;
        for(const p of cand){
          const d=Math.abs(PILLAR_POS[anchor]-PILLAR_POS[p]);
          if(d<=1 && d<bestDist){ best=p; bestDist=d; }
        }
        return {basis:'visible', pillar:best||nearest, anchor, adjacentPillar:best, adjacent:!!best, note:null, anchor_kind:'ge_stem', anchor_role:null, anchor_stem:null};
      }
      const sameEvs=(rec.root_evidence||[]).filter(e=>e.same_polarity===true);
      const rootCore=coreRootEvidence(sameEvs);
      const candPillar=(rootCore&&PILLAR_POS[rootCore.pillar]!=null)?rootCore.pillar:null;
      if(personalAnchor){
        const hasDayRoot=!!(dayRootAnchor&&PILLAR_POS[dayRootAnchor.pillar]!=null);
        const anchor=hasDayRoot?dayRootAnchor.pillar:'day';
        const anchor_kind=hasDayRoot?'day_root':'day_branch_fallback';
        const anchor_role=hasDayRoot?'日主核心根':'日主无根·日支兜底';
        const anchor_stem=hasDayRoot?`${dayRootAnchor.hidden_stem}·${dayRootAnchor.branch}`:chart.day.zhi;
        if(!candPillar) return {basis:'root', pillar:null, anchor, adjacentPillar:null, adjacent:false,
          note:hasDayRoot?null:'日主无根，以日支距离兜底', anchor_kind, anchor_role, anchor_stem};
        const d=Math.abs(PILLAR_POS[anchor]-PILLAR_POS[candPillar]);
        const adjacent=d<=1;
        return {basis:'root', pillar:candPillar, anchor, adjacentPillar:adjacent?candPillar:null, adjacent,
          note:hasDayRoot?null:'日主无根，以日支距离兜底', anchor_kind, anchor_role, anchor_stem};
      }
      const anchor=geRootPillar;
      const geAnchorRole=geRootAnchor?'格神同阴阳核心根':'格神根未定';
      const geAnchorStem=geRootAnchor?`${geRootAnchor.hidden_stem}·${geRootAnchor.branch}`:null;
      if(!anchor||!candPillar) return {basis:'root', pillar:candPillar, anchor, adjacentPillar:null, adjacent:false, note:null, anchor_kind:'ge_root', anchor_role:geAnchorRole, anchor_stem:geAnchorStem};
      const d=Math.abs(PILLAR_POS[anchor]-PILLAR_POS[candPillar]);
      const adjacent=d<=1;
      return {basis:'root', pillar:candPillar, anchor, adjacentPillar:adjacent?candPillar:null, adjacent, note:null, anchor_kind:'ge_root', anchor_role:geAnchorRole, anchor_stem:geAnchorStem};
    };
    // 基础根气档位与同档微调：异阴阳偏根已在根气证据里×0.80，不再另乘阴阳系数（避免重复折减）；
    // 同一档内直接使用已折减的根气值做微调，避免同档强根被抹成同一基础分（如丙丁同见午寅）。
    const rootBandInfo=rec=>{
      const root=Number(rec.root)||0;
      if(rec.visible){
        if(root>=0.60) return {base:7,threshold:0.60};
        if(root>=0.40) return {base:5.5,threshold:0.40};
        if(root>=0.30) return {base:4.5,threshold:0.30};
        if(root>0) return {base:3.0,threshold:0};
        return {base:1.5,threshold:null};
      }
      if(root>=0.60) return {base:5.0,threshold:0.60};
      if(root>=0.40) return {base:3.8,threshold:0.40};
      if(root>=0.30) return {base:2.8,threshold:0.30};
      if(root>0) return {base:1.5,threshold:0};
      return {base:0,threshold:null};
    };
    const rootBandScore=rec=>rootBandInfo(rec).base;
    const rootStrengthBonus=rec=>{
      const info=rootBandInfo(rec);
      if(info.threshold==null) return 0;
      const root=Math.min(1,Math.max(0,Number(rec.root)||0));
      return Math.max(0,root-info.threshold);
    };
    const rootBaseScore=rec=>round(rootBandScore(rec)+rootStrengthBonus(rec),2);
    const qualityScore=(rec, role, damage, luckC, adjacent)=>{
      if(rec.absent) return 0;
      const dimCount=(rec.qualified_support||rec.direction_support||[]).length;
      const base=rootBaseScore(rec);
      let score=base + (dimCount>=2?1:dimCount===1?0.5:0) + (adjacent?1:0);
      if(damage.damage_level==='strong') score-=1.5;
      else if(damage.damage_level==='moderate') score-=1;
      else if(damage.damage_level==='light') score-=0.5;
      if(luckC.positive) score+=1*(luckC.age_weight??1);
      else if(luckC.status==='natal_root_luck_absent') score-=0.5;
      return clamp(round(score,2),0,10);
    };
    const enrich=(rec, role)=>{
      const damage=damageForRecord(rec, role);
      const luckC=luckCoupling(rec);
      const pos=positionForRecord(rec, role);
      const adjacentPillar=pos.adjacentPillar;
      const adjacent=!!adjacentPillar;
      return Object.assign({}, rec, {
        role, position_basis:pos.basis, position_pillar:pos.pillar, position_anchor_pillar:pos.anchor, position_note:pos.note||null,
        position_anchor_kind:pos.anchor_kind||null, position_anchor_role:pos.anchor_role||null, position_anchor_stem:pos.anchor_stem||null,
        adjacent_to_anchor:adjacent, adjacent_pillar:adjacentPillar,
        root_strength_bonus:round(rootStrengthBonus(rec),4),
        damage, luck_coupling:luckC, quality_score:qualityScore(rec,role,damage,luckC,adjacent)
      });
    };

    const xiangEval=(peihe.detail&&peihe.detail.xiang_eval)||[];
    const geju_xiang=xiangEval.map(x=>enrich(elementRecord(STEM_EL[x.stem],{preferred_stem:x.stem,skip_day_pillar:true,legacy_ref:{legacy_score:x.score,mode:x.mode}}),'geju_xiang'));

    const tiaohou_records=[];
    if(tiaohou.primary && tiaohou.primary!=='—'){
      const rec=elementRecord(STEM_EL[tiaohou.primary],{preferred_stem:tiaohou.primary,legacy_ref:{legacy_score:tiaohou.score,row:tiaohou.row,restriction:tiaohou.restriction,rescue_state:tiaohou.rescue_state}});
      tiaohou_records.push(enrich(rec,'tiaohou'));
    }
    if(tiaohou.secondary){
      const rec=elementRecord(STEM_EL[tiaohou.secondary],{preferred_stem:tiaohou.secondary,legacy_ref:{legacy_score:tiaohou.score,row:'secondary'}});
      tiaohou_records.push(enrich(rec,'tiaohou'));
    }

    const fuyi_els=heu.fuyi_favored||(dims.fuyi||[]);
    const fuyi=fuyi_els.flatMap((el,i)=>elementRecords(el,{skip_day_pillar:true,legacy_ref:{fuyi_rank:i+1,selected_in_fusion:(dm.support_els||[]).includes(el)}}).map(rec=>enrich(rec,'fuyi')));

    const intersect=(...arr)=>[...new Set(arr.flat())].filter(x=>arr.every(a=>a.includes(x)));
    const aligned_elements=intersect(dims.geju,dims.tiaohou,dims.fuyi);
    const two_way={
      geju_tiaohou:intersect(dims.geju,dims.tiaohou),
      geju_fuyi:intersect(dims.geju,dims.fuyi),
      tiaohou_fuyi:intersect(dims.tiaohou,dims.fuyi)
    };
    const allRecords=[...geju_xiang,...tiaohou_records,...fuyi];
    const bestScore=arr=>arr.reduce((m,x)=>Math.max(m,x.quality_score),0);
    const luckSignalRecords=allRecords.filter(r=>!['no_luck_signal','unknown','absent'].includes(r.luck_coupling.status));
    const luckPositiveRatio=luckSignalRecords.length?luckSignalRecords.filter(r=>r.luck_coupling.positive).length/luckSignalRecords.length:0;
    const consistency_score=aligned_elements.length/3;
    const shadow_score=round(clamp(
      0.30*bestScore(geju_xiang)/10 + 0.20*bestScore(tiaohou_records)/10 + 0.20*bestScore(fuyi)/10 +
      0.20*consistency_score + 0.10*luckPositiveRatio, 0,1)*100,1);

    const redundancy={
      state_reused_in:['4.1 格局成败状态分','4.2 F 状态分','4.2 D 完整度','4.3 aBase 状态闸门'],
      ge_root_reused_in:['4.2 P 格神力量','4.3 a 格局用字根气'],
      xiang_ji_reused_in:['4.1 状态推导','4.2 B 相神','4.2 C 忌神'],
      legacy:{
        state:geju.resolved_state||null,
        A:peihe.A??null, B:peihe.B??null, C:peihe.C??null, D:peihe.D??null,
        dm_a:dm.a??null, dm_b:dm.b??null, dm_has_support:!!dm.has_support,
        tiaohou_score:tiaohou.score??null
      },
      flags:[
        {code:'state_duplicate', severity:'high', evidence:`格局状态「${geju.resolved_state||'待定'}」同时影响 4.1 状态分、4.2 F=${peihe.A_F??'—'}、4.2 D=${peihe.D??'—'}、4.3 aBase=${dm.a_base??'—'}。`},
        {code:'ge_root_duplicate', severity:'medium', evidence:'格神/格局用字根气同时进入 4.2 P 与 4.3 a，需要在重构时只保留一处主记账。'},
        {code:'xiang_ji_duplicate', severity:'medium', evidence:'相神与忌神先参与 4.1 状态推导，又在 4.2 B/C 计分；影子层用于拆分贡献，不直接放大权重。'}
      ]
    };
    const ownership={
      '4.1':'结构门槛：判定成格无破/成中有败/败中有救·救应有效/败中有救·救应部分/真破格与否决，不做连续质量加分。',
      '4.2':'结构配合：评格神、相神、忌神的透藏、根气、位置、受损；不再用状态衍生 F/D 重复加分。',
      '4.3':'日主平衡：只评日主根气与纯扶抑喜用支持，不再重复评价格神根气。',
      '4.4':'调候独立：首用/次用的透藏、根气、救应及与格局方向的冲突。',
      '5.2':'岁运引动：判断大运是否透干、扶根、引动病药；大运虚浮不替代原局力量。'
    };
    // R12 相神主次排序：仅取当前有效支持（qualified_support 含 geju）的格局相神候选，按诊断质量分组排序；
    // 同五行取组内最高质量，同分按五行固定顺序；外格沿用顺势用神/喜神顺序，不参与正格相神质量重排。
    // 第一为主相神，第二为次相神，其余仅列备选；与经典「格局结构位主壬」解耦，专供 R12 展示与说明使用。
    const geju_quality_rank=(()=>{
      if(gejuDetail.special_ge) return [];
      const eligible=geju_xiang.filter(x=>((x.qualified_support||x.direction_support||[]).includes('geju')));
      const byEl={};
      eligible.forEach(x=>{ (byEl[x.element]=byEl[x.element]||[]).push(x); });
      return Object.keys(byEl).map(el=>{
        const arr=byEl[el].slice().sort((a,b)=>(b.quality_score-a.quality_score)||(ELEMENTS.indexOf(a.element)-ELEMENTS.indexOf(b.element)));
        return {wuxing:el, quality_score:round(Math.max(...arr.map(x=>x.quality_score||0)),2),
          stems:arr.map(x=>x.stem), records:arr, best_stem:arr[0].stem, best_ten_god:arr[0].ten_god,
          best_visible:!!arr[0].visible, visible_any:arr.some(x=>x.visible), hidden_any:arr.some(x=>x.hidden)};
      }).sort((a,b)=>(b.quality_score-a.quality_score)||(ELEMENTS.indexOf(a.wuxing)-ELEMENTS.indexOf(b.wuxing)));
    })();
    return {
      version:'yonghen-shadow-v1', used_in_total:false,
      anchor:{pillar:anchorPillar||null, role:gejuDetail.ge_pillar_role||null, stem:gejuDetail.ge_shen||null},
      ge_root_anchor:geRootAnchor,
      day_root_anchor:dayRootAnchor,
      geju_quality_rank,
      consistency_score:round(consistency_score,3), aligned_elements, two_way,
      direction_conflicts:rows.filter(r=>r.against_fuyi).map(r=>({element:r.wuxing, support:r.support, roles:r.roles})),
      geju_xiang, tiaohou_records, fuyi,
      redundancy, ownership,
      luck_positive_ratio:round(luckPositiveRatio,3),
      shadow_score,
      note:'R12 影子诊断：相神/调候/扶抑的透藏、根气、方向一致与岁运耦合只作离线复核；正式总分仍走 legacy 4.1/4.2/4.3/4.4。'
    };
  }
  function buildR12Track(opts){
    const { diagnosis, legacyCore, peihe, dm, suppScore, luck, veto, zeri, shensha, flowBonus, unknownParts } = opts;
    const bestQuality = arr => (arr || []).reduce((m, x) => Math.max(m, Number(x.quality_score) || 0), 0);
    const bestXiang = bestQuality(diagnosis.geju_xiang);
    const bestTiaohou = bestQuality(diagnosis.tiaohou_records);
    const bestFuyiDiagnosis = bestQuality(diagnosis.fuyi);

    // R12 重构：格局核心 A、忌神 C、完整度 D、格局适配 a 全部并入「格局成败」；
    // 相神 / 扶抑 / 调候三组协同各自独立成 10 分。扶抑协同在候选诊断质量上并入日主承载 b。
    const peiheDetail = peihe && peihe.detail ? peihe.detail : {};
    const rawScores = peiheDetail.raw_scores || {};
    const rawPick = (key, fallback) => Number(rawScores[key] != null ? rawScores[key] : (fallback != null ? fallback : 0)) || 0;
    const rawA = rawPick('A', peihe && peihe.A != null ? peihe.A : peiheDetail.A_raw);
    const rawC = rawPick('C', peihe && peihe.C != null ? peihe.C : peiheDetail.C_raw);
    const rawD = rawPick('D', peihe && peihe.D != null ? peihe.D : peiheDetail.D_raw);
    const rawFitA = Number(dm && dm.a != null ? dm.a : 0) || 0;
    const stateScore = legacyCore['4.1'];
    const structureMissing = stateScore == null || !peihe || peihe.score == null || dm.a == null;
    const structureBreakdown = {
      state: stateScore == null ? null : round(stateScore / 20 * 10, 2),
      core: round(rawA / 4 * 3, 2),
      ji: round(rawC / 2 * 2, 2),
      completeness: round(rawD / 2 * 2, 2),
      fit: round(rawFitA / 8 * 3, 2),
      raw: { state: stateScore, A: rawA, C: rawC, D: rawD, fit_a: rawFitA }
    };
    const structureScore = structureMissing ? null : clamp(round(
      (structureBreakdown.state ?? 0) + structureBreakdown.core + structureBreakdown.ji +
      structureBreakdown.completeness + structureBreakdown.fit, 2), 0, 20);

    const dayB = Number(dm && dm.b != null ? dm.b : 0) || 0;
    const fuyiAdapt = dayB / 4 * 10;
    const bestFuyi = clamp(round(0.7 * bestFuyiDiagnosis + 0.3 * fuyiAdapt, 2), 0, 10);

    // R12 分项映射：4.1 为并入后的格局成败；4.2/4.3/4.4 为三组 0–10 协同分。
    const parts = {
      '4.1': structureScore,
      '4.2': clamp(round(bestXiang, 2), 0, 10),
      '4.3': bestFuyi,
      '4.4': clamp(round(bestTiaohou, 2), 0, 10)
    };
    const coreTotal = Object.values(parts).reduce((s, v) => s + (v == null ? 0 : v), 0);
    const luckScore = luck && luck.score != null ? luck.score : 0;
    const r12MissingHigh = { '4.1': 20, '4.2': 10, '4.3': 10, '4.4': 10, '6.1': 6, '6.2': 8, '6.3': 4 };
    let rawLow = clamp(coreTotal + suppScore + luckScore, 0, 100);
    let rawHigh = clamp(coreTotal + suppScore + (luck && luck.score != null ? luck.score : 25), 0, 100);
    (unknownParts || []).forEach(k => { if (r12MissingHigh[k]) rawHigh += r12MissingHigh[k]; });
    rawHigh = clamp(rawHigh, 0, 100);
    let postLow, postHigh;
    if (veto.overall === 'unknown') { postLow = Math.min(rawLow, 45); postHigh = Math.min(rawHigh, 100); }
    else { postLow = Math.min(rawLow, veto.cap); postHigh = Math.min(rawHigh, veto.cap); }
    const mingjuLow = clamp(postLow + flowBonus, 0, 100);
    const mingjuHigh = clamp(postHigh + flowBonus, 0, 100);
    const comprehensiveLow = clamp(postLow + zeri.zeri_total + shensha.score + flowBonus, 0, 100);
    const comprehensiveHigh = clamp(postHigh + zeri.zeri_total + shensha.score + flowBonus, 0, 100);
    const natalLow = clamp(postLow + shensha.score + flowBonus, 0, 100);
    const natalHigh = clamp(postHigh + shensha.score + flowBonus, 0, 100);
    return {
      enabled: R12_FLAGS.dual_track,
      used_in_total: !!R12_FLAGS.apply_to_total,
      source: 'yonghen_diagnosis',
      parts,
      core_total: round(coreTotal, 2),
      structure: structureBreakdown,
      synergy: {
        xiang: round(bestXiang, 2),
        fuyi: bestFuyi,
        fuyi_diagnosis: round(bestFuyiDiagnosis, 2),
        tiaohou: round(bestTiaohou, 2),
        daymaster_carry: dayB
      },
      best: { xiang: round(bestXiang, 2), tiaohou: round(bestTiaohou, 2), fuyi: bestFuyi, fuyi_diagnosis: round(bestFuyiDiagnosis, 2) },
      consistency_score: diagnosis.consistency_score,
      aligned_count: (diagnosis.aligned_elements || []).length,
      luck_positive_ratio: diagnosis.luck_positive_ratio,
      raw_low: round(rawLow, 2), raw_high: round(rawHigh, 2),
      post_low: round(postLow, 2), post_high: round(postHigh, 2),
      mingju_low: round(mingjuLow, 2), mingju_high: round(mingjuHigh, 2),
      comprehensive_low: round(comprehensiveLow, 2), comprehensive_high: round(comprehensiveHigh, 2),
      natal_low: round(natalLow, 2), natal_high: round(natalHigh, 2),
      note: 'R12 重构候选：格局核心/忌神/完整度/格局适配并入格局成败；相神、扶抑、调候协同各 10 分；默认 used_in_total=false，正式总分仍走 legacy。natal_low/high 为八字单盘展示口径，不含择日 B1–B7。'
    };
  }
  // ---------- 4.5 流通图 ----------
  function validEdge(a,b,policy){
    const reasons=[];
    if(a.node_id===b.node_id) return {ok:false, reasons:['self_loop']};
    if(NEXT_EL[a.element] !== b.element) return {ok:false, reasons:['element_mismatch']};
    if(a.pillar===b.pillar){
      if(policy==='forbid') return {ok:false, reasons:['same_pillar_forbidden']};
      if(policy==='evidence_only') return {ok:false, reasons:['same_pillar_evidence_only']};
    }
    const sourceOk = a.root_level>=0.6 || a.month_exposed;
    if(!sourceOk) reasons.push('source_unrooted');
    const targetOk = b.root_level>=0.3 || b.is_month_branch_main;
    if(!targetOk) reasons.push('target_no_qi');
    return {ok:reasons.length===0, reasons};
  }
  function allSimplePaths(adj, start, target, minEdges, maxEdges, maxPaths=5000){
    const paths=[]; const nodes = Object.keys(adj);
    function dfs(cur, path){
      if(paths.length>=maxPaths) return;
      if(path.length-1>=minEdges && cur===target){ paths.push(path.slice()); return; }
      if(path.length-1>=maxEdges) return;
      for(const nxt of adj[cur]||[]){
        if(path.includes(nxt)) continue;
        dfs(nxt, path.concat(nxt));
      }
    }
    dfs(start,[start]); return paths;
  }
  function canonicalCycle(cycle){
    let mi=0; for(let i=1;i<cycle.length;i++) if(cycle[i]<cycle[mi]) mi=i;
    return cycle.slice(mi).concat(cycle.slice(0,mi)).join('>');
  }
  function findCycles(adj, byId){
    const cycles=new Set();
    Object.keys(adj).forEach(start => {
      function dfs(cur, path){
        if(path.length > 5) return;
        for(const nxt of adj[cur]||[]){
          if(nxt===start && path.length===5){
            const els = path.map(x=>byId[x].element);
            if(new Set(els).size===5) cycles.add(canonicalCycle(path));
          } else if(!path.includes(nxt) && path.length<5) dfs(nxt, path.concat(nxt));
        }
      }
      dfs(start,[start]);
    });
    return [...cycles].sort();
  }
  function evaluateFlow(chart, rootOf, excludedNodeIds, policy='allow'){
    const excl = excludedNodeIds || new Set();
    const monthMain = BRANCH_MAIN_QI[chart.month.zhi];
    let nodes=[];
    PILLARS.forEach(p => {
      const gan=chart[p].gan, zhi=chart[p].zhi;
      const stemId=`${p}.stem.${gan}`, branchId=`${p}.branch_main.${zhi}`;
      const stemEl=STEM_EL[gan], branchEl=BRANCH_EL[zhi];
      [[stemId,'stem',stemEl,gan===monthMain],[branchId,'branch_main',branchEl,false]].forEach(([nid,kind,el,monthExposed]) => {
        if(excl.has(nid)) return;
        nodes.push({node_id:nid, pillar:p, kind, element:el, month_exposed:monthExposed, root_level:rootOf(el).root_level, is_month_branch_main:kind==='branch_main'&&p==='month'});
      });
    });
    const byId={}; nodes.forEach(n=>byId[n.node_id]=n);
    nodes.forEach(n => {
      const ctrlEl = CONTROLLED_BY[n.element];
      n.controlled_by_strong = nodes.some(o => o.node_id!==n.node_id && o.element===ctrlEl && o.root_level>=0.6);
    });
    const g0={}; nodes.forEach(n=>g0[n.node_id]=[]);
    const evidenceOnly=[];
    nodes.forEach(a => nodes.forEach(b => {
      const v=validEdge(a,b,policy);
      if(a.pillar===b.pillar && NEXT_EL[a.element]===b.element && policy==='evidence_only') evidenceOnly.push({from:a.node_id,to:b.node_id,reasons:v.reasons});
      if(!v.ok) return;
      g0[a.node_id].push(b.node_id);
    }));
    Object.keys(g0).forEach(k=>g0[k]=uniq(g0[k]).sort());
    // chains 3-4 edges, distinct elements
    let chains=[];
    Object.keys(g0).forEach(s => Object.keys(g0).forEach(t => {
      if(s===t) return;
      allSimplePaths(g0,s,t,3,4).forEach(p => { if(new Set(p.map(x=>byId[x].element)).size===p.length) chains.push(p); });
    }));
    // dedupe chains
    const chainMap=new Map(); chains.forEach(p=>chainMap.set(p.join('>'),p)); chains=[...chainMap.values()].sort((a,b)=>a.length-b.length || a.join('>').localeCompare(b.join('>')));
    const cycles=findCycles(g0, byId);
    let flowState = cycles.length ? 'valid_cycle' : (chains.length ? 'valid_chain' : 'no_flow');
    const flowType = {valid_cycle:'cycle', valid_chain:'chain', no_flow:'none'}[flowState];
    const flowEdges=[]; Object.keys(g0).forEach(u=>g0[u].forEach(v=>flowEdges.push([u,v]))); flowEdges.sort((a,b)=>a.join('>').localeCompare(b.join('>')));
    const result = {
      flow_state:flowState, flow_type:flowType, flow_path_count:chains.length, flow_cycle_count:cycles.length,
      flow_node_count:new Set([...chains.flat(), ...cycles.flatMap(c=>c.split('>'))]).size,
      flow_edges:flowEdges, same_pillar_edge_policy:policy,
      same_pillar_edge_used:flowEdges.filter(([u,v])=>byId[u].pillar===byId[v].pillar),
      same_pillar_edge_evidence:policy==='evidence_only'?evidenceOnly:[],
      blockage_state:'not_applicable', rescue_state:'not_applicable', blocked_edges:[], weakened_edges:[], rescue_by_blocked_edge:[],
      score: flowState==='no_flow' ? 0 : null,
      nodes: nodes.map(n=>({node_id:n.node_id,pillar:n.pillar,kind:n.kind,element:n.element,root_level:n.root_level,month_exposed:n.month_exposed,controlled_by_strong:n.controlled_by_strong}))
    };
    if(flowState==='no_flow'){ result.blockage_state='not_applicable'; result.rescue_state='not_applicable'; result.score=0; return result; }
    const baselinePaths = chains.map(p=>p.slice()).concat(cycles.map(c=>c.split('>').concat([c.split('>')[0]])));
    // 逐条路径判断“路径之外的第三方”强克/弱克：同一条流通链内部不同五行之间的正常克不应把自己的链判死
    const blocked=new Set(), weakened=new Set();
    const pathInfo = baselinePaths.map(p => {
      const pset = new Set(p);
      let status='intact'; const bl=[], wk=[];
      for(let i=0;i<p.length-1;i++){
        const u=p[i], v=p[i+1]; const target=byId[v]; const ctrlEl=CONTROLLED_BY[target.element];
        const attackers = nodes.filter(n => n.node_id!==u && n.node_id!==v && !pset.has(n.node_id) && n.element===ctrlEl);
        if(attackers.some(n=>n.root_level>=0.6)){
          status='blocked'; bl.push([u,v]); blocked.add(u+'>'+v);
        } else if(attackers.length){
          if(status!=='blocked') status='weakened';
          wk.push([u,v]); weakened.add(u+'>'+v);
        }
      }
      return {path:p, status, blocked:bl, weakened:wk};
    });
    const nIntact = pathInfo.filter(x=>x.status==='intact').length;
    const nWeakOnly = pathInfo.filter(x=>x.status==='weakened').length;
    const nBlockedPaths = pathInfo.filter(x=>x.status==='blocked').length;
    let blockage;
    if(nIntact===pathInfo.length) blockage='none';
    else if(nIntact>0) blockage='mild';
    else if(nWeakOnly>0) blockage='moderate';
    else blockage='severe';
    // 路径里出现强克且仍有完好路径：完好路径即有效替代；没有完好路径但仍有未被强克的削弱路径：削弱路径继续承接
    let rescueState='not_applicable';
    if(blockage==='mild') rescueState='effective';
    else if(blockage==='moderate') rescueState='effective';
    else if(blockage==='severe') rescueState='none';
    const pRemaining = nIntact + nWeakOnly;
    const intactExists = nIntact>0;
    let score;
    if(blockage==='none') score=6;
    else if(blockage==='mild') score=4;
    else if(blockage==='moderate') score=2;
    else score=0;
    result.blockage_state=blockage; result.rescue_state=rescueState;
    result.blocked_edges=[...blocked].sort().map(x=>x.split('>'));
    result.weakened_edges=[...weakened].filter(x=>!blocked.has(x)).sort().map(x=>x.split('>'));
    result.rescue_by_blocked_edge=[...blocked].sort().map(ek=>{ const [a,b]=ek.split('>'); return {blocked_edge:[a,b], state: rescueState==='effective'?'alternative_path':'none'}; });
    result.remaining_paths_count=pRemaining; result.intact_path_exists=intactExists;
    result.path_status_counts={intact:nIntact, weakened:nWeakOnly, blocked:nBlockedPaths};
    // 逐条列出相生链/完整循环的节点顺序、五行、完好/削弱/阻断状态及对应边，供界面展开说明
    result.flow_paths = pathInfo.map((pi, idx) => {
      const ids = pi.path;
      const isCycle = ids.length>=2 && ids[0]===ids[ids.length-1];
      const nodeOf = id => { const n=byId[id]; return {node_id:id, pillar:n.pillar, kind:n.kind, element:n.element, char:(n.kind==='stem'?chart[n.pillar].gan:chart[n.pillar].zhi)}; };
      return {index:idx+1, kind:isCycle?'cycle':'chain', is_cycle:isCycle, node_ids:ids,
        nodes:ids.map(nodeOf),
        edges:ids.slice(1).map((v,i)=>({from:ids[i], to:v})),
        status:pi.status, blocked_edges:pi.blocked.map(([u,v])=>({from:u,to:v})), weakened_edges:pi.weakened.map(([u,v])=>({from:u,to:v}))};
    });
    result.score=score;
    return result;
  }

  // ---------- 事件层 ----------
  function deriveSeverity(damage, rescue){
    if(damage==='none') return 'mild';
    if(damage==='unknown' || rescue==='unknown') return 'unknown';
    if(rescue==='effective') return 'mitigated';
    if(damage==='complete') return rescue==='none' ? 'severe' : 'moderate';
    return 'moderate';
  }
  function makeEvent(o){
    const sev=o.effective_severity || deriveSeverity(o.functional_damage, o.rescue_state);
    const resolved=o.resolved===true || (o.rescue_state==='effective' && o.functional_damage!=='none');
    return Object.assign({}, o, {effective_severity:sev, resolved});
  }
  function buildEventsJS(chart, favored, energyCtx){
    const events=[]; const pres=elementPresence(chart); const els=new Set(Object.values(pres.vis));
    const rootOf=energyCtx.rootOf;
    const evDayGan=chart.day.gan;
    const oStems=[chart.year.gan,chart.month.gan,chart.hour.gan];
    const tenOf=s=>tenGod(evDayGan,s);
    const rootLv=s=>rootOf(STEM_EL[s],s).root_level;
    const strongStems=tgs=>oStems.filter(s=>tgs.includes(tenOf(s)) && rootLv(s)>0);
    const weakStems=tgs=>oStems.filter(s=>tgs.includes(tenOf(s)));
    PILLARS.forEach(p=>pres.hid[p].forEach(x=>els.add(x[2])));
    // 六冲通关五行须见于冲支之外：任意天干，或未被相冲的其余地支之藏干；
    // 相冲两支自身藏干（如申中壬、亥中甲）不能给自己的冲作通关救应。
    const availableForClash = (pa,pb,el) =>
      PILLARS.some(p=>pres.vis[p]===el) ||
      PILLARS.some(p=>p!==pa && p!==pb && pres.hid[p].some(x=>x[2]===el));
    function bridgeEl(a,b){ return bridgeWxEl(a,b); }
    const zhis=[chart.year.zhi,chart.month.zhi,chart.day.zhi,chart.hour.zhi];
    const zset=new Set(zhis);
    // 四正全冲（子午卯酉全）：两组相冲互为对峙；若两组均有通关救应（balanced），属「冲而成格」的对峙结构，不作双重冲损格计；无通关救应仍按冲损格论。
    const siZheng=SIZHENG.every(z=>zset.has(z));
    const isSiZhengPair=(a,b)=>SIZHENG_PAIRS.some(([x,y])=>(x===a&&y===b)||(x===b&&y===a));
    // 六冲（寅申、丑未兼相刑，标注但只计一次；若已在三刑全组内则只标六冲）
    clashedPairs(chart).forEach(([pa,pb],i) => {
      const za=chart[pa].zhi, zb=chart[pb].zhi, ela=BRANCH_EL[za], elb=BRANCH_EL[zb];
      const targetP = [pa,pb].includes('day') ? 'day' : ([pa,pb].includes('month') ? 'month' : pa);
      const targetEl = BRANCH_EL[chart[targetP].zhi];
      const damage = (favored.includes(targetEl) || targetP==='day') ? 'complete' : 'partial';
      const br = bridgeEl(ela,elb); const rescue = br && availableForClash(pa,pb,br) ? 'effective' : 'none';
      const inFull = SAN_XING.some(group=>group.includes(za)&&group.includes(zb)&&group.every(z=>zset.has(z)));
      const both = XING_CHONG.has(za+zb) && !inFull;
      const siZhengPair=siZheng && isSiZhengPair(za,zb);
      // 四正对峙且有通关：冲而成格，损伤降级为「无实质损伤」，救应记有效；不再按独立重冲重复扣分
      const balancedSiZheng=siZhengPair && rescue==='effective';
      const effDamage=balancedSiZheng?'none':damage;
      const effRescue=balancedSiZheng?'effective':rescue;
      const canonicalClash=[za,zb].sort().join(':');
      events.push(makeEvent({event_id:`clash:${pa}:${pb}`, causal_event_id:`clash:${canonicalClash}`, causal_chain_id:`clash:${canonicalClash}`, target_object:`${targetP}_branch`, relation_type:both?'六冲兼相刑':'六冲', functional_damage:effDamage, rescue_state:effRescue, effective_severity:balancedSiZheng?'mitigated':undefined, resolved:balancedSiZheng, score_owner:'6.2', evidence:[{pillars:[pa,pb],branches:[za,zb],bridge:br,both,si_zheng:siZhengPair,balanced:balancedSiZheng}], rule_id:'EV-CLASH-01', rule_version:'v3.1', direction:'negative', independent_effect:false}));
    });
    // 三刑（全组：寅巳申 / 丑戌未）
    const XING_NAMES={'寅-巳-申':'无恩之刑','丑-戌-未':'恃势之刑'};
    SAN_XING.forEach(group => {
      if(group.every(z=>zset.has(z))){
        const key=[...group].sort().join('-');
        const ps=PILLARS.filter(p=>group.includes(chart[p].zhi));
        events.push(makeEvent({event_id:`xing:${key}`, causal_event_id:`xing:${key}`, causal_chain_id:`xing:${key}`, target_object:'branch_relations', relation_type:'三刑', functional_damage:'partial', rescue_state:'none', score_owner:'6.2', evidence:[{branches:[...group].sort(),pillars:ps,xing_name:XING_NAMES[key]||''}], rule_id:'EV-XING-01', rule_version:'v3.1', direction:'negative', independent_effect:false}));
      }
    });
    // 相刑（双刑）与六害：同一地支组合只记一次；全组三刑已覆盖的组合不再重复；寅申/丑未已在六冲中合并计一次
    const inFullXing=(a,b)=>SAN_XING.some(group=>group.includes(a)&&group.includes(b)&&group.every(z=>zset.has(z)));
    const pairSeen=new Set();
    for(let i=0;i<PILLARS.length;i++) for(let j=i+1;j<PILLARS.length;j++){
      const pa=PILLARS[i], pb=PILLARS[j], za=chart[pa].zhi, zb=chart[pb].zhi;
      const key=[za,zb].sort().join('');
      if(pairSeen.has(key)) continue;
      if(CLASH.has(za+zb)) continue; // 六冲已在上面计过（含寅申、丑未兼刑）
      const isXing=XING_PAIR.some(([a,b])=>key===[a,b].sort().join(''));
      const isHai=LIU_HAI.some(([a,b])=>key===[a,b].sort().join(''));
      if(!isXing && !isHai) continue;
      if(inFullXing(za,zb)) continue; // 三刑全组已计，不重复扣
      pairSeen.add(key);
      const rel = isXing && isHai ? '相刑兼六害' : (isXing ? '相刑' : '六害');
      const xname = key==='卯子' ? '无礼之刑' : '';
      const rid = isXing ? 'EV-XING2-01' : 'EV-HAI-01';
      events.push(makeEvent({event_id:`${isXing?'xing2':'hai'}:${key}`, causal_event_id:`${isXing?'xing2':'hai'}:${key}`, causal_chain_id:`${isXing?'xing2':'hai'}:${key}`, target_object:'branch_relations', relation_type:rel, functional_damage:'partial', rescue_state:'none', score_owner:'6.2', evidence:[{pillars:[pa,pb],branches:[za,zb],xing_name:xname}], rule_id:rid, rule_version:'v3.1', direction:'negative', independent_effect:false}));
    }
    // 自刑：辰辰、午午、酉酉、亥亥（同支出现≥2次，按支种只计一次）
    SELF_XING.forEach(b=>{
      const cnt=zhis.filter(z=>z===b).length;
      if(cnt>=2){
        const key=`self:${b}`;
        events.push(makeEvent({event_id:key, causal_event_id:key, causal_chain_id:key, target_object:'branch_relations', relation_type:'自刑', functional_damage:'partial', rescue_state:'none', score_owner:'6.2', evidence:[{branches:[b,b],pillars:PILLARS.filter(p=>chart[p].zhi===b)}], rule_id:'EV-SELFXING-01', rule_version:'v3.1', direction:'negative', independent_effect:false}));
      }
    });
    // 天干五合（展示）
    const stemHe=[['甲','己'],['乙','庚'],['丙','辛'],['丁','壬'],['戊','癸']];
    const stems=PILLARS.map(p=>chart[p].gan);
    stemHe.forEach(([a,b]) => {
      if(stems.includes(a) && stems.includes(b)){
        const key=`he:${a}:${b}`;
        events.push(makeEvent({event_id:key, causal_event_id:key, causal_chain_id:key, target_object:'stem_relations', relation_type:'天干逢合', functional_damage:'partial', rescue_state:'none', score_owner:'display_only', evidence:[{stems,pair:[a,b]}], rule_id:'EV-HE-01', rule_version:'v3.1', direction:'negative', independent_effect:false}));
      }
    });
    // 天干关键结构：伤官见官、枭印夺食、比劫夺财、财党七杀、官杀混杂、财来坏印（正印）
    // 日主不参与敌对结构：日干是日主自身，不能把自身视为比肩，故凡含日干的配对（月-日、日-时、年-日）均排除；
    // 严重度按剩余外三干（年/月/时）所在柱位距离：相邻（年-月）= 严重；相隔1柱（月-时）= 中等；相隔2柱（年-时）= 轻微
    const dayGan0=chart.day.gan;
    const stemTen=PILLARS.map(p=>tenGod(dayGan0, chart[p].gan));
    for(let i=0;i<PILLARS.length;i++) for(let j=i+1;j<PILLARS.length;j++){
      const pa=PILLARS[i], pb=PILLARS[j];
      if(pa==='day'||pb==='day') continue; // 日主不参与
      const t1=stemTen[i], t2=stemTen[j];
      const rel=matchStemStructure(t1,t2);
      if(!rel) continue;
      const dist=j-i;
      const severity=dist===1?'severe':dist===2?'moderate':'mild';
      const key=`stemstr:${rel}:${pa}:${pb}`;
      events.push({event_id:key, causal_event_id:key, causal_chain_id:key, target_object:'stem_relations',
        relation_type:rel, functional_damage:'partial', rescue_state:'none', score_owner:'6.2',
        evidence:[{pillars:[pa,pb], stems:[chart[pa].gan,chart[pb].gan], ten_gods:[t1,t2], distance:dist}],
        rule_id:'EV-STEMSTR-01', rule_version:'v3.1', direction:'negative', independent_effect:false,
        effective_severity:severity, resolved:false});
    }
    // 五行缺两行
    const missing=ELEMENTS.filter(e=>!els.has(e));
    if(missing.length>=2){
      const key='overall_missing:'+missing.join(',');
      events.push(makeEvent({event_id:key, causal_event_id:key, causal_chain_id:key, target_object:'overall_balance', relation_type:'五行缺两行', functional_damage:'none', rescue_state:'none', score_owner:'6.1', evidence:[{missing_elements:missing}], rule_id:'EV-MISSING-01', rule_version:'v3.1', direction:'negative', independent_effect:false}));
    }
    // 偏枯结构：纯阳/纯阴、燥热无润、寒湿无暖（气候偏枯），均入格局外协调扣分
    const gans=PILLARS.map(p=>chart[p].gan), zhisP=PILLARS.map(p=>chart[p].zhi);
    const allYang=gans.every(g=>YANG_STEMS.has(g)) && zhisP.every(z=>YANG_BRANCHES.has(z));
    const allYin=gans.every(g=>!YANG_STEMS.has(g)) && zhisP.every(z=>!YANG_BRANCHES.has(z));
    if(allYang||allYin){
      const polar=allYang?'纯阳':'纯阴';
      events.push(makeEvent({event_id:`polarity:${polar}`, causal_event_id:`polarity:${polar}`, causal_chain_id:`polarity:${polar}`, target_object:'overall_balance', relation_type:`${polar}偏枯`, functional_damage:'partial', rescue_state:'none', effective_severity:'mild', score_owner:'6.1', evidence:[{polarity:polar}], rule_id:'EV-POLARITY-01', rule_version:'v3.1', direction:'negative', independent_effect:false}));
    }
    const sharesPk=(energyCtx&&energyCtx.shares)||null;
    const fireEarth=sharesPk?((sharesPk['火']||0)+(sharesPk['土']||0)):0;
    const waterShare=sharesPk?(sharesPk['水']||0):0;
    const fireShare=sharesPk?(sharesPk['火']||0):0;
    const dryHot=fireEarth>=0.60 && !els.has('水');
    const coldDamp=(sharesPk?(sharesPk['水']||0):0)>=0.50 && !els.has('火');
    if(dryHot){
      events.push(makeEvent({event_id:'climate:dryhot', causal_event_id:'climate:dryhot', causal_chain_id:'climate:dryhot', target_object:'overall_balance', relation_type:'燥热无润', functional_damage:'partial', rescue_state:'none', score_owner:'6.1', evidence:[{fire_earth_share:round(fireEarth,4), water_absent:true}], rule_id:'EV-CLIMATE-01', rule_version:'v3.1', direction:'negative', independent_effect:false}));
    }
    if(coldDamp){
      events.push(makeEvent({event_id:'climate:colddamp', causal_event_id:'climate:colddamp', causal_chain_id:'climate:colddamp', target_object:'overall_balance', relation_type:'寒湿无暖', functional_damage:'partial', rescue_state:'none', score_owner:'6.1', evidence:[{water_share:round(waterShare,4), fire_absent:true}], rule_id:'EV-CLIMATE-01', rule_version:'v3.1', direction:'negative', independent_effect:false}));
    }
    // 五行过旺：按旺衰能量账的「五行能量占比 + 月令系数」判定，不再按出现次数计数
    // 严重：占比≥68%，或占比≥58% 且得令（月令系数≥1.30）
    // 中等：占比≥62%，或占比≥55% 且得令（≥1.15）
    // 轻微：占比≥48% 且当令（≥1.30）
    const shares=(energyCtx&&energyCtx.shares)||null;
    const season=(energyCtx&&energyCtx.season)||null;
    ELEMENTS.forEach(el => {
      const share=shares?(shares[el]||0):0;
      if(!share) return;
      const sf=(season&&season[el]!=null)?season[el]:1;
      const cnt=countElement(chart,el).total_count;
      let tier=null;
      if(share>=0.68 || (share>=0.58 && sf>=1.30)) tier='severe';
      else if(share>=0.62 || (share>=0.55 && sf>=1.15)) tier='moderate';
      else if(share>=0.48 && sf>=1.30) tier='mild';
      if(!tier) return;
      const damage = tier==='severe' ? 'complete' : tier==='moderate' ? 'partial' : 'none';
      const key=`overall_excess:${el}`;
      events.push(makeEvent({event_id:key, causal_event_id:key, causal_chain_id:key, target_object:'overall_balance', relation_type:'五行过旺', functional_damage:damage, rescue_state:'none', score_owner:'6.1', evidence:[{element:el,share:round(share,4),season_factor:sf,count:cnt}], rule_id:'EV-EXCESS-02', rule_version:'v3.2', direction:'negative', independent_effect:false}));
    });
    // ---- 低位病灶（P0）：身弱无依、女命夫星受刑克，入格局外协调扣分 ----
    // 身弱无依：非从格、日主无根、无印星生扶、无比劫帮身，且无制杀/护格相神成势 → 重病
    if(energyCtx.tag==='身弱' && energyCtx.dayRoot===0 && !energyCtx.isCong){
      const xiangStrong=(energyCtx.geju&&energyCtx.geju.xiang_strong_stems)||[];
      const yinStrong=strongStems(['正印','偏印']).length;
      const biStrong=strongStems(['比肩','劫财']).length;
      if(xiangStrong.length===0 && yinStrong===0 && biStrong===0){
        events.push(makeEvent({event_id:'life:weak_no_support', causal_event_id:'life:weak_no_support', causal_chain_id:'life:weak_no_support', target_object:'day_master', relation_type:'身弱无依', functional_damage:'complete', rescue_state:'none', effective_severity:'severe', score_owner:'6.1', evidence:[{tag:energyCtx.tag, day_root:0}], rule_id:'EV-LIFE-01', rule_version:'v3.3', direction:'negative', independent_effect:false}));
      }
    }
    // 女命夫星受刑克：非从格、官杀（夫星）根弱，且日支夫妻宫逢完整三刑 → 夫星受制太过（中等病灶）
    if(energyCtx.sex==='female' && !energyCtx.isCong){
      const dg=chart.day.gan, dayEl=STEM_EL[dg];
      const spEl=CONTROLLED_BY[dayEl];
      const rep=repStemForEl(spEl, chart, dg);
      const spRoot=rootOf(spEl, rep).root_level;
      const dayZ=chart.day.zhi;
      const palaceXing=SAN_XING.some(g=>g.includes(dayZ) && g.every(z=>PILLARS.some(p=>chart[p].zhi===z)));
      if(spRoot<0.35 && palaceXing){
        events.push(makeEvent({event_id:'life:spouse_palace_xing', causal_event_id:'life:spouse_palace_xing', causal_chain_id:'life:spouse_palace_xing', target_object:'spouse_palace', relation_type:'夫星受刑克', functional_damage:'partial', rescue_state:'none', effective_severity:'moderate', score_owner:'6.1', evidence:[{husband_star:'官杀', husband_root:round(spRoot,4), palace_branch:dayZ, xing_group:SAN_XING.find(g=>g.includes(dayZ))}], rule_id:'EV-LIFE-02', rule_version:'v3.3', direction:'negative', independent_effect:false}));
      }
    }
    return events;
  }
  function buildSpecialRulesJS(chart, flowState, rootOf){
    const rules=[]; const zhis=[chart.year.zhi,chart.month.zhi,chart.day.zhi,chart.hour.zhi]; const zset=new Set(zhis);
    Object.keys(SAN_HE).forEach(el => { if(SAN_HE[el].every(z=>zset.has(z))){ const key=`sp_hehua:sanhe:${el}`; rules.push({rule_id:'SP-HEHUA', causal_event_id:key, causal_chain_id:key, natal_effect:'complete', effect_class:'natal_static', evidence:[{type:'三合',element:el,branches:SAN_HE[el]}]}); }});
    Object.keys(SAN_HUI).forEach(el => { if(SAN_HUI[el].every(z=>zset.has(z))){ const key=`sp_hehua:sanhui:${el}`; rules.push({rule_id:'SP-HEHUA', causal_event_id:key, causal_chain_id:key, natal_effect:'complete', effect_class:'natal_static', evidence:[{type:'三会',element:el,branches:SAN_HUI[el]}]}); }});
    // 四正全冲（子午卯酉全）：两组相冲对峙；通关俱备则为冲而成格的平衡结构，记一条特殊结构保护
    const presZ=elementPresence(chart);
    if(SIZHENG.every(z=>zset.has(z))){
      const hasEl=el=>PILLARS.some(p=>presZ.vis[p]===el) || PILLARS.some(p=>presZ.hid[p].some(x=>x[2]===el));
      const bridged=SIZHENG_PAIRS.every(([a,b])=>{ const br=bridgeWxEl(BRANCH_EL[a],BRANCH_EL[b]); return br && hasEl(br); });
      if(bridged) rules.push({rule_id:'SP-SIZHENG', causal_event_id:'sp_sizheng', causal_chain_id:'sp_sizheng', natal_effect:'partial', effect_class:'natal_static', evidence:[{type:'四正对峙',branches:SIZHENG,balanced:true}]});
    }
    SIX_HE.forEach(([a,b]) => { if(zset.has(a)&&zset.has(b)){ const key=`sp_hehua:liuhe:${[a,b].sort().join('')}`; rules.push({rule_id:'SP-HEHUA', causal_event_id:key, causal_chain_id:key, natal_effect:'partial', effect_class:'natal_static', evidence:[{type:'六合',branches:[a,b]}]}); }});
    const pres=presentElements(chart);
    [['木','土'],['土','水'],['水','火'],['火','金'],['金','木']].forEach(([a,b]) => {
      const bridgeEl=NEXT_EL[a];
      // 通关：克方五行强（根气≥0.60）、被克方五行弱（根气<0.30）才需要通关；桥五行也须有强根≥0.60；4.5 已计流通时不再重复加分
      if(pres.has(a) && pres.has(b) && flowState!=='valid_cycle' && flowState!=='valid_chain' && rootOf){
        const ra=rootOf(a).root_level, rb=rootOf(b).root_level, rc=rootOf(bridgeEl).root_level;
        if(ra>=0.6 && rb<0.3 && rc>=0.6){
          const key=`sp_bridge:${a}:${b}`;
          rules.push({rule_id:'SP-BRIDGE', causal_event_id:key, causal_chain_id:key, natal_effect:'partial', effect_class:'natal_static', evidence:[{from:a,to:b,bridge:bridgeEl,bridge_root:rc,attacker_root:ra,defender_root:rb}]});
        }
      }
    });
    return rules;
  }
  function dedupeEvents(events, owner){
    const evs=events.filter(e=>e.score_owner===owner);
    if(evs.some(e=>e.effective_severity==='unknown' && !e.resolved)) return {unknown:true};
    const byEvt=new Map(); const rank={severe:3,moderate:2,mild:1,mitigated:0};
    evs.forEach(e=>{
      if(e.resolved || !['severe','moderate','mild'].includes(e.effective_severity)) return;
      const prev=byEvt.get(e.causal_event_id);
      if(!prev || rank[e.effective_severity]>rank[prev.effective_severity]) byEvt.set(e.causal_event_id,e);
    });
    const byChain=new Map();
    [...byEvt.values()].forEach(e=>{ if(!byChain.has(e.causal_chain_id)) byChain.set(e.causal_chain_id,[]); byChain.get(e.causal_chain_id).push(e); });
    const final=[];
    byChain.forEach(group=>{
      if(group.length===1){ final.push(group[0]); return; }
      const indep=group.filter(e=>e.independent_effect && e.independence_rule_id);
      const rest=group.filter(e=>!indep.includes(e));
      final.push(...indep);
      if(rest.length) final.push(rest.reduce((a,b)=>rank[a.effective_severity]>=rank[b.effective_severity]?a:b));
    });
    return {unknown:false, final};
  }
  function score61(events){
    const d=dedupeEvents(events,'6.1'); if(d.unknown) return {score:'unknown', detail:{reason:'unknown_event'}};
    const counts={severe:0,moderate:0,mild:0}; d.final.forEach(e=>{ if(counts[e.effective_severity]!=null) counts[e.effective_severity]++; });
    let score;
    if(counts.severe>=1) score=0; else if(counts.moderate+counts.mild===0) score=6; else if(counts.moderate===0 && counts.mild===1) score=3; else if(counts.moderate===1 && counts.mild===0) score=3; else score=0;
    return {score, detail:{N_sev:counts.severe,N_mod:counts.moderate,N_mild:counts.mild,resolved_excluded:events.filter(e=>e.score_owner==='6.1'&&e.resolved).length}};
  }
  function score62(events, sex, chart){
    const d=dedupeEvents(events,'6.2'); if(d.unknown) return {score:'unknown', detail:{reason:'unknown_event',N_sev_62:null,N_mod_62:null}};
    const relevant=d.final.filter(e=>['severe','moderate','mild'].includes(e.effective_severity));
    const nSev=relevant.filter(e=>e.effective_severity==='severe').length;
    const nMod=relevant.filter(e=>e.effective_severity==='moderate').length;
    const nMild=relevant.filter(e=>e.effective_severity==='mild').length;
    const sevPen=3*nSev+2*nMod+1*nMild;
    // 宫位加权：女命看夫妻宫（日支）逢冲，男命看事业宫（月令）逢冲；只看去重合并后实际计入的六冲事件，只加一次
    const scoredClash=relevant.filter(e=>String(e.relation_type||'').startsWith('六冲'));
    const dayClashed=scoredClash.some(e=>((e.evidence&&e.evidence[0]&&e.evidence[0].pillars)||[]).includes('day'));
    const monthClashed=scoredClash.some(e=>((e.evidence&&e.evidence[0]&&e.evidence[0].pillars)||[]).includes('month'));
    let focusPen=0, focusLabel=null;
    if(sex==='female' && dayClashed){ focusPen=2; focusLabel='女命夫妻宫（日支）逢冲，额外扣 2 分'; }
    else if(sex==='male' && monthClashed){ focusPen=2; focusLabel='男命事业宫（月令）逢冲，额外扣 2 分'; }
    const penalty=sevPen+focusPen;
    const evPen={}; relevant.forEach(e=>{ evPen[e.causal_event_id]=e.effective_severity==='severe'?3:(e.effective_severity==='moderate'?2:1); });
    return {score:Math.max(0,8-penalty), detail:{base_62:8,N_sev_62:nSev,N_mod_62:nMod,N_mild_62:nMild,sev_penalty_62:sevPen,focus_penalty_62:focusPen,focus_label:focusLabel,day_clashed:dayClashed,month_clashed:monthClashed,penalty_62:penalty,event_penalties:evPen,events:relevant.map(e=>e.causal_event_id)}};
  }
  function score63(rules){
    if(rules.some(r=>r.effect_class==='natal_static' && r.natal_effect==='unknown')) return {score:'unknown', detail:{reason:'unknown_rule_instance'}};
    const valid=rules.filter(r=>r.effect_class==='natal_static' && ['complete','partial'].includes(r.natal_effect));
    const scoreOf=r=>r.natal_effect==='complete'?4:2;
    const byEvt=new Map(); valid.forEach(r=>{ const prev=byEvt.get(r.causal_event_id); if(!prev || scoreOf(r)>scoreOf(prev)) byEvt.set(r.causal_event_id,r); });
    const byChain=new Map(); [...byEvt.values()].forEach(r=>{ if(!byChain.has(r.causal_chain_id)) byChain.set(r.causal_chain_id,[]); byChain.get(r.causal_chain_id).push(r); });
    const final=[]; const rank={complete:2,partial:1};
    byChain.forEach(group=>{
      if(group.length===1){final.push(group[0]);return;}
      const indep=group.filter(r=>r.independent_effect && r.independence_rule_id);
      const rest=group.filter(r=>!indep.includes(r)); final.push(...indep);
      if(rest.length) final.push(rest.reduce((a,b)=>rank[a.natal_effect]>=rank[b.natal_effect]?a:b));
    });
    const ruleScores={}; final.forEach(r=>{ ruleScores[r.rule_id]=(ruleScores[r.rule_id]||0)+scoreOf(r); });
    const sum=Object.values(ruleScores).reduce((a,b)=>a+b,0);
    return {score:Math.min(4,sum), detail:{rule_scores:ruleScores,sum_before_cap:sum}};
  }

  // ---------- V1-V3 ----------
  function evaluateVetoJS(chart, geju, heu, rootOf){
    const v1={veto_id:'V1', status:'not_triggered', rule_id:null, rule_version:'v3.1'};
    const isFollow=!!(heu.geju&&(heu.geju.is_cong||heu.geju.is_fake_cong||heu.geju.special_ge));
    const mz=chart.month.zhi;
    if(V1_RULES[mz]){
      const [rid, targetEl]=V1_RULES[mz]; const cnt=countElement(chart,targetEl);
      v1.rule_id=rid; v1.month_branch=mz; v1.checked_elements=targetEl; v1.visible_count=cnt.visible_count; v1.hidden_count=cnt.hidden_count; v1.total_count=cnt.total_count; v1.policy='product_policy_initial';
      // 从格 / 专旺等特殊外格顺势成局：所忌调候五行不见本就是成格，不按季节缺项否决
      if(isFollow) v1.v1_basis='follow_structure_exempt';
      else if(cnt.total_count===0) v1.status='triggered';
    }
    const rawTag=heu.tag;
    const evid={ 'wangshuai.tag':rawTag, root_level:heu.dayRoot, is_follow_structure:isFollow,
      weak_without_root:rawTag==='身弱' && heu.dayRoot===0 };
    const v2={veto_id:'V2', status:'not_triggered', rule_version:'v3.2', evidence:evid};
    if(isFollow){ v2.v2_basis='follow_structure_exempt'; }
    else if(rawTag==='身弱'){
      if(heu.dayRoot===0){
        // 身弱无根但杀/官格有食伤相神透干有根、成制杀之势：不按无根否决，降级为有制杀救应
        const dg=chart.day.gan;
        const fullGeju=heu.geju||{};
        const xiangStems=fullGeju.xiang_shen_list||[];
        const xiangStrong=fullGeju.xiang_strong_stems||[];
        const killGe=['七杀格','正官格'].includes(fullGeju.main_ge_name);
        const controlXiang=xiangStems.filter(st=>['食神','伤官'].includes(tenGod(dg,st)));
        // 扶身例外：身弱无根但有印星（正/偏印）或比劫（比肩/劫财）透干有根生扶，
        // 与 P0「身弱无依」例外口径对齐——有印比扶身即不从、不算无依，不按无根硬否决。
        const nonDayStems=['year','month','hour'].map(p=>chart[p].gan);
        const supportStem=nonDayStems.find(st=>['正印','偏印','比肩','劫财'].includes(tenGod(dg,st)) && rootOf(STEM_EL[st], st).root_level > 0);
        if(killGe && xiangStrong.length>0 && controlXiang.length>0){
          v2.status='not_triggered'; v2.v2_basis='zhisha_xiang_rescue';
        } else if(supportStem){
          v2.status='not_triggered'; v2.v2_basis='support_rescue';
        } else {
          v2.status='triggered'; v2.v2_basis='root_zero'; v2.rule_id='V2-ROOT-ZERO';
        }
      } else { v2.v2_basis='has_some_root'; }
    } else { v2.v2_basis='not_weak'; }
    const v3={veto_id:'V3', rule_version:'v3.1', status:'not_triggered'};
    const rs=geju.resolved_state;
    if(rs==='真破格'){ v3.status='triggered'; v3.rule_id='V3-TRUE-BREAK'; }
    else if(['成格无破','成中有败',GE_RESCUE_EFFECTIVE,GE_RESCUE_PARTIAL].includes(rs)) v3.status='not_triggered';
    else v3.status='unknown';
    const statuses=[v1.status,v2.status,v3.status];
    let overall = statuses.includes('unknown') ? 'unknown' : (statuses.includes('triggered') ? 'triggered' : 'not_triggered');
    const count=statuses.filter(s=>s==='triggered').length;
    return {overall, statuses:{V1:v1,V2:v2,V3:v3}, veto_count:overall==='unknown'?null:count, cap:overall==='unknown'?null:{0:100,1:60,2:50,3:45}[count]};
  }

  // ---------- 5.2 / 5.3 岁运 ----------
  const DIM_WEIGHTS = {'格局维护':.40,'日主喜用':.25,'病药':.20,'结构变化':.15};
  // 喜用顺位权重：第一 / 第二 / 第三喜用神在大运中出现时，正面维度取值不同（均高于无事件基线 0.5）
  const FAV_TIER_WEIGHTS = [1, 0.75, 0.55];
  const STRUCT_MINOR_PENALTY = 0.20; // 相刑/自刑为小损扣分项，不直接清零结构变化
  const STRUCT_CLASH_MINOR_PENALTY = 0.30; // 六冲未涉月令/格局根气时的扣分
  const STRUCT_XING3_MINOR_PENALTY = 0.40; // 三刑全组不涉月令时的扣分
  const STRUCT_ROOT_SAME_PENALTY = 0.40; // 冲格神同阴阳中/余气根（非月令正根）的小损
  const STRUCT_ROOT_OPP_PENALTY = 0.30; // 冲格神异阴阳本/中/余气根（旁根）的小损
  const STRUCT_XIANG_ROOT_PENALTY = 0.30; // 冲相神同阴阳根的小损；相神异阴阳旁根不按格局根气计
  function ageWeight(age){ for(const [lo,hi,w] of AGE_BANDS) if(age>=lo && age<hi) return w; return 0; }
  function computeLuckStartJS(physicalEpoch, yearGan, sex){
    if(!['male','female'].includes(sex)) return {status:'unknown', reason:'sex_unknown', direction:null, solar_terms_source:'lunar_python 1.4.4 十二节表（前端内嵌）', calculation_version:'js_luck_start_v1'};
    const yang = STEMS.indexOf(yearGan)%2===0;
    const forward = (yang && sex==='male') || (!yang && sex==='female');
    const direction = forward ? 'forward' : 'backward';
    const chosen = forward ? nextJie(physicalEpoch) : prevJieStrict(physicalEpoch);
    if(!chosen) return {status:'unknown', reason:'solar_term_missing', direction, calculation_version:'js_luck_start_v1'};
    const minutes=Math.abs(physicalEpoch - chosen.time)/60;
    const startAgeExact=minutes/4320;
    return {status:'ok', direction, boundary_tie:physicalEpoch===chosen.time, reference_term:chosen.name, term_instant_local:fmtWall(chosen.time+8*3600,true), minutes_to_term:round(minutes,2), start_age_exact:startAgeExact, start_age_display:round(startAgeExact,4), start_datetime_display:fmtWall(physicalEpoch+8*3600+startAgeExact*YEAR_DAYS*86400 + 30, false), calendar_rule:'start = birth_utc + start_age_exact × 365.2425 日', calculation_version:'js_luck_start_v1', solar_terms_source:'lunar_python 1.4.4 十二节表（前端内嵌）', timezone:'Asia/Shanghai'};
  }
  // ---------- 5.2 病药事实：病神取格局忌神表，药神取救神表（无条目时取克病神五行）----------
  function buildBingyaoFacts(chart, heu, comp, events, rootOf){
    const dayGan=chart.day.gan, dayEl=STEM_EL[dayGan];
    const resourceEl=Object.keys(NEXT_EL).find(el=>NEXT_EL[el]===dayEl);
    const tgEl=tg=>{
      if(tg==='比肩'||tg==='劫财') return dayEl;
      if(tg==='食神'||tg==='伤官') return NEXT_EL[dayEl];
      if(tg==='正财'||tg==='偏财') return CONTROLS[dayEl];
      if(tg==='正官'||tg==='七杀') return CONTROLLED_BY[dayEl];
      if(tg==='正印'||tg==='偏印') return resourceEl;
      return null;
    };
    const geju=heu.geju||{}, geName=geju.main_ge_name||'格局';
    const jiEval=geju.ji_eval||[];
    const strong=jiEval.filter(e=>e.visible && e.strong);
    const weak=jiEval.filter(e=>e.visible && e.weak);
    const nonDay=[chart.year.gan, chart.month.gan, chart.hour.gan];
    const saviorOf=e=>e.savior ? String(e.savior).split('/').filter(Boolean) : [];
    const hasSaviorVisibleStrong=tgs=>tgs.some(tg=>nonDay.some(g=>tenGod(dayGan,g)===tg && rootOf(STEM_EL[g], g).root_level>0));
    const hasSaviorHidden=tgs=>tgs.some(tg=>PILLARS.some(p=>HIDDEN[chart[p].zhi].some(([g])=>tenGod(dayGan,g)===tg)));
    const describeYao=(yao_tg,yao_elements)=>{
      const sightings=[];
      PILLARS.forEach(p=>{
        if(yao_elements.includes(STEM_EL[chart[p].gan])) sightings.push({pillar:p, via:'干', stem:chart[p].gan, ten_god:tenGod(dayGan,chart[p].gan)});
        HIDDEN[chart[p].zhi].forEach(([g])=>{ if(yao_elements.includes(STEM_EL[g])) sightings.push({pillar:p, via:'藏', branch:chart[p].zhi, stem:g, ten_god:tenGod(dayGan,g)}); });
      });
      const uniqSight=[]; const seen=new Set();
      sightings.forEach(x=>{ const k=`${x.pillar}.${x.via}.${x.stem}`; if(!seen.has(k)){ seen.add(k); uniqSight.push(x); } });
      const hasVisible=uniqSight.some(x=>x.via==='干');
      const rooted=yao_elements.some(el=>rootOf(el).root_level>0);
      let state='原局不见';
      if(uniqSight.length) state=hasVisible?(rooted?'透干有根':'透干无根'):(rooted?'藏支有根未透':'藏支无根');
      const PNAME={year:'年',month:'月',day:'日',hour:'时'};
      const desc=uniqSight.map(x=>x.via==='干'?`${PNAME[x.pillar]}干${x.stem}（${x.ten_god}）`:`${PNAME[x.pillar]}支${x.branch}藏${x.stem}（${x.ten_god}）`).join('、');
      return {sightings:uniqSight, stems:uniq(uniqSight.map(x=>x.stem)), rooted, state, desc};
    };
    const buildWeights=yaoEls=>{
      const favList=heu.luckFavored||heu.favored||[];
      const w={}; yaoEls.forEach((el,i)=>{ const fi=favList.indexOf(el); w[el]=fi>=0?FAV_TIER_WEIGHTS[fi]:(i===0?1:(i===1?.75:.55)); });
      return w;
    };
    // 外格病药：逆势忌神透干为病（有根重病/无根轻病），顺势用神与喜神为药
    if(geju.special_ge && geju.special_ge_info){
      const sp=geju.special_ge_info, spJi=sp.ji_els||[], spFav=sp.favored_els||[];
      const bing_list=[];
      spJi.forEach(el=>{ nonDay.filter(g=>STEM_EL[g]===el).forEach(st=>{ const r=rootOf(el,st).root_level; bing_list.push({stem:st, ten_god:tenGod(dayGan,st), element:el, root:round(r,4), rescued:false, savior:''}); }); });
      const strongBing=bing_list.filter(x=>x.root>0), weakBing=bing_list.filter(x=>x.root===0);
      const yao_tg=spFav.map(el=>tenGod(dayGan,repStemForEl(el,chart,dayGan)));
      const yaoNatal=describeYao(yao_tg, spFav);
      const effYao=nonDay.some(g=>spFav.includes(STEM_EL[g]) && rootOf(STEM_EL[g],g).root_level>0);
      let bing_state, rescue_state, baseline, baseline_reason;
      if(!bing_list.length){
        bing_state='none'; rescue_state='not_applicable'; baseline=0.5;
        baseline_reason=`原局逆势忌神（${spJi.join('、')||'无'}）未透干 → 无明显病处，病药基线=0.50`;
      } else if(strongBing.length){
        bing_state='severe'; rescue_state=effYao?'effective':(yaoNatal.rooted?'partial':'no_rescue'); baseline=0;
        baseline_reason=`原局病重：逆势忌神${strongBing.map(x=>`${x.ten_god}${x.stem}（${x.element}）`).join('、')}透干有根；药神${spFav.join('、')}${effYao?'透干有根（可救但原局仍按重病计）':(yaoNatal.rooted?'仅藏支未透':'原局无有效药')} → 病药基线=0`;
      } else {
        bing_state='mild'; rescue_state=effYao?'effective':(yaoNatal.rooted?'partial':'no_rescue'); baseline=effYao?0.5:0;
        baseline_reason=`原局轻病：逆势忌神${weakBing.map(x=>`${x.ten_god}${x.stem}（${x.element}）`).join('、')}虚透无根；药神${spFav.join('、')}${effYao?'透干有根':'原局未见透干有根'} → 病药基线=${baseline.toFixed(2)}`;
      }
      const bingDesc=bing_list.length?bing_list.map(x=>`${x.ten_god}${x.stem}（${x.element}）`).join('、'):'无透干忌神';
      return {status:'ok', source:'geju_ji', ge_name:geName, bing_state, bing_rescue_state:rescue_state,
        bing_list, bing_elements:spJi.slice(), bing_label:`${geName}逆势忌神`, bing_desc:bingDesc,
        yao_ten_gods:yao_tg, yao_elements:spFav.slice(), yao_natal:yaoNatal, yao_weights:buildWeights(spFav),
        baseline, baseline_reason,
        rule_note:'外格病药：逆势忌神为病（透干有根=重病，虚透=轻病），顺势用神/喜神为药'};
    }
    if(strong.length){
      const effList=strong.filter(e=>e.rescue_state==='effective');
      const partList=strong.filter(e=>e.rescue_state==='partial');
      const allEff=strong.length===effList.length;
      const anyEff=effList.length>0;
      const luRenMild=!!geju.lu_ren && geName==='建禄格';
      const bing_list=strong.map(e=>({stem:e.stem, ten_god:e.ten_god, element:STEM_EL[e.stem], root:e.root, rescued:e.rescue_state==='effective', rescue_state:e.rescue_state||'none', savior:e.savior||''}));
      const bing_elements=uniq(bing_list.map(x=>x.element));
      let yao_tg=[]; bing_list.forEach(x=>{ if(x.savior) x.savior.split('/').forEach(tg=>{ if(!yao_tg.includes(tg)) yao_tg.push(tg); }); });
      let yao_elements=uniq(yao_tg.map(tgEl).filter(Boolean));
      if(!yao_elements.length) yao_elements=uniq(bing_elements.map(el=>CONTROLLED_BY[el]).filter(Boolean));
      const hiddenSav=hasSaviorHidden(yao_tg);
      let bing_state, rescue_state, baseline;
      if(luRenMild){ bing_state='mild'; rescue_state=allEff?'effective':((partList.length||hiddenSav)?'partial':'no_rescue'); }
      else if(allEff){ bing_state='mild'; rescue_state='effective'; }
      else { bing_state='severe'; rescue_state=(anyEff||partList.length||hiddenSav)?'partial':'no_rescue'; }
      baseline=(bing_state==='mild' && rescue_state==='effective')?0.5:0;
      const bingDesc=bing_list.map(x=>`${x.ten_god}${x.stem}（${x.element}）`).join('、');
      const yaoDesc=yao_tg.length?yao_tg.join('/'):'';
      const yaoNatal=describeYao(yao_tg,yao_elements);
      const pattern=(geName==='正官格' && bing_list.some(x=>x.ten_god==='伤官'))?'伤官见官':`${geName}忌神`;
      let baseline_reason;
      if(baseline===0){
        if(bing_state==='severe') baseline_reason=`原局病重未解：${pattern}（病神${bingDesc}${anyEff?'':'透干有根、未得有效救应'}${yaoNatal.state==='藏支有根未透'?`；药神${yaoDesc||yao_elements.join('/')}（${yao_elements.join('、')}）原局${yaoNatal.state}`:''}）→ 病药基线=0`;
        else baseline_reason=`原局有${bing_state==='severe'?'重':'轻'}病处：${pattern}（病神${bingDesc}），救应${rescue_state==='partial'?'仅部分/藏而未透':'不足'} → 病药基线=0`;
      } else baseline_reason=`原局病处${bing_state}且已有有效救应：${pattern}（病神${bingDesc}）→ 病药基线=0.50`;
      return {status:'ok', source:'geju_ji', ge_name:geName, bing_state, bing_rescue_state:rescue_state,
        bing_list, bing_elements, bing_label:pattern, bing_desc:bingDesc,
        yao_ten_gods:yao_tg, yao_elements, yao_natal:yaoNatal, yao_weights:buildWeights(yao_elements),
        baseline, baseline_reason,
        rule_note:'病神取自格局成败与格局配合的忌神表（透干有根=重病，虚透=轻病）；药神优先取救神表（如正官格伤官见官取正印/偏印），无救神条目时取克病神的五行'};
    }
    if(weak.length){
      const bing_list=weak.map(e=>({stem:e.stem, ten_god:e.ten_god, element:STEM_EL[e.stem], root:e.root, rescued:false, savior:e.savior||''}));
      const bing_elements=uniq(bing_list.map(x=>x.element));
      let yao_tg=[]; bing_list.forEach(x=>{ if(x.savior) x.savior.split('/').forEach(tg=>{ if(!yao_tg.includes(tg)) yao_tg.push(tg); }); });
      let yao_elements=uniq(yao_tg.map(tgEl).filter(Boolean));
      if(!yao_elements.length) yao_elements=uniq(bing_elements.map(el=>CONTROLLED_BY[el]).filter(Boolean));
      const eff=hasSaviorVisibleStrong(yao_tg), partial=!eff && hasSaviorHidden(yao_tg);
      const rescue_state=eff?'effective':(partial?'partial':'no_rescue');
      const baseline=eff?0.5:0;
      const bingDesc=bing_list.map(x=>`${x.ten_god}${x.stem}（${x.element}）`).join('、');
      const yaoNatal=describeYao(yao_tg,yao_elements);
      return {status:'ok', source:'geju_ji', ge_name:geName, bing_state:'mild', bing_rescue_state:rescue_state,
        bing_list, bing_elements, bing_label:`${geName}忌神`, bing_desc:bingDesc, yao_ten_gods:yao_tg, yao_elements, yao_natal:yaoNatal, yao_weights:buildWeights(yao_elements),
        baseline, baseline_reason: baseline===0.5?`原局轻病且已有有效救应：忌神${bingDesc}虚透，救神透干有根 → 病药基线=0.50`:`原局有轻病：忌神${bingDesc}虚透，救应${partial?'仅藏支未透':'不足'} → 病药基线=0`,
        rule_note:'病神取自格局成败与格局配合的忌神表；虚透无根=轻病；药神取救神表（无条目时取克病神五行）'};
    }
    const pending=events.filter(e=>['6.2','6.1'].includes(e.score_owner) && !e.resolved && ['moderate','severe'].includes(e.effective_severity));
    if(pending.length){
      const brief=pending.map(e=>{ const ev=(e.evidence&&e.evidence[0])||{}; const d=ev.element?`${ev.element}`:(ev.branches?ev.branches.join(''):''); return `${e.relation_type}${d?'·'+d:''}`; });
      return {status:'ok', source:'secondary', bing_state:pending.some(e=>e.effective_severity==='severe')?'severe':'moderate', bing_rescue_state:'no_rescue',
        bing_list:[], bing_elements:[], bing_label:'结构病（格局外协调/关键干支结构未化解中重度事件）', bing_desc:brief.join('、'), yao_ten_gods:[], yao_elements:[], yao_natal:{stems:[],sightings:[],rooted:false,state:'—'}, yao_weights:{},
        baseline:0, baseline_reason:`原局无透干格局忌神，但存在未化解的中重度结构事件（${brief.join('、')}）→ 病药基线=0`,
        rule_note:'格局忌神表未取到透干忌神；沿用结构补充事件（格局外协调/关键干支结构未化解中重度事件）作次要病处'};
    }
    return {status:'ok', source:'none', bing_state:'none', bing_rescue_state:'not_applicable', bing_list:[], bing_elements:[], bing_label:'无明确格局病处', bing_desc:'', yao_ten_gods:[], yao_elements:[], yao_natal:{stems:[],sightings:[],rooted:false,state:'—'}, yao_weights:{},
      baseline:0.5, baseline_reason:'原局无透干格局忌神，也无未化解中重度结构事件 → 病药基线=0.50',
      rule_note:'格局忌神表未取到透干忌神；无未化解结构事件，视为无明确病处'};
  }
  function neutralBaselines(comp, events, geju, zeri, bingyao){
    let bGj; const rs=geju.resolved_state;
    if(rs==='成格无破' || isRescueStatus(rs)) bGj=.5; else if(['成中有败','真破格'].includes(rs)) bGj=0; else bGj=null;
    const dm=comp['4.3'];
    const bFit = dm && dm.a!=null && dm.b!=null ? ((dm.a>=4&&dm.b>=2)?.5:0) : null;
    const eventInfoKnown = comp['6.1']!=null && comp['6.2']!=null;
    const pending=events.filter(e=>['6.2','6.1'].includes(e.score_owner) && !e.resolved && ['moderate','severe'].includes(e.effective_severity));
    let bBing;
    if(bingyao && bingyao.status==='unknown') bBing=null;
    else if(bingyao && bingyao.baseline!=null) bBing=bingyao.baseline;
    else bBing=!eventInfoKnown ? null : (pending.length?0:.5);
    const bStruct=!eventInfoKnown ? null : ((comp['6.1']===6 && !pending.length)?.5:0);
    return {B_gj:bGj,B_fit:bFit,B_bing:bBing,B_struct:bStruct};
  }
  function scoreLuckX(eventsList, baseline){
    // 硬负面（negative）→ 0；有合减半的硬负面（negative_half，e[2]=0.5 系数）不直接清零，按原正面分或基线×0.5 计
    if(eventsList.some(e=>e[0]==='negative')) return 0;
    if(eventsList.some(e=>e[0]==='unknown')) return 'unknown';
    const pos = eventsList.filter(e=>e[0]==='positive');
    let base;
    if(pos.length) base = Math.max(...pos.map(e=>typeof e[2]==='number' ? e[2] : 1));
    else base = baseline;
    if(base==null) return base;
    for(const e of eventsList.filter(e=>e[0]==='negative_half')){
      base *= (typeof e[2]==='number' ? e[2] : 0.5);
    }
    return Math.round(base*10000)/10000;
  }
  // 病药 / 结构变化：负面一律按扣分计，最低不设 0 分下限、可为负分。
  // 硬负面全额扣 1.00；有合减半的硬负面（negative_half）扣 0.50；小损按事件分值扣（有合时事件分值已×0.5）。
  function scoreDeductionX(eventsList, baseline){
    if(eventsList.some(e=>e[0]==='unknown')) return 'unknown';
    const pos = eventsList.filter(e=>e[0]==='positive');
    let base;
    if(pos.length) base = Math.max(...pos.map(e=>typeof e[2]==='number' ? e[2] : 1));
    else if(typeof baseline==='number') base = baseline;
    else return baseline;
    const hardPen = eventsList.filter(e=>e[0]==='negative').length * 1;
    const halfPen = eventsList.filter(e=>e[0]==='negative_half').reduce((sum,e)=>sum+(typeof e[2]==='number' ? e[2] : 0.5), 0);
    const penalty = eventsList.filter(e=>e[0]==='penalty').reduce((sum,e)=>sum+(typeof e[2]==='number'?e[2]:0),0);
    return Math.round((base-hardPen-halfPen-penalty)*10000)/10000;
  }
  function scoreStructX(eventsList, baseline){ return scoreDeductionX(eventsList, baseline); }
  function scoreDiseaseX(eventsList, baseline){ return scoreDeductionX(eventsList, baseline); }
  function evaluateLuckJS(chart, heu, geju, sex, comp, events, luckStart, bingyao){
    const favoredList = (heu.luckFavored || heu.favored || []).slice();
    const favored=new Set(favoredList), disliked=new Set(heu.luckDisliked || heu.disliked);
    const tierWeight = el => { const i = favoredList.indexOf(el); return i>=0 ? (FAV_TIER_WEIGHTS[i] ?? FAV_TIER_WEIGHTS[FAV_TIER_WEIGHTS.length-1]) : 0; };
    const geEl=STEM_EL[heu.geju.ge_shen];
    const xiangEls=new Set(heu.geju.xiang_shen_list.map(g=>STEM_EL[g]));
    const bases=neutralBaselines(comp, events, geju, {}, bingyao);
    if(luckStart.status!=='ok'){
      return {score:null, steps:[], baselines:bases, luck_start:luckStart, start_age:null, contribution_breakdown:null, favored_used:[...favored], tier_weights:FAV_TIER_WEIGHTS.slice(), struct_minor_penalty:STRUCT_MINOR_PENALTY, struct_penalties:{clash:STRUCT_CLASH_MINOR_PENALTY,xing3:STRUCT_XING3_MINOR_PENALTY,xing2:STRUCT_MINOR_PENALTY,self:STRUCT_MINOR_PENALTY}, split:'gan5_zhi5', split_note:'每步大运前5年只看天干五行、后5年只看地支五行，分别按四维得 p_gan/p_zhi，再按年龄月权重汇总', formula:'Σ(age_weight × 该年龄所在半段 p)/499.2 × 25 (j=0 pre-start baseline)', sex};
    }
    const startAge=luckStart.start_age_exact; const forward=luckStart.direction==='forward';
    const monthGanIdx=STEMS.indexOf(chart.month.gan), monthZhiIdx=BRANCHES.indexOf(chart.month.zhi);
    const stepDir=forward?1:-1;
    const si=(monthGanIdx+stepDir+10)%10, bi=(monthZhiIdx+stepDir+12)%12;
    const plans=[];
    for(let i=0;i<8;i++) plans.push({index:i, gan:STEMS[(si+i*stepDir+100)%10], zhi:BRANCHES[(bi+i*stepDir+120)%12], start_age:startAge+i*10, end_age:startAge+(i+1)*10});
    const natalZhis=[chart.year.zhi,chart.month.zhi,chart.day.zhi,chart.hour.zhi];
    const natalGans=[chart.year.gan,chart.month.gan,chart.day.gan,chart.hour.gan];
    const natalZset=new Set(natalZhis);
    const gejuRootEls=new Set([geEl,...xiangEls].filter(Boolean));
    const geShen=heu.geju.ge_shen;
    const xiangStems=new Set(heu.geju.xiang_shen_list||[]);
    const STEM_CLASH_PAIRS=[['甲','庚'],['乙','辛'],['丙','壬'],['丁','癸']];
    const STEM_CLASH=new Set(); STEM_CLASH_PAIRS.forEach(([a,b])=>{STEM_CLASH.add(a+b);STEM_CLASH.add(b+a);});
    // 前5年运干五合可解化的原局天干关键结构：合住其中的攻方十神（如癸合戊劫财，解比劫夺财）。
    const STEM_STRUCT_ATTACKER_GODS={
      '比劫夺财':['比肩','劫财'], '伤官见官':['伤官'], '枭印夺食':['偏印'],
      '财来坏印':['正财','偏财'], '财党七杀':['正财','偏财'], '官杀混杂':['正官','七杀']
    };
    const HE_HALF_FACTOR=0.5;
    // 地支合组：六合、三合全组、半三合（生旺/旺墓两支，含中神）、三会全组；不含拱合（无中神的两端支）
    function zhiHeGroupsFor(ch, pool){
      const out=[];
      const add=(type,label,branches)=>{ if(!out.some(g=>g.label===label)) out.push({type,label,branches:[...new Set(branches)]}); };
      for(const k of Object.keys(LIUHE_REF)){
        if(k[0]===ch || k[1]===ch){
          const other = k[0]===ch ? k[1] : k[0];
          if(pool.some(x=>x===other)) add('六合', `${k[0]}${k[1]}六合`, [ch,other]);
        }
      }
      for(const sh of SANHE_REF){
        if(!sh.members.includes(ch)) continue;
        if(sh.members.every(m=>pool.includes(m))){ add('三合', `${sh.members.join('')}三合${sh.wx}`, sh.members); continue; }
        const pairs=[[sh.members[0],sh.members[1]],[sh.members[1],sh.members[2]]];
        for(const [a,b] of pairs){
          if((ch===a||ch===b) && pool.includes(a) && pool.includes(b)) add('半三合', `${a}${b}半合${sh.wx}`, [a,b]);
        }
      }
      for(const sh of SANHUI_REF){
        if(sh.members.includes(ch) && sh.members.every(m=>pool.includes(m))) add('三会', `${sh.members.join('')}三会${sh.wx}`, sh.members);
      }
      return out;
    }
    // 有合先论合：检查某个参与冲/刑/害的字是否在原局+本步大运（同层天干/地支）里参与合
    // 天干五合按影响×0.50；地支六合/三合全组/半三合/三会全组：运支自身参与合时本步按合解，未参与时仅作参与方减半
    function heForChar(ch, focus, pool){
      const out=[];
      if(focus==='gan'){
        for(const k of Object.keys(WUHE_REF)){
          if((k[0]===ch || k[1]===ch)){
            const other = k[0]===ch ? k[1] : k[0];
            if(pool.some(x=>x===other)) out.push(`${k[0]}${k[1]}合`);
          }
        }
      } else {
        zhiHeGroupsFor(ch,pool).forEach(g=>out.push(g.label));
      }
      return [...new Set(out)];
    }
    function heMitigation(participants, focus, pool){
      const details=[];
      [...new Set(participants)].forEach(ch=>{
        const hits=heForChar(ch, focus, pool);
        if(hits.length) details.push(`${ch}参与${hits.join('/')}`);
      });
      return {mitigated:details.length>0, detail:details.join('；')};
    }
    // 原局地支受冲/害时的格局根气层级：
    // 1) 月令（格神正根）→ 硬负面；2) 格神唯一核心根（同阴阳本/中/余优先，异阴阳兜底）→ 中损；3) 格神异阴阳核心旁根；
    // 相神只认同阴阳核心根；非核心余气/旁根不再升格为格局根气，只按普通六冲/六害小损。
    const ROOT_LV_CODE = {本:'ben',中:'zhong',余:'yu'};
    const ROOT_LV_CN = {本:'本气',中:'中气',余:'余气'};
    const ROOT_RANK = {本:0,中:1,余:2};
    function coreRootPillar(gan){
      if(!gan) return null;
      const ev=[];
      PILLARS.forEach(p=>HIDDEN[chart[p].zhi].forEach(([g,lv])=>{
        if(STEM_EL[g]===STEM_EL[gan]) ev.push({pillar:p, g, lv, same:yinYang(g)===yinYang(gan)});
      }));
      const same=ev.filter(e=>e.same).sort((a,b)=>ROOT_RANK[a.lv]-ROOT_RANK[b.lv]);
      if(same[0]) return chart[same[0].pillar].zhi;
      const opp=ev.filter(e=>!e.same).sort((a,b)=>ROOT_RANK[a.lv]-ROOT_RANK[b.lv]);
      return opp[0] ? chart[opp[0].pillar].zhi : null;
    }
    function hiddenRootIn(z, gan){
      return HIDDEN[z].find(([g,lv])=>STEM_EL[g]===STEM_EL[gan]);
    }
    const r18Flags=globalThis.__R18_FLAGS||{};
    const luRenMonthRoot=r18Flags.luRenMonthRoot!==false;
    function structureBranchImpact(z){
      if(z===chart.month.zhi) return {hard:true,tier:1,code:'month',label:'月令（格神正根）'};
      const geCore=(heu.geju.lu_ren && luRenMonthRoot) ? null : coreRootPillar(geShen);
      if(geShen && geEl && z===geCore){
        const [g,lv]=hiddenRootIn(z,geShen);
        const same=yinYang(g)===yinYang(geShen);
        return {hard:false,tier:same?2:3,penalty:same?STRUCT_ROOT_SAME_PENALTY:STRUCT_ROOT_OPP_PENALTY,
          code:`${same?'ge_same':'ge_opp'}_${ROOT_LV_CODE[lv]||'yu'}`,
          label:`格神${geShen}${same?'同':'异'}阴阳${ROOT_LV_CN[lv]||lv}核心根${same?'':'（旁根）'}`};
      }
      for(const xs of xiangStems){
        if(!xs || z!==coreRootPillar(xs)) continue;
        const [g,lv]=hiddenRootIn(z,xs);
        if(yinYang(g)!==yinYang(xs)) continue;
        return {hard:false,tier:2.5,penalty:STRUCT_XIANG_ROOT_PENALTY,
          code:`xiang_same_${ROOT_LV_CODE[lv]||'yu'}`,label:`相神${xs}同阴阳${ROOT_LV_CN[lv]||lv}核心根`};
      }
      return {hard:false,tier:9,penalty:STRUCT_CLASH_MINOR_PENALTY,code:'minor',label:'未涉月令及格神/相神核心根'};
    }
    const tiaohouGans=new Set((heu.xiyong_fusion && heu.xiyong_fusion.tiaohou_gans) || []);
    function protectedStemRole(g, pillar){
      if(pillar==='day') return null;
      if(tiaohouGans.has(g)) return {code:'tiaohou',label:`调候用神${g}`};
      if(xiangStems.has(g)) return {code:'xiang',label:`相神${g}`};
      if(geShen && geShen!==chart.day.gan && g===geShen) return {code:'ge',label:`格神${g}`};
      if(favored.has(STEM_EL[g])) return {code:'favored',label:`喜用${STEM_EL[g]}透干${g}`};
      return null;
    }
    function pushHard(events, code, mit){
      if(mit && mit.mitigated) events.push(['negative_half', code, HE_HALF_FACTOR, `合减半：${mit.detail}`]);
      else events.push(['negative', code]);
    }
    function pushPenalty(events, code, base, mit){
      if(mit && mit.mitigated) events.push(['penalty', code, round(base*HE_HALF_FACTOR,4), `合减半：${mit.detail}`]);
      else events.push(['penalty', code, base]);
    }
    // 大运拆半：前5年只看大运天干五行，后5年只看大运地支五行；两边各自按四维评分，再按年龄月权重汇总
    function evalHalf(plan, focus){
      const activeEl = focus==='gan' ? STEM_EL[plan.gan] : BRANCH_EL[plan.zhi];
      const stepEls=[activeEl];
      const els=new Set(stepEls);
      const hePool = focus==='gan' ? [...natalGans, plan.gan] : [...natalZhis, plan.zhi];
      const gEvents=[], fEvents=[], bEvents=[], sEvents=[];
      const evBrief=e=>{
        const branches=[];
        (e.evidence||[]).forEach(ev=>(ev.branches||[]).forEach(b=>{ if(!branches.includes(b)) branches.push(b); }));
        return {id:e.event_id, relation_type:e.relation_type, branches};
      };
      const natalPending=events.filter(e=>['6.2','6.1'].includes(e.score_owner) && !e.resolved && ['moderate','severe'].includes(e.effective_severity));
      const evHasBranch=e=>(e.evidence||[]).some(ev=>(ev.branches||[]).length>0);
      const natalPendingBranch=natalPending.filter(evHasBranch);
      const natalPendingNonbranch=natalPending.filter(e=>!evHasBranch(e));
      let luckHe=null;
      if(focus==='zhi'){
        const groups=zhiHeGroupsFor(plan.zhi,hePool);
        if(groups.length){
          const bound=[...new Set(groups.flatMap(g=>g.branches))];
          // 运支之合只能合住地支参与的事件；无地支参与的天干结构（如比劫夺财）不参与合解，
          // 既不能算「已解化」，也不应挂进「仍有未解化」的合解清单；它们仍按原样计入原局结构基线。
          const resolved=natalPendingBranch.filter(e=>(e.evidence||[]).some(ev=>(ev.branches||[]).some(b=>bound.includes(b))));
          const remaining=natalPendingBranch.filter(e=>!resolved.includes(e));
          luckHe={groups,bound,resolved_events:resolved.map(evBrief),remaining_events:remaining.map(evBrief),
            remaining_nonbranch_events:natalPendingNonbranch.map(evBrief),suppressed:[]};
        }
      }
      // 前5年天干半段：运干五合合住原局天干结构事件的攻方（如癸合戊劫财），本半段视为解化；
      // 只解化无地支参与的天干事件，不动地支事件，也不改原局静态 6.2 分。
      let stemHe=null;
      const resolvedAttackerGans=new Set();
      if(focus==='gan' && natalPendingNonbranch.length){
        const boundPairs=[];
        natalGans.forEach((g,gi)=>{
          const p=PILLARS[gi];
          if(p==='day' || !STEM_HE_PAIR.has(plan.gan+g)) return;
          boundPairs.push({pillar:p,gan:g});
        });
        if(boundPairs.length){
          const isAttackerBound=e=>(e.evidence||[]).some(ev=>{
            const ps=ev.pillars||[], gs=ev.ten_gods||[], attackers=STEM_STRUCT_ATTACKER_GODS[e.relation_type]||[];
            if(!attackers.length) return false;
            return ps.some((p,i)=>gs[i]&&attackers.includes(gs[i])&&boundPairs.some(b=>b.pillar===p));
          });
          const resolved=natalPendingNonbranch.filter(isAttackerBound);
          resolved.forEach(e=>{
            (e.evidence||[]).forEach(ev=>{
              const ps=ev.pillars||[], gs=ev.ten_gods||[], attackers=STEM_STRUCT_ATTACKER_GODS[e.relation_type]||[];
              ps.forEach((p,i)=>{ if(gs[i]&&attackers.includes(gs[i])&&boundPairs.some(b=>b.pillar===p)) resolvedAttackerGans.add(ev.stems[i]); });
            });
          });
          if(resolved.length){
            const remaining=natalPendingNonbranch.filter(e=>!resolved.includes(e));
            stemHe={label:boundPairs.map(b=>plan.gan+b.gan+'五合').join('、'),
              pair:boundPairs.map(b=>plan.gan+b.gan),
              bound:boundPairs.map(b=>b.gan), bound_pillars:boundPairs.map(b=>b.pillar),
              resolved_attacker_gans:[...resolvedAttackerGans],
              resolved_events:resolved.map(evBrief), remaining_events:remaining.map(evBrief), suppressed:[]};
          }
        }
      }
      const branchResolvedN=(luckHe&&luckHe.resolved_events)?luckHe.resolved_events.length:0;
      const branchRemainingN=(luckHe&&luckHe.remaining_events)?luckHe.remaining_events.length:natalPendingBranch.length;
      const stemResolvedN=(stemHe&&stemHe.resolved_events)?stemHe.resolved_events.length:0;
      const stemRemainingN=(stemHe&&stemHe.remaining_events)?stemHe.remaining_events.length:natalPendingNonbranch.length;
      const resolvedAny=(branchResolvedN+stemResolvedN)>0;
      const allPendingResolved=branchRemainingN===0 && stemRemainingN===0;
      const effBases={...bases};
      // 结构变化按本半段解化后的结构状态重取中性基线（0.50 只作无正面时底分，不叠加）。
      if(resolvedAny && allPendingResolved && comp['6.1']===6) effBases.B_struct=0.5;
      if(resolvedAny && allPendingResolved && bingyao && bingyao.source==='secondary'){
        // 病去为愈：本半段合解全部未解中重度结构事件 → 病药记满分 1.00。
        effBases.B_bing=1;
      }
      if(geEl && els.has(geEl)) gEvents.push(['positive',`luck:${plan.index}:gj`]);
      // 若克格神的五行同时是相神候选（如偏印格用财、七杀格食神制杀、伤官配印、禄刃用官杀），按相神正面计，不判「克格神」
      const controlsGe = geEl && stepEls.some(e=>CONTROLS[e]===geEl && !xiangEls.has(e));
      if(controlsGe) gEvents.push(['negative',`luck:${plan.index}:gj`]);
      if(heu.geju.special_ge_info){
        const spJiHit=stepEls.find(e=>(heu.geju.special_ge_info.ji_els||[]).includes(e));
        if(spJiHit) gEvents.push(['negative',`luck:${plan.index}:special_ji:${spJiHit}`]);
      }
      if([...xiangEls].some(e=>els.has(e))) gEvents.push(['positive',`luck:${plan.index}:xiang`]);
      const favHits = favoredList.filter(e=>stepEls.includes(e));
      const favEl = favHits[0] || null;
      const favW = favEl ? tierWeight(favEl) : 0;
      if(favEl) fEvents.push(['positive',`luck:${plan.index}:favored:${favEl}`,favW]);
      if(stepEls.some(e=>disliked.has(e))) fEvents.push(['negative',`luck:${plan.index}:avoid`]);
      if(bingyao && bingyao.source==='geju_ji'){
        // 病药维度独立于日主喜用：半段五行与病神五行同气 → 增厚病势/病处加重（负面，仅五行同气间接助病，不表示地支直接作用于天干）；见药神五行 → 有药改善（正面）
        const bingHits=stepEls.filter(e=>bingyao.bing_elements.includes(e));
        const yaoHits=stepEls.filter(e=>bingyao.yao_elements.includes(e));
        if(bingHits.length) bEvents.push(['negative',`luck:${plan.index}:bing:${bingHits[0]}`]);
        if(yaoHits.length){
          const yEl=yaoHits[0], yW=bingyao.yao_weights[yEl] ?? 1;
          bEvents.push(['positive',`luck:${plan.index}:cure:${yEl}`,yW]);
        }
      } else {
        if(focus==='zhi') ['day','month'].forEach(p=>{
          if(CLASH.has(chart[p].zhi+plan.zhi)){
            const mit=heMitigation([plan.zhi, chart[p].zhi], 'zhi', hePool);
            pushHard(bEvents, `luck:${plan.index}:clash:${p}`, mit);
          }
        });
        if(favEl && !stepEls.some(e=>disliked.has(e)) && !bEvents.some(e=>e[0]==='negative') && effBases.B_bing<1) bEvents.push(['positive',`luck:${plan.index}:cure:${favEl}`,favW]);
      }
      // 天干五合绊住原局用神：调候用神 / 相神 / 格神 / 喜用透干被运干合绊 → 结构小损；调候、相神被合绊同时记病药受损
      if(focus==='gan'){
        const seenBind=new Set();
        natalGans.forEach((g,gi)=>{
          if(seenBind.has(g) || !STEM_HE_PAIR.has(plan.gan+g)) return;
          seenBind.add(g);
          const p=PILLARS[gi];
          const role=protectedStemRole(g,p);
          const isResolvedAttacker=resolvedAttackerGans.has(g);
          if(!role) return;
          if(isResolvedAttacker && (role.code==='tiaohou' || role.code==='xiang' || role.code==='ge')) return;
          sEvents.push(['penalty',`luck:${plan.index}:stem_he_bind:${p}:${role.code}`,STRUCT_MINOR_PENALTY,`${plan.gan}${g}五合：${role.label}被合绊`]);
          if(role.code==='tiaohou' || role.code==='xiang'){
            if(!isResolvedAttacker){
              bEvents.push(['negative',`luck:${plan.index}:yao_he_bind:${p}`,`${plan.gan}${g}五合：${role.label}被合绊`]);
              for(let bi=bEvents.length-1;bi>=0;bi--){ if(bEvents[bi][0]==='positive' && String(bEvents[bi][1]).includes(':cure:')) bEvents.splice(bi,1); }
            }
          }
        });
      }
      // 次要结构病：本半段五合解去一个天干结构事件时，记部分药（0.50）；仍有未解事件时不给满分。
      if(focus==='gan' && stemResolvedN>0 && bingyao && bingyao.source==='secondary' && !allPendingResolved &&
         !bEvents.some(e=>e[0]==='negative' || e[0]==='negative_half') &&
         !bEvents.some(e=>e[0]==='positive')){
        bEvents.push(['positive',`luck:${plan.index}:cure:stemhe`,0.5]);
      }
      // 结构变化：前5年天干半段计天干相冲/五合绊用神；后5年地支半段计地支六冲/六害、三刑/相刑、自刑；不重新取格
      if(focus==='gan'){
        const seenStems=new Set();
        natalGans.forEach(g=>{
          if(seenStems.has(g)) return;
          if(!STEM_CLASH.has(g+plan.gan)) return;
          seenStems.add(g);
          const ps=PILLARS.filter(p=>chart[p].gan===g);
          const isMonth=ps.includes('month');
          // 月干身份本身不等于格局：天干层面只有冲「透出的格神（非禄刃格）」或「透出的相神」才升级为格局受冲；
          // 禄刃格的格神就是日主本身，不把「冲日主」当作冲格神；冲普通月干/其余天干均按普通天干相冲小损。
          const isGeju=!!((geShen && geShen!==chart.day.gan && g===geShen) || xiangStems.has(g));
          const cp=isMonth ? 'month' : ps[0];
          const code=`luck:${plan.index}:stem_clash:${cp}:${isGeju?'geju':'minor'}`;
          const mit=heMitigation([plan.gan, g], 'gan', hePool);
          if(isGeju) pushHard(sEvents, code, mit);
          else pushPenalty(sEvents, code, STRUCT_CLASH_MINOR_PENALTY, mit);
        });
      }
      if(focus==='zhi'){
        const xingFullGroups=[];
        SAN_XING.forEach(group=>{
          if(!group.includes(plan.zhi)) return;
          const withLuckAll=group.every(z=> z===plan.zhi || natalZset.has(z));
          if(withLuckAll) xingFullGroups.push(group);
        });
        const inXingFullGroup=z=>xingFullGroups.some(g=>g.includes(z));
        // 六害优先检查：运支与原局某支成六害（如亥害申）。害月令/格神正根为硬负面且同时记病药受损；
        // 六害与其他冲刑同样按「有合先论合」：参与方有合仍计，但扣分按原档×0.5（硬负面记 negative_half）。
        const isXingPair=(a,b)=>XING_PAIR.some(([x,y])=>(x===a&&y===b)||(x===b&&y===a));
        const haiNatal=[...new Set(natalZhis.filter(z=>LIU_HAI.some(([a,b])=>(a===plan.zhi&&b===z)||(b===plan.zhi&&a===z))))];
        haiNatal.forEach(z=>{
          // 寅巳同属相刑兼六害：已有相刑/三刑计分时只计一次，不重复按六害扣分（申亥仅六害，正常计）
          if(inXingFullGroup(z) || inXingFullGroup(plan.zhi) || isXingPair(plan.zhi,z)) return;
          const imp=structureBranchImpact(z);
          const cp=PILLARS.find(pp=>chart[pp].zhi===z);
          const code=`luck:${plan.index}:struct_hai:${cp}:${imp.hard?'month':imp.code}`;
          const mit=heMitigation([plan.zhi, z], 'zhi', hePool);
          if(imp.hard) pushHard(sEvents, code, mit);
          else pushPenalty(sEvents, code, imp.tier===9?STRUCT_MINOR_PENALTY:imp.penalty, mit);
          if(imp.tier<=2.5){
            pushHard(bEvents, `luck:${plan.index}:hai_disease:${cp}`, mit);
            for(let bi=bEvents.length-1;bi>=0;bi--){ if(bEvents[bi][0]==='positive' && String(bEvents[bi][1]).includes(':cure:')) bEvents.splice(bi,1); }
          }
        });
        const clashNatal=[...new Set(natalZhis.filter(z=>CLASH.has(z+plan.zhi)))];
        clashNatal.forEach(z=>{
          if(inXingFullGroup(z)) return;
          const imp=structureBranchImpact(z);
          const cp=imp.hard ? 'month' : PILLARS.find(pp=>chart[pp].zhi===z);
          const code=`luck:${plan.index}:struct_clash:${cp}:${imp.hard?'month':imp.code}`;
          const mit=heMitigation([plan.zhi, z], 'zhi', hePool);
          if(imp.hard) pushHard(sEvents, code, mit);
          else pushPenalty(sEvents, code, imp.penalty, mit);
        });
        const xingFullHit=xingFullGroups.length>0;
        xingFullGroups.forEach(group=>{
          const natalHadAll=group.every(z=>natalZset.has(z));
          const gk=group.join('');
          const evCode=`luck:${plan.index}:${natalHadAll?'xing3_aggravate':'xing3'}:${gk}:${plan.zhi}`;
          const mit=heMitigation(group, 'zhi', hePool);
          if(group.includes(chart.month.zhi)) pushHard(sEvents, evCode, mit);
          else pushPenalty(sEvents, evCode, STRUCT_XING3_MINOR_PENALTY, mit);
        });
        if(!xingFullHit){
          XING_PAIR.forEach(([a,b])=>{
            if(plan.zhi!==a && plan.zhi!==b) return;
            const other=plan.zhi===a?b:a;
            if(!natalZset.has(other)) return;
            const cp=PILLARS.find(pp=>chart[pp].zhi===other);
            const mit=heMitigation([plan.zhi, other], 'zhi', hePool);
            pushPenalty(sEvents, `luck:${plan.index}:xing2:${plan.zhi}${other}:${cp||''}`, STRUCT_MINOR_PENALTY, mit);
          });
        }
        if(SELF_XING.includes(plan.zhi) && natalZset.has(plan.zhi)){
          const cnt=natalZhis.filter(z=>z===plan.zhi).length;
          const mit=heMitigation([plan.zhi], 'zhi', hePool);
          pushPenalty(sEvents, `luck:${plan.index}:self:${plan.zhi}:${cnt>=2?'1':'0'}`, STRUCT_MINOR_PENALTY, mit);
        }
      }
      if(favEl) sEvents.push(['positive',`luck:${plan.index}:struct_support:${favEl}`,favW]);
      const dims={ '格局维护':scoreLuckX(gEvents,effBases.B_gj), '日主喜用':scoreLuckX(fEvents,effBases.B_fit), '病药':scoreDiseaseX(bEvents,effBases.B_bing), '结构变化':scoreStructX(sEvents,effBases.B_struct) };
      const known=Object.values(dims).every(v=>typeof v==='number');
      const rawP=known ? Object.keys(DIM_WEIGHTS).reduce((s,k)=>s+DIM_WEIGHTS[k]*dims[k],0) : null;
      const p=rawP==null?null:Math.max(0,rawP);
      return {index:plan.index, focus, focus_label: focus==='gan'?'前5年·天干':'后5年·地支', element:activeEl, step_els:stepEls,
        gan:plan.gan, zhi:plan.zhi,
        start_age: focus==='gan' ? plan.start_age : plan.start_age+5,
        end_age: focus==='gan' ? plan.start_age+5 : plan.end_age,
        dims, p, effective_baselines:effBases, luck_he:luckHe, stem_he:stemHe,
        events:{'格局维护':gEvents,'日主喜用':fEvents,'病药':bEvents,'结构变化':sEvents}};
    }
    const steps=plans.map(plan=>{
      const gan_step=evalHalf(plan,'gan');
      const zhi_step=evalHalf(plan,'zhi');
      return {index:plan.index, gan:plan.gan, zhi:plan.zhi, start_age:plan.start_age, end_age:plan.end_age, mid_age:plan.start_age+5,
        gan_step, zhi_step, p_gan:gan_step.p, p_zhi:zhi_step.p,
        p: (gan_step.p!=null && zhi_step.p!=null) ? round((gan_step.p+zhi_step.p)/2,4) : null};
    });
    const baseMap={'格局维护':'B_gj','日主喜用':'B_fit','病药':'B_bing','结构变化':'B_struct'};
    const pPre = Object.values(bases).every(v=>typeof v==='number') ? Object.keys(DIM_WEIGHTS).reduce((s,k)=>s+DIM_WEIGHTS[k]*bases[baseMap[k]],0) : null;
    let total=0, wPre=0, wLuck=0, score=null, preContrib=0, luckContrib=0;
    if(pPre!=null){
      for(let m=0;m<660;m++){
        const age=(m+.5)/12; const w=ageWeight(age); if(!w) continue;
        if(age < startAge){ wPre+=w; total+=w*pPre; continue; }
        const st=steps.find(s=>s.start_age<=age && age<s.end_age);
        const half=st ? (age < st.mid_age ? st.gan_step : st.zhi_step) : null;
        const p=half ? half.p : null;
        if(p==null){ total=null; break; }
        wLuck+=w; total+=w*p;
      }
      if(total!=null){ score=total/AGE_WEIGHT_SUM*25; preContrib=wPre*pPre/AGE_WEIGHT_SUM*25; luckContrib=(total-wPre*pPre)/AGE_WEIGHT_SUM*25; }
    }
    return {score, steps, baselines:bases, luck_start:luckStart, start_age:startAge, contribution_breakdown:{W_pre:round(wPre,1), W_luck:round(wLuck,1), pre_start_contribution:round(preContrib,3), luck_incremental_contribution:round(luckContrib,2), p_pre:pPre==null?null:round(pPre,3)}, favored_used:[...favored], favored_tiers:favoredList.map((el,i)=>({rank:i+1,element:el,weight:FAV_TIER_WEIGHTS[i]??FAV_TIER_WEIGHTS[FAV_TIER_WEIGHTS.length-1]})), tier_weights:FAV_TIER_WEIGHTS.slice(), struct_minor_penalty:STRUCT_MINOR_PENALTY, struct_penalties:{clash:STRUCT_CLASH_MINOR_PENALTY,xing3:STRUCT_XING3_MINOR_PENALTY,xing2:STRUCT_MINOR_PENALTY,self:STRUCT_MINOR_PENALTY}, split:'gan5_zhi5', split_note:'每步大运前5年只看天干五行、后5年只看地支五行，分别按四维得 p_gan/p_zhi，再按年龄月权重汇总', formula:'Σ(age_weight × 该年龄所在半段 p)/499.2 × 25 (j=0 pre-start baseline)', sex};
  }

  // ---------- 7 B1–B7 ----------
  function lunarDateFromSolar(parts){
    const ed=epochDayFromYMD(parts.y,parts.m,parts.d);
    const i=lowerBound(lunarDays, ed)-1;
    if(i<0) throw new Error('农历表范围不足');
    const st=lunarStarts[i];
    return {year:st[1], month:st[2], day:ed-st[0]+1, leap:!!st[3]};
  }
  function evaluateZeriJS(chart, physicalEpoch, wallCivil, parentBranches, errorMin){
    const items={};
    const rawParents=Array.isArray(parentBranches)?parentBranches:[];
    const hit=(id,pen,ev)=>{items[id]={status:'hit', penalty:pen, evidence:ev};};
    const miss=(id,ev=[])=>{items[id]={status:'not_hit', penalty:0, evidence:ev};};
    const dayZ=chart.day.zhi, yearZ=chart.year.zhi, monthZ=chart.month.zhi, dayP=chart.day.gan+chart.day.zhi;
    if(CLASH.has(dayZ+yearZ)) hit('B1',-15,[`日支${dayZ}冲年支${yearZ}`]); else miss('B1');
    if(CLASH.has(dayZ+monthZ)) hit('B2',-12,[`日支${dayZ}冲月支${monthZ}`]); else miss('B2');
    const cp=partsFromWall(wallCivil); const localDate=Date.UTC(cp.y,cp.m-1,cp.d)/86400000;
    const ev3=[]; let b3=false;
    termsBetween(physicalEpoch-40*86400, physicalEpoch+40*86400).forEach(t=>{
      const lp=partsFromWall(t.time+8*3600); const td=Date.UTC(lp.y,lp.m-1,lp.d)/86400000;
      if(['春分','秋分','夏至','冬至'].includes(t.name) && td-1===localDate){ b3=true; ev3.push(`${t.name}前一日（四离）`); }
      if(['立春','立夏','立秋','立冬'].includes(t.name) && td-1===localDate){ b3=true; ev3.push(`${t.name}前一日（四绝）`); }
    });
    if(b3) hit('B3',-10,ev3); else miss('B3');
    const ld=lunarDateFromSolar(cp);
    if(YANG_GONG.has(`${ld.month}-${ld.day}`)) hit('B4',-8,[`农历${ld.month}月${ld.day}日`]); else miss('B4');
    if(SHI_E.has(dayP)) hit('B5',-8,[`日柱${dayP}`]); else miss('B5');
    if(rawParents.filter(Boolean).length){
      const cl=[]; rawParents.forEach((b,idx)=>{ if(b && CLASH.has(dayZ+b)) cl.push(`日支${dayZ}冲${idx===0?'父亲':'母亲'}年支${b}`); });
      if(cl.length) hit('B6',-10,cl); else miss('B6');
    } else items['B6']={status:'not_applicable', penalty:0, evidence:['未提供父母年支']};
    // B7: candidate_interval [t-error, t+error) left-closed right-open; any solar term
    const w0=physicalEpoch-errorMin*60, w1=physicalEpoch+errorMin*60; const ev7=[]; let b7=false;
    termsBetween(w0, w1+1).forEach(t=>{ if(t.time>=w0 && t.time<w1){ b7=true; ev7.push({term:t.name, term_local:fmtWall(t.time+8*3600,true), window_end:fmtWall(w1+8*3600)}); }});
    if(b7) hit('B7',-8,ev7.map(e=>`${e.term} ${e.term_local}`)); else miss('B7');
    const folk=Math.max(-20,['B1','B2','B3','B4','B5','B6'].reduce((s,id)=>s+(items[id].status==='hit'?items[id].penalty:0),0));
    const b7Pen=items.B7.status==='hit'?items.B7.penalty:0;
    const total=Math.max(-28,folk+b7Pen);
    return {items, zeri_total:total, unknown:false, folk_subtotal:folk, b7_penalty:b7Pen, lunar:ld,
      inputs:{error_minutes:errorMin, father_branch:rawParents[0]||'', mother_branch:rawParents[1]||'', parent_branches:rawParents.filter(Boolean).slice()}};
  }

  // ---------- 主计算 ----------
  function computeAll(input){
    const dateTime=input.dateTime; const rawTT=input.timeType || 'civil'; const timeType=(rawTT==='civil')?'civil':'true_solar'; // civil | true_solar（兼容 trueSolar 别名）
    const lon = Number(input.longitude != null ? input.longitude : 121.47);
    const sex = ['male','female'].includes(input.sex) ? input.sex : null;
    const parents = (input.parentBranches||[]).filter(Boolean);
    const errorMin = Number(input.errorMinutes != null ? input.errorMinutes : 30);
    if(!Number.isFinite(lon) || lon < 60 || lon > 150) throw new Error('经度需在 60–150°E 之间');
    if(!Number.isFinite(errorMin) || errorMin < 0 || errorMin > 120) throw new Error('误差分钟需在 0–120 之间');
    const parts=parseInputLocal(dateTime);
    const inputWall=wallFromParts(parts);
    let civilWall, offset;
    if(timeType==='civil'){
      civilWall=inputWall;
      offset=solarTimeOffsetMin(parts, lon);
    } else {
      // true solar -> Beijing civil: iterate inverse
      let cw=inputWall;
      for(let i=0;i<3;i++){
        const cp=partsFromWall(cw); const off=solarTimeOffsetMin(cp, lon); cw=inputWall - off.totalMin*60;
      }
      civilWall=Math.round(cw); offset=solarTimeOffsetMin(partsFromWall(civilWall), lon);
    }
    const trueWall=Math.round(timeType==='civil' ? civilWall + offset.totalMin*60 : inputWall);
    const physicalEpoch=civilWall - 8*3600;
    if(parts.y<1901 || parts.y>2099) throw new Error('当前演示支持 1901–2099 年');
    const civilParts=partsFromWall(civilWall), trueParts=partsFromWall(trueWall);
    const primaryWall = timeType==='civil' ? civilWall : trueWall;
    const altWall = timeType==='civil' ? trueWall : civilWall;
    let chart=buildChart(physicalEpoch, primaryWall);
    const altChart=buildChart(physicalEpoch, altWall);
    let chartOverrideUsed=false;
    if(input.chartOverride && typeof input.chartOverride==='object'){
      const over={}; let ok=true;
      for(const k of PILLARS){
        const q=input.chartOverride[k];
        if(!q || STEMS.indexOf(q.gan)<0 || BRANCHES.indexOf(q.zhi)<0){ ok=false; break; }
        over[k]={gan:q.gan, zhi:q.zhi};
      }
      if(ok){ chart=over; chartOverrideUsed=true; }
    }
    const pillarDivergent=chartOverrideUsed ? false : (chartString(chart)!==chartString(altChart));
    const rootOf=makeRootCalculator(chart);
    const heu=analyzeHeuristicCore(chart, rootOf);
    const supportSet=new Set();
    ['year','month','hour'].forEach(p=>supportSet.add(STEM_EL[chart[p].gan]));
    PILLARS.forEach(p=>HIDDEN[chart[p].zhi].forEach(([g])=>supportSet.add(STEM_EL[g])));
    (heu.branch_hua||[]).forEach(el=>{ if(el) supportSet.add(el); });
    (heu.gan_hua||[]).forEach(el=>{ if(el) supportSet.add(el); });
    const geju=evaluateGejuJS(heu);
    const peihe=evaluatePeiheJS(chart, geju, heu, rootOf);
    const xiyongFusion=computeXiyongFusion(physicalEpoch, chart, heu, geju, rootOf, input.schoolPreference);
    heu.favored=xiyongFusion.favored.slice();
    heu.disliked=xiyongFusion.disliked.slice();
    heu.xiyong_fusion=xiyongFusion;
    const dm=evaluateDaymasterJS(geju, heu, supportSet);
    const tiaohou=evaluateTiaohouJS(chart, physicalEpoch, rootOf);
    const gejuDetail = Object.assign({}, heu.geju, {resolved_state:geju.resolved_state, score:geju.score, score_table:GE_SCORE, ge_evaluable:geju.geju_evaluable});
    const baziDetail = buildBaziDetail(chart);
    const strengthDetail = {tag:heu.tag, day_root:round(heu.dayRoot,4), day_root_level:heu.day_root_level, day_root_label:heu.day_root_label,
      support:heu.support, surface:heu.surface, day_el:heu.dayEl, resource_el:heu.resourceEl,
      F:heu.F, K:heu.K, share_f:heu.share_f, share_k:heu.share_k, ratio_fk:heu.ratio_fk,
      season_factors:heu.season_factors, stem_items:heu.stem_items, branch_items:heu.branch_items, he_groups:heu.he_groups||[],
      support_factors:[], day_root_evidence:heu.day_root_evidence, thresholds:heu.thresholds,
      rules_version:heu.wangshuai_rules_version, cong_info:heu.cong_info};
    // 5.2 岁运喜用：与原局同源，均采用三派方向融合结果（不再另设冬夏补足近似）
    heu.luckFavored=xiyongFusion.favored.slice();
    heu.luckDisliked=xiyongFusion.disliked.filter(el=>!heu.luckFavored.includes(el));
    const thEntryForLuck=getTiaohouEntry(chart.day.gan, chart.month.zhi, physicalEpoch);
    const favoredDetail = {
      benming: heu.favored.slice(), luck: heu.luckFavored.slice(), tiers: heu.luckFavored.map((el,i)=>({rank:i+1,element:el,weight:FAV_TIER_WEIGHTS[i]??FAV_TIER_WEIGHTS[FAV_TIER_WEIGHTS.length-1]})), tier_weights:FAV_TIER_WEIGHTS.slice(),
      tiaohou_els: xiyongFusion.tiaohou_els.slice(),
      winter_summer: xiyongFusion.winter_summer, fill: xiyongFusion.fuyi_favored.slice(), fill_mode:'direction_fusion',
      disliked: heu.disliked.slice(), luck_disliked: heu.luckDisliked.slice(), day_el: heu.dayEl, resource_el: heu.resourceEl, tag: heu.tag,
      tiaohou_primary: (thEntryForLuck&&thEntryForLuck.gen&&thEntryForLuck.gen[0]) || null,
      tiaohou_candidates: (thEntryForLuck&&thEntryForLuck.gen)||[],
      fusion: xiyongFusion
    };
    // 4.5 exclude ge_shen/xiang_shen carrier stems nodes
    const roleStems=new Set([heu.geju.ge_shen, ...heu.geju.xiang_shen_list]);
    const excluded=new Set(); PILLARS.forEach(p=>{ if(roleStems.has(chart[p].gan)) excluded.add(`${p}.stem.${chart[p].gan}`); });
    let flow=evaluateFlow(chart, rootOf, excluded, input.samePillarPolicy || 'allow');
    if(!flow.nodes.length) flow=evaluateFlow(chart, rootOf, new Set(), input.samePillarPolicy || 'allow');
    const elementShares=(()=>{ const by={}; [...(heu.stem_items||[]), ...((heu.branch_items||[]).flatMap(b=>b.items||[]))].forEach(it=>{ if(!it||!it.element) return; by[it.element]=(by[it.element]||0)+(Number(it.contribution)||0); }); const total=Object.values(by).reduce((a,b)=>a+b,0); const shares={}; if(total>0) Object.keys(by).forEach(k=>{shares[k]=by[k]/total;}); return shares; })();
    const events=buildEventsJS(chart, heu.favored, {shares:elementShares, season:heu.season_factors||{}, rootOf, tag:heu.tag, dayRoot:heu.dayRoot, geju:heu.geju, sex, isCong: !!(heu.geju&&(heu.geju.is_cong||heu.geju.is_fake_cong))});
    const s61=score61(events), s62=score62(events, sex, chart);
    const rules63=buildSpecialRulesJS(chart, flow.flow_state, rootOf);
    const s63=score63(rules63);
    const geQualityShadow=computeGeQualityShadowJS(geju, peihe, gejuDetail, s61, s62, events);
    const coreParts={'4.1':geju.score,'4.2':peihe.score,'4.3':dm.score,'4.4':tiaohou.score};
    const coreScore=Object.values(coreParts).reduce((s,v)=>s+(v==null?0:v),0);
    const altTrack=(peihe.detail&&peihe.detail.alt_track)||null;
    const altCoreParts={
      '4.1': altTrack&&altTrack.alt_geju_score!=null ? altTrack.alt_geju_score : geju.score,
      '4.2': altTrack ? altTrack.alt_peihe_score : peihe.score,
      '4.3': dm.score, '4.4': tiaohou.score
    };
    const altCoreTotal=Object.values(altCoreParts).reduce((s,v)=>s+(v==null?0:v),0);
    const flowBonus=flow.score==null?0:flow.score; // 4.5 整体流通改为额外加分，不占 100 分基础盘
    const suppParts={'6.1':s61.score==='unknown'?null:s61.score,'6.2':s62.score==='unknown'?null:s62.score,'6.3':s63.score==='unknown'?null:s63.score};
    const suppScore=Object.values(suppParts).reduce((s,v)=>s+(v==null?0:v),0);
    const comp={'4.3':dm,'6.1':suppParts['6.1'],'6.2':suppParts['6.2'],'6.3':suppParts['6.3']};
    const veto=evaluateVetoJS(chart, geju, heu, rootOf);
    const luckStart=computeLuckStartJS(physicalEpoch, chart.year.gan, sex);
    const bingyao=buildBingyaoFacts(chart, heu, comp, events, rootOf);
    const luck=evaluateLuckJS(chart, heu, geju, sex, comp, events, luckStart, bingyao);
    if(luck && luck.steps){
      luck.steps.forEach(st => {
        st.gan_ten_god = tenGod(chart.day.gan, st.gan);
        st.zhi_main_qi = BRANCH_MAIN_QI[st.zhi];
        st.zhi_ten_god = tenGod(chart.day.gan, st.zhi_main_qi);
        st.hidden = HIDDEN[st.zhi].map(([g,lv])=>({gan:g, level:lv, el:STEM_EL[g], ten_god:tenGod(chart.day.gan, g)}));
        st.shensha = shenshaForTarget(st.gan, st.zhi, chart);
      });
      luck.direction_basis = {year_gan:chart.year.gan, year_yang:(STEMS.indexOf(chart.year.gan)%2===0), sex:sex||null};
    }
    const yonghenDiagnosis=computeYonghenDiagnosisJS({chart,heu,geju,gejuDetail,peihe,dm,tiaohou,xiyong:xiyongFusion,luck,rootOf});
    const zeri=evaluateZeriJS(chart, physicalEpoch, civilWall, input.parentBranches, errorMin);
    const shenshaAdj=evaluateShenshaAdjust(baziDetail);
    const PART_LABELS={'4.1':'格局成败','4.2':'格局配合','4.3':'日主适配','4.4':'调候质量','4.5':'整体流通','5.2':'岁运适配','6.1':'格局外协调','6.2':'关键干支结构','6.3':'特殊结构保护','veto':'否决检查'};
    const unknownParts=[];
    Object.entries(coreParts).forEach(([k,v])=>{ if(v==null) unknownParts.push(k); });
    Object.entries(suppParts).forEach(([k,v])=>{ if(v==null) unknownParts.push(k); });
    if(luck.score==null) unknownParts.push('5.2');
    if(veto.overall==='unknown') unknownParts.push('veto');
    if(pillarDivergent) unknownParts.push('pillar_divergent_info');
    const missingParts=unknownParts.filter(k=>k!=='pillar_divergent_info');
    let rawLow=coreScore+suppScore+(luck.score!=null?luck.score:0);
    let rawHigh=coreScore+suppScore+(luck.score!=null?luck.score:25);
    const missingHigh={'4.1':20,'4.2':12,'4.3':12,'4.4':10,'6.1':6,'6.2':8,'6.3':4};
    unknownParts.forEach(k=>{ if(missingHigh[k]) rawHigh+=missingHigh[k]; });
    rawLow=clamp(rawLow,0,100); rawHigh=clamp(rawHigh,0,100);
    const r12Track=buildR12Track({
      diagnosis:yonghenDiagnosis, legacyCore:coreParts, peihe, dm, suppScore, luck, veto,
      zeri, shensha:shenshaAdj, flowBonus, unknownParts:missingParts
    });
    let postLow,postHigh,finalLow,finalHigh,singleEligible;
    if(veto.overall==='unknown'){
      // V3 待确认时封顶上限未知，但任何否决组合的最高上限不超过 100、最低不低于 45（3 项触发=45）；
      // 先给出保守且自洽的基础区间，再与正常分支一样计入择日、神煞、流通调整。
      postLow=Math.min(rawLow,45); postHigh=Math.min(rawHigh,100);
      finalLow=clamp(postLow+zeri.zeri_total+shenshaAdj.score+flowBonus,0,100);
      finalHigh=clamp(postHigh+zeri.zeri_total+shenshaAdj.score+flowBonus,0,100); singleEligible=false;
    } else {
      postLow=Math.min(rawLow,veto.cap); postHigh=Math.min(rawHigh,veto.cap);
      finalLow=clamp(postLow+zeri.zeri_total+shenshaAdj.score+flowBonus,0,100); finalHigh=clamp(postHigh+zeri.zeri_total+shenshaAdj.score+flowBonus,0,100);
      singleEligible=unknownParts.filter(k=>k!=='pillar_divergent_info').length===0;
    }
    const researchEligible=singleEligible;
    // 三轨口径。命局质量分 = 原局 + 岁运 + 结构补充 + 整体流通（不含神煞与择日）；
    // 择日分 = B1–B7 独立记账；final/comprehensive 保留择时排序旧口径（命局+神煞+择日）；
    // natal_low/high 为八字单盘展示口径，只含命局质量+神煞，不含择日。
    const mingjuLow=clamp(postLow+flowBonus,0,100);
    const mingjuHigh=clamp(postHigh+flowBonus,0,100);
    const natalLow=clamp(postLow+shenshaAdj.score+flowBonus,0,100);
    const natalHigh=clamp(postHigh+shenshaAdj.score+flowBonus,0,100);
    const tracks={
      mingju_quality_low:mingjuLow, mingju_quality_high:mingjuHigh,
      zeri_score:zeri.zeri_total,
      comprehensive_low:finalLow, comprehensive_high:finalHigh,
      natal_low:round(natalLow,2), natal_high:round(natalHigh,2),
      note:'命局质量分=原局+岁运+结构补充+整体流通（否决后，不含神煞与择日）；择日分=B1–B7 独立记账；综合分=命局+神煞+择日（择时排序口径）；natal_low/high=命局质量+神煞，不含择日。'
    };
    const timeInfo={
      input_type:timeType, input_time:fmtWall(inputWall), longitude:lon,
      city:input.city||null, civil_time:fmtWall(civilWall), true_solar_time:fmtWall(trueWall),
      civil_time_exact:fmtWall(civilWall,true), true_solar_time_exact:fmtWall(trueWall,true),
      longitude_offset_min:round(offset.lonMin,2), eot_min:round(offset.eotMin,2), total_offset_min:round(offset.totalMin,2),
      primary_clock: timeType==='civil' ? 'civil' : 'true_solar',
      primary_time_used:fmtWall(primaryWall),
      formula:'真太阳时 = 北京时间 + 4分钟 × (经度 − 120°) + 均时差',
      eot_model:'NOAA 均时差近似',
      year_month_basis:'年柱/月柱按北京时间节气瞬间；日柱/时柱按所选排盘口径时刻',
      alternative_pillars:chartString(altChart), primary_pillars:chartString(chart), pillar_divergent:pillarDivergent
    };
    const paipanMeta={
      '八字':chartString(chart), '日主':chart.day.gan, '性别':sex || 'unknown',
      '公历（北京时间）':fmtWall(civilWall), '真太阳时':fmtWall(trueWall), '小时柱口径':timeInfo.primary_clock,
      '排盘时刻':fmtWall(primaryWall), '农历':(()=>{try{const l=lunarDateFromSolar(partsFromWall(civilWall));return `${l.year}年${l.leap?'闰':''}${l.month}月${l.day}日`;}catch(e){return '—';}})()
    };
    const geStateText= geju.score==null ? '格局待定' : geju.resolved_state;
    let expGeju;
    if(geStateText==='成格无破') expGeju='传统子平规则下，该时间对应命盘的格局结构成立且未见明显破格条件。';
    else if(geStateText==='成中有败') expGeju='传统子平规则下，该时间对应命盘的格局结构基本成立，但存在需要留意的破格因素。';
    else if(isRescueStatus(geStateText)) expGeju='传统子平规则下，该时间对应命盘的格局结构有受损迹象，但原局存在救应条件。';
    else if(geStateText==='真破格') expGeju='传统子平规则下，该时间对应命盘存在格局破格条件；这只属于传统民俗解释，不是医学结论。';
    else expGeju='该时间对应命盘的格局状态在现有传统规则下尚未完全确定。';
    const tState = tiaohou.primary_state==='透干' ? '透干' : tiaohou.primary_state==='仅藏' ? '藏于地支' : '原局不见';
    const tiaohouText = tiaohou.primary && tiaohou.primary!=='—' ? `按《穷通宝鉴》逐月取用口径，该命盘调候首用为“${tiaohou.primary}”，原局状态为“${tState}”；这是传统调候规则说明，不代表健康判断。` : '当前调候表未找到对应条目，暂不作调候说明。';
    const flowText = flow.flow_state==='valid_cycle' ? '传统五行生克规则下，该命盘可见一个完整的五行相生循环。' : flow.flow_state==='valid_chain' ? '传统五行生克规则下，该命盘可见一条相生流通链。' : '传统五行生克规则下，该命盘未形成连续的相生流通结构。';
    const ruleChecks=[];
    if(veto.statuses.V1.status==='triggered') ruleChecks.push('命中 V1：月令调候严重不足（产品采用的特定传统口径）。');
    if(veto.statuses.V2.status==='triggered') ruleChecks.push('命中 V2：日主判为身弱且根气为 0。');
    if(veto.statuses.V3.status==='triggered') ruleChecks.push('命中 V3：格局硬伤（真破格）。');
    if(!ruleChecks.length) ruleChecks.push('未命中预设的三条传统否决规则。');
    const unknownNotes=missingParts.length ? [`以下分项所需信息不足或规则未覆盖，暂不能确定：${missingParts.map(k=>PART_LABELS[k]||k).join('、')}。${missingParts.includes('5.2')&&!sex?'（未提供性别，岁运顺逆无法确定。）':''}只作规则说明，不作评价结论。`] : [];
    const schoolDiffs=['不同子平流派对格局取格、旺衰与调候可能存在差异；本说明采用系统登记的一种公开规则口径，不代表所有流派共识。','本版日主适配的旺衰采用 bazixiyong V1.3.2 的 F/K 能量账核心口径（季节系数、藏干分层、冲折、根档分档）；格局成败与格局配合的取格和忌神表对照 bazixiyong geju.py。旺衰能量账已移植三会/三合/五合/六合（含合绊、合化置换、恋根校验）与四库开库；正格取格仍按原局藏干十神、未随合化置换，外格（化气/从格/专旺/两气成象）按 Step1.5 优先顺序另判并按顺势喜忌计分；边缘命例可能与参考实现有差异。'];
    if(pillarDivergent) schoolDiffs.push(`你选择的${timeType==='true_solar'?'真太阳时':'民用时'}口径与另一口径得到不同四柱（所选：${chartString(chart)}；另一口径：${chartString(altChart)}）。本说明仅按所选口径展示，请核对时间口径与出生地经度。`);
    const explain={
      schema:'single_time_explainer_v3.1', mode:'single_time_explainer', confirmed_time:paipanMeta['公历（北京时间）'],
      four_pillars:chartString(chart), geju_explanation:expGeju, tiaohou_explanation:tiaohouText, flow_explanation:flowText,
      luck_note:'传统岁运规则只用于内部研究口径；家长端不展示评分、分项或候选比较。',
      rule_checks:ruleChecks,
      school_differences:schoolDiffs,
      data_status: unknownNotes.length ? '部分未确定' : '完整', unknown_notes:unknownNotes,
      disclaimer:'本说明只解释医院已确定（或你输入）时间的传统民俗规则含义，不是医学评估，不预测孩子健康、寿命、财富或幸福；不能作为要求医生调整手术时间的理由。手术时间由医生按医疗需要决定。'
    };
    const out={
      schema:'pure_frontend_realtime_v3.1', engine:'js-realtime-v3.1', chart, chartText:chartString(chart),
      time_info:timeInfo, paipan_meta:paipanMeta, bazi_core:{tag:heu.tag, day_root:heu.dayRoot, day_root_level:heu.day_root_level, F:heu.F, K:heu.K, share_f:heu.share_f, support:heu.support, main_ge_name:heu.geju.main_ge_name, geju_status:heu.geju.ge_status, ge_variant:heu.geju.ge_variant, favored:heu.favored, disliked:heu.disliked, adapter:'JS_WS_FK_v1.3.2', wangshuai_note:heu.wangshuai_note},
      facts:{day_master_root:rootOf(heu.dayEl, chart.day.gan).root_level, clashed_pairs:clashedPairs(chart)},
      bazi_detail:baziDetail, strength_detail:strengthDetail, geju_detail:gejuDetail, favored_detail:favoredDetail, bingyao_detail:bingyao,
      four:{'4.1':geju,'4.2':peihe,'4.3':dm,'4.4':tiaohou,'4.5':flow},
      six:{'6.1':s61.detail,'6.2':s62.detail,'6.3':s63.detail},
      flow_bonus:flowBonus,
      ge_quality_shadow:geQualityShadow,
      yonghen_diagnosis:yonghenDiagnosis,
      r12_track:r12Track,
      events, special_rules:rules63,
      veto, luck, zeri, shensha:shenshaAdj,
      scores:{
        core_total:coreScore, core_parts:coreParts, alt_core_total:altCoreTotal, alt_core_parts:altCoreParts, alt_track:altTrack,
        r12_core_total:r12Track.core_total, r12_core_parts:r12Track.parts, r12_track:r12Track,
        luck_total:luck.score, supplement_total:suppScore, supplement_parts:suppParts,
        raw_quality_low:rawLow, raw_quality_high:rawHigh, post_veto_low:postLow, post_veto_high:postHigh,
        final_low:finalLow, final_high:finalHigh, natal_low:round(natalLow,2), natal_high:round(natalHigh,2),
        single_score_display_eligible:singleEligible, research_comparison_eligible:researchEligible,
        tracks,
        ge_quality_shadow: geQualityShadow,
        yonghen_diagnosis: yonghenDiagnosis,
        zeri, shensha_total:shenshaAdj.score, flow_bonus:flowBonus
      },
      unknown_parts:unknownParts,
      flags:{sex_unknown:!sex, veto_unknown:veto.overall==='unknown', state_space_overflow:false, pillar_divergent:pillarDivergent, research_only:true,
        r10_dual_track:R10_FLAGS.dual_track_shadow, r10_used_in_total:R10_FLAGS.alt_used_in_total,
        r12_yonghen_diagnosis:true, r12_dual_track:R12_FLAGS.dual_track, r12_used_in_total:R12_FLAGS.apply_to_total},
      explain
    };
    return out;
  }
  // ---------- 四柱 -> 同八字代表时刻（用于直接输入八字时的评分） ----------
  function findTimeForChart(targetChart, options){
    options = options || {};
    const pillarNames = ['year','month','day','hour'];
    const target = {};
    for(const k of pillarNames){
      const q = targetChart && targetChart[k];
      if(!q || STEMS.indexOf(q.gan) < 0 || BRANCHES.indexOf(q.zhi) < 0) return {found:false, error:'四柱格式不正确'};
      target[k] = {gan:q.gan, zhi:q.zhi};
    }
    // 干支规则前置校验（与 UI parseChartInput 同口径）：四柱阴阳相配（属六十甲子）、月干随年干五虎遁、时干随日干五鼠遁（子时兼容晚子时）
    for(const k of pillarNames){
      if((STEMS.indexOf(target[k].gan) % 2) !== (BRANCHES.indexOf(target[k].zhi) % 2)) return {found:false, error:`四柱组合不符合干支规则：${ROLE_CN[k]} ${target[k].gan}${target[k].zhi} 阴阳不配，不是有效干支`};
    }
    {
      const ygi = STEMS.indexOf(target.year.gan), mzi = BRANCHES.indexOf(target.month.zhi);
      const expectM = ((ygi % 5) * 2 + 2 + (mzi - 2 + 12) % 12) % 10;
      if(STEMS.indexOf(target.month.gan) !== expectM) return {found:false, error:`四柱组合不符合干支规则：${target.year.gan}${target.year.zhi} 年 ${target.month.zhi} 月的月干应为 ${STEMS[expectM]}${target.month.zhi}`};
    }
    {
      const dgi = STEMS.indexOf(target.day.gan), hzi = BRANCHES.indexOf(target.hour.zhi), hgi = STEMS.indexOf(target.hour.gan);
      const expectH = ((dgi % 5) * 2 + hzi) % 10;
      const lateZiOk = hzi === 0 && hgi === (((dgi + 1) % 10) % 5 * 2) % 10;
      if(hgi !== expectH && !lateZiOk) return {found:false, error:`四柱组合不符合干支规则：${target.day.gan}${target.day.zhi} 日 ${target.hour.zhi} 时的时干应为 ${STEMS[expectH]}${target.hour.zhi}`};
    }
    const targetStr = pillarNames.map(k=>target[k].gan+target[k].zhi).join(' ');
    const sampleByZhi = {
      子:[{key:'zi_early',hh:0,mi:30},{key:'zi_late',hh:23,mi:30}],
      丑:[{key:'chou',hh:2,mi:0}], 寅:[{key:'yin',hh:4,mi:0}], 卯:[{key:'mao',hh:6,mi:0}],
      辰:[{key:'chen',hh:8,mi:0}], 巳:[{key:'si',hh:10,mi:0}], 午:[{key:'wu',hh:12,mi:0}],
      未:[{key:'wei',hh:14,mi:0}], 申:[{key:'shen',hh:16,mi:0}], 酉:[{key:'you',hh:18,mi:0}],
      戌:[{key:'xu',hh:20,mi:0}], 亥:[{key:'hai',hh:22,mi:0}]
    };
    const chartAtTrueSolar120 = wallSec => {
      // 与 computeAll({timeType:'true_solar', longitude:120}) 完全同口径
      let cw = wallSec;
      for(let i=0;i<3;i++){
        const off = solarTimeOffsetMin(partsFromWall(cw), 120).totalMin;
        cw = wallSec - off*60;
      }
      cw = Math.round(cw);
      return buildChart(cw - 8*3600, Math.round(wallSec));
    };
    // 先按年柱筛出候选公历年份（年柱跨立春，故额外纳入下一年的 1–2 月；自 1900 年起筛，覆盖 1901 年立春前仍属上一年年柱的日期）
    const yearSet = new Set();
    for(let y=1900;y<=2099;y++){
      const yp = yearPillar(wallFromParts({y, m:7, d:1, hh:12, mi:0, ss:0}));
      if(yp.gan===target.year.gan && yp.zhi===target.year.zhi){ if(y>=1901) yearSet.add(y); if(y+1>=1901 && y+1<=2099) yearSet.add(y+1); }
    }
    const matches = [];
    const seenDates = new Set();
    const hourSamples = sampleByZhi[target.hour.zhi] || [];
    for(const y of [...yearSet].sort((a,b)=>a-b)){
      const yStart = wallFromParts({y,m:1,d:1,hh:12,mi:0,ss:0});
      const yEnd = wallFromParts({y,m:12,d:31,hh:12,mi:0,ss:0});
      for(let w=yStart; w<=yEnd; w+=86400){
        const p = partsFromWall(w);
        const ds = `${p.y}-${pad2(p.m)}-${pad2(p.d)}`;
        if(seenDates.has(ds)) continue;
        seenDates.add(ds);
        const dp = dayPillar(w);
        if(dp.gan!==target.day.gan || dp.zhi!==target.day.zhi) continue;
        for(const sm of hourSamples){
          const sw = wallFromParts({y:p.y,m:p.m,d:p.d,hh:sm.hh,mi:sm.mi,ss:0});
          const ch = chartAtTrueSolar120(sw);
          if(chartString(ch) === targetStr){
            const dow = new Date(Date.UTC(p.y,p.m-1,p.d)).getUTCDay();
            matches.push({date:ds, sample:`${pad2(sm.hh)}:${pad2(sm.mi)}`, key:sm.key, year:p.y, weekday:'周'+'日一二三四五六'[dow]});
          }
        }
      }
    }
    if(!matches.length){
      // 极少数合法四柱落在 199 年窗口之外：取同岁运年柱/月柱的日期作为近似参考时刻，配 chartOverride 直接按目标四柱评分
      let anchor=null;
      outer:
      for(const y of [...yearSet].sort((a,b)=>a-b)){
        const yStart = wallFromParts({y,m:1,d:1,hh:12,mi:0,ss:0});
        const yEnd = wallFromParts({y,m:12,d:31,hh:12,mi:0,ss:0});
        for(let w=yStart; w<=yEnd; w+=86400){
          const p = partsFromWall(w);
          const chart = chartAtTrueSolar120(w);
          if(chart.year.gan===target.year.gan && chart.year.zhi===target.year.zhi &&
             chart.month.gan===target.month.gan && chart.month.zhi===target.month.zhi){
            anchor = {date:`${p.y}-${pad2(p.m)}-${pad2(p.d)}`, year:p.y};
            break outer;
          }
        }
      }
      if(!anchor){
        return {found:false, error:'在 1901–2099 年内未找到该四柱的参考时刻，请检查四柱组合是否符合干支规则。'};
      }
      const sm = hourSamples[0];
      const dow = new Date(Date.UTC(anchor.year, Number(anchor.date.slice(5,7))-1, Number(anchor.date.slice(8,10)))).getUTCDay();
      return {found:true, approximate:true, date:anchor.date, sample:`${pad2(sm.hh)}:${pad2(sm.mi)}`, key:sm.key,
        dateTime:`${anchor.date}T${pad2(sm.hh)}:${pad2(sm.mi)}`, weekday:'周'+'日一二三四五六'[dow], year:anchor.year,
        candidate_count:1, matches:[], note:'该四柱在 1901–2099 年内无完全匹配时刻，岁运起运与择日参考按同节气月的近似时刻估算。'};
    }
    const preferYear = Number(options.preferYear) || 2000;
    matches.sort((a,b)=> Math.abs(a.year-preferYear)-Math.abs(b.year-preferYear) || a.year-b.year);
    const best = matches[0];
    return {found:true, date:best.date, sample:best.sample, key:best.key, dateTime:`${best.date}T${best.sample}`, weekday:best.weekday,
      year:best.year, candidate_count:matches.length, matches:matches.map(x=>({...x}))};
  }
  return {computeAll, findTimeForChart, analyzeControlRescue, trueSolarWindowToCivil, findXiyong:XiyongModule.findXiyong, findXiyongFromResult:XiyongModule.findXiyongFromResult, xiyong:XiyongModule, constants:{STEMS,BRANCHES,ELEMENTS,STEM_EL,BRANCH_EL,HIDDEN,PILLARS}, fmtWall, parseInputLocal};
}
return {createEngine, xiyong:XiyongModule, findXiyong:XiyongModule.findXiyong, constants:{STEMS,BRANCHES,ELEMENTS,STEM_EL,BRANCH_EL,HIDDEN,PILLARS}};
});
