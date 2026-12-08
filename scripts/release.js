#!/usr/bin/env node
/* 配布用の zip を作る: release/toban-v<version>.zip
 * 中身: toban.html（1ファイル・ダブルクリックで動く）、使い方.txt、LICENSE、サンプル、Grok Bot 用スキル */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const root = path.join(__dirname, '..');
const T = require('../src/index.js');
const ver = require('../package.json').version;
cp.execFileSync(process.execPath, [path.join(__dirname, 'build.js')], { stdio: 'inherit' });
const rd = (p) => fs.readFileSync(path.join(root, p));
const crlf = (s) => '\uFEFF' + s.replace(/\r?\n/g, '\r\n');
const dir = 'toban-v' + ver + '/';
const demo = JSON.stringify(T.demo.demoProject(), null, 1) + '\n';
const files = [
  { name: dir + 'toban.html', data: rd('site/toban.html') },
  { name: dir + '使い方.txt', data: crlf(rd('docs/使い方.txt').toString('utf8')) },
  { name: dir + 'LICENSE', data: rd('LICENSE') },
  { name: dir + 'examples/デモ（架空の学校）.json', data: demo },
  { name: dir + 'examples/名簿ひな形.csv', data: T.export.toCSV([T.export.FAMILY_HEADER, ['F01', '青木', '1;4', '役員', '運転可', '水', '2027-05-10', '', '', '', '', 'hata', '6']]) },
  { name: dir + 'grok/SKILL.md', data: rd('skills/toban-rules/SKILL.md') }
];
fs.mkdirSync(path.join(root, 'release'), { recursive: true });
const out = path.join(root, 'release', 'toban-v' + ver + '.zip');
fs.writeFileSync(out, T.export.zip(files));
console.log('書き出しました: release/toban-v' + ver + '.zip（' + Math.round(fs.statSync(out).size / 1024) + 'KB）');
