'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'toban.html'), 'utf8');

test('配布物 toban.html は1ファイルで、file:// で壊れる記述がない', () => {
  assert.ok(!/type=["']module["']/.test(html), 'module なし');
  assert.ok(!/<script[^>]+src=/i.test(html), '外部スクリプトなし');
  assert.ok(!/<link[^>]+href=/i.test(html), '外部CSSなし');
  assert.ok(!/<img[^>]+src=["']https?:/i.test(html), '外部画像なし');
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|importScripts/.test(html.replace(/<style>[\s\S]*?<\/style>/, '')), '通信APIを使わない');
});
test('CSP: すべて none（通信を許可しない）', () => {
  const m = /Content-Security-Policy" content="([^"]+)"/.exec(html);
  assert.ok(m);
  assert.match(m[1], /default-src 'none'/); assert.match(m[1], /connect-src 'none'/); assert.match(m[1], /form-action 'none'/);
  assert.ok(!/https?:/.test(m[1]), '許可するオリジンがない');
});
test('外部へのリンクは内閣府の祝日CSVの手動リンクだけ', () => {
  const urls = [...html.matchAll(/https?:\/\/[^\s"'`<>)\\]+/g)].map((x) => x[0]);
  const allowed = urls.filter((u) => !/^https?:\/\/(www8\.cao\.go\.jp\/chosei\/shukujitsu\/syukujitsu\.csv|www\.w3\.org\/|schemas\.openxmlformats\.org\/|json-schema\.org\/|toban\.invalid)/.test(u));
  assert.deepEqual(allowed, [], allowed.join('\n'));
});
