// 第97轮：导出当前正式引擎 474 例逐例特征，供成格质量/病药轻重候选谓词扫描（只读引擎，不改规则）
const fs = require('fs'), path = require('path');
const { createEngine } = require('../src/engine.js');
const root = path.join(__dirname, '..');
const DATA = { solarTerms: JSON.parse(fs.readFileSync(root+'/src/solar_terms.json')), lunarStarts: JSON.parse(fs.readFileSync(root+'/src/lunar_starts.json')), tiaohou: JSON.parse(fs.readFileSync(root+'/src/tiaohou.json')) };
const eng = createEngine(DATA);
const { CASES } = require('../famous_bazi_check.js');
function parse(s){const a=s.trim().split(/\s+/),o={};['year','month','day','hour'].forEach((n,i)=>o[n]={gan:a[i][0],zhi:a[i][1]});return o;}
const out = CASES.map(([name,source,cat,tier,sex,pillars,verdict])=>{
  const r = eng.computeAll({dateTime:'2000-01-01T12:00',timeType:'civil',longitude:120,sex,chartOverride:parse(pillars),parentBranches:[],errorMinutes:30});
  const g=r.geju_detail, core=r.scores.core_parts, supp=r.scores.supplement_parts, d=r.bazi_core;
  return { name, source, cat, tier, sex, pillars, verdict,
    final: Math.round((r.scores.final_low+r.scores.final_high)/2*10)/10,
    raw: r.scores.raw_quality_low, zeri:r.zeri.zeri_total, shensha:r.shensha.score, flow:r.flow_bonus, luck:r.scores.luck_total,
    veto:r.veto.overall, cap:r.veto.cap, parts:{g41:core['4.1'],p42:core['4.2'],dm43:core['4.3'],th44:core['4.4'],c61:supp['6.1'],c62:supp['6.2'],c63:supp['6.3']},
    ge:g.main_ge_name, special:!!g.special_ge, specialType:g.special_ge_type, status:g.resolved_state, route:g.route_label||g.ge_variant,
    wang:d.tag, dayRoot:d.day_root, shareF:d.share_f, F:d.F, K:d.K,
    dayEl:d.day?d.day:null, favored:d.favored, disliked:d.disliked,
    geRoot:g.ge_root, fitStem:g.fit_stem, fitRole:g.fit_role, fitRoot:g.fit_root, fitRootN:g.fit_root_evidence?.length||0,
    mainXiang:g.main_xiang_stem, mainXiangRoot:g.xiang_rank?.find(x=>x.main)?.root, xiang:g.xiang_shen_list,
    xiangRootSmashed:g.xiang_root_smashed, xiangWar:g.xiang_war,
    geVisible:g.ge_visible, anGe:g.an_ge, monthClashed:g.month_clashed, isYangRen:g.is_yang_ren, luRen:g.lu_ren,
    rescue:g.rescue_summary, jiEval:g.ji_eval.map(e=>({tg:e.ten_god,stem:e.stem,visible:e.visible,root:e.root,strong:e.strong,rescue:e.rescue_state})),
    specialInfo: g.special_ge_info?{subtype:g.special_ge_info.subtype,coreEl:g.special_ge_info.core_el,favored:g.special_ge_info.favored_els,ji:g.special_ge_info.ji_els,evidence:g.special_ge_info.evidence}:null,
    events: (r.events?.events||r.events||[]).map(e=>({code:e.code,sev:e.severity,title:e.title})),
    heGroups: r.strength_detail?.he_groups||[]
  };
});
fs.writeFileSync(path.join(__dirname,'r97_features.json'), JSON.stringify(out,null,2));
console.log('wrote',out.length);
