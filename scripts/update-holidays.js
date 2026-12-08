#!/usr/bin/env node
/* 内閣府の祝日CSV（syukujitsu.csv）を取得して src/holidays-data.js を作り直す（開発者・リリース担当用）。
 * ブラウザと違い Node には CORS の制限がないので、ここでは直接取得できる。利用者のPCでは使わない。 */
'use strict';
const fs = require('fs'), path = require('path');
const URL_ = 'https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv';
(async () => {
  let buf;
  if (process.argv[2]) buf = fs.readFileSync(process.argv[2]);
  else { const r = await fetch(URL_); if (!r.ok) throw new Error('HTTP ' + r.status); buf = Buffer.from(await r.arrayBuffer()); }
  require('../src/util.js'); require('../src/holidays.js');
  const T = globalThis.Toban;
  const parsed = T.holidays.parseCSV(new Uint8Array(buf));
  const rows = parsed.rows.filter((r) => r[0] >= '2015-01-01');
  const d = new Date(), today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const out = '/* 自動生成: node scripts/update-holidays.js （手で編集しない）\n * 出典: 内閣府「国民の祝日について」 ' + URL_ + '\n */\n' +
    "(function (T) { 'use strict';\n  T.holidaysData = " + JSON.stringify({ source: URL_, fetchedAt: today, maxYear: parsed.maxYear, rows }) + ";\n})(globalThis.Toban = globalThis.Toban || {});\n";
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'holidays-data.js'), out);
  console.log('src/holidays-data.js を更新しました: ' + rows.length + '件（2015年〜' + parsed.maxYear + '年）、取得日 ' + today);
})().catch((e) => { console.error(e.message); process.exit(1); });
