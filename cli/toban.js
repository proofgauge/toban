#!/usr/bin/env node
/* toban CLI（任意）: ブラウザ版と同じ計算を手元のファイルで行う。ネットワークには一切つながない。 */
'use strict';
const fs = require('fs'), path = require('path');
const T = require('../src/index.js');
const U = T.util;

function usage() {
  console.log(`使い方:
  toban demo [-o examples/demo-school.json]        架空の学校のデモデータを書き出す
  toban validate <project.json>                     名簿・当番・ルールを検査する
  toban validate-rules <rules.json> --project <p>   Grok Bot が作ったルールJSONを検査する
  toban solve <project.json> [-o out] [--seed N] [--iterations N]
                                                    当番表を作り、CSV・xlsx・iCal・説明を書き出す
  toban compare <project.json> [--seed N]           素朴な輪番と比べた公平さの数字を表示する`);
}
function arg(name, def) { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; }
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

function compareTable(proj, seed) {
  const after = T.solver.solve(proj, { seed });
  const naive = T.solver.naiveRotation(proj);
  const naiveFam = T.solver.naiveRotation(proj, { perChild: false });
  const ea = T.metrics.evaluate(after), en = T.metrics.evaluate(naive), ef = T.metrics.evaluate(naiveFam);
  const rows = [
    ['指標', '素朴な輪番（子ども単位の名簿）', '素朴な輪番（家庭単位の名簿）', 'toban'],
    ['埋まらなかった枠', en.summary.unfilled, ef.summary.unfilled, ea.summary.unfilled],
    ['今年の負担 最小〜最大（家庭）', en.summary.rawLoad.min + '〜' + en.summary.rawLoad.max, ef.summary.rawLoad.min + '〜' + ef.summary.rawLoad.max, ea.summary.rawLoad.min + '〜' + ea.summary.rawLoad.max],
    ['前年度込み・持ち分あたりの負担の幅', en.summary.cumulativePerShare.range, ef.summary.cumulativePerShare.range, ea.summary.cumulativePerShare.range],
    ['前年度込み・持ち分あたりの標準偏差', en.summary.cumulativePerShare.std, ef.summary.cumulativePerShare.std, ea.summary.cumulativePerShare.std],
    ['目標との差の最大（負担）', en.summary.maxAbsDiffFromTarget, ef.summary.maxAbsDiffFromTarget, ea.summary.maxAbsDiffFromTarget],
    ['重み付きEF1を満たさない組（全' + ea.summary.ef1Pairs + '組中）', en.summary.ef1Violations, ef.summary.ef1Violations, ea.summary.ef1Violations],
    ['同じ家庭が7日未満で再び当番', en.summary.sameWeekPairs, ef.summary.sameWeekPairs, ea.summary.sameWeekPairs],
    ['同じ家庭が' + after.model.settings.softGapDays + '日未満で再び当番', en.summary.closePairs, ef.summary.closePairs, ea.summary.closePairs],
    ['当番どうしの最短間隔（日）', en.summary.minGap, ef.summary.minGap, ea.summary.minGap],
    ['希望・優先の当番に入った回数', en.summary.prefHits, ef.summary.prefHits, ea.summary.prefHits]
  ];
  return { rows, after, ea, en, ef };
}
function mdTable(rows) { return rows.map((r, i) => '| ' + r.join(' | ') + ' |' + (i === 0 ? '\n|' + r.map(() => '---').join('|') + '|' : '')).join('\n'); }

