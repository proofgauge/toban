'use strict';
// 試運転の結果が依頼どおりかを、ソルバーとは別に名簿・日付から直接確かめる。
//   node examples/grok_trial/verify_trial.js
const fs = require('fs'), path = require('path');
const T = require('../../src/index.js');
const U = T.util;
const HERE = __dirname;
const base = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'demo-school.json'), 'utf8'));
const ids = ['t01', 't02', 't03', 't08', 't09', 't10'];   // ルールができた答え
const proj = JSON.parse(JSON.stringify(base));
for (const k of ids) proj.rules = proj.rules.concat(JSON.parse(fs.readFileSync(path.join(HERE, 'answers', k + '.json'), 'utf8')).rules);

function verify(seed) {
  const res = T.solver.solve(proj, { seed });
  const ev = T.metrics.evaluate(res), m = res.model;
  const rows = [];
  res.slotFam.forEach((f, s) => { if (f >= 0) rows.push({ fam: proj.families[f], d: m.duties[m.slots[s].d] }); });
  const grades = (fam) => (fam.children || []).map((c) => c.grade);
  const r = {};
  r['全体: 埋まらない枠'] = res.unfilled.length;
  r['全体: hard条件の違反(独立検査器)'] = ev.hard.length;
  const perMonth = {};
  rows.filter((x) => x.d.type === 'hata').forEach((x) => { const k = x.fam.id + U.month(x.d.date); perMonth[k] = (perMonth[k] || 0) + 1; });
  r['t01 旗当番の月最大回数(2以下)'] = Math.max(0, ...Object.values(perMonth));
  r['t02 卒業式の受付で6年生の親でない人'] = rows.filter((x) => x.d.type === 'sotsugyo' && !grades(x.fam).includes(6)).length;
  r['t03 役員が夏祭り(なるべく0)'] = rows.filter((x) => x.d.type === 'natsumatsuri' && (x.fam.tags || []).includes('役員')).length;
  r['t08 ひとり親の家庭の当番回数(0)'] = rows.filter((x) => x.fam.exempt && x.fam.exempt.category === 'ひとり親').length;
  const day = (n) => new Set(rows.filter((x) => x.fam.name === n).map((x) => x.d.date));
  const a = day('石田'), b = day('上野');
  r['t09 石田と上野が同じ日(0)'] = [...a].filter((d) => b.has(d)).length;
  r['t09 青木の水曜の当番(0)'] = rows.filter((x) => x.fam.name === '青木' && U.weekday(x.d.date) === 3).length;
  r['t10 高学年の親の資源回収(0)'] = rows.filter((x) => x.d.type === 'shigen' && grades(x.fam).some((g) => g >= 5)).length;
  return { r, res };
}
if (require.main === module) {
  const { r } = verify(1);
  for (const k in r) console.log(k + ': ' + r[k]);
}
module.exports = { verify, proj };
