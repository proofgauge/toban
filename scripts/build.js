#!/usr/bin/env node
/* app/template.html に CSS と JS を埋め込み、1ファイルで動く site/index.html を作る（ネットワーク不要・依存なし） */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const SRC = ['src/util.js', 'src/rules.js', 'src/model.js', 'src/solver.js', 'src/metrics.js', 'src/export.js', 'src/demo.js', 'app/app.js'];
const js = SRC.map((p) => '/* ---- ' + p + ' ---- */\n' + read(p).replace(/<\/script/gi, '<\\/script')).join('\n');
const html = read('app/template.html').replace('/*STYLE*/', () => read('app/style.css')).replace('/*SCRIPTS*/', () => js);
// 外部URLを読み込むタグが混ざっていないことを確かめる
if (/<(script|link|img|iframe)[^>]+(src|href)=["']?https?:/i.test(html)) { console.error('外部リソースへの参照があります'); process.exit(1); }
const out = path.join(root, 'site', 'index.html');
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  if (cur !== html) { console.error('site/index.html が古いです。npm run build を実行してください'); process.exit(1); }
  console.log('site/index.html は最新です'); process.exit(0);
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log('書き出しました: site/index.html（' + Math.round(html.length / 1024) + 'KB）');
