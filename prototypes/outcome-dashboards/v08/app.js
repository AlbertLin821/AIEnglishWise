/* 學生星圖：畫面組裝、下鑽與互動 */
(function () {
  'use strict';
  const A = window.AEW_AGG;
  const D = window.AEW_DATA;
  const M = A.build(D);
  const { f1, pc, nf, sgn, BANDS } = A;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  $('term').textContent = D.meta.term;
  $('demoNote').textContent = D.meta.note || '示範資料，非真實學生成績';

  const tip = $('tip');
  const sky = new window.AEW_Sky($('sky'), M.recs, {
    onHover(r, cx, cy) {
      if (!r) { tip.hidden = true; return; }
      const g = r.post - r.pre;
      tip.innerHTML = `<b>${esc(r.st.name)}</b><div class="where">${esc(r.s.name)}，${esc(r.c.name)}<br>${esc(r.p.title)}</div>
        <div class="sc"><span class="a">${f1(r.pre)}</span> → <span class="b">${f1(r.post)}</span> <small>（${sgn(g)} 分）</small></div>
        <div>CEFR ${r.r.pre.cefr} → ${r.r.post.cefr}${r.postBand > r.preBand ? '，升級' : ''}</div>
        ${state.lv === 'practice' ? '' : '<div class="hint">點一下，查看這份練習</div>'}`;
      tip.hidden = false;
      const w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = Math.min(cx + 16, window.innerWidth - w - 12) + 'px';
      tip.style.top = Math.min(cy + 16, window.innerHeight - h - 12) + 'px';
    },
    onClick(r) {
      go({ s: r.s.id, t: r.t.id, c: r.c.id, p: r.p.id }, [r.k]);
    },
  });

  const state = { sc: {}, lv: 'all', mode: 'scatter', phase: 'post', sortKey: 'delta', sortAsc: false, rows: [], pendingFocus: null, prev: null };

  /* ---------- 路由 ---------- */
  function parseHash() {
    const sc = {};
    (location.hash.slice(1) || '').split('&').forEach((kv) => {
      const [k, v] = kv.split('=');
      if (['s', 't', 'c', 'p'].includes(k) && v) sc[k] = Number(v);
    });
    // 驗證路徑有效
    if (sc.p && !M.nodes.practice[sc.p]) return {};
    if (sc.c && !M.nodes.class[sc.c]) return {};
    if (sc.t && !M.nodes.teacher[sc.t]) return {};
    if (sc.s && !M.nodes.school[sc.s]) return {};
    const deepest = sc.p ? M.nodes.practice[sc.p] : sc.c ? M.nodes.class[sc.c] : sc.t ? M.nodes.teacher[sc.t] : sc.s ? M.nodes.school[sc.s] : null;
    return deepest ? { ...deepest.path } : {};
  }
  const toHash = (sc) => ['s', 't', 'c', 'p'].filter((k) => sc[k]).map((k) => k + '=' + sc[k]).join('&');
  function go(sc, focus) {
    state.pendingFocus = focus || null;
    const h = toHash(sc);
    if (location.hash.slice(1) === h) render(); else location.hash = h;
  }
  window.addEventListener('hashchange', () => render());

  /* ---------- 數字動畫 ---------- */
  function tween(el, to, fmt, dur = 900) {
    const from = Number(el.dataset.v || 0);
    el.dataset.v = to;
    if (REDUCED || !Number.isFinite(to)) { el.textContent = fmt(to); return; }
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - t, 3);
      el.textContent = fmt(from + (to - from) * e);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ---------- 麵包屑與標題 ---------- */
  const LEVEL_ZH = { all: '平台總覽', school: '學校', teacher: '老師', class: '班級', practice: '練習' };
  function renderCrumbs(sc) {
    const items = [{ sc: {}, name: '全部學校' }];
    if (sc.s) items.push({ sc: { s: sc.s }, name: A.nodeName(M, 'school', sc.s) });
    if (sc.t) items.push({ sc: { s: sc.s, t: sc.t }, name: A.nodeName(M, 'teacher', sc.t) });
    if (sc.c) items.push({ sc: { s: sc.s, t: sc.t, c: sc.c }, name: A.nodeName(M, 'class', sc.c) });
    if (sc.p) items.push({ sc: { ...sc }, name: A.nodeName(M, 'practice', sc.p) });
    $('crumbs').innerHTML = items.map((it, i) => i === items.length - 1
      ? `<span class="cur" aria-current="page">${esc(it.name)}</span>`
      : `<a href="#${toHash(it.sc)}">${esc(it.name)}</a><i>›</i>`).join('');
  }
  function titleFor(sc, lv, m) {
    if (lv === 'all') return [`${D.meta.product} 平台總覽，${D.meta.term}`, `${D.schools.length} 所學校的學習成果`];
    if (lv === 'school') { const s = M.nodes.school[sc.s].node; return [`${s.city}，${s.type}，${s.teachers.length} 位英文老師`, s.name]; }
    if (lv === 'teacher') { const t = M.nodes.teacher[sc.t].node; return [`${A.nodeName(M, 'school', sc.s)}，帶 ${t.classes.length} 個班級`, t.name]; }
    if (lv === 'class') { const c = M.nodes.class[sc.c].node; return [`${A.nodeName(M, 'teacher', sc.t)}，${c.students.length} 位學生，${c.practices.length} 份練習`, c.name]; }
    const p = M.nodes.practice[sc.p].node;
    return [`${A.nodeName(M, 'class', sc.c)}，${p.skill === 'writing' ? '寫作' : '口說'}練習，${p.genre}，${p.startDate.replace(/-/g, '/')}–${p.endDate.slice(5).replace('-', '/')}，${p.activityCount} 個活動`, p.title];
  }

  /* ---------- 主繪製 ---------- */
  function render() {
    const sc = parseHash(); const lv = A.level(sc);
    const prevKey = toHash(state.sc);
    state.sc = sc; state.lv = lv;
    const rs = A.records(M, sc);
    const m = A.metrics(M, rs);
    const kids = A.children(M, sc);
    const rows = A.studentRows(M, sc);

    renderCrumbs(sc);
    const [kick, title] = titleFor(sc, lv, m);
    $('kicker').textContent = kick; $('title').textContent = title;
    document.title = `${title}｜AIEnglishWise 學生星圖`;

    // 主視覺
    const first = state.prev === null;
    sky.setScope(rs.map((x) => x.k), { pre: m.preAvg || 0, post: m.postAvg || 0 }, { rise: first && state.mode === 'scatter' });
    state.prev = prevKey;
    sky.setHighlight(null);
    sky.setFocus(state.pendingFocus); state.pendingFocus = null;
    $('skyN').textContent = `每顆星＝一筆完成前後測的練習紀錄，n = ${nf(m.completed)}`;

    // 右側指標
    tween($('bigPre'), m.preAvg, f1); tween($('bigPost'), m.postAvg, f1);
    $('gainPts').textContent = m.completed ? sgn(m.delta) + ' 分' : '—';
    $('gainPct').textContent = m.completed ? (m.pct >= 0 ? '+' : '') + pc(m.pct) : '—';
    $('gainPts').classList.toggle('neg', m.delta < 0); $('gainPct').classList.toggle('neg', m.delta < 0);
    $('bigNote').textContent = `只計完成前後測的紀錄（n = ${nf(m.completed)}），分數為四項向度平均，滿分 5 分`;
    tween($('compRate'), m.completionRate * 100, (v) => Math.round(v) + '%');
    $('ringFill').style.strokeDashoffset = 207.3 * (1 - m.completionRate);
    $('compDetail').innerHTML = `完成 ${nf(m.completed)} / ${nf(m.n)} 筆<br>進行中 ${nf(m.inProg)}，未開始 ${nf(m.notStarted)}`;
    tween($('upRate'), m.up1Rate * 100, (v) => Math.round(v) + '%');
    $('upDetail').textContent = `${nf(m.up1)} 筆紀錄的後測 CEFR 比前測高至少一級（n = ${nf(m.completed)}）`;
    tween($('students'), m.students, (v) => nf(Math.round(v)));
    $('studentDetail').textContent = `不重複學生數；平均每筆投入 ${Number.isFinite(m.minutes) ? Math.round(m.minutes) : 0} 分鐘`;

    renderInsight(A.insight(M, sc, m, kids, rows));
    renderCefr(m); renderRadar(m); renderScaffold(m);
    renderKids(lv, kids);
    renderRoster(lv, rows);
    if (!first) window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' });
  }

  /* AI 洞察：逐句浮現 */
  let insightTimer = null;
  function renderInsight(parts) {
    const el = $('insight'); clearTimeout(insightTimer);
    el.innerHTML = parts.map((p) => `<p>${p}</p>`).join('');
    if (REDUCED) return;
    const ps = [...el.children]; ps.forEach((p) => (p.style.opacity = 0));
    let i = 0;
    const next = () => { if (i >= ps.length) return; ps[i].style.transition = 'opacity .5s'; ps[i].style.opacity = 1; i++; insightTimer = setTimeout(next, 260); };
    insightTimer = setTimeout(next, 250);
  }

  /* CEFR 並排長條 */
  function renderCefr(m) {
    const W = 420, H = 210, L = 30, R = 10, T = 18, B = 34;
    const max = Math.max(1, ...m.cefrPre, ...m.cefrPost);
    const cw = (W - L - R) / 6, bw = Math.min(22, cw * 0.32);
    const y = (v) => H - B - (v / max) * (H - T - B);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="前測與後測 CEFR 各級筆數">`;
    s += `<defs><linearGradient id="gq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE6AA"/><stop offset="1" stop-color="#E9B451"/></linearGradient></defs>`;
    [0, 0.5, 1].forEach((f) => { const v = Math.round(max * f); s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(150,172,255,.1)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10" fill="#93A3CF">${v}</text>`; });
    BANDS.forEach((b, i) => {
      const cx = L + cw * (i + 0.5);
      const a = m.cefrPre[i], q = m.cefrPost[i];
      s += `<rect x="${cx - bw - 2}" y="${y(a)}" width="${bw}" height="${H - B - y(a)}" rx="3" fill="#8EA6E6" opacity=".75"><title>${b} 前測 ${a} 筆</title></rect>`;
      s += `<rect x="${cx + 2}" y="${y(q)}" width="${bw}" height="${H - B - y(q)}" rx="3" fill="url(#gq)"><title>${b} 後測 ${q} 筆</title></rect>`;
      if (a) s += `<text x="${cx - bw / 2 - 2}" y="${y(a) - 4}" text-anchor="middle" font-size="10" fill="#AFC2F2">${a}</text>`;
      if (q) s += `<text x="${cx + bw / 2 + 2}" y="${y(q) - 4}" text-anchor="middle" font-size="10" fill="#FFE6AA">${q}</text>`;
      s += `<text x="${cx}" y="${H - B + 20}" text-anchor="middle" font-size="15" font-family="Fraunces, serif" fill="#EEF2FF">${b}</text>`;
    });
    s += `</svg>`;
    $('cefrChart').innerHTML = s;
    // 找出後測主體的等級
    const modeIdx = (arr) => arr.indexOf(Math.max(...arr));
    $('cefrCap').innerHTML = m.completed
      ? `<span style="color:#8EA6E6">■</span> 前測 <span style="color:#F6C86B">■</span> 後測，n = ${nf(m.completed)}。最多人的等級從 ${BANDS[modeIdx(m.cefrPre)]} 移到 ${BANDS[modeIdx(m.cefrPost)]}，${pc(m.up1Rate)} 至少升一級`
      : '尚無完成前後測的紀錄';
  }

  /* 四項向度雷達 */
  function renderRadar(m) {
    const S = 210, c = S / 2, R = 60;
    const ang = (i) => -Math.PI / 2 + (i * Math.PI) / 2;
    const pt = (i, v) => [c + Math.cos(ang(i)) * R * (v / 5), c + Math.sin(ang(i)) * R * (v / 5)];
    let s = `<svg viewBox="0 0 ${S} ${S}" role="img" aria-label="四項向度前後測雷達圖">`;
    [1, 2, 3, 4, 5].forEach((v) => { s += `<polygon points="${[0, 1, 2, 3].map((i) => pt(i, v).join(',')).join(' ')}" fill="none" stroke="rgba(150,172,255,${v === 5 ? 0.25 : 0.1})"/>`; });
    [0, 1, 2, 3].forEach((i) => { const [x, y] = pt(i, 5); s += `<line x1="${c}" y1="${c}" x2="${x}" y2="${y}" stroke="rgba(150,172,255,.12)"/>`; });
    if (m.completed) {
      const poly = (k) => m.crit.map((cr, i) => pt(i, cr[k]).join(',')).join(' ');
      s += `<polygon points="${poly('pre')}" fill="rgba(142,166,230,.18)" stroke="#8EA6E6" stroke-width="1.4"/>`;
      s += `<polygon points="${poly('post')}" fill="rgba(246,200,107,.2)" stroke="#F6C86B" stroke-width="1.8" style="filter:drop-shadow(0 0 6px rgba(246,200,107,.6))"/>`;
      m.crit.forEach((cr, i) => { const [x, y] = pt(i, cr.post); s += `<circle cx="${x}" cy="${y}" r="2.6" fill="#FFE6AA"/>`; });
    }
    const short = ['內容', '複雜度', '準確度', '語用'];
    [0, 1, 2, 3].forEach((i) => {
      const [x, y] = pt(i, 5); const dx = Math.cos(ang(i)) * 20, dy = Math.sin(ang(i)) * 14;
      s += `<text x="${x + dx}" y="${y + dy + 4}" text-anchor="middle" font-size="12" fill="#C9D4F5">${short[i]}</text>`;
    });
    s += `</svg>`;
    $('radar').innerHTML = s;
    $('critList').innerHTML = m.crit.map((cr) => {
      const isBest = m.best && cr.key === m.best.key, isWeak = m.weakest && cr.key === m.weakest.key;
      const tag = [isBest ? `<span class="tag best">進步最多</span>` : '', isWeak ? `<span class="tag weak">後測最低，最需加強</span>` : ''].join('');
      return `<li><span class="nm">${cr.zh}</span><span class="val"><i>${f1(cr.pre)}</i> → <b>${f1(cr.post)}</b> <small>${m.completed ? sgn(cr.delta) : ''}</small></span>${tag}</li>`;
    }).join('');
  }

  /* 鷹架需求曲線 */
  function renderScaffold(m) {
    const sf = m.scaffold;
    const W = 380, H = 190, L = 28, R = 16, T = 22, B = 34;
    if (!sf.length) { $('scafChart').innerHTML = ''; $('scafSum').textContent = '這個範圍還沒有學生開始練習活動。'; return; }
    const x = (i) => (sf.length === 1 ? (L + W - R) / 2 : L + (i / (sf.length - 1)) * (W - L - R));
    const y = (v) => H - B - (v / 4) * (H - T - B);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="各活動平均鷹架數">`;
    s += `<defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(116,224,207,.35)"/><stop offset="1" stop-color="rgba(116,224,207,0)"/></linearGradient></defs>`;
    [0, 1, 2, 3, 4].forEach((v) => { s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(150,172,255,${v ? 0.08 : 0.2})"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="10" fill="#93A3CF">${v}</text>`; });
    const line = sf.map((p, i) => `${x(i)},${y(p.avg)}`).join(' ');
    s += `<polygon points="${x(0)},${y(0)} ${line} ${x(sf.length - 1)},${y(0)}" fill="url(#ga)"/>`;
    s += `<polyline points="${line}" fill="none" stroke="#74E0CF" stroke-width="2.2" style="filter:drop-shadow(0 0 5px rgba(116,224,207,.7))"/>`;
    sf.forEach((p, i) => {
      s += `<circle cx="${x(i)}" cy="${y(p.avg)}" r="3.6" fill="#050A1F" stroke="#74E0CF" stroke-width="2"><title>活動 ${i + 1}：平均 ${f1(p.avg)} 個鷹架（n = ${p.n}）</title></circle>`;
      s += `<text x="${x(i)}" y="${y(p.avg) - 10}" text-anchor="middle" font-size="11" font-family="Fraunces, serif" fill="#DCE4FF">${f1(p.avg)}</text>`;
      s += `<text x="${x(i)}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="#C9D4F5">活動 ${i + 1}</text>`;
      s += `<text x="${x(i)}" y="${H - B + 29}" text-anchor="middle" font-size="9.5" fill="#6F7FAE">n=${p.n}</text>`;
    });
    s += `</svg>`;
    $('scafChart').innerHTML = s;
    const a = sf[0].avg, b = sf[sf.length - 1].avg;
    $('scafSum').innerHTML = sf.length > 1
      ? `從活動 1 的 <b>${f1(a)}</b> 個降到活動 ${sf.length} 的 <b>${f1(b)}</b> 個（${b <= a ? '−' : '+'}${Math.abs(Math.round(((b - a) / a) * 100))}%）。提示越少，代表學生越能獨立寫出好句子。`
      : `目前只有活動 1 的資料，平均 <b>${f1(a)}</b> 個鷹架。`;
  }

  /* 下一層比較 */
  function renderKids(lv, kids) {
    const sec = $('kidsSec');
    if (!kids.length) { sec.hidden = true; return; }
    sec.hidden = false;
    const unit = { all: '學校', school: '老師', teacher: '班級', class: '練習' }[lv];
    $('kidsTitle').textContent = `各${unit}成果比較`;
    $('kidsCap').textContent = `依進步幅度排序。滑過一列，星圖只亮起該${unit}的星星；點一下往下看。`;
    const sorted = [...kids].sort((a, b) => (b.m.completed ? b.m.delta : -9) - (a.m.completed ? a.m.delta : -9));
    const pos = (v) => (Math.max(0, Math.min(5, v)) / 5) * 100;
    $('kids').innerHTML = sorted.map((k, i) => {
      const m = k.m, has = m.completed > 0;
      const p = pos(m.preAvg), q = pos(m.postAvg);
      const dumb = has ? `<div class="dumb"><div class="axis"></div><div class="bar" style="left:${Math.min(p, q)}%;width:${Math.abs(q - p)}%"></div>
        <span class="p" style="left:${p}%"></span><span class="q" style="left:${q}%"></span>
        <span class="lbl" style="left:${p - 3}%">${f1(m.preAvg)}</span><span class="lbl q2" style="left:${q + 3}%">${f1(m.postAvg)}</span></div>` : '<div class="dumb"><div class="axis"></div></div>';
      return `<button class="kid" data-i="${kids.indexOf(k)}">
        <span class="nm"><b>${esc(k.name)}${i === 0 && has && sorted.length > 1 ? '<span class="crown">進步最多</span>' : ''}</b><small>${esc(k.sub)}</small></span>
        ${dumb}
        <span class="gainv">${has ? sgn(m.delta) : '—'}<small>${has ? (m.pct >= 0 ? '+' : '') + pc(m.pct) : '尚無完成'}</small></span>
        <span class="meter"><i style="--w:${Math.round(m.completionRate * 100)}%"></i>${pc(m.completionRate)}</span>
        <span class="cefr">${has ? pc(m.up1Rate) : '—'}<small>${m.up1} 筆升級</small></span>
        <span class="cnt">${nf(m.n)}<small>n = ${nf(m.completed)}</small></span>
      </button>`;
    }).join('');
    $('kids').querySelectorAll('.kid').forEach((el) => {
      const k = kids[Number(el.dataset.i)];
      const keys = k.rs.map((x) => x.k);
      el.addEventListener('mouseenter', () => sky.setHighlight(keys));
      el.addEventListener('focus', () => sky.setHighlight(keys));
      el.addEventListener('mouseleave', () => sky.setHighlight(null));
      el.addEventListener('blur', () => sky.setHighlight(null));
      el.addEventListener('click', () => go(k.sc));
    });
  }

  /* 學生名單 */
  const STATUS_ORDER = { completed: 0, in_progress: 1, not_started: 2 };
  function renderRoster(lv, rows) {
    const sec = $('rosterSec');
    if (!rows.length) { sec.hidden = true; return; }
    sec.hidden = false;
    state.rows = rows;
    $('rosterTitle').textContent = lv === 'class' ? `學生名單，${rows.length} 位` : `本練習學生名單，${rows.length} 位`;
    $('rosterCap').textContent = lv === 'class'
      ? '班級層：每位學生在本班各份練習中已完成者的平均；CEFR 為最早一份前測到最近一份後測。滑過一位學生，星圖會標出他的星星。'
      : '滑過一位學生，星圖會標出他的星星。點欄位標題可排序。';
    drawRoster();
  }
  function drawRoster() {
    const k = state.sortKey, asc = state.sortAsc ? 1 : -1;
    const val = (r) => k === 'name' ? r.name : k === 'status' ? STATUS_ORDER[r.status] : k === 'cefr' ? (r.cefrTo ? BANDS.indexOf(r.cefrTo) - BANDS.indexOf(r.cefrFrom) : -9) : r[k];
    const rows = [...state.rows].sort((a, b) => {
      const va = val(a), vb = val(b);
      if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1;
      return (typeof va === 'string' ? va.localeCompare(vb, 'zh-Hant') : va - vb) * asc;
    });
    document.querySelectorAll('.roster-table th').forEach((th) => {
      th.classList.toggle('sorted', th.dataset.sort === k); th.classList.toggle('asc', th.dataset.sort === k && state.sortAsc);
    });
    $('roster').innerHTML = rows.map((r) => {
      const d = r.delta;
      const dc = d == null ? '<span class="mute">—</span>' : `<span class="dcell ${d < 0 ? 'neg' : ''}"><i style="width:${Math.min(60, Math.abs(d) * 40)}px"></i>${sgn(d)}</span>`;
      const up = r.cefrTo && BANDS.indexOf(r.cefrTo) > BANDS.indexOf(r.cefrFrom);
      const cefr = r.cefrFrom ? (r.cefrTo ? `<span class="cefrchg">${r.cefrFrom} → <span class="${up ? 'up' : ''}">${r.cefrTo}</span>${up ? ' ↑' : ''}</span>` : `<span class="cefrchg">${r.cefrFrom} → <span class="mute">尚未後測</span></span>`) : '<span class="mute">—</span>';
      return `<tr data-id="${r.id}"><td class="nm">${esc(r.name)}</td><td><span class="pill ${r.status}">${r.statusText}</span></td>
        <td class="num">${r.pre == null ? '—' : f1(r.pre)}</td><td class="num">${r.post == null ? '—' : f1(r.post)}</td>
        <td class="num">${dc}</td><td>${cefr}</td><td class="num">${r.minutes} 分鐘</td></tr>`;
    }).join('');
    const byId = new Map(state.rows.map((r) => [String(r.id), r]));
    $('roster').querySelectorAll('tr').forEach((tr) => {
      tr.addEventListener('mouseenter', () => sky.setFocus(byId.get(tr.dataset.id).keys));
      tr.addEventListener('mouseleave', () => sky.setFocus(null));
    });
  }
  document.querySelectorAll('.roster-table th').forEach((th) => th.addEventListener('click', () => {
    if (state.sortKey === th.dataset.sort) state.sortAsc = !state.sortAsc;
    else { state.sortKey = th.dataset.sort; state.sortAsc = th.dataset.sort === 'name' || th.dataset.sort === 'status'; }
    drawRoster();
  }));

  /* ---------- 控制列 ---------- */
  $('modeSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    state.mode = b.dataset.mode;
    $('modeSeg').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    $('phaseSeg').hidden = state.mode !== 'cluster';
    if (state.mode === 'cluster') { setPhase('pre'); sky.setMode('cluster'); setTimeout(() => state.mode === 'cluster' && setPhase('post'), REDUCED ? 0 : 1500); }
    else sky.setMode('scatter');
  });
  function setPhase(ph) {
    state.phase = ph;
    $('phaseSeg').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.phase === ph));
    sky.setPhase(ph);
  }
  $('phaseSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setPhase(b.dataset.phase); });
  $('replay').addEventListener('click', () => {
    if (state.mode === 'scatter') sky.rise();
    else { setPhase('pre'); setTimeout(() => state.mode === 'cluster' && setPhase('post'), REDUCED ? 0 : 1200); }
  });

  render();
})();
