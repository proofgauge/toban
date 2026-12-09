'use strict';
// examples/grok_trial: 普通の日本語の依頼に対して Grok Bot が（skills/toban-rules/SKILL.md に従って）書いた答えを、実際の検証器・CLI・ソルバーに通す。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const T = require('../src/index.js');

const ROOT = path.join(__dirname, '..');
const TRIAL = path.join(ROOT, 'examples', 'grok_trial');
const cases = JSON.parse(fs.readFileSync(path.join(TRIAL, 'cases.json'), 'utf8'));
const project = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'demo-school.json'), 'utf8'));
const load = (f) => JSON.parse(fs.readFileSync(path.join(TRIAL, f), 'utf8'));
// アプリの「検査する」と同じ: 既存ルールに連結して検査し、新しい分だけ見る
const appCheck = (rules) => { const v = T.rules.validateRules(project.rules.concat(rules), project); const own = (x) => x.index >= project.rules.length; return { errors: v.errors.filter(own), warnings: v.warnings.filter(own) }; };
const cli = (args) => spawnSync(process.execPath, [path.join(ROOT, 'cli', 'toban.js'), ...args], { encoding: 'utf8' });

for (const c of cases.filter((x) => !x.reject)) {
  test('試運転 ' + c.id + ': 答えは検査を通り、ルール数・質問数が記録どおり (' + c.kind + ')', () => {
    const d = load(c.file);
    assert.equal(appCheck(d.rules || []).errors.length, 0, JSON.stringify(appCheck(d.rules || []).errors));
    assert.equal((d.rules || []).length, c.rules);
    assert.equal((d.questions || []).length, c.questions);
    for (const r of d.rules || []) assert.deepEqual(appCheck([r]).warnings, [], 'text に事情・法律の話が残っている: ' + r.text);
    const out = cli(['validate-rules', path.join(TRIAL, c.file), '--project', path.join(ROOT, 'examples', 'demo-school.json')]);
    assert.equal(out.status, 0, out.stdout + out.stderr);
  });
}
for (const c of cases.filter((x) => x.reject)) {
  test('試運転 ' + c.id + ': 悪い答えは拒否される (' + c.reject + ')', () => {
    const d = load(c.file);
    assert.ok(appCheck(d.rules).errors.some((e) => e.message.includes(c.reject)), JSON.stringify(appCheck(d.rules).errors));
    const out = cli(['validate-rules', path.join(TRIAL, c.file), '--project', path.join(ROOT, 'examples', 'demo-school.json')]);
    assert.equal(out.status, 1, out.stdout);
    assert.ok(out.stdout.includes(c.reject), out.stdout);
  });
}

test('CLI: 質問だけの答え（rules を省略）も受け付ける。ルールが無いことを伝える', () => {
  const f = path.join(require('os').tmpdir(), 'toban-qonly-' + process.pid + '.json');
  fs.writeFileSync(f, JSON.stringify({ questions: ['何回ですか？'] }));
  const out = cli(['validate-rules', f, '--project', path.join(ROOT, 'examples', 'demo-school.json')]);
  fs.unlinkSync(f);
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.match(out.stdout, /ルールは作られていません/);
});

test('CLI: --project なしは、突き合わせていないと明示する', () => {
  const out = cli(['validate-rules', path.join(TRIAL, 'answers/t09.json')]);
  assert.match(out.stdout, /--project を付けていない/);
});

test('検証器: text に法律・家庭の事情の話が入っていると警告する（ルールの中身は変わらない）', () => {
  const r = { id: 'x1', type: 'load_factor', who: { exempt: ['ひとり親'] }, factor: 0, level: 'hard', text: 'ひとり親は法律で免除しなきゃいけないので免除' };
  const v = T.rules.validateRules([r], project);
  assert.equal(v.errors.length, 0);
  assert.ok(v.warnings.some((w) => w.message.includes('「法律」')));
});

test('試運転: 答えのルールを全部入れた当番表が、依頼どおりに組める（ソルバーとは別の検査）', () => {
  const { verify } = require('../examples/grok_trial/verify_trial.js');
  const { r } = verify(1);
  assert.equal(r['全体: 埋まらない枠'], 0);
  assert.equal(r['全体: hard条件の違反(独立検査器)'], 0);
  assert.ok(r['t01 旗当番の月最大回数(2以下)'] <= 2);
  for (const k of ['t02 卒業式の受付で6年生の親でない人', 't03 役員が夏祭り(なるべく0)', 't08 ひとり親の家庭の当番回数(0)', 't09 石田と上野が同じ日(0)', 't09 青木の水曜の当番(0)', 't10 高学年の親の資源回収(0)']) assert.equal(r[k], 0, k);
});
