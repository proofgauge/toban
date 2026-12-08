#!/usr/bin/env node
/* デモの「素朴な輪番 → toban」の数字を docs/demo-results.md に書き出す（READMEの数字はここから） */
'use strict';
const fs = require('fs'), path = require('path');
const T = require('../src/index.js');
const { compareTable, mdTable } = require('../cli/toban.js');
const proj = T.demo.demoProject();
const seeds = [1, 2, 3, 4, 5];
const { rows, after, ea } = compareTable(proj, 1);
const multi = seeds.map((s) => { const r = T.solver.solve(proj, { seed: s }); const e = T.metrics.evaluate(r).summary; return [s, e.cumulativePerShare.range, e.cumulativePerShare.std, e.maxAbsDiffFromTarget, e.sameWeekPairs, e.closePairs, e.hardViolations, e.unfilled, r.ms]; });
const m = after.model;
const lines = [
  '# デモの結果（架空の学校・60家庭・2027年度）', '',
  '`node scripts/demo-report.js` で再生成されます。データは `src/demo.js` の架空データ（seed 2027）。', '',
  '- 家庭 ' + m.fams.length + '（うち免除 ' + ea.summary.exemptFamilies + '、軽減・期間免除あり）、当番 ' + m.duties.length + ' 回・' + m.slots.length + ' 枠（旗当番は平日の毎朝2人、資源回収・運動会・夏祭り・バザー・車出し・卒業式受付）',
  '- ルール ' + (proj.rules || []).length + ' 件、最低間隔 ' + m.settings.minGapDays + ' 日、前年度の負担を ' + Math.round(m.settings.historyWeight * 100) + '% 引き継ぎ', '',
  '## 素朴な輪番との比較（seed 1）', '', mdTable(rows), '',
  '「素朴な輪番」= 名簿順に回し、その日に入れない家庭だけ飛ばす方法（負担の重さ・前年度・軽減・間隔は考えない）。子ども単位の名簿ではきょうだいのいる家庭が複数回登場します。', '',
  '## seed を変えたときのばらつき', '', mdTable([['seed', '幅（持ち分あたり）', '標準偏差', '目標との差の最大', '7日未満', '28日未満', 'hard違反', '未定', 'ms']].concat(multi)), ''
];
fs.writeFileSync(path.join(__dirname, '..', 'docs', 'demo-results.md'), lines.join('\n'));
console.log(lines.join('\n'));
