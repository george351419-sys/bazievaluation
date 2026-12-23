/* =====================================================================
 * 喜用神三派方向融合模块（独立可复用）
 * 版本：direction_v7_transplant
 *
 * 输入：已经算好的四柱、旺衰侧、格局相神/忌神、调候候选与扶抑喜忌。
 * 输出：喜用五行（前3）、岁运忌神、候选明细及完整排序权重（policy_key）。
 *
 * Node:    const { fuseXiyongDirections } = require('./src/xiyong.js');
 * Browser: window.CTXiyong.fuseXiyongDirections({...})
 *
 * 最小调用示例：
 *   fuseXiyongDirections({
 *     chart, tag:'身旺', dayEl:'火', resourceEl:'木', dayRoot:0.8,
 *     geju: { special_ge:false, resolved_state:'成格无破', lu_ren:false,
 *             xiang_shen_list:['庚'], ji_eval:[...] },
 *     fuyiFavored:['土','金','水'], fuyiDisliked:['火','木'],
 *     tiaohouGans:['壬','庚']
 *   })
 * rootOf / tenGod 缺省时模块会按 chart 内置计算；也可由调用方注入覆盖。
 * ===================================================================== */
(function(root, factory){
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.CTXiyong = factory();
})(typeof self !== 'undefined' ? self : this, function(){
'use strict';

const STEMS = Array.from('甲乙丙丁戊己庚辛壬癸');
const ELEMENTS = ['木','火','土','金','水'];
const STEM_EL = {甲:'木',乙:'木',丙:'火',丁:'火',戊:'土',己:'土',庚:'金',辛:'金',壬:'水',癸:'水'};
const NEXT_EL = {木:'火',火:'土',土:'金',金:'水',水:'木'};
const CONTROLS = {木:'土',土:'水',水:'火',火:'金',金:'木'};
const CONTROLLED_BY = {}; Object.keys(CONTROLS).forEach(k => CONTROLLED_BY[CONTROLS[k]] = k);
const HIDDEN = {
  子:[['癸','本']], 丑:[['己','本'],['癸','中'],['辛','余']], 寅:[['甲','本'],['丙','中'],['戊','余']],
  卯:[['乙','本']], 辰:[['戊','本'],['乙','中'],['癸','余']], 巳:[['丙','本'],['戊','中'],['庚','余']],
  午:[['丁','本'],['己','中']], 未:[['己','本'],['丁','中'],['乙','余']], 申:[['庚','本'],['壬','中'],['戊','余']],
  酉:[['辛','本']], 戌:[['戊','本'],['辛','中'],['丁','余']], 亥:[['壬','本'],['甲','中']]
};
const PILLARS = ['year','month','day','hour'];
const ROOT_WEIGHT = {本:0.6, 中:0.3, 余:0.1};
const ROOT_POLARITY_FACTOR = 0.8;
const CLASH_PAIRS = [['子','午'],['丑','未'],['寅','申'],['卯','酉'],['辰','戌'],['巳','亥']];

function round(x,d=2){ return Math.round(x * 10**d) / 10**d; }
function uniq(arr){ return [...new Set(arr)]; }
function yinYang(gan){ return STEMS.indexOf(gan) % 2 === 0 ? '阳' : '阴'; }
function tenGod(dayGan, other){
  const de = STEM_EL[dayGan], oe = STEM_EL[other], same = yinYang(dayGan) === yinYang(other);
  if(de === oe) return same ? '比肩' : '劫财';
  if(NEXT_EL[de] === oe) return same ? '食神' : '伤官';
  if(CONTROLS[de] === oe) return same ? '偏财' : '正财';
  if(CONTROLS[oe] === de) return same ? '七杀' : '正官';
  return same ? '偏印' : '正印';
}

// 与主引擎相同的根气口径：本气0.60/中气0.30/余气0.10 × 月支1.20 × 逢冲0.70 × 异阴阳0.80，封顶1.00
function makeRootOf(chart){
  const clashSet = new Set();
  for(const [a,b] of CLASH_PAIRS){
    const pa = PILLARS.filter(p=>chart[p].zhi===a), pb = PILLARS.filter(p=>chart[p].zhi===b);
    if(pa.length && pb.length){ pa.forEach(p=>clashSet.add(p)); pb.forEach(p=>clashSet.add(p)); }
  }
  const cache = {};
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
        const w = ROOT_WEIGHT[lv] * (p==='month'?1.2:1) * (clashSet.has(p)?0.7:1) * polarityFactor;
        score += w; evidence.push({pillar:p, branch:zhi, hidden_stem:gan, hidden_level:lv, clashed:clashSet.has(p), target_stem:targetGan||null, same_polarity:samePolarity, polarity_factor:polarityFactor, weight:round(w,4)});
      });
    });
    const out = {root_level: round(Math.min(1, score), 4), evidence};
    cache[key] = out; return out;
  };
}

