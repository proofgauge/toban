/* toban — holidays.js : 祝日データ（内閣府 syukujitsu.csv）の読み込み・保存・使い分け
 *
 * 優先順位: 利用者が取り込んだデータ（cache）と同梱データ（bundled）を年ごとに合成し、同じ年があれば新しい方（cache）を使う。
 * どちらにも無い年は「データなし」として警告する（推測で祝日を作らない）。
 * ネットワークには一切つながない（ブラウザからは CORS のため内閣府のCSVを直接取得できない。docs/holidays.md 参照）。 */
(function (T) {
  'use strict';
  const U = T.util;
  const SOURCE_URL = 'https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv';
  const LS_HOL = 'toban.holidays.v1';

  /** CSVのバイト列（Shift_JIS）または文字列 → {rows:[[ISO日付,名称]], maxYear, minYear}。形式が違えば例外 */
  function parseCSV(input) {
    let text;
    if (typeof input === 'string') text = input;
    else {
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(input); }
      catch (e) { text = new TextDecoder('shift_jis').decode(input); }
    }
    text = text.replace(/^\uFEFF/, '');
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length || !/国民の祝日/.test(lines[0])) throw new Error('内閣府の祝日CSV（syukujitsu.csv）ではないようです。1行目に「国民の祝日」が必要です');
    const rows = [];
    for (const l of lines.slice(1)) {
      const m = /^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})\s*,\s*(.+)$/.exec(l);
      if (!m) continue;
      const iso = m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
      if (!U.isValidDate(iso)) throw new Error('日付が正しくありません: ' + l);
      rows.push([iso, m[4].replace(/^"|"$/g, '').trim()]);
    }
    if (rows.length < 20) throw new Error('祝日が ' + rows.length + ' 件しか読めませんでした。ファイルが違うかもしれません');
    rows.sort((a, b) => a[0].localeCompare(b[0]));
    return { rows, minYear: +rows[0][0].slice(0, 4), maxYear: +rows[rows.length - 1][0].slice(0, 4) };
  }

  function localDate(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function bundled() { return T.holidaysData || { rows: [], maxYear: 0, fetchedAt: '', source: SOURCE_URL }; }
  function readCache() {
    try { const s = localStorage.getItem(LS_HOL); if (!s) return null; const c = JSON.parse(s); return c && Array.isArray(c.rows) ? c : null; } catch (e) { return null; }
  }
  function saveCache(parsed, now) {
    const c = { source: SOURCE_URL, fetchedAt: localDate(now || new Date()), maxYear: parsed.maxYear, rows: parsed.rows };
    try { localStorage.setItem(LS_HOL, JSON.stringify(c)); } catch (e) { /* 保存できない環境 */ }
    return c;
  }
  function clearCache() { try { localStorage.removeItem(LS_HOL); } catch (e) { /* */ } }

  /** 同梱 + 取り込み済みを合成する。cache の年は cache が優先。 */
  function merged(cache, bund) {
    bund = bund || bundled();
    const byYear = {};
    const add = (rows, origin) => { const ys = new Set(rows.map((r) => r[0].slice(0, 4))); ys.forEach((y) => { byYear[y] = { origin, rows: rows.filter((r) => r[0].startsWith(y)) }; }); };
    add(bund.rows, 'bundled');
    if (cache) add(cache.rows, 'cache');
    const years = Object.keys(byYear).map(Number).sort((a, b) => a - b);
    const map = {}; const origin = {};
    years.forEach((y) => { byYear[y].rows.forEach((r) => { map[r[0]] = r[1]; }); origin[y] = byYear[y].origin; });
    return { map, years, originByYear: origin, maxYear: years.length ? years[years.length - 1] : 0, minYear: years.length ? years[0] : 0, bundled: bund, cache };
  }
  function current() { return merged(readCache()); }

  /** from〜to（ISO）の祝日の一覧と、データのない年。{dates:[ISO], missingYears:[年]} */
  function between(data, from, to) {
    const y0 = +from.slice(0, 4), y1 = +to.slice(0, 4), missing = [];
    for (let y = y0; y <= y1; y++) if (!data.originByYear[y]) missing.push(y);
    const dates = Object.keys(data.map).filter((d) => d >= from && d <= to).sort();
    return { dates, missingYears: missing };
  }

  function describe(data) {
    const b = data.bundled, c = data.cache;
    return {
      bundled: '同梱データ: 内閣府CSV（取得日 ' + (b.fetchedAt || '不明') + '、' + (b.maxYear || '?') + '年分まで）',
      cache: c ? '取り込み済み: 内閣府CSV（取り込み日 ' + c.fetchedAt + '、' + c.maxYear + '年分まで）' : '取り込み済みのデータはありません',
      usedMaxYear: data.maxYear
    };
  }

  T.holidays = { SOURCE_URL, LS_HOL, parseCSV, bundled, readCache, saveCache, clearCache, merged, current, between, describe };
})(globalThis.Toban = globalThis.Toban || {});
