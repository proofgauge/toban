'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const T = require('../src/index.js');
const H = T.holidays;
const sjis = fs.readFileSync(path.join(__dirname, 'fixtures', 'syukujitsu-2024-2027.sjis.csv'));

test('Shift_JIS の内閣府CSVを読める（バイト列のまま）', () => {
  const r = H.parseCSV(new Uint8Array(sjis));
  assert.equal(r.minYear, 2024); assert.equal(r.maxYear, 2027);
  assert.deepEqual(r.rows.find((x) => x[0] === '2027-05-03'), ['2027-05-03', '憲法記念日']);
  assert.ok(r.rows.length > 50);
});
test('UTF-8（BOMつき）や貼り付けた文字列でも読める', () => {
  const text = new TextDecoder('shift_jis').decode(sjis);
  assert.equal(H.parseCSV('\uFEFF' + text).rows.length, H.parseCSV(new Uint8Array(sjis)).rows.length);
  assert.equal(H.parseCSV(new Uint8Array(Buffer.from(text, 'utf8'))).maxYear, 2027);
});
test('別のファイルは拒否する', () => {
  assert.throws(() => H.parseCSV('a,b\n1,2\n'), /祝日CSV/);
  assert.throws(() => H.parseCSV('国民の祝日・休日月日,国民の祝日・休日名称\n2027/1/1,元日\n'), /件しか/);
  assert.throws(() => H.parseCSV(new Uint8Array([0xff, 0xfe, 0x00])), /祝日CSV/);
});
test('同梱データは内閣府CSV由来で、2027年を含む', () => {
  const b = H.bundled();
  assert.equal(b.source, 'https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv');
  assert.ok(b.maxYear >= 2027 && b.rows.length > 100 && /^\d{4}-\d{2}-\d{2}$/.test(b.fetchedAt));
  assert.ok(b.rows.some((r) => r[0] === '2027-09-23' && r[1] === '秋分の日'));
});
test('合成: 取り込んだ年は取り込みデータが優先、無い年は同梱データ', () => {
  const bund = { rows: [['2027-01-01', '元日'], ['2027-01-11', '成人の日'], ['2026-01-01', '元日']], maxYear: 2027, fetchedAt: '2026-01-01' };
  const cache = { rows: [['2027-01-01', '元日'], ['2027-02-11', '建国記念の日'], ['2028-01-01', '元日']], maxYear: 2028, fetchedAt: '2027-12-01' };
  const d = H.merged(cache, bund);
  assert.equal(d.maxYear, 2028);
  assert.equal(d.map['2027-01-11'], undefined, '2027年は取り込み側が優先（同梱の成人の日は使わない）');
  assert.equal(d.map['2027-02-11'], '建国記念の日');
  assert.equal(d.originByYear[2026], 'bundled'); assert.equal(d.originByYear[2027], 'cache'); assert.equal(d.originByYear[2028], 'cache');
  const d0 = H.merged(null, bund);
  assert.equal(d0.map['2027-01-11'], '成人の日');
});
test('範囲内の祝日と、データのない年の警告', () => {
  const d = H.merged(null);
  const r = H.between(d, '2027-04-01', '2028-03-31');
  assert.ok(r.dates.includes('2027-05-03') && r.dates.includes('2027-11-23'));
  assert.deepEqual(r.missingYears, [2028].filter((y) => y > d.maxYear));
  assert.deepEqual(H.between(d, '2030-01-01', '2031-12-31').missingYears, [2030, 2031]);
});
test('describe: 出典と日付の表示文', () => {
  const t = H.describe(H.merged(null));
  assert.match(t.bundled, /内閣府/); assert.match(t.bundled, /取得日 \d{4}-\d{2}-\d{2}/);
  assert.match(t.cache, /ありません/);
});