function main() {
const cmd = process.argv[2];
try {
  if (!cmd || cmd === '-h' || cmd === '--help') { usage(); process.exit(0); }
  if (cmd === 'demo') {
    const out = arg('-o', 'demo-school.json');
    fs.writeFileSync(out, JSON.stringify(T.demo.demoProject(), null, 1) + '\n');
    console.log('書き出しました: ' + out);
  } else if (cmd === 'validate') {
    const v = T.model.validateProject(readJSON(process.argv[3]));
    v.errors.forEach((e) => console.log('NG ' + e)); v.warnings.forEach((e) => console.log('注意 ' + e));
    console.log(v.ok ? 'OK: 当番表を作れます' : 'NG: 直してください'); process.exit(v.ok ? 0 : 1);
  } else if (cmd === 'validate-rules') {
    const data = readJSON(process.argv[3]), proj = arg('--project') ? readJSON(arg('--project')) : null;
    const rules = Array.isArray(data) ? data : (data.rules === undefined && Array.isArray(data.questions) ? [] : data.rules);
    // アプリの「検査する」と同じく、プロジェクトにすでにあるルールと並べて検査する（id の重複などが分かる）。新しい分だけ表示する。
    const existing = (proj && proj.rules) || [];
    const v = T.rules.validateRules(Array.isArray(rules) ? existing.concat(rules) : rules, proj);
    const own = (e) => e.index < 0 || e.index >= existing.length;
    const label = (e) => (e.index < 0 ? '' : 'ルール' + (e.index - existing.length + 1) + (e.id ? '（' + e.id + '）' : '') + ': ');
    v.errors = v.errors.filter(own); v.ok = v.errors.length === 0;
    v.errors.forEach((e) => console.log('NG ' + label(e) + e.message));
    v.warnings.filter(own).forEach((e) => console.log('注意 ' + label(e) + e.message));
    if (!proj) console.log('注意 --project を付けていないので、名簿・当番の種類との突き合わせはしていません（家庭名・当番の種類・学年のまとまりが実在するかは未検査）');
    if (v.ok) { rules.forEach((r) => console.log('OK ' + r.id + ': ' + r.text)); if (!rules.length) console.log('ルールは作られていません（質問に答えてからもう一度）'); }
    if (data.questions && data.questions.length) data.questions.forEach((q) => console.log('質問 ' + q));
    process.exit(v.ok ? 0 : 1);
  } else if (cmd === 'solve') {
    const proj = readJSON(process.argv[3]), out = arg('-o', 'toban-out'), seed = +arg('--seed', 1);
    const it = arg('--iterations') ? +arg('--iterations') : undefined;
    const res = T.solver.solve(proj, { seed, iterations: it });
    const ev = T.metrics.evaluate(res), ex = T.metrics.explain(res, ev);
    const office = path.join(out, '係用');
    fs.mkdirSync(path.join(office, 'ical'), { recursive: true });
    fs.writeFileSync(path.join(out, '当番表.csv'), T.export.scheduleCSV(res));
    fs.writeFileSync(path.join(out, '当番表.xlsx'), T.export.scheduleXLSX(res));
    fs.writeFileSync(path.join(office, '家庭別.csv'), T.export.familyCSV(res, ex));
    fs.writeFileSync(path.join(office, '当番表と説明.xlsx'), T.export.resultXLSX(res, ex));
    for (const file of T.export.calendarFiles(res)) fs.writeFileSync(path.join(office, 'ical', file.name), file.data);
    const lines = ['# ' + (proj.name || '当番表') + ' — 公平さの説明', '', '- 枠 ' + ev.summary.slots + '、埋まった枠 ' + ev.summary.filled + '、hard 条件の違反 ' + ev.summary.hardViolations, '- 計算 ' + res.ms + 'ms（seed ' + seed + '）', ''];
    ex.forEach((e) => lines.push('- **' + e.name + '**: ' + e.text));
    fs.writeFileSync(path.join(office, '説明.md'), lines.join('\n') + '\n');
    console.log(JSON.stringify(ev.summary, null, 1));
    if (res.unfilled.length) console.log('埋まらなかった枠: ' + res.unfilled.length + '（入れる家庭が足りません。NG条件やルールを見直してください）');
    console.log('書き出しました: ' + out + '/');
    console.log('全体表には担当名が入ります。「係用」フォルダには全家庭の情報が含まれます。フォルダごと配らないでください。');
  } else if (cmd === 'compare') {
    const { rows } = compareTable(readJSON(process.argv[3]), +arg('--seed', 1));
    console.log(mdTable(rows));
  } else { usage(); process.exit(1); }
} catch (e) { console.error(e.message); process.exit(1); }
}

if (require.main === module) main();
module.exports = { compareTable, mdTable };