/**
 * 三派方向融合（原 fuseXiyongDirections）
 * @param {Object} input
 * @param {Object} input.chart 四柱 {year:{gan,zhi},month:{gan,zhi},day:{gan,zhi},hour:{gan,zhi}}
 * @param {string} input.tag 旺衰标签（身旺/中和偏旺/中和偏弱/身弱）
 * @param {string} [input.dayEl] 日主五行；缺省由 chart.day.gan 推出
 * @param {string} [input.resourceEl] 印星五行；缺省由日主五行推出
 * @param {number} [input.dayRoot] 日主根气强度（仅扶抑内部次序使用）
 * @param {Object} input.geju 格局摘要：{special_ge,resolved_state,lu_ren,xiang_shen_list,ji_eval}
 * @param {string[]} [input.fuyiFavored] 扶抑喜用五行列表
 * @param {string[]} [input.fuyiDisliked] 扶抑忌用五行列表
 * @param {string[]} [input.tiaohouGans] 调候候选天干（按表内优先级排序）
 * @param {Object} [input.tiaohouEntry] 也可直接传 {gen:[...]}（与 tiaohouGans 二选一）
 * @param {Function} [input.rootOf] (el, stem) => {root_level}|number
 * @param {Function} [input.tenGod] (dayGan, stem) => string
 * @returns {Object} 原 direction_v7_transplant 结构
 */
