// 运行 R96 多组离线试算，汇总为 JSON；不修改正式引擎。
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const variants = [
  { id:'V0', name:'基线（关闭）', config:{enable:false} },
  { id:'V1', name:'主相神被显式忌神合绊（隔日以内；状态降级+相神B封顶2）', config:{enable:true, mode:'explicit_ji', maxDist:2, status:true, capB:true} },
  { id:'V1b', name:'V1 仅邻位紧贴（maxDist=1）', config:{enable:true, mode:'explicit_ji', maxDist:1, status:true, capB:true} },
  { id:'V2', name:'V1 + 相神与合神构成敌对对', config:{enable:true, mode:'hostile', maxDist:2, status:true, capB:true} },
  { id:'V3', name:'V2 + 比劫合官杀相神', config:{enable:true, mode:'jiehe', maxDist:2, status:true, capB:true} },
  { id:'V4', name:'V2 + 印合食伤相神', config:{enable:true, mode:'yinhe', maxDist:2, status:true, capB:true} },
  { id:'V5', name:'V3+V4 宽口径', config:{enable:true, mode:'broad', maxDist:2, status:true, capB:true} },
  { id:'U1', name:'反向：阳刃格印合食伤去病 → 成中有败', config:{enable:false, yangrenUp:'成中有败', maxDist:2} },
  { id:'U2', name:'反向：阳刃格印合食伤去病 → 败中有救', config:{enable:false, yangrenUp:'败中有救', maxDist:2} },
];
const results = [];
for (const v of variants) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'r96_trial.js')], {
    cwd: path.join(__dirname, '..'),
    env: Object.assign({}, process.env, { R96_CONFIG: JSON.stringify(v.config), R96_JSON_ONLY: '1' }),
    encoding:'utf8', maxBuffer: 20 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(v.id + ' failed: ' + r.stderr);
  const data = JSON.parse(r.stdout);
  results.push({ id:v.id, name:v.name, config:v.config, base:data.base, trial:data.trial, changedCount:data.changedCount, changes:data.changes });
}
fs.writeFileSync(path.join(__dirname, 'r96_trial_results.json'), JSON.stringify(results, null, 2));
console.log('variant  changed avg   rho    low high  T1    T2    T3');
for (const x of results) {
  const t = x.trial;
  console.log([x.id.padEnd(8), String(x.changedCount).padStart(7), t.avg.toFixed(2).padStart(5), t.rho.toFixed(3).padStart(6), String(t.low).padStart(4), String(t.high).padStart(4), t.T1.avg.toFixed(2).padStart(5), t.T2.avg.toFixed(2).padStart(5), t.T3.avg.toFixed(2).padStart(5)].join(' '));
}