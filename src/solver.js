/* toban — solver.js : 当番の割り当て
 * 方針: ①割り当て先の少ない枠から順に貪欲に埋める → ②埋まらない枠を「玉突き」で修復 → ③焼きなまし法（局所探索）で
 * 公平さ・間隔・希望を同時に改善する。hard の条件（NG日・免除・必要なこと・最低間隔など）は一度も破らない。
 * 目的関数 = Σ_家庭 (累積負担 − 目標×持ち分)² / 持ち分 ＋ 詰まりの罰 ＋ 希望/回避の点数 ＋ soft ルールの罰 */
(function (T) {
  'use strict';
  const U = T.util;
  const BIG = 1000;

  function createState(m) {
    const S = m.slots.length;
    const st = {
      m, slotFam: new Int32Array(S).fill(-1), famSlots: m.fams.map(() => []), onDuty: new Uint8Array(m.F * m.D),
      load: new Float64Array(m.F),
      // prepare で当番番号は日付順。採点や玉突きで使う famSlots の順番は変えない。
      byDate: m.fams.map(() => [])
    };
    let sumW = 0, sumH = 0;
    m.fams.forEach((f) => { if (f.weight > 0) { sumW += f.weight; sumH += f.histW; } });
    st.target = sumW > 0 ? (sumH + m.totalBurden) / sumW : 0; // 持ち分1あたりの目標累積負担
    st.eligFams = m.duties.map((d) => m.fams.filter((f) => m.elig[f.idx * m.D + d.idx]).map((f) => f.idx));
    return st;
  }

  function assign(st, s, f) {
    const m = st.m, d = m.slots[s].d;
    st.slotFam[s] = f; st.famSlots[f].push(s); st.onDuty[f * m.D + d] = 1; st.load[f] += m.duties[d].burden;
    const ordered = st.byDate[f];
    let i = ordered.length;
    while (i && ordered[i - 1] > d) { ordered[i] = ordered[i - 1]; i--; }
    ordered[i] = d;
  }
  function unassign(st, s) {
    const m = st.m, f = st.slotFam[s]; if (f < 0) return;
    const d = m.slots[s].d, arr = st.famSlots[f];
    arr.splice(arr.indexOf(s), 1); st.onDuty[f * m.D + d] = 0; st.load[f] -= m.duties[d].burden; st.slotFam[s] = -1;
    const ordered = st.byDate[f];
    ordered.splice(ordered.indexOf(d), 1);
  }

  // a と同じ日に入っている b の枠数。同日の別当番も b 側では一つずつ数える。
  function sharedDays(st, a, b) {
    const first = st.byDate[a], second = st.byDate[b], duties = st.m.duties;
    let i = 0, n = 0;
    for (const d of second) {
      const day = duties[d].day;
      while (i < first.length && duties[first[i]].day < day) i++;
      if (i === first.length) break;
      if (duties[first[i]].day === day) n++;
    }
    return n;
  }

  function yearCount(ordered, rule) {
    let count = 0;
    for (const d of ordered) if (rule.duties[d]) count++;
    return count;
  }

  /** 家庭 f の現在の割り当てが hard の条件をすべて満たすか */
  function famHardOK(st, f) {
    const m = st.m, slots = st.famSlots[f], minGap = m.settings.minGapDays;
    const ordered = st.byDate[f];
    for (let i = 0; i < ordered.length; i++) {
      const d = ordered[i];
      if (!m.elig[f * m.D + d]) return false;
      if (i === 0) continue;
      const prev = ordered[i - 1];
      if (prev === d || (minGap > 0 && m.duties[d].day - m.duties[prev].day < minGap)) return false;
    }
    for (const r of m.maxRules) {
      if (!r.hard || !r.fams.has(f)) continue;
      if (r.per !== 'month') {
        if (yearCount(ordered, r) > r.max) return false;
        continue;
      }
      const cnt = {};
      for (const s of slots) { const d = m.slots[s].d; if (!r.duties[d]) continue; const k = m.duties[d].date.slice(0, 7); cnt[k] = (cnt[k] || 0) + 1; if (cnt[k] > r.max) return false; }
    }
    for (const p of m.pairs) {
      if (!p.hard || (p.a !== f && p.b !== f)) continue;
      const other = p.a === f ? p.b : p.a;
      if (sharedDays(st, other, f)) return false;
    }
    return true;
  }

  function famCost(st, f) {
    const m = st.m, fam = m.fams[f], s = m.settings;
    if (fam.weight <= 0) return st.famSlots[f].length * BIG;
    const dev = fam.histW + st.load[f] - st.target * fam.weight;
    let c = dev * dev / fam.weight;
    const slots = st.famSlots[f];
    for (const sl of slots) c += m.pref[f * m.D + m.slots[sl].d];
    if (slots.length > 1 && s.softGapDays > 0) {
      const ordered = st.byDate[f];
      for (let i = 1; i < ordered.length; i++) {
        const g = m.duties[ordered[i]].day - m.duties[ordered[i - 1]].day;
        if (g < s.softGapDays) c += s.gapWeight * (s.softGapDays - g) / s.softGapDays;
      }
    }
    for (const r of m.maxRules) {
      if (r.hard || !r.fams.has(f)) continue;
      if (r.per !== 'month') {
        const count = yearCount(st.byDate[f], r);
        if (count > r.max) c += (count - r.max) * r.weight * 2;
        continue;
      }
      // 月別の加算順も従来どおり、枠を割り当てた順に月を集計する。
      const cnt = {};
      for (const sl of slots) { const d = m.slots[sl].d; if (r.duties[d]) { const k = m.duties[d].date.slice(0, 7); cnt[k] = (cnt[k] || 0) + 1; } }
      for (const k in cnt) if (cnt[k] > r.max) c += (cnt[k] - r.max) * r.weight * 2;
    }
    return c;
  }

  function pairCost(st, p) {
    if (p.hard) return 0;
    const m = st.m;
    if (p.mode === 'apart') return sharedDays(st, p.a, p.b) * p.weight * 2;
    // together: どちらか一方だけが入っている当番の数
    const da = new Set(st.famSlots[p.a].map((s) => m.slots[s].d)), db = new Set(st.famSlots[p.b].map((s) => m.slots[s].d));
    let n = 0; da.forEach((d) => { if (!db.has(d)) n++; }); db.forEach((d) => { if (!da.has(d)) n++; });
    return n * p.weight * 0.5;
  }

  function localCost(st, fs) {
    let c = 0; for (const f of fs) c += famCost(st, f);
    for (const p of st.m.pairs) if (fs.includes(p.a) || fs.includes(p.b)) c += pairCost(st, p);
    return c;
  }
  function totalCost(st) {
    let c = 0; for (let f = 0; f < st.m.F; f++) c += famCost(st, f);
    for (const p of st.m.pairs) c += pairCost(st, p);
    for (let s = 0; s < st.slotFam.length; s++) if (st.slotFam[s] < 0) c += BIG;
    return c;
  }

  function tryAssign(st, s, f) { assign(st, s, f); if (famHardOK(st, f)) return true; unassign(st, s); return false; }

  function greedy(st, rnd) {
    const m = st.m;
    const order = m.slots.map((sl, i) => i);
    const tight = m.duties.map((d) => st.eligFams[d.idx].length / d.slots);
    order.sort((a, b) => tight[m.slots[a].d] - tight[m.slots[b].d] || m.duties[m.slots[a].d].day - m.duties[m.slots[b].d].day || a - b);
    for (const s of order) {
      const d = m.slots[s].d;
      let best = -1, bestScore = Infinity;
      for (const f of st.eligFams[d]) {
        if (st.onDuty[f * m.D + d]) continue;
        const before = famCost(st, f);
        assign(st, s, f);
        if (famHardOK(st, f)) {
          const sc = famCost(st, f) - before + rnd() * 1e-3;
          if (sc < bestScore) { bestScore = sc; best = f; }
        }
        unassign(st, s);
      }
      if (best >= 0) assign(st, s, best);
    }
  }

  /** 埋まらなかった枠を、ほかの枠を1つ動かして空ける（玉突き） */
  function repair(st, rnd) {
    const m = st.m; let fixed = 0;
    for (let s = 0; s < st.slotFam.length; s++) {
      if (st.slotFam[s] >= 0) continue;
      const d = m.slots[s].d;
      const cands = st.eligFams[d].filter((f) => !st.onDuty[f * m.D + d]);
      let done = false;
      for (const f of cands) {
        assign(st, s, f);
        if (famHardOK(st, f)) { done = true; break; }
        // f の他の枠を誰かに渡せば成立するか
        for (const c of st.famSlots[f].slice()) {
          if (c === s) continue;
          const cd = m.slots[c].d;
          unassign(st, c);
          if (famHardOK(st, f)) {
            for (const g of st.eligFams[cd]) {
              if (g === f || st.onDuty[g * m.D + cd]) continue;
              if (tryAssign(st, c, g)) { done = true; break; }
            }
          }
          if (done) break;
          assign(st, c, f);
        }
        if (done) break;
        unassign(st, s);
      }
      if (done) fixed++;
    }
    return fixed;
  }

  function anneal(st, rnd, iters, t0) {
    const m = st.m, S = st.slotFam.length;
    let cur = totalCost(st), best = cur, bestSnap = Int32Array.from(st.slotFam);
    let accepted = 0;
    for (let it = 0; it < iters; it++) {
      const temp = t0 * Math.pow(0.002, it / iters);
      const s1 = rnd.int(S), f1 = st.slotFam[s1];
      if (f1 < 0) continue;
      const d1 = m.slots[s1].d;
      if (rnd() < 0.5) {
        // 付け替え
        const el = st.eligFams[d1]; if (el.length < 2) continue;
        const g = el[rnd.int(el.length)]; if (g === f1 || st.onDuty[g * m.D + d1]) continue;
        const fs = [f1, g], before = localCost(st, fs);
        unassign(st, s1); assign(st, s1, g);
        if (!famHardOK(st, g)) { unassign(st, s1); assign(st, s1, f1); continue; }
        const delta = localCost(st, fs) - before;
        if (delta <= 0 || rnd() < Math.exp(-delta / temp)) { cur += delta; accepted++; }
        else { unassign(st, s1); assign(st, s1, f1); }
      } else {
        // 入れ替え
        const s2 = rnd.int(S), f2 = st.slotFam[s2];
        if (f2 < 0 || f2 === f1) continue;
        const d2 = m.slots[s2].d; if (d2 === d1) continue;
        if (!m.elig[f1 * m.D + d2] || !m.elig[f2 * m.D + d1] || st.onDuty[f1 * m.D + d2] || st.onDuty[f2 * m.D + d1]) continue;
        const fs = [f1, f2], before = localCost(st, fs);
        unassign(st, s1); unassign(st, s2); assign(st, s1, f2); assign(st, s2, f1);
        const ok = famHardOK(st, f1) && famHardOK(st, f2);
        const delta = ok ? localCost(st, fs) - before : Infinity;
        if (ok && (delta <= 0 || rnd() < Math.exp(-delta / temp))) { cur += delta; accepted++; }
        else { unassign(st, s1); unassign(st, s2); assign(st, s1, f1); assign(st, s2, f2); }
      }
      if (cur < best - 1e-9) { best = cur; bestSnap = Int32Array.from(st.slotFam); }
    }
    return { bestSnap, accepted };
  }

  function loadSnapshot(st, snap) {
    for (let s = 0; s < st.slotFam.length; s++) unassign(st, s);
    for (let s = 0; s < snap.length; s++) if (snap[s] >= 0) assign(st, s, snap[s]);
  }

  /**
   * 当番表を作る。
   * @param project プロジェクトJSON
   * @param opts { seed, iterations }
   * @returns { model, slotFam, unfilled, cost, ms, seed, iterations }
   */
  function solve(project, opts) {
    opts = opts || {};
    const t0 = Date.now();
    const m = T.model.prepare(project);
    const seed = opts.seed !== undefined ? opts.seed : 1;
    const rnd = U.rng(seed);
    const st = createState(m);
    greedy(st, rnd);
    const repaired = repair(st, rnd);
    const iters = opts.iterations !== undefined ? opts.iterations : Math.min(1000000, 1500 * m.slots.length);
    const greedyCost = totalCost(st);
    const { bestSnap } = anneal(st, rnd, iters, opts.t0 || 2);
    loadSnapshot(st, bestSnap);
    repair(st, rnd);
    const unfilled = [];
    for (let s = 0; s < st.slotFam.length; s++) if (st.slotFam[s] < 0) unfilled.push(s);
    return { model: m, slotFam: Array.from(st.slotFam), unfilled, cost: totalCost(st), greedyCost, repaired, ms: Date.now() - t0, seed, iterations: iters, target: st.target };
  }

  /** 素朴な輪番（比較用）：名簿順に回し、その日に入れない家庭だけ飛ばす。
   * 名簿は子ども単位（きょうだいがいると複数回登場）、負担の重さ・前年度・軽減・間隔は考えない。 */
  function naiveRotation(project, opts) {
    opts = opts || {};
    const m = T.model.prepare(project);
    const st = createState(m);
    const roster = [];
    const perChild = opts.perChild !== false;
    m.fams.forEach((f) => { if (f.factor === 0) return; const n = perChild ? Math.max(1, (f.src.children || []).length) : 1; for (let i = 0; i < n; i++) roster.push(f.idx); });
    // 子ども単位の名簿は学年・組順に並ぶので、きょうだいは離れて登場する
    if (perChild) {
      const entries = []; m.fams.forEach((f) => { if (f.factor === 0) return; (f.src.children && f.src.children.length ? f.src.children : [{ grade: 0, cls: '' }]).forEach((c, i) => entries.push({ f: f.idx, key: String(c.grade) + (c.cls || '') + '|' + f.name + i })); });
      entries.sort((a, b) => a.key.localeCompare(b.key, 'ja'));
      roster.length = 0; entries.forEach((e) => roster.push(e.f));
    }
    let ptr = 0;
    for (let s = 0; s < m.slots.length; s++) {
      const d = m.slots[s].d;
      for (let tries = 0; tries < roster.length; tries++) {
        const f = roster[(ptr + tries) % roster.length];
        if (m.elig[f * m.D + d] && !st.onDuty[f * m.D + d]) { assign(st, s, f); ptr = (ptr + tries + 1) % roster.length; break; }
      }
    }
    const unfilled = []; for (let s = 0; s < st.slotFam.length; s++) if (st.slotFam[s] < 0) unfilled.push(s);
    return { model: m, slotFam: Array.from(st.slotFam), unfilled, target: st.target };
  }

  T.solver = { solve, naiveRotation, _internal: { createState, assign, unassign, famHardOK, famCost, totalCost } };
})(globalThis.Toban = globalThis.Toban || {});
