/* AIEnglishWise v09 — pure data layer (no DOM). Exposes window.AEW_M */
(function (g) {
  'use strict';
  var CRIT = ['task', 'complexity', 'accuracy', 'pragmatics'];
  var CRIT_ZH = { task: '內容發展', complexity: '語言複雜度', accuracy: '語言準確度', pragmatics: '語用適切性' };
  var BANDS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  var LEVELS = ['all', 'school', 'teacher', 'class', 'practice'];
  var LEVEL_ZH = { all: '平台總覽', school: '學校', teacher: '老師', class: '班級', practice: '練習' };
  var CHILD_ZH = { all: '學校', school: '老師', teacher: '班級', class: '練習', practice: '' };

  function score(o) { return (o.task + o.complexity + o.accuracy + o.pragmatics) / 4; }
  function mean(a) { if (!a.length) return NaN; var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function r1(x) { return isFinite(x) ? (Math.round(x * 10) / 10).toFixed(1) : '—'; }
  function pct(x) { return isFinite(x) ? Math.round(x * 100) + '%' : '—'; }
  function signed1(x) { return isFinite(x) ? (x >= 0 ? '+' : '−') + r1(Math.abs(x)) : '—'; }

  /* ---------- indexing ---------- */
  function build(D) {
    var recs = [];
    var students = new Map();
    D.schools.forEach(function (s) {
      s.teachers.forEach(function (t) {
        t.classes.forEach(function (c) {
          c.students.forEach(function (st) { students.set(st.id, st.name); });
          c.practices.forEach(function (p) {
            p.results.forEach(function (r) {
              recs.push({ r: r, s: s, t: t, c: c, p: p, name: students.get(r.studentId) || ('學生 ' + r.studentId) });
            });
          });
        });
      });
    });
    return { D: D, recs: recs, students: students };
  }

  /* path = {s, t, c, p} (ids, optional) */
  function levelOf(path) {
    if (path.p != null) return 'practice';
    if (path.c != null) return 'class';
    if (path.t != null) return 'teacher';
    if (path.s != null) return 'school';
    return 'all';
  }

  function resolve(I, path) {
    var D = I.D, out = { level: levelOf(path), path: path };
    var s = path.s != null ? D.schools.find(function (x) { return x.id === path.s; }) : null;
    var t = s && path.t != null ? s.teachers.find(function (x) { return x.id === path.t; }) : null;
    var c = t && path.c != null ? t.classes.find(function (x) { return x.id === path.c; }) : null;
    var p = c && path.p != null ? c.practices.find(function (x) { return x.id === path.p; }) : null;
    // invalid path -> trim to valid prefix
    if (path.s != null && !s) return resolve(I, {});
    if (path.t != null && !t) return resolve(I, { s: path.s });
    if (path.c != null && !c) return resolve(I, { s: path.s, t: path.t });
    if (path.p != null && !p) return resolve(I, { s: path.s, t: path.t, c: path.c });
    out.school = s; out.teacher = t; out.cls = c; out.practice = p;
    out.label = p ? p.title : c ? c.name : t ? t.name : s ? s.name : '全部學校';
    out.crumbs = [{ label: '全部學校', path: {} }];
    if (s) out.crumbs.push({ label: s.name, path: { s: s.id } });
    if (t) out.crumbs.push({ label: t.name, path: { s: s.id, t: t.id } });
    if (c) out.crumbs.push({ label: c.name, path: { s: s.id, t: t.id, c: c.id } });
    if (p) out.crumbs.push({ label: p.title, path: { s: s.id, t: t.id, c: c.id, p: p.id } });
    // children
    var kids = [];
    if (!s) D.schools.forEach(function (x) { kids.push({ label: x.name, sub: x.city + '・' + x.type + '・' + x.teachers.length + ' 位老師', path: { s: x.id } }); });
    else if (!t) s.teachers.forEach(function (x) { kids.push({ label: x.name, sub: x.classes.length + ' 個班級', path: { s: s.id, t: x.id } }); });
    else if (!c) t.classes.forEach(function (x) { kids.push({ label: x.name, sub: x.students.length + ' 位學生・' + x.practices.length + ' 份練習', path: { s: s.id, t: t.id, c: x.id } }); });
    else if (!p) c.practices.forEach(function (x) { kids.push({ label: x.title, sub: (x.skill === 'writing' ? '寫作' : '口說') + '・' + x.genre + '・' + x.startDate.slice(5).replace('-', '/') + '–' + x.endDate.slice(5).replace('-', '/'), path: { s: s.id, t: t.id, c: c.id, p: x.id } }); });
    out.children = kids;
    out.childZh = CHILD_ZH[out.level];
    out.records = filter(I, path);
    return out;
  }

  function filter(I, path) {
    return I.recs.filter(function (x) {
      return (path.s == null || x.s.id === path.s) && (path.t == null || x.t.id === path.t) &&
        (path.c == null || x.c.id === path.c) && (path.p == null || x.p.id === path.p);
    });
  }

  /* ---------- metrics ---------- */
  function compute(list) {
    var m = { n: list.length, completed: 0, inProgress: 0, notStarted: 0 };
    var done = [], pre = [], post = [];
    var crit = {}; CRIT.forEach(function (k) { crit[k] = { pre: [], post: [] }; });
    var cefrPre = BANDS.map(function () { return 0; }), cefrPost = BANDS.map(function () { return 0; });
    var up = 0, down = 0, improved = 0, mins = [], uniq = new Set();
    var scaf = []; // per index arrays
    list.forEach(function (x) {
      var r = x.r; uniq.add(r.studentId);
      if (r.status === 'completed') m.completed++; else if (r.status === 'in_progress') m.inProgress++; else m.notStarted++;
      if (r.scaffoldsPerActivity) r.scaffoldsPerActivity.forEach(function (v, i) { (scaf[i] = scaf[i] || []).push(v); });
      if (r.status === 'completed' && r.pre && r.post) {
        done.push(x);
        var a = score(r.pre), b = score(r.post);
        pre.push(a); post.push(b); if (b > a) improved++;
        CRIT.forEach(function (k) { crit[k].pre.push(r.pre[k]); crit[k].post.push(r.post[k]); });
        var i0 = BANDS.indexOf(r.pre.cefr), i1 = BANDS.indexOf(r.post.cefr);
        if (i0 >= 0) cefrPre[i0]++; if (i1 >= 0) cefrPost[i1]++;
        if (i1 > i0) up++; else if (i1 < i0) down++;
        mins.push(r.minutesSpent);
      }
    });
    m.uniqueStudents = uniq.size;
    m.nCmp = done.length;
    m.pre = mean(pre); m.post = mean(post);
    m.delta = m.post - m.pre;
    m.deltaPct = m.pre > 0 ? m.delta / m.pre : NaN;
    m.completionRate = m.n ? m.completed / m.n : NaN;
    m.cefrPre = cefrPre; m.cefrPost = cefrPost;
    m.cefrUp = up; m.cefrDown = down; m.cefrUpRate = m.nCmp ? up / m.nCmp : NaN;
    m.improvedRate = m.nCmp ? improved / m.nCmp : NaN;
    m.minutes = mean(mins);
    m.criteria = CRIT.map(function (k) {
      var a = mean(crit[k].pre), b = mean(crit[k].post);
      return { key: k, zh: CRIT_ZH[k], pre: a, post: b, delta: b - a };
    });
    var valid = m.criteria.filter(function (c) { return isFinite(c.delta); });
    m.bestCrit = valid.slice().sort(function (a, b) { return b.delta - a.delta; })[0] || null;
    m.weakCrit = valid.slice().sort(function (a, b) { return a.post - b.post; })[0] || null;
    m.scaffold = scaf.map(function (arr, i) { return { idx: i + 1, avg: mean(arr), n: arr.length }; })
      .filter(function (x) { return x.n >= 1; });
    if (m.scaffold.length >= 2) {
      m.scafFirst = m.scaffold[0].avg; m.scafLast = m.scaffold[m.scaffold.length - 1].avg;
      m.scafDrop = m.scafFirst > 0 ? (m.scafFirst - m.scafLast) / m.scafFirst : NaN;
    } else { m.scafFirst = m.scafLast = m.scaffold.length ? m.scaffold[0].avg : NaN; m.scafDrop = NaN; }
    m.points = done.map(function (x) { return { x: score(x.r.pre), y: score(x.r.post) }; });
    return m;
  }

  function childStats(I, node) {
    return node.children.map(function (k) {
      var m = compute(filter(I, k.path));
      return { label: k.label, sub: k.sub, path: k.path, m: m };
    });
  }

  /* students for class / practice level */
  function studentRows(node) {
    var by = new Map();
    node.records.forEach(function (x) {
      var id = x.r.studentId;
      if (!by.has(id)) by.set(id, { id: id, name: x.name, recs: [] });
      by.get(id).recs.push(x);
    });
    // include enrolled students without any record (class level)
    if (node.cls) node.cls.students.forEach(function (st) { if (!by.has(st.id)) by.set(st.id, { id: st.id, name: st.name, recs: [] }); });
    var rows = [];
    by.forEach(function (v) {
      var done = v.recs.filter(function (x) { return x.r.status === 'completed' && x.r.pre && x.r.post; });
      var pre = mean(done.map(function (x) { return score(x.r.pre); }));
      var post = mean(done.map(function (x) { return score(x.r.post); }));
      // latest completed record (by postDate) for CEFR change
      var last = done.slice().sort(function (a, b) { return (a.r.postDate || '').localeCompare(b.r.postDate || ''); }).pop();
      var total = v.recs.length, nDone = done.length;
      var ip = v.recs.filter(function (x) { return x.r.status === 'in_progress'; }).length;
      var status;
      if (total === 0) status = 'not_started';
      else if (nDone === total) status = 'completed';
      else if (nDone + ip === 0) status = 'not_started';
      else status = 'in_progress';
      var single = node.level === 'practice' ? v.recs[0] : null;
      rows.push({
        id: v.id, name: v.name, pre: pre, post: post, delta: post - pre,
        cefrPre: last ? last.r.pre.cefr : (single && single.r.pre ? single.r.pre.cefr : null),
        cefrPost: last ? last.r.post.cefr : null,
        done: nDone, total: total, status: status,
        progress: single ? single.r.activitiesDone + '/' + single.r.activityCount : nDone + '/' + total,
        minutes: v.recs.reduce(function (s, x) { return s + (x.r.minutesSpent || 0); }, 0)
      });
    });
    return rows;
  }

  function cefrUp(a, b) { return BANDS.indexOf(b) - BANDS.indexOf(a); }

  g.AEW_M = {
    CRIT: CRIT, CRIT_ZH: CRIT_ZH, BANDS: BANDS, LEVELS: LEVELS, LEVEL_ZH: LEVEL_ZH,
    score: score, mean: mean, r1: r1, pct: pct, signed1: signed1, cefrUp: cefrUp,
    build: build, resolve: resolve, filter: filter, compute: compute, childStats: childStats, studentRows: studentRows, levelOf: levelOf
  };
})(typeof window !== 'undefined' ? window : this);
