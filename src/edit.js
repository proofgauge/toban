/* toban — edit.js : 作った当番表を手で直す（1枠の差し替え・2枠の入れ替え）と、保存・復元
 * 直したあとも hard 条件を独立の検査器でもう一度確かめ、新しく増えた違反を知らせる。 */
(function (T) {
  'use strict';
  const U = T.util;

  function withSlots(result, slotFam, manual) {
    const unfilled = []; slotFam.forEach((f, s) => { if (f < 0) unfilled.push(s); });
    return Object.assign({}, result, { slotFam, unfilled, manual: manual === undefined ? result.manual || 0 : manual });
  }

  /** 差し替え後に「新しく増えた」hard 違反。before に入っているものは除く（もともとの違反は責めない） */
  function newViolations(model, before, slotFam) {
    const b = new Set(before);
    return T.metrics.checkHard(model, slotFam).filter((v) => !b.has(v));
  }

  /** 枠 slot の担当を newFam（-1 で未定）に変える。戻り値 {result, violations} */
  function replace(result, slot, newFam) {
    const before = T.metrics.checkHard(result.model, result.slotFam);
    const sf = result.slotFam.slice(); sf[slot] = newFam;
    const after = T.metrics.checkHard(result.model, sf), b = new Set(before);
    return { result: withSlots(result, sf, (result.manual || 0) + 1), violations: after.filter((v) => !b.has(v)) };
  }
  /** 2つの枠の担当を入れ替える */
  function swap(result, s1, s2) {
    const before = T.metrics.checkHard(result.model, result.slotFam);
    const sf = result.slotFam.slice(); const t = sf[s1]; sf[s1] = sf[s2]; sf[s2] = t;
    const after = T.metrics.checkHard(result.model, sf), b = new Set(before);
    return { result: withSlots(result, sf, (result.manual || 0) + 1), violations: after.filter((v) => !b.has(v)) };
  }

  /** 枠 slot に入れられる家庭の候補（違反の有無・目標との差の変化つき）。違反が少なく、差が小さい順 */
  function candidates(result, slot) {
    const m = result.model, cur = result.slotFam[slot];
    const before = T.metrics.checkHard(m, result.slotFam);
    const load = m.fams.map(() => 0);
    result.slotFam.forEach((f, s) => { if (f >= 0) load[f] += m.duties[m.slots[s].d].burden; });
    let sumW = 0, sumH = 0; m.fams.forEach((f) => { if (f.weight > 0) { sumW += f.weight; sumH += f.histW; } });
    const target = sumW > 0 ? (sumH + m.totalBurden) / sumW : 0;
    const bur = m.duties[m.slots[slot].d].burden;
    const diffOf = (f, l) => (m.fams[f].histW + l - target * m.fams[f].weight);
    return m.fams.map((fam) => {
      const sf = result.slotFam.slice(); sf[slot] = fam.idx;
      const b = new Set(before);
      const viol = fam.idx === cur ? [] : T.metrics.checkHard(m, sf).filter((v) => !b.has(v));
      const after = fam.idx === cur ? load[fam.idx] : load[fam.idx] + bur;
      return { fam, current: fam.idx === cur, violations: viol, diffBefore: U.round(diffOf(fam.idx, load[fam.idx])), diffAfter: U.round(diffOf(fam.idx, after)), exempt: fam.weight <= 0 };
    }).sort((a, b) => (b.current - a.current) || a.violations.length - b.violations.length || (a.exempt - b.exempt) || Math.abs(a.diffAfter) - Math.abs(b.diffAfter));
  }

  /** 保存用: {seed, manual, assign: {当番id: [家庭id|null, …]}} */
  function toSchedule(result) {
    const m = result.model, assign = {};
    m.slots.forEach((sl, s) => { const d = m.duties[sl.d]; (assign[d.id] = assign[d.id] || [])[sl.k] = result.slotFam[s] >= 0 ? m.fams[result.slotFam[s]].id : null; });
    return { seed: result.seed, manual: result.manual || 0, assign };
  }
  /** 保存した当番表を戻す。入力（家庭・当番）が変わっていて合わなければ null */
  function fromSchedule(project, sched) {
    if (!sched || !sched.assign) return null;
    let m; try { m = T.model.prepare(project); } catch (e) { return null; }
    const idx = {}; m.fams.forEach((f) => { idx[f.id] = f.idx; });
    const sf = new Array(m.slots.length).fill(-1);
    for (let s = 0; s < m.slots.length; s++) {
      const d = m.duties[m.slots[s].d], arr = sched.assign[d.id];
      if (!arr || arr.length !== d.slots) return null;
      const f = arr[m.slots[s].k];
      if (f === null) sf[s] = -1; else if (idx[f] === undefined) return null; else sf[s] = idx[f];
    }
    if (Object.keys(sched.assign).length !== m.duties.length) return null;
    const unfilled = []; sf.forEach((f, s) => { if (f < 0) unfilled.push(s); });
    return { model: m, slotFam: sf, unfilled, cost: NaN, greedyCost: NaN, repaired: 0, ms: 0, seed: sched.seed, iterations: 0, manual: sched.manual || 0 };
  }

  T.edit = { replace, swap, candidates, toSchedule, fromSchedule, newViolations };
})(globalThis.Toban = globalThis.Toban || {});
