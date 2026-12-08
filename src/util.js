/* toban — util.js : 日付・乱数などの小道具（外部依存なし） */
(function (T) {
  'use strict';

  const DAY = 86400000;

  /** "YYYY-MM-DD" → 1970-01-01 からの通し日数（UTC基準なのでタイムゾーンに左右されない） */
  function dayNum(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) throw new Error('日付の形式が正しくありません: ' + iso + '（例 2027-04-08）');
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    const d = new Date(t);
    if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw new Error('存在しない日付です: ' + iso);
    return Math.round(t / DAY);
  }
  function isoOf(n) {
    const d = new Date(n * DAY);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  /** 0=日 1=月 … 6=土 */
  function weekday(iso) { return new Date(dayNum(iso) * DAY).getUTCDay(); }
  function month(iso) { return +iso.slice(5, 7); }
  function isValidDate(iso) { try { dayNum(iso); return true; } catch (e) { return false; } }
  function isValidTime(s) { return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }

  const WD = ['日', '月', '火', '水', '木', '金', '土'];
  function fmtDate(iso) { return +iso.slice(5, 7) + '/' + +iso.slice(8, 10) + '(' + WD[weekday(iso)] + ')'; }

  /** 再現できる乱数（mulberry32） */
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    const f = function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.int = (n) => Math.floor(f() * n);
    f.pick = (arr) => arr[Math.floor(f() * arr.length)];
    return f;
  }

  function round(x, d) { const p = Math.pow(10, d === undefined ? 2 : d); return Math.round(x * p) / p; }

  T.util = { DAY, dayNum, isoOf, weekday, month, isValidDate, isValidTime, fmtDate, WD, rng, round };
})(globalThis.Toban = globalThis.Toban || {});
