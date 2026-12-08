'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/index.js');
const U = T.util;

const demo = T.demo.demoProject();
demo.duties.forEach((d, i) => { d.id = d.id || 'd' + i; });
const res = T.solver.solve(demo, { seed: 1, iterations: 30000 });
const famIdx = (name) => res.model.fams.find((f) => f.name === name).idx;
const slotsOf = (r, f) => r.slotFam.map((x, s) => (x === f ? s : -1)).filter((s) => s >= 0);

test('手直し: 入れる家庭に替えると違反なし。公平さの数字が変わる', () => {
  const slot = slotsOf(res, 0)[0];
  const cands = T.edit.candidates(res, slot);
  const ok = cands.find((c) => !c.current && c.violations.length === 0 && !c.exempt);
  assert.ok(ok, '違反のない候補がある');
  const r = T.edit.replace(res, slot, ok.fam.idx);
  assert.deepEqual(r.violations, []);
  assert.equal(r.result.slotFam[slot], ok.fam.idx);
  assert.equal(r.result.manual, 1);
  const before = T.metrics.evaluate(res).summary, after = T.metrics.evaluate(r.result).summary;
  assert.notDeepEqual(before.cumulativePerShare, after.cumulativePerShare);
  assert.equal(after.hardViolations, 0);
});

test('手直し: NG曜日の家庭に入れようとすると違反を知らせる（理由つき）', () => {
  const m = res.model;
  const fam = m.fams.find((f) => f.src.ngWeekdays && f.src.ngWeekdays.length);
  const ng = fam.src.ngWeekdays[0];
  const slot = res.slotFam.findIndex((f, s) => U.weekday(m.duties[m.slots[s].d].date) === ng && f !== fam.idx && m.duties[m.slots[s].d].type === 'hata');
  const r = T.edit.replace(res, slot, fam.idx);
  assert.ok(r.violations.length > 0);
  assert.ok(r.violations.some((v) => v.startsWith(fam.name) && /入れません（.*NG/.test(v)), r.violations.join('|'));
  assert.ok(T.metrics.evaluate(r.result).summary.hardViolations > 0);
  const c = T.edit.candidates(res, slot).find((x) => x.fam.idx === fam.idx);
  assert.ok(c.violations.length > 0);
});

test('手直し: 免除の家庭・同じ日に2枠・間隔違反も検出する', () => {
  const m = res.model;
  const ex = m.fams.find((f) => f.weight === 0);
  const r1 = T.edit.replace(res, 0, ex.idx);
  assert.ok(r1.violations.some((v) => v.startsWith(ex.name)));
  // 同じ当番の2枠目に、1枠目と同じ家庭
  const s0 = m.slots.findIndex((sl) => m.duties[sl.d].slots >= 2);
  const same = res.slotFam[s0];
  const r2 = T.edit.replace(res, s0 + 1, same);
  assert.ok(r2.violations.some((v) => /同じ当番に2枠/.test(v)), r2.violations.join('|'));
});

test('手直し: 未定にすると未定が増え、元に戻せる', () => {
  const r = T.edit.replace(res, 5, -1);
  assert.equal(r.result.unfilled.length, 1);
  assert.equal(T.metrics.evaluate(r.result).summary.unfilled, 1);
  const back = T.edit.replace(r.result, 5, res.slotFam[5]);
  assert.deepEqual(back.result.slotFam, res.slotFam);
});

test('手直し: 2枠の入れ替え', () => {
  const m = res.model;
  // 違う日・違う家庭で、お互いに入れる組を探す
  let pair = null;
  for (let a = 0; a < m.slots.length && !pair; a++) for (let b = a + 1; b < m.slots.length; b += 7) {
    const fa = res.slotFam[a], fb = res.slotFam[b];
    if (fa === fb || fa < 0 || fb < 0 || m.slots[a].d === m.slots[b].d) continue;
    if (m.elig[fa * m.D + m.slots[b].d] && m.elig[fb * m.D + m.slots[a].d]) { pair = [a, b]; break; }
  }
  const r = T.edit.swap(res, pair[0], pair[1]);
  assert.equal(r.result.slotFam[pair[0]], res.slotFam[pair[1]]);
  assert.equal(r.result.slotFam[pair[1]], res.slotFam[pair[0]]);
  // 負担が同じ当番どうしの入れ替えなら、全体の負担の合計は変わらない
  assert.equal(r.result.slotFam.filter((x) => x >= 0).length, res.slotFam.length);
});

test('候補の並び: 今の家庭が先頭、違反のないものが先', () => {
  const c = T.edit.candidates(res, 10);
  assert.ok(c[0].current);
  const firstBad = c.findIndex((x) => x.violations.length > 0);
  if (firstBad >= 0) assert.ok(c.slice(firstBad).every((x) => x.violations.length > 0 || x.current));
});

test('保存と復元: 手直しも含めて戻る。入力が変わったら捨てる', () => {
  const edited = T.edit.replace(res, 3, T.edit.candidates(res, 3).find((c) => !c.current && c.violations.length === 0 && !c.exempt).fam.idx).result;
  const sched = JSON.parse(JSON.stringify(T.edit.toSchedule(edited)));
  const back = T.edit.fromSchedule(demo, sched);
  assert.deepEqual(back.slotFam, edited.slotFam);
  assert.equal(back.manual, 1);
  const changed = JSON.parse(JSON.stringify(demo)); changed.duties.pop();
  assert.equal(T.edit.fromSchedule(changed, sched), null);
  const renamed = JSON.parse(JSON.stringify(demo)); renamed.families[0].id = 'ZZ';
  assert.equal(T.edit.fromSchedule(renamed, sched), null);
});

test('間隔の重みを上げると、最短間隔が長くなる（デモ・seed 1〜3の平均）', () => {
  const run = (gw) => [1, 2, 3].map((seed) => { const p = JSON.parse(JSON.stringify(demo)); p.settings.gapWeight = gw; return T.metrics.evaluate(T.solver.solve(p, { seed, iterations: 150000 })).summary.closePairs; }).reduce((a, b) => a + b, 0);
  assert.ok(run(8) < run(0.5), '重みを上げると28日未満の組が減る');
});
