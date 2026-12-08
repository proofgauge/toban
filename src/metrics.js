/* toban — metrics.js : 公平さの指標・hard 条件の独立検査・家庭ごとの説明文 */
(function (T) {
  'use strict';
  const U = T.util;

  /** 割り当てが hard の条件を守っているかを、ソルバーとは別の実装で検査する */
  function checkHard(m, slotFam) {
    const v = [];
    const per = m.fams.map(() => []);
    slotFam.forEach((f, s) => { if (f >= 0) per[f].push(s); });
    per.forEach((slots, f) => {
      const fam = m.fams[f];
      const dutyIdx = slots.map((s) => m.slots[s].d);
      if (new Set(dutyIdx).size !== dutyIdx.length) v.push(fam.name + ': 同じ当番に2枠');
      dutyIdx.forEach((d) => { if (!m.elig[f * m.D + d]) v.push(fam.name + ': ' + m.duties[d].date + ' ' + m.duties[d].typeName + ' に入れません（' + ((fam.reason && fam.reason[d]) || '入れない条件') + '）'); });
      const days = dutyIdx.map((d) => m.duties[d].day).sort((a, b) => a - b);
      for (let i = 1; i < days.length; i++) if (m.settings.minGapDays > 0 && days[i] - days[i - 1] < m.settings.minGapDays) v.push(fam.name + ': 間隔' + (days[i] - days[i - 1]) + '日（最低' + m.settings.minGapDays + '日）');
      m.maxRules.forEach((r) => {
        if (!r.hard || !r.fams.has(f)) return;
        const cnt = {};
        dutyIdx.forEach((d) => { if (r.duties[d]) { const k = r.per === 'month' ? m.duties[d].date.slice(0, 7) : 'all'; cnt[k] = (cnt[k] || 0) + 1; } });
        for (const k in cnt) if (cnt[k] > r.max) v.push(fam.name + ': 「' + r.rule.text + '」の上限' + r.max + '回を超過（' + cnt[k] + '回）');
      });
    });
    m.pairs.forEach((p) => {
      if (!p.hard) return;
      const a = new Set(per[p.a].map((s) => m.duties[m.slots[s].d].day));
      per[p.b].forEach((s) => { if (a.has(m.duties[m.slots[s].d].day)) v.push('「' + p.rule.text + '」に反して同じ日'); });
    });
    return v;
  }

  function gini(xs) {
    const a = xs.slice().sort((x, y) => x - y), n = a.length; if (!n) return 0;
    const sum = a.reduce((p, c) => p + c, 0); if (sum === 0) return 0;
    let acc = 0; a.forEach((x, i) => { acc += (2 * (i + 1) - n - 1) * x; });
    return acc / (n * sum);
  }
  function std(xs) { if (!xs.length) return 0; const mu = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - mu) * (b - mu), 0) / xs.length); }

  /** 割り当ての評価。result は solve() / naiveRotation() の戻り値 */
  function evaluate(result) {
    const m = result.model, slotFam = result.slotFam, s = m.settings;
    let sumW = 0, sumH = 0; m.fams.forEach((f) => { if (f.weight > 0) { sumW += f.weight; sumH += f.histW; } });
    const target = sumW > 0 ? (sumH + m.totalBurden) / sumW : 0;
    const fams = m.fams.map((f) => ({ fam: f, slots: [], load: 0, byType: {}, prefHits: 0, avoidHits: 0, maxBurden: 0 }));
    slotFam.forEach((f, si) => {
      if (f < 0) return;
      const d = m.duties[m.slots[si].d], r = fams[f];
      r.slots.push(si); r.load += d.burden; r.byType[d.typeName] = (r.byType[d.typeName] || 0) + 1;
      r.maxBurden = Math.max(r.maxBurden, d.burden);
      const p = m.pref[f * m.D + d.idx]; if (p < 0) r.prefHits++; if (p > 0) r.avoidHits++;
    });
    let close = 0, sameWeek = 0, minGapAll = Infinity;
    fams.forEach((r) => {
      const f = r.fam;
      r.days = r.slots.map((si) => m.duties[m.slots[si].d].day).sort((a, b) => a - b);
      r.gaps = []; for (let i = 1; i < r.days.length; i++) r.gaps.push(r.days[i] - r.days[i - 1]);
      r.minGap = r.gaps.length ? Math.min(...r.gaps) : null;
      r.close = r.gaps.filter((g) => g < s.softGapDays).length; close += r.close;
      sameWeek += r.gaps.filter((g) => g < 7).length;
      if (r.minGap !== null) minGapAll = Math.min(minGapAll, r.minGap);
      r.weight = f.weight; r.cum = f.histW + r.load; r.target = target * f.weight; r.diff = r.cum - r.target;
      r.perWeight = f.weight > 0 ? r.load / f.weight : null;
    });
    const act = fams.filter((r) => r.weight > 0);
    const pw = act.map((r) => r.perWeight);
    const cumPw = act.map((r) => r.cum / r.weight);
    // 重み付き EF1（家事の版）: i の負担から i の最も重い1件を除けば、j の負担（持ち分あたり）以下になるか
    let ef1 = 0, ef1Pairs = 0;
    for (const i of act) for (const j of act) {
      if (i === j) continue; ef1Pairs++;
      if ((i.cum - i.maxBurden) / i.weight > j.cum / j.weight + 1e-9) ef1++;
    }
    const hard = checkHard(m, slotFam);
    const raw = act.map((r) => r.load);
    const summary = {
      families: m.fams.length, activeFamilies: act.length, exemptFamilies: m.fams.length - act.length,
      slots: m.slots.length, filled: slotFam.filter((f) => f >= 0).length, unfilled: slotFam.filter((f) => f < 0).length,
      hardViolations: hard.length,
      rawLoad: { min: Math.min(...raw), max: Math.max(...raw), range: Math.max(...raw) - Math.min(...raw) },
      loadPerShare: { min: U.round(Math.min(...pw)), max: U.round(Math.max(...pw)), range: U.round(Math.max(...pw) - Math.min(...pw)), std: U.round(std(pw)), gini: U.round(gini(pw), 3) },
      cumulativePerShare: { min: U.round(Math.min(...cumPw)), max: U.round(Math.max(...cumPw)), range: U.round(Math.max(...cumPw) - Math.min(...cumPw)), std: U.round(std(cumPw)) },
      maxAbsDiffFromTarget: U.round(Math.max(...act.map((r) => Math.abs(r.diff)))),
      ef1Violations: ef1, ef1Pairs,
      closePairs: close, sameWeekPairs: sameWeek, minGap: minGapAll === Infinity ? null : minGapAll,
      prefHits: act.reduce((a, r) => a + r.prefHits, 0), avoidHits: act.reduce((a, r) => a + r.avoidHits, 0),
      target: U.round(target, 3)
    };
    return { summary, families: fams, hard };
  }

  /** 家庭ごとの「なぜこの割り当てか」の説明 */
  function explain(result, ev) {
    const m = result.model, s = m.settings;
    ev = ev || evaluate(result);
    return ev.families.map((r) => {
      const f = r.fam, lines = [];
      if (f.weight <= 0) {
        lines.push('今期は当番なし（' + (f.notes.join('、') || '免除') + '）。');
        return { id: f.id, name: f.name, text: lines.join(' '), r };
      }
      const types = Object.keys(r.byType).map((k) => k + '×' + r.byType[k]).join('、') || 'なし';
      lines.push('担当: ' + types + '（負担 ' + U.round(r.load) + '）。');
      lines.push('持ち分 ' + U.round(f.weight) + (f.notes.length ? '（' + f.notes.join('、') + '）' : '') + '。');
      if (s.historyWeight > 0) lines.push('前年度の負担 ' + U.round(f.hist) + (f.histImputed ? '（記録がないため平均とみなした）' : '') + ' の ' + U.round(s.historyWeight * 100, 0) + '% を引き継ぎ。');
      const diff = U.round(r.diff);
      lines.push('目標との差 ' + (diff > 0 ? '+' : '') + diff + (Math.abs(diff) < 1 ? '（ほぼ目標どおり）' : diff > 0 ? '（多め）' : '（少なめ）') + '。');
      const bl = Object.keys(f.blocked).filter((k) => k !== '免除').map((k) => k + ' ' + f.blocked[k] + '件');
      if (bl.length) lines.push('入れない当番: ' + bl.join('、') + '。');
      if (diff < -1 && f.eligibleCount < m.D * 0.3) lines.push('入れる当番が少ないため、目標より少なくなっています。');
      if (r.prefHits) lines.push('希望・優先の当番に ' + r.prefHits + '回。');
      if (r.avoidHits) lines.push('なるべく避けたい当番に ' + r.avoidHits + '回（ほかに入れる家庭が足りなかったため）。');
      if (r.minGap !== null) lines.push('当番の間隔は最短 ' + r.minGap + '日。');
      return { id: f.id, name: f.name, text: lines.join(' '), r };
    });
  }

  T.metrics = { evaluate, explain, checkHard, gini, std };
})(globalThis.Toban = globalThis.Toban || {});
