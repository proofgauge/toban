/* toban — rules.js : ルールJSONの定義・検証・対象の判定
 * 普通の日本語のルール（例「低学年の親は平日朝の旗当番を優先」）を Grok Bot のスキルがこの形に変換し、
 * ここで機械的に検品する。通らないルールは使わない。 */
(function (T) {
  'use strict';
  const U = T.util;

  const RULE_TYPES = {
    prefer: { desc: '対象の家庭を、対象の当番に優先して入れる（なるべく）', fields: ['who', 'duty'], levels: ['soft'] },
    avoid: { desc: '対象の家庭を、対象の当番に入れない（hard）／なるべく入れない（soft）', fields: ['who', 'duty'], levels: ['hard', 'soft'] },
    require_skill: { desc: '対象の当番には、指定の「できること」を持つ家庭だけを入れる', fields: ['duty', 'skills'], levels: ['hard'] },
    max_count: { desc: '対象の家庭が対象の当番に入る回数の上限（年または月あたり）', fields: ['who', 'duty', 'max', 'per'], levels: ['hard', 'soft'] },
    min_gap_days: { desc: '同じ家庭の当番と当番の間を、少なくとも何日あけるか', fields: ['days'], levels: ['hard', 'soft'] },
    pair: { desc: '2家庭を同じ日にしない（apart）／なるべく同じ当番にする（together）', fields: ['families', 'mode'], levels: ['hard', 'soft'] },
    load_factor: { desc: '対象の家庭の「負担の持ち分」を何倍にするか（0.5なら半分、0なら免除）', fields: ['who', 'factor'], levels: ['hard'] },
    sibling_mode: { desc: 'きょうだいを1家庭として数える（family）か、子どもの人数分数える（per_child）か', fields: ['mode'], levels: ['hard'] }
  };
  const COMMON = ['id', 'type', 'text', 'level', 'weight', 'note'];
  const WHO_KEYS = ['all', 'families', 'grades', 'bands', 'tags', 'skills', 'exempt', 'not'];
  const DUTY_KEYS = ['all', 'types', 'weekdays', 'months', 'dates', 'time'];
  const EXEMPT_CATEGORIES = ['乳幼児', '介護', 'ひとり親', '本人の事情', 'その他'];
  // text は当番表の説明（家庭ごとの説明・違反の一覧）に出ることがある。家庭の事情の詳細や、確かめていない法律の話は残さない。
  const TEXT_WARN = /法律|条例|法令|違法|病気|入院|障害|離婚|別居|生活保護|虐待|不登校|借金/;

  function bandsOf(project) { return T.model ? T.model.settingsOf(project).gradeBands : ((project.settings && project.settings.gradeBands) || {}); }
  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function strArr(x) { return Array.isArray(x) && x.length > 0 && x.every((s) => typeof s === 'string' && s.trim() !== ''); }
  function intArr(x, lo, hi) { return Array.isArray(x) && x.length > 0 && x.every((n) => Number.isInteger(n) && n >= lo && n <= hi); }

  /** 家庭の参照（id または名簿上の名前）を解決する。見つからない／同名が複数 → エラー文 */
  function resolveFamily(ref, project) {
    const fams = (project && project.families) || [];
    const byId = fams.filter((f) => f.id === ref);
    if (byId.length === 1) return { family: byId[0] };
    const strip = (s) => String(s).replace(/(さん|さま|様|家)$/u, '').trim();
    const byName = fams.filter((f) => f.name === ref || strip(f.name) === strip(ref));
    if (byName.length === 1) return { family: byName[0] };
    if (byName.length > 1) return { error: '「' + ref + '」は名簿に' + byName.length + '件あります（' + byName.map((f) => f.id).join('、') + '）。idで指定してください' };
    return { error: '「' + ref + '」は名簿にありません' };
  }

  function checkWho(sel, path, errs, warns, project) {
    if (!isObj(sel)) { errs.push(path + ' はオブジェクトにしてください（例 {"all": true}）'); return; }
    const keys = Object.keys(sel);
    if (keys.length === 0) errs.push(path + ' が空です。全家庭なら {"all": true}');
    for (const k of keys) {
      if (!WHO_KEYS.includes(k)) { errs.push(path + ' に使えないキー「' + k + '」があります（使えるのは ' + WHO_KEYS.join(', ') + '）'); continue; }
      const v = sel[k];
      if (k === 'all') { if (v !== true) errs.push(path + '.all は true のみ'); }
      else if (k === 'grades') { if (!intArr(v, 1, 9)) errs.push(path + '.grades は 1〜9 の整数の配列'); }
      else if (k === 'not') checkWho(v, path + '.not', errs, warns, project);
      else if (!strArr(v)) errs.push(path + '.' + k + ' は文字列の配列にしてください');
      else if (project) {
        if (k === 'families') for (const r of v) { const res = resolveFamily(r, project); if (res.error) errs.push(path + '.families: ' + res.error); }
        if (k === 'bands') { const b = bandsOf(project); for (const n of v) if (!b[n]) errs.push(path + '.bands: 学年のまとまり「' + n + '」が設定にありません（設定 gradeBands: ' + Object.keys(b).join('、') + '）'); }
        if (k === 'tags') { const all = new Set(); (project.families || []).forEach((f) => (f.tags || []).forEach((t) => all.add(t))); for (const t of v) if (!all.has(t)) warns.push(path + '.tags: 「' + t + '」の付いた家庭はまだいません'); }
        if (k === 'skills') { const all = new Set(); (project.families || []).forEach((f) => (f.skills || []).forEach((t) => all.add(t))); for (const t of v) if (!all.has(t)) warns.push(path + '.skills: 「' + t + '」ができる家庭はまだいません'); }
        if (k === 'exempt') for (const c of v) if (!EXEMPT_CATEGORIES.includes(c)) errs.push(path + '.exempt: 区分「' + c + '」はありません（' + EXEMPT_CATEGORIES.join('、') + '）');
      }
    }
  }

  function checkDuty(sel, path, errs, warns, project) {
    if (!isObj(sel)) { errs.push(path + ' はオブジェクトにしてください（例 {"types": ["hata"]}）'); return; }
    const keys = Object.keys(sel);
    if (keys.length === 0) errs.push(path + ' が空です。すべての当番なら {"all": true}');
    for (const k of keys) {
      if (!DUTY_KEYS.includes(k)) { errs.push(path + ' に使えないキー「' + k + '」があります（使えるのは ' + DUTY_KEYS.join(', ') + '）'); continue; }
      const v = sel[k];
      if (k === 'all') { if (v !== true) errs.push(path + '.all は true のみ'); }
      else if (k === 'weekdays') { if (!intArr(v, 0, 6)) errs.push(path + '.weekdays は 0(日)〜6(土) の整数の配列'); }
      else if (k === 'months') { if (!intArr(v, 1, 12)) errs.push(path + '.months は 1〜12 の整数の配列'); }
      else if (k === 'dates') { if (!strArr(v) || !v.every(U.isValidDate)) errs.push(path + '.dates は "YYYY-MM-DD" の配列'); }
      else if (k === 'time') { if (!['morning', 'afternoon', 'evening'].includes(v)) errs.push(path + '.time は morning / afternoon / evening のどれか'); }
      else if (k === 'types') {
        if (!strArr(v)) errs.push(path + '.types は当番の種類idの配列');
        else if (project) { const ids = new Set((project.dutyTypes || []).map((t) => t.id)); for (const t of v) if (!ids.has(t)) errs.push(path + '.types: 当番の種類「' + t + '」がありません（' + [...ids].join('、') + '）'); }
      }
    }
  }

  /** ルール1件を検査する。errors が空なら使える。 */
  function validateRule(r, project) {
    const errs = [], warns = [];
    if (!isObj(r)) return { errors: ['ルールはオブジェクトにしてください'], warnings: [] };
    const spec = RULE_TYPES[r.type];
    if (!spec) return { errors: ['type「' + r.type + '」は使えません（' + Object.keys(RULE_TYPES).join(', ') + '）'], warnings: [] };
    for (const k of Object.keys(r)) if (!COMMON.includes(k) && !spec.fields.includes(k) && !(r.type === 'max_count' && k === 'per') && !(r.type === 'pair' && k === 'scope')) errs.push(r.type + ' に使えないキー「' + k + '」があります');
    if (typeof r.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(r.id)) errs.push('id は英小文字・数字・ハイフン（48字まで）にしてください');
    if (typeof r.text !== 'string' || r.text.trim() === '') errs.push('text に元の日本語の文を入れてください');
    else if (TEXT_WARN.test(r.text)) warns.push('text に「' + r.text.match(TEXT_WARN)[0] + '」が含まれています。家庭の事情や、確かめていない法律の話は、当番表の説明に出ることがあるので text から外してください（ルールの中身は変わりません）');
    const level = r.level === undefined ? spec.levels[0] : r.level;
    if (!spec.levels.includes(level)) errs.push(r.type + ' の level は ' + spec.levels.join(' / ') + ' のどれか');
    if (r.weight !== undefined && (typeof r.weight !== 'number' || !(r.weight > 0) || r.weight > 100)) errs.push('weight は 0より大きく100以下の数');
    if (r.weight !== undefined && level === 'hard') warns.push('hard のルールでは weight は使われません');
    for (const f of spec.fields) if (r[f] === undefined && !(r.type === 'max_count' && f === 'per')) errs.push(r.type + ' には「' + f + '」が必要です');
    if (r.who !== undefined) checkWho(r.who, 'who', errs, warns, project);
    if (r.duty !== undefined) checkDuty(r.duty, 'duty', errs, warns, project);
    switch (r.type) {
      case 'require_skill': if (!strArr(r.skills)) errs.push('skills は文字列の配列'); break;
      case 'max_count':
        if (!Number.isInteger(r.max) || r.max < 0 || r.max > 366) errs.push('max は 0〜366 の整数');
        if (r.per !== undefined && !['year', 'month'].includes(r.per)) errs.push('per は year（期間全体）か month');
        break;
      case 'min_gap_days': if (!Number.isInteger(r.days) || r.days < 0 || r.days > 180) errs.push('days は 0〜180 の整数'); break;
      case 'pair':
        if (!strArr(r.families) || r.families.length !== 2) errs.push('families は2家庭の配列');
        else {
          if (r.families[0] === r.families[1]) errs.push('families に同じ家庭が2回入っています');
          if (project) for (const ref of r.families) { const res = resolveFamily(ref, project); if (res.error) errs.push('families: ' + res.error); }
        }
        if (!['apart', 'together'].includes(r.mode)) errs.push('mode は apart（同じ日にしない）か together（なるべく同じ当番）');
        if (r.mode === 'together' && level === 'hard') errs.push('together は soft のみです（必ず一緒にすると組めなくなることが多いため）');
        if (r.scope !== undefined && r.scope !== 'day') errs.push('scope は day のみ');
        break;
      case 'load_factor': if (typeof r.factor !== 'number' || r.factor < 0 || r.factor > 3) errs.push('factor は 0〜3 の数（0.5なら半分、0なら免除）'); break;
      case 'sibling_mode': if (!['family', 'per_child'].includes(r.mode)) errs.push('mode は family（1家庭で1人分）か per_child（子どもの人数分）'); break;
    }
    return { errors: errs, warnings: warns };
  }

  /** ルール一覧を検査する。project を渡すと名簿・当番の種類との突き合わせもする。 */
  function validateRules(rules, project) {
    const out = { ok: true, errors: [], warnings: [] };
    if (!Array.isArray(rules)) return { ok: false, errors: [{ index: -1, id: null, message: 'rules は配列にしてください' }], warnings: [] };
    const seen = new Set();
    rules.forEach((r, i) => {
      const res = validateRule(r, project);
      if (r && r.id) { if (seen.has(r.id)) res.errors.push('id「' + r.id + '」が重複しています'); seen.add(r.id); }
      res.errors.forEach((m) => out.errors.push({ index: i, id: r && r.id, message: m }));
      res.warnings.forEach((m) => out.warnings.push({ index: i, id: r && r.id, message: m }));
    });
    out.ok = out.errors.length === 0;
    return out;
  }

  // ---- 判定 ----
  function childGrades(fam) { return (fam.children || []).map((c) => c.grade); }

  function matchWho(sel, fam, project) {
    if (!sel) return true;
    for (const k of Object.keys(sel)) {
      const v = sel[k];
      if (k === 'all') continue;
      if (k === 'families') { if (!v.some((ref) => { const r = resolveFamily(ref, project); return r.family && r.family.id === fam.id; })) return false; }
      else if (k === 'grades') { const g = childGrades(fam); if (!v.some((x) => g.includes(x))) return false; }
      else if (k === 'bands') {
        const bands = bandsOf(project); const g = childGrades(fam);
        if (!v.some((b) => (bands[b] || []).some((x) => g.includes(x)))) return false;
      }
      else if (k === 'tags') { if (!v.some((t) => (fam.tags || []).includes(t))) return false; }
      else if (k === 'skills') { if (!v.some((t) => (fam.skills || []).includes(t))) return false; }
      else if (k === 'exempt') { if (!(fam.exempt && v.includes(fam.exempt.category))) return false; }
      else if (k === 'not') { if (matchWho(v, fam, project)) return false; }
    }
    return true;
  }

  function timeBand(hhmm) {
    if (!hhmm) return null;
    const h = +hhmm.slice(0, 2);
    return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  }

  function matchDuty(sel, duty) {
    if (!sel) return true;
    for (const k of Object.keys(sel)) {
      const v = sel[k];
      if (k === 'all') continue;
      if (k === 'types' && !v.includes(duty.type)) return false;
      if (k === 'weekdays' && !v.includes(U.weekday(duty.date))) return false;
      if (k === 'months' && !v.includes(U.month(duty.date))) return false;
      if (k === 'dates' && !v.includes(duty.date)) return false;
      if (k === 'time' && timeBand(duty.start) !== v) return false;
    }
    return true;
  }

  T.rules = { RULE_TYPES, WHO_KEYS, DUTY_KEYS, EXEMPT_CATEGORIES, validateRule, validateRules, matchWho, matchDuty, resolveFamily, timeBand };
})(globalThis.Toban = globalThis.Toban || {});
