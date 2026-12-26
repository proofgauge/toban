/* toban — export.js : CSV / Excel(xlsx) / iCal / ZIP の書き出しと、家庭CSVの読み込み（外部ライブラリなし） */
(function (T) {
  'use strict';
  const U = T.util;

  // ---------- CSV ----------
  function csvCell(v) { const s = v === null || v === undefined ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function toCSV(rows) { return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'; }
  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, '');
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim() !== ''));
  }

  function familyAt(result, idx) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= result.model.fams.length) {
      throw new RangeError('配布先の家庭を選び直してください');
    }
    return result.model.fams[idx];
  }

  /** 印刷・配布用の行。個別配布では同じ当番の別の家庭も、未定の枠も含めない。 */
  function scheduleRows(result, famIdx = null) {
    if (famIdx !== null) familyAt(result, famIdx);
    const m = result.model, by = m.duties.map(() => []);
    result.slotFam.forEach((f, s) => {
      if (famIdx === null || f === famIdx) by[m.slots[s].d].push(f >= 0 ? m.fams[f].name : '（未定）');
    });
    return m.duties.filter((d) => by[d.idx].length).map((d) => ({ duty: d, names: by[d.idx] }));
  }

  // 列を明示して、メモ・ルール・軽減理由が配布用ファイルに混ざらないようにする。
  function scheduleSheet(result, famIdx = null) {
    const head = ['日付', '曜日', '当番', '開始', '終了', '場所'];
    const widths = [14, 6, 24, 9, 9, 24];
    if (famIdx === null) { head.push('人数'); widths.push(7); }
    head.push('担当'); widths.push(40);
    const rows = [head];
    for (const { duty: d, names } of scheduleRows(result, famIdx)) {
      const row = [d.date, U.WD[U.weekday(d.date)], d.typeName, d.start, d.end, d.place];
      if (famIdx === null) row.push(d.slots);
      row.push(names.join('・'));
      rows.push(row);
    }
    return { name: '当番表', rows, widths };
  }
  // 表計算ソフトで数式に見える文字列は、CSVの先頭に ' を付ける。数値の負号はそのまま。
  function reportCSV(rows) {
    return toCSV(rows.map((row) => row.map((v) =>
      typeof v === 'string' && /^[\s\x00-\x1f]*[=+\-@＝＋－＠]/.test(v) ? "'" + v : v)));
  }
  function scheduleCSV(result, famIdx = null) {
    return reportCSV(scheduleSheet(result, famIdx).rows);
  }
  function familySheet(result, ex) {
    ex = ex || T.metrics.explain(result);
    const rows = [['id', '家庭', '回数', '負担', '持ち分', '前年度', '目標との差', '最短間隔(日)', '説明']];
    ex.forEach((e) => rows.push([e.id, e.name, e.r.slots.length, U.round(e.r.load), U.round(e.r.weight), U.round(e.r.fam.hist), U.round(e.r.diff), e.r.minGap === null ? '' : e.r.minGap, e.text]));
    return { name: '家庭別と説明', rows, widths: [10, 14, 6, 6, 7, 7, 11, 14, 90] };
  }
  function familyCSV(result, ex) {
    return reportCSV(familySheet(result, ex).rows);
  }

  // ---------- 家庭CSV（名簿）の入出力 ----------
  const FAMILY_HEADER = ['id', '名前', '子の学年', 'タグ', 'できること', 'NG曜日', 'NG日', '免除区分', '軽減係数', '免除開始', '免除終了', 'やってもいい当番', '前年度負担'];
  const split = (s) => String(s || '').split(/[;；・、\s]+/).map((x) => x.trim()).filter(Boolean);
  function familiesToCSV(families) {
    return toCSV([FAMILY_HEADER].concat(families.map((f) => [
      f.id, f.name, (f.children || []).map((c) => c.grade).join(';'), (f.tags || []).join(';'), (f.skills || []).join(';'),
      (f.ngWeekdays || []).map((d) => U.WD[d]).join(''), (f.ngDates || []).join(';'),
      f.exempt ? f.exempt.category : '', f.exempt && f.exempt.factor !== undefined ? f.exempt.factor : '', f.exempt && f.exempt.from || '', f.exempt && f.exempt.to || '',
      (f.volunteer || []).join(';'), typeof f.history === 'number' ? f.history : ''
    ])));
  }
  function familiesFromCSV(text) {
    const rows = parseCSV(text); if (!rows.length) return { families: [], errors: ['空のCSVです'] };
    const head = rows[0].map((h) => h.trim()), col = (n) => head.indexOf(n), errors = [];
    if (col('名前') < 0) return { families: [], errors: ['1行目に「名前」の列が必要です（' + FAMILY_HEADER.join(',') + '）'] };
    const fams = rows.slice(1).map((r, i) => {
      const g = (n) => (col(n) >= 0 ? (r[col(n)] || '').trim() : '');
      const f = { id: g('id') || 'F' + String(i + 1).padStart(3, '0'), name: g('名前') };
      f.children = split(g('子の学年')).map((x) => ({ grade: parseInt(x.replace(/[^0-9０-９]/g, '').replace(/[０-９]/g, (z) => String.fromCharCode(z.charCodeAt(0) - 0xFEE0)), 10) })).filter((c) => !isNaN(c.grade));
      f.tags = split(g('タグ')); f.skills = split(g('できること'));
      f.ngWeekdays = [...g('NG曜日')].map((c) => U.WD.indexOf(c)).filter((x) => x >= 0);
      f.ngDates = split(g('NG日')).map((x) => x.replace(/\//g, '-'));
      if (g('免除区分')) { f.exempt = { category: g('免除区分') }; if (g('軽減係数') !== '') f.exempt.factor = Number(g('軽減係数')); if (g('免除開始')) f.exempt.from = g('免除開始'); if (g('免除終了')) f.exempt.to = g('免除終了'); }
      f.volunteer = split(g('やってもいい当番'));
      if (g('前年度負担') !== '') f.history = Number(g('前年度負担'));
      if (!f.name) errors.push((i + 2) + '行目: 名前が空です');
      return f;
    });
    return { families: fams, errors };
  }

  // ---------- iCal ----------
  function icsEscape(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n?|\n/g, '\\n'); }
  function fold(line) {
    // 75オクテットごとに折り返す（UTF-8の文字の途中では切らない）
    const out = []; let cur = '', bytes = 0;
    for (const ch of line) {
      const b = unescape(encodeURIComponent(ch)).length;
      if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  function icsForFamily(result, famIdx, opts) {
    opts = opts || {};
    const m = result.model, fam = familyAt(result, famIdx);
    const stamp = opts.stamp || new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//proofgauge//toban//JA', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'X-WR-CALNAME:' + icsEscape('当番（' + fam.name + '）'),
      'BEGIN:VTIMEZONE', 'TZID:Asia/Tokyo', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:JST', 'END:STANDARD', 'END:VTIMEZONE'];
    result.slotFam.forEach((f, s) => {
      if (f !== famIdx) return;
      const d = m.duties[m.slots[s].d], ymd = d.date.replace(/-/g, '');
      L.push('BEGIN:VEVENT', 'UID:' + icsEscape(d.id + '-' + m.slots[s].k + '-' + fam.id) + '@toban.invalid', 'DTSTAMP:' + stamp);
      if (d.start) {
        L.push('DTSTART;TZID=Asia/Tokyo:' + ymd + 'T' + d.start.replace(':', '') + '00');
        if (d.end) L.push('DTEND;TZID=Asia/Tokyo:' + ymd + 'T' + d.end.replace(':', '') + '00');
      } else {
        L.push('DTSTART;VALUE=DATE:' + ymd, 'DTEND;VALUE=DATE:' + U.isoOf(d.day + 1).replace(/-/g, ''));
      }
      L.push('SUMMARY:' + icsEscape(d.typeName));
      if (d.place) L.push('LOCATION:' + icsEscape(d.place));
      // 自由記述のメモは係の控え。配布するカレンダーには載せない。
      L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape('明日は' + d.typeName), 'TRIGGER:-P1D', 'END:VALARM', 'END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }

  /** 家庭名やIDに区切り文字があっても常に1ファイル。名簿上の連番で同名の家庭も区別する。 */
  function familyFileStem(result, famIdx) {
    const fam = familyAt(result, famIdx);
    const label = Array.from(fam.name.normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '_')).slice(0, 48).join('');
    return String(famIdx + 1).padStart(3, '0') + '_' + label;
  }
  function calendarFiles(result) {
    const assigned = new Set(result.slotFam);
    return result.model.fams.filter((f) => assigned.has(f.idx)).map((f) => ({
      name: familyFileStem(result, f.idx) + '.ics',
      data: icsForFamily(result, f.idx)
    }));
  }

  // ---------- ZIP（無圧縮） ----------
  const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(bytes) { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) { return new TextEncoder().encode(s); }
  /** files: [{name, data: string|Uint8Array}] → Uint8Array */
  function zip(files) {
    const parts = [], central = []; let offset = 0;
    const u16 = (v) => [v & 0xFF, (v >>> 8) & 0xFF], u32 = (v) => [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF];
    const DOSTIME = 0, DOSDATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
    for (const f of files) {
      const name = utf8(f.name), data = typeof f.data === 'string' ? utf8(f.data) : f.data, crc = crc32(data);
      const local = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(DOSTIME), u16(DOSDATE), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      parts.push(Uint8Array.from(local), name, data);
      central.push([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(DOSTIME), u16(DOSDATE), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset)), name);
      offset += local.length + name.length + data.length;
    }
    let cdSize = 0; const cdParts = [];
    for (let i = 0; i < central.length; i += 2) { const h = Uint8Array.from(central[i]); cdParts.push(h, central[i + 1]); cdSize += h.length + central[i + 1].length; }
    const end = Uint8Array.from([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cdSize), u32(offset), u16(0)));
    const all = parts.concat(cdParts, [end]); let len = 0; all.forEach((p) => { len += p.length; });
    const out = new Uint8Array(len); let o = 0; all.forEach((p) => { out.set(p, o); o += p.length; });
    return out;
  }
  /** テスト用: 無圧縮ZIPを読む（CRCも検査） */
  function unzip(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = {}; let o = 0;
    while (dv.getUint32(o, true) === 0x04034b50) {
      const crc = dv.getUint32(o + 14, true), size = dv.getUint32(o + 18, true), nl = dv.getUint16(o + 26, true), xl = dv.getUint16(o + 28, true);
      const name = new TextDecoder().decode(bytes.subarray(o + 30, o + 30 + nl)), data = bytes.subarray(o + 30 + nl + xl, o + 30 + nl + xl + size);
      if (crc32(data) !== crc) throw new Error('CRC不一致: ' + name);
      out[name] = new TextDecoder().decode(data); o += 30 + nl + xl + size;
    }
    return out;
  }

  // ---------- XLSX ----------
  function xmlEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }
  function colName(i) { let s = ''; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; }
  function sheetXML(rows, widths) {
    const cols = widths ? '<cols>' + widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>' : '';
    const body = rows.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((v, ci) => {
      const ref = colName(ci) + (ri + 1), st = ri === 0 ? ' s="1"' : '';
      if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + st + '><v>' + v + '</v></c>';
      if (v === null || v === undefined || v === '') return '';
      return '<c r="' + ref + '"' + st + ' t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(v) + '</t></is></c>';
    }).join('') + '</row>').join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' + cols + '<sheetData>' + body + '</sheetData></worksheet>';
  }
  /** sheets: [{name, rows, widths}] → Uint8Array（xlsx） */
  function xlsx(sheets) {
    const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>';
    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    const wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      sheets.map((s, i) => '<sheet name="' + xmlEsc(s.name.slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>';
    const wbrels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    const files = [{ name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rels }, { name: 'xl/workbook.xml', data: wb }, { name: 'xl/_rels/workbook.xml.rels', data: wbrels }, { name: 'xl/styles.xml', data: styles }];
    sheets.forEach((s, i) => files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXML(s.rows, s.widths) }));
    return zip(files);
  }
  function scheduleXLSX(result, famIdx = null) {
    return xlsx([scheduleSheet(result, famIdx)]);
  }
  /** 係専用。配布するファイルには scheduleXLSX を使う。 */
  function resultXLSX(result, ex) {
    return xlsx([scheduleSheet(result), familySheet(result, ex)]);
  }

  T.export = { toCSV, parseCSV, scheduleRows, scheduleCSV, scheduleXLSX, familyCSV, FAMILY_HEADER, familiesToCSV, familiesFromCSV, icsForFamily, familyFileStem, calendarFiles, zip, unzip, crc32, xlsx, resultXLSX };
})(globalThis.Toban = globalThis.Toban || {});
