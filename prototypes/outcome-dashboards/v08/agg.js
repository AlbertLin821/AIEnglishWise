/* AIEnglishWise 學生星圖 — 資料彙整（純函式，可在 node vm 中測試） */
(function (G) {
  'use strict';
  const CRIT = ['task', 'complexity', 'accuracy', 'pragmatics'];
  const BANDS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const mean4 = (x) => (x.task + x.complexity + x.accuracy + x.pragmatics) / 4;
  const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);

  function build(D) {
    const recs = [];
    const nodes = { school: {}, teacher: {}, class: {}, practice: {} };
    D.schools.forEach((s) => {
      nodes.school[s.id] = { node: s, path: { s: s.id } };
      s.teachers.forEach((t) => {
        nodes.teacher[t.id] = { node: t, path: { s: s.id, t: t.id } };
        t.classes.forEach((c) => {
          nodes.class[c.id] = { node: c, path: { s: s.id, t: t.id, c: c.id } };
          const stu = {};
          c.students.forEach((x) => (stu[x.id] = x));
          c.practices.forEach((p) => {
            nodes.practice[p.id] = { node: p, path: { s: s.id, t: t.id, c: c.id, p: p.id } };
            p.results.forEach((r) => {
              const done = r.status === 'completed' && r.pre && r.post;
              recs.push({
                k: recs.length, r, s, t, c, p,
                st: stu[r.studentId] || { id: r.studentId, name: '學生 ' + r.studentId },
                done: !!done,
                pre: r.pre ? mean4(r.pre) : null,
                post: done ? mean4(r.post) : null,
                preBand: r.pre ? BANDS.indexOf(r.pre.cefr) : -1,
                postBand: done ? BANDS.indexOf(r.post.cefr) : -1,
              });
            });
          });
        });
      });
    });
    return { D, recs, nodes, criteria: D.meta.criteria };
  }

  function level(sc) {
    return sc.p ? 'practice' : sc.c ? 'class' : sc.t ? 'teacher' : sc.s ? 'school' : 'all';
  }
  function inScope(x, sc) {
    return (!sc.s || x.s.id === sc.s) && (!sc.t || x.t.id === sc.t) && (!sc.c || x.c.id === sc.c) && (!sc.p || x.p.id === sc.p);
  }
  function records(M, sc) { return M.recs.filter((x) => inScope(x, sc)); }

  function metrics(M, rs) {
    const comp = rs.filter((x) => x.done);
    const inProg = rs.filter((x) => x.r.status === 'in_progress').length;
    const notStarted = rs.filter((x) => x.r.status === 'not_started').length;
    const preAvg = avg(comp.map((x) => x.pre));
    const postAvg = avg(comp.map((x) => x.post));
    const delta = postAvg - preAvg;
    const cefrPre = BANDS.map((b) => comp.filter((x) => x.r.pre.cefr === b).length);
    const cefrPost = BANDS.map((b) => comp.filter((x) => x.r.post.cefr === b).length);
    const up1 = comp.filter((x) => x.postBand > x.preBand).length;
    const crit = M.criteria.map((c) => {
      const pre = avg(comp.map((x) => x.r.pre[c.key]));
      const post = avg(comp.map((x) => x.r.post[c.key]));
      return { key: c.key, zh: c.zh, pre, post, delta: post - pre };
    });
    let best = null, weakest = null;
    if (comp.length) {
      best = crit.reduce((a, b) => (b.delta > a.delta ? b : a));
      weakest = crit.reduce((a, b) => (b.post < a.post ? b : a));
    }
    const scaffold = [];
    for (let i = 0; i < 8; i++) {
      const v = rs.filter((x) => x.r.scaffoldsPerActivity && x.r.scaffoldsPerActivity.length > i).map((x) => x.r.scaffoldsPerActivity[i]);
      if (!v.length) break;
      scaffold.push({ i, avg: avg(v), n: v.length });
    }
    const started = rs.filter((x) => x.r.status !== 'not_started');
    return {
      n: rs.length, completed: comp.length, inProg, notStarted,
      completionRate: rs.length ? comp.length / rs.length : 0,
      students: new Set(rs.map((x) => x.st.id)).size,
      preAvg, postAvg, delta, pct: preAvg ? delta / preAvg : NaN,
      cefrPre, cefrPost, up1, up1Rate: comp.length ? up1 / comp.length : 0,
      crit, best, weakest, scaffold,
      minutes: avg(started.map((x) => x.r.minutesSpent || 0)),
    };
  }

  function nodeName(M, lv, id) {
    const n = M.nodes[lv][id];
    return n ? (n.node.name || n.node.title) : '';
  }

  function children(M, sc) {
    const lv = level(sc);
    let list = [];
    if (lv === 'all') list = M.D.schools.map((s) => ({ sc: { s: s.id }, name: s.name, sub: s.city + '，' + s.type }));
    else if (lv === 'school') list = M.nodes.school[sc.s].node.teachers.map((t) => ({ sc: { ...sc, t: t.id }, name: t.name, sub: t.classes.length + ' 個班級' }));
    else if (lv === 'teacher') list = M.nodes.teacher[sc.t].node.classes.map((c) => ({ sc: { ...sc, c: c.id }, name: c.name, sub: c.students.length + ' 位學生，' + c.practices.length + ' 份練習' }));
    else if (lv === 'class') list = M.nodes.class[sc.c].node.practices.map((p) => ({ sc: { ...sc, p: p.id }, name: p.title, sub: (p.skill === 'writing' ? '寫作' : '口說') + '，' + p.genre + '，' + p.startDate.slice(5).replace('-', '/') + ' 起' }));
    return list.map((x) => {
      const rs = records(M, x.sc);
      return { ...x, rs, m: metrics(M, rs) };
    });
  }

  /* 學生名單：練習層一筆一列；班級層依學生彙整 */
  function studentRows(M, sc) {
    const lv = level(sc);
    const rs = records(M, sc);
    if (lv === 'practice') {
      return rs.map((x) => ({
        id: x.st.id, name: x.st.name, keys: [x.k], status: x.r.status,
        statusText: x.r.status === 'completed' ? '已完成' : x.r.status === 'in_progress' ? '進行中 ' + x.r.activitiesDone + '/' + x.r.activityCount : '未開始',
        pre: x.done ? x.pre : x.pre, post: x.post, delta: x.done ? x.post - x.pre : null,
        cefrFrom: x.r.pre ? x.r.pre.cefr : null, cefrTo: x.done ? x.r.post.cefr : null,
        minutes: x.r.minutesSpent || 0,
      }));
    }
    if (lv !== 'class') return [];
    const by = new Map();
    rs.forEach((x) => { if (!by.has(x.st.id)) by.set(x.st.id, []); by.get(x.st.id).push(x); });
    return [...by.values()].map((list) => {
      const comp = list.filter((x) => x.done).sort((a, b) => a.p.startDate.localeCompare(b.p.startDate));
      const pre = comp.length ? avg(comp.map((x) => x.pre)) : null;
      const post = comp.length ? avg(comp.map((x) => x.post)) : null;
      const ns = list.filter((x) => x.r.status === 'not_started').length;
      const status = comp.length === list.length ? 'completed' : ns === list.length ? 'not_started' : 'in_progress';
      return {
        id: list[0].st.id, name: list[0].st.name, keys: list.map((x) => x.k), status,
        statusText: comp.length === list.length ? '全部完成 ' + comp.length + '/' + list.length : ns === list.length ? '未開始' : '完成 ' + comp.length + '/' + list.length,
        pre, post, delta: comp.length ? post - pre : null,
        cefrFrom: comp.length ? comp[0].r.pre.cefr : null, cefrTo: comp.length ? comp[comp.length - 1].r.post.cefr : null,
        minutes: list.reduce((s, x) => s + (x.r.minutesSpent || 0), 0),
      };
    });
  }

  const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
  const pc = (v) => (Number.isFinite(v) ? Math.round(v * 100) + '%' : '—');
  const nf = (v) => v.toLocaleString('zh-TW');
  const sgn = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1);

  /* 規則式 AI 洞察：依該層數字組句 */
  function insight(M, sc, m, kids, rows) {
    const lv = level(sc);
    const out = [];
    if (!m.completed) {
      out.push(`這個範圍共有 ${nf(m.n)} 筆練習紀錄，目前還沒有學生完成前後測，完成後這裡會自動產生成果分析。`);
      if (m.inProg) out.push(`有 ${m.inProg} 筆正在進行中，可提醒學生在截止日前完成後測。`);
      return out;
    }
    const who = {
      all: `平台 ${M.D.schools.length} 所學校、${nf(m.students)} 位學生`,
      school: `${nodeName(M, 'school', sc.s)}的 ${nf(m.students)} 位學生`,
      teacher: `${nodeName(M, 'teacher', sc.t)}帶的 ${nf(m.students)} 位學生`,
      class: `${nodeName(M, 'class', sc.c)} ${m.students} 位同學`,
      practice: `本份練習的 ${m.students} 位同學`,
    }[lv];
    out.push(`${who}共留下 ${nf(m.n)} 筆練習紀錄，<b>${pc(m.completionRate)} 完成前後測</b>。完成者平均從 <b>${f1(m.preAvg)} 分提升到 ${f1(m.postAvg)} 分</b>（${sgn(m.delta)} 分，${m.pct >= 0 ? '+' : ''}${pc(m.pct)}），其中 ${pc(m.up1Rate)} 的紀錄 CEFR 至少升了一級。`);
    if (m.best && m.weakest) {
      const same = m.best.key === m.weakest.key;
      out.push(`四項向度中「${m.best.zh}」進步最多（${sgn(m.best.delta)}）` + (same ? `，但它的後測平均 ${f1(m.weakest.post)} 仍是四項中最低，值得持續投入。` : `；「${m.weakest.zh}」後測平均 ${f1(m.weakest.post)} 為四項最低，建議列為下一階段的教學重點。`));
    }
    const sf = m.scaffold;
    if (sf.length >= 2) {
      const a = sf[0].avg, b = sf[sf.length - 1].avg;
      if (b < a - 0.05) out.push(`AI 鷹架需求從第 1 個活動平均 ${f1(a)} 個降到第 ${sf.length} 個活動 ${f1(b)} 個，學生越來越能獨立完成。`);
      else out.push(`鷹架需求維持在每個活動約 ${f1(avg(sf.map((x) => x.avg)))} 個，可以在下一份練習中逐步減少提示。`);
    }
    const ok = kids.filter((k) => k.m.completed >= 3);
    if (ok.length >= 2) {
      const top = ok.reduce((x, y) => (y.m.delta > x.m.delta ? y : x));
      const low = ok.reduce((x, y) => (y.m.completionRate < x.m.completionRate ? y : x));
      const unit = { all: '學校', school: '老師', teacher: '班級', class: '練習' }[lv];
      if (top === low && low.m.completionRate < 0.85) out.push(`各${unit}中以「${top.name}」進步幅度最大（${sgn(top.m.delta)} 分），但完成率 ${pc(low.m.completionRate)} 是各${unit}最低，提高完成率能讓成果更完整。`);
      else out.push(`各${unit}中以「${top.name}」進步幅度最大（${sgn(top.m.delta)} 分）` + (low.m.completionRate < 0.85 ?`；「${low.name}」完成率 ${pc(low.m.completionRate)} 相對偏低，可優先追蹤。` : `，各${unit}完成率都在 ${pc(low.m.completionRate)} 以上。`));
    }
    if (rows && rows.length) {
      const done = rows.filter((r) => r.delta != null).sort((a, b) => b.delta - a.delta);
      if (done.length) out.push(`進步最多的是 ${done.slice(0, 3).map((r) => `${r.name}（${sgn(r.delta)}）`).join('、')}。` + (m.notStarted ? `仍有 ${m.notStarted} 筆未開始，建議個別提醒。` : ''));
    }
    return out;
  }

  G.AEW_AGG = { build, level, records, metrics, children, studentRows, insight, nodeName, BANDS, CRIT, f1, pc, nf, sgn };
})(typeof window !== 'undefined' ? window : globalThis);
