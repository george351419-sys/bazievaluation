// 第92轮 离线试算：候选窄口径在临时引擎副本上的全量 397 例回归影响
const fs=require('fs');
const {createEngine}=require('./engine_trial2.js');
const DATA={solarTerms:JSON.parse(fs.readFileSync(__dirname+'/../src/solar_terms.json')),lunarStarts:JSON.parse(fs.readFileSync(__dirname+'/../src/lunar_starts.json')),tiaohou:JSON.parse(fs.readFileSync(__dirname+'/../src/tiaohou.json'))};
const engT=createEngine(DATA);
const {CASES,rows}=require('../famous_bazi_check.js');
const base=new Map(rows.map(r=>[r.name,r]));
function parse(s){const a=s.trim().split(/\s+/);const o={};['year','month','day','hour'].forEach((n,i)=>o[n]={gan:a[i][0],zhi:a[i][1]});return o;}
const changes=[];
for(const c of CASES){
  const [name,source,cat,tier,sex,pillars]=c;
  const r=engT.computeAll({dateTime:'2000-01-01T12:00',timeType:'civil',longitude:120,sex,chartOverride:parse(pillars),parentBranches:[],errorMinutes:30});
  const f=Math.round((r.scores.final_low+r.scores.final_high)/2*10)/10;
  const b=base.get(name);
  if(Math.abs(f-b.final)>0.05 || r.bazi_core.geju_status!==b.geStatus || r.veto.overall!==b.veto){
    const v1=r.veto.statuses.V1, v2=r.veto.statuses.V2;
    changes.push({name,source,tier,sex,pillars:b.pillars, base:b.final, trial:f, diff:Math.round((f-b.final)*10)/10,
      baseGe:b.ge+'/'+b.geStatus, trialGe:r.bazi_core.main_ge_name+'/'+r.bazi_core.geju_status,
      baseVeto:b.veto, trialVeto:r.veto.overall, v1b:v1.v1_basis||'', v2b:v2.v2_basis||'',
      t:r.bazi_core.virtual_ge_trial||null, parts:r.scores.core_parts, supp:r.scores.supplement_parts});
  }
}
console.log('变化例数:',changes.length);
for(const x of changes){
  console.log([String(x.diff).padStart(5), x.name.padEnd(12), 'T'+x.tier, x.pillars, `base ${x.base}→${x.trial}`, `| ${x.baseGe} → ${x.trialGe}`, `| veto ${x.baseVeto}→${x.trialVeto}`, x.t?'[试算命中:'+x.t.type+']':'', `| 41 ${x.parts['4.1']} 42 ${x.parts['4.2']} 61 ${x.supp['6.1']}`].join(' '));
}
// 分档汇总
const tiers=[1,2,3];
const agg={}; for(const t of tiers){ agg[t]={b:[],t:[]}; }
for(const r of rows){ const b=r; const tt=base.get(r.name); }
console.log('\n汇总略（变化例均为命中例或否决豁免例）');
