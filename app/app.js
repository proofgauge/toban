/* toban — app.js : 画面（ブラウザだけで動く。fetch・XHR・外部リソースは使わない） */
(function () {
  'use strict';
  const T = globalThis.Toban, U = T.util, R = T.rules;
  const LS_KEY = 'toban.project.v1', LS_ON = 'toban.persist';
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const state = { project: null, result: null, naive: null, tab: 'home', famFilter: '', viewFam: '', pending: null, edit: null };

  function emptyProject() {
    return { format: 'toban/1', name: '新しい当番表', settings: { siblingMode: 'family', minGapDays: 7, softGapDays: 28, historyWeight: 0.5, newFamilyHistory: 'mean' },
      families: [], dutyTypes: [{ id: 'hata', name: '旗当番', burden: 1, slots: 2, start: '07:40', end: '08:10', place: '' }], duties: [], rules: [] };
  }
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }
  // 保存: 初期状態でこのPCのブラウザ（localStorage）に自動保存する。オフにもできる。JSONへの保存・読込は別にある。
  const LS_BK = 'toban.lastbackup';
  function lsOK() { try { localStorage.setItem('toban.t', '1'); localStorage.removeItem('toban.t'); return true; } catch (e) { return false; } }
  function persistOn() { try { return localStorage.getItem(LS_ON) !== '0' && lsOK(); } catch (e) { return false; } }
  let savedProject = null, savedSetting = null, conflict = false, saveFailed = false;
  let unreadable = false, readVersion = 0;
  function saveStatus() {
    const el = $('#savestate');
    if (!el) return;
    if (conflict) el.textContent = '別のタブで変更があったため保存を止めました。JSONに保存してから再読み込みしてください。';
    else if (unreadable) el.textContent = '保存済みの当番表を読み込めないため、自動保存を止めました。「はじめに」で元のデータを保存できます。';
    else if (saveFailed) el.textContent = 'この端末に保存できませんでした。JSONに保存してください。';
    else el.textContent = state.volatile ? 'デモ中は自動保存しません' : persistOn() ? 'このPCに自動保存中' : '自動保存オフ（JSONに保存してください）';
  }
  function canUpdate(allowUnreadable = false) {
    if (conflict) return false;
    if (unreadable && !allowUnreadable) { saveStatus(); return false; }
    try {
      if (localStorage.getItem(LS_KEY) === savedProject && localStorage.getItem(LS_ON) === savedSetting) return true;
      conflict = true; readVersion++;
    } catch (e) { saveFailed = true; }
    saveStatus();
    return false;
  }
  window.addEventListener('storage', (event) => {
    if (event.key === LS_KEY || event.key === LS_ON || event.key === null) canUpdate();
  });
  function persistNow() {
    if (state.volatile || !canUpdate()) return;
    try {
      if (persistOn() && state.project) {
        const json = JSON.stringify(state.project);
        localStorage.setItem(LS_KEY, json);
        savedProject = json;
        saveFailed = false;
      }
    } catch (e) { saveFailed = true; toast('この端末に保存できませんでした。JSONに保存してください'); }
    saveStatus();
  }
  /** 家庭・当番・ルール・設定を変えたとき: 作った当番表は古くなるので消す */
  function save() {
    state.result = null; state.naive = null; state.edit = null; state.viewFam = '';
    if (state.project) delete state.project.schedule;
    persistNow();
  }
  /** 当番表を作った・手直ししたとき: 当番表も一緒に保存する */
  function saveSchedule() {
    if (state.result) state.project.schedule = T.edit.toSchedule(state.result);
    persistNow();
  }
  function ensureIds(p) {
    let n = 0; const used = new Set((p.duties || []).map((d) => d.id).filter(Boolean));
    (p.duties || []).forEach((d) => { if (!d.id) { let id; do { id = 'd' + String(++n).padStart(4, '0'); } while (used.has(id)); d.id = id; used.add(id); } });
  }
  function recompute() {
    const r = state.result;
    state.ev = T.metrics.evaluate(r); state.ex = T.metrics.explain(r, state.ev);
    if (!state.naive) { state.naive = T.solver.naiveRotation(state.project); state.evNaive = T.metrics.evaluate(state.naive); }
  }
  function download(name, data, type) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  /** 画面に常にある <input type=file>（#f-json など）を開く。読み込みは change で行う */
  function pickFile(id) { const i = $('#' + id); i.value = ''; i.click(); }
  function readFile(file, as, cb) {
    const request = ++readVersion;
    const r = new FileReader();
    r.onload = () => { if (request === readVersion) cb(r.result, file.name); };
    r.onerror = () => { if (request === readVersion) toast('ファイルを読み込めませんでした。もう一度選んでください'); };
    if (as === 'text') r.readAsText(file, 'utf-8');
    else r.readAsArrayBuffer(file);
  }
  const list = (s) => String(s || '').split(/[,、，;；\s]+/).map((x) => x.trim()).filter(Boolean);
  const typeName = (id) => { const t = (state.project.dutyTypes || []).find((x) => x.id === id); return t ? t.name : id; };

  // ================= はじめに =================
  function backupNote() {
    let t = null; try { t = localStorage.getItem(LS_BK); } catch (e) { /* */ }
    if (!lsOK()) return '<br><b class="err">このブラウザでは自動保存できません（プライベートモードなど）。必ずJSONに保存してください。</b>';
    if (!t) return '<br>まだJSONに保存していません。大事なデータは1度保存しておくと安心です。';
    return '<br>この端末で最後にJSONのダウンロードを始めた日: ' + esc(t) + '。保存先でファイルを確認してください。';
  }
  function renderHome() {
    const p = state.project;
    const paused = state.volatile || unreadable || conflict;
    const enabled = !paused && persistOn();
    return `
${unreadable && !conflict ? `<section class="card noprint" role="alert"><h2>保存済みの当番表を読み込めません</h2>
  <p>元のデータを守るため自動保存を止めました。まず下のボタンで元のデータをそのまま保存してください。
  新しく入力した内容は別に「保存」でJSONに残せます。ファイルを確認した後に「このPCに保存したデータを全部消す」で初期化できます。</p>
  <button class="btn" data-act="recovery">元のデータをそのまま保存する</button>
</section>` : ''}
<section class="card">
  <h2>当番表を、公平に・説明できる形で</h2>
  <p>旗当番・資源回収・行事の係などを、家庭ごとの事情（NG曜日、免除・軽減、きょうだい、前年度にやった回数）を考えて自動で割り当てます。結果には「なぜこの家庭がこの回数なのか」の説明が付きます。</p>
  <div class="row noprint" style="margin-top:10px">
    <button class="btn main" data-act="demo">デモを開く（架空の60家庭）</button>
    <button class="btn" data-act="new">新しく作る</button>
    <button class="btn" data-act="open">ファイルから読み込む（JSON）</button>
    <button class="btn" data-act="savejson" ${p ? '' : 'disabled'}>ファイルに保存（JSON）</button>
  </div>
  <p class="mute small">${enabled && !saveFailed ? 'このPCのブラウザへの自動保存が有効です。' : 'この画面の変更は端末に自動保存されていません。'}「ファイルに保存」でJSONを作り、別のPCでも「読み込む」で開けます。${backupNote()}</p>
  ${p ? `<p class="mute">いま開いているもの: <b>${esc(p.name)}</b>（家庭 ${p.families.length}・当番 ${p.duties.length}・ルール ${(p.rules || []).length}）</p>
  <label>この当番表の名前<input data-bind="name" value="${esc(p.name)}"></label>` : ''}
</section>
<section class="card">
  <h2>使い方（3ステップ）</h2>
  <ol>
    <li><b>家庭</b>: 名簿を入れます（CSVでまとめて入れられます）。NG曜日・NG日、免除・軽減の区分、前年度の負担を入れます。</li>
    <li><b>当番</b>: 当番の種類（負担の重さ・人数・時間）と日程を作ります。「平日の毎朝」「毎月第2土曜」なども一括で作れます。</li>
    <li><b>ルール</b>と<b>作成・結果</b>: 「低学年の親は平日朝の旗当番を優先」のような決まりを足して、作成ボタンを押します。印刷・Excel・CSV・家庭ごとのカレンダー（iCal）で配れます。</li>
  </ol>
</section>
<section class="card">
  <h2>個人情報について</h2>
  <p>このアプリは<b>外部と一切通信しません</b>（ブラウザの機能で通信そのものを禁止しています）。入れた名簿はこのPCの中だけにあり、どこにも送られません。</p>
  <ul class="small">
    <li>名前は名簿上の呼び名（名字だけ、番号など）で足ります。住所・電話番号は入れる欄がありません。</li>
    <li>保存したJSONや書き出したExcel・iCalには名簿の情報が入っています。USBメモリやクラウドに置くときは、名簿と同じ扱いにしてください（パスワード付きの場所に置く、不要になったら消す）。</li>
    <li>免除・軽減は<b>区分だけ</b>を選びます。病気や障害などの詳しい事情は書かないでください。個人情報保護委員会は、要配慮個人情報を取得する場合は「本人の同意を得る必要があります」としています。</li>
    <li>PTA・子ども会も、名簿を活動に使えば個人情報保護法の「個人情報取扱事業者」に当たります。名簿の利用目的を決めて本人に伝え、データはパスワード等で守ってください（個人情報保護委員会「公立学校とＰＴＡの間で個人情報のやり取りをするためのポイント」）。</li>
  </ul>
  <div class="row noprint">
    <label class="chk"><input type="checkbox" data-act="persist" ${paused ? 'disabled' : enabled ? 'checked' : ''}> このPCのブラウザに自動保存する（共用のPCではオフに）</label>
    <button class="btn danger small" data-act="wipe">このPCに保存したデータを全部消す</button>
  </div>
</section>`;
  }

  // ================= 家庭 =================
  function famSummary(f) {
    const bits = [];
    if ((f.children || []).length) bits.push(f.children.map((c) => c.grade).join('・') + '年');
    (f.tags || []).forEach((t) => bits.push('<span class="tag">' + esc(t) + '</span>'));
    if (f.exempt) bits.push('<span class="tag warn">' + esc(f.exempt.category) + (f.exempt.from || f.exempt.to ? '（期間）' : '') + '</span>');
    if ((f.ngWeekdays || []).length) bits.push('<span class="tag">' + f.ngWeekdays.map((d) => U.WD[d]).join('') + 'NG</span>');
    return bits.join(' ');
  }
  function renderFamilies() {
    const p = state.project, q = state.famFilter;
    const fams = p.families.map((f, i) => ({ f, i })).filter(({ f }) => !q || (f.name + f.id + (f.tags || []).join('')).includes(q));
    const types = p.dutyTypes;
    return `
<section class="card">
  <h2>家庭（${p.families.length}）</h2>
  <div class="row noprint">
    <button class="btn main" data-act="addfam">家庭を追加</button>
    <button class="btn" data-act="importfam">CSVを読み込む</button>
    <button class="btn" data-act="exportfam">CSVに書き出す</button>
    <button class="btn small" data-act="famtemplate">CSVのひな形</button>
  </div>
  <p class="mute small">CSVの列: ${T.export.FAMILY_HEADER.join('、')}。複数の値は「;」区切り、NG曜日は「月水」のように書きます。</p>
  <input placeholder="名前・タグで絞り込み" data-act="famfilter" value="${esc(q)}" style="width:100%;margin-top:6px">
</section>
${fams.map(({ f, i }) => `
<details class="item" data-fi="${i}">
  <summary><span><b>${esc(f.name)}</b> <span class="mute small">${esc(f.id)}</span></span><span class="small">${famSummary(f)}</span></summary>
  <div class="body">
    <div class="grid2">
      <label>名前（名簿上の呼び名）<input data-fk="name" value="${esc(f.name)}"></label>
      <label>子どもの学年（例 1,4）<input data-fk="children" value="${esc((f.children || []).map((c) => c.grade).join(','))}" inputmode="numeric"></label>
      <label>タグ（例 役員）<input data-fk="tags" value="${esc((f.tags || []).join(','))}"></label>
      <label>できること（例 運転可）<input data-fk="skills" value="${esc((f.skills || []).join(','))}"></label>
      <label>前年度の負担（空欄=記録なし）<input data-fk="history" type="number" step="0.5" min="0" value="${typeof f.history === 'number' ? f.history : ''}"></label>
    </div>
    <p class="small" style="margin-top:8px">入れない曜日: ${U.WD.map((w, d) => `<label class="chk"><input type="checkbox" data-fk="ngw" data-d="${d}" ${(f.ngWeekdays || []).includes(d) ? 'checked' : ''}>${w}</label>`).join('')}</p>
    <label>入れない日（例 2027-05-10, 2027-06-01）<textarea data-fk="ngDates" rows="2">${esc((f.ngDates || []).join(', '))}</textarea></label>
    <div class="grid2" style="margin-top:6px">
      <label>免除・軽減の区分<select data-fk="exempt"><option value="">なし</option>${R.EXEMPT_CATEGORIES.map((c) => `<option ${f.exempt && f.exempt.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label>係数（空欄=設定の値、0=免除）<input data-fk="factor" type="number" step="0.1" min="0" max="1" value="${f.exempt && f.exempt.factor !== undefined ? f.exempt.factor : ''}"></label>
      <label>免除期間の開始（任意）<input data-fk="from" type="date" value="${esc(f.exempt && f.exempt.from || '')}"></label>
      <label>免除期間の終了（任意）<input data-fk="to" type="date" value="${esc(f.exempt && f.exempt.to || '')}"></label>
    </div>
    <p class="small">やってもいい当番（手を挙げた当番に入りやすくなります）: ${types.map((t) => `<label class="chk"><input type="checkbox" data-fk="vol" data-t="${esc(t.id)}" ${(f.volunteer || []).includes(t.id) ? 'checked' : ''}>${esc(t.name)}</label>`).join('')}</p>
    <button class="btn danger small noprint" data-act="delfam" data-i="${i}">この家庭を削除</button>
  </div>
</details>`).join('')}
${p.families.length === 0 ? '<section class="card"><p class="mute">まだ家庭がありません。「家庭を追加」かCSVの読み込みで入れてください。</p></section>' : ''}`;
  }
  function onFamilyInput(el) {
    const det = el.closest('[data-fi]'); if (!det) return;
    const f = state.project.families[+det.dataset.fi], k = el.dataset.fk;
    if (k === 'name') f.name = el.value.trim();
    else if (k === 'children') f.children = list(el.value).map((x) => ({ grade: parseInt(x, 10) })).filter((c) => c.grade >= 1 && c.grade <= 9);
    else if (k === 'tags') f.tags = list(el.value);
    else if (k === 'skills') f.skills = list(el.value);
    else if (k === 'history') { if (el.value === '') delete f.history; else f.history = Number(el.value); }
    else if (k === 'ngw') { const d = +el.dataset.d, s = new Set(f.ngWeekdays || []); el.checked ? s.add(d) : s.delete(d); f.ngWeekdays = [...s].sort(); }
    else if (k === 'ngDates') f.ngDates = list(el.value).map((x) => x.replace(/\//g, '-'));
    else if (k === 'exempt') { if (!el.value) delete f.exempt; else f.exempt = Object.assign({}, f.exempt || {}, { category: el.value }); }
    else if (k === 'factor' || k === 'from' || k === 'to') {
      if (!f.exempt) { toast('先に免除・軽減の区分を選んでください'); el.value = ''; return; }
      if (el.value === '') delete f.exempt[k]; else f.exempt[k] = k === 'factor' ? Number(el.value) : el.value;
    }
    else if (k === 'vol') { const t = el.dataset.t, s = new Set(f.volunteer || []); el.checked ? s.add(t) : s.delete(t); f.volunteer = [...s]; }
    save();
    const sum = det.querySelector('summary .small:last-child'); if (sum) sum.innerHTML = famSummary(f);
  }

  // ================= 当番 =================
  function renderDuties() {
    const p = state.project;
    const byMonth = {}; p.duties.forEach((d, i) => { (byMonth[d.date.slice(0, 7)] = byMonth[d.date.slice(0, 7)] || []).push({ d, i }); });
    const opts = p.dutyTypes.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
    return `
<section class="card">
  <h2>当番の種類</h2>
  <p class="mute small">「負担」は重さの目安です（例: 旗当番30分=1、半日の行事=3）。公平さは回数ではなくこの負担の合計で比べます。</p>
  ${p.dutyTypes.map((t, i) => `
  <details class="item" data-ti="${i}">
    <summary><span><b>${esc(t.name)}</b> <span class="mute small">${esc(t.id)}</span></span><span class="small">負担${t.burden}・${t.slots}人${t.start ? '・' + esc(t.start) : ''}${(t.skills || []).length ? ' <span class="tag">' + esc(t.skills.join('・')) + '</span>' : ''}</span></summary>
    <div class="body grid2">
      <label>名前<input data-tk="name" value="${esc(t.name)}"></label>
      <label>負担（重さ）<input data-tk="burden" type="number" step="0.5" min="0.5" value="${t.burden}"></label>
      <label>1回の人数<input data-tk="slots" type="number" min="1" max="50" value="${t.slots}"></label>
      <label>開始<input data-tk="start" type="time" value="${esc(t.start || '')}"></label>
      <label>終了<input data-tk="end" type="time" value="${esc(t.end || '')}"></label>
      <label>場所<input data-tk="place" value="${esc(t.place || '')}"></label>
      <label>必要なこと（例 運転可）<input data-tk="skills" value="${esc((t.skills || []).join(','))}"></label>
      <div><button class="btn danger small" data-act="deltype" data-i="${i}">この種類を削除</button></div>
    </div>
  </details>`).join('')}
  <div class="row noprint" style="margin-top:8px"><input id="newtype" placeholder="新しい種類の名前（例 資源回収）"><button class="btn" data-act="addtype">種類を追加</button></div>
</section>
<section class="card noprint">
  <h2>日程をまとめて作る</h2>
  <div class="grid2">
    <label>当番の種類<select id="g-type">${opts}</select></label>
    <label>開始日<input id="g-from" type="date" value="2027-04-08"></label>
    <label>終了日<input id="g-to" type="date" value="2028-03-17"></label>
    <label>くり返し<select id="g-mode"><option value="wd">毎週（曜日を選ぶ）</option><option value="nth">毎月 第n ○曜日</option></select></label>
  </div>
  <p class="small">曜日: ${U.WD.map((w, d) => `<label class="chk"><input type="checkbox" class="g-wd" value="${d}" ${d >= 1 && d <= 5 ? 'checked' : ''}>${w}</label>`).join('')}
    <span>第<select id="g-n">${[1, 2, 3, 4].map((n) => `<option ${n === 2 ? 'selected' : ''}>${n}</option>`).join('')}</select>（「毎月 第n」のときは、チェックした最初の曜日を使います）</span></p>
  <label>除く日（1行に1つ。期間は「2027-07-21~2027-08-31」）<textarea id="g-ex" rows="3">2027-07-21~2027-08-31
2027-12-25~2028-01-07</textarea></label>
  <label class="chk"><input type="checkbox" id="g-hol" checked> 国民の祝日を除く（下の「祝日データ」を使います）</label>
  <p class="small err" id="g-warn">${holWarn()}</p>
  <div class="row" style="margin-top:8px"><button class="btn main" data-act="gen">この条件で日程を追加</button></div>
  <h3>1日だけの行事を追加</h3>
  <div class="row"><select id="e-type">${opts}</select><input id="e-date" type="date"><input id="e-slots" type="number" min="1" placeholder="人数（空欄=種類の人数）" style="width:11em"><button class="btn" data-act="addevent">追加</button></div>
</section>
${renderHolidays()}
<section class="card">
  <h2>日程（${p.duties.length}件）</h2>
  ${p.duties.length ? '<button class="btn danger small noprint" data-act="clearduties">日程を全部消す</button>' : '<p class="mute">まだ日程がありません。</p>'}
  ${Object.keys(byMonth).sort().map((mo) => `
  <details class="item"><summary><b>${+mo.slice(5)}月</b><span class="small">${byMonth[mo].length}件</span></summary><div class="body">
    ${byMonth[mo].sort((a, b) => a.d.date.localeCompare(b.d.date)).map(({ d, i }) => `<div class="row small" style="justify-content:space-between;border-bottom:1px solid var(--line);padding:3px 0"><span>${U.fmtDate(d.date)} ${esc(typeName(d.type))}${d.slots ? '（' + d.slots + '人）' : ''}</span><button class="btn small danger" data-act="delduty" data-i="${i}" aria-label="削除">×</button></div>`).join('')}
  </div></details>`).join('')}
</section>`;
  }
  // ---- 祝日データ ----
  function holWarn() {
    const from = ($('#g-from') && $('#g-from').value) || '2027-04-08', to = ($('#g-to') && $('#g-to').value) || '2028-03-17';
    if ($('#g-hol') && !$('#g-hol').checked) return '';
    if (!U.isValidDate(from) || !U.isValidDate(to)) return '';
    const miss = T.holidays.between(T.holidays.current(), from, to).missingYears;
    return miss.length ? '⚠ ' + miss.join('・') + '年の祝日データがありません（祝日を除けません）。下の「祝日データ」で更新してください。' : '';
  }
  function renderHolidays() {
    const d = T.holidays.current(), t = T.holidays.describe(d);
    return `<section class="card noprint" id="holcard">
  <h2>祝日データ</h2>
  <p class="small">出典: 内閣府「国民の祝日について」（<a href="${T.holidays.SOURCE_URL}" target="_blank" rel="noopener noreferrer">syukujitsu.csv</a>）。使っているデータは <b>${d.minYear}〜${d.maxYear}年</b> 分です。</p>
  <p class="small mute">${esc(t.bundled)}<br>${esc(t.cache)}</p>
  <details ${d.maxYear < new Date().getFullYear() + 1 ? 'open' : ''}><summary class="small"><b>祝日データを更新する</b>（新しい年の分が出たとき。年に1回ほど）</summary>
    <ol class="small">
      <li><a href="${T.holidays.SOURCE_URL}" target="_blank" rel="noopener noreferrer">内閣府の祝日CSVを開く</a>（ダウンロードされます。されないときは、表示された内容を全部コピーして下の欄に貼れます）</li>
      <li>ダウンロードした <code>syukujitsu.csv</code> をこの枠にドラッグするか、<button class="btn small" data-act="pickhol">ファイルを選ぶ</button></li>
    </ol>
    <div id="holdrop" class="note" style="text-align:center;padding:18px">ここに syukujitsu.csv をドロップ</div>
    <label style="margin-top:6px">または、CSVの内容を貼り付け<textarea id="holpaste" rows="3" placeholder="国民の祝日・休日月日,国民の祝日・休日名称&#10;2028/1/1,元日 …"></textarea></label>
    <div class="row"><button class="btn small" data-act="holpaste">貼り付けた内容を取り込む</button><button class="btn small danger" data-act="holclear" ${d.cache ? '' : 'disabled'}>取り込んだデータを消す</button></div>
    <p class="mute small">このアプリは自分でインターネットにつながりません。内閣府のサーバーは他のサイト（ファイルから開いたページを含む）からの読み込みを許可していないため、取り込みはこのように手動です。取り込んだデータはこのPCのブラウザに保存され、同梱データより新しい年があればそちらを使います。</p>
  </details>
</section>`;
  }
  function importHolidays(data) {
    try {
      const parsed = T.holidays.parseCSV(data); T.holidays.saveCache(parsed);
      toast('祝日データを取り込みました（' + parsed.rows.length + '件、' + parsed.minYear + '〜' + parsed.maxYear + '年）');
      const card = $('#holcard'); if (card) { card.outerHTML = renderHolidays().replace('<details ', '<details open '); const w = $('#g-warn'); if (w) w.textContent = holWarn(); } else render();
    } catch (e) { toast(e.message); }
  }
  function onTypeInput(el) {
    const det = el.closest('[data-ti]'); if (!det) return;
    const t = state.project.dutyTypes[+det.dataset.ti], k = el.dataset.tk;
    if (k === 'burden') t.burden = Number(el.value); else if (k === 'slots') t.slots = parseInt(el.value, 10);
    else if (k === 'skills') t.skills = list(el.value); else t[k] = el.value;
    save();
  }
  function parseExclude(text) {
    return text.split(/\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.split(/\s*[~〜～]\s*/); return m.length === 2 ? [m[0].replace(/\//g, '-'), m[1].replace(/\//g, '-')] : l.replace(/\//g, '-'); });
  }

  // ================= ルール =================
  function ruleLabel(r) {
    const spec = R.RULE_TYPES[r.type]; const lv = r.level || (spec ? spec.levels[0] : '');
    return `<span class="tag ${lv === 'hard' ? 'warn' : 'acc'}">${lv === 'hard' ? '必ず' : 'なるべく'}</span><span class="tag">${esc(r.type)}</span>`;
  }
  function grokPrompt(sentences) {
    const p = state.project, s = T.model.settingsOf(p);
    const tags = new Set(), skills = new Set(); p.families.forEach((f) => { (f.tags || []).forEach((t) => tags.add(t)); (f.skills || []).forEach((t) => skills.add(t)); });
    return [
      'toban-rules スキルで、次の当番ルールを toban のルールJSONに変換してください。',
      '名簿は渡しません。家庭の名前は文に出てきた呼び名のまま families に入れてください（照合は手元のアプリで行います）。',
      '',
      '## 当番の種類（id: 名前・開始時刻）',
      ...p.dutyTypes.map((t) => '- ' + t.id + ': ' + t.name + (t.start ? '・' + t.start : '')),
      '## 学年のまとまり', ...Object.keys(s.gradeBands).map((b) => '- ' + b + ': ' + s.gradeBands[b].join('・') + '年'),
      '## 使われているタグ: ' + ([...tags].join('、') || 'なし'),
      '## できること: ' + ([...skills].join('、') || 'なし'),
      '## 免除・軽減の区分: ' + R.EXEMPT_CATEGORIES.join('、'),
      '## すでにあるルールのid: ' + ((p.rules || []).map((r) => r.id).join(', ') || 'なし'),
      '',
      '## 変換してほしい文（1行1ルール）',
      ...sentences.map((x) => '- ' + x),
      '',
      '出力は {"rules":[...], "questions":[...]} のJSONだけにしてください。'
    ].join('\n');
  }
  function renderRules() {
    const p = state.project, s = T.model.settingsOf(p);
    return `
<section class="card">
  <h2>ルール（${(p.rules || []).length}）</h2>
  ${(p.rules || []).map((r, i) => `<div class="fam-ex"><div class="row" style="justify-content:space-between"><span><b>${esc(r.text)}</b> ${ruleLabel(r)}</span><button class="btn small danger noprint" data-act="delrule" data-i="${i}">削除</button></div><details><summary class="small mute">JSON</summary><code class="small mute">${esc(JSON.stringify(Object.assign({}, r, { text: undefined, id: undefined })))}</code></details></div>`).join('') || '<p class="mute">まだルールはありません。</p>'}
</section>
<section class="card noprint">
  <h2>普通の日本語でルールを足す（Grok Bot）</h2>
  <p class="small">1) 下にルールを書く → 2) 「依頼文をコピー」して Grok Bot に貼る → 3) 返ってきたJSONを下の欄に貼って「検査」。<b>名簿そのものは Grok に送りません</b>（依頼文に入るのは当番の種類・学年のまとまり・タグ名と、書いた文だけです）。</p>
  <textarea id="nl" rows="4" placeholder="低学年の親は平日朝の旗当番を優先&#10;車出しは運転できる人だけ&#10;旗当番は1家庭あたり月2回まで"></textarea>
  <div class="row"><button class="btn" data-act="copyprompt">Grok Bot への依頼文をコピー</button><button class="btn small" data-act="sample">見本を表示</button></div>
  <label style="margin-top:8px">Grok Bot の答え（JSON）<textarea id="pasted" rows="5" placeholder='{"rules":[ ... ]}'></textarea></label>
  <div class="row"><button class="btn main" data-act="checkrules">検査する</button><button class="btn" data-act="addrules" ${state.pending ? '' : 'disabled'}>検査に通ったルールを追加</button></div>
  <div id="rulecheck">${state.pendingHtml || ''}</div>
  <details style="margin-top:10px"><summary class="small">ルール一覧をJSONで直接編集（上級者向け）</summary>
    <textarea id="rawrules" rows="10">${esc(JSON.stringify(p.rules || [], null, 1))}</textarea>
    <button class="btn small" data-act="saverawrules">検査して保存</button>
  </details>
