'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { execFileSync } = require('node:child_process');
const T = require('../src/index.js');
const E = T.export;

function project() {
  return {
    name: '春の当番',
    families: [
      { id: 'A', name: '佐藤', history: 8, exempt: { category: '介護', factor: 0.5 }, tags: ['個別タグ'] },
      { id: 'B', name: '田中', history: 2 },
      { id: 'C', name: '山田', exempt: { category: '本人の事情', factor: 0 } }
    ],
    dutyTypes: [{ id: 'flag', name: '旗当番', burden: 1, slots: 2, start: '07:30', end: '08:00', place: '西門' }],
    duties: [
      { id: 'day1', type: 'flag', date: '2027-04-01', note: '係だけのメモ' },
      { id: 'day2', type: 'flag', date: '2027-04-08', note: '別のメモ' }
    ]
  };
}
const result = (p = project()) => ({ model: T.model.prepare(p), slotFam: [0, 1, 1, -1] });
const xmlOf = (bytes) => Object.values(E.unzip(bytes)).join('\n');

test('配布用は当番表だけ、係用ファイルだけに持ち分や個別の事情が入る', () => {
  const r = result();
  const files = E.unzip(E.scheduleXLSX(r));
  assert.equal(Object.keys(files).filter((name) => name.startsWith('xl/worksheets/')).length, 1);
  for (const content of [Object.values(files).join(''), E.scheduleCSV(r)]) {
    for (const s of ['佐藤・田中', '（未定）', '西門', '07:30', '08:00']) assert.ok(content.includes(s));
    assert.doesNotMatch(content, /山田|家庭別|説明|介護|事情|前年度|持ち分|メモ|個別タグ/);
  }
  for (const content of [xmlOf(E.resultXLSX(r)), E.familyCSV(r)]) {
    for (const s of ['佐藤', '田中', '山田', '介護', '前年度', '持ち分']) assert.ok(content.includes(s));
  }
});

test('先頭の家庭も個別出力でき、同じ枠の相手、未定、他の日程が入らない', () => {
  const r = result();
  const csv = E.parseCSV(E.scheduleCSV(r, 0));
  assert.deepEqual(csv[1], ['2027-04-01', '木', '旗当番', '07:30', '08:00', '西門', '佐藤']);
  assert.equal(csv.length, 2);
  for (const s of [xmlOf(E.scheduleXLSX(r, 0)), E.scheduleCSV(r, 0), E.icsForFamily(r, 0)]) {
    assert.match(s, /佐藤/);
    assert.doesNotMatch(s, /田中|山田|未定|2027-?04-?08|介護|前年度|メモ/);
  }
  assert.equal(E.scheduleRows(r, 1).length, 2);
  assert.deepEqual(E.scheduleRows(r, 2), []);
  const edited = T.edit.replace(r, 0, -1).result;
  assert.deepEqual(E.scheduleRows(edited, 0), []);
  assert.doesNotMatch(xmlOf(E.scheduleXLSX(edited, 0)), /佐藤|田中/);
  assert.deepEqual(r.slotFam, [0, 1, 1, -1]);
});

test('家庭の選択が不正な場合は全体表に戻さず停止する', () => {
  for (const idx of [-1, NaN, 3, '0', '', 0.5, false]) {
    for (const exp of [E.scheduleCSV, E.scheduleXLSX, E.icsForFamily, E.familyFileStem]) {
      assert.throws(() => exp(result(), idx), /配布先/);
    }
  }
});

test('カレンダーは同名・区切り文字を含む呼び名でも家庭ごとに独立したファイルになる', () => {
  const p = project();
  p.families[0].name = p.families[1].name = '佐藤/田中:土曜';
  p.families[1].id = '家庭B\r\n改行';
  p.duties[0].id = '当番\r改行';
  const r = result(p);
  const files = E.calendarFiles(r);
  assert.equal(files.length, 2);
  const unpacked = E.unzip(E.zip(files));
  assert.equal(Object.keys(unpacked).length, 2);
  for (const { name, data } of files) {
    assert.doesNotMatch(name, /[\\/:?\r\n]/);
    assert.doesNotMatch(data, /\r(?!\n)|\r\n改行|メモ/);
    assert.equal(data, unpacked[name]);
  }
  assert.match(files[1].data, /家庭B\\n改行/);
});

test('カレンダーの開始時刻のみ、終日、同日内の終了時刻を区別する', () => {
  const p = project();
  delete p.dutyTypes[0].end;
  assert.doesNotMatch(E.icsForFamily(result(p), 0), /DTEND/);
  delete p.dutyTypes[0].start;
  assert.match(E.icsForFamily(result(p), 0), /DTSTART;VALUE=DATE:20270401\r\nDTEND;VALUE=DATE:20270402/);
  p.duties[0].end = '09:00';
  assert.equal(T.model.validateProject(p).ok, false);
  for (const start of ['09:00', '12:00', '24:30', '9:60']) {
    p.duties[0].start = start;
    assert.equal(T.model.validateProject(p).ok, false);
  }
  p.duties[0].start = '08:00';
  assert.match(E.icsForFamily(result(p), 0), /DTEND;TZID=Asia\/Tokyo:20270401T090000/);
});

test('配布用と係用のCSVは文字列の先頭を保護し、Excelには数式を入れない', () => {
  const p = project();
  p.families[0].name = '=A1';
  p.dutyTypes[0].place = '　＋駅前';
  const r = result(p), rows = E.parseCSV(E.scheduleCSV(r, 0));
  assert.equal(rows[1].at(-1), "'=A1");
  assert.equal(rows[1].at(-2), "'　＋駅前");
  assert.equal(E.parseCSV(E.familyCSV(r))[1][1], "'=A1");
  const xml = xmlOf(E.scheduleXLSX(r, 0));
  assert.match(xml, />=A1<\/t>/);
  assert.doesNotMatch(xml, /<f[ >]/);
});

test('CLIの配布用フォルダは控えとカレンダー一式を分ける', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'toban-delivery-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const f = path.join(tmp, 'in.json'), out = path.join(tmp, 'out');
  fs.writeFileSync(f, JSON.stringify(project()));
  execFileSync(process.execPath, [path.resolve(__dirname, '../cli/toban.js'), 'solve', f, '-o', out, '--iterations', '100']);
  assert.deepEqual(fs.readdirSync(out).sort(), ['係用', '当番表.csv', '当番表.xlsx'].sort());
  assert.doesNotMatch(xmlOf(fs.readFileSync(path.join(out, '当番表.xlsx'))), /介護|前年度|メモ/);
  assert.match(xmlOf(fs.readFileSync(path.join(out, '係用', '当番表と説明.xlsx'))), /介護/);
  assert.equal(fs.readdirSync(path.join(out, '係用', 'ical')).length, 2);
});