function fuseXiyongDirections(input){
  input = input || {};
  const chart = input.chart;
  if(!chart || !chart.year || !chart.month || !chart.day || !chart.hour) throw new Error('喜用神模块需要完整四柱 chart（year/month/day/hour）');
  const dayGan = chart.day.gan, monthZhi = chart.month.zhi;
  const dayEl = input.dayEl || STEM_EL[dayGan];
  const resourceEl = input.resourceEl || Object.keys(NEXT_EL).find(el => NEXT_EL[el] === dayEl);
  const tag = input.tag;
  const dayRoot = input.dayRoot != null ? input.dayRoot : 0;
  const geju = input.geju || {};
  const rootOf = input.rootOf || makeRootOf(chart);
  const getTenGod = input.tenGod || tenGod;
  const rootLevel = st => {
    const rr = rootOf(STEM_EL[st], st);
    const v = (rr && typeof rr === 'object') ? rr.root_level : rr;
    return Number(v) || 0;
  };

  const season=('寅卯辰'.includes(monthZhi))?'春':('巳午未'.includes(monthZhi))?'夏':('申酉戌'.includes(monthZhi))?'秋':'冬';
  const winterSummer=(season==='冬'||season==='夏');
  const balanced=['中和偏旺','中和偏弱'].includes(tag);
  let priority=winterSummer?['tiaohou','geju','fuyi']:['geju','fuyi','tiaohou'];
  const schoolPref=input.schoolPreference || 'balanced';
  if(schoolPref==='tiaohou') priority=['tiaohou','geju','fuyi'];
  else if(schoolPref==='geju') priority=['geju','fuyi','tiaohou'];
  else if(schoolPref==='fuyi') priority=['fuyi','geju','tiaohou'];
  if(balanced) priority=priority.filter(d=>d!=='fuyi').concat('fuyi');

  const gj=geju;
  const special=(gj.special_ge && gj.special_ge_info) ? gj.special_ge_info : null;
  const specialFav=special ? uniq((special.favored_els||[]).filter(el=>ELEMENTS.includes(el))) : [];
  const specialJi=special ? uniq((special.ji_els||[]).filter(el=>ELEMENTS.includes(el))) : [];
  const specialActive=!!(special && specialFav.length);
  if(specialActive){ priority=priority.filter(d=>d!=='geju'); priority.unshift('geju'); }
  const nonDay=[chart.year.gan,chart.month.gan,chart.hour.gan];
  const gejuRecords=[]; let primaryStems=[], secondaryStems=[], remedyStems=[];
  const usableGeju=!gj.special_ge && ['成格无破','成中有败','败中有救·救应有效','败中有救·救应部分'].includes(gj.resolved_state);
  if(usableGeju){
    // 优先复用主引擎 xiang_rank 的主次判定（档位→透干→根气降序），避免两套打分口径漂移
    const rank=(gj.xiang_rank||[]).filter(x=>x && x.stem);
    if(rank.length){
      primaryStems=rank.filter(x=>x.role==='main').map(x=>x.stem);
      secondaryStems=rank.filter(x=>x.role!=='main').map(x=>x.stem);
    } else {
      const xScore=st=>{ const vis=nonDay.includes(st); const rr=rootLevel(st); return vis&&rr>0?4:vis?3:rr>0?2:1; };
      const xiangSorted=(gj.xiang_shen_list||[]).slice().sort((a,b)=>xScore(b)-xScore(a));
      if(xiangSorted.length){
        if(gj.lu_ren){ primaryStems=[xiangSorted[0]]; secondaryStems=xiangSorted.slice(1); }
        else { const top=xScore(xiangSorted[0]); primaryStems=xiangSorted.filter(s=>xScore(s)===top); secondaryStems=xiangSorted.filter(s=>xScore(s)!==top); }
      }
    }
    remedyStems=uniq((gj.ji_eval||[]).flatMap(e=> e.rescued ? (e.savior_stems||[]) : []));
    const pushRec=(st,role,grade,currentSupport)=>gejuRecords.push({stem:st,wuxing:STEM_EL[st],ten_god:getTenGod(dayGan,st),role,grade,current_support:currentSupport});
    remedyStems.forEach(st=>pushRec(st,'selected_remedy_candidate',3,true));
    primaryStems.forEach(st=>pushRec(st,'structure_primary',3,true));
    secondaryStems.forEach(st=>{
      const vis=nonDay.includes(st);
      const rk=rank.find(x=>x.stem===st);
      const hasStrongRoot=rk ? (rk.root||0)>=0.60 : rootLevel(st)>=0.60;
      // 相神不以透干为必要条件：藏支强根（根气≥0.60）的次相神同样属于当前有效支持；
      // 藏支弱根或原局无根的潜在候选仍列为待透，不扩大浅根支持面。
      if(vis || hasStrongRoot) pushRec(st,'structure_secondary',2,true);
      else pushRec(st,'potential_yong_shen',1,false);
    });
  }
  const gejuRoles={}, gejuQualEls=new Set(), gejuPrimaryEls=new Set(), gejuSecondaryEls=new Set();
  if(specialActive){
    // 外格另论：顺势用神/喜神直接占格局结构位，不按八格相神/忌神表重复筛选
    const repStem=el=>{
      const vis=nonDay.filter(g=>STEM_EL[g]===el);
      if(vis.length) return vis.find(g=>yinYang(g)===yinYang(dayGan)) || vis[0];
      const cs=STEMS.filter(g=>STEM_EL[g]===el);
      return cs.find(g=>yinYang(g)===yinYang(dayGan)) || cs[0];
    };
    primaryStems=[repStem(specialFav[0])];
    secondaryStems=specialFav.slice(1).map(repStem);
    specialFav.forEach((el,i)=>{
      const grade=i===0?3:2;
      const st=repStem(el);
      gejuRecords.push({stem:st,wuxing:el,ten_god:getTenGod(dayGan,st),role:i===0?'special_primary_yong':'special_secondary_xi',grade,current_support:true,special_ge:true});
      gejuRoles[el]=Math.max(gejuRoles[el]||0,grade);
      gejuQualEls.add(el);
      if(i===0) gejuPrimaryEls.add(el); else gejuSecondaryEls.add(el);
    });
  }
  gejuRecords.forEach(r=>{
    gejuRoles[r.wuxing]=Math.max(gejuRoles[r.wuxing]||0,r.grade);
    if(r.current_support) gejuQualEls.add(r.wuxing);
    if(r.role==='structure_primary') gejuPrimaryEls.add(r.wuxing);
    if(r.role==='structure_secondary') gejuSecondaryEls.add(r.wuxing);
  });
  // 调候：由调用方传入按优先级排好的候选天干（首用等级3，其余2）转为五行
  const thGans=uniq(((input.tiaohouGans || (input.tiaohouEntry && input.tiaohouEntry.gen) || [])).filter(Boolean));
  const tiaohouEls=[]; thGans.forEach(g=>{ const el=STEM_EL[g]; if(el && !tiaohouEls.includes(el)) tiaohouEls.push(el); });
  const thPrimaryEl=thGans.length?STEM_EL[thGans[0]]:null;
  const tiaohouRoles={}; tiaohouEls.forEach(el=>{ tiaohouRoles[el]=el===thPrimaryEl?3:2; });
  // 扶抑：纯身强身弱扶抑喜忌
  const fuyiFav=(input.fuyiFavored || input.fuyi_favored || []).slice();
  const fuyiDis=(input.fuyiDisliked || input.fuyi_disliked || []).slice();
  let gejuJiEls=uniq((gj.ji_eval||[]).filter(e=>e.visible&&e.stem).map(e=>STEM_EL[e.stem]));
  if(specialActive) gejuJiEls=uniq([...gejuJiEls, ...specialJi]);
  const rows=[];
  ELEMENTS.forEach(wx=>{
    if(specialActive && !specialFav.includes(wx)) return;
    const roles={geju:gejuRoles[wx]||0, tiaohou:tiaohouRoles[wx]||0, fuyi:fuyiFav.includes(wx)?1:0};
    const support=priority.filter(d=>roles[d]);
    const qualified=support.filter(d=> d==='fuyi' ? true : (d==='tiaohou' ? true : gejuQualEls.has(wx)));
    if(!qualified.length) return;
    const structural=(priority[0]==='geju' && gejuPrimaryEls.size) ? (gejuPrimaryEls.has(wx)?2:(gejuSecondaryEls.has(wx)?1:0)) : 0;
    const core=(qualified.includes('geju')?1:0)+(qualified.includes('tiaohou')?1:0);
    const tier=core===2?3:(core===1&&qualified.includes('fuyi')&&!balanced?2:core===1?1:0);
    const weight=qualified.reduce((sum,d)=>sum+(balanced&&d==='fuyi'?0.5:1),0);
    // 扶抑内部次序：身弱侧 印 > 比劫；身强侧 财 > 官杀 > 食伤
    let fuyiPref=0;
    if(['中和偏弱','身弱'].includes(tag)){
      if(wx===resourceEl) fuyiPref=dayRoot>0?2:1;
      else if(wx===dayEl) fuyiPref=1;
    } else if(['身旺','中和偏旺'].includes(tag)){
      if(wx===CONTROLS[dayEl]) fuyiPref=3;            // 财
      else if(wx===CONTROLLED_BY[dayEl]) fuyiPref=2;  // 官杀
      else if(wx===NEXT_EL[dayEl]) fuyiPref=1;         // 食伤
    }
    // 排序主键：先比各派交集层级（多派共同支持优先），同层再比格局结构位（主用2/次用1/其他0）；
    // 外格仍按顺势顺序（用神固定第一，喜神严格按 favored_els 次序）。
    const key = specialActive ? [structural, tier] : [tier, structural];
    if(specialActive) key.push(10 - specialFav.indexOf(wx));
    priority.forEach(d=>{ key.push(roles[d]||0); if(d==='fuyi') key.push(fuyiPref); });
    key.push(weight);
    rows.push({wuxing:wx, roles, support, qualified_support:qualified, structural, core, tier, weight, policy_key:key,
      against_fuyi:fuyiDis.includes(wx), primary_structure:gejuPrimaryEls.has(wx), secondary_structure:gejuSecondaryEls.has(wx)});
  });
  rows.sort((a,b)=>{
    for(let i=0;i<Math.max(a.policy_key.length,b.policy_key.length);i++){
      const d=(b.policy_key[i]||0)-(a.policy_key[i]||0); if(d) return d;
    }
    return ELEMENTS.indexOf(a.wuxing)-ELEMENTS.indexOf(b.wuxing);
  });
  let lastKey=null, rank=0;
  rows.forEach((r,i)=>{
    const ks=r.policy_key.join(',');
    if(ks!==lastKey){ rank=i+1; lastKey=ks; }
    r.rank=rank; r.selected=i<3; r.order=i+1;
  });
  const favored=rows.slice(0,3).map(r=>r.wuxing);
  let cautionAll=uniq([...fuyiDis, ...gejuJiEls]);
  let disliked=cautionAll.filter(el=>!favored.includes(el));
  if(specialActive){
    // 外格另论：岁运忌神只取外格核心逆势忌神 + 已触发的条件忌，不把扶抑忌神混入。
    // 两气成象的第三行泄秀按上游门槛：只有该行气势 > 较弱主体时才触发为忌，未过量不拦岁运。
    const condList=(special.conditional_ji_els||[]).map(x=>typeof x==='string'?{wuxing:x}:x).filter(x=>x&&ELEMENTS.includes(x.wuxing));
    const condTriggered=x=>{
      if(x.role==='泄秀'){
        const ev=special.evidence||{}, counts=ev.qi_counts||{}, pair=ev.pair||[];
        if(pair.length===2 && counts[pair[0]]!=null && counts[pair[1]]!=null){
          const th=Math.min(counts[pair[0]],counts[pair[1]]);
          return (counts[x.wuxing]||0) > th + 1e-9;
        }
      }
      return true;
    };
    const activeCond=uniq(condList.filter(condTriggered).map(x=>x.wuxing));
    cautionAll=uniq([...specialJi, ...activeCond]);
    disliked=cautionAll.filter(el=>!favored.includes(el));
  }
  return {version:'direction_v7_transplant', season, winter_summer:winterSummer, balanced, school_preference:schoolPref,
    fuyi_priority:balanced?'reduced':'normal', priority,
    dims:{geju:uniq(gejuRecords.map(r=>r.wuxing)), tiaohou:tiaohouEls.slice(), fuyi:fuyiFav.slice()},
    geju_records:gejuRecords, primary_stems:primaryStems, secondary_stems:secondaryStems, remedy_stems:remedyStems,
    geju_primary_els:[...gejuPrimaryEls], geju_secondary_els:[...gejuSecondaryEls],
    geju_ji_els:gejuJiEls, fuyi_favored:fuyiFav, fuyi_disliked:fuyiDis,
    tiaohou_els:tiaohouEls, tiaohou_primary_el:thPrimaryEl, tiaohou_gans:thGans,
    candidates:rows, favored, secondary:favored.slice(1), disliked, caution_all:cautionAll,
    special_ge:specialActive, special_ge_info:specialActive?special:null,
    note:specialActive
      ? '外格另论：化气/从格/专旺/两气成象以顺势用神、喜神为格局结构位，逆势忌神列岁运忌神；不再叠加八格相神表。'
      : '格局相神/药神、调候表候选、扶抑喜用三派独立列候选，按季节主序（冬夏调候>格局>扶抑；春秋格局>扶抑>调候；中和区扶抑降权）与交集层级排序取前3。'};
}

