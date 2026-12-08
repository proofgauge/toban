#!/usr/bin/env node
/* app/template.html に CSS と JS を埋め込み、1ファイルで動く site/toban.html を作る（ネットワーク不要・依存なし） */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const SRC = ['src/util.js', 'src/rules.js', 'src/model.js', 'src/solver.js', 'src/metrics.js', 'src/export.js', 'src/holidays-data.js', 'src/holidays.js', 'src/edit.js', 'src/demo.js', 'app/app.js'];
const js = SRC.map((p) => '/* ---- ' + p + ' ---- */\n' + read(p).replace(/<\/script/gi, '<\\/script')).join('\n');
const html = read('app/template.html').replace('/*STYLE*/', () => read('app/style.css')).replace('/*SCRIPTS*/', () => js);
// module 読み込み・fetch・XHR・外部URLのタグは使わない（file:// で開いても動くように）
if (/type=["']module["']/.test(html) || /\bfetch\s*\(|XMLHttpRequest|sendBeacon|importScripts/.test(js)) { console.error('file:// で動かなくなるおそれのある記述があります（module / fetch / XHR）'); process.exit(1); }
// 外部URLを読み込むタグが混ざっていないことを確かめる
if (/<(script|link|img|iframe)[^>]+(src|href)=["']?https?:/i.test(html)) { console.error('外部リソースへの参照があります'); process.exit(1); }
const out = path.join(root, 'site', 'toban.html');
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  if (cur !== html) { console.error('site/toban.html が古いです。npm run build を実行してください'); process.exit(1); }
  console.log('site/toban.html は最新です'); process.exit(0);
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log('書き出しました: site/toban.html（' + Math.round(html.length / 1024) + 'KB）');
