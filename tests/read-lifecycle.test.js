'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

const KEY = 'toban.project.v1';
const code = readFileSync(require.resolve('../app/app.js'), 'utf8');
const project = name => JSON.stringify({ format: 'toban/1', name, families: [], duties: [], dutyTypes: [], rules: [] });

function session(initial, full = false) {
  const storage = new Map([[KEY, initial]]), nodes = new Map(), handlers = {};
  const downloads = [], prompts = [], reads = [];
  function el(key) {
    if (!nodes.has(key)) nodes.set(key, {
      classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, click() {}, remove() {}
    });
    return nodes.get(key);
  }
  const context = {
    location: { hash: '' }, Blob, URLSearchParams, URL: { createObjectURL(file) { downloads.push(file); return 'blob:test'; } },
    Toban: { util: {}, rules: {}, holidays: { LS_HOL: 'holidays' }, export: { FAMILY_HEADER: [] } },
    setTimeout() {}, clearTimeout() {}, confirm(msg) { prompts.push(msg); return true; },
    document: { querySelector: el, querySelectorAll: () => [], createElement: el, body: el('body'),
      addEventListener(type, fn) { handlers[type] = fn; } },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem(key, value) {
        if (full) throw new Error('quota');
        storage.set(key, value);
      },
      removeItem: key => storage.delete(key)
    },
    FileReader: class {
      readAsText(file) { reads.push(() => { this.result = file.text; this.onload(); }); }
    },
    addEventListener() {}
  };
  context.window = context;
  runInNewContext(code, context);
  function act(name) {
    handlers.click({ target: { closest: selector => selector === '[data-act]' ?
      { dataset: { act: name }, tagName: 'BUTTON' } : null }, preventDefault() {} });
  }
  function select(text, id = 'f-json') {
    handlers.change({ target: { id, dataset: {}, files: [{ text }] } });
    return reads.shift();
  }
  return { act, select, storage, el, downloads, prompts };
}

test('消去後に遅れた読込が届いても復活せず、新規の読込だけ受け付ける', () => {
  const { act, select, storage, prompts } = session(project('old'));
  const finish = select(project('delayed'));
  act('wipe');
  finish();
  assert.equal(storage.has(KEY), false);
  assert.equal(prompts.length, 1);
  select(project('fresh'))();
  assert.equal(JSON.parse(storage.get(KEY)).name, 'fresh');
});

test('後で選んだファイルを先の読み込み結果で置き換えない', () => {
  const { select, storage, prompts } = session(project('old'));
  const first = select(project('first')), second = select(project('second'));
  second(); first();
  assert.equal(JSON.parse(storage.get(KEY)).name, 'second');
  assert.equal(prompts.length, 1);
});

test('切り替え前の名簿も無効にする', () => {
  const { act, select, storage } = session(project('old'));
  const finish = select('row', 'f-csv');
  act('new');
  const fresh = storage.get(KEY);
  finish();
  assert.equal(storage.get(KEY), fresh);
  assert.deepEqual(JSON.parse(fresh).families, []);
});

test('壊れた保存内容を上書きせずに元の文字列を取り出せる', async () => {
  const raw = '{"name":"例",';
  const { act, storage, el, downloads, prompts } = session(raw);
  assert.match(el('#main').innerHTML, /元のデータをそのまま保存/);
  assert.match(el('#main').innerHTML, /data-act="persist" disabled/);
  assert.match(el('#main').innerHTML, /自動保存されていません/);
  act('recovery');
  assert.equal(await downloads[0].text(), raw);
  act('new');
  act('savejson');
  assert.equal(storage.get(KEY), raw);
  assert.match(el('#savestate').textContent, /自動保存を止めました/);
  assert.equal(JSON.parse(await downloads[1].text()).format, 'toban/1');
  act('wipe');
  assert.match(prompts.at(-1), /元のデータも消えます/);
  assert.equal(storage.has(KEY), false);
  act('new');
  assert.equal(JSON.parse(storage.get(KEY)).format, 'toban/1');
});

test('壊れたデータを別タブで修正した場合は退避も消去もしない', () => {
  const { storage, act, downloads, el } = session('{"families":{}}');
  assert.match(el('#savestate').textContent, /読み込めない/);
  storage.set(KEY, project('newer'));
  act('recovery');
  act('wipe');
  assert.equal(storage.get(KEY), project('newer'));
  assert.equal(downloads.length, 0);
  assert.match(el('#savestate').textContent, /別のタブ/);
});

test('書き込めない場合も既存の表を読める', async () => {
  const { el, act, downloads, storage } = session(project('quota-work'), true);
  assert.match(el('#main').innerHTML, /quota-work/);
  assert.match(el('#main').innerHTML, /自動保存されていません/);
  act('savejson');
  assert.equal(JSON.parse(await downloads[0].text()).name, 'quota-work');
  assert.equal(storage.get(KEY), project('quota-work'));
});

test('起動だけでは保存データを整形して書き戻さない', () => {
  const original = JSON.stringify(JSON.parse(project('intact')), null, 2);
  const { storage, act, el } = session(original);
  assert.equal(storage.get(KEY), original);
  act('savejson');
  assert.match(el('#main').innerHTML, /ダウンロードを始めた日/);
});
