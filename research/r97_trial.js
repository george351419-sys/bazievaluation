// 第97轮离线试算：成格质量 / 病药轻重候选（内存中编译副本，不改正式引擎/样本）
// 用法示例：R97_CONFIG='{"followSpecialOnly":true}' node research/r97_trial.js
const fs=require('fs'), path=require('path'), Module=require('module');
const root=path.resolve(__dirname,'..');
const config=JSON.parse(process.env.R97_CONFIG||'{}');
function compile(){
  let src=fs.readFileSync(path.join(root,'src/engine.js'),'utf8');
  const flagAnchor="  const R95_FLAGS = Object.assign({ twoLineSurface:true }, (typeof globalThis!=='undefined' && globalThis.__R95_FLAGS) || {});";
  if(!src.includes(flagAnchor)) throw new Error('flag anchor');
  src=src.replace(flagAnchor, flagAnchor+"\n  const R97_FLAGS = Object.assign({ followSpecialOnly:false, rules:[] }, (typeof globalThis!=='undefined' && globalThis.__R97_FLAGS) || {});\n  globalThis.__R97_FLAGS = Object.assign({}, R97_FLAGS, "+JSON.stringify(config)+");");
  // 重新取一次，确保注入 config 生效（常量在闭包创建时读取）
  src=src.replace("const R97_FLAGS = Object.assign({ followSpecialOnly:false, rules:[] }, (typeof globalThis!=='undefined' && globalThis.__R97_FLAGS) || {});", "const R97_FLAGS = Object.assign({ followSpecialOnly:false, rules:[] }, "+JSON.stringify(config)+");");
  // 4.3 followSpecialOnly 已于第 97 轮正式落地；保留 config 字段仅作兼容，不再改写源码
  if(!src.includes("isFollow = !!heu.geju.special_ge && (heu.geju.is_cong || heu.geju.is_fake_cong);")) throw new Error('dm line');
  if(config.supportFuyiOnly){
    const sl="    const supportEls = heu.favored.filter(el => presentSet.has(el));";
    if(!src.includes(sl)) throw new Error('supportEls line');
    src=src.replace(sl, "    const supportEls = (heu.fuyi_favored||heu.favored).filter(el => presentSet.has(el));");
  }
  if(config.allowYangRenP01){
    const a="if(R94_FLAGS.P01 && !isYangRen && ['建禄格','月劫格'].includes(geName) && xiangStems.length && strongJi.length){";
    if(!src.includes(a)) throw new Error('P01 anchor');
    src=src.replace(a, "if(R94_FLAGS.P01 && ['建禄格','月劫格','阳刃格'].includes(geName) && xiangStems.length && strongJi.length){");
  }
  const blockAnchor="    // 外格 / 特殊格局：按 Step1.5 门槛定格；未通过者走八格流程（假从只记 is_fake_cong，不再列“外格待确认”）";
  if(!src.includes(blockAnchor)) throw new Error('block anchor');
  src=src.replace(blockAnchor, "    // R97 试算候选（在特殊格覆盖前；仅作用正格/禄刃）\n    if(!specialGeCandidate){\n      let r97Changed=false;\n      const r97WeakSide=['身弱','中和偏弱'].includes(tag);\n      const r97StrictWeak=tag==='身弱';\n      const r97Cai=['正财格','偏财格'].includes(geName);\n      const r97GuanSha=['正官格','七杀格'].includes(geName);\n      const r97Yin=['正印格','偏印格'].includes(geName);\n      const r97ShiShang=['食神格','伤官格'].includes(geName);\n      const r97Lu=['建禄格','月劫格','阳刃格'].includes(geName);\n      const r97MainRoot=mainXiangStem?rootOf(STEM_EL[mainXiangStem],mainXiangStem).root_level:null;\n      const r97Downgrade=(label)=>{ if(geStatus==='成格'){ geStatus='成中有败'; statusNote=(statusNote?statusNote+'；':'')+label+' → 成中有败'; r97Changed=true; } };\n      if((R97_FLAGS.downgradePillars||[]).includes(chartString(chart)) && geStatus==='成格'){ r97Downgrade('试算指定锚点降档'); }\n      for(const rule of (R97_FLAGS.rules||[])){\n        if(rule==='caiWeak' && r97Cai && geStatus==='成格' && r97WeakSide){ r97Downgrade('财格成格而日主弱侧不任财'); }\n        else if(rule==='caiStrictWeak' && r97Cai && geStatus==='成格' && r97StrictWeak){ r97Downgrade('财格成格而日主身弱不任财'); }\n        else if(rule==='guanShaStrictWeak' && r97GuanSha && geStatus==='成格' && r97StrictWeak){ r97Downgrade('官杀格成格而日主身弱'); }\n        else if(rule==='guanShaWeakSide' && r97GuanSha && geStatus==='成格' && r97WeakSide){ r97Downgrade('官杀格成格而日主弱侧'); }\n        else if(rule==='luMainRootZero' && r97Lu && geStatus==='成格' && r97MainRoot===0){ r97Downgrade('禄刃格成格而相神透干无根'); }\n        else if(rule==='luWeakMainXiang' && r97Lu && geStatus==='成格' && r97MainRoot!=null && r97MainRoot<0.3){ r97Downgrade('禄刃格成格而相神根气不足'); }\n        else if(rule==='yinWangNoXie' && r97Yin && geStatus==='成格' && tag==='身旺' && (r97MainRoot==null||r97MainRoot<0.5)){ r97Downgrade('印格身旺而泄秀相神根浅'); }\n        else if(rule==='guanshaWeakNoYin' && r97GuanSha && geStatus==='成格' && r97StrictWeak && !nonDayStems.some(g=>['正印','偏印'].includes(tenGod(dayGan,g)))){ r97Downgrade('官杀格成格而身弱无印化'); }\n        else if(rule==='yangRenShaJiShiShang' && geName==='阳刃格' && mainXiangStem && tenGod(dayGan,mainXiangStem)==='七杀' && geStatus==='成格' && nonDayStems.some(g=>['食神','伤官'].includes(tenGod(dayGan,g)) && rootOf(STEM_EL[g],g).root_level>0)){ r97Downgrade('阳刃用杀而食伤透干有根制杀'); }\n      }\n    }\n"+blockAnchor);
  const m=new Module('src/__r97_virtual_engine.js', module); m.filename=path.join(root,'src/__r97_virtual_engine.js'); m.paths=Module._nodeModulePaths(path.join(root,'src'));
  m._compile(src,m.filename); return m.exports;
}
const trial=compile();
const DATA={solarTerms:JSON.parse(fs.readFileSync(root+'/src/solar_terms.json')),lunarStarts:JSON.parse(fs.readFileSync(root+'/src/lunar_starts.json')),tiaohou:JSON.parse(fs.readFileSync(root+'/src/tiaohou.json'))};
const engT=trial.createEngine(DATA);
const {CASES,rows}=require('../famous_bazi_check.js');
const base=new Map(rows.map(r=>[r.name,r]));
function parse(s){const a=s.trim().split(/\s+/),o={};['year','month','day','hour'].forEach((n,i)=>o[n]={gan:a[i][0],zhi:a[i][1]});return o;}
const trialRows=CASES.map(([name,source,cat,tier,sex,pillars])=>{
  const r=engT.computeAll({dateTime:'2000-01-01T12:00',timeType:'civil',longitude:120,sex,chartOverride:parse(pillars),parentBranches:[],errorMinutes:30});
  const g=r.geju_detail;
  const st = g.resolved_state === '成格无破' ? '成格' : g.resolved_state;
  return {name,tier,final:Math.round((r.scores.final_low+r.scores.final_high)/2*10)/10,ge:g.main_ge_name,st,statusNote:g.status_note||'',
    parts:{g41:r.scores.core_parts['4.1'],p42:r.scores.core_parts['4.2'],dm43:r.scores.core_parts['4.3'],th44:r.scores.core_parts['4.4']}};
});
const avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
function spearman(vals,tiers){const rank=v=>{const o={},s=v.map((x,i)=>[x,i]).sort((a,b)=>a[0]-b[0]);let i=0;while(i<s.length){let j=i;while(j+1<s.length&&s[j+1][0]===s[i][0])j++;for(let k=i;k<=j;k++)o[s[k][1]]=(i+j)/2+1;i=j+1;}return o;};const Rt=rank(tiers),Rs=rank(vals),n=vals.length,mt=(n+1)/2,ms=(n+1)/2;let num=0,d1=0,d2=0;for(let i=0;i<n;i++){const ct=Rt[i]-mt,cs=Rs[i]-ms;num+=ct*cs;d1+=ct**2;d2+=cs**2;}return num/Math.sqrt(d1*d2);}
function metrics(list){const m={avg:+avg(list.map(r=>r.final)).toFixed(2),rho:+spearman(list.map(r=>r.final),list.map(r=>r.tier)).toFixed(3),low:list.filter(r=>r.tier<=2&&r.final<56).length,high:list.filter(r=>r.tier===3&&r.final>64).length};for(const t of [1,2,3]){const g=list.filter(r=>r.tier===t);m['T'+t]={n:g.length,avg:+avg(g.map(r=>r.final)).toFixed(2)};}return m;}
const m0=metrics(rows.map(r=>({tier:r.tier,final:r.final}))), m1=metrics(trialRows);
const changes=trialRows.filter(r=>Math.abs(r.final-base.get(r.name).final)>0.05||r.st!==base.get(r.name).geStatus).map(r=>{const b=base.get(r.name);return {name:r.name,tier:r.tier,pillars:b.pillars,base:b.final,trial:r.final,diff:+Math.round((r.final-b.final)*10)/10,baseSt:b.geStatus,trialSt:r.st,parts:r.parts,note:r.statusNote.slice(-100)};});
const out={config,base:m0,trial:m1,changedCount:changes.length,changes};
if(process.env.R97_JSON_ONLY==='1'){console.log(JSON.stringify(out,null,2));process.exit(0);} 
console.log(JSON.stringify({config,base:m0,trial:m1,changedCount:changes.length},null,2));
for(const c of changes) console.log([c.name,'T'+c.tier,c.base+'→'+c.trial+'('+(c.diff>0?'+':'')+c.diff+')',c.baseSt+'→'+c.trialSt,c.pillars,'|',c.note].join(' | '));
