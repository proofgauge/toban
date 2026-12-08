// ヘッドレス Chrome で site/index.html を実際に操作する確認（CDPを直接使う。依存なし）。使い方: node scripts/e2e.mjs
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import path from 'node:path';
const chrome = process.env.CHROME || 'google-chrome';
const file = 'file://' + path.resolve('site/index.html');
const port = 9333 + Math.floor(Math.random() * 500);
const proc = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + port, '--user-data-dir=/tmp/toban-e2e-' + port, 'about:blank'], { stdio: 'ignore' });
let ws, id = 0; const pending = new Map(), errors = [];
try {
  let target;
  for (let i = 0; i < 50 && !target; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/json/list'); target = (await r.json()).find((t) => t.type === 'page'); } catch (e) { await sleep(200); } }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception ? d.params.exceptionDetails.exception.description : d.params.exceptionDetails.text); });
  const send = (method, params) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(expr + ' → ' + JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url: file }); await sleep(800);
  const checks = [];
  const ok = (name, cond) => { checks.push([name, !!cond]); };
  // ダウンロードとダイアログは記録だけする
  await ev(`window.__dl=[]; URL.createObjectURL=(b)=>{window.__dl.push(b.size);return 'blob:x'}; window.confirm=()=>true; HTMLAnchorElement.prototype.click=function(){window.__dl.push(this.download)}; window.print=()=>{window.__printed=1}`);
  const click = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) throw new Error('no ${sel.replace(/'/g, '')}'); e.click(); return true})()`);
  const setVal = (sel, v) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); e.value=${JSON.stringify(v)}; e.dispatchEvent(new Event('change',{bubbles:true})); return true})()`);
  // 外部通信が禁止されていること
  ok('外部への fetch は CSP（connect-src）で止まる', (await ev(`new Promise((r)=>{document.addEventListener('securitypolicyviolation',(e)=>r(e.effectiveDirective),{once:true}); fetch('https://example.com/').catch(()=>{}); setTimeout(()=>r('no-violation'),2000)})`)) === 'connect-src');
  // 新規作成 → 家庭を追加 → 当番を生成 → 作成
  await click('[data-act=new]'); await sleep(100);
  for (let i = 0; i < 6; i++) await click('[data-act=addfam]');
  ok('家庭を6つ追加', await ev(`document.querySelectorAll('[data-fi]').length`) === 6);
  await setVal('[data-fi="0"] [data-fk=name]', '佐藤'); await setVal('[data-fi="0"] [data-fk=children]', '1,3');
  await ev(`(()=>{const e=document.querySelector('[data-fi="1"] [data-fk=ngw][data-d="1"]'); e.checked=true; e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await setVal('[data-fi="2"] [data-fk=exempt]', '乳幼児');
  await click('#tabs [data-tab=duties]'); await sleep(50);
  await setVal('#g-from', '2027-04-01'); await setVal('#g-to', '2027-05-31');
  await click('[data-act=gen]'); await sleep(50);
  const nd = await ev(`document.querySelector('main').textContent.match(/日程（(\\d+)件）/)[1]`);
  ok('平日の日程を生成（祝日・除外日を除く）', +nd > 30 && +nd < 45);
  await click('#tabs [data-tab=rules]'); await sleep(50);
  await ev(`document.querySelector('#pasted').value = JSON.stringify({rules:[{id:'sato-no-mon',type:'avoid',who:{families:['佐藤さん']},duty:{weekdays:[1]},level:'hard',text:'佐藤さんは月曜NG'}]})`);
  await click('[data-act=checkrules]'); await sleep(50);
  ok('Grokの答えを検査して通る', (await ev(`document.querySelector('#rulecheck').textContent`)).includes('1件とも検査に通りました'));
  await click('[data-act=addrules]'); await sleep(50);
  await ev(`document.querySelector('#pasted').value = JSON.stringify({rules:[{id:'x',type:'avoid',who:{families:['山田']},duty:{all:true},text:'山田さんは免除'}]})`);
  await click('[data-act=checkrules]'); await sleep(50);
  ok('名簿にない家庭のルールは拒否', (await ev(`document.querySelector('#rulecheck').textContent`)).includes('名簿にありません'));
  await click('#tabs [data-tab=result]'); await sleep(50);
  await click('[data-act=solve]'); await sleep(3000);
  ok('当番表ができる', (await ev(`document.querySelector('main').textContent`)).includes('なぜこの割り当てか'));
  ok('佐藤さんは月曜に入っていない', await ev(`(()=>{const res=null; return [...document.querySelectorAll('tbody tr')].filter(tr=>tr.children[0].textContent.includes('(月)') && tr.textContent.includes('佐藤')).length===0})()`));
  for (const a of ['xlsx', 'csv', 'famcsv', 'icszip', 'print']) await click('[data-act=' + a + ']');
  await setVal('#viewfam', '0'); await sleep(50); await click('[data-act=ics]');
  const dl = await ev('window.__dl');
  ok('書き出し（xlsx・csv・家庭別csv・iCal zip・iCal）', dl.filter((x) => typeof x === 'string').length === 5 && (await ev('window.__printed')) === 1);
  // デモ
  await click('#tabs [data-tab=home]'); await sleep(50); await click('[data-act=demo]'); await sleep(100);
  await click('[data-act=solve]'); await sleep(6000);
  ok('デモで埋まらない枠なし', (await ev(`document.querySelectorAll('td .err').length`)) === 0);
  ok('JS の例外なし', errors.length === 0);
  checks.forEach(([n, c]) => console.log((c ? 'ok   ' : 'FAIL ') + n));
  if (errors.length) console.log(errors);
  process.exitCode = checks.every((c) => c[1]) ? 0 : 1;
} finally { try { ws && ws.close(); } catch (e) { /* */ } proc.kill(); }