/**
 * 直接读取主引擎 computeAll 的结果对象，快速复算喜用神。
 * @param {Object} result computeAll 返回值
 * @param {Object} [opts] 需要覆盖的输入字段（如 tiaohouGans/rootOf）
 */
function findXiyongFromResult(result, opts){
  if(!result || !result.chart || !result.strength_detail || !result.favored_detail) throw new Error('findXiyongFromResult 需要 computeAll 的完整返回结果');
  const sd = result.strength_detail, fd = result.favored_detail, fus = fd.fusion || {};
  const base = {
    chart: result.chart,
    tag: sd.tag,
    dayEl: sd.day_el,
    resourceEl: sd.resource_el,
    dayRoot: sd.day_root,
    geju: result.geju_detail,
    schoolPreference: fus.school_preference || 'balanced',
    fuyiFavored: fus.fuyi_favored || fd.fill || [],
    fuyiDisliked: fus.fuyi_disliked || [],
    tiaohouGans: fd.tiaohou_candidates || fus.tiaohou_gans || []
  };
  return fuseXiyongDirections(Object.assign(base, opts || {}));
}

/** 统一快捷入口：可传完整引擎结果（自动识别）或 fuseXiyongDirections 的结构化入参 */
function findXiyong(input, opts){
  if(input && input.chart && input.strength_detail && input.favored_detail && input.dayEl == null) return findXiyongFromResult(input, opts);
  return fuseXiyongDirections(input);
}

return {
  version:'direction_v7_transplant',
  fuseXiyongDirections,
  findXiyong,
  findXiyongFromResult,
  makeRootOf,
  tenGod,
  constants:{STEMS,ELEMENTS,STEM_EL,NEXT_EL,CONTROLS,CONTROLLED_BY,HIDDEN,PILLARS}
};
});