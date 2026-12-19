// 用法: node research/waige_metrics.js engine_trial.js engine_trial2.js
const fs=require('fs'),path=require('path');
const {CASES,rows}=require('../famous_bazi_check.js');
const DATA={solarTerms:JSON.parse(fs.readFileSync(path.join(__dirname,'../src/solar_terms.json'))),lunarStarts:JSON.parse(fs.readFileSync(path.join(__dirname,'../src/lunar_starts.json'))),tiaohou:JSON.parse(fs.readFileSync(path.join(__dirname,'../src/tiaohou.json')))};
function parse(s){const a=s.trim().split(/\s+/);const o={};['year','month','day','hour'].forEach((n,i)=>o[n]={gan:a[i][0],zhi:a[i][1]});return o;}
function rank(s){const idx=s.map((v,i)=>[v,i]).sort((a,b)=>a[0]-b[0]);const o=[];let i=0;while(i<idx.length){let j=i;while(j+1<idx.length&&idx[j+1][0]===idx[i][0])j++;for(let k=i;k<=j;k++)o[idx[k][1]]=(i+j)/2+1;i=j+1;}return o;}
function rhoOf(arr){const Rt=rank(arr.map(x=>x.tier)),Rs=rank(arr.map(x=>x.final));const n=arr.length,mt=(n+1)/2,ms=(n+1)/2;let num=0,d1=0,d2=0;for(let i=0;i<n;i++){const a=Rt[i]-mt,b=Rs[i]-ms;num+=a*b;d1+=a*a;d2+=b*b;}return num/Math.sqrt(d1*d2);}
function stats(arr){const t=[1,2,3].map(k=>{const g=arr.filter(x=>x.tier===k).map(x=>x.final);return {n:g.length,avg:g.reduce((a,b)=>a+b,0)/g.length,min:Math.min(...g),max:Math.max(...g)};});
 return {t1:t[0].avg.toFixed(1),t2:t[1].avg.toFixed(1),t3:t[2].avg.toFixed(1),min:[t[0].min,t[1].min,t[2].min],max:[t[0].max,t[1].max,t[2].max],rho:rhoOf(arr).toFixed(3),
  fLow:arr.filter(x=>[1,2].includes(x.tier)&&x.final<56).length,fHigh:arr.filter(x=>x.tier===3&&x.final>64).length};}
const base=rows.map(r=>({name:r.name,tier:r.tier,final:r.final}));
console.log('基线           ', JSON.stringify(stats(base)));
for(const f of process.argv.slice(2)){
  const {createEngine}=require(path.join(__dirname,'./'+f));
  const eng=createEngine(DATA);
  const arr=[];
  for(const c of CASES){const [name,source,cat,tier,sex,pillars]=c;
    const r=eng.computeAll({dateTime:'2000-01-01T12:00',timeType:'civil',longitude:120,sex,chartOverride:parse(pillars),parentBranches:[],errorMinutes:30});
    const fin=Math.round((r.scores.final_low+r.scores.final_high)/2*10)/10;
    arr.push({name,tier,final:fin,ge:r.bazi_core.main_ge_name,st:r.bazi_core.geju_status,veto:r.veto.overall,parts:r.scores.core_parts,supp:r.scores.supplement_parts});
  }
  console.log(f.padEnd(16), JSON.stringify(stats(arr)));
  const ch=arr.filter(x=>Math.abs(x.final-base.find(b=>b.name===x.name).final)>0.05);
  console.log('  变化', ch.length, '例；T1变化', ch.filter(x=>x.tier===1).length, 'T2', ch.filter(x=>x.tier===2).length, 'T3', ch.filter(x=>x.tier===3).length);
}
