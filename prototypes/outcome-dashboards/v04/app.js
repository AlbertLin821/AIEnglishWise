(function () {
  'use strict';

  const DATA = window.AEW_DATA;
  if (!DATA || !Array.isArray(DATA.schools)) {
    document.body.innerHTML = '<div style="padding:40px;font-family:sans-serif;">無法載入學習成效資料（../shared/data.js）。</div>';
    return;
  }

  const CRITERIA = DATA.meta.criteria; // task, complexity, accuracy, pragmatics
  const CEFR_BANDS = DATA.meta.cefrBands; // ['A1','A2','B1','B2','C1','C2']
  const CEFR_IDX = Object.fromEntries(CEFR_BANDS.map((b, i) => [b, i]));

  const LEVEL_META = {
    root: { zh: '平台總覽', nextZh: '學校', ringLabel: '中心' },
    school: { zh: '學校', nextZh: '老師', ringLabel: '第一環 · 學校' },
    teacher: { zh: '老師', nextZh: '班級', ringLabel: '第二環 · 老師' },
    class: { zh: '班級', nextZh: '練習', ringLabel: '第三環 · 班級' },
    practice: { zh: '練習', nextZh: null, ringLabel: '第四環 · 練習' }
  };

  // --- Formatting Helpers ---
  const fmtScore = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : v.toFixed(1));
  const fmtDelta = (v) => {
    if (v === null || v === undefined || Number.isNaN(v)) return '—';
    const sign = v > 0.049 ? '+' : '';
    return `${sign}${v.toFixed(1)}`;
  };
  const fmtPct = (v) => (v === null || v === undefined || Number.isNaN(v) ? '—' : `${Math.round(v)}%`);
  const fmtSignedPct = (v) => {
    if (v === null || v === undefined || Number.isNaN(v)) return '—';
    const rounded = Math.round(v);
    return `${rounded > 0 ? '+' : ''}${rounded}%`;
  };

  // Continuous color scale for score improvement (delta = postMean - preMean)
  const gainColorScale = d3.scaleLinear()
    .domain([-0.2, 0.0, 0.25, 0.5, 0.75, 1.0])
    .range(['#dc2626', '#cbd5e1', '#60a5fa', '#0ea5e9', '#10b981', '#047857'])
    .clamp(true);

  function getGainColor(gain) {
    if (gain === null || gain === undefined || Number.isNaN(gain)) return '#e2e8f0';
    return gainColorScale(gain);
  }

  function getDeltaClass(gain) {
    if (gain === null || gain === undefined) return 'mid';
    if (gain >= 0.5) return 'up';
    if (gain >= 0.2) return 'mid';
    if (gain > 0) return 'warn';
    return 'down';
  }

  function getContrastText(hexColor) {
    const c = d3.color(hexColor);
    if (!c) return '#0f172a';
    const lum = (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
    return lum < 0.58 ? '#ffffff' : '#0f172a';
  }

  // --- Data Aggregation Engine (Strictly following SPEC.md) ---
  function recordMean(scoreObj) {
    if (!scoreObj) return null;
    let sum = 0;
    for (let i = 0; i < CRITERIA.length; i++) {
      sum += scoreObj[CRITERIA[i].key];
    }
    return sum / CRITERIA.length;
  }

  function computeMetrics(records, uniqueStudentSet) {
    const totalCount = records.length;
    let completedCount = 0;
    let inProgressCount = 0;
    let notStartedCount = 0;
    let totalMinutes = 0;
    let minutesN = 0;

    let preSum = 0;
    let postSum = 0;
    const critPreSums = { task: 0, complexity: 0, accuracy: 0, pragmatics: 0 };
    const critPostSums = { task: 0, complexity: 0, accuracy: 0, pragmatics: 0 };

    const cefrPre = Object.fromEntries(CEFR_BANDS.map((b) => [b, 0]));
    const cefrPost = Object.fromEntries(CEFR_BANDS.map((b) => [b, 0]));
    let cefrUp1Plus = 0;
    let cefrUp2Plus = 0;
    let cefrSame = 0;
    let cefrDown = 0;

    // Scaffolding sums across activities (using completed records for cohort consistency, fallback to started if 0 completed)
    const scafSumsCompleted = [];
    const scafCountsCompleted = [];
    const scafSumsStarted = [];
    const scafCountsStarted = [];

    // Writing vs Speaking breakdown (completed only for score comparison)
    const bySkill = {
      writing: { total: 0, completed: 0, preSum: 0, postSum: 0 },
      speaking: { total: 0, completed: 0, preSum: 0, postSum: 0 }
    };

    const scatterPoints = [];

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      const r = rec.result;
      const skillBucket = bySkill[rec.skill] || bySkill.writing;
      skillBucket.total++;

      if (typeof r.minutesSpent === 'number') {
        totalMinutes += r.minutesSpent;
        minutesN++;
      }

      if (r.status === 'completed' && r.pre && r.post) {
        completedCount++;
        skillBucket.completed++;

        const pMean = recordMean(r.pre);
        const qMean = recordMean(r.post);
        preSum += pMean;
        postSum += qMean;
        skillBucket.preSum += pMean;
        skillBucket.postSum += qMean;

        for (let k = 0; k < CRITERIA.length; k++) {
          const key = CRITERIA[k].key;
          critPreSums[key] += r.pre[key];
          critPostSums[key] += r.post[key];
        }

        if (cefrPre[r.pre.cefr] !== undefined) cefrPre[r.pre.cefr]++;
        if (cefrPost[r.post.cefr] !== undefined) cefrPost[r.post.cefr]++;

        const diff = (CEFR_IDX[r.post.cefr] ?? 0) - (CEFR_IDX[r.pre.cefr] ?? 0);
        if (diff >= 1) cefrUp1Plus++;
        if (diff >= 2) cefrUp2Plus++;
        if (diff === 0) cefrSame++;
        if (diff < 0) cefrDown++;

        if (Array.isArray(r.scaffoldsPerActivity)) {
          for (let a = 0; a < r.scaffoldsPerActivity.length; a++) {
            scafSumsCompleted[a] = (scafSumsCompleted[a] || 0) + r.scaffoldsPerActivity[a];
            scafCountsCompleted[a] = (scafCountsCompleted[a] || 0) + 1;
          }
        }

        scatterPoints.push({
          pre: pMean,
          post: qMean,
          gain: qMean - pMean,
          studentName: rec.studentName,
          practiceTitle: rec.practiceTitle
        });
      } else if (r.status === 'in_progress') {
        inProgressCount++;
        if (Array.isArray(r.scaffoldsPerActivity)) {
          for (let a = 0; a < r.scaffoldsPerActivity.length; a++) {
            scafSumsStarted[a] = (scafSumsStarted[a] || 0) + r.scaffoldsPerActivity[a];
            scafCountsStarted[a] = (scafCountsStarted[a] || 0) + 1;
          }
        }
      } else {
        notStartedCount++;
      }
    }

    const completionRate = totalCount > 0 ? (completedCount / totalCount) * 100 : 0;
    const preMean = completedCount > 0 ? preSum / completedCount : null;
    const postMean = completedCount > 0 ? postSum / completedCount : null;
    const gain = preMean !== null && postMean !== null ? postMean - preMean : null;
    const gainPct = preMean && gain !== null ? (gain / preMean) * 100 : null;

    const criteriaStats = CRITERIA.map((c) => {
      const pre = completedCount > 0 ? critPreSums[c.key] / completedCount : null;
      const post = completedCount > 0 ? critPostSums[c.key] / completedCount : null;
      const delta = pre !== null && post !== null ? post - pre : null;
      return { key: c.key, zh: c.zh, en: c.en, pre, post, delta };
    });

    let bestCriterion = null;
    let weakestCriterion = null;
    if (completedCount > 0) {
      bestCriterion = criteriaStats.reduce((best, cur) => (cur.delta > best.delta ? cur : best), criteriaStats[0]);
      // Weakest: lowest post score (tie-break by smallest delta)
      weakestCriterion = criteriaStats.reduce(
        (weak, cur) => (cur.post < weak.post - 0.01 || (Math.abs(cur.post - weak.post) <= 0.01 && cur.delta < weak.delta) ? cur : weak),
        criteriaStats[0]
      );
    }

    const cefrUpRate = completedCount > 0 ? (cefrUp1Plus / completedCount) * 100 : 0;

    // Scaffolding trend (prefer completed cohort; if none, use started)
    const useCompletedScaf = scafCountsCompleted.length > 0;
    const sSums = useCompletedScaf ? scafSumsCompleted : scafSumsStarted;
    const sCnts = useCompletedScaf ? scafCountsCompleted : scafCountsStarted;
    const scaffolds = [];
    for (let a = 0; a < sSums.length; a++) {
      if (sCnts[a] > 0) {
        scaffolds.push({
          activity: a + 1,
          avg: sSums[a] / sCnts[a],
          n: sCnts[a]
        });
      }
    }

    const scafStart = scaffolds.length ? scaffolds[0].avg : null;
    const scafEnd = scaffolds.length > 1 ? scaffolds[scaffolds.length - 1].avg : scafStart;
    const scafDropPct = scafStart && scafEnd !== null && scafStart > 0 ? ((scafEnd - scafStart) / scafStart) * 100 : null;

    const finalizeSkill = (sk) => ({
      total: sk.total,
      completed: sk.completed,
      preMean: sk.completed > 0 ? sk.preSum / sk.completed : null,
      postMean: sk.completed > 0 ? sk.postSum / sk.completed : null,
      gain: sk.completed > 0 ? (sk.postSum - sk.preSum) / sk.completed : null
    });

    return {
      totalCount,
      uniqueStudents: uniqueStudentSet.size,
      completedCount,
      inProgressCount,
      notStartedCount,
      completionRate,
      avgMinutes: minutesN > 0 ? Math.round(totalMinutes / minutesN) : 0,
      preMean,
      postMean,
      gain,
      gainPct,
      criteriaStats,
      bestCriterion,
      weakestCriterion,
      cefrPre,
      cefrPost,
      cefrUp1Plus,
      cefrUp2Plus,
      cefrSame,
      cefrDown,
      cefrUpRate,
      scaffolds,
      scafCohortCount: useCompletedScaf ? completedCount : inProgressCount,
      scafStart,
      scafEnd,
      scafDropPct,
      writing: finalizeSkill(bySkill.writing),
      speaking: finalizeSkill(bySkill.speaking),
      scatterPoints
    };
  }

  // Build full annotated tree
  function buildHierarchyTree() {
    const allRecords = [];
    const allStudents = new Set();

    const schoolNodes = DATA.schools.map((school) => {
      const schoolRecords = [];
      const schoolStudents = new Set();

      const teacherNodes = school.teachers.map((teacher) => {
        const teacherRecords = [];
        const teacherStudents = new Set();

        const classNodes = teacher.classes.map((cls) => {
          const studentMap = new Map(cls.students.map((s) => [s.id, s.name]));
          const classRecords = [];
          const classStudents = new Set(cls.students.map((s) => `c${cls.id}-s${s.id}`));

          const practiceNodes = cls.practices.map((prac) => {
            const pracRecords = [];
            const pracStudents = new Set();

            for (let i = 0; i < prac.results.length; i++) {
              const res = prac.results[i];
              const sKey = `c${cls.id}-s${res.studentId}`;
              const item = {
                result: res,
                studentId: res.studentId,
                studentName: studentMap.get(res.studentId) || `學生 #${res.studentId}`,
                practiceId: prac.id,
                practiceTitle: prac.title,
                skill: prac.skill,
                genre: prac.genre,
                className: cls.name,
                teacherName: teacher.name,
                schoolName: school.name
              };
              pracRecords.push(item);
              pracStudents.add(sKey);
              classRecords.push(item);
              teacherRecords.push(item);
              teacherStudents.add(sKey);
              schoolRecords.push(item);
              schoolStudents.add(sKey);
              allRecords.push(item);
              allStudents.add(sKey);
            }

            return {
              uid: `practice-${prac.id}`,
              level: 'practice',
              name: prac.title,
              shortName: prac.title.replace(/^[^：]+：/, ''),
              subtitle: `${prac.skill === 'writing' ? '寫作練習' : '口說練習'} · ${prac.genre}`,
              metaPills: [
                prac.skill === 'writing' ? '✍️ 英文寫作' : '🎙️ 英文口說',
                prac.genre,
                `活動數 ${prac.activityCount}`,
                `${prac.startDate} ~ ${prac.endDate}`
              ],
              raw: { school, teacher, classObj: cls, practice: prac },
              records: pracRecords,
              metrics: computeMetrics(pracRecords, pracStudents)
            };
          });

          return {
            uid: `class-${cls.id}`,
            level: 'class',
            name: cls.name,
            shortName: cls.name.replace(/^高[一二三]\s*/, ''),
            subtitle: `${cls.grade} · ${cls.students.length} 位學生 · ${cls.practices.length} 份練習`,
            metaPills: [cls.grade, `${cls.students.length} 位學生`, `${cls.practices.length} 份練習卷`, teacher.name],
            raw: { school, teacher, classObj: cls },
            records: classRecords,
            metrics: computeMetrics(classRecords, classStudents),
            children: practiceNodes
          };
        });

        return {
          uid: `teacher-${teacher.id}`,
          level: 'teacher',
          name: teacher.name,
          shortName: teacher.name.replace(/\s*老師$/, ''),
          subtitle: `${school.name} · 任教 ${teacher.classes.length} 個班級`,
          metaPills: [school.name, `${teacher.classes.length} 個班級`, `${teacherStudents.size} 位不重複學生`],
          raw: { school, teacher },
          records: teacherRecords,
          metrics: computeMetrics(teacherRecords, teacherStudents),
          children: classNodes
        };
      });

      return {
        uid: `school-${school.id}`,
        level: 'school',
        name: school.name,
        shortName: school.name.replace(/^[台臺][北中]市[私公]立/, '').replace(/高級中學$/, '高中'),
        subtitle: `${school.city} · ${school.type}`,
        metaPills: [school.city, school.type, `${school.teachers.length} 位教師`, `${schoolStudents.size} 位學生`],
        raw: { school },
        records: schoolRecords,
        metrics: computeMetrics(schoolRecords, schoolStudents),
        children: teacherNodes
      };
    });

    return {
      uid: 'root',
      level: 'root',
      name: '全部學校（平台總覽）',
      shortName: '全部學校',
      subtitle: `${DATA.schools.length} 所高中 · ${DATA.meta.term}`,
      metaPills: [`${DATA.schools.length} 所學校`, `${allStudents.size} 位學生`, `${allRecords.length} 筆練習紀錄`],
      raw: {},
      records: allRecords,
      metrics: computeMetrics(allRecords, allStudents),
      children: schoolNodes
    };
  }

  const treeData = buildHierarchyTree();

  // Build D3 partition hierarchy once
  const rootH = d3.hierarchy(treeData)
    .sum((d) => (d.children && d.children.length ? 0 : d.metrics.totalCount))
    .sort((a, b) => b.value - a.value);

  d3.partition().size([2 * Math.PI, rootH.height + 1])(rootH);

  // Lookup map by uid
  const nodeByUid = new Map();
  const allHierarchyNodes = [];
  rootH.each((n) => {
    nodeByUid.set(n.data.uid, n);
    allHierarchyNodes.push(n);
  });

  // --- App State ---
  const state = {
    focusNode: rootH,
    viewMode: 'sunburst', // 'sunburst' | 'treemap'
    childSort: 'gain_desc',
    studentFilter: 'all',
    studentSearch: '',
    studentSort: 'gain_desc'
  };

  // --- Dynamic AI Insight Generator (adapts to every level & actual numbers) ---
  function generateAiInsight(hNode) {
    const d = hNode.data;
    const m = hNode.data.metrics;
    const compPct = fmtPct(m.completionRate);

    if (m.completedCount === 0) {
      return `${d.name} 目前尚無已完成前後測的練習紀錄（共 ${m.totalCount} 筆參與），待學生完成後測後系統將自動產出前後測成效與向度分析。`;
    }

    const preStr = fmtScore(m.preMean);
    const postStr = fmtScore(m.postMean);
    const gainStr = fmtDelta(m.gain);
    const gainPctStr = fmtSignedPct(m.gainPct);
    const bestZh = m.bestCriterion ? m.bestCriterion.zh : '—';
    const bestDelta = m.bestCriterion ? fmtDelta(m.bestCriterion.delta) : '—';
    const weakZh = m.weakestCriterion ? m.weakestCriterion.zh : '—';
    const weakPost = m.weakestCriterion ? fmtScore(m.weakestCriterion.post) : '—';
    const cefrUpPct = fmtPct(m.cefrUpRate);

    let scafPhrase = '';
    if (m.scafStart !== null && m.scafEnd !== null && m.scafDropPct !== null) {
      const dropAbs = Math.abs(Math.round(m.scafDropPct));
      if (m.scafEnd < m.scafStart) {
        scafPhrase = `AI 鷹架平均提示數由活動一的 <strong>${fmtScore(m.scafStart)} 個</strong>降至末段活動的 <strong>${fmtScore(m.scafEnd)} 個</strong>（依賴下降 <strong>${dropAbs}%</strong>），顯示學習自主性穩定建立。`;
      } else {
        scafPhrase = `AI 鷹架需求維持在 <strong>${fmtScore(m.scafStart)} → ${fmtScore(m.scafEnd)} 個</strong>，建議持續觀察高難度活動的引導支援。`;
      }
    }

    let levelTail = '';
    const children = hNode.children || [];
    if (d.level === 'root' && children.length) {
      const topChild = [...children].sort((a, b) => (b.data.metrics.gain ?? -9) - (a.data.metrics.gain ?? -9))[0];
      levelTail = `跨校比較中以「<strong>${topChild.data.shortName}</strong>」進步幅度最為突出（<strong>${fmtDelta(topChild.data.metrics.gain)} 分</strong>）；`;
    } else if (d.level === 'school' && children.length) {
      const topT = [...children].sort((a, b) => (b.data.metrics.gain ?? -9) - (a.data.metrics.gain ?? -9))[0];
      levelTail = `校內教師群以「<strong>${topT.data.name}</strong>」所帶班級平均進步最多（<strong>${fmtDelta(topT.data.metrics.gain)} 分</strong>）；`;
    } else if (d.level === 'teacher' && children.length) {
      const topC = [...children].sort((a, b) => (b.data.metrics.gain ?? -9) - (a.data.metrics.gain ?? -9))[0];
      levelTail = `任教班級中以「<strong>${topC.data.name}</strong>」成長領先（<strong>${fmtDelta(topC.data.metrics.gain)} 分</strong>）；`;
    } else if (d.level === 'class' && children.length) {
      const topP = [...children].sort((a, b) => (b.data.metrics.gain ?? -9) - (a.data.metrics.gain ?? -9))[0];
      levelTail = `班上共 ${m.uniqueStudents} 位學生，其中「<strong>${topP.data.shortName}</strong>」練習進步幅度最佳（<strong>${fmtDelta(topP.data.metrics.gain)} 分</strong>）；`;
    } else if (d.level === 'practice') {
      const skillText = d.raw.practice.skill === 'writing' ? '寫作' : '口說';
      levelTail = `本份「${d.raw.practice.genre}」${skillText}任務平均耗時 <strong>${m.avgMinutes} 分鐘</strong>；`;
    }

    const scopeIntro = d.level === 'root'
      ? `全平台 <strong>${m.uniqueStudents} 位</strong>學生（共 ${m.totalCount} 筆練習人次）中，有 <strong>${compPct}</strong> 完成完整前後測`
      : d.level === 'practice'
        ? `本練習共 <strong>${m.totalCount} 位</strong>班級學生參與，完成率達 <strong>${compPct}</strong>（n=${m.completedCount}）`
        : `<strong>${d.name}</strong>涵蓋 <strong>${m.uniqueStudents} 位</strong>不重複學生（${m.totalCount} 筆練習人次），整體完成率 <strong>${compPct}</strong>`;

    return `${scopeIntro}。整體平均成績從前測 <strong>${preStr} 分</strong>提升至後測 <strong>${postStr} 分</strong>（進步 <strong>${gainStr} 分 / ${gainPctStr}</strong>），共有 <strong>${m.cefrUp1Plus} 人次（${cefrUpPct}）</strong>至少晉升一個 CEFR 等級。四項向度中以「<strong>${bestZh}</strong>」成長最亮眼（<strong>${bestDelta} 分</strong>），而「<strong>${weakZh}</strong>」後測均分為 <strong>${weakPost} 分</strong>，為後續教學可優先補強焦點。${levelTail}${scafPhrase}`;
  }

  // --- Floating Tooltip ---
  const tooltipEl = document.getElementById('tooltip');
  function showTooltip(event, hNode) {
    const d = hNode.data;
    const m = d.metrics;
    const canDrill = d.level !== 'practice' || state.focusNode !== hNode;
    tooltipEl.innerHTML = `
      <div class="tt-level">${LEVEL_META[d.level].zh}</div>
      <div class="tt-title">${d.name}</div>
      <div class="tt-grid">
        <span class="tt-k">參與人次 / 學生</span>
        <span class="tt-v">${m.totalCount} 筆 / ${m.uniqueStudents} 人</span>
        <span class="tt-k">完成率</span>
        <span class="tt-v">${fmtPct(m.completionRate)} (${m.completedCount} 筆)</span>
        <span class="tt-k">前測 → 後測</span>
        <span class="tt-v">${fmtScore(m.preMean)} → ${fmtScore(m.postMean)}</span>
        <span class="tt-k">進步幅度</span>
        <span class="tt-v" style="color:#6ee7b7">${fmtDelta(m.gain)} 分 (${fmtSignedPct(m.gainPct)})</span>
        <span class="tt-k">CEFR 至少升一級</span>
        <span class="tt-v">${m.cefrUp1Plus} 筆 (${fmtPct(m.cefrUpRate)})</span>
      </div>
      ${canDrill ? '<div class="tt-hint">點擊即放大下鑽並更新右側指標 →</div>' : ''}
    `;
    tooltipEl.classList.add('visible');
    moveTooltip(event);
  }

  function moveTooltip(event) {
    const pad = 14;
    const rect = tooltipEl.getBoundingClientRect();
    let x = event.clientX + pad;
    let y = event.clientY + pad;
    if (x + rect.width > window.innerWidth - 10) x = event.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 10) y = event.clientY - rect.height - pad;
    tooltipEl.style.left = `${x}px`;
    tooltipEl.style.top = `${y}px`;
  }

  function hideTooltip() {
    tooltipEl.classList.remove('visible');
  }

  function updateLegendPointer(gain) {
    const pointer = document.getElementById('legend-pointer');
    const valEl = document.getElementById('legend-current-val');
    if (gain === null || gain === undefined || Number.isNaN(gain)) {
      pointer.style.opacity = '0';
      valEl.textContent = '—';
      return;
    }
    const pct = Math.max(0, Math.min(100, ((gain - (-0.2)) / (1.0 - (-0.2))) * 100));
    pointer.style.left = `${pct}%`;
    pointer.style.opacity = '1';
    valEl.textContent = `${fmtDelta(gain)} 分`;
  }

  // --- Sunburst Visualization (D3 v7 Zoomable Partition) ---
  const vizCanvas = document.getElementById('viz-canvas');
  let sunburstState = null;

  function computeSunburstCoords(focusNode, maxR) {
    const centerR = maxR * 0.255;
    const yBase = focusNode.data.level === 'practice' ? 3 : focusNode.depth;
    const maxRings = focusNode.data.level === 'practice' ? 1 : Math.max(1, 4 - focusNode.depth);
    const ringW = (maxR - centerR) / maxRings;
    const span = focusNode.x1 - focusNode.x0 || 1e-6;

    const toR = (ry) => {
      if (ry <= 0) return 0;
      if (ry <= 1) return centerR;
      return centerR + (ry - 1) * ringW;
    };

    const mapTarget = (d) => {
      const tx0 = Math.max(0, Math.min(1, (d.x0 - focusNode.x0) / span)) * 2 * Math.PI;
      const tx1 = Math.max(0, Math.min(1, (d.x1 - focusNode.x0) / span)) * 2 * Math.PI;
      const ry0 = Math.max(0, d.y0 - yBase);
      const ry1 = Math.max(0, d.y1 - yBase);
      return {
        x0: tx0,
        x1: tx1,
        r0: toR(ry0),
        r1: toR(ry1)
      };
    };

    return { centerR, mapTarget };
  }

  function initSunburst() {
    vizCanvas.querySelectorAll('svg').forEach((el) => el.remove());

    const size = 680;
    const maxR = size * 0.465;

    const svg = d3.select(vizCanvas)
      .append('svg')
      .attr('viewBox', `${-size / 2} ${-size / 2} ${size} ${size}`)
      .attr('aria-label', '階層探索旭日圖');

    // Subtle astrolabe compass backdrop rings
    const backdrop = svg.append('g').attr('class', 'astrolabe-backdrop').attr('pointer-events', 'none');
    [0.255, 0.44, 0.625, 0.81, 0.995].forEach((f) => {
      backdrop.append('circle')
        .attr('r', maxR * f)
        .attr('fill', 'none')
        .attr('stroke', '#1e3a8a')
        .attr('stroke-opacity', 0.06)
        .attr('stroke-dasharray', '3,5');
    });

    const { centerR, mapTarget } = computeSunburstCoords(state.focusNode, maxR);
    allHierarchyNodes.forEach((d) => {
      d.current = mapTarget(d);
    });

    const arcGen = d3.arc()
      .startAngle((d) => d.x0)
      .endAngle((d) => d.x1)
      .padAngle((d) => Math.min((d.x1 - d.x0) / 2, 0.004))
      .padRadius(maxR * 0.5)
      .innerRadius((d) => Math.max(0, d.r0))
      .outerRadius((d) => Math.max(0, d.r1 - 1.5));

    const gArcs = svg.append('g');
    const paths = gArcs.selectAll('path')
      .data(allHierarchyNodes.filter((d) => d.depth > 0))
      .join('path')
      .attr('class', 'sunburst-arc')
      .attr('fill', (d) => getGainColor(d.data.metrics.gain))
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 1.2)
      .attr('fill-opacity', (d) => (arcIsVisible(d.current, centerR) ? 0.94 : 0))
      .attr('pointer-events', (d) => (arcIsVisible(d.current, centerR) ? 'auto' : 'none'))
      .attr('d', (d) => arcGen(d.current))
      .on('mouseenter', function (event, d) {
        d3.select(this).attr('stroke', '#1e3a8a').attr('stroke-width', 2.4).raise();
        // Subtle lineage highlight
        const ancestors = new Set(d.ancestors().map((a) => a.data.uid));
        const descendants = new Set(d.descendants().map((a) => a.data.uid));
        paths.attr('fill-opacity', (n) => {
          if (!arcIsVisible(n.current, centerR)) return 0;
          return ancestors.has(n.data.uid) || descendants.has(n.data.uid) ? 1 : 0.45;
        });
        updateLegendPointer(d.data.metrics.gain);
        showTooltip(event, d);
      })
      .on('mousemove', (event) => moveTooltip(event))
      .on('mouseleave', function () {
        d3.select(this).attr('stroke', '#ffffff').attr('stroke-width', 1.2);
        paths.attr('fill-opacity', (n) => (arcIsVisible(n.current, centerR) ? 0.94 : 0));
        updateLegendPointer(state.focusNode.data.metrics.gain);
        hideTooltip();
      })
      .on('click', (event, d) => {
        event.stopPropagation();
        hideTooltip();
        drillTo(d);
      });

    // Labels layer
    const gLabels = svg.append('g')
      .attr('pointer-events', 'none')
      .attr('text-anchor', 'middle');

    const labels = gLabels.selectAll('text')
      .data(allHierarchyNodes.filter((d) => d.depth > 0))
      .join('text')
      .attr('dy', '0.35em')
      .style('font-size', (d) => (d.depth === 1 ? '12.5px' : d.depth === 2 ? '11px' : '10px'))
      .style('font-weight', (d) => (d.depth <= 2 ? '700' : '600'))
      .attr('fill', (d) => getContrastText(getGainColor(d.data.metrics.gain)))
      .attr('fill-opacity', (d) => (labelIsVisible(d.current, centerR) ? 1 : 0))
      .attr('transform', (d) => labelTransform(d.current))
      .text((d) => formatArcLabel(d, d.current));

    // Center Hub
    const centerGroup = svg.append('g')
      .attr('class', 'sunburst-center')
      .on('click', () => {
        if (state.focusNode.parent) {
          drillTo(state.focusNode.parent);
        }
      });

    centerGroup.append('circle')
      .attr('class', 'sunburst-center-bg')
      .attr('r', centerR - 3)
      .attr('fill', '#ffffff')
      .attr('stroke', '#cbd5e1')
      .attr('stroke-width', 2);

    const centerContent = centerGroup.append('g').attr('text-anchor', 'middle');
    const cLevelText = centerContent.append('text').attr('y', -40).style('font-size', '11px').style('font-weight', '700').attr('fill', '#1e3a8a');
    const cNameText = centerContent.append('text').attr('y', -18).style('font-size', '15px').style('font-weight', '800').attr('fill', '#0f172a');
    const cScoreText = centerContent.append('text').attr('y', 12).style('font-size', '21px').style('font-weight', '800').style('font-family', 'JetBrains Mono, monospace').attr('fill', '#0f172a');
    const cGainText = centerContent.append('text').attr('y', 34).style('font-size', '12.5px').style('font-weight', '700').attr('fill', '#047857');
    const cHintText = centerContent.append('text').attr('y', 56).style('font-size', '10.5px').style('font-weight', '600').attr('fill', '#64748b');

    sunburstState = {
      svg, maxR, centerR, arcGen, paths, labels,
      cLevelText, cNameText, cScoreText, cGainText, cHintText
    };

    updateSunburstCenter();
  }

  function arcIsVisible(coord, centerR) {
    return coord.r1 > centerR + 2 && coord.x1 - coord.x0 > 0.004;
  }

  function labelIsVisible(coord, centerR) {
    const radialSpan = coord.r1 - coord.r0;
    const midR = (coord.r0 + coord.r1) / 2;
    const arcLen = (coord.x1 - coord.x0) * midR;
    return coord.r1 > centerR + 4 && radialSpan >= 28 && arcLen >= 38;
  }

  function labelTransform(coord) {
    const angleDeg = (((coord.x0 + coord.x1) / 2) * 180) / Math.PI;
    const radius = (coord.r0 + coord.r1) / 2;
    const flip = angleDeg < 180 ? 0 : 180;
    return `rotate(${angleDeg - 90}) translate(${radius},0) rotate(${flip})`;
  }

  function formatArcLabel(hNode, coord) {
    const name = hNode.data.shortName || hNode.data.name;
    const midR = (coord.r0 + coord.r1) / 2;
    const arcLen = (coord.x1 - coord.x0) * midR;
    const maxChars = Math.max(3, Math.floor(arcLen / 11));
    const trimmed = name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;
    if (arcLen > 88 && hNode.data.metrics.gain !== null) {
      return `${trimmed} (${fmtDelta(hNode.data.metrics.gain)})`;
    }
    return trimmed;
  }

  function updateSunburstCenter() {
    if (!sunburstState) return;
    const f = state.focusNode;
    const m = f.data.metrics;
    const { cLevelText, cNameText, cScoreText, cGainText, cHintText } = sunburstState;

    cLevelText.text(LEVEL_META[f.data.level].zh);
    const title = f.data.shortName || f.data.name;
    cNameText.text(title.length > 11 ? `${title.slice(0, 10)}…` : title);
    cScoreText.text(`${fmtScore(m.preMean)} → ${fmtScore(m.postMean)}`);
    cGainText
      .attr('fill', (m.gain ?? 0) >= 0.4 ? '#047857' : (m.gain ?? 0) > 0 ? '#0369a1' : '#dc2626')
      .text(`${fmtDelta(m.gain)} 分 (${fmtSignedPct(m.gainPct)})`);
    cHintText.text(f.parent ? '↖ 點擊圓心返回上一層' : `${m.uniqueStudents} 位學生 · ${m.totalCount} 筆`);
  }

  function animateSunburstTo(focusNode) {
    if (!sunburstState) return;
    const { maxR, centerR, arcGen, paths, labels } = sunburstState;
    const { mapTarget } = computeSunburstCoords(focusNode, maxR);

    allHierarchyNodes.forEach((d) => {
      d.target = mapTarget(d);
    });

    const t = sunburstState.svg.transition().duration(650).ease(d3.easeCubicOut);

    paths.transition(t)
      .tween('data', (d) => {
        const i = d3.interpolate(d.current, d.target);
        return (time) => {
          d.current = i(time);
        };
      })
      .attr('fill-opacity', (d) => (arcIsVisible(d.target, centerR) ? 0.94 : 0))
      .attr('pointer-events', (d) => (arcIsVisible(d.target, centerR) ? 'auto' : 'none'))
      .attrTween('d', (d) => () => arcGen(d.current));

    labels.transition(t)
      .attr('fill-opacity', (d) => (labelIsVisible(d.target, centerR) ? 1 : 0))
      .attrTween('transform', (d) => () => labelTransform(d.current))
      .text((d) => formatArcLabel(d, d.target));

    updateSunburstCenter();
  }

  // --- Treemap Visualization (Alternative View Mode) ---
  function renderTreemap() {
    vizCanvas.querySelectorAll('svg').forEach((el) => el.remove());

    const width = 660;
    const height = 540;
    const svg = d3.select(vizCanvas)
      .append('svg')
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('aria-label', '階層探索矩形樹圖');

    const focus = state.focusNode;
    // If leaf practice, show its parent class's practices with focused one highlighted, or show single card
    const scopeNode = focus.children && focus.children.length ? focus : focus.parent || focus;

    // Build sub-hierarchy up to 2 levels deep from scopeNode
    const cloneSubtree = (node, depthLeft) => ({
      uid: node.data.uid,
      name: node.data.name,
      shortName: node.data.shortName,
      level: node.data.level,
      metrics: node.data.metrics,
      hRef: node,
      children: depthLeft > 0 && node.children && node.children.length
        ? node.children.map((ch) => cloneSubtree(ch, depthLeft - 1))
        : undefined
    });

    const subRoot = d3.hierarchy(cloneSubtree(scopeNode, 1))
      .sum((d) => (d.children && d.children.length ? 0 : d.metrics.totalCount))
      .sort((a, b) => b.value - a.value);

    d3.treemap()
      .size([width, height])
      .paddingOuter(6)
      .paddingTop(26)
      .paddingInner(4)
      .round(true)(subRoot);

    const groups = svg.selectAll('g')
      .data(subRoot.children || [subRoot])
      .join('g')
      .attr('transform', (d) => `translate(${d.x0},${d.y0})`)
      .style('cursor', 'pointer')
      .on('click', (event, d) => {
        event.stopPropagation();
        hideTooltip();
        drillTo(d.data.hRef);
      })
      .on('mouseenter', (event, d) => {
        updateLegendPointer(d.data.metrics.gain);
        showTooltip(event, d.data.hRef);
      })
      .on('mousemove', moveTooltip)
      .on('mouseleave', () => {
        updateLegendPointer(state.focusNode.data.metrics.gain);
        hideTooltip();
      });

    groups.append('rect')
      .attr('width', (d) => Math.max(0, d.x1 - d.x0))
      .attr('height', (d) => Math.max(0, d.y1 - d.y0))
      .attr('rx', 10)
      .attr('fill', (d) => getGainColor(d.data.metrics.gain))
      .attr('fill-opacity', (d) => (d.data.uid === focus.data.uid ? 1 : 0.9))
      .attr('stroke', (d) => (d.data.uid === focus.data.uid ? '#1e3a8a' : '#ffffff'))
      .attr('stroke-width', (d) => (d.data.uid === focus.data.uid ? 3 : 1.5));

    groups.append('text')
      .attr('x', 10)
      .attr('y', 18)
      .style('font-size', '12px')
      .style('font-weight', '700')
      .attr('fill', (d) => getContrastText(getGainColor(d.data.metrics.gain)))
      .text((d) => {
        const w = d.x1 - d.x0;
        if (w < 60) return '';
        const maxC = Math.floor((w - 16) / 11);
        const s = d.data.shortName || d.data.name;
        return s.length > maxC ? `${s.slice(0, maxC - 1)}…` : s;
      });

    groups.append('text')
      .attr('x', 10)
      .attr('y', 36)
      .style('font-size', '11px')
      .style('font-weight', '700')
      .style('font-family', 'JetBrains Mono, monospace')
      .attr('fill', (d) => getContrastText(getGainColor(d.data.metrics.gain)))
      .attr('fill-opacity', 0.9)
      .text((d) => {
        if (d.x1 - d.x0 < 85 || d.y1 - d.y0 < 52) return '';
        const m = d.data.metrics;
        return `${fmtScore(m.preMean)}→${fmtScore(m.postMean)} (${fmtDelta(m.gain)}) · ${m.totalCount}筆`;
      });
  }

  // --- Inspector Panel Rendering ---
  function renderBreadcrumb() {
    const bar = document.getElementById('breadcrumb-bar');
    const ancestors = state.focusNode.ancestors().reverse();
    bar.innerHTML = '';

    ancestors.forEach((node, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'crumb-sep';
        sep.textContent = '›';
        bar.appendChild(sep);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `crumb-btn ${idx === ancestors.length - 1 ? 'active' : ''}`;
      btn.innerHTML = `<span class="crumb-level">${LEVEL_META[node.data.level].zh}</span><span>${node.data.shortName || node.data.name}</span>`;
      btn.addEventListener('click', () => drillTo(node));
      bar.appendChild(btn);
    });

    document.getElementById('btn-up').disabled = !state.focusNode.parent;
    document.getElementById('btn-reset').disabled = state.focusNode === rootH;
  }

  function renderQuickStrip() {
    const strip = document.getElementById('quick-strip');
    const schools = rootH.children || [];
    const activeUid = state.focusNode.data.uid;
    const ancestorUids = new Set(state.focusNode.ancestors().map((a) => a.data.uid));

    let html = '<span class="quick-label">快速聚焦：</span>';
    html += `<button type="button" class="quick-chip ${activeUid === 'root' ? 'active' : ''}" data-uid="root">全部學校</button>`;
    schools.forEach((s) => {
      const isSelected = activeUid === s.data.uid || ancestorUids.has(s.data.uid);
      html += `<button type="button" class="quick-chip ${isSelected && activeUid !== 'root' ? 'active' : ''}" data-uid="${s.data.uid}">${s.data.shortName} (${fmtDelta(s.data.metrics.gain)})</button>`;
    });
    strip.innerHTML = html;

    strip.querySelectorAll('.quick-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = nodeByUid.get(btn.dataset.uid);
        if (target) drillTo(target);
      });
    });
  }

  function renderRingGuides() {
    const container = document.getElementById('ring-guide-pills');
    const focusLevel = state.focusNode.data.level;
    const levels = ['root', 'school', 'teacher', 'class', 'practice'];
    const labels = {
      root: '中心：全部學校',
      school: '環1：學校',
      teacher: '環2：老師',
      class: '環3：班級',
      practice: '環4：練習'
    };
    if (state.viewMode === 'treemap') {
      container.innerHTML = `<span class="ring-pill current">目前階層：${LEVEL_META[focusLevel].zh}</span>`;
      return;
    }
    container.innerHTML = levels
      .map((lv) => `<span class="ring-pill ${lv === focusLevel ? 'current' : ''}">${labels[lv]}</span>`)
      .join('');
  }

  function renderHeroAndKpis() {
    const d = state.focusNode.data;
    const m = d.metrics;

    document.getElementById('stage-focus-label').textContent = `${LEVEL_META[d.level].zh} · ${d.shortName}`;
    document.getElementById('hero-title').textContent = d.name;
    document.getElementById('sample-note').textContent = `前後測計算樣本：n = ${m.completedCount} 筆已完成（總參與 ${m.totalCount} 筆）`;

    const badgesEl = document.getElementById('hero-badges');
    badgesEl.innerHTML = `<span class="level-badge">${LEVEL_META[d.level].zh}</span>` +
      d.metaPills.map((p) => `<span class="meta-pill">${p}</span>`).join('');

    const doneW = m.totalCount > 0 ? (m.completedCount / m.totalCount) * 100 : 0;
    const progW = m.totalCount > 0 ? (m.inProgressCount / m.totalCount) * 100 : 0;
    const noneW = Math.max(0, 100 - doneW - progW);

    const kpiGrid = document.getElementById('kpi-grid');
    kpiGrid.innerHTML = `
      <div class="kpi-box featured">
        <div class="kpi-label">前測 → 後測平均分（0–5 分）</div>
        <div class="kpi-value num">
          <span>${fmtScore(m.preMean)}</span>
          <span class="kpi-arrow">→</span>
          <span>${fmtScore(m.postMean)}</span>
        </div>
        <div class="kpi-sub">四項向度加總平均 · n=${m.completedCount}</div>
      </div>

      <div class="kpi-box">
        <div class="kpi-label">整體進步幅度</div>
        <div class="kpi-value num">
          <span style="color:${(m.gain ?? 0) >= 0 ? '#047857' : '#dc2626'}">${fmtDelta(m.gain)} 分</span>
          <span class="delta-pill ${getDeltaClass(m.gain)}">${fmtSignedPct(m.gainPct)}</span>
        </div>
        <div class="kpi-sub">計算式：(後測 − 前測) / 前測</div>
      </div>

      <div class="kpi-box">
        <div class="kpi-label">練習完成情況</div>
        <div class="kpi-value num">
          <span>${fmtPct(m.completionRate)}</span>
          <span style="font-size:13px; font-weight:600; color:var(--ink-muted)">${m.completedCount}/${m.totalCount}</span>
        </div>
        <div class="completion-bar" title="已完成 ${m.completedCount} / 進行中 ${m.inProgressCount} / 未開始 ${m.notStartedCount}">
          <div class="comp-seg-done" style="width:${doneW}%"></div>
          <div class="comp-seg-prog" style="width:${progW}%"></div>
          <div class="comp-seg-none" style="width:${noneW}%"></div>
        </div>
        <div class="kpi-sub">進行中 ${m.inProgressCount} · 未開始 ${m.notStartedCount} · 不重複 ${m.uniqueStudents} 人</div>
      </div>

      <div class="kpi-box">
        <div class="kpi-label">CEFR 至少升一級</div>
        <div class="kpi-value num">
          <span style="color:var(--brand-indigo)">${fmtPct(m.cefrUpRate)}</span>
          <span style="font-size:13px; font-weight:600; color:var(--ink-muted)">${m.cefrUp1Plus} 筆</span>
        </div>
        <div class="kpi-sub">平均投入時間 ${m.avgMinutes} 分鐘／人次</div>
      </div>
    `;
  }

  function renderAiInsight() {
    const d = state.focusNode.data;
    document.getElementById('ai-scope-tag').textContent = `${LEVEL_META[d.level].zh}分析 · ${d.shortName}`;
    document.getElementById('ai-insight-text').innerHTML = generateAiInsight(state.focusNode);
  }

  function renderCriteriaSection() {
    const m = state.focusNode.data.metrics;
    const callout = document.getElementById('criteria-callout');
    if (m.bestCriterion && m.weakestCriterion) {
      callout.innerHTML = `
        <span class="delta-pill up">★ 進步最多：${m.bestCriterion.zh} (${fmtDelta(m.bestCriterion.delta)})</span>
        <span class="delta-pill warn">▲ 最需加強：${m.weakestCriterion.zh} (${fmtScore(m.weakestCriterion.post)})</span>
      `;
    } else {
      callout.innerHTML = '';
    }

    // List with Pre + Gain progress track
    const listEl = document.getElementById('criteria-list');
    listEl.innerHTML = m.criteriaStats.map((c) => {
      const isBest = m.bestCriterion && c.key === m.bestCriterion.key;
      const isWeak = m.weakestCriterion && c.key === m.weakestCriterion.key && (!isBest || m.criteriaStats.length > 1);
      const preW = c.pre !== null ? Math.min(100, (c.pre / 5) * 100) : 0;
      const postW = c.post !== null ? Math.min(100, (c.post / 5) * 100) : 0;
      const gainW = Math.max(0, postW - preW);

      return `
        <div class="crit-row ${isBest ? 'is-best' : isWeak ? 'is-weak' : ''}">
          <div class="crit-top">
            <span class="crit-name">
              <span>${c.zh}</span>
              ${isBest ? '<span class="crit-tag best">進步最多</span>' : ''}
              ${isWeak ? '<span class="crit-tag weak">最需加強</span>' : ''}
            </span>
            <span class="crit-scores num">
              ${fmtScore(c.pre)} → ${fmtScore(c.post)}
              <span style="color:${(c.delta ?? 0) >= 0 ? '#047857' : '#dc2626'}; margin-left:4px;">(${fmtDelta(c.delta)})</span>
            </span>
          </div>
          <div class="crit-track">
            <div class="crit-bar-pre" style="width:${preW}%"></div>
            <div class="crit-bar-gain" style="left:${preW}%; width:${gainW}%"></div>
          </div>
        </div>
      `;
    }).join('');

    // D3 Radar Chart
    const radarEl = document.getElementById('criteria-radar');
    radarEl.innerHTML = '';
    const w = 205;
    const h = 195;
    const cx = w / 2;
    const cy = h / 2;
    const rMax = 66;

    const svg = d3.select(radarEl).append('svg').attr('viewBox', `0 0 ${w} ${h}`);

    // Concentric polygons (1..5)
    [1, 2, 3, 4, 5].forEach((lv) => {
      const r = (lv / 5) * rMax;
      const pts = m.criteriaStats.map((_, i) => {
        const ang = (i * Math.PI * 2) / 4 - Math.PI / 2;
        return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
      });
      svg.append('polygon')
        .attr('points', pts.map((p) => p.join(',')).join(' '))
        .attr('fill', lv === 5 ? '#f8fafc' : 'none')
        .attr('stroke', '#cbd5e1')
        .attr('stroke-width', lv === 5 ? 1.2 : 0.8);
    });

    // Axes & Labels
    m.criteriaStats.forEach((c, i) => {
      const ang = (i * Math.PI * 2) / 4 - Math.PI / 2;
      const x2 = cx + Math.cos(ang) * rMax;
      const y2 = cy + Math.sin(ang) * rMax;
      svg.append('line').attr('x1', cx).attr('y1', cy).attr('x2', x2).attr('y2', y2).attr('stroke', '#cbd5e1').attr('stroke-width', 1);

      const lx = cx + Math.cos(ang) * (rMax + 18);
      const ly = cy + Math.sin(ang) * (rMax + 16);
      svg.append('text')
        .attr('x', lx)
        .attr('y', ly)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'middle')
        .style('font-size', '10.5px')
        .style('font-weight', '700')
        .attr('fill', '#334155')
        .text(c.zh);
    });

    if (m.completedCount > 0) {
      const polyPts = (field) => m.criteriaStats.map((c, i) => {
        const ang = (i * Math.PI * 2) / 4 - Math.PI / 2;
        const r = ((c[field] || 0) / 5) * rMax;
        return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
      });

      const prePts = polyPts('pre');
      const postPts = polyPts('post');

      svg.append('polygon')
        .attr('points', prePts.map((p) => p.join(',')).join(' '))
        .attr('fill', 'rgba(148, 163, 184, 0.25)')
        .attr('stroke', '#64748b')
        .attr('stroke-width', 1.6)
        .attr('stroke-dasharray', '3,2');

      svg.append('polygon')
        .attr('points', postPts.map((p) => p.join(',')).join(' '))
        .attr('fill', 'rgba(16, 185, 129, 0.22)')
        .attr('stroke', '#059669')
        .attr('stroke-width', 2.2);

      postPts.forEach((p) => {
        svg.append('circle').attr('cx', p[0]).attr('cy', p[1]).attr('r', 3.2).attr('fill', '#047857').attr('stroke', '#fff').attr('stroke-width', 1);
      });
    }
  }

  function renderCefrChart() {
    const m = state.focusNode.data.metrics;
    const container = document.getElementById('cefr-chart');
    container.innerHTML = '';

    const w = 360;
    const h = 185;
    const margin = { top: 18, right: 12, bottom: 26, left: 32 };
    const iw = w - margin.left - margin.right;
    const ih = h - margin.top - margin.bottom;

    const svg = d3.select(container).append('svg').attr('viewBox', `0 0 ${w} ${h}`);
    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const maxCount = Math.max(
      1,
      ...CEFR_BANDS.map((b) => Math.max(m.cefrPre[b] || 0, m.cefrPost[b] || 0))
    );

    const x0 = d3.scaleBand().domain(CEFR_BANDS).range([0, iw]).padding(0.24);
    const x1 = d3.scaleBand().domain(['pre', 'post']).range([0, x0.bandwidth()]).padding(0.1);
    const y = d3.scaleLinear().domain([0, maxCount * 1.15]).nice().range([ih, 0]);

    // Gridlines
    g.append('g')
      .selectAll('line')
      .data(y.ticks(4))
      .join('line')
      .attr('x1', 0).attr('x2', iw)
      .attr('y1', (d) => y(d)).attr('y2', (d) => y(d))
      .attr('stroke', '#e2e8f0').attr('stroke-dasharray', '2,2');

    g.append('g').attr('transform', `translate(0,${ih})`).call(d3.axisBottom(x0).tickSize(0))
      .call((ax) => ax.select('.domain').attr('stroke', '#cbd5e1'))
      .selectAll('text').style('font-family', 'JetBrains Mono, monospace').style('font-weight', '700').style('font-size', '11px');

    g.append('g').call(d3.axisLeft(y).ticks(4).tickSize(0))
      .call((ax) => ax.select('.domain').remove())
      .selectAll('text').style('font-size', '10px').attr('fill', '#64748b');

    const bandGroups = g.selectAll('.cefr-band')
      .data(CEFR_BANDS)
      .join('g')
      .attr('transform', (b) => `translate(${x0(b)},0)`);

    bandGroups.selectAll('rect')
      .data((b) => [
        { key: 'pre', val: m.cefrPre[b] || 0 },
        { key: 'post', val: m.cefrPost[b] || 0 }
      ])
      .join('rect')
      .attr('x', (d) => x1(d.key))
      .attr('y', (d) => y(d.val))
      .attr('width', x1.bandwidth())
      .attr('height', (d) => Math.max(0, ih - y(d.val)))
      .attr('rx', 3)
      .attr('fill', (d) => (d.key === 'pre' ? '#94a3b8' : '#10b981'));

    bandGroups.selectAll('text.bar-val')
      .data((b) => [
        { key: 'pre', val: m.cefrPre[b] || 0 },
        { key: 'post', val: m.cefrPost[b] || 0 }
      ])
      .join('text')
      .attr('x', (d) => x1(d.key) + x1.bandwidth() / 2)
      .attr('y', (d) => y(d.val) - 4)
      .attr('text-anchor', 'middle')
      .style('font-size', '9.5px')
      .style('font-family', 'JetBrains Mono, monospace')
      .style('font-weight', '700')
      .attr('fill', (d) => (d.key === 'pre' ? '#64748b' : '#047857'))
      .text((d) => (d.val > 0 ? d.val : ''));

    // Summary pills
    document.getElementById('cefr-summary').innerHTML = `
      <span class="cefr-stat-pill highlight">至少升一級：${m.cefrUp1Plus} 筆 (${fmtPct(m.cefrUpRate)})</span>
      <span class="cefr-stat-pill">連升兩級以上：${m.cefrUp2Plus} 筆</span>
      <span class="cefr-stat-pill">維持原級：${m.cefrSame} 筆</span>
    `;
  }

  function renderScaffoldChart() {
    const m = state.focusNode.data.metrics;
    const container = document.getElementById('scaffold-chart');
    container.innerHTML = '';

    const dropPill = document.getElementById('scaffold-drop-pill');
    const noteEl = document.getElementById('scaffold-note');

    if (!m.scaffolds.length) {
      container.innerHTML = '<div style="padding:50px 0; text-align:center; color:#94a3b8;">尚無活動鷹架紀錄</div>';
      dropPill.textContent = '—';
      noteEl.textContent = '';
      return;
    }

    if (m.scafDropPct !== null) {
      const pct = Math.round(m.scafDropPct);
      dropPill.className = `delta-pill ${pct <= 0 ? 'up' : 'warn'}`;
      dropPill.textContent = `${fmtScore(m.scafStart)} → ${fmtScore(m.scafEnd)} (${pct > 0 ? '+' : ''}${pct}%)`;
    } else {
      dropPill.textContent = `${fmtScore(m.scafStart)} 個`;
    }

    noteEl.textContent = `依 ${m.scafCohortCount} 筆紀錄計算；提示次數隨活動推進降低代表學生獨立作答能力提升。`;

    const w = 360;
    const h = 185;
    const margin = { top: 20, right: 18, bottom: 26, left: 32 };
    const iw = w - margin.left - margin.right;
    const ih = h - margin.top - margin.bottom;

    const svg = d3.select(container).append('svg').attr('viewBox', `0 0 ${w} ${h}`);
    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const x = d3.scalePoint()
      .domain(m.scaffolds.map((s) => `活動 ${s.activity}`))
      .range([12, iw - 12]);
    const y = d3.scaleLinear().domain([0, 4]).range([ih, 0]);

    g.selectAll('line.grid')
      .data([0, 1, 2, 3, 4])
      .join('line')
      .attr('x1', 0).attr('x2', iw)
      .attr('y1', (d) => y(d)).attr('y2', (d) => y(d))
      .attr('stroke', '#e2e8f0').attr('stroke-dasharray', '2,2');

    g.append('g').attr('transform', `translate(0,${ih})`).call(d3.axisBottom(x).tickSize(0))
      .call((ax) => ax.select('.domain').attr('stroke', '#cbd5e1'))
      .selectAll('text').style('font-size', '10.5px').style('font-weight', '600').attr('fill', '#475569');

    g.append('g').call(d3.axisLeft(y).ticks(4).tickSize(0))
      .call((ax) => ax.select('.domain').remove())
      .selectAll('text').style('font-size', '10px').attr('fill', '#64748b');

    const area = d3.area()
      .x((d) => x(`活動 ${d.activity}`))
      .y0(ih)
      .y1((d) => y(d.avg))
      .curve(d3.curveMonotoneX);

    const line = d3.line()
      .x((d) => x(`活動 ${d.activity}`))
      .y((d) => y(d.avg))
      .curve(d3.curveMonotoneX);

    const defs = svg.append('defs');
    const grad = defs.append('linearGradient').attr('id', 'scafGrad').attr('x1', '0').attr('x2', '0').attr('y1', '0').attr('y2', '1');
    grad.append('stop').attr('offset', '0%').attr('stop-color', '#2563eb').attr('stop-opacity', 0.28);
    grad.append('stop').attr('offset', '100%').attr('stop-color', '#0d9488').attr('stop-opacity', 0.02);

    g.append('path').datum(m.scaffolds).attr('fill', 'url(#scafGrad)').attr('d', area);
    g.append('path').datum(m.scaffolds).attr('fill', 'none').attr('stroke', '#1e3a8a').attr('stroke-width', 2.5).attr('d', line);

    g.selectAll('circle.pt')
      .data(m.scaffolds)
      .join('circle')
      .attr('cx', (d) => x(`活動 ${d.activity}`))
      .attr('cy', (d) => y(d.avg))
      .attr('r', 4.5)
      .attr('fill', '#ffffff')
      .attr('stroke', '#1e3a8a')
      .attr('stroke-width', 2.2);

    g.selectAll('text.pt-lbl')
      .data(m.scaffolds)
      .join('text')
      .attr('x', (d) => x(`活動 ${d.activity}`))
      .attr('y', (d) => y(d.avg) - 9)
      .attr('text-anchor', 'middle')
      .style('font-family', 'JetBrains Mono, monospace')
      .style('font-size', '10.5px')
      .style('font-weight', '700')
      .attr('fill', '#1e3a8a')
      .text((d) => fmtScore(d.avg));
  }

  function renderBonusSection() {
    const m = state.focusNode.data.metrics;
    const skillEl = document.getElementById('skill-compare');

    const renderSkillCard = (label, icon, sk) => `
      <div class="skill-mini-card">
        <div class="skill-mini-head">
          <span>${icon} ${label}</span>
          <span class="delta-pill ${getDeltaClass(sk.gain)}">${fmtDelta(sk.gain)} 分</span>
        </div>
        <div class="num" style="font-size:18px; font-weight:800; color:var(--ink-primary);">
          ${fmtScore(sk.preMean)} → ${fmtScore(sk.postMean)}
        </div>
        <div style="font-size:11px; color:var(--ink-muted); margin-top:3px;">
          已完成 ${sk.completed} / ${sk.total} 人次
        </div>
      </div>
    `;

    skillEl.innerHTML =
      renderSkillCard('英文寫作', '✍️', m.writing) +
      renderSkillCard('英文口說', '🎙️', m.speaking);

    // Pre vs Post Scatter Plot
    const scatterEl = document.getElementById('scatter-chart');
    scatterEl.innerHTML = '';

    const w = 360;
    const h = 175;
    const margin = { top: 12, right: 16, bottom: 26, left: 32 };
    const iw = w - margin.left - margin.right;
    const ih = h - margin.top - margin.bottom;

    const svg = d3.select(scatterEl).append('svg').attr('viewBox', `0 0 ${w} ${h}`);
    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const x = d3.scaleLinear().domain([0, 5]).range([0, iw]);
    const y = d3.scaleLinear().domain([0, 5]).range([ih, 0]);

    // Shaded upper-left triangle (improvement region)
    g.append('polygon')
      .attr('points', `0,${ih} 0,0 ${iw},0`)
      .attr('fill', 'rgba(16, 185, 129, 0.06)');

    g.append('line')
      .attr('x1', x(0)).attr('y1', y(0))
      .attr('x2', x(5)).attr('y2', y(5))
      .attr('stroke', '#64748b').attr('stroke-dasharray', '4,3').attr('stroke-width', 1.2);

    g.append('g').attr('transform', `translate(0,${ih})`).call(d3.axisBottom(x).ticks(5).tickSize(0))
      .call((ax) => ax.select('.domain').attr('stroke', '#cbd5e1'))
      .selectAll('text').style('font-size', '9.5px').attr('fill', '#64748b');

    g.append('g').call(d3.axisLeft(y).ticks(5).tickSize(0))
      .call((ax) => ax.select('.domain').attr('stroke', '#cbd5e1'))
      .selectAll('text').style('font-size', '9.5px').attr('fill', '#64748b');

    g.append('text').attr('x', iw - 4).attr('y', ih - 5).attr('text-anchor', 'end')
      .style('font-size', '9.5px').attr('fill', '#64748b').text('前測分數 →');
    g.append('text').attr('x', 4).attr('y', 10)
      .style('font-size', '9.5px').style('font-weight', '700').attr('fill', '#047857').text('↑ 後測進步區');

    // Sample down gently if > 700 points for razor-sharp rendering speed while keeping full fidelity
    const pts = m.scatterPoints;
    const step = pts.length > 700 ? Math.ceil(pts.length / 700) : 1;
    const shown = step === 1 ? pts : pts.filter((_, idx) => idx % step === 0);

    g.selectAll('circle.dot')
      .data(shown)
      .join('circle')
      .attr('cx', (d) => x(d.pre))
      .attr('cy', (d) => y(d.post))
      .attr('r', pts.length > 300 ? 2.4 : 3.4)
      .attr('fill', (d) => (d.gain > 0.05 ? '#10b981' : d.gain < -0.05 ? '#ef4444' : '#64748b'))
      .attr('fill-opacity', pts.length > 300 ? 0.5 : 0.72);
  }

  function renderChildrenTable() {
    const card = document.getElementById('children-card');
    const children = state.focusNode.children;

    if (!children || !children.length) {
      card.style.display = 'none';
      return;
    }

    card.style.display = '';
    const nextZh = LEVEL_META[state.focusNode.data.level].nextZh;
    document.getElementById('children-title').textContent = `下層${nextZh}比較（${children.length} 項）`;

    const sorted = [...children].sort((a, b) => {
      const ma = a.data.metrics;
      const mb = b.data.metrics;
      switch (state.childSort) {
        case 'post_desc': return (mb.postMean ?? -1) - (ma.postMean ?? -1);
        case 'total_desc': return mb.totalCount - ma.totalCount;
        case 'comp_desc': return mb.completionRate - ma.completionRate;
        case 'cefr_desc': return mb.cefrUpRate - ma.cefrUpRate;
        case 'gain_desc':
        default: return (mb.gain ?? -99) - (ma.gain ?? -99);
      }
    });

    const tbody = document.querySelector('#children-table tbody');
    tbody.innerHTML = sorted.map((ch) => {
      const m = ch.data.metrics;
      return `
        <tr class="clickable-row" data-uid="${ch.data.uid}">
          <td>
            <div class="row-name">
              <span style="display:inline-block;width:9px;height:9px;border-radius:3px;background:${getGainColor(m.gain)};flex-shrink:0;"></span>
              <span>${ch.data.name}</span>
            </div>
            <div class="row-sub">${ch.data.subtitle}</div>
          </td>
          <td class="num">${m.totalCount} 筆<div class="row-sub">${m.uniqueStudents} 位學生</div></td>
          <td class="num"><strong>${fmtPct(m.completionRate)}</strong><div class="row-sub">${m.completedCount}/${m.totalCount}</div></td>
          <td class="num">${fmtScore(m.preMean)} → <strong>${fmtScore(m.postMean)}</strong></td>
          <td><span class="delta-pill ${getDeltaClass(m.gain)} num">${fmtDelta(m.gain)} (${fmtSignedPct(m.gainPct)})</span></td>
          <td class="num">${fmtPct(m.cefrUpRate)}<div class="row-sub">${m.cefrUp1Plus} 筆</div></td>
          <td style="text-align:right;"><span class="drill-arrow">下鑽 ›</span></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('tr.clickable-row').forEach((row) => {
      row.addEventListener('click', () => {
        const target = nodeByUid.get(row.dataset.uid);
        if (target) drillTo(target);
      });
    });
  }

  function renderStudentRoster() {
    const card = document.getElementById('students-card');
    const level = state.focusNode.data.level;
    if (level !== 'class' && level !== 'practice') {
      card.style.display = 'none';
      return;
    }

    card.style.display = '';
    const thead = document.getElementById('students-thead');
    const tbody = document.getElementById('students-tbody');
    const q = state.studentSearch.trim().toLowerCase();

    if (level === 'practice') {
      const prac = state.focusNode.data.raw.practice;
      const recs = state.focusNode.data.records;
      document.getElementById('students-title').textContent = `學生練習名單（${recs.length} 位）`;
      document.getElementById('students-desc').textContent = `${prac.title} · 顯示每位學生的前測、後測、進步幅度、CEFR 變化與鷹架次數`;

      thead.innerHTML = `
        <tr>
          <th>學生姓名</th>
          <th>完成狀態</th>
          <th>進度 / 耗時</th>
          <th>前測 → 後測</th>
          <th>進步幅度</th>
          <th>CEFR 變化</th>
          <th>鷹架使用序列</th>
        </tr>
      `;

      let rows = recs.map((rec) => {
        const r = rec.result;
        const pre = r.pre ? recordMean(r.pre) : null;
        const post = r.post ? recordMean(r.post) : null;
        const gain = pre !== null && post !== null ? post - pre : null;
        const cefrDiff = r.pre && r.post ? (CEFR_IDX[r.post.cefr] - CEFR_IDX[r.pre.cefr]) : null;
        return { rec, r, pre, post, gain, cefrDiff };
      });

      if (state.studentFilter !== 'all') {
        rows = rows.filter((x) => x.r.status === state.studentFilter);
      }
      if (q) {
        rows = rows.filter((x) => x.rec.studentName.toLowerCase().includes(q));
      }

      rows.sort((a, b) => {
        switch (state.studentSort) {
          case 'post_desc': return (b.post ?? -1) - (a.post ?? -1);
          case 'pre_asc': return (a.pre ?? 99) - (b.pre ?? 99);
          case 'name_asc': return a.rec.studentName.localeCompare(b.rec.studentName, 'zh-Hant');
          case 'gain_desc':
          default: return (b.gain ?? -99) - (a.gain ?? -99);
        }
      });

      const statusLabel = { completed: '已完成', in_progress: '進行中', not_started: '未開始' };
      const scafColor = (n) => (n === 0 ? '#10b981' : n === 1 ? '#0ea5e9' : n === 2 ? '#64748b' : n === 3 ? '#f59e0b' : '#ef4444');

      tbody.innerHTML = rows.length ? rows.map(({ rec, r, pre, post, gain, cefrDiff }) => `
        <tr>
          <td><strong>${rec.studentName}</strong></td>
          <td><span class="status-badge status-${r.status}">${statusLabel[r.status]}</span></td>
          <td class="num">${r.activitiesDone}/${r.activityCount} 活動${r.minutesSpent ? ` · ${r.minutesSpent}分` : ''}</td>
          <td class="num">${fmtScore(pre)} → <strong>${fmtScore(post)}</strong></td>
          <td>${gain !== null ? `<span class="delta-pill ${getDeltaClass(gain)} num">${fmtDelta(gain)}</span>` : '<span style="color:#94a3b8">—</span>'}</td>
          <td>
            ${r.pre && r.post
              ? `<span class="cefr-chip">${r.pre.cefr} → ${r.post.cefr}</span>${cefrDiff > 0 ? `<span class="cefr-up">↑${cefrDiff}級</span>` : ''}`
              : r.pre ? `<span class="cefr-chip">${r.pre.cefr} → …</span>` : '<span style="color:#94a3b8">—</span>'}
          </td>
          <td>
            ${Array.isArray(r.scaffoldsPerActivity) && r.scaffoldsPerActivity.length
              ? `<div class="scaffold-dots">${r.scaffoldsPerActivity.map((n, idx) => `<span class="scaf-chip" title="活動 ${idx + 1}：${n} 個提示" style="background:${scafColor(n)}">${n}</span>`).join('')}</div>`
              : '<span style="color:#94a3b8">—</span>'}
          </td>
        </tr>
      `).join('') : '<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:24px;">沒有符合篩選條件的學生紀錄</td></tr>';
    } else {
      // Class level: aggregate each student across all practices in this class
      const cls = state.focusNode.data.raw.classObj;
      const pracCount = cls.practices.length;
      const byStudent = new Map(cls.students.map((s) => [s.id, { id: s.id, name: s.name, records: [] }]));
      state.focusNode.data.records.forEach((rec) => {
        const entry = byStudent.get(rec.studentId);
        if (entry) entry.records.push(rec);
      });

      document.getElementById('students-title').textContent = `班級學生總覽名單（${cls.students.length} 位）`;
      document.getElementById('students-desc').textContent = `彙整本班 ${pracCount} 份練習卷表現：前測 → 後測均分、進步幅度、CEFR 變化與完成份數`;

      thead.innerHTML = `
        <tr>
          <th>學生姓名</th>
          <th>整體狀態</th>
          <th>完成份數</th>
          <th>前測 → 後測均分</th>
          <th>平均進步</th>
          <th>CEFR 變化（首→末）</th>
        </tr>
      `;

      let rows = Array.from(byStudent.values()).map((st) => {
        const compRecs = st.records.filter((x) => x.result.status === 'completed' && x.result.pre && x.result.post);
        const progRecs = st.records.filter((x) => x.result.status === 'in_progress');
        const status = compRecs.length > 0 ? 'completed' : progRecs.length > 0 ? 'in_progress' : 'not_started';
        const pre = compRecs.length ? d3.mean(compRecs, (x) => recordMean(x.result.pre)) : null;
        const post = compRecs.length ? d3.mean(compRecs, (x) => recordMean(x.result.post)) : null;
        const gain = pre !== null && post !== null ? post - pre : null;

        let cefrPre = null;
        let cefrPost = null;
        let cefrDiff = null;
        if (compRecs.length) {
          const ordered = [...compRecs].sort((a, b) => (a.result.preDate || '').localeCompare(b.result.preDate || ''));
          cefrPre = ordered[0].result.pre.cefr;
          cefrPost = ordered[ordered.length - 1].result.post.cefr;
          cefrDiff = CEFR_IDX[cefrPost] - CEFR_IDX[cefrPre];
        }
        return { st, status, compCount: compRecs.length, progCount: progRecs.length, pre, post, gain, cefrPre, cefrPost, cefrDiff };
      });

      if (state.studentFilter !== 'all') {
        rows = rows.filter((x) => x.status === state.studentFilter);
      }
      if (q) {
        rows = rows.filter((x) => x.st.name.toLowerCase().includes(q));
      }

      rows.sort((a, b) => {
        switch (state.studentSort) {
          case 'post_desc': return (b.post ?? -1) - (a.post ?? -1);
          case 'pre_asc': return (a.pre ?? 99) - (b.pre ?? 99);
          case 'name_asc': return a.st.name.localeCompare(b.st.name, 'zh-Hant');
          case 'gain_desc':
          default: return (b.gain ?? -99) - (a.gain ?? -99);
        }
      });

      const statusText = (row) => {
        if (row.compCount === pracCount) return '<span class="status-badge status-completed">全數完成</span>';
        if (row.compCount > 0) return '<span class="status-badge status-completed">部分完成</span>';
        if (row.progCount > 0) return '<span class="status-badge status-in_progress">進行中</span>';
        return '<span class="status-badge status-not_started">未開始</span>';
      };

      tbody.innerHTML = rows.length ? rows.map((row) => `
        <tr>
          <td><strong>${row.st.name}</strong></td>
          <td>${statusText(row)}</td>
          <td class="num">${row.compCount} / ${pracCount} 份</td>
          <td class="num">${fmtScore(row.pre)} → <strong>${fmtScore(row.post)}</strong></td>
          <td>${row.gain !== null ? `<span class="delta-pill ${getDeltaClass(row.gain)} num">${fmtDelta(row.gain)}</span>` : '<span style="color:#94a3b8">—</span>'}</td>
          <td>
            ${row.cefrPre && row.cefrPost
              ? `<span class="cefr-chip">${row.cefrPre} → ${row.cefrPost}</span>${row.cefrDiff > 0 ? `<span class="cefr-up">↑${row.cefrDiff}級</span>` : ''}`
              : '<span style="color:#94a3b8">—</span>'}
          </td>
        </tr>
      `).join('') : '<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:24px;">沒有符合篩選條件的學生</td></tr>';
    }
  }

  function renderInspector() {
    renderBreadcrumb();
    renderQuickStrip();
    renderRingGuides();
    renderHeroAndKpis();
    renderAiInsight();
    renderCriteriaSection();
    renderCefrChart();
    renderScaffoldChart();
    renderBonusSection();
    renderChildrenTable();
    renderStudentRoster();
    updateLegendPointer(state.focusNode.data.metrics.gain);
  }

  // --- Core Navigation Action ---
  function drillTo(targetNode) {
    if (!targetNode) return;
    state.focusNode = targetNode;
    if (state.viewMode === 'sunburst') {
      if (!sunburstState) initSunburst();
      animateSunburstTo(targetNode);
    } else {
      renderTreemap();
    }
    renderInspector();
  }

  // --- Global Search ---
  function setupSearch() {
    const input = document.getElementById('global-search');
    const resultsEl = document.getElementById('search-results');

    const closeResults = () => resultsEl.classList.remove('open');

    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      if (!q) {
        closeResults();
        return;
      }
      const matches = allHierarchyNodes
        .filter((n) => n.data.name.toLowerCase().includes(q) || n.data.subtitle.toLowerCase().includes(q))
        .slice(0, 12);

      if (!matches.length) {
        resultsEl.innerHTML = '<div style="padding:10px 12px;color:#94a3b8;font-size:12px;">找不到相符的學校、老師、班級或練習</div>';
      } else {
        resultsEl.innerHTML = matches.map((n) => {
          const pathStr = n.ancestors().reverse().slice(1).map((a) => a.data.shortName).join(' › ');
          return `
            <button type="button" class="search-item" data-uid="${n.data.uid}">
              <div class="search-item-main">
                <div class="search-item-title">${n.data.name}</div>
                <div class="search-item-path">${LEVEL_META[n.data.level].zh} · ${pathStr || '平台總覽'}</div>
              </div>
              <span class="delta-pill ${getDeltaClass(n.data.metrics.gain)} num">${fmtDelta(n.data.metrics.gain)}</span>
            </button>
          `;
        }).join('');

        resultsEl.querySelectorAll('.search-item').forEach((btn) => {
          btn.addEventListener('click', () => {
            const target = nodeByUid.get(btn.dataset.uid);
            if (target) {
              drillTo(target);
              input.value = '';
              closeResults();
            }
          });
        });
      }
      resultsEl.classList.add('open');
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-wrap')) closeResults();
    });
  }

  // --- Wire UI Controls ---
  function initControls() {
    document.getElementById('meta-term').textContent = `${DATA.meta.term} · 學習成效儀表板`;
    document.getElementById('footer-meta').textContent = `${DATA.meta.product} 階層探索器 · ${DATA.meta.term}`;

    document.getElementById('btn-up').addEventListener('click', () => {
      if (state.focusNode.parent) drillTo(state.focusNode.parent);
    });

    document.getElementById('btn-reset').addEventListener('click', () => {
      drillTo(rootH);
    });

    const btnSun = document.getElementById('mode-sunburst');
    const btnTree = document.getElementById('mode-treemap');
    btnSun.addEventListener('click', () => {
      if (state.viewMode === 'sunburst') return;
      state.viewMode = 'sunburst';
      btnSun.classList.add('active');
      btnSun.setAttribute('aria-selected', 'true');
      btnTree.classList.remove('active');
      btnTree.setAttribute('aria-selected', 'false');
      initSunburst();
      renderRingGuides();
    });

    btnTree.addEventListener('click', () => {
      if (state.viewMode === 'treemap') return;
      state.viewMode = 'treemap';
      btnTree.classList.add('active');
      btnTree.setAttribute('aria-selected', 'true');
      btnSun.classList.remove('active');
      btnSun.setAttribute('aria-selected', 'false');
      sunburstState = null;
      renderTreemap();
      renderRingGuides();
    });

    document.getElementById('child-sort').addEventListener('change', (e) => {
      state.childSort = e.target.value;
      renderChildrenTable();
    });

    document.getElementById('student-filters').addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-pill');
      if (!btn) return;
      state.studentFilter = btn.dataset.status;
      document.querySelectorAll('#student-filters .filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderStudentRoster();
    });

    document.getElementById('student-search').addEventListener('input', (e) => {
      state.studentSearch = e.target.value;
      renderStudentRoster();
    });

    document.getElementById('student-sort').addEventListener('change', (e) => {
      state.studentSort = e.target.value;
      renderStudentRoster();
    });

    setupSearch();
  }

  // --- Boot ---
  initControls();
  initSunburst();
  renderInspector();
})();
