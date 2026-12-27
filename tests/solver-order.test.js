'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/index.js');

// 日付順ではない入力。月境界、同日の別当番、月と年の上限、小数の負担を組み合わせる。
function example(minGapDays) {
  const start = T.util.dayNum('2029-01-27');
  const dates = [9, 0, 8, 2, 2, 5, 1, 10, 10, 39, 37, 0, 36, 4];
  const all = { all: true };
  return {
    format: 'toban/1', name: 'sample',
    settings: { minGapDays, softGapDays: 9, gapWeight: 2.3, historyWeight: 0.35 },
    families: Array.from({ length: 6 }, (_, i) => ({
      id: 'f' + i, name: 'N' + i, history: 0.3 * i, volunteer: i % 2 ? ['b'] : []
    })),
    dutyTypes: [{ id: 'a', name: 'A', slots: 2, burden: 1.1 }, { id: 'b', name: 'B', slots: 1, burden: 0.3 }],
    duties: dates.map((n, i) => ({ type: i % 2 ? 'a' : 'b', date: T.util.isoOf(start + n) })),
    rules: [
      { type: 'max_count', level: 'hard', per: 'year', who: { families: ['f0'] }, duty: all, max: 2 },
      { type: 'max_count', level: 'hard', per: 'month', who: { families: ['f2','f3'] }, duty: all, max: 3 },
      { type: 'max_count', level: 'soft', per: 'year', who: all, duty: { types: ['a'] }, max: 2, weight: 1.7 },
      { type: 'max_count', level: 'soft', per: 'month', who: all, duty: all, max: 1, weight: 0.2 },
      { type: 'pair', level: 'hard', families: ['f1','f2'], mode: 'apart' },
      { type: 'pair', level: 'soft', families: ['f2','f3'], mode: 'apart', weight: 0.1 },
      { type: 'pair', level: 'soft', families: ['f4','f5'], mode: 'together', weight: 1.3 },
      { type: 'prefer', level: 'soft', who: {families:['f0','f2']}, duty: { types: ['b'] }, weight: 0.7 }
    ].map((r, i) => ({ id: 'r' + i, text: '架空の例' + i, ...r }))
  };
}

// 日付順の索引を導入する前の割り当てと得点。未定の枠も位置まで照合する。
for (const [gap, seed, iterations, greedy, score, slots] of [
  [0, 7, 137, 18.876881944444445, 16.968104166666663, [0,1,3,5,5,2,4,5,5,1,2,0,1,3,2,4,5,5,2,1,3]],
  [1, 12, 499, 18.42932638888889, 13.942993055555553, [3,1,5,4,1,4,5,1,0,2,2,0,3,3,5,4,1,2,5,1,3]],
  [3, 23, 750, 2016.3766597222223, 2011.6082152777776, [0,5,3,1,-1,2,4,-1,0,1,3,2,3,1,2,4,5,1,3,5,4]]
]) {
  test('入れ替えと棄却の後も割り当てと採点を維持する（間隔 ' + gap + ' 日）', () => {
    const r = T.solver.solve(example(gap), { seed, iterations });
    assert.equal(r.iterations, iterations);
    assert.equal(r.greedyCost, greedy);
    assert.equal(r.cost, score);
    assert.deepEqual(r.slotFam, slots);
    assert.deepEqual(r.unfilled, gap === 3 ? [4, 7] : []);
    assert.deepEqual(T.metrics.checkHard(r.model, r.slotFam), []);
  });
}

test('同じ当番の重複と同日の別当番を区別し、取り消し後も順序を保つ', () => {
  const p = example(0);
  p.rules = [];
  const { createState, assign, unassign, famHardOK } = T.solver._internal;
  const st = createState(T.model.prepare(p));
  // 最初の3枠は同じ日。0,1 は同じ当番の2枠、2 は別の当番。
  assert.equal(st.m.slots[0].d, st.m.slots[1].d);
  assert.notEqual(st.m.slots[0].d, st.m.slots[2].d);
  assign(st, 2, 0);
  assign(st, 0, 0);
  assert.ok(famHardOK(st, 0));
  assert.deepEqual(st.famSlots[0], [2, 0]);
  assign(st, 1, 0);
  assert.equal(famHardOK(st, 0), false);
  unassign(st, 0);
  assert.ok(famHardOK(st, 0));
  assert.deepEqual(st.famSlots[0], [2, 1]);
  st.m.settings.minGapDays = 1;
  assert.equal(famHardOK(st, 0), false);
  unassign(st, 1);
  assert.ok(famHardOK(st, 0));
});

test('同日を避ける希望では、相手側で同じ日の別当番も一つずつ数える', () => {
  const p = example(0);
  p.duties = ['a', 'b'].map(type => ({ type, date: '2029-02-01' }));
  p.rules = [{ id: 'apart', text: '同日を避ける', type: 'pair', mode: 'apart',
    level: 'soft', weight: 2, families: ['f0', 'f1'] }];
  const { createState, assign, totalCost } = T.solver._internal;
  const st = createState(T.model.prepare(p));
  assign(st, 0, 0); assign(st, 1, 1); assign(st, 2, 1);
  const score = totalCost(st);
  st.m.pairs = [];
  assert.equal(score, totalCost(st) + 8);
});

test('年1回の上限で埋まらない枠を玉突きで修復する', () => {
  const dates = ['2029-06-01', '2029-06-02', '2029-06-03'];
  const p = {
    settings: { minGapDays: 0, softGapDays: 0, historyWeight: 1 },
    families: [1, 0, 2].map((off, i) => ({
      id: 'f' + i, name: 'N' + i, ngDates: [dates[off]], history: i === 2 ? 2 : 0
    })),
    dutyTypes: [{ id: 'a', name: 'A', slots: 1, burden: 1 }],
    duties: dates.map(date => ({ date, type: 'a' })),
    rules: [{ id: 'limit', text: '年1回まで', type: 'max_count', level: 'hard',
      who: { all: true }, duty: { all: true }, max: 1 }]
  };
  const result = T.solver.solve(p, { seed: 1, iterations: 0 });
  assert.equal(result.repaired, 1);
  assert.deepEqual(result.slotFam, [2, 1, 0]);
  assert.deepEqual(T.metrics.checkHard(result.model, result.slotFam), []);
});