</section>
<section class="card"><details><summary><b>基本の設定</b> <span class="mute small">（きょうだい・間隔・前年度・免除の係数・学年のまとまり）</span></summary>
  <div class="grid2">
    <label>きょうだいの数え方<select data-sk="siblingMode"><option value="family" ${s.siblingMode === 'family' ? 'selected' : ''}>1家庭で1人分</option><option value="per_child" ${s.siblingMode === 'per_child' ? 'selected' : ''}>子どもの人数分</option></select></label>
    <label>同じ家庭の当番の間を最低何日あけるか<input data-sk="minGapDays" type="number" min="0" value="${s.minGapDays}"></label>
    <label>これより近いとなるべく避ける（日）<input data-sk="softGapDays" type="number" min="0" value="${s.softGapDays}"></label>
    <label>前年度の負担を何%引き継ぐか<input data-sk="historyWeight" type="number" min="0" max="100" step="10" value="${Math.round(s.historyWeight * 100)}"></label>
    <label>当番の間をあける強さ（大きいほど、続けて当番になりにくい）<select data-sk="gapWeight">${[[1, '弱い'], [3, 'ふつう'], [6, '強い（初期値）'], [10, 'とても強い']].map(([v, t]) => `<option value="${v}" ${Number(s.gapWeight) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>前年度の記録がない家庭<select data-sk="newFamilyHistory"><option value="mean" ${s.newFamilyHistory === 'mean' ? 'selected' : ''}>平均とみなす</option><option value="zero" ${s.newFamilyHistory === 'zero' ? 'selected' : ''}>0とみなす</option></select></label>
  </div>
  <h3>免除・軽減の区分ごとの係数（団体で決めてください）</h3>
  <p class="mute small">1=ふつう、0.5=半分、0=免除。家庭ごとに係数を入れた場合はそちらが優先されます。</p>
  <div class="grid2">${R.EXEMPT_CATEGORIES.map((c) => `<label>${c}<input data-ek="${c}" type="number" min="0" max="1" step="0.1" value="${s.exemptFactors[c]}"></label>`).join('')}</div>
  <h3>学年のまとまり</h3>
  <div class="grid2">${Object.keys(s.gradeBands).map((b) => `<label>${esc(b)}<input data-bk="${esc(b)}" value="${s.gradeBands[b].join(',')}"></label>`).join('')}</div>
</details></section>
`;
  }
  function checkPasted() {
    let data; const txt = $('#pasted').value.trim();
    try { data = JSON.parse(txt.replace(/^```(json)?|```$/g, '')); } catch (e) { state.pending = null; state.pendingHtml = '<p class="err">JSONとして読めません: ' + esc(e.message) + '</p>'; return; }
    const rules = Array.isArray(data) ? data : data.rules || [];
    const merged = (state.project.rules || []).concat(rules);
    const v = R.validateRules(merged, state.project);
    const mine = (x) => x.index >= (state.project.rules || []).length;
    const errs = v.errors.filter(mine), warns = v.warnings.filter(mine);
    state.pending = errs.length || !rules.length ? null : rules;
    state.pendingHtml = (errs.length ? '<div class="warnbox">' + errs.map((e) => esc('ルール' + (e.index - state.project.rules.length + 1) + (e.id ? '（' + e.id + '）' : '') + ': ' + e.message)).join('<br>') + '<br>→ Grok Bot にこのエラー文を返して直してもらってください。</div>' : (rules.length ? '<div class="note">' + rules.length + '件とも検査に通りました。<br>' : '<div class="note">ルールは作られませんでした。下の質問に答えて、もう一度 Grok Bot に聞いてください。<br>') + rules.map((r) => '・' + esc(r.text)).join('<br>') + '</div>') +
      (warns.length ? '<p class="mute small">' + warns.map((w) => esc(w.message)).join('<br>') + '</p>' : '') +
      ((data.questions || []).length ? '<p class="small"><b>Grok Bot からの質問:</b><br>' + data.questions.map(esc).join('<br>') + '</p>' : '');
  }

  const SAMPLE_NL = ['車出しは運転できる人だけ', '旗当番は1家庭あたり月2回まで', '高学年の親は夜の夏祭りはなるべく避ける'];
  const SAMPLE_RULES = [
    { id: 'kuruma-driver', type: 'require_skill', duty: { types: ['kuruma'] }, skills: ['運転可'], level: 'hard', text: '車出しは運転できる人だけ' },
    { id: 'hata-month-2', type: 'max_count', who: { all: true }, duty: { types: ['hata'] }, max: 2, per: 'month', level: 'hard', text: '旗当番は1家庭あたり月2回まで' },
    { id: 'upper-no-evening', type: 'avoid', who: { bands: ['高学年'] }, duty: { types: ['natsumatsuri'], time: 'evening' }, level: 'soft', weight: 1, text: '高学年の親は夜の夏祭りはなるべく避ける' }
  ];

  // ================= 作成・結果 =================
  function kpi(label, before, after, better) {
    return `<div class="kpi"><span>${label}</span><b><span class="from">${before}</span>${after}</b><span>${better || ''}</span></div>`;
  }
  function diffChart(evA, evB, w, h) {
    // 家庭ごとの「目標との差」（前年度込み・持ち分あたり）を、素朴な輪番と並べて描く
    const fa = evA.families.filter((r) => r.weight > 0), fb = evB.families.filter((r) => r.weight > 0);
    const va = fa.map((r) => r.diff / r.weight).sort((a, b) => a - b), vb = fb.map((r) => r.diff / r.weight).sort((a, b) => a - b);
    const mx = Math.max(1, ...va.map(Math.abs), ...vb.map(Math.abs));
    const n = va.length, bw = (w - 60) / n, y0 = h / 2;
    const bars = (vals, color, off) => vals.map((v, i) => { const bh = Math.abs(v) / mx * (h / 2 - 18); return `<rect x="${(50 + i * bw + off).toFixed(1)}" y="${(v > 0 ? y0 - bh : y0).toFixed(1)}" width="${Math.max(1, bw / 2 - 0.5).toFixed(1)}" height="${Math.max(0.5, bh).toFixed(1)}" fill="${color}"/>`; }).join('');
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="家庭ごとの目標との差">
      <line x1="50" x2="${w - 8}" y1="${y0}" y2="${y0}" stroke="#999"/>
      <text x="4" y="16" font-size="11" fill="#555">多い +${mx.toFixed(1)}</text><text x="4" y="${h - 6}" font-size="11" fill="#555">少ない −${mx.toFixed(1)}</text><text x="4" y="${y0 + 4}" font-size="11" fill="#555">目標</text>
      ${bars(vb, '#c9b8a6', 0)}${bars(va, '#1d6b52', bw / 2)}
      <rect x="${w - 210}" y="6" width="10" height="10" fill="#c9b8a6"/><text x="${w - 196}" y="15" font-size="11">素朴な輪番</text>
      <rect x="${w - 120}" y="6" width="10" height="10" fill="#1d6b52"/><text x="${w - 106}" y="15" font-size="11">toban</text></svg>`;
  }
  function selectedFamily() {
    return state.viewFam === '' ? null : Number(state.viewFam);
  }
  function renderDelivery(res, rows, vf) {
    const s = state.ev.summary, fam = vf === null ? null : res.model.fams[vf];
    const issues = s.unfilled + s.hardViolations;
    const disabled = rows.length === 0 ? 'disabled' : '';
    return `<section class="card delivery noprint" aria-labelledby="delivery-heading">
      <h2 id="delivery-heading">配布用の当番表</h2>
      <div class="delivery-target">
        <label>配布先<select id="viewfam"><option value="">全体の表（全担当名入り）</option>${res.model.fams.map((f) =>
          `<option value="${f.idx}" ${vf === f.idx ? 'selected' : ''}>${String(f.idx + 1).padStart(3, '0')}　${esc(f.name)}（${esc(f.id)}）</option>`).join('')}</select></label>
        <div role="status"><b>${fam ? esc(fam.name) + 'さんの当番' : '全体の当番'}　${rows.length}件</b>
          <div class="mute small">${!rows.length ? 'この家庭の当番はありません。' : fam ? '同じ当番のほかの家庭名は載せません。' : '全体表を配る前に、利用目的の説明と同意を確認してください。'}</div>
        </div>
      </div>
      ${issues ? `<p class="warnbox">表全体に未定 ${s.unfilled} 枠、必須条件の違反 ${s.hardViolations} 件があります。配布前に確認してください。</p>` : ''}
      <div class="row">
        <button class="btn main" data-act="print" ${disabled}>印刷</button>
        <button class="btn" data-act="xlsx" ${disabled}>Excel</button>
        <button class="btn" data-act="csv" ${disabled}>CSV</button>
        ${fam ? `<button class="btn" data-act="ics" ${disabled}>この家庭のカレンダー</button>` : ''}
      </div>
      <p class="mute small">配布用の印刷・Excel・CSVには、家庭ごとの説明や公平さの集計は入りません。当番名や場所の記載も確認してください。</p>
      <button class="btn small" data-act="fairness">公平さ・違反の詳細を見る</button>
      <details class="office">
        <summary>係専用のファイル（全家庭分）</summary>
        <p class="small">選択した配布先に関係なく全家庭が対象です。説明には免除・軽減の区分や前年度の負担も入ります。カレンダーのZIPは開いて、各家庭にその家庭のファイルだけを渡してください。</p>
        <div class="row">
          <button class="btn small" data-act="adminxlsx">説明つきExcel</button>
          <button class="btn small" data-act="famcsv">家庭別CSV</button>
          <button class="btn small" data-act="icszip" ${s.filled ? '' : 'disabled'}>カレンダー一式（ZIP）</button>
        </div>
      </details>
    </section>`;
  }

  function renderResult() {
    const p = state.project, v = T.model.validateProject(p);
    let html = `<section class="card noprint"><h2>当番表を作る</h2>
      ${v.ok ? '<p class="small">入力に問題はありません。</p>' : '<div class="warnbox">' + v.errors.slice(0, 12).map(esc).join('<br>') + (v.errors.length > 12 ? '<br>…ほか' + (v.errors.length - 12) + '件' : '') + '</div>'}
      ${v.warnings.length ? '<p class="mute small">' + v.warnings.map(esc).join('<br>') + '</p>' : ''}
      <div class="row" style="margin-top:8px"><button class="btn main" data-act="solve" ${v.ok ? '' : 'disabled'}>当番表を作る</button><label class="chk">試行の番号（seed）<input id="seed" type="number" value="${state.seed || 1}" style="width:6em"></label></div>
      <p class="mute small">同じ入力・同じ番号なら同じ結果になります。番号を変えると、同じくらい公平な別の案が出ます。</p></section>`;
    const res = state.result;
    if (!res) return html;
    const ev = state.ev, en = state.evNaive, ex = state.ex, s = ev.summary, n = en.summary;
    const top = html; html = '';
    html += `<section class="card noprint" id="fairness" tabindex="-1"><h2>公平さ（素朴な輪番 → toban）</h2>
      <p class="mute small">素朴な輪番 = 子ども単位の名簿順に回し、その日に入れない家庭だけ飛ばす方法。負担の重さ・前年度・軽減・間隔は考えません。</p>
      <div class="kpis">
        ${kpi('前年度込み負担の幅（持ち分あたり）', n.cumulativePerShare.range, s.cumulativePerShare.range, '小さいほど公平')}
        ${kpi('目標との差の最大', n.maxAbsDiffFromTarget, s.maxAbsDiffFromTarget, '負担の単位')}
        ${kpi('1週間以内に再び当番', n.sameWeekPairs + '回', s.sameWeekPairs + '回', '同じ家庭の連続')}
        ${kpi('希望・優先に沿った回数', n.prefHits, s.prefHits, '多いほど良い')}
        ${kpi('埋まらなかった枠', n.unfilled, s.unfilled, '')}
        ${kpi('ルール違反（必ず守る条件）', n.hardViolations, s.hardViolations, '')}
        ${kpi('1か月以内にまた当番（' + res.model.settings.softGapDays + '日未満）', n.closePairs + '組', s.closePairs + '組', '最短 ' + (n.minGap === null ? '-' : n.minGap) + ' → ' + (s.minGap === null ? '-' : s.minGap) + '日')}
      </div>
      ${(res.manual || 0) ? '<p class="small note">手直し ' + res.manual + ' 件を含みます。上の数字は手直し後の当番表のものです。</p>' : ''}
      ${s.hardViolations ? '<div class="warnbox" id="viol"><b>いま守れていない必須の条件（' + s.hardViolations + '件）</b><br>' + ev.hard.slice(0, 12).map(esc).join('<br>') + (ev.hard.length > 12 ? '<br>…ほか' + (ev.hard.length - 12) + '件' : '') + '</div>' : ''}
      <h3>家庭ごとの目標との差</h3>${diffChart(ev, en, 640, 200)}
      <p class="mute small">計算 ${res.ms}ms・枠 ${s.slots}・家庭 ${s.activeFamilies}（免除 ${s.exemptFamilies}）。重み付きEF1（ある家庭の当番を1つ減らせば他の家庭より多くない）を満たさない組: ${n.ef1Violations} → ${s.ef1Violations}（全${s.ef1Pairs}組）。</p>
      ${res.unfilled.length ? '<div class="warnbox">埋まらなかった枠が ' + res.unfilled.length + ' あります（表では「（未定）」）。入れる家庭が足りません。NG条件・最低間隔・ルールを見直すか、手で決めてください。</div>' : ''}
    </section>`;
    const fairness = html; html = '';
    const vf = selectedFamily(), rows = T.export.scheduleRows(res, vf);
    const share = renderDelivery(res, rows, vf);
    // 画面、印刷、ファイルで同じ選択範囲を使う。
    const months = {};
    rows.forEach((r) => {
      (months[r.duty.date.slice(0, 7)] = months[r.duty.date.slice(0, 7)] || []).push(r);
    });
    const slotsOfDuty = {}; res.model.slots.forEach((sl, si) => { (slotsOfDuty[sl.d] = slotsOfDuty[sl.d] || []).push(si); });
    const chips = (r) => (slotsOfDuty[r.duty.idx] || []).map((si) => { const f = res.slotFam[si], sel = state.edit && state.edit.slot === si ? ' sel' : '', swp = state.edit && state.edit.swapping ? ' swp' : ''; return `<button class="chip${sel}${swp}${f < 0 ? ' unf' : ''}" data-act="pick" data-s="${si}" title="タップして差し替え">${f < 0 ? '（未定）' : esc(res.model.fams[f].name)}</button>`; }).join('、');
    html += `<section class="card roster"><h2>${esc(p.name)}${vf !== null ? ' — ' + esc(res.model.fams[vf].name) + 'さんの当番' : ''}</h2>
      <p class="mute small noprint">${vf === null ? '名前をタップすると、その枠を別の家庭に差し替えられます。' : '手直しするには、配布先を「全体の表」に戻してください。'}</p>
      ${Object.keys(months).sort().map((mo) => `<div class="month"><h3>${mo.slice(0, 4)}年${+mo.slice(5)}月</h3><div class="scroll"><table><thead><tr><th>日付</th><th>当番</th><th class="hide-sm">時間</th><th class="hide-sm">場所</th><th>担当</th></tr></thead><tbody>
        ${months[mo].map((r) => `<tr><td>${U.fmtDate(r.duty.date)}</td><td>${esc(r.duty.typeName)}<span class="mobile-info">${esc([r.duty.start, r.duty.end].filter(Boolean).join('–'))} <span>${esc(r.duty.place)}</span></span></td><td class="hide-sm">${esc(r.duty.start)}${r.duty.end ? '–' + esc(r.duty.end) : ''}</td><td class="hide-sm">${esc(r.duty.place)}</td><td>${vf === null ? chips(r) : esc(r.names.join('、'))}</td></tr>`).join('')}
      </tbody></table></div></div>`).join('')}</section>`;
    // 説明
    html += `<section class="card noprint"><h2>なぜこの割り当てか（家庭ごとの説明）</h2>
      <p class="mute small">目標 = 全家庭の負担（今年の当番＋引き継ぐ前年度分）を持ち分で割ったもの。差が ±1 未満ならほぼ目標どおりです。</p>
      ${ex.filter((e) => vf === null || e.r.fam.idx === vf).map((e) => `<div class="fam-ex"><b>${esc(e.name)}</b> <span class="mute small">${esc(e.id)}</span> ${e.r.slots.length ? `<button class="btn small noprint" data-act="icsfam" data-i="${e.r.fam.idx}">カレンダー(.ics)</button>` : ''}<br>${esc(e.text)}</div>`).join('')}</section>`;
    return top + share + html + fairness;
  }

  function runSolve() {
    const btn = $('[data-act=solve]'); if (btn) { btn.disabled = true; btn.textContent = '計算中…'; }
    setTimeout(() => {
      try {
        state.seed = +($('#seed') && $('#seed').value) || 1;
        state.result = T.solver.solve(state.project, { seed: state.seed });
        state.naive = null; state.edit = null; recompute(); saveSchedule();
        render(); toast('できました（' + state.result.ms + 'ms）');
      } catch (e) { toast(e.message.split('\n')[0]); render(); }
    }, 30);
  }

  // ---- 手直し（差し替え・入れ替え）----
  function dutyLabel(si) { const d = state.result.model.duties[state.result.model.slots[si].d]; return U.fmtDate(d.date) + ' ' + d.typeName; }
  function renderSheet() {
    const el = $('#sheet'); const ed = state.edit;
    if (!ed || !state.result || state.tab !== 'result') { el.innerHTML = ''; el.className = ''; return; }
    el.className = 'on';
    const res = state.result, m = res.model, cur = res.slotFam[ed.slot];
    const d = m.duties[m.slots[ed.slot].d];
    const mates = m.slots.map((sl, si) => si).filter((si) => m.slots[si].d === m.slots[ed.slot].d && si !== ed.slot).map((si) => res.slotFam[si] >= 0 ? m.fams[res.slotFam[si]].name : '（未定）');
    if (ed.swapping) {
      el.innerHTML = `<div class="sheet"><b>入れ替え</b>: ${esc(dutyLabel(ed.slot))} の「${cur >= 0 ? esc(m.fams[cur].name) : '（未定）'}」と入れ替える相手を、表の中の名前でタップしてください。<div class="row" style="margin-top:6px"><button class="btn small" data-act="editback">戻る</button><button class="btn small" data-act="editclose">閉じる</button></div></div>`;
      return;
    }
    const cands = T.edit.candidates(res, ed.slot);
    ed.cands = cands;
    el.innerHTML = `<div class="sheet"><div class="row" style="justify-content:space-between"><b>${esc(dutyLabel(ed.slot))}</b><button class="btn small" data-act="editclose" aria-label="閉じる">閉じる</button></div>
      <p class="small mute" style="margin:2px 0 6px">いまの担当: ${cur >= 0 ? '<b>' + esc(m.fams[cur].name) + '</b>' : '（未定）'}${mates.length ? '　同じ当番の人: ' + esc(mates.join('、')) : ''}</p>
      <label>差し替える家庭<select id="ed-fam">${cands.map((c) => `<option value="${c.fam.idx}" ${c.current ? 'selected' : ''}>${esc(c.fam.name)}${c.current ? '（いま）' : ''}　差 ${c.diffBefore >= 0 ? '+' : ''}${c.diffBefore}→${c.diffAfter >= 0 ? '+' : ''}${c.diffAfter}${c.violations.length ? '　⚠' + c.violations.length : ''}${c.exempt ? '　免除' : ''}</option>`).join('')}<option value="-1">（未定にする）</option></select></label>
      <p class="small mute" style="margin:2px 0">「差」は、その家庭の目標との差（負担）。⚠は必須の条件に反する数。</p>
      <div id="ed-info" class="small"></div>
      <div class="row" style="margin-top:6px"><button class="btn main small" data-act="editapply">差し替える</button><button class="btn small" data-act="editswap">別の枠と入れ替える</button></div></div>`;
    updateEditInfo();
  }
  function updateEditInfo() {
    const ed = state.edit, sel = $('#ed-fam'); if (!ed || !sel || !ed.cands) return;
    const v = +sel.value, c = ed.cands.find((x) => x.fam.idx === v), info = $('#ed-info');
    if (v === -1) { info.innerHTML = '<span class="mute">この枠は「（未定）」になります。</span>'; return; }
    if (c.current) { info.innerHTML = ''; return; }
    info.innerHTML = c.violations.length ? '<div class="warnbox">⚠ 差し替えると、次の必須の条件に反します:<br>' + c.violations.map(esc).join('<br>') + '</div>' : '<div class="note">必須の条件はすべて守れます。</div>';
  }
  function afterEdit(msg) { const y = window.scrollY; recompute(); saveSchedule(); state.edit = null; render(); window.scrollTo(0, y); toast(msg); }
  function applyResult(r, label) {
    if (r.violations.length && !confirm('必須の条件に反します:\n' + r.violations.slice(0, 6).join('\n') + (r.violations.length > 6 ? '\n…ほか' + (r.violations.length - 6) + '件' : '') + '\n\nそれでも' + label + 'しますか？（「公平さ・違反の詳細を見る」で違反を確認できます）')) return false;
    state.result = r.result; afterEdit(label + 'ました' + (r.violations.length ? '（違反 ' + r.violations.length + ' 件）' : '')); return true;
  }

  // ================= 共通 =================
  function render() {
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === state.tab));
    const need = state.tab !== 'home' && !state.project;
    $('#main').innerHTML = need ? '<section class="card"><p>まず「はじめに」でデモを開くか、新しく作ってください。</p></section>' :
      state.tab === 'home' ? renderHome() : state.tab === 'families' ? renderFamilies() : state.tab === 'duties' ? renderDuties() : state.tab === 'rules' ? renderRules() : renderResult();
    const demo = $('#demo-note');
    demo.hidden = !state.volatile;
    saveStatus();
    renderSheet();
  }
  /** データを開く。保存されていた当番表（schedule）が今の入力と合っていれば、それも戻す */
  function setProject(p, restoring = false) {
    readVersion++;
    ensureIds(p); state.viewFam = ''; state.famFilter = ''; state.seed = 1; state.project = p; state.result = null; state.naive = null; state.edit = null; state.pending = null; state.pendingHtml = '';
    if (p.schedule) {
      const r = T.edit.fromSchedule(p, p.schedule);
      if (r) { state.result = r; state.seed = r.seed; recompute(); } else delete p.schedule;
    }
    if (!restoring) persistNow();
  }

  // デモの編集中も元のプロジェクトはメモリと保存領域の両方にそのまま残す。
  function openDemo() {
    if (!state.volatile) state.beforeDemo = state.project;
    state.volatile = true;
    setProject(T.demo.demoProject());
  }
  function parseProject(txt) {
    const p = JSON.parse(txt);
    const validRows = (list) => Array.isArray(list) && list.every((item) => item && typeof item === 'object' && !Array.isArray(item));
    if (!p || !['families', 'dutyTypes', 'duties'].every((k) => validRows(p[k])) || !validRows(p.rules || [])) {
      throw new Error('invalid project');
    }
    return p;
  }
  function openProjectFile(txt) {
    try {
      const p = parseProject(txt);
      if ((state.project || state.beforeDemo) && !confirm('現在のデータを閉じ、ファイルから読み込みますか？ 自動保存中の表も置き換わります。')) return;
      state.volatile = false; state.beforeDemo = null;
      setProject(p); state.tab = 'home'; render(); toast('読み込みました');
    } catch (e) {
      toast('toban のJSONとして読めません');
    }
  }

  function confirmDelivery() {
    const s = state.ev.summary;
    if (!s.unfilled && !s.hardViolations) return true;
    return confirm('表全体に未定 ' + s.unfilled + ' 枠、必須条件の違反 ' + s.hardViolations + ' 件があります。\nこのまま出力しますか？');
  }
  function deliveryName(ext) {
    const vf = selectedFamily();
    return '当番表' + (vf === null ? '' : '_' + T.export.familyFileStem(state.result, vf)) + ext;
  }
  function calendarFor(i) {
    if (!confirmDelivery()) return;
    download('当番_' + T.export.familyFileStem(state.result, i) + '.ics', T.export.icsForFamily(state.result, i), 'text/calendar');
  }
  function confirmOffice() {
    return confirm('係専用の資料です。全家庭の情報（免除・軽減の区分や前年度の負担を含む）を保存しますか？');
  }
  const xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const actions = {
    demo() {
      openDemo(); state.tab = 'result'; render(); toast('架空の学校（60家庭）を開きました');
    },
    enddemo() {
      readVersion++;
      state.volatile = false;
      if (state.beforeDemo) setProject(state.beforeDemo);
      else { state.project = null; state.result = null; state.edit = null; }
      state.beforeDemo = null; state.tab = 'home'; render();
    },
    new() {
      if (state.project && !confirm('現在のデータを閉じて、新しく作りますか？ 自動保存中の表も置き換わります。')) return;
      state.volatile = false; state.beforeDemo = null;
      setProject(emptyProject()); state.tab = 'families'; render();
    },
    open() { pickFile('f-json'); },
    recovery() {
      if (!unreadable || !canUpdate(true)) return;
      download('当番表_読み込めなかったデータ.txt', savedProject, 'text/plain;charset=utf-8');
      toast('ダウンロードを始めました。保存先でファイルを確認してください');
    },
    savejson() {
      if (!state.project) { toast('先にデータを開いてください'); return; }
      const d = new Date(), t = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      download((state.project.name || 'toban') + '.json', JSON.stringify(state.project, null, 1), 'application/json');
      try { if (!state.volatile && canUpdate()) localStorage.setItem(LS_BK, t); } catch (e) { /* */ }
      if (state.tab === 'home') render();
      toast('ダウンロードを始めました。保存先でファイルを確認してください');
    },
    persist(el) {
      if (state.volatile || !canUpdate()) { render(); return; }
      try {
        const value = el.checked ? '1' : '0';
        localStorage.setItem(LS_ON, value);
        savedSetting = value;
        saveFailed = false;
        if (el.checked) persistNow();
        else { localStorage.removeItem(LS_KEY); savedProject = null; }
      } catch (e) { saveFailed = true; toast('この環境では保存できません'); }
      render();
    },
    wipe() {
      if (state.volatile) { toast('デモを閉じてから操作してください'); return; }
      const warning = unreadable ? '読み込めなかった元のデータも消えます。必要な控えを保存してから進めてください。\n' : '';
      if (!confirm(warning + 'この端末に保存したデータと、いま開いているデータを消します。よろしいですか？') || !canUpdate(true)) return;
      readVersion++;
      try {
        localStorage.removeItem(LS_BK);
        localStorage.removeItem(T.holidays.LS_HOL);
        localStorage.removeItem(LS_ON); savedSetting = null;
        localStorage.removeItem(LS_KEY); savedProject = null;
        saveFailed = false; unreadable = false;
      } catch (e) { toast('消去できませんでした。ブラウザの設定を確認してください'); return; }
      state.project = null; state.result = null; state.beforeDemo = null; state.volatile = false;
      render(); toast('消しました');
    },
    addfam() { const fs = state.project.families; let n = fs.length + 1, id; do { id = 'F' + String(n++).padStart(2, '0'); } while (fs.some((f) => f.id === id)); fs.push({ id, name: '家庭' + fs.length, children: [], tags: [], skills: [], ngWeekdays: [], ngDates: [], volunteer: [] }); save(); render(); const d = document.querySelector('[data-fi="' + (fs.length - 1) + '"]'); if (d) { d.open = true; d.scrollIntoView(); } },
    delfam(el) { const f = state.project.families[+el.dataset.i]; if (!confirm(f.name + ' を削除しますか？')) return; state.project.families.splice(+el.dataset.i, 1); save(); render(); },
    importfam() { pickFile('f-csv'); },
    exportfam() { download('名簿.csv', T.export.familiesToCSV(state.project.families), 'text/csv'); },
    pickhol() { pickFile('f-hol'); },
    holpaste() { const t = $('#holpaste').value.trim(); if (!t) { toast('CSVの内容を貼り付けてください'); return; } importHolidays(t); },
    holclear() { if (!confirm('取り込んだ祝日データを消して、同梱データだけにしますか？')) return; T.holidays.clearCache(); const card = $('#holcard'); card.outerHTML = renderHolidays().replace('<details ', '<details open '); const w = $('#g-warn'); if (w) w.textContent = holWarn(); toast('消しました'); },
    famtemplate() { download('名簿ひな形.csv', T.export.toCSV([T.export.FAMILY_HEADER, ['F01', '青木', '1;4', '役員', '運転可', '水', '2027-05-10', '', '', '', '', 'hata', '6']]), 'text/csv'); },
    addtype() { const name = $('#newtype').value.trim(); if (!name) { toast('名前を入れてください'); return; } const ts = state.project.dutyTypes; let i = ts.length + 1, id; do { id = 't' + i++; } while (ts.some((t) => t.id === id)); ts.push({ id, name, burden: 1, slots: 2, start: '', end: '', place: '' }); save(); render(); },
    deltype(el) { const t = state.project.dutyTypes[+el.dataset.i]; const used = state.project.duties.filter((d) => d.type === t.id).length; if (!confirm(t.name + ' を削除しますか？' + (used ? '（この種類の日程 ' + used + '件も消えます）' : ''))) return; state.project.duties = state.project.duties.filter((d) => d.type !== t.id); state.project.dutyTypes.splice(+el.dataset.i, 1); save(); render(); },
    gen() {
      try {
        const mode = $('#g-mode').value, wds = [...document.querySelectorAll('.g-wd:checked')].map((x) => +x.value);
        const hol = $('#g-hol').checked ? T.holidays.between(T.holidays.current(), $('#g-from').value, $('#g-to').value) : { dates: [], missingYears: [] };
        const exclude = parseExclude($('#g-ex').value).concat(hol.dates);
        const o = { type: $('#g-type').value, from: $('#g-from').value, to: $('#g-to').value, exclude };
        if (mode === 'nth') { if (!wds.length) { toast('曜日を1つ選んでください'); return; } o.nthWeekday = { weekday: wds[0], n: +$('#g-n').value }; } else o.weekdays = wds;
        const ds = T.demo.generateDuties(o); const have = new Set(state.project.duties.map((d) => d.type + d.date));
        const add = ds.filter((d) => !have.has(d.type + d.date));
        let k = state.project.duties.length; add.forEach((d) => { d.id = 'd' + String(++k).padStart(4, '0') + Math.random().toString(36).slice(2, 5); });
        state.project.duties = state.project.duties.concat(add); save(); render(); toast(add.length + '件追加しました' + (ds.length - add.length ? '（重複' + (ds.length - add.length) + '件は除外）' : '') + (hol.missingYears.length ? '。' + hol.missingYears.join('・') + '年は祝日データなし' : ''));
      } catch (e) { toast(e.message); }
    },
    addevent() { const date = $('#e-date').value; if (!U.isValidDate(date)) { toast('日付を選んでください'); return; } const d = { id: 'e' + Date.now().toString(36), type: $('#e-type').value, date }; const sl = parseInt($('#e-slots').value, 10); if (sl > 0) d.slots = sl; state.project.duties.push(d); save(); render(); toast('追加しました'); },
    delduty(el) { state.project.duties.splice(+el.dataset.i, 1); save(); render(); },
    clearduties() { if (!confirm('日程を全部消しますか？')) return; state.project.duties = []; save(); render(); },
    delrule(el) { state.project.rules.splice(+el.dataset.i, 1); save(); render(); },
    copyprompt() {
      const sents = $('#nl').value.split('\n').map((x) => x.trim()).filter(Boolean);
      if (!sents.length) { toast('ルールの文を書いてください'); return; }
      const txt = grokPrompt(sents);
      const done = () => toast('コピーしました。Grok Bot に貼ってください');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => { $('#pasted').value = txt; toast('コピーできない環境です。下の欄に依頼文を出しました'); });
      else { $('#pasted').value = txt; toast('コピーできない環境です。下の欄に依頼文を出しました'); }
    },
    checkrules() { checkPasted(); $('#rulecheck').innerHTML = state.pendingHtml; const b = $('[data-act=addrules]'); if (b) b.disabled = !state.pending; },
    addrules() { if (!state.pending) return; state.project.rules = (state.project.rules || []).concat(state.pending); const n = state.pending.length; state.pending = null; state.pendingHtml = ''; save(); render(); toast(n + '件のルールを追加しました'); },
    saverawrules() { try { const rules = JSON.parse($('#rawrules').value); const v = R.validateRules(rules, state.project); if (!v.ok) { toast(v.errors[0].message); return; } state.project.rules = rules; save(); render(); toast('保存しました'); } catch (e) { toast('JSONとして読めません'); } },
    sample() {
      $('#nl').value = SAMPLE_NL.join('\n');
      $('#pasted').value = JSON.stringify({ rules: SAMPLE_RULES }, null, 1);
      actions.checkrules(); toast('見本です（Grok Bot の答えの例）');
    },
    solve() { runSolve(); },
    pick(el) {
      const si = +el.dataset.s;
      if (state.edit && state.edit.swapping) {
        if (si === state.edit.slot) { toast('別の枠を選んでください'); return; }
        const r = T.edit.swap(state.result, state.edit.slot, si);
        if (!applyResult(r, '入れ替え')) { /* 取りやめ */ }
        return;
      }
      state.edit = { slot: si, swapping: false }; renderSheet(); render();
      const sh = $('#sheet'); if (sh) sh.scrollIntoView({ block: 'nearest' });
    },
    editclose() { state.edit = null; render(); },
    editback() { state.edit.swapping = false; render(); },
    editswap() { state.edit.swapping = true; render(); },
    editapply() {
      const v = +$('#ed-fam').value, ed = state.edit; if (v === state.result.slotFam[ed.slot]) { toast('変更はありません'); return; }
      applyResult(T.edit.replace(state.result, ed.slot, v), v < 0 ? '未定に' : '差し替え');
    },
    icsfam(el) { calendarFor(+el.dataset.i); },
    fairness() { const panel = $('#fairness'); panel.focus({ preventScroll: true }); panel.scrollIntoView(); },
    print() { if (confirmDelivery()) window.print(); },
    xlsx() { if (confirmDelivery()) download(deliveryName('.xlsx'), T.export.scheduleXLSX(state.result, selectedFamily()), xlsxType); },
    csv() { if (confirmDelivery()) download(deliveryName('.csv'), T.export.scheduleCSV(state.result, selectedFamily()), 'text/csv'); },
    adminxlsx() { if (confirmOffice()) download('係用_当番表と説明.xlsx', T.export.resultXLSX(state.result, state.ex), xlsxType); },
    famcsv() { if (confirmOffice()) download('係用_家庭別.csv', T.export.familyCSV(state.result, state.ex), 'text/csv'); },
    ics() { calendarFor(selectedFamily()); },
    icszip() {
      if (!confirmDelivery() || !confirm('全担当家庭のカレンダーをまとめて保存しますか？ ZIPのまま配らないでください。')) return;
      download('係用_カレンダー一式.zip', T.export.zip(T.export.calendarFiles(state.result)), 'application/zip');
    }
  };

  document.addEventListener('click', (e) => {
    const tab = e.target.closest('#tabs button'); if (tab) { state.tab = tab.dataset.tab; render(); window.scrollTo(0, 0); return; }
    const a = e.target.closest('[data-act]'); if (!a || a.tagName === 'INPUT') return;
    const f = actions[a.dataset.act]; if (f) { e.preventDefault(); f(a); }
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.act === 'persist') return actions.persist(el);
    if (el.id === 'ed-fam') { updateEditInfo(); return; }
    if (el.id === 'g-from' || el.id === 'g-to' || el.id === 'g-hol') { const w = $('#g-warn'); if (w) w.textContent = holWarn(); return; }
    if (el.id === 'f-json') { const f = el.files[0]; if (f) readFile(f, 'text', openProjectFile); return; }
    if (el.id === 'f-csv') { const f = el.files[0]; if (!f) return; readFile(f, 'text', (txt) => { const r = T.export.familiesFromCSV(txt); if (r.errors.length) { toast(r.errors[0]); return; } if (state.project.families.length && !confirm('いまの ' + state.project.families.length + ' 家庭を、CSVの ' + r.families.length + ' 家庭で置き換えますか？')) return; state.project.families = r.families; save(); render(); toast(r.families.length + '家庭を読み込みました'); }); return; }
    if (el.id === 'f-hol') { const f = el.files[0]; if (f) readFile(f, 'buf', (buf) => importHolidays(new Uint8Array(buf))); return; }
    if (el.id === 'viewfam') { state.edit = null; state.viewFam = el.value; render(); $('#viewfam').focus({ preventScroll: true }); return; }
    if (el.dataset.fk) return onFamilyInput(el);
    if (el.dataset.tk) return onTypeInput(el);
    const p = state.project; if (!p) return;
    if (el.dataset.bind === 'name') { p.name = el.value; persistNow(); }
    if (el.dataset.sk) { p.settings = p.settings || {}; const k = el.dataset.sk; p.settings[k] = k === 'gapWeight' ? Number(el.value) : k === 'historyWeight' ? Math.max(0, Math.min(1, Number(el.value) / 100)) : (k === 'minGapDays' || k === 'softGapDays') ? parseInt(el.value, 10) || 0 : el.value; save(); }
    if (el.dataset.ek) { p.settings = p.settings || {}; p.settings.exemptFactors = Object.assign({}, p.settings.exemptFactors || {}, { [el.dataset.ek]: Number(el.value) }); save(); }
    if (el.dataset.bk) { p.settings = p.settings || {}; p.settings.gradeBands = Object.assign({}, T.model.settingsOf(p).gradeBands, { [el.dataset.bk]: list(el.value).map(Number).filter((n) => n >= 1 && n <= 9) }); save(); }
  });
  document.addEventListener('dragover', (e) => { if (e.target.closest && e.target.closest('#holdrop')) { e.preventDefault(); e.target.closest('#holdrop').style.outline = '2px dashed var(--acc)'; } });
  document.addEventListener('dragleave', (e) => { const z = e.target.closest && e.target.closest('#holdrop'); if (z) z.style.outline = ''; });
  document.addEventListener('drop', (e) => { const z = e.target.closest && e.target.closest('#holdrop'); if (!z) { e.preventDefault(); return; } e.preventDefault(); z.style.outline = ''; const f = e.dataTransfer.files[0]; if (f) readFile(f, 'buf', (buf) => importHolidays(new Uint8Array(buf))); });
  document.addEventListener('input', (e) => { if (e.target.dataset.act === 'famfilter') { state.famFilter = e.target.value; const pos = e.target.selectionStart; render(); const i = $('[data-act=famfilter]'); i.focus(); i.setSelectionRange(pos, pos); } });

  // 起動: このPCに保存があれば読み込む。#demo で始めるとデモを開く（開発・スクリーンショット用。保存はしない。&tab= &solve=1 &fam= &edit= も使える）
  try {
    savedSetting = localStorage.getItem(LS_ON);
    savedProject = localStorage.getItem(LS_KEY);
    if (savedProject !== null) {
      const p = parseProject(savedProject);
      // 空き容量がなくても、読み込みだけなら可能。起動時には書き戻さない。
      if (savedSetting !== '0') setProject(p, true);
    }
  } catch (e) {
    state.project = null; state.result = null;
    unreadable = savedProject !== null; saveFailed = true;
  }
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (h.has('demo')) openDemo();
  if (h.get('tab')) state.tab = h.get('tab');
  if (h.has('demo') && h.has('fam') && state.project.families[h.get('fam')]?.id) state.viewFam = h.get('fam');
  render();
  if (h.get('solve') === '1' && state.project) runSolve();
  if (h.get('edit') !== null && h.has('edit')) setTimeout(() => { if (state.result) { state.edit = { slot: +h.get('edit'), swapping: false }; render(); if (h.has('editpick')) { const sel = $('#ed-fam'); if (sel) { sel.value = h.get('editpick'); updateEditInfo(); } } } }, h.get('solve') === '1' ? 4500 : 50);
  if (h.get('sample') === '1' && state.tab === 'rules') setTimeout(() => { actions.sample(); }, 50);
  if (h.get('open')) setTimeout(() => { const d = document.querySelector(h.get('open')); if (d) d.open = true; }, 50);
})();
