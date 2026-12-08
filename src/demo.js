/* toban — demo.js : 当番日程の一括作成と、架空の学校のデモデータ（実在の人物・学校とは無関係） */
(function (T) {
  'use strict';
  const U = T.util;

  /** 期間・曜日・除外日から当番の日程を作る。
   * opts: { type, from, to, weekdays:[1..5], exclude:[ "YYYY-MM-DD" | ["from","to"] ], nthWeekday: {weekday, n} } */
  function generateDuties(opts) {
    const a = U.dayNum(opts.from), b = U.dayNum(opts.to), out = [];
    const ex = new Set(); const ranges = [];
    (opts.exclude || []).forEach((e) => { if (Array.isArray(e)) ranges.push([U.dayNum(e[0]), U.dayNum(e[1])]); else ex.add(e); });
    for (let n = a; n <= b; n++) {
      const iso = U.isoOf(n), wd = U.weekday(iso);
      if (ex.has(iso) || ranges.some((r) => n >= r[0] && n <= r[1])) continue;
      if (opts.nthWeekday) {
        const dom = +iso.slice(8, 10);
        if (wd !== opts.nthWeekday.weekday || Math.ceil(dom / 7) !== opts.nthWeekday.n) continue;
        if (opts.months && !opts.months.includes(U.month(iso))) continue;
      } else if (opts.weekdays && !opts.weekdays.includes(wd)) continue;
      const d = { type: opts.type, date: iso };
      if (opts.slots) d.slots = opts.slots;
      out.push(d);
    }
    return out;
  }

  // 国民の祝日（内閣府「国民の祝日」CSV、2027年分）。2028年1〜2月は祝日法の規定どおりの日付。
  const HOLIDAYS = ['2027-04-29', '2027-05-03', '2027-05-04', '2027-05-05', '2027-07-19', '2027-08-11', '2027-09-20', '2027-09-23', '2027-10-11', '2027-11-03', '2027-11-23',
    '2028-01-01', '2028-01-10', '2028-02-11', '2028-02-23'];

  const SURNAMES = ['青木', '石田', '上野', '江口', '大野', '加藤', '北村', '久保', '小林', '斉藤', '坂本', '佐々木', '島田', '杉山', '高木', '田村', '千葉', '土屋', '中川', '西田',
    '野村', '橋本', '浜田', '平野', '福田', '藤井', '本田', '前田', '松尾', '丸山', '三浦', '宮本', '村上', '森田', '安田', '山口', '横山', '吉川', '和田', '荒木',
    '今井', '内田', '遠藤', '岡本', '片山', '川口', '菊地', '工藤', '近藤', '酒井', '柴田', '菅原', '関口', '武田', '谷口', '堤', '永井', '原田', '樋口', '水野'];

  /** 架空の「ひかりが丘小学校PTA・子ども会」2027年度（60家庭） */
  function demoProject(seed) {
    const r = U.rng(seed === undefined ? 2027 : seed);
    const families = SURNAMES.map((name, i) => {
      const nKids = i < 4 ? 3 : i < 18 ? 2 : 1;
      const grades = new Set(); while (grades.size < nKids) grades.add(1 + r.int(6));
      const f = { id: 'F' + String(i + 1).padStart(2, '0'), name, children: [...grades].sort().map((g) => ({ grade: g, cls: String(1 + r.int(2)) })), tags: [], skills: [], ngWeekdays: [], ngDates: [], volunteer: [] };
      return f;
    });
    // 並びをばらす（3人きょうだいが先頭に固まらないように）
    for (let i = families.length - 1; i > 0; i--) { const j = r.int(i + 1); [families[i], families[j]] = [families[j], families[i]]; }
    families.forEach((f, i) => { f.id = 'F' + String(i + 1).padStart(2, '0'); });
    families.forEach((f, i) => {
      if (i % 10 === 3) f.tags.push('役員');
      if (r() < 0.45) f.skills.push('運転可');
      const w = r();
      if (w < 0.25) f.ngWeekdays = [1 + r.int(5)];
      else if (w < 0.35) { const a = 1 + r.int(5); let b = 1 + r.int(5); if (b === a) b = a === 5 ? 1 : a + 1; f.ngWeekdays = [a, b].sort(); }
      else if (w < 0.40) f.ngWeekdays = [1, 2, 3, 4]; // 平日は金曜だけ入れる
      const nNg = r.int(5);
      for (let k = 0; k < nNg; k++) { const d = U.isoOf(U.dayNum('2027-04-08') + r.int(340)); if (!f.ngDates.includes(d)) f.ngDates.push(d); }
      f.ngDates.sort();
      const onlyFirst = f.children.every((c) => c.grade === 1);
      if (!onlyFirst) f.history = U.round(4 + r() * 9, 1); // 1年生だけの家庭は前年度の記録なし
    });
    // 事情のある家庭（区分のみ記録し、詳しい事情は書かない）
    families[5].exempt = { category: '乳幼児' };
    families[17].exempt = { category: '乳幼児' };
    families[29].exempt = { category: '介護', from: '2027-09-01', to: '2027-12-31' };
    families[41].exempt = { category: '本人の事情', factor: 0 };
    families[11].exempt = { category: 'ひとり親' };
    families[47].exempt = { category: 'ひとり親' };
    [2, 9, 14, 22, 33, 38, 50, 56].forEach((i, k) => families[i].volunteer.push(k % 3 === 2 ? 'bazaar' : 'hata'));

    const dutyTypes = [
      { id: 'hata', name: '旗当番', burden: 1, slots: 2, start: '07:40', end: '08:10', place: '正門前の交差点' },
      { id: 'shigen', name: '資源回収', burden: 1.5, slots: 3, start: '09:00', end: '11:00', place: '体育館裏' },
      { id: 'undokai', name: '運動会の係', burden: 3, slots: 6, start: '08:00', end: '12:30', place: '校庭' },
      { id: 'natsumatsuri', name: '子ども会 夏祭り', burden: 2, slots: 8, start: '17:00', end: '20:00', place: '公民館' },
      { id: 'bazaar', name: 'バザー', burden: 3, slots: 8, start: '09:00', end: '14:00', place: '体育館' },
      { id: 'kuruma', name: 'スポ少 遠征の車出し', burden: 2, slots: 3, start: '07:30', end: '16:00', place: '学校集合', skills: ['運転可'] },
      { id: 'sotsugyo', name: '卒業式の受付', burden: 1, slots: 4, start: '09:00', end: '10:00', place: '昇降口' }
    ];
    const breaks = [['2027-07-21', '2027-08-31'], ['2027-12-25', '2028-01-07']];
    let duties = [];
    duties = duties.concat(generateDuties({ type: 'hata', from: '2027-04-08', to: '2028-03-17', weekdays: [1, 2, 3, 4, 5], exclude: HOLIDAYS.concat(breaks) }));
    duties = duties.concat(generateDuties({ type: 'shigen', from: '2027-04-01', to: '2028-03-31', nthWeekday: { weekday: 6, n: 2 }, months: [4, 5, 6, 7, 9, 10, 11, 12, 1, 2, 3] }));
    duties.push({ type: 'undokai', date: '2027-05-29' }, { type: 'natsumatsuri', date: '2027-07-24' }, { type: 'bazaar', date: '2027-11-13' }, { type: 'sotsugyo', date: '2028-03-17' });
    ['2027-05-16', '2027-06-20', '2027-09-26', '2027-10-24', '2027-11-28', '2028-02-20'].forEach((d) => duties.push({ type: 'kuruma', date: d }));
    duties.forEach((d, i) => { d.id = 'd' + String(i + 1).padStart(4, '0'); });

    const a = families[7].name, b = families[8].name;
    const rules = [
      { id: 'low-grade-hata', type: 'prefer', who: { bands: ['低学年'] }, duty: { types: ['hata'], weekdays: [1, 2, 3, 4, 5], time: 'morning' }, level: 'soft', weight: 1, text: '低学年の親は平日朝の旗当番を優先' },
      { id: 'first-grade-april', type: 'avoid', who: { grades: [1] }, duty: { types: ['hata'], months: [4] }, level: 'hard', text: '1年生の親は4月の旗当番なし' },
      { id: 'officers-undokai', type: 'avoid', who: { tags: ['役員'] }, duty: { types: ['undokai'] }, level: 'hard', text: '役員は運動会の係を免除（本部の仕事があるため）' },
      { id: 'one-big-event', type: 'max_count', who: { all: true }, duty: { types: ['natsumatsuri', 'bazaar', 'undokai'] }, max: 1, per: 'year', level: 'soft', weight: 3, text: '夏祭り・バザー・運動会は、なるべく1家庭1つまで' },
      { id: 'pair-apart', type: 'pair', families: [a, b], mode: 'apart', level: 'hard', text: a + 'さんと' + b + 'さんは同じ日にしない（下の子を預け合っているため）' },
      { id: 'gap-7', type: 'min_gap_days', days: 7, level: 'hard', text: '同じ家庭は1週間以上あける' }
    ];
    return {
      format: 'toban/1', name: 'ひかりが丘小学校PTA・子ども会 2027年度（架空のデモ）',
      settings: { siblingMode: 'family', minGapDays: 7, softGapDays: 28, historyWeight: 0.5, newFamilyHistory: 'mean' },
      families, dutyTypes, duties, rules
    };
  }

  T.demo = { generateDuties, demoProject, HOLIDAYS };
})(globalThis.Toban = globalThis.Toban || {});
