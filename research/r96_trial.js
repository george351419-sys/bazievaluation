// 第96轮 离线试算：天干五合「合绊相神 / 合去病神」方向性候选规则
// 只读 src/engine.js 并在内存中编译副本，不改正式引擎、不改回归样本。
// 用法：R96_CONFIG='{"mode":"explicit_ji","status":true,"capB":true}' node research/r96_trial.js
const fs = require('fs');
const path = require('path');
const Module = require('module');
const root = path.resolve(__dirname, '..');

function compileTrial() {
  let src = fs.readFileSync(path.join(root, 'src/engine.js'), 'utf8');
  const flagAnchor = "  const R95_FLAGS = Object.assign({ twoLineSurface:true }, (typeof globalThis!=='undefined' && globalThis.__R95_FLAGS) || {});";
  if (!src.includes(flagAnchor)) throw new Error('R95 anchor not found');
  src = src.replace(flagAnchor, flagAnchor + "\n  const R96_FLAGS = Object.assign({ enable:false, mode:'explicit_ji', minRoot:0.30, maxDist:2, status:false, capB:false }, (typeof globalThis!=='undefined' && globalThis.__R96_FLAGS) || {});");

  const blockAnchor = "    // 外格 / 特殊格局：按 Step1.5 门槛定格；未通过者走八格流程（假从只记 is_fake_cong，不再列“外格待确认”）";
  if (!src.includes(blockAnchor)) throw new Error('block anchor not found');
  const block = `
    // ==== R96 离线试算：天干五合绊相神（仅内存副本，默认关闭） ====
    let r96XiangHeBan = [];
    if(R96_FLAGS.enable && !special && mainXiangStem && mainXiangPillar && nonDayStems.includes(mainXiangStem) && ['成格','成中有败','败中有救'].includes(geStatus)){
      const r96Pos = {year:0, month:1, hour:3}[mainXiangPillar];
      const r96Gs = PILLARS.map(p=>chart[p].gan);
      const r96MainRoot = rootOf(STEM_EL[mainXiangStem], mainXiangStem).root_level;
      const r96MainTg = tenGod(dayGan, mainXiangStem);
      if(r96Pos!=null && r96MainRoot >= R96_FLAGS.minRoot){
        for(const r96J of [0,1,3]){
          if(r96J===r96Pos || Math.abs(r96J-r96Pos) > R96_FLAGS.maxDist) continue;
          if(!controlWuhePair(r96Gs[r96Pos], r96Gs[r96J])) continue;
          if(ws.gan_hua && (ws.gan_hua[r96Pos] || ws.gan_hua[r96J])) continue; // 已真化，另论
          const r96P = r96Gs[r96J];
          if(xiangStems.includes(r96P)) continue; // 两相神互合另论
          const r96Ptg = tenGod(dayGan, r96P);
          const r96Ji = jiEval.some(e=>e.visible && e.ten_god===r96Ptg);
          const r96Hostile = HOSTILE_TG_PAIR.has([r96Ptg, r96MainTg].sort().join('|'));
          const r96JieHe = ['比肩','劫财'].includes(r96Ptg) && ['正官','七杀'].includes(r96MainTg);
          const r96YinHe = ['正印','偏印'].includes(r96MainTg) && ['食神','伤官'].includes(r96Ptg);
          let r96Hit = false;
          if(R96_FLAGS.mode==='explicit_ji') r96Hit = r96Ji;
          else if(R96_FLAGS.mode==='any_ji') r96Hit = jiTemplates.includes(r96Ptg);
          else if(R96_FLAGS.mode==='hostile') r96Hit = r96Ji || r96Hostile;
          else if(R96_FLAGS.mode==='jiehe') r96Hit = r96Ji || r96Hostile || r96JieHe;
          else if(R96_FLAGS.mode==='yinhe') r96Hit = r96Ji || r96Hostile || r96YinHe;
          else if(R96_FLAGS.mode==='broad') r96Hit = r96Ji || r96Hostile || r96JieHe || r96YinHe;
          if(!r96Hit) continue;
          r96XiangHeBan.push(mainXiangStem);
          const r96La = \`\${mainXiangStem}（主相神\${r96MainTg}）与\${r96P}（\${r96Ptg}）五合绊\`;
          if(R96_FLAGS.capB && !xiangRootSmashed.includes(mainXiangStem)) xiangRootSmashed.push(mainXiangStem);
          if(R96_FLAGS.status && geStatus==='成格'){
            geStatus='成中有败';
            statusNote = \`\${statusNote}；\${r96La}，相神被绊，成格降为成中有败\`;
          } else {
            statusNote = \`\${statusNote}；\${r96La}\`;
          }
          break;
        }
      }
    }
    if(R96_FLAGS.yangrenUp && !special && geName==='阳刃格' && isYangRen && geStatus==='真破格'){
      const r96Gs2 = PILLARS.map(p=>chart[p].gan);
      const r96Pairs = [[0,1],[0,3],[1,3]];
      for(const [a,b] of r96Pairs){
        if(Math.abs(a-b)>R96_FLAGS.maxDist) continue;
        if(!controlWuhePair(r96Gs2[a], r96Gs2[b])) continue;
        const ta=tenGod(dayGan,r96Gs2[a]), tb=tenGod(dayGan,r96Gs2[b]);
        const pairSet=[ta,tb];
        if(pairSet.some(x=>['正印','偏印'].includes(x)) && pairSet.some(x=>['食神','伤官'].includes(x))){
          geStatus=R96_FLAGS.yangrenUp;
          statusNote = \`\${statusNote}；天干\${r96Gs2[a]}（\${ta}）合\${r96Gs2[b]}（\${tb}），印合食伤去病神 → \${geStatus}\`;
          break;
        }
      }
    }
`;
  src = src.replace(blockAnchor, block + blockAnchor);

  const gejuAnchor = "      xiang_root_smashed: special ? [] : xiangRootSmashed,";
  if (!src.includes(gejuAnchor)) throw new Error('geju anchor not found');
  src = src.replace(gejuAnchor, gejuAnchor + "\n      r96_xiang_he_ban: special ? [] : r96XiangHeBan,");

  const filename = path.join(root, 'src', '__r96_virtual_engine.js');
  const m = new Module(filename, module);
  m.filename = filename;
  m.paths = Module._nodeModulePaths(path.dirname(filename));
  m._compile(src, filename);
  return m.exports;
}

