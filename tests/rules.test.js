'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/index.js');
const schema = require('../schema/rules.schema.json');
const { validate } = require('./lib/mini-schema.js');
const golden = require('./golden/nl_rules.json');

const project = T.demo.demoProject();

test('ゴールデン例は12件以上ある', () => {
  assert.ok(golden.examples.length >= 12, String(golden.examples.length));
});

for (const ex of golden.examples) {
  test('ゴールデン: ' + ex.text, () => {
    assert.equal(ex.rule.text, ex.text, 'text は元の文そのまま');
    const v = T.rules.validateRules([ex.rule], project);
    assert.deepEqual(v.errors, [], JSON.stringify(v.errors));
    const s = validate(schema, { rules: [ex.rule] });
    assert.deepEqual(s, [], 'JSON Schema: ' + s.join('; '));
  });
}

test('ゴールデン例を全部入れても当番表が組める', () => {
  const p = JSON.parse(JSON.stringify(project));
  // sibling_mode の2例は互いに矛盾するので family の方だけ使う
  p.rules = golden.examples.map((e) => e.rule).filter((r) => r.id !== 'siblings-per-child');
  const res = T.solver.solve(p, { seed: 3, iterations: 20000 });
  const ev = T.metrics.evaluate(res);
  assert.equal(ev.hard.length, 0, ev.hard.join('\n'));
});

for (const bad of golden.invalid) {
  test('不正なルールを拒否（検証器とスキーマの両方）: ' + bad.why, () => {
    const v = T.rules.validateRules([bad.rule]);
    assert.ok(v.errors.length > 0, '検証器が通してしまった');
    const s = validate(schema, { rules: [bad.rule] });
    assert.ok(s.length > 0, 'スキーマが通してしまった');
  });
}

for (const bad of golden.invalid_with_project) {
  test('名簿・当番と突き合わせて拒否: ' + bad.why, () => {
    const v = T.rules.validateRules([bad.rule], project);
    assert.ok(v.errors.length > 0);
  });
}

test('スキーマの type 一覧と検証器の type 一覧が一致する', () => {
  const types = schema.$defs.rule.oneOf.map((o) => o.properties.type.const).sort();
  assert.deepEqual(types, Object.keys(T.rules.RULE_TYPES).sort());
  assert.deepEqual(Object.keys(schema.$defs.who.properties).sort(), T.rules.WHO_KEYS.slice().sort());
  assert.deepEqual(Object.keys(schema.$defs.duty.properties).sort(), T.rules.DUTY_KEYS.slice().sort());
});

test('同じ名前が2家庭あると、名前では指定できない', () => {
  const p = JSON.parse(JSON.stringify(project));
  p.families[1].name = p.families[0].name;
  const v = T.rules.validateRules([{ id: 'a', type: 'avoid', who: { families: [p.families[0].name] }, duty: { all: true }, level: 'hard', text: 'x' }], p);
  assert.match(v.errors[0].message, /2件/);
  const ok = T.rules.validateRules([{ id: 'a', type: 'avoid', who: { families: [p.families[0].id] }, duty: { all: true }, level: 'hard', text: 'x' }], p);
  assert.equal(ok.errors.length, 0);
});

test('「さん」付けでも名簿の名前に解決できる', () => {
  assert.equal(T.rules.resolveFamily('青木さん', project).family.id, 'F01');
});

test('id の重複を拒否', () => {
  const r = { id: 'a', type: 'min_gap_days', days: 7, text: 'x' };
  assert.equal(T.rules.validateRules([r, r]).ok, false);
});

test('対象の判定: 学年のまとまり・曜日・時間帯', () => {
  const fam = { id: 'Z', name: 'Z', children: [{ grade: 2 }] };
  assert.equal(T.rules.matchWho({ bands: ['低学年'] }, fam, project), true);
  assert.equal(T.rules.matchWho({ bands: ['高学年'] }, fam, project), false);
  assert.equal(T.rules.matchWho({ all: true, not: { grades: [2] } }, fam, project), false);
  const duty = { type: 'hata', date: '2027-04-14', start: '07:40' }; // 水曜
  assert.equal(T.rules.matchDuty({ weekdays: [3], time: 'morning' }, duty), true);
  assert.equal(T.rules.matchDuty({ weekdays: [3], time: 'evening' }, duty), false);
});
