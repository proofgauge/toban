'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/index.js');
const U = T.util;

function tiny(nFam, nDuty, extra) {
  const p = {
    format: 'toban/1', name: 't', settings: { minGapDays: 0, softGapDays: 0, historyWeight: 0 },
    families: Array.from({ length: nFam }, (_, i) => ({ id: 'F' + i, name: 'n' + i, children: [{ grade: 1 }] })),
    dutyTypes: [{ id: 'a', name: 'A', burden: 1, slots: 1 }],
    duties: Array.from({ length: nDuty }, (_, i) => ({ type: 'a', date: U.isoOf(U.dayNum('2027-04-01') + i) })),
    rules: []
  };
  return extra ? extra(p) || p : p;
}
const loads = (res) => { const m = res.model, l = m.fams.map(() => 0); res.slotFam.forEach((f, s) => { if (f >= 0) l[f] += m.duties[m.slots[s].d].burden; }); return l; };

// ---------- デモ（60家庭・1年分）----------
const demo = T.demo.demoProject();
const res = T.solver.solve(demo, { seed: 1 });
const ev = T.metrics.evaluate(res);

test('デモ: すべての枠が埋まる', () => { assert.equal(res.unfilled.length, 0); assert.ok(res.model.slots.length > 400); });
test('デモ: hard 条件の違反ゼロ（独立した検査器）', () => { assert.deepEqual(ev.hard, []); });

test('デモ: 名簿の条件を元データから直接確かめる（NG曜日・NG日・免除・できること・最低間隔）', () => {
  const m = res.model, byFam = {};
  res.slotFam.forEach((f, s) => { const fam = demo.families[f], d = m.duties[m.slots[s].d]; (byFam[fam.id] = byFam[fam.id] || []).push(d);
    assert.ok(!(fam.ngWeekdays || []).includes(U.weekday(d.date)), fam.name + ' NG曜日 ' + d.date);
    assert.ok(!(fam.ngDates || []).includes(d.date), fam.name + ' NG日 ' + d.date);
    if (fam.exempt && fam.exempt.factor === 0) assert.fail(fam.name + ' は免除なのに割り当て');
    if (fam.exempt && fam.exempt.from) assert.ok(d.date < fam.exempt.from || d.date > fam.exempt.to, fam.name + ' 免除期間中 ' + d.date);
    const t = demo.dutyTypes.find((x) => x.id === d.type);
    (t.skills || []).forEach((sk) => assert.ok((fam.skills || []).includes(sk), fam.name + ' に ' + sk + ' がない'));
    if (d.type === 'hata' && U.month(d.date) === 4) assert.ok(!fam.children.some((c) => c.grade === 1), '1年生の親が4月の旗当番');
    if (d.type === 'undokai') assert.ok(!(fam.tags || []).includes('役員'), '役員が運動会');
  });
  for (const id in byFam) {
    const days = byFam[id].map((d) => d.day).sort((a, b) => a - b);
    for (let i = 1; i < days.length; i++) assert.ok(days[i] - days[i - 1] >= 7, id + ' の間隔が7日未満');
  }
  const pair = demo.rules.find((r) => r.type === 'pair');
  const a = demo.families.find((f) => f.name === pair.families[0]).id, b = demo.families.find((f) => f.name === pair.families[1]).id;
  const da = new Set((byFam[a] || []).map((d) => d.date));
  (byFam[b] || []).forEach((d) => assert.ok(!da.has(d.date), '同じ日にしない2家庭が ' + d.date));
});

test('デモ: 公平さの上限 — 入れる当番が十分ある家庭は、目標との差が最も重い当番1件分（3）以内', () => {
  const maxBurden = Math.max(...demo.dutyTypes.map((t) => t.burden));
  ev.families.filter((r) => r.weight > 0 && r.fam.eligibleCount > res.model.D * 0.3).forEach((r) => {
    assert.ok(Math.abs(r.diff) <= maxBurden, r.fam.name + ' diff=' + r.diff);
  });
  assert.ok(ev.summary.maxAbsDiffFromTarget <= maxBurden);
});

test('デモ: 素朴な輪番より、累積負担のばらつき（持ち分あたりの幅）が1/3以下', () => {
  const nv = T.metrics.evaluate(T.solver.naiveRotation(demo));
  assert.ok(ev.summary.cumulativePerShare.range * 3 <= nv.summary.cumulativePerShare.range, ev.summary.cumulativePerShare.range + ' vs ' + nv.summary.cumulativePerShare.range);
  assert.ok(ev.summary.sameWeekPairs <= nv.summary.sameWeekPairs);
  assert.ok(ev.summary.closePairs < nv.summary.closePairs);
});

test('同じ seed なら同じ結果（再現できる）', () => {
  const p = tiny(6, 30);
  assert.deepEqual(T.solver.solve(p, { seed: 7 }).slotFam, T.solver.solve(p, { seed: 7 }).slotFam);
});

