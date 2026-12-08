'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/index.js');

const demo = T.demo.demoProject();
const res = T.solver.solve(demo, { seed: 1, iterations: 20000 });

test('xlsx: ZIPとして正しく、2シート入っている', () => {
  const bytes = T.export.resultXLSX(res);
  const files = T.export.unzip(bytes);
  assert.ok(files['xl/workbook.xml'].includes('当番表'));
  assert.ok(files['xl/workbook.xml'].includes('家庭別と説明'));
  assert.ok(files['xl/worksheets/sheet1.xml'].includes('旗当番'));
  assert.ok(files['[Content_Types].xml'].includes('sheet2.xml'));
});

test('iCal: 家庭の当番の数だけ予定があり、CRLF・75オクテット以内', () => {
  const f = 0, n = res.slotFam.filter((x) => x === f).length;
  const ics = T.export.icsForFamily(res, f, { stamp: '20261209T000000Z' });
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, n);
  assert.ok(!/[^\r]\n/.test(ics), 'LF だけの改行がある');
  ics.split('\r\n').forEach((line) => assert.ok(Buffer.byteLength(line, 'utf8') <= 75, line));
  assert.match(ics, /DTSTART;TZID=Asia\/Tokyo:2027\d{4}T\d{6}/);
});

test('iCal: 長い日本語の行を折り返しても内容は失われない', () => {
  const p = JSON.parse(JSON.stringify(demo)); p.dutyTypes[0].place = 'あ'.repeat(80);
  const r = T.solver.solve(p, { seed: 1, iterations: 1000 });
  const f = r.slotFam.find((x, s) => r.model.duties[r.model.slots[s].d].type === 'hata');
  const ics = T.export.icsForFamily(r, f, { stamp: '20261209T000000Z' });
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('LOCATION:' + 'あ'.repeat(80)));
});

test('家庭CSV: 書き出して読み戻すと同じ', () => {
  const csv = T.export.familiesToCSV(demo.families);
  const back = T.export.familiesFromCSV(csv);
  assert.deepEqual(back.errors, []);
  const norm = (f) => ({ id: f.id, name: f.name, g: f.children.map((c) => c.grade), tags: f.tags, skills: f.skills, ngW: f.ngWeekdays, ngD: f.ngDates, ex: f.exempt || null, v: f.volunteer, h: f.history });
  assert.deepEqual(back.families.map(norm), demo.families.map(norm));
});

test('CSV: カンマ・改行・引用符を含むセル', () => {
  const rows = T.export.parseCSV(T.export.toCSV([['a,b', 'c"d', 'e\nf']]));
  assert.deepEqual(rows, [['a,b', 'c"d', 'e\nf']]);
});

test('当番表CSV: 全当番が1行ずつ', () => {
  const lines = T.export.parseCSV(T.export.scheduleCSV(res));
  assert.equal(lines.length, res.model.duties.length + 1);
});

test('当番日程の一括作成: 祝日と長期休みを除く', () => {
  const d = T.demo.generateDuties({ type: 'hata', from: '2027-07-19', to: '2027-07-23', weekdays: [1, 2, 3, 4, 5], exclude: ['2027-07-19', ['2027-07-21', '2027-08-31']] });
  assert.deepEqual(d.map((x) => x.date), ['2027-07-20']);
  const sat = T.demo.generateDuties({ type: 's', from: '2027-04-01', to: '2027-06-30', nthWeekday: { weekday: 6, n: 2 } });
  assert.deepEqual(sat.map((x) => x.date), ['2027-04-10', '2027-05-08', '2027-06-12']);
});
