// 配布 zip を展開して、file:// で toban.html をヘッドレス Chrome で実際に操作する確認（CDP直接・依存なし）。
// 使い方: npm run release && node scripts/e2e.mjs
// 管理端末が file:// を禁止しているときは --loopback で同じ配布物を 127.0.0.1 から確認できる。
//  - 日本語・空白を含む場所に展開して file:// で開く（Windows のユーザー名が日本語でも動くことの確認）
//  - 外部への通信が1件も起きないこと（Network のログ ＋ CSP違反）を確かめる
//  - 書き出し（xlsx・csv・iCal・zip・JSON）を本当にダウンロードして中身を検査する
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('../src/index.js');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ver = require('../package.json').version;
const chrome = process.env.CHROME || 'google-chrome';

// --- 配布 zip を展開（日本語・空白入りの場所）
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'toban-e2e-'));
const base = path.join(work, 'とうばん 検証 フォルダ'); fs.mkdirSync(base);
const zipPath = path.join(root, 'release', 'toban-v' + ver + '.zip');
if (!fs.existsSync(zipPath)) { console.error('先に npm run release を実行してください'); process.exit(2); }
const files = T.export.unzip(new Uint8Array(fs.readFileSync(zipPath)));
for (const [name, text] of Object.entries(files)) { const p = path.join(base, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
const html = path.join(base, 'toban-v' + ver, 'toban.html');
// 既定の file:// 確認はそのまま残す。代替モードでは展開したHTMLだけを返す。
const loopback = process.argv.includes('--loopback');
const server = loopback ? createServer((req, res) => {
  if (req.url !== '/toban.html') { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(fs.readFileSync(html));
}) : null;

const dlDir = path.join(work, 'downloads'); fs.mkdirSync(dlDir);
// 祝日CSVの試験用ファイル（内閣府の形式。2028年分は試験用に2027年の行の年を替えたもの＝実際の祝日ではない）
const sjisFixture = path.join(root, 'tests', 'fixtures', 'syukujitsu-2024-2027.sjis.csv');
const csv2028 = path.join(work, 'syukujitsu-2028-test.csv');
const shifted = T.holidays.bundled().rows.filter((r) => r[0] >= '2026').map((r) => '2028/' + (+r[0].slice(5, 7)) + '/' + (+r[0].slice(8, 10)) + ',' + r[1]);
fs.writeFileSync(csv2028, '国民の祝日・休日月日,国民の祝日・休日名称\n' + shifted.join('\n') + '\n');
// 上の整形が崩れていないかを確かめておく
const parsed2028 = T.holidays.parseCSV(fs.readFileSync(csv2028, 'utf8'));
if (parsed2028.maxYear !== 2028) throw new Error('試験用CSVの作成に失敗');
const jsonCsvFam = path.join(work, 'fam.csv');

// --- Chrome の起動（CI で、デバッグ用ポートが応答する前に進んでしまうことがあったので、応答を待ってから始め、だめなら1回だけ起動し直す）
const STARTUP_TIMEOUT_MS = +(process.env.E2E_STARTUP_TIMEOUT_MS || 30000);   // 1回の起動で、デバッグ用ポートの応答を待つ上限
const LAUNCH_ATTEMPTS = 2;                                                    // 最初の起動 ＋ 起動し直し1回

// /json/version を繰り返し読み、webSocketDebuggerUrl が入るまで待つ
async function waitForDebugger(inst, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let last = '（まだ一度も応答なし）';
  while (Date.now() < deadline) {
    if (inst.spawnError) return { ok: false, why: 'Chrome を起動できませんでした: ' + inst.spawnError.message + '（CHROME=' + chrome + '）' };
    if (inst.exit) return { ok: false, why: 'Chrome が途中で終了しました（終了コード ' + inst.exit.code + (inst.exit.signal ? '、シグナル ' + inst.exit.signal : '') + '）' };
    try {
      const r = await fetch('http://127.0.0.1:' + inst.port + '/json/version');
      const v = await r.json();
      if (v && typeof v.webSocketDebuggerUrl === 'string' && v.webSocketDebuggerUrl) return { ok: true, version: v };
      last = '/json/version は応答しましたが webSocketDebuggerUrl がありません';
    } catch (e) { last = (e.cause && e.cause.code) || e.message; }
    await sleep(250);
  }
  return { ok: false, why: Math.round(timeoutMs / 1000) + '秒たっても Chrome のデバッグ用ポート（127.0.0.1:' + inst.port + '）が応答しませんでした。最後の状態: ' + last };
}

// デバッグ用ポートが応答するまで起動する。だめなら Chrome を止めて、別のポート・別のプロファイルでもう1回だけ起動する
async function launchChrome() {
  const failures = [];
  for (let attempt = 1; attempt <= LAUNCH_ATTEMPTS; attempt++) {
    const port = 9333 + Math.floor(Math.random() * 500);
    const inst = { attempt, port, spawnError: null, exit: null, stderr: '' };
    inst.proc = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--allow-file-access-from-files=false', '--remote-debugging-port=' + port, '--user-data-dir=' + path.join(work, 'profile-' + attempt), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });   // detached: 別のプロセスグループにして、起動し直しのときに子プロセスごと止められるようにする
    inst.proc.on('error', (e) => { inst.spawnError = e; });
    inst.proc.on('exit', (code, signal) => { inst.exit = { code, signal }; });
    inst.proc.stderr.on('data', (d) => { inst.stderr = (inst.stderr + d).slice(-2000); });
    const t0 = Date.now();
    const w = await waitForDebugger(inst, STARTUP_TIMEOUT_MS);
    if (w.ok) {
      if (attempt > 1) console.log('Chrome を起動し直して、デバッグ用ポートの応答を確認しました（' + attempt + '回目）');
      return inst;
    }
    failures.push(attempt + '回目（ポート ' + port + '、' + ((Date.now() - t0) / 1000).toFixed(1) + '秒）: ' + w.why + (inst.stderr.trim() ? '\n    Chrome の出力: ' + inst.stderr.trim().split('\n').slice(-5).join('\n    ') : ''));
    stopChrome(inst);
    if (attempt < LAUNCH_ATTEMPTS) console.error('Chrome の起動 ' + attempt + '回目がだめだったので、起動し直します: ' + w.why);
  }
  const err = new Error('Chrome を ' + LAUNCH_ATTEMPTS + '回起動しましたが、どちらもデバッグ用ポートが応答しませんでした。ブラウザでの確認（e2e）は実行できていません（アプリの不具合とは限りません。Chrome があるか、CHROME の指定を確かめてください）。\n  - ' + failures.join('\n  - '));
  err.startup = true;
  throw err;
}

// Chrome とその子プロセスを止め、出力のパイプも閉じる（パイプが開いたままだと、確認が終わっても node が終了しない）
function stopChrome(inst) {
  if (!inst || !inst.proc) return;
  try { process.kill(-inst.proc.pid, 'SIGKILL'); } catch (e) { try { inst.proc.kill('SIGKILL'); } catch (e2) { /* すでに終了 */ } }
  try { inst.proc.stderr.destroy(); } catch (e) { /* */ }
  inst.proc.unref();
}

let chromeInst = null;
let ws, id = 0; const pending = new Map(); const errors = [], requests = [], violations = [], failed = new Map(), responded = new Set();
let pageURL = pathToFileURL(html).href;
const isLocal = (u) => /^(file|blob|data):/.test(u) || (loopback && (u === pageURL || u === new URL('/favicon.ico', pageURL).href));
// 管理端末の拡張機能が画面に追加するローカル画像は、外部通信と分けて集計する。
// 配布HTML自体から拡張機能を参照していないことも別途確認する。
let extensionImages = 0;
function extensionImage(event) {
  const req = event.request;
  return loopback && event.type === 'Image' && req.method === 'GET' && !req.postData &&
    /^chrome-extension:\/\/[a-p]{32}\/[a-zA-Z0-9_./-]+\.(?:png|svg|webp)$/.test(req.url);
}
const external = () => requests.filter((r) => !isLocal(r.url));
const checks = []; const ok = (name, cond, extra) => { checks.push([name, !!cond, extra]); };
try {
  if (server) {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    pageURL = 'http://127.0.0.1:' + server.address().port + '/toban.html';
    console.log('ローカルHTTPでテストします。file:// での動作は未確認です。');
  }
  chromeInst = await launchChrome();
  const port = chromeInst.port;
  let target;
  for (let i = 0; i < 40 && !target; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/json/list'); target = (await r.json()).find((t) => t.type === 'page'); } catch (e) { /* 下で待つ */ } if (!target) await sleep(250); }
  if (!target) { const err = new Error('Chrome のデバッグ用ポートは応答しましたが、操作用のページ（/json/list の type=page）が見つかりませんでした'); err.startup = true; throw err; }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); return; }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception ? d.params.exceptionDetails.exception.description : d.params.exceptionDetails.text);
    if (d.method === 'Network.requestWillBeSent' && extensionImage(d.params)) { extensionImages++; return; }
    if (d.method === 'Network.requestWillBeSent') requests.push({ id: d.params.requestId, url: d.params.request.url, method: d.params.request.method, hasBody: !!d.params.request.postData });
    if (d.method === 'Network.loadingFailed') failed.set(d.params.requestId, d.params.blockedReason || d.params.errorText);
    if (d.method === 'Network.responseReceived') responded.add(d.params.requestId);
    if (d.method === 'Log.entryAdded' && /Content Security Policy|violates/i.test(d.params.entry.text)) violations.push(d.params.entry.text);
  });
  const send = (method, params) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(expr.slice(0, 120) + ' → ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r.result.result.value; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Log.enable');
  await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir });
  const open = async () => { const nav = await send('Page.navigate', { url: pageURL }); if (nav.result.errorText) throw new Error('配布HTMLを開けません: ' + nav.result.errorText); await sleep(900); await ev(`window.confirm=()=>true; window.print=()=>{window.__printed=(window.__printed||0)+1}; true`); };
  const click = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) throw new Error('no ' + ${JSON.stringify(sel)}); e.click(); return true})()`);
  const setVal = (sel, v) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); e.value=${JSON.stringify(v)}; e.dispatchEvent(new Event('change',{bubbles:true})); return true})()`);
  const text = (sel) => ev(`document.querySelector(${JSON.stringify(sel || 'main')}).textContent`);
  const setFile = async (sel, file) => { const r = await send('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(sel)})` }); await send('DOM.setFileInputFiles', { files: [file], objectId: r.result.result.objectId }); await sleep(400); };
  const waitFile = async (pred, ms = 6000) => { for (let t = 0; t < ms; t += 150) { const f = fs.readdirSync(dlDir).filter((x) => !x.endsWith('.crdownload')).find(pred); if (f) { await sleep(100); return path.join(dlDir, f); } await sleep(150); } return null; };
  const tab = async (t) => { await click('#tabs [data-tab=' + t + ']'); await sleep(80); };

  // ===== 1. file:// で開く =====
  await open();
  ok(loopback ? 'ローカルHTTPで開ける' : 'file:// で開ける（日本語・空白入りの場所）', (await ev('location.href')) === pageURL && (await text('main')).includes('当番表を、公平に'));
  ok('ネットワークなしで画面が出る（JS例外なし）', errors.length === 0, errors[0]);

  // ===== 2. 個人情報が外に出ないこと =====
  const MARK = 'ヒミツ家ゼロ';
  await click('[data-act=new]'); await sleep(100);
  await click('[data-act=addfam]'); await setVal('[data-fi="0"] [data-fk=name]', MARK);
  const attempts = await ev(`(async()=>{const r={}; const name=${JSON.stringify(MARK)};
    r.fetch = await fetch('https://example.com/?n='+encodeURIComponent(name)).then(()=>'sent').catch(()=>'blocked');
    r.fetchCao = await fetch('https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv').then(()=>'sent').catch(()=>'blocked');
    r.post = await fetch('https://example.com/',{method:'POST',body:name}).then(()=>'sent').catch(()=>'blocked');
    r.beacon = navigator.sendBeacon('https://example.com/', name) ? 'sent' : 'blocked';
    r.img = await new Promise(res=>{const i=new Image(); i.onload=()=>res('sent'); i.onerror=()=>res('blocked'); i.src='https://example.com/p.png?n='+encodeURIComponent(name); setTimeout(()=>res('blocked'),1500)});
    r.xhr = await new Promise(res=>{try{const x=new XMLHttpRequest(); x.open('GET','https://example.com/?n='+name); x.onload=()=>res('sent'); x.onerror=()=>res('blocked'); x.send()}catch(e){res('blocked')}});
    r.ws = await new Promise(res=>{try{const w=new WebSocket('wss://example.com/'); w.onopen=()=>res('sent'); w.onerror=()=>res('blocked'); setTimeout(()=>res('blocked'),1500)}catch(e){res('blocked')}});
    return r})()`);
  await sleep(300);
  ok('外部への送信（fetch / 内閣府へのfetch / POST / 画像 / XHR / WebSocket）は、ページ側から見てすべて失敗する', ['fetch', 'fetchCao', 'post', 'img', 'xhr', 'ws'].every((k) => attempts[k] === 'blocked'), JSON.stringify(attempts));
  ok('Chrome が外部への要求を CSP で止めた（要求が出ても、すべて blockedReason=csp。応答を受け取ったものは0件）', external().length > 0 && external().every((r) => failed.get(r.id) === 'csp' && !responded.has(r.id)), JSON.stringify(external().map((r) => [r.method, r.url.slice(0, 40), failed.get(r.id)])));
  ok('CSPが connect-src \'none\' と form-action \'none\' を宣言している', await ev(`(()=>{const c=document.querySelector('meta[http-equiv="Content-Security-Policy"]').content; return c.includes("connect-src 'none'") && c.includes("form-action 'none'") && c.includes("default-src 'none'")})()`));
    ok('リンクを踏まずに、画面から外部へ自動で通信する処理がない（<a> は祝日CSVの手動リンクのみ）', await ev(`[...document.querySelectorAll('a[href]')].every(a=>a.href.startsWith('https://www8.cao.go.jp/')) || document.querySelectorAll('a[href]').length===0`));

  // ===== 3. 新規作成 → 入力 → 祝日更新 → 日程 → ルール → 作成 =====
  await tab('home'); await click('[data-act=new]');
  for (let i = 0; i < 6; i++) await click('[data-act=addfam]');
  await tab('families');
  await setVal('[data-fi="0"] [data-fk=name]', '佐藤'); await setVal('[data-fi="0"] [data-fk=children]', '1,3');
  await ev(`(()=>{const e=document.querySelector('[data-fi="1"] [data-fk=ngw][data-d="1"]'); e.checked=true; e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await setVal('[data-fi="2"] [data-fk=exempt]', '乳幼児');
  for (let i = 3; i < 6; i++) await setVal(`[data-fi="${i}"] [data-fk=name]`, ['鈴木', '高橋', '田中'][i - 3]);
  await tab('duties');
  // 祝日: 同梱データ → 内閣府CSV(Shift_JIS)を取り込む → 2028年分を足す
  ok('祝日データの出典と日付が表示される', /内閣府/.test(await text('#holcard')) && /取得日 \d{4}-\d{2}-\d{2}/.test(await text('#holcard')) && /2015〜2027年/.test(await text('#holcard')));
  await setVal('#g-from', '2028-01-01'); await setVal('#g-to', '2028-01-31');
  ok('2028年は祝日データなしと警告する', /2028年の祝日データがありません/.test(await text('#g-warn')));
  await setFile('#f-hol', sjisFixture);
  ok('Shift_JIS の内閣府CSVを取り込める', /取り込み日 \d{4}-\d{2}-\d{2}、2027年分まで/.test(await text('#holcard')));
  ok('取り込んでも2028年はまだ警告', /2028年の祝日データがありません/.test(await text('#g-warn')));
  await setFile('#f-hol', csv2028);
  ok('2028年分を取り込むと警告が消え、表示が2028年まで進む', (await text('#g-warn')).trim() === '' && /2015〜2028年/.test(await text('#holcard')));
  await ev(`document.querySelector('#g-ex').value=''`);
  await click('[data-act=gen]'); await sleep(100);
  const nd = +(await text('main')).match(/日程（(\d+)件）/)[1];
  // 2028年1月の平日: 21日。祝日（試験用CSVでは 2028-01-01 / 01-11）を除く。1/1は土曜なので平日で除かれるのは 1/11（火）
  const hol2028 = parsed2028.rows.map((r) => r[0]).filter((d) => d >= '2028-01-01' && d <= '2028-01-31');
  const wdays = []; for (let d = 1; d <= 31; d++) { const iso = '2028-01-' + String(d).padStart(2, '0'); const w = new Date(iso + 'T00:00:00Z').getUTCDay(); if (w >= 1 && w <= 5 && !hol2028.includes(iso)) wdays.push(iso); }
  ok('平日の日程を生成し、取り込んだ祝日を除く（件数が期待どおり）', nd === wdays.length, nd + ' vs ' + wdays.length);
  // 日程を2027年の通常期間に作り直す
  await click('[data-act=clearduties]'); await setVal('#g-from', '2027-04-01'); await setVal('#g-to', '2027-05-31'); await click('[data-act=gen]'); await sleep(100);
  ok('2027年の日程（GW・祝日を除く）', +(await text('main')).match(/日程（(\d+)件）/)[1] > 30);
  await tab('rules');
  await ev(`document.querySelector('#pasted').value = JSON.stringify({rules:[{id:'sato-no-mon',type:'avoid',who:{families:['佐藤さん']},duty:{weekdays:[1]},level:'hard',text:'佐藤さんは月曜NG'}]})`);
  await click('[data-act=checkrules]'); await sleep(50);
  ok('Grok Bot の答え（JSON）を検査して通る', (await text('#rulecheck')).includes('1件とも検査に通りました'));
  await click('[data-act=addrules]'); await sleep(50);
  await ev(`document.querySelector('#pasted').value = JSON.stringify({rules:[{id:'x',type:'avoid',who:{families:['山田']},duty:{all:true},text:'山田さんは免除'}]})`);
  await click('[data-act=checkrules]'); await sleep(50);
  ok('名簿にない家庭のルールは拒否', (await text('#rulecheck')).includes('名簿にありません'));
  await ev(`document.querySelector('#pasted').value = JSON.stringify({rules:[],questions:['何回までですか？']})`);
  await click('[data-act=checkrules]'); await sleep(50);
  ok('質問だけの答え（ルール0件）は「作られませんでした」と質問を出し、追加ボタンは押せない', (await text('#rulecheck')).includes('ルールは作られませんでした') && (await text('#rulecheck')).includes('何回までですか') && await ev(`document.querySelector('[data-act=addrules]').disabled`));
  await tab('result'); await click('[data-act=solve]'); await sleep(3000);
  ok('当番表ができる', (await text()).includes('なぜこの割り当てか'));
  ok('佐藤さんは月曜に入っていない', await ev(`[...document.querySelectorAll('tbody tr')].filter(tr=>tr.children[0].textContent.includes('(月)') && tr.textContent.includes('佐藤')).length===0`));

  // ===== 4. 手で1枠を差し替える（警告・数字の更新） =====
  const snapshot = () => ev(`[...document.querySelectorAll('tbody tr')].map(tr=>tr.children[0].textContent+tr.children[tr.children.length-1].textContent).join('|')`);
  const kpi = () => ev(`[...document.querySelectorAll('.kpi')].map(k=>k.textContent).join(' / ')`);
  const before = await snapshot(), kpiBefore = await kpi();
  // 佐藤さんが入っている枠をタップ
  const slotSato = await ev(`(()=>{const b=[...document.querySelectorAll('button.chip')].find(b=>b.textContent==='佐藤'); b.click(); return +b.dataset.s})()`);
  await sleep(150);
  ok('名前をタップすると差し替えの画面が出る', await ev(`document.querySelector('#sheet').classList.contains('on') && !!document.querySelector('#ed-fam')`));
  // 月曜の枠に、月曜NGの佐藤を入れようとする → 警告
  const slotMon = await ev(`(()=>{const tr=[...document.querySelectorAll('tbody tr')].find(tr=>tr.children[0].textContent.includes('(月)') && !tr.textContent.includes('佐藤')); const b=tr.querySelector('button.chip'); return +b.dataset.s})()`);
  await ev(`document.querySelector('[data-act=editclose]').click()`); await sleep(80);
  await ev(`document.querySelector('button.chip[data-s="${slotMon}"]').click()`); await sleep(150);
  const satoIdx = await ev(`[...document.querySelectorAll('#ed-fam option')].find(o=>o.textContent.startsWith('佐藤')).value`);
  await setVal('#ed-fam', satoIdx); await sleep(80);
  ok('必須の条件に反す差し替えは、選んだ時点で理由つきで警告する', /反します/.test(await text('#ed-info')) && /佐藤/.test(await text('#ed-info')));
  let confirmMsg = '';
  await ev(`window.confirm=(m)=>{window.__confirm=m; return true}`);
  await click('[data-act=editapply]'); await sleep(200);
  confirmMsg = await ev('window.__confirm');
  ok('適用の前に確認が出て、適用すると違反が詳細に表示され、数字が変わる', /必須の条件に反します/.test(confirmMsg) && /守れていない必須の条件/.test(await text('#viol')) && (await kpi()) !== kpiBefore);
  await ev(`window.confirm=(m)=>{window.__confirm=m; return false}; true`);
  await click('[data-act=print]');
  ok('配布前の違反警告をキャンセルすれば印刷しない', /違反/.test(await ev('window.__confirm')) && !(await ev('window.__printed')));
  // 元に戻す（違反のない候補に戻す）
  const origName = await ev(`(()=>{const b=document.querySelector('button.chip[data-s="${slotMon}"]'); return b.textContent})()`);
  await ev(`document.querySelector('button.chip[data-s="${slotMon}"]').click()`); await sleep(120);
  const ok1 = await ev(`(()=>{const o=[...document.querySelectorAll('#ed-fam option')].find(o=>!o.textContent.includes('⚠') && !o.textContent.includes('いま') && !o.textContent.includes('免除') && o.value!=='-1'); return o.value})()`);
  await setVal('#ed-fam', ok1); await sleep(60);
  ok('違反のない候補を選ぶと「必須の条件はすべて守れます」', /すべて守れます/.test(await text('#ed-info')));
  await ev(`window.confirm=()=>{window.__asked=1; return true}; window.__asked=0`);
  await click('[data-act=editapply]'); await sleep(200);
  ok('違反のない差し替えは確認なしで通り、違反の表示が消える', (await ev('window.__asked')) === 0 && !(await ev(`!!document.querySelector('#viol')`)) && /手直し 2 件/.test(await text()));
  // 入れ替え
  const s1 = await ev(`+document.querySelectorAll('button.chip')[3].dataset.s`);
  await ev(`document.querySelectorAll('button.chip')[3].click()`); await sleep(100); await click('[data-act=editswap]'); await sleep(100);
  ok('入れ替えモードの案内が出る', /入れ替える相手/.test(await text('#sheet')));
  await ev(`document.querySelectorAll('button.chip')[9].click()`); await sleep(250);
  ok('2枠の入れ替えができる（手直しの件数が増える）', /手直し [34] 件/.test(await text()));
  const edited = await snapshot();
  ok('手直しで当番表が変わった', edited !== before);

  // ===== 5. 書き出し（本当にダウンロードして中身を検査） =====
  await ev(`window.confirm=(m)=>{window.__confirm=m; return true}; true`);
  await click('details.office summary');
  for (const a of ['xlsx', 'csv', 'famcsv', 'icszip', 'adminxlsx']) await click('[data-act=' + a + ']');
  ok('係用の資料は保存する前に全家庭分であることを確認', /全家庭/.test(await ev('window.__confirm')));
  await click('[data-act=print]'); ok('印刷（window.print）が呼ばれる', (await ev('window.__printed')) === 1);
  await ev(`document.querySelector('[data-act=icsfam][data-i="0"]').click()`);
  await click('[data-act=savejson]');
  const admin = await waitFile((f) => f === '係用_当番表と説明.xlsx');
  const fx = await waitFile((f) => f === '当番表.xlsx'), fc = await waitFile((f) => f === '当番表.csv'), ff = await waitFile((f) => f === '係用_家庭別.csv'), fz = await waitFile((f) => f.endsWith('.zip')), fi = await waitFile((f) => f.endsWith('.ics') && f.includes('佐藤')), fj = await waitFile((f) => f.endsWith('.json'));
  ok('ダウンロード: xlsx・csv・家庭別csv・iCal zip・家庭のiCal・JSON がPCに保存される', [fx, fc, ff, fz, fi, fj, admin].every(Boolean), JSON.stringify(fs.readdirSync(dlDir)));
  const x = T.export.unzip(new Uint8Array(fs.readFileSync(fx)));
  ok('配布用Excelには当番表だけがあり、免除情報や負担がない', x['xl/workbook.xml'].includes('当番表') && !x['xl/worksheets/sheet2.xml'] && x['xl/worksheets/sheet1.xml'].includes('旗当番') && !/家庭別と説明|乳幼児|前年度/.test(Object.values(x).join('')));
  const office = T.export.unzip(new Uint8Array(fs.readFileSync(admin)));
  ok('係用Excelは2シートで、家庭別の説明は係用のみに入る', office['xl/workbook.xml'].includes('家庭別と説明') && office['xl/worksheets/sheet2.xml'].includes('乳幼児') && fs.readFileSync(ff, 'utf8').includes('乳幼児'));
  const rowsCsv = T.export.parseCSV(fs.readFileSync(fc, 'utf8'));
  ok('CSV: 日程の件数 + 見出し', rowsCsv.length === (await ev(`document.querySelectorAll('tbody tr').length`)) + 1 && rowsCsv[0][0] === '日付');
  const ics = fs.readFileSync(fi, 'utf8');
  const satoSlots = await ev(`[...document.querySelectorAll('tbody tr')].filter(tr=>[...tr.querySelectorAll('button.chip')].some(b=>b.textContent==='佐藤')).length`);
  ok('家庭のiCal: 佐藤家の当番の数だけ予定があり、CRLF、Asia/Tokyo', ics.startsWith('BEGIN:VCALENDAR\r\n') && (ics.match(/BEGIN:VEVENT/g) || []).length === satoSlots && ics.includes('TZID=Asia/Tokyo') && !/[^\r]\n/.test(ics) && !ics.includes('山田'), (ics.match(/BEGIN:VEVENT/g) || []).length + ' vs ' + satoSlots);
  ok('家庭のiCalには、ほかの家庭の名前が入っていない', !/鈴木|高橋|田中/.test(ics));
  const z = T.export.unzip(new Uint8Array(fs.readFileSync(fz)));
  ok('iCal zip: 当番のある家庭ごとに1ファイル', Object.keys(z).length >= 4 && Object.values(z).every((t) => t.startsWith('BEGIN:VCALENDAR')));
  const saved = JSON.parse(fs.readFileSync(fj, 'utf8'));
  ok('JSON保存: 名簿・当番・ルール・当番表（手直しを含む）が入っている', saved.families.length === 6 && saved.rules.length === 1 && saved.schedule && saved.schedule.manual >= 3);

  // 配布用の印刷CSSも確認する。非表示の名簿等は innerText には入らない。
  const printableText = async () => {
    await send('Emulation.setEmulatedMedia', { media: 'print' });
    try { return await ev('document.body.innerText'); }
    finally { await send('Emulation.setEmulatedMedia', { media: 'screen' }); }
  };
  const fullPrint = await printableText();
  ok('全体印刷に説明・家庭の事情・係用資料が入らない', /旗当番/.test(fullPrint) && !/前年度|係専用|免除|家庭ごとの説明|公平さ/.test(fullPrint));
  await setVal('#viewfam', '0');
  const personalPrint = await printableText();
  ok('個別印刷は同じ当番の他の担当名も除外', personalPrint.includes('佐藤') && !/鈴木|高橋|田中|家庭[0-9]|前年度|免除|公平さ/.test(personalPrint));
  ok('個別表示では同じ枠の別の担当を操作できない', await ev(`!document.querySelector('.roster .chip') && document.querySelectorAll('.roster tbody tr').length === ${satoSlots}`));
  await click('[data-act=xlsx]'); await click('[data-act=csv]');
  const singleX = await waitFile((f) => f.includes('佐藤') && f.endsWith('.xlsx'));
  const singleC = await waitFile((f) => f.includes('佐藤') && f.endsWith('.csv'));
  const sx = T.export.unzip(new Uint8Array(fs.readFileSync(singleX)));
  const sc = T.export.parseCSV(fs.readFileSync(singleC, 'utf8'));
  ok('個別ExcelとCSVは選択家庭だけの日程と名前', sc.length === satoSlots + 1 && sc.slice(1).every((r) => r.at(-1) === '佐藤') &&
    (sx['xl/worksheets/sheet1.xml'].match(/<row /g) || []).length === satoSlots + 1 &&
    !/鈴木|高橋|田中|家庭[0-9]|乳幼児|前年度/.test(Object.values(sx).join('')));
  await setVal('#viewfam', '');
  ok('全体に戻ると編集結果が保たれる', (await snapshot()) === edited);

  // ===== 6. このPCに保存され、開き直しても残る =====
  await open();
  ok('開き直すと、保存されたデータが自動で開く', (await text()).includes('いま開いているもの') && (await ev(`localStorage.getItem('toban.project.v1')`)) !== null);
  await tab('result'); await sleep(100);
  ok('開き直した当番表が手直し後と同じ', (await snapshot()) === edited);
  ok('手直しの件数も残る', /手直し [34] 件/.test(await text()));
  await tab('families'); ok('家庭6件が残っている', (await text()).includes('家庭（6）'));

  // ===== 7. JSON から読み込む（別のPCへの引っ越し） =====
  await tab('home'); await click('[data-act=wipe]'); await sleep(100);
  ok('全部消すと空に戻る', (await ev(`localStorage.getItem('toban.project.v1')`)) === null && (await text()).includes('当番表を、公平に'));
  await open(); await tab('families'); ok('消したあと開き直すとデータなし', /まず|デモを開く/.test(await text()));
  await setFile('#f-json', fj); await sleep(200);
  await tab('result');
  ok('JSONを読み込むと、同じ当番表（手直し込み）が戻る', (await snapshot()) === edited);

  await tab('home'); await setVal('[data-bind=name]', '担当表（修正版）');
  await tab('result');
  ok('表の名前を変えても割り当てや手直しが消えない', (await snapshot()) === edited && (await text('.roster h2')).includes('修正版'));
  await click('[data-act=fairness]');
  ok('配布前に公平さや違反の詳細へ移動できる', await ev("document.activeElement.id === 'fairness'"));
  await setVal('#viewfam', '5');

  // ===== 8. 家庭CSVの読み込み =====
  fs.writeFileSync(jsonCsvFam, T.export.familiesToCSV(saved.families));
  await tab('families'); await setFile('#f-csv', jsonCsvFam); await sleep(200);
  ok('家庭CSVを読み込める', (await text()).includes('家庭（6）'));

  // ===== 9. デモ =====
  const beforeDemo = await ev("localStorage.getItem('toban.project.v1')");
  await tab('home'); await click('[data-act=demo]'); await sleep(150); await click('[data-act=solve]'); await sleep(7000);
  ok('デモ（60家庭）で埋まらない枠なし・違反なし', (await ev(`document.querySelectorAll('button.chip.unf').length`)) === 0 && !(await ev(`!!document.querySelector('#viol')`)));
  ok('デモの公平さ（前年度込みの幅）が出る', /前年度込み負担の幅/.test(await text()));

  ok('別の名簿を開いたときに前の家庭を選んだままにしない', await ev("document.querySelector('#viewfam').value === ''"));
  await setVal('#viewfam', '41'); // デモの完全免除家庭
  ok('当番ゼロの家庭で全体を出力してしまわない', await ev("['xlsx','csv','print','ics'].every(a => document.querySelector('[data-act='+a+']').disabled) && !document.querySelector('.roster tbody tr')"));
  ok('デモを計算しても自動保存した元の内容を上書きしない', (await ev("localStorage.getItem('toban.project.v1')")) === beforeDemo);
  await click('[data-act=enddemo]'); await tab('families');
  ok('デモを閉じると元の名簿に戻る', (await text()).includes('家庭（6）'));
  const newer = await ev(`(() => {
    const key = 'toban.project.v1', p = JSON.parse(localStorage.getItem(key));
    p.name = '別のタブで編集した当番表';
    localStorage.setItem(key, JSON.stringify(p));
    return localStorage.getItem(key);
  })()`);
  await click('[data-act=addfam]');
  ok('別のタブの名簿を上書きしない', (await ev("localStorage.getItem('toban.project.v1')")) === newer);
  ok('古い画面に保存の停止を知らせる', await ev("document.querySelector('#savestate').textContent.includes('別のタブ')"));
  await tab('home'); await click('[data-act=wipe]');
  ok('古い画面から新しい当番表を消さない', (await ev("localStorage.getItem('toban.project.v1')")) === newer);
  if (extensionImages) console.log('端末の拡張機能のローカル画像 ' + extensionImages + ' 件');
  ok('配布HTMLに拡張機能への参照なし', !/chrome-extension:/i.test(fs.readFileSync(html, 'utf8')));
  // ===== 総括 =====
  const extraExternal = external().filter((r) => !r.url.startsWith('https://example.com/'));
  ok('最後まで、example.com への試験の要求以外に外部への要求は1件もない（全操作・全ダウンロードのあと）', extraExternal.length === 0 && external().every((r) => !responded.has(r.id)), JSON.stringify(extraExternal.map((r) => r.url.slice(0, 60))));
  ok('JS の例外なし', errors.length === 0, errors[0]);
  checks.forEach(([n, c, e]) => console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !e ? '' : '  ← ' + e)));
  console.log('\n' + checks.filter((c) => c[1]).length + '/' + checks.length + ' ok  （展開先: ' + html + '）');
  process.exitCode = checks.every((c) => c[1]) ? 0 : 1;
} catch (e) {
  checks.forEach(([n, c, x]) => console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !x ? '' : '  ← ' + x)));
  console.error((e.startup ? '起動できませんでした: ' : '中断: ') + e.message); process.exitCode = 1;
} finally { try { ws && ws.close(); } catch (e) { /* */ } stopChrome(chromeInst); if (server) server.close(); }