const config = JSON.parse(process.env.R96_CONFIG || '{"enable":false}');
globalThis.__R96_FLAGS = config;
const trial = compileTrial();
const DATA = {
  solarTerms: JSON.parse(fs.readFileSync(path.join(root, 'src/solar_terms.json'))),
  lunarStarts: JSON.parse(fs.readFileSync(path.join(root, 'src/lunar_starts.json'))),
  tiaohou: JSON.parse(fs.readFileSync(path.join(root, 'src/tiaohou.json'))),
};
const engT = trial.createEngine(DATA);
const { CASES, rows } = require(path.join(root, 'famous_bazi_check.js'));
const base = new Map(rows.map(r => [r.name, r]));
function parse(s) { const a = s.trim().split(/\s+/); const o = {}; ['year','month','day','hour'].forEach((n,i)=>o[n]={gan:a[i][0],zhi:a[i][1]}); return o; }

const trialRows = CASES.map(c => {
  const [name, source, cat, tier, sex, pillars] = c;
  const r = engT.computeAll({ dateTime:'2000-01-01T12:00', timeType:'civil', longitude:120, sex, chartOverride:parse(pillars), parentBranches:[], errorMinutes:30 });
  const g = r.geju_detail;
  const f = Math.round((r.scores.final_low + r.scores.final_high) / 2 * 10) / 10;
  return { name, tier, final:f, ge:g.main_ge_name, st:g.ge_status, ban:g.r96_xiang_he_ban||[], veto:r.veto.overall,
    parts:{ g41:r.scores.core_parts['4.1'], p42:r.scores.core_parts['4.2'], dm43:r.scores.core_parts['4.3'], c61:r.scores.supplement_parts['6.1'], c62:r.scores.supplement_parts['6.2'] },
    note:g.status_note||'' };
});

function spearman(vals, tiers) {
  const rank = v => { const o={}, s=v.map((x,i)=>[x,i]).sort((a,b)=>a[0]-b[0]); let i=0; while(i<s.length){ let j=i; while(j+1<s.length && s[j+1][0]===s[i][0]) j++; for(let k=i;k<=j;k++) o[s[k][1]]=(i+j)/2+1; i=j+1; } return o; };
  const Rt=rank(tiers), Rs=rank(vals), n=vals.length, mt=(n+1)/2, ms=(n+1)/2; let num=0,d1=0,d2=0;
  for(let i=0;i<n;i++){ const ct=Rt[i]-mt, cs=Rs[i]-ms; num+=ct*cs; d1+=ct**2; d2+=cs**2; }
  return num/Math.sqrt(d1*d2);
}
const avg = a => a.reduce((x,y)=>x+y,0)/a.length;
function metrics(list) {
  const tiers = list.map(r => r.tier);
  const out = { n:list.length, avg:+avg(list.map(r=>r.final)).toFixed(2), rho:+spearman(list.map(r=>r.final), tiers).toFixed(3),
    low:list.filter(r=>r.tier<=2 && r.final<56).length, high:list.filter(r=>r.tier===3 && r.final>64).length };
  for(const t of [1,2,3]) { const g=list.filter(r=>r.tier===t); out['T'+t]={ n:g.length, avg:+avg(g.map(r=>r.final)).toFixed(2) }; }
  return out;
}

const m0 = metrics(rows.map(r => ({tier:r.tier, final:r.final})));
const m1 = metrics(trialRows);
const changes = trialRows.filter(r => Math.abs(r.final - base.get(r.name).final) > 0.05 || r.st !== base.get(r.name).geStatus || (r.ban||[]).length);
const changeItems = changes.map(r => {
  const b = base.get(r.name);
  return { name:r.name, tier:r.tier, pillars:b.pillars, base:b.final, trial:r.final, diff:+Math.round((r.final-b.final)*10)/10,
    baseGe:b.ge, baseStatus:b.geStatus, trialStatus:r.st, ban:r.ban, g41:r.parts.g41, p42:r.parts.p42, note:r.note };
});
console.log(JSON.stringify({ config, base:m0, trial:m1, changedCount:changes.length, changes:changeItems }, null, 2));
if (process.env.R96_JSON_ONLY === '1') process.exit(0);
for (const r of changes) {
  const b = base.get(r.name);
  console.log([String((r.final-b.final).toFixed(1)).padStart(5), r.name.padEnd(14), 'T'+r.tier, b.pillars, b.final.toFixed(1)+'→'+r.final.toFixed(1), '| '+b.ge+'/'+b.geStatus+' → '+r.ge+'/'+r.st, '| ban='+r.ban.join(','), '| 41 '+r.parts.g41+' 42 '+r.parts.p42].join(' '));
}