// ---------- 小さな問題で性質を確かめる ----------
test('制約なし・同じ重さ: 4家庭に8枠 → 全員ちょうど2', () => {
  const r = T.solver.solve(tiny(4, 8), { seed: 1 });
  assert.deepEqual(loads(r), [2, 2, 2, 2]);
});

test('持ち分0.5の家庭は約半分', () => {
  const p = tiny(4, 14, (p) => { p.families[0].exempt = { category: '乳幼児', factor: 0.5 }; });
  const l = loads(T.solver.solve(p, { seed: 1 }));
  assert.equal(l[0], 2); assert.deepEqual(l.slice(1), [4, 4, 4]);
});

test('免除（係数0）の家庭には割り当てない', () => {
  const p = tiny(3, 6, (p) => { p.families[2].exempt = { category: '本人の事情', factor: 0 }; });
  const l = loads(T.solver.solve(p, { seed: 1 }));
  assert.equal(l[2], 0); assert.deepEqual(l.slice(0, 2), [3, 3]);
});

test('きょうだい: per_child なら子ども2人の家庭は2倍、family なら同じ', () => {
  const mk = (mode) => tiny(3, 8, (p) => { p.families[0].children = [{ grade: 1 }, { grade: 3 }]; p.settings.siblingMode = mode; });
  assert.deepEqual(loads(T.solver.solve(mk('per_child'), { seed: 1 })), [4, 2, 2]);
  const fam = loads(T.solver.solve(mk('family'), { seed: 1 }));
  assert.ok(Math.max(...fam) - Math.min(...fam) <= 1, JSON.stringify(fam));
});

test('前年度に多くやった家庭は今年少なめ', () => {
  const p = tiny(3, 9, (p) => { p.settings.historyWeight = 1; p.families[0].history = 6; p.families[1].history = 0; p.families[2].history = 0; });
  const l = loads(T.solver.solve(p, { seed: 1 }));
  // 目標 = (6+9)/3 = 5 → 前年度6の家庭は今年0、残り9を2家庭で4と5
  assert.equal(l[0], 0); assert.deepEqual(l.slice(1).sort(), [4, 5]);
});

test('負担の重い当番は回数でなく負担で均す', () => {
  const p = tiny(2, 4, (p) => { p.dutyTypes.push({ id: 'b', name: 'B', burden: 3, slots: 1 }); p.duties.push({ type: 'b', date: '2027-05-01' }); });
  const l = loads(T.solver.solve(p, { seed: 1 }));
  assert.deepEqual(l.slice().sort(), [3, 4]); // 合計7 → 3と4が最善
});

test('最低間隔（hard）を守る', () => {
  const p = tiny(3, 21, (p) => { p.settings.minGapDays = 3; });
  const r = T.solver.solve(p, { seed: 1 });
  assert.equal(r.unfilled.length, 0);
  assert.deepEqual(T.metrics.checkHard(r.model, r.slotFam), []);
});

test('hard の回数上限を守る', () => {
  const p = tiny(3, 12, (p) => { p.rules.push({ id: 'm', type: 'max_count', who: { families: ['n0'] }, duty: { all: true }, max: 1, level: 'hard', text: 'n0は1回まで' }); });
  const l = loads(T.solver.solve(p, { seed: 1 }));
  assert.equal(l[0], 1);
});

test('手を挙げた当番に入りやすい', () => {
  const p = tiny(4, 8, (p) => { p.dutyTypes.push({ id: 'b', name: 'B', burden: 1, slots: 1 }); p.duties.forEach((d, i) => { if (i % 2) d.type = 'b'; }); p.families[0].volunteer = ['b']; });
  const r = T.solver.solve(p, { seed: 1 }), m = r.model;
  const mine = r.slotFam.map((f, s) => f === 0 ? m.duties[m.slots[s].d].type : null).filter(Boolean);
  assert.ok(mine.length === 2 && mine.every((t) => t === 'b'), JSON.stringify(mine));
});

test('できる家庭がいない当番は「未定」として報告し、止まらない', () => {
  const p = tiny(3, 3, (p) => { p.dutyTypes[0].skills = ['運転可']; });
  const r = T.solver.solve(p, { seed: 1 });
  assert.equal(r.unfilled.length, 3);
  assert.equal(T.metrics.evaluate(r).summary.unfilled, 3);
});

test('入力の誤りは日本語のエラーで止まる', () => {
  const p = tiny(2, 2, (p) => { p.duties[0].date = '2027-02-30'; });
  assert.throws(() => T.solver.solve(p), /存在しない日付|日付が正しくありません/);
});

test('説明文: 免除・軽減・前年度・入れない日が書かれる', () => {
  const ex = T.metrics.explain(res, ev);
  const exempt = ex.find((e) => e.r.weight === 0);
  assert.match(exempt.text, /当番なし/);
  const reduced = ex.find((e) => /乳幼児/.test(e.text));
  assert.match(reduced.text, /50%に軽減/);
  assert.ok(ex.every((e) => e.r.weight === 0 || /目標との差/.test(e.text)));
});
