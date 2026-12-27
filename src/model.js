/* toban — model.js : プロジェクトJSONの検査と、ソルバー用の内部モデルへの変換 */
(function (T) {
  'use strict';
  const U = T.util, R = T.rules;

  const DEFAULT_SETTINGS = {
    siblingMode: 'family',        // きょうだいは1家庭で1人分
    minGapDays: 7,                // 同じ家庭の当番の間を最低何日あけるか（hard）
    softGapDays: 28,              // これより近いと「詰まっている」として少し避ける（soft）
    gapWeight: 6,                 // 詰まりを避ける強さ
    historyWeight: 0.5,           // 前年度の負担をどれだけ引き継ぐか（0〜1）
    newFamilyHistory: 'mean',     // 前年度の記録がない家庭: mean（平均とみなす）/ zero
    gradeBands: { '低学年': [1, 2], '中学年': [3, 4], '高学年': [5, 6] },
    exemptFactors: { '乳幼児': 0.5, '介護': 0.5, 'ひとり親': 1, '本人の事情': 0.5, 'その他': 1 },
    volunteerBonus: 2             // 本人が「やってもいい」と手を挙げた当番に入れやすくする強さ
  };

  function settingsOf(project) {
    const s = Object.assign({}, DEFAULT_SETTINGS, project.settings || {});
    s.gradeBands = Object.assign({}, DEFAULT_SETTINGS.gradeBands, (project.settings || {}).gradeBands || {});
    s.exemptFactors = Object.assign({}, DEFAULT_SETTINGS.exemptFactors, (project.settings || {}).exemptFactors || {});
    return s;
  }

  /** プロジェクト全体の検査。errors が空なら当番表を作れる。 */
  function validateProject(p) {
    const errs = [], warns = [];
    if (!p || typeof p !== 'object') return { ok: false, errors: ['データが空です'], warnings: [] };
    const fams = p.families || [], types = p.dutyTypes || [], duties = p.duties || [];
    if (!Array.isArray(fams) || fams.length === 0) errs.push('家庭が1件もありません');
    if (!Array.isArray(types) || types.length === 0) errs.push('当番の種類が1件もありません');
    if (!Array.isArray(duties) || duties.length === 0) errs.push('当番の日程が1件もありません');
    const fid = new Set();
    fams.forEach((f, i) => {
      const w = '家庭' + (i + 1) + (f && f.name ? '（' + f.name + '）' : '');
      if (!f || typeof f.id !== 'string' || !f.id) { errs.push(w + ': id がありません'); return; }
      if (fid.has(f.id)) errs.push(w + ': id「' + f.id + '」が重複しています'); fid.add(f.id);
      if (typeof f.name !== 'string' || !f.name.trim()) errs.push(w + ': 名前（名簿上の呼び名）がありません');
      (f.children || []).forEach((c) => { if (!Number.isInteger(c.grade) || c.grade < 1 || c.grade > 9) errs.push(w + ': 子どもの学年は1〜9の整数'); });
      (f.ngWeekdays || []).forEach((d) => { if (!Number.isInteger(d) || d < 0 || d > 6) errs.push(w + ': NG曜日は0(日)〜6(土)'); });
      (f.ngDates || []).forEach((d) => { if (!U.isValidDate(d)) errs.push(w + ': NG日「' + d + '」が日付ではありません'); });
      if (f.exempt) {
        if (!R.EXEMPT_CATEGORIES.includes(f.exempt.category)) errs.push(w + ': 免除・軽減の区分「' + f.exempt.category + '」はありません');
        if (f.exempt.factor !== undefined && !(typeof f.exempt.factor === 'number' && f.exempt.factor >= 0 && f.exempt.factor <= 1)) errs.push(w + ': 軽減の係数は0〜1');
        ['from', 'to'].forEach((k) => { if (f.exempt[k] && !U.isValidDate(f.exempt[k])) errs.push(w + ': 免除期間の日付が正しくありません'); });
      }
      if (f.history !== undefined && f.history !== null && !(typeof f.history === 'number' && f.history >= 0)) errs.push(w + ': 前年度の負担は0以上の数');
    });
    const tid = new Set();
    types.forEach((t, i) => {
      const w = '当番の種類' + (i + 1) + (t && t.name ? '（' + t.name + '）' : '');
      if (!t || typeof t.id !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(t.id)) { errs.push(w + ': id は英小文字・数字'); return; }
      if (tid.has(t.id)) errs.push(w + ': id「' + t.id + '」が重複'); tid.add(t.id);
      if (!(typeof t.burden === 'number' && t.burden > 0 && t.burden <= 20)) errs.push(w + ': 負担（burden）は0より大きく20以下');
      if (!(Number.isInteger(t.slots) && t.slots >= 1 && t.slots <= 50)) errs.push(w + ': 人数（slots）は1〜50');
      ['start', 'end'].forEach((k) => { if (t[k] && !U.isValidTime(t[k])) errs.push(w + ': 時刻は HH:MM'); });
    });
    const did = new Set();
    const typesById = new Map(types.filter(Boolean).map((t) => [t.id, t]));
    duties.forEach((d, i) => {
      const w = '当番' + (i + 1) + (d && d.date ? '（' + d.date + '）' : '');
      if (!d || !tid.has(d.type)) errs.push(w + ': 当番の種類「' + (d && d.type) + '」がありません');
      if (!d || !U.isValidDate(d.date)) errs.push(w + ': 日付が正しくありません');
      if (d && d.id) { if (did.has(d.id)) errs.push(w + ': id 重複'); did.add(d.id); }
      if (d && d.slots !== undefined && !(Number.isInteger(d.slots) && d.slots >= 1 && d.slots <= 50)) errs.push(w + ': 人数は1〜50');
      if (d && typesById.has(d.type)) {
        const type = typesById.get(d.type);
        const start = d.start || type.start, end = d.end || type.end;
        if ((d.start && !U.isValidTime(d.start)) || (d.end && !U.isValidTime(d.end))) errs.push(w + ': 時刻は HH:MM');
        if (end && !start) errs.push(w + ': 終了時刻を入れる場合は開始時刻も必要です');
        if (U.isValidTime(start) && U.isValidTime(end) && end <= start) errs.push(w + ': 終了時刻は同日の開始時刻より後にしてください');
      }
    });
    const s = settingsOf(p);
    if (!['family', 'per_child'].includes(s.siblingMode)) errs.push('設定 siblingMode は family か per_child');
    if (!(Number.isInteger(s.minGapDays) && s.minGapDays >= 0)) errs.push('設定 minGapDays は0以上の整数');
    if (!(s.historyWeight >= 0 && s.historyWeight <= 1)) errs.push('設定 historyWeight は0〜1');
    const rv = R.validateRules(p.rules || [], p);
    rv.errors.forEach((e) => errs.push('ルール' + (e.index + 1) + (e.id ? '（' + e.id + '）' : '') + ': ' + e.message));
    rv.warnings.forEach((e) => warns.push('ルール' + (e.index + 1) + (e.id ? '（' + e.id + '）' : '') + ': ' + e.message));
    return { ok: errs.length === 0, errors: errs, warnings: warns };
  }

  /** ソルバー用の内部モデルを作る（検査済みのプロジェクトが前提） */
  function prepare(project) {
    const v = validateProject(project);
    if (!v.ok) { const e = new Error('入力に誤りがあります:\n' + v.errors.join('\n')); e.errors = v.errors; throw e; }
    const s = settingsOf(project);
    const rules = project.rules || [];
    for (const r of rules) {
      if (r.type === 'sibling_mode') s.siblingMode = r.mode;
      if (r.type === 'min_gap_days' && (r.level || 'hard') === 'hard') s.minGapDays = r.days;
      if (r.type === 'min_gap_days' && r.level === 'soft') s.softGapDays = r.days;
    }
    const typeById = {}; project.dutyTypes.forEach((t) => { typeById[t.id] = t; });
    const duties = project.duties.map((d, i) => {
      const t = typeById[d.type];
      return {
        id: d.id || ('d' + String(i + 1).padStart(4, '0')), idx: i, type: d.type, typeName: t.name, date: d.date, day: U.dayNum(d.date),
        burden: d.burden !== undefined ? d.burden : t.burden, slots: d.slots !== undefined ? d.slots : t.slots,
        start: d.start || t.start || '', end: d.end || t.end || '', place: d.place || t.place || '', note: d.note || '',
        skills: (t.skills || []).slice()
      };
    }).sort((a, b) => a.day - b.day || a.type.localeCompare(b.type));
    duties.forEach((d, i) => { d.idx = i; });
    for (const r of rules) if (r.type === 'require_skill') duties.forEach((d) => { if (R.matchDuty(r.duty, d)) r.skills.forEach((k) => { if (!d.skills.includes(k)) d.skills.push(k); }); });

    const F = project.families.length, D = duties.length;
    const totalBurden = duties.reduce((a, d) => a + d.burden * d.slots, 0);
    const elig = new Uint8Array(F * D);
    const pref = new Float64Array(F * D);
    const fams = project.families.map((f, i) => {
      const fam = { id: f.id, name: f.name, idx: i, src: f, notes: [], blocked: {}, weight: 1 };
      fam.base = s.siblingMode === 'per_child' ? Math.max(1, (f.children || []).length) : 1;
      if (s.siblingMode === 'per_child' && (f.children || []).length > 1) fam.notes.push('きょうだい' + f.children.length + '人分として数える設定');
      if (s.siblingMode === 'family' && (f.children || []).length > 1) fam.notes.push('きょうだい' + f.children.length + '人でも1家庭分として数える設定');
      let factor = 1;
      if (f.exempt && !f.exempt.from && !f.exempt.to) {
        factor = f.exempt.factor !== undefined ? f.exempt.factor : s.exemptFactors[f.exempt.category];
        if (factor === undefined) factor = 1;
        if (factor < 1) fam.notes.push(factor === 0 ? '「' + f.exempt.category + '」で免除' : '「' + f.exempt.category + '」で負担を' + U.round(factor * 100, 0) + '%に軽減');
      }
      for (const r of rules) if (r.type === 'load_factor' && R.matchWho(r.who, f, project)) { factor *= r.factor; fam.notes.push('ルール「' + r.text + '」で持ち分×' + r.factor); }
      fam.factor = factor;
      return fam;
    });

    const famRule = (r, f) => R.matchWho(r.who, f.src, project);
    for (const fam of fams) {
      const f = fam.src, ngW = new Set(f.ngWeekdays || []), ngD = new Set(f.ngDates || []);
      const ex = f.exempt && (f.exempt.from || f.exempt.to) ? { from: f.exempt.from ? U.dayNum(f.exempt.from) : -1e9, to: f.exempt.to ? U.dayNum(f.exempt.to) : 1e9, cat: f.exempt.category } : null;
      let outsideBurden = 0;
      for (const d of duties) {
        const k = fam.idx * D + d.idx;
        let why = null;
        if (fam.factor === 0) why = '免除';
        else if (ex && d.day >= ex.from && d.day <= ex.to) why = '免除期間（' + ex.cat + '）';
        else if (ngW.has(U.weekday(d.date))) why = U.WD[U.weekday(d.date)] + '曜NG';
        else if (ngD.has(d.date)) why = 'NG日';
        else if (d.skills.some((sk) => !(f.skills || []).includes(sk))) why = d.skills.join('・') + 'が必要';
        else for (const r of rules) if (r.type === 'avoid' && (r.level || 'hard') === 'hard' && famRule(r, fam) && R.matchDuty(r.duty, d)) { why = 'ルール「' + r.text + '」'; break; }
        if (!why || why.indexOf('免除期間') !== 0) outsideBurden += d.burden * d.slots;
        if (why) { fam.blocked[why] = (fam.blocked[why] || 0) + 1; (fam.reason = fam.reason || {})[d.idx] = why; continue; }
        elig[k] = 1;
        let p = 0;
        for (const r of rules) {
          if (r.type === 'prefer' && famRule(r, fam) && R.matchDuty(r.duty, d)) p -= (r.weight || 1);
          if (r.type === 'avoid' && r.level === 'soft' && famRule(r, fam) && R.matchDuty(r.duty, d)) p += (r.weight || 1);
        }
        if ((f.volunteer || []).includes(d.type)) p -= s.volunteerBonus;
        pref[k] = p;
      }
      if (ex && fam.factor > 0) {
        const share = totalBurden > 0 ? outsideBurden / totalBurden : 1;
        fam.factor *= share;
        fam.notes.push('免除期間（' + ex.cat + '）があるため、持ち分を期間外の割合 ' + U.round(share * 100, 0) + '% に調整');
      }
      fam.weight = fam.base * fam.factor;
      fam.eligibleCount = 0; for (let d = 0; d < D; d++) fam.eligibleCount += elig[fam.idx * D + d];
    }

    // 前年度の負担
    const known = fams.filter((f) => typeof f.src.history === 'number');
    const meanHist = known.length ? known.reduce((a, f) => a + f.src.history, 0) / known.length : 0;
    for (const fam of fams) {
      if (typeof fam.src.history === 'number') fam.hist = fam.src.history;
      else { fam.hist = s.newFamilyHistory === 'mean' ? meanHist : 0; fam.histImputed = true; }
      fam.histW = s.historyWeight * fam.hist * (fam.weight > 0 ? 1 : 0);
    }

    const maxRules = [], pairs = [];
    for (const r of rules) {
      if (r.type === 'max_count') {
        const fs = fams.filter((f) => famRule(r, f)).map((f) => f.idx);
        const ds = new Uint8Array(D); duties.forEach((d) => { if (R.matchDuty(r.duty, d)) ds[d.idx] = 1; });
        maxRules.push({ rule: r, fams: new Set(fs), duties: ds, max: r.max, per: r.per || 'year', hard: (r.level || 'hard') === 'hard', weight: r.weight || 1 });
      }
      if (r.type === 'pair') {
        const a = R.resolveFamily(r.families[0], project).family, b = R.resolveFamily(r.families[1], project).family;
        pairs.push({ rule: r, a: project.families.indexOf(a), b: project.families.indexOf(b), mode: r.mode, hard: (r.level || 'hard') === 'hard' && r.mode === 'apart', weight: r.weight || 1 });
      }
    }
    const slots = []; duties.forEach((d) => { for (let k = 0; k < d.slots; k++) slots.push({ d: d.idx, k }); });
    return { project, settings: s, fams, duties, slots, elig, pref, maxRules, pairs, F, D, warnings: v.warnings, totalBurden };
  }

  T.model = { DEFAULT_SETTINGS, settingsOf, validateProject, prepare };
})(globalThis.Toban = globalThis.Toban || {});
