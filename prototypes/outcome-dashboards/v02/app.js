(() => {
  'use strict';

  const DATA = window.AEW_DATA;
  if (!DATA || !Array.isArray(DATA.schools)) {
    document.body.innerHTML =
      '<div style="padding:40px;color:#ff5c7c;font-family:sans-serif;">資料載入失敗：找不到 window.AEW_DATA，請確認 ../shared/data.js 是否存在。</div>';
    return;
  }

  const CRITERIA = DATA.meta?.criteria || [
    { key: 'task', zh: '內容發展', en: 'Task & Content' },
    { key: 'complexity', zh: '語言複雜度', en: 'Complexity' },
    { key: 'accuracy', zh: '語言準確度', en: 'Accuracy' },
    { key: 'pragmatics', zh: '語用適切性', en: 'Pragmatics' },
  ];
  const CEFR_BANDS = DATA.meta?.cefrBands || ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

  // Application State
  const state = {
    schoolId: null,
    teacherId: null,
    classId: null,
    practiceId: null,
    skillFilter: 'all', // 'all' | 'writing' | 'speaking'
    telemetryTab: 'scatter', // 'scatter' | 'trend' | 'dist'
    unitSortKey: 'gainAbs',
    unitSortDir: 'desc',
    rosterSearch: '',
    rosterStatus: 'all',
    rosterSort: 'gain_desc',
  };

  // ECharts registry
  const charts = {};
  const animatedDisplayValues = {};
  const animFrameIds = {};

  // ---------- Helpers ----------
  const esc = (str) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const fmt1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '--');
  const fmtSigned1 = (v) => {
    if (!Number.isFinite(v)) return '--';
    const rounded = Math.round(v * 10) / 10;
    const sign = rounded > 0 ? '+' : '';
    return `${sign}${rounded.toFixed(1)}`;
  };
  const fmtSignedPct = (v) => {
    if (!Number.isFinite(v)) return '--%';
    const sign = v > 0 ? '+' : '';
    return `${sign}${Math.round(v)}%`;
  };
  const cefrIdx = (band) => CEFR_BANDS.indexOf(band);

  function mean4(scoresObj) {
    if (!scoresObj) return 0;
    let sum = 0;
    for (let i = 0; i < CRITERIA.length; i++) {
      sum += Number(scoresObj[CRITERIA[i].key] || 0);
    }
    return sum / CRITERIA.length;
  }

  function animateValue(el, key, target, formatter, duration = 420) {
    if (!el) return;
    if (animFrameIds[key]) {
      cancelAnimationFrame(animFrameIds[key]);
      delete animFrameIds[key];
    }
    if (!Number.isFinite(target)) {
      el.textContent = '--';
      animatedDisplayValues[key] = NaN;
      return;
    }
    const prev = Number.isFinite(animatedDisplayValues[key]) ? animatedDisplayValues[key] : target;
    animatedDisplayValues[key] = target;
    if (Math.abs(target - prev) < 0.001) {
      el.textContent = formatter(target);
      return;
    }
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const cur = prev + (target - prev) * eased;
      el.textContent = formatter(cur);
      if (t < 1) {
        animFrameIds[key] = requestAnimationFrame(step);
      } else {
        el.textContent = formatter(target);
        delete animFrameIds[key];
      }
    };
    animFrameIds[key] = requestAnimationFrame(step);
  }

  // ---------- Scope & Traversal ----------
  function getScope() {
    const school = state.schoolId != null ? DATA.schools.find((s) => s.id === state.schoolId) || null : null;
    const teacher =
      school && state.teacherId != null
        ? school.teachers.find((t) => t.id === state.teacherId) || null
        : null;
    const cls =
      teacher && state.classId != null
        ? teacher.classes.find((c) => c.id === state.classId) || null
        : null;
    const practice =
      cls && state.practiceId != null
        ? cls.practices.find((p) => p.id === state.practiceId) || null
        : null;

    let level = 'platform';
    if (practice) level = 'practice';
    else if (cls) level = 'class';
    else if (teacher) level = 'teacher';
    else if (school) level = 'school';

    return { level, school, teacher, cls, practice };
  }

  function collectEntries({ school, teacher, cls, practice }, skillFilter) {
    const entries = [];
    const schools = school ? [school] : DATA.schools;

    for (const s of schools) {
      const teachers = teacher ? [teacher] : s.teachers;
      for (const t of teachers) {
        const classes = cls ? [cls] : t.classes;
        for (const c of classes) {
          const studentNameMap = new Map();
          for (const st of c.students) {
            studentNameMap.set(st.id, st.name);
          }
          const practices = practice ? [practice] : c.practices;
          for (const p of practices) {
            if (!practice && skillFilter !== 'all' && p.skill !== skillFilter) {
              continue;
            }
            for (const r of p.results) {
              entries.push({
                school: s,
                teacher: t,
                cls: c,
                practice: p,
                result: r,
                studentName: studentNameMap.get(r.studentId) || `學生 #${r.studentId}`,
              });
            }
          }
        }
      }
    }
    return entries;
  }

  // ---------- Metrics Calculation (Strict SPEC Rules) ----------
  function computeMetrics(entries) {
    const totalRecords = entries.length;
    const completed = [];
    const inProgress = [];
    const notStarted = [];
    const uniqueStudentSet = new Set();

    for (const e of entries) {
      uniqueStudentSet.add(`${e.cls.id}:${e.result.studentId}`);
      const r = e.result;
      if (r.status === 'completed' && r.pre && r.post) {
        completed.push(e);
      } else if (r.status === 'in_progress') {
        inProgress.push(e);
      } else {
        notStarted.push(e);
      }
    }

    const nCompleted = completed.length;
    const completionRate = totalRecords > 0 ? Math.round((nCompleted / totalRecords) * 100) : 0;

    // Pre & Post Mean (completed only)
    let preSum = 0;
    let postSum = 0;
    const critPreSum = {};
    const critPostSum = {};
    for (const c of CRITERIA) {
      critPreSum[c.key] = 0;
      critPostSum[c.key] = 0;
    }

    const preCefrCounts = {};
    const postCefrCounts = {};
    for (const band of CEFR_BANDS) {
      preCefrCounts[band] = 0;
      postCefrCounts[band] = 0;
    }
    let cefrUpgradedCount = 0;
    let completedMinutesSum = 0;
    let aiAdviceSum = 0;
    let startedCount = 0;

    const writingStats = { n: 0, preSum: 0, postSum: 0 };
    const speakingStats = { n: 0, preSum: 0, postSum: 0 };

    for (const e of completed) {
      const { pre, post } = e.result;
      const pPre = mean4(pre);
      const pPost = mean4(post);
      preSum += pPre;
      postSum += pPost;

      for (const c of CRITERIA) {
        critPreSum[c.key] += Number(pre[c.key] || 0);
        critPostSum[c.key] += Number(post[c.key] || 0);
      }

      if (pre.cefr && preCefrCounts[pre.cefr] !== undefined) preCefrCounts[pre.cefr]++;
      if (post.cefr && postCefrCounts[post.cefr] !== undefined) postCefrCounts[post.cefr]++;
      if (cefrIdx(post.cefr) > cefrIdx(pre.cefr) && cefrIdx(pre.cefr) >= 0) {
        cefrUpgradedCount++;
      }

      if (typeof e.result.minutesSpent === 'number') {
        completedMinutesSum += e.result.minutesSpent;
      }

      if (e.practice.skill === 'writing') {
        writingStats.n++;
        writingStats.preSum += pPre;
        writingStats.postSum += pPost;
      } else if (e.practice.skill === 'speaking') {
        speakingStats.n++;
        speakingStats.preSum += pPre;
        speakingStats.postSum += pPost;
      }
    }

    for (const e of entries) {
      if (e.result.status === 'completed' || e.result.status === 'in_progress') {
        startedCount++;
        if (typeof e.result.aiAdviceUsed === 'number') {
          aiAdviceSum += e.result.aiAdviceUsed;
        }
      }
    }

    const preMean = nCompleted > 0 ? preSum / nCompleted : NaN;
    const postMean = nCompleted > 0 ? postSum / nCompleted : NaN;
    const gainAbs = nCompleted > 0 ? postMean - preMean : NaN;
    const gainPct = nCompleted > 0 && preMean > 0 ? Math.round(((postMean - preMean) / preMean) * 100) : NaN;
    const cefrUpgradedPct = nCompleted > 0 ? Math.round((cefrUpgradedCount / nCompleted) * 100) : 0;

    // Criteria Stats
    const criteriaStats = CRITERIA.map((c) => {
      const cPre = nCompleted > 0 ? critPreSum[c.key] / nCompleted : NaN;
      const cPost = nCompleted > 0 ? critPostSum[c.key] / nCompleted : NaN;
      const delta = nCompleted > 0 ? cPost - cPre : NaN;
      return { key: c.key, zh: c.zh, en: c.en, pre: cPre, post: cPost, delta };
    });

    let bestCrit = null;
    let weakCrit = null;
    if (nCompleted > 0) {
      bestCrit = [...criteriaStats].sort((a, b) => b.delta - a.delta)[0];
      weakCrit = [...criteriaStats].sort((a, b) => a.post - b.post || a.delta - b.delta)[0];
    }

    // Scaffolds per activity decay
    const stepSums = [];
    const stepCounts = [];
    let allScaffoldsSum = 0;
    let allScaffoldsCount = 0;

    for (const e of entries) {
      const arr = e.result.scaffoldsPerActivity;
      if (!Array.isArray(arr) || arr.length === 0) continue;
      for (let i = 0; i < arr.length; i++) {
        const val = Number(arr[i]);
        if (!Number.isFinite(val)) continue;
        stepSums[i] = (stepSums[i] || 0) + val;
        stepCounts[i] = (stepCounts[i] || 0) + 1;
        allScaffoldsSum += val;
        allScaffoldsCount++;
      }
    }

    const scaffoldSeries = stepSums.map((sum, i) => ({
      step: i + 1,
      avg: sum / stepCounts[i],
      n: stepCounts[i],
    }));

    const firstScaffold = scaffoldSeries.length > 0 ? scaffoldSeries[0].avg : NaN;
    const lastScaffold = scaffoldSeries.length > 0 ? scaffoldSeries[scaffoldSeries.length - 1].avg : NaN;
    const scaffoldDecayPct =
      Number.isFinite(firstScaffold) && firstScaffold > 0 && Number.isFinite(lastScaffold)
        ? Math.round(((firstScaffold - lastScaffold) / firstScaffold) * 100)
        : NaN;
    const avgScaffolds = allScaffoldsCount > 0 ? allScaffoldsSum / allScaffoldsCount : NaN;

    const avgCompletedMinutes = nCompleted > 0 ? Math.round(completedMinutesSum / nCompleted) : NaN;
    const avgAiAdvice = startedCount > 0 ? aiAdviceSum / startedCount : NaN;

    return {
      totalRecords,
      uniqueStudents: uniqueStudentSet.size,
      nCompleted,
      nInProgress: inProgress.length,
      nNotStarted: notStarted.length,
      completionRate,
      preMean,
      postMean,
      gainAbs,
      gainPct,
      preCefrCounts,
      postCefrCounts,
      cefrUpgradedCount,
      cefrUpgradedPct,
      criteriaStats,
      bestCrit,
      weakCrit,
      scaffoldSeries,
      firstScaffold,
      lastScaffold,
      scaffoldDecayPct,
      avgScaffolds,
      avgCompletedMinutes,
      avgAiAdvice,
      writing: {
        n: writingStats.n,
        pre: writingStats.n > 0 ? writingStats.preSum / writingStats.n : NaN,
        post: writingStats.n > 0 ? writingStats.postSum / writingStats.n : NaN,
      },
      speaking: {
        n: speakingStats.n,
        pre: speakingStats.n > 0 ? speakingStats.preSum / speakingStats.n : NaN,
        post: speakingStats.n > 0 ? speakingStats.postSum / speakingStats.n : NaN,
      },
      completedEntries: completed,
    };
  }

  // ---------- AI Insight Generator ----------
  function generateAIInsight(scope, metrics, childSummaries) {
    const { level, school, teacher, cls, practice } = scope;
    if (metrics.totalRecords === 0 || metrics.nCompleted === 0) {
      return `目前篩選範圍尚無已完成的練習紀錄，暫無法進行前後測成效歸因。建議檢查領域篩選條件或切換至其他任務單元。`;
    }

    const skillNote =
      state.skillFilter === 'writing'
        ? '（僅計入寫作任務）'
        : state.skillFilter === 'speaking'
          ? '（僅計入口說任務）'
          : '';

    let subjectIntro = '';
    if (level === 'platform') {
      subjectIntro = `全平台跨 <span class="ai-hl-blue">3 所學校、${metrics.uniqueStudents} 位學生</span>（共 ${metrics.totalRecords} 筆指派紀錄${skillNote}）`;
    } else if (level === 'school') {
      subjectIntro = `<span class="ai-hl-blue">${esc(school.name)}</span>（${esc(school.city)}・${esc(school.type)}，${metrics.uniqueStudents} 位學生、${metrics.totalRecords} 筆紀錄${skillNote}）`;
    } else if (level === 'teacher') {
      subjectIntro = `<span class="ai-hl-blue">${esc(teacher.name)}</span>所指導的 ${teacher.classes.length} 個班級（共 ${metrics.uniqueStudents} 位學生、${metrics.totalRecords} 筆紀錄${skillNote}）`;
    } else if (level === 'class') {
      subjectIntro = `<span class="ai-hl-blue">${esc(cls.name)}</span>全班 ${cls.students.length} 位學生（${metrics.totalRecords} 筆練習紀錄${skillNote}）`;
    } else if (level === 'practice') {
      const skillZh = practice.skill === 'writing' ? '寫作' : '口說';
      subjectIntro = `練習任務「<span class="ai-hl-blue">${esc(practice.title)}</span>」（${skillZh}・${esc(practice.genre)}，共 ${metrics.totalRecords} 位學生）`;
    }

    const scoreSummary = `完成率達 <span class="ai-hl-cyan">${metrics.completionRate}%</span>（已完成 ${metrics.nCompleted} 筆）；在已完成前後測比對的樣本中，整體平均從 <span class="ai-hl-blue">${fmt1(metrics.preMean)} 分</span>提升至 <span class="ai-hl-cyan">${fmt1(metrics.postMean)} 分</span>（<span class="ai-hl-cyan">${fmtSigned1(metrics.gainAbs)} 分 / ${fmtSignedPct(metrics.gainPct)}</span>），且有 <span class="ai-hl-amber">${metrics.cefrUpgradedCount} 人次（${metrics.cefrUpgradedPct}%）</span>在 CEFR 等級上至少升一級。`;

    let criteriaSentence = '';
    if (metrics.bestCrit && metrics.weakCrit) {
      if (metrics.bestCrit.key === metrics.weakCrit.key) {
        criteriaSentence = `四項向度以「<span class="ai-hl-cyan">${metrics.bestCrit.zh}</span>」進步最明顯（${fmtSigned1(metrics.bestCrit.delta)} 分），但該向度整體均分（${fmt1(metrics.weakCrit.post)} 分）仍有向上空間，可持續補強。`;
      } else {
        criteriaSentence = `向度表現上，「<span class="ai-hl-cyan">${metrics.bestCrit.zh}</span>」進步幅度最大（${fmt1(metrics.bestCrit.pre)} → ${fmt1(metrics.bestCrit.post)}，${fmtSigned1(metrics.bestCrit.delta)} 分）；相對而言，「<span class="ai-hl-amber">${metrics.weakCrit.zh}</span>」後測均分為 ${fmt1(metrics.weakCrit.post)} 分，建議列為後續教學加強重點。`;
      }
    }

    let scaffoldSentence = '';
    if (metrics.scaffoldSeries.length >= 2) {
      const diff = metrics.firstScaffold - metrics.lastScaffold;
      if (diff > 0.05) {
        scaffoldSentence = `AI 鷹架依賴度由活動 1 的 ${fmt1(metrics.firstScaffold)} 次降至活動 ${metrics.scaffoldSeries.length} 的 ${fmt1(metrics.lastScaffold)} 次（下降 <span class="ai-hl-cyan">${metrics.scaffoldDecayPct}%</span>），顯示學生正逐步建立自主表達能力。`;
      } else {
        scaffoldSentence = `活動歷程平均鷹架維持在 ${fmt1(metrics.avgScaffolds)} 次左右，顯示學生於高階任務仍積極運用 AI 提示輔助構思。`;
      }
    }

    let actionSentence = '';
    if (childSummaries && childSummaries.length > 0 && level !== 'practice') {
      const validChildren = childSummaries.filter((c) => c.metrics.nCompleted > 0);
      if (validChildren.length > 1) {
        const topChild = [...validChildren].sort((a, b) => b.metrics.gainAbs - a.metrics.gainAbs)[0];
        const unitLabel =
          level === 'platform'
            ? '學校'
            : level === 'school'
              ? '教師團隊'
              : level === 'teacher'
                ? '班級'
                : '練習任務';
        actionSentence = `在各${unitLabel}中，以「<span class="ai-hl-blue">${esc(topChild.label)}</span>」進步最為領先（${fmtSigned1(topChild.metrics.gainAbs)} 分）。`;
      }
    }

    const pendingTotal = metrics.nInProgress + metrics.nNotStarted;
    if (pendingTotal > 0 && (level === 'class' || level === 'practice' || level === 'teacher')) {
      actionSentence += `目前尚有 <span class="ai-hl-amber">${metrics.nInProgress} 筆進行中、${metrics.nNotStarted} 筆未開始</span>，建議優先追蹤未完課名單以放大整體成效。`;
    }

    return `${subjectIntro}${scoreSummary}${criteriaSentence}${scaffoldSentence}${actionSentence}`;
  }

  // ---------- Child Units Builder ----------
  function getChildUnits(scope) {
    const { level, school, teacher, cls } = scope;
    if (level === 'platform') {
      return DATA.schools.map((s) => {
        const entries = collectEntries({ school: s }, state.skillFilter);
        const m = computeMetrics(entries);
        const totalClasses = s.teachers.reduce((acc, t) => acc + t.classes.length, 0);
        return {
          type: 'school',
          id: s.id,
          label: s.name,
          subLabel: `${s.city}・${s.type}・${s.teachers.length} 位教師・${totalClasses} 班`,
          metrics: m,
        };
      });
    }
    if (level === 'school') {
      return school.teachers.map((t) => {
        const entries = collectEntries({ school, teacher: t }, state.skillFilter);
        const m = computeMetrics(entries);
        const studentTotal = t.classes.reduce((acc, c) => acc + c.students.length, 0);
        return {
          type: 'teacher',
          id: t.id,
          label: t.name,
          subLabel: `負責 ${t.classes.length} 個班級・${studentTotal} 位學生`,
          metrics: m,
        };
      });
    }
    if (level === 'teacher') {
      return teacher.classes.map((c) => {
        const entries = collectEntries({ school, teacher, cls: c }, state.skillFilter);
        const m = computeMetrics(entries);
        const filteredPracticeCount =
          state.skillFilter === 'all'
            ? c.practices.length
            : c.practices.filter((p) => p.skill === state.skillFilter).length;
        return {
          type: 'class',
          id: c.id,
          label: c.name,
          subLabel: `${c.grade}・${c.students.length} 位學生・${filteredPracticeCount} 份練習`,
          metrics: m,
        };
      });
    }
    if (level === 'class') {
      return cls.practices
        .filter((p) => state.skillFilter === 'all' || p.skill === state.skillFilter)
        .map((p) => {
          const entries = collectEntries({ school, teacher, cls, practice: p }, 'all');
          const m = computeMetrics(entries);
          const skillZh = p.skill === 'writing' ? '寫作' : '口說';
          return {
            type: 'practice',
            id: p.id,
            label: p.title,
            skill: p.skill,
            subLabel: `${skillZh}・${p.genre}・${p.startDate} ~ ${p.endDate}・${p.activityCount} 活動`,
            metrics: m,
          };
        });
    }
    return [];
  }

  // ---------- Drilldown Actions ----------
  function drillInto(type, id) {
    if (type === 'school') {
      state.schoolId = id;
      state.teacherId = null;
      state.classId = null;
      state.practiceId = null;
    } else if (type === 'teacher') {
      state.teacherId = id;
      state.classId = null;
      state.practiceId = null;
    } else if (type === 'class') {
      state.classId = id;
      state.practiceId = null;
      state.rosterSearch = '';
      state.rosterStatus = 'all';
    } else if (type === 'practice') {
      const scope = getScope();
      const targetP = scope.cls?.practices.find((p) => p.id === id);
      if (targetP && state.skillFilter !== 'all' && targetP.skill !== state.skillFilter) {
        state.skillFilter = 'all';
      }
      state.practiceId = id;
      state.rosterSearch = '';
      state.rosterStatus = 'all';
    }
    render();
  }

  function navigateToLevel(targetLevel) {
    if (targetLevel === 'platform') {
      state.schoolId = null;
      state.teacherId = null;
      state.classId = null;
      state.practiceId = null;
    } else if (targetLevel === 'school') {
      state.teacherId = null;
      state.classId = null;
      state.practiceId = null;
    } else if (targetLevel === 'teacher') {
      state.classId = null;
      state.practiceId = null;
    } else if (targetLevel === 'class') {
      state.practiceId = null;
    }
    state.rosterSearch = '';
    state.rosterStatus = 'all';
    render();
  }

  function navigateUp() {
    const { level } = getScope();
    if (level === 'practice') navigateToLevel('class');
    else if (level === 'class') navigateToLevel('teacher');
    else if (level === 'teacher') navigateToLevel('school');
    else if (level === 'school') navigateToLevel('platform');
  }

  // ---------- Render Header & Breadcrumb ----------
  function renderHeader(scope, metrics) {
    const { level, school, teacher, cls, practice } = scope;

    document.getElementById('termLabel').textContent = DATA.meta?.term || '115 學年度第一學期';
    document.getElementById('footerNote').textContent = DATA.meta?.note || '示範資料，非真實學生成績';

    // Skill Filter buttons
    const skillButtons = document.querySelectorAll('#skillFilterGroup .filter-pill');
    skillButtons.forEach((btn) => {
      const skill = btn.dataset.skill;
      if (level === 'practice') {
        btn.disabled = true;
        btn.classList.toggle('active', skill === practice.skill);
        btn.title = '單份練習卷已固定領域';
      } else {
        btn.disabled = false;
        btn.classList.toggle('active', skill === state.skillFilter);
        btn.title = '';
      }
    });

    // Back button
    const btnBack = document.getElementById('btnBackUp');
    btnBack.disabled = level === 'platform';

    // Breadcrumb trail
    const crumbs = [{ level: 'platform', label: '全部學校（平台總覽）' }];
    if (school) crumbs.push({ level: 'school', label: school.name });
    if (teacher) crumbs.push({ level: 'teacher', label: teacher.name });
    if (cls) crumbs.push({ level: 'class', label: cls.name });
    if (practice) crumbs.push({ level: 'practice', label: practice.title });

    const nav = document.getElementById('breadcrumbNav');
    nav.innerHTML = crumbs
      .map((c, idx) => {
        const isLast = idx === crumbs.length - 1;
        const sep = idx > 0 ? '<span class="crumb-sep">›</span>' : '';
        return `${sep}<button type="button" class="crumb-btn ${isLast ? 'current' : ''}" data-level="${c.level}" ${
          isLast ? 'aria-current="page"' : ''
        }>${esc(c.label)}</button>`;
      })
      .join('');

    const levelNames = {
      platform: '層級：全平台總覽',
      school: '層級：學校戰情',
      teacher: '層級：教師總覽',
      class: '層級：班級戰情',
      practice: '層級：單份練習卷',
    };
    document.getElementById('scopeLevelBadge').textContent = levelNames[level];
    document.getElementById('scopeSampleBadge').textContent = `有效樣本 n = ${metrics.nCompleted.toLocaleString()} 筆`;
  }

  // ---------- Render Row 1: Hero KPIs & AI Insight ----------
  function renderHeroAndInsight(scope, metrics, childSummaries) {
    document.getElementById('heroSampleNote').textContent = `已完成 n = ${metrics.nCompleted.toLocaleString()} 筆`;

    animateValue(document.getElementById('kpiPreScore'), 'pre', metrics.preMean, fmt1);
    animateValue(document.getElementById('kpiPostScore'), 'post', metrics.postMean, fmt1);
    animateValue(document.getElementById('kpiGainAbs'), 'gainAbs', metrics.gainAbs, (v) => `${fmtSigned1(v)} 分`);
    animateValue(document.getElementById('kpiGainPct'), 'gainPct', metrics.gainPct, fmtSignedPct);

    // Mini Writing vs Speaking split
    const splitEl = document.getElementById('skillMiniSplit');
    const chips = [];
    if (metrics.writing.n > 0) {
      chips.push(
        `<span class="skill-mini-chip"><span style="color:#00D2FF">寫作</span> ${fmt1(metrics.writing.pre)}→<strong style="color:#00F5D4">${fmt1(metrics.writing.post)}</strong></span>`
      );
    }
    if (metrics.speaking.n > 0) {
      chips.push(
        `<span class="skill-mini-chip"><span style="color:#FFB020">口說</span> ${fmt1(metrics.speaking.pre)}→<strong style="color:#00F5D4">${fmt1(metrics.speaking.post)}</strong></span>`
      );
    }
    splitEl.innerHTML = chips.join('');

    // Completion stats
    document.getElementById('uniqueStudentsBadge').textContent = `${metrics.nCompleted.toLocaleString()}/${metrics.totalRecords.toLocaleString()}・不重複 ${metrics.uniqueStudents.toLocaleString()} 人`;
    document.getElementById('statCompleted').textContent = `${metrics.nCompleted.toLocaleString()} 筆`;
    document.getElementById('statInProgress').textContent = `${metrics.nInProgress.toLocaleString()} 筆`;
    document.getElementById('statNotStarted').textContent = `${metrics.nNotStarted.toLocaleString()} 筆`;
    document.getElementById('statTotalRecords').textContent = `${metrics.totalRecords.toLocaleString()} 筆`;

    // CEFR Upgrade & Engagement
    animateValue(document.getElementById('kpiCefrUpgradePct'), 'cefrPct', metrics.cefrUpgradedPct, (v) => `${Math.round(v)}%`);
    document.getElementById('kpiCefrUpgradeCount').textContent = `${metrics.cefrUpgradedCount.toLocaleString()} / ${metrics.nCompleted.toLocaleString()} 人次`;
    document.getElementById('cefrUpgradeBar').style.width = `${Math.min(100, Math.max(0, metrics.cefrUpgradedPct))}%`;

    document.getElementById('kpiAvgMinutes').textContent = Number.isFinite(metrics.avgCompletedMinutes)
      ? `${metrics.avgCompletedMinutes} 分`
      : '-- 分';
    document.getElementById('kpiAiAdvice').textContent = Number.isFinite(metrics.avgAiAdvice)
      ? `${metrics.avgAiAdvice.toFixed(1)} 次/生`
      : '-- 次';

    // AI Insight
    document.getElementById('aiInsightBox').innerHTML = generateAIInsight(scope, metrics, childSummaries);
  }

  // ---------- Render Criteria Breakdown List ----------
  function renderCriteriaBreakdown(metrics) {
    const highlightsEl = document.getElementById('criteriaHighlights');
    const breakdownEl = document.getElementById('criteriaBreakdown');

    if (metrics.nCompleted === 0) {
      highlightsEl.innerHTML = '';
      breakdownEl.innerHTML = '<div class="empty-state">尚無已完成樣本</div>';
      return;
    }

    highlightsEl.innerHTML = `
      <span class="crit-tag best">進步最多：${esc(metrics.bestCrit.zh)} (${fmtSigned1(metrics.bestCrit.delta)})</span>
      <span class="crit-tag weak">最需加強：${esc(metrics.weakCrit.zh)} (${fmt1(metrics.weakCrit.post)})</span>
    `;

    breakdownEl.innerHTML = metrics.criteriaStats
      .map((c) => {
        const isBest = metrics.bestCrit && c.key === metrics.bestCrit.key;
        const isWeak = metrics.weakCrit && c.key === metrics.weakCrit.key;
        const cls = isBest ? 'is-best' : isWeak ? 'is-weak' : '';
        const preW = Math.min(100, Math.max(0, (c.pre / 5) * 100));
        const postW = Math.min(100, Math.max(0, (c.post / 5) * 100));
        return `
          <div class="crit-row ${cls}">
            <div class="crit-row-top">
              <span class="crit-name">${esc(c.zh)}</span>
              <span class="crit-delta">${fmtSigned1(c.delta)} 分</span>
            </div>
            <div class="crit-row-scores">
              <span>前 ${fmt1(c.pre)}</span>
              <span style="color:#00F5D4;font-weight:700;">後 ${fmt1(c.post)}</span>
            </div>
            <div class="crit-bar-wrap" title="前測 ${fmt1(c.pre)} / 後測 ${fmt1(c.post)}">
              <div class="crit-bar-post" style="width:${postW}%"></div>
              <div class="crit-bar-pre" style="width:${preW}%"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // ---------- ECharts Helpers & Charts ----------
  function getOrInitChart(id) {
    if (typeof window.echarts === 'undefined') return null;
    const el = document.getElementById(id);
    if (!el) return null;
    if (!charts[id]) {
      charts[id] = window.echarts.getInstanceByDom(el) || window.echarts.init(el, null, { renderer: 'canvas' });
    }
    return charts[id];
  }

  function renderECharts(scope, metrics, entries) {
    if (typeof window.echarts === 'undefined') {
      ['chartCompletionGauge', 'chartCefr', 'chartRadar', 'chartScaffolds', 'chartTelemetry'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) {
          el.innerHTML = '<div class="empty-state">無法載入 ECharts 圖表庫，請檢查網路連線。</div>';
        }
      });
      return;
    }

    // 1. Completion Ring Gauge
    const gaugeChart = getOrInitChart('chartCompletionGauge');
    if (gaugeChart) {
      gaugeChart.setOption(
        {
          series: [
            {
              type: 'gauge',
              startAngle: 90,
              endAngle: -270,
              radius: '90%',
              pointer: { show: false },
              progress: {
                show: true,
                overlap: false,
                roundCap: true,
                clip: false,
                itemStyle: {
                  color: new window.echarts.graphic.LinearGradient(0, 0, 1, 1, [
                    { offset: 0, color: '#00D2FF' },
                    { offset: 1, color: '#00F5D4' },
                  ]),
                  shadowBlur: 14,
                  shadowColor: 'rgba(0, 245, 212, 0.65)',
                },
              },
              axisLine: {
                lineStyle: {
                  width: 9,
                  color: [[1, 'rgba(148, 163, 184, 0.14)']],
                },
              },
              splitLine: { show: false },
              axisTick: { show: false },
              axisLabel: { show: false },
              data: [{ value: metrics.completionRate }],
              detail: {
                valueAnimation: true,
                offsetCenter: [0, 0],
                fontSize: 20,
                fontWeight: 700,
                fontFamily: 'JetBrains Mono, monospace',
                color: '#F1F5F9',
                formatter: '{value}%',
              },
            },
          ],
        },
        true
      );
    }

    // 2. CEFR Distribution Bar Chart
    const cefrChart = getOrInitChart('chartCefr');
    if (cefrChart) {
      document.getElementById('cefrChartNote').textContent = `完成樣本 n = ${metrics.nCompleted.toLocaleString()}`;
      const preVals = CEFR_BANDS.map((b) => metrics.preCefrCounts[b] || 0);
      const postVals = CEFR_BANDS.map((b) => metrics.postCefrCounts[b] || 0);
      cefrChart.setOption(
        {
          tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'shadow' },
            backgroundColor: 'rgba(8, 15, 32, 0.95)',
            borderColor: 'rgba(0, 210, 255, 0.45)',
            textStyle: { color: '#F1F5F9', fontFamily: 'Noto Sans TC, sans-serif', fontSize: 12 },
            formatter: (params) => {
              const band = params[0]?.axisValue || '';
              const pre = params[0]?.value ?? 0;
              const post = params[1]?.value ?? 0;
              const diff = post - pre;
              const diffStr = diff > 0 ? `+${diff}` : `${diff}`;
              return `<div style="font-weight:700;margin-bottom:4px;color:#00D2FF">CEFR ${band}</div>
                <div>前測人數：<span style="font-family:JetBrains Mono">${pre}</span></div>
                <div>後測人數：<span style="font-family:JetBrains Mono;color:#00F5D4">${post}</span></div>
                <div>淨變化：<span style="font-family:JetBrains Mono;color:${diff >= 0 ? '#00F5D4' : '#FFB020'}">${diffStr} 人次</span></div>`;
            },
          },
          legend: {
            data: ['前測', '後測'],
            top: 2,
            right: 4,
            textStyle: { color: '#94A3B8', fontSize: 11 },
            itemWidth: 12,
            itemHeight: 8,
          },
          grid: { left: 36, right: 12, top: 32, bottom: 26 },
          xAxis: {
            type: 'category',
            data: CEFR_BANDS,
            axisLine: { lineStyle: { color: 'rgba(56, 189, 248, 0.25)' } },
            axisLabel: { color: '#CBD5E1', fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 },
          },
          yAxis: {
            type: 'value',
            splitLine: { lineStyle: { color: 'rgba(56, 189, 248, 0.08)', type: 'dashed' } },
            axisLabel: { color: '#64748B', fontFamily: 'JetBrains Mono, monospace', fontSize: 11 },
          },
          series: [
            {
              name: '前測',
              type: 'bar',
              barMaxWidth: 18,
              itemStyle: {
                color: 'rgba(148, 163, 184, 0.35)',
                borderColor: '#64748B',
                borderWidth: 1,
                borderRadius: [3, 3, 0, 0],
              },
              data: preVals,
            },
            {
              name: '後測',
              type: 'bar',
              barMaxWidth: 18,
              itemStyle: {
                color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: '#00F5D4' },
                  { offset: 1, color: 'rgba(0, 210, 255, 0.28)' },
                ]),
                borderRadius: [4, 4, 0, 0],
                shadowBlur: 12,
                shadowColor: 'rgba(0, 245, 212, 0.45)',
              },
              label: {
                show: true,
                position: 'top',
                color: '#00F5D4',
                fontFamily: 'JetBrains Mono, monospace',
                fontSize: 10,
                formatter: (p) => (p.value > 0 ? p.value : ''),
              },
              data: postVals,
            },
          ],
        },
        true
      );
    }

    // 3. 4 Criteria Radar Chart
    const radarChart = getOrInitChart('chartRadar');
    if (radarChart) {
      const preArr = metrics.criteriaStats.map((c) => (Number.isFinite(c.pre) ? Number(c.pre.toFixed(2)) : 0));
      const postArr = metrics.criteriaStats.map((c) => (Number.isFinite(c.post) ? Number(c.post.toFixed(2)) : 0));
      radarChart.setOption(
        {
          tooltip: {
            trigger: 'item',
            backgroundColor: 'rgba(8, 15, 32, 0.95)',
            borderColor: 'rgba(0, 210, 255, 0.45)',
            textStyle: { color: '#F1F5F9', fontSize: 12 },
          },
          legend: {
            data: ['前測', '後測'],
            bottom: 0,
            textStyle: { color: '#94A3B8', fontSize: 11 },
            itemWidth: 12,
            itemHeight: 8,
          },
          radar: {
            center: ['50%', '46%'],
            radius: '62%',
            splitNumber: 5,
            indicator: CRITERIA.map((c) => ({ name: c.zh, max: 5 })),
            axisName: {
              color: '#CBD5E1',
              fontSize: 11,
              fontFamily: 'Noto Sans TC, sans-serif',
            },
            splitLine: { lineStyle: { color: 'rgba(56, 189, 248, 0.16)' } },
            splitArea: { areaStyle: { color: ['rgba(0, 210, 255, 0.02)', 'rgba(10, 17, 34, 0.25)'] } },
            axisLine: { lineStyle: { color: 'rgba(56, 189, 248, 0.22)' } },
          },
          series: [
            {
              type: 'radar',
              data: [
                {
                  name: '前測',
                  value: preArr,
                  symbol: 'circle',
                  symbolSize: 4,
                  lineStyle: { color: '#FFB020', width: 1.6, type: 'dashed' },
                  itemStyle: { color: '#FFB020' },
                  areaStyle: { color: 'rgba(255, 176, 32, 0.1)' },
                },
                {
                  name: '後測',
                  value: postArr,
                  symbol: 'circle',
                  symbolSize: 5,
                  lineStyle: {
                    color: '#00F5D4',
                    width: 2.4,
                    shadowBlur: 12,
                    shadowColor: 'rgba(0, 245, 212, 0.75)',
                  },
                  itemStyle: { color: '#00F5D4' },
                  areaStyle: { color: 'rgba(0, 210, 255, 0.28)' },
                },
              ],
            },
          ],
        },
        true
      );
    }

    // 4. Scaffolding Decay Line/Area Chart
    const scaffoldChart = getOrInitChart('chartScaffolds');
    const decayBadge = document.getElementById('scaffoldDecayBadge');
    if (Number.isFinite(metrics.scaffoldDecayPct)) {
      const sign = metrics.scaffoldDecayPct >= 0 ? `-${metrics.scaffoldDecayPct}%` : `+${Math.abs(metrics.scaffoldDecayPct)}%`;
      decayBadge.textContent = `末步較首步 ${sign}`;
    } else {
      decayBadge.textContent = '尚無鷹架資料';
    }

    if (scaffoldChart) {
      const xLabels = metrics.scaffoldSeries.map((s) => `活動 ${s.step}`);
      const yVals = metrics.scaffoldSeries.map((s) => Number(s.avg.toFixed(2)));
      scaffoldChart.setOption(
        {
          tooltip: {
            trigger: 'axis',
            backgroundColor: 'rgba(8, 15, 32, 0.95)',
            borderColor: 'rgba(0, 245, 212, 0.45)',
            textStyle: { color: '#F1F5F9', fontSize: 12 },
            formatter: (params) => {
              const p = params[0];
              if (!p) return '';
              const item = metrics.scaffoldSeries[p.dataIndex];
              return `<div style="font-weight:700;color:#00F5D4">${p.axisValue}</div>
                <div>平均鷹架提示數：<span style="font-family:JetBrains Mono">${item.avg.toFixed(2)}</span> / 4</div>
                <div>統計人次：<span style="font-family:JetBrains Mono">${item.n}</span> 筆</div>`;
            },
          },
          grid: { left: 36, right: 18, top: 28, bottom: 26 },
          xAxis: {
            type: 'category',
            boundaryGap: false,
            data: xLabels,
            axisLine: { lineStyle: { color: 'rgba(56, 189, 248, 0.25)' } },
            axisLabel: { color: '#CBD5E1', fontSize: 11 },
          },
          yAxis: {
            type: 'value',
            min: 0,
            max: 4,
            interval: 1,
            splitLine: { lineStyle: { color: 'rgba(56, 189, 248, 0.08)', type: 'dashed' } },
            axisLabel: { color: '#64748B', fontFamily: 'JetBrains Mono, monospace', fontSize: 11 },
          },
          series: [
            {
              name: '平均鷹架數',
              type: 'line',
              smooth: 0.35,
              symbol: 'circle',
              symbolSize: 8,
              itemStyle: {
                color: '#00F5D4',
                borderColor: '#050811',
                borderWidth: 2,
                shadowBlur: 10,
                shadowColor: 'rgba(0, 245, 212, 0.85)',
              },
              lineStyle: {
                width: 3,
                color: new window.echarts.graphic.LinearGradient(0, 0, 1, 0, [
                  { offset: 0, color: '#FFB020' },
                  { offset: 0.45, color: '#00D2FF' },
                  { offset: 1, color: '#00F5D4' },
                ]),
                shadowBlur: 14,
                shadowColor: 'rgba(0, 210, 255, 0.7)',
              },
              areaStyle: {
                color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: 'rgba(0, 245, 212, 0.32)' },
                  { offset: 1, color: 'rgba(0, 210, 255, 0.01)' },
                ]),
              },
              label: {
                show: true,
                position: 'top',
                color: '#E2E8F0',
                fontFamily: 'JetBrains Mono, monospace',
                fontSize: 11,
                formatter: (p) => Number(p.value).toFixed(1),
              },
              data: yVals,
            },
          ],
        },
        true
      );
    }

    // 5. Telemetry Chart (Scatter / Weekly Trend / Score Distribution)
    renderTelemetryChart(scope, metrics, entries);
  }

  function renderTelemetryChart(scope, metrics, entries) {
    const chart = getOrInitChart('chartTelemetry');
    if (!chart) return;

    const tabBtns = document.querySelectorAll('#telemetryTabs .tab-btn');
    tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === state.telemetryTab));

    const subnote = document.getElementById('telemetrySubnote');

    if (state.telemetryTab === 'scatter') {
      subnote.textContent = '對角虛線以上（青綠點）代表後測超越前測；游標懸停可檢視個別作答細節';
      const improvedPts = [];
      const otherPts = [];

      for (const e of metrics.completedEntries) {
        const x = Number(mean4(e.result.pre).toFixed(2));
        const y = Number(mean4(e.result.post).toFixed(2));
        const point = {
          value: [x, y],
          meta: {
            student: e.studentName,
            cls: e.cls.name,
            practice: e.practice.title,
            preCefr: e.result.pre.cefr,
            postCefr: e.result.post.cefr,
          },
        };
        if (y > x) improvedPts.push(point);
        else otherPts.push(point);
      }

      const ptSize = metrics.nCompleted > 400 ? 5 : metrics.nCompleted > 120 ? 7 : 9;

      chart.setOption(
        {
          tooltip: {
            trigger: 'item',
            backgroundColor: 'rgba(8, 15, 32, 0.95)',
            borderColor: 'rgba(0, 210, 255, 0.45)',
            textStyle: { color: '#F1F5F9', fontSize: 12 },
            formatter: (p) => {
              const m = p.data?.meta;
              if (!m) return '';
              const [x, y] = p.data.value;
              const delta = y - x;
              return `<div style="font-weight:700;color:#00D2FF">${esc(m.student)}（${esc(m.cls)}）</div>
                <div style="color:#94A3B8;font-size:11px;margin-bottom:4px">${esc(m.practice)}</div>
                <div>前測 → 後測：<span style="font-family:JetBrains Mono">${x.toFixed(1)} → <strong style="color:#00F5D4">${y.toFixed(1)}</strong></span>（${fmtSigned1(delta)}）</div>
                <div>CEFR：<span style="font-family:JetBrains Mono">${m.preCefr} → ${m.postCefr}</span></div>`;
            },
          },
          legend: {
            data: ['進步樣本', '持平／待加強'],
            top: 0,
            right: 4,
            textStyle: { color: '#94A3B8', fontSize: 11 },
          },
          grid: { left: 42, right: 18, top: 30, bottom: 34 },
          xAxis: {
            name: '前測分數',
            nameLocation: 'middle',
            nameGap: 22,
            nameTextStyle: { color: '#94A3B8', fontSize: 11 },
            type: 'value',
            min: 0,
            max: 5,
            splitLine: { lineStyle: { color: 'rgba(56, 189, 248, 0.08)', type: 'dashed' } },
            axisLabel: { color: '#64748B', fontFamily: 'JetBrains Mono, monospace' },
          },
          yAxis: {
            name: '後測',
            nameTextStyle: { color: '#94A3B8', fontSize: 11 },
            type: 'value',
            min: 0,
            max: 5,
            splitLine: { lineStyle: { color: 'rgba(56, 189, 248, 0.08)', type: 'dashed' } },
            axisLabel: { color: '#64748B', fontFamily: 'JetBrains Mono, monospace' },
          },
          series: [
            {
              name: '進步樣本',
              type: 'scatter',
              symbolSize: ptSize,
              itemStyle: { color: 'rgba(0, 245, 212, 0.72)' },
              data: improvedPts,
              markLine: {
                silent: true,
                symbol: 'none',
                lineStyle: { color: 'rgba(148, 163, 184, 0.45)', type: 'dashed', width: 1.4 },
                label: { show: false },
                data: [[{ coord: [0, 0] }, { coord: [5, 5] }]],
              },
            },
            {
              name: '持平／待加強',
              type: 'scatter',
              symbolSize: ptSize + 1,
              itemStyle: { color: 'rgba(255, 176, 32, 0.85)' },
              data: otherPts,
            },
          ],
        },
        true
      );
    } else if (state.telemetryTab === 'trend') {
      subnote.textContent = '依完成測驗日期（postDate）按週彙整前測與後測平均軌跡及完課量';
      const weekMap = new Map();
      for (const e of metrics.completedEntries) {
        const dStr = e.result.postDate || e.result.preDate || e.practice.startDate;
        if (!dStr) continue;
        const dt = new Date(`${dStr}T00:00:00Z`);
        if (Number.isNaN(dt.getTime())) continue;
        // Monday of the week
        const day = dt.getUTCDay();
        const diffToMon = (day + 6) % 7;
        const mon = new Date(dt.getTime() - diffToMon * 86400000);
        const weekKey = mon.toISOString().slice(0, 10);
        if (!weekMap.has(weekKey)) {
          weekMap.set(weekKey, { key: weekKey, preSum: 0, postSum: 0, n: 0 });
        }
        const bucket = weekMap.get(weekKey);
        bucket.preSum += mean4(e.result.pre);
        bucket.postSum += mean4(e.result.post);
        bucket.n++;
      }

      const weeks = [...weekMap.values()].sort((a, b) => a.key.localeCompare(b.key));
      const labels = weeks.map((w) => w.key.slice(5).replace('-', '/'));
      const preVals = weeks.map((w) => Number((w.preSum / w.n).toFixed(2)));
      const postVals = weeks.map((w) => Number((w.postSum / w.n).toFixed(2)));
      const counts = weeks.map((w) => w.n);

      chart.setOption(
        {
          tooltip: {
            trigger: 'axis',
            backgroundColor: 'rgba(8, 15, 32, 0.95)',
            borderColor: 'rgba(0, 210, 255, 0.45)',
            textStyle: { color: '#F1F5F9', fontSize: 12 },
          },
          legend: {
            data: ['前測均分', '後測均分', '完課筆數'],
            top: 0,
            right: 4,
            textStyle: { color: '#94A3B8', fontSize: 11 },
          },
          grid: { left: 36, right: 38, top: 32, bottom: 26 },
          xAxis: {
            type: 'category',
            data: labels,
            axisLine: { lineStyle: { color: 'rgba(56, 189, 248, 0.25)' } },
            axisLabel: { color: '#94A3B8', fontSize: 10 },
          },
          yAxis: [
            {
              type: 'value',
              min: 0,
              max: 5,
              splitLine: { lineStyle: { color: 'rgba(56, 189, 248, 0.08)', type: 'dashed' } },
              axisLabel: { color: '#64748B', fontFamily: 'JetBrains Mono' },
            },
            {
              type: 'value',
              splitLine: { show: false },
              axisLabel: { color: '#475569', fontFamily: 'JetBrains Mono', fontSize: 10 },
            },
          ],
          series: [
            {
              name: '完課筆數',
              type: 'bar',
              yAxisIndex: 1,
              barMaxWidth: 16,
              itemStyle: { color: 'rgba(0, 210, 255, 0.16)', borderRadius: [3, 3, 0, 0] },
              data: counts,
            },
            {
              name: '前測均分',
              type: 'line',
              smooth: 0.3,
              lineStyle: { color: '#FFB020', width: 1.8, type: 'dashed' },
              itemStyle: { color: '#FFB020' },
              data: preVals,
            },
            {
              name: '後測均分',
              type: 'line',
              smooth: 0.3,
              lineStyle: {
                color: '#00F5D4',
                width: 2.6,
                shadowBlur: 12,
                shadowColor: 'rgba(0, 245, 212, 0.7)',
              },
              itemStyle: { color: '#00F5D4' },
              data: postVals,
            },
          ],
        },
        true
      );
    } else {
      subnote.textContent = '0–5 分區間直方圖：觀察整體成績分布往高分段右移之幅度';
      const bins = [
        { label: '0-1', lo: 0, hi: 1 },
        { label: '1-2', lo: 1, hi: 2 },
        { label: '2-3', lo: 2, hi: 3 },
        { label: '3-4', lo: 3, hi: 4 },
        { label: '4-5', lo: 4, hi: 5.01 },
      ];
      const preHist = bins.map(() => 0);
      const postHist = bins.map(() => 0);

      for (const e of metrics.completedEntries) {
        const pr = mean4(e.result.pre);
        const po = mean4(e.result.post);
        for (let i = 0; i < bins.length; i++) {
          if (pr >= bins[i].lo && pr < bins[i].hi) preHist[i]++;
          if (po >= bins[i].lo && po < bins[i].hi) postHist[i]++;
        }
      }

      chart.setOption(
        {
          tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'shadow' },
            backgroundColor: 'rgba(8, 15, 32, 0.95)',
            borderColor: 'rgba(0, 210, 255, 0.45)',
            textStyle: { color: '#F1F5F9', fontSize: 12 },
          },
          legend: {
            data: ['前測分布', '後測分布'],
            top: 0,
            right: 4,
            textStyle: { color: '#94A3B8', fontSize: 11 },
          },
          grid: { left: 38, right: 16, top: 32, bottom: 26 },
          xAxis: {
            type: 'category',
            data: bins.map((b) => `${b.label} 分`),
            axisLine: { lineStyle: { color: 'rgba(56, 189, 248, 0.25)' } },
            axisLabel: { color: '#CBD5E1', fontSize: 11 },
          },
          yAxis: {
            type: 'value',
            splitLine: { lineStyle: { color: 'rgba(56, 189, 248, 0.08)', type: 'dashed' } },
            axisLabel: { color: '#64748B', fontFamily: 'JetBrains Mono' },
          },
          series: [
            {
              name: '前測分布',
              type: 'bar',
              barMaxWidth: 24,
              itemStyle: { color: 'rgba(255, 176, 32, 0.35)', borderColor: '#FFB020', borderWidth: 1, borderRadius: [3, 3, 0, 0] },
              data: preHist,
            },
            {
              name: '後測分布',
              type: 'bar',
              barMaxWidth: 24,
              itemStyle: {
                color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: '#00D2FF' },
                  { offset: 1, color: 'rgba(0, 245, 212, 0.35)' },
                ]),
                borderRadius: [4, 4, 0, 0],
                shadowBlur: 10,
                shadowColor: 'rgba(0, 210, 255, 0.45)',
              },
              data: postHist,
            },
          ],
        },
        true
      );
    }
  }

  // ---------- Render Drill-down Comparison Table (Platform/School/Teacher/Class) ----------
  function renderDrilldownUnits(scope, childSummaries) {
    const titleEl = document.getElementById('drilldownTitle');
    const controlsEl = document.getElementById('drilldownControls');
    const bodyEl = document.getElementById('drilldownBody');

    const titleMap = {
      platform: '各校學習成果比較（點擊下鑽）',
      school: '授課教師成效比較（點擊下鑽）',
      teacher: '所屬班級成效比較（點擊下鑽）',
      class: '本班練習任務列表（點擊進入單份練習）',
    };
    titleEl.textContent = titleMap[scope.level] || '下鑽目標比較';
    controlsEl.innerHTML = `<span class="panel-sub-badge">${childSummaries.length} 個目標單位</span>`;

    if (childSummaries.length === 0) {
      bodyEl.innerHTML = '<div class="empty-state">此篩選條件下沒有可顯示的子項目。</div>';
      return;
    }

    const sorted = [...childSummaries].sort((a, b) => {
      const dir = state.unitSortDir === 'asc' ? 1 : -1;
      const getVal = (item) => {
        if (state.unitSortKey === 'label') return item.label;
        if (state.unitSortKey === 'completionRate') return item.metrics.completionRate;
        if (state.unitSortKey === 'postMean') return Number.isFinite(item.metrics.postMean) ? item.metrics.postMean : -99;
        if (state.unitSortKey === 'cefrUpgradedPct') return item.metrics.cefrUpgradedPct;
        return Number.isFinite(item.metrics.gainAbs) ? item.metrics.gainAbs : -99;
      };
      const va = getVal(a);
      const vb = getVal(b);
      if (typeof va === 'string') return va.localeCompare(vb, 'zh-Hant') * dir;
      return (va - vb) * dir;
    });

    const sortArrow = (key) => {
      if (state.unitSortKey !== key) return '';
      return state.unitSortDir === 'asc' ? ' ▲' : ' ▼';
    };

    const rowsHtml = sorted
      .map((item) => {
        const m = item.metrics;
        const skillBadge =
          item.skill === 'writing'
            ? '<span class="skill-badge skill-writing">寫作</span> '
            : item.skill === 'speaking'
              ? '<span class="skill-badge skill-speaking">口說</span> '
              : '';
        const gainCls = !Number.isFinite(m.gainAbs)
          ? 'gain-flat'
          : m.gainAbs > 0.05
            ? 'gain-pos'
            : m.gainAbs >= 0
              ? 'gain-flat'
              : 'gain-neg';

        return `
          <tr class="clickable-row" data-drill-type="${item.type}" data-drill-id="${item.id}">
            <td>
              <div class="unit-cell">
                <span class="unit-name">${skillBadge}${esc(item.label)}</span>
                <span class="unit-sub">${esc(item.subLabel)}</span>
              </div>
            </td>
            <td>
              <div class="progress-inline">
                <div class="progress-track"><div class="progress-fill" style="width:${m.completionRate}%"></div></div>
                <span class="mono-num">${m.completionRate}%</span>
              </div>
              <div class="unit-sub mono-num">${m.nCompleted}/${m.totalRecords} 筆</div>
            </td>
            <td>
              <span class="score-pair">
                <span>${fmt1(m.preMean)}</span>
                <span class="arrow">→</span>
                <span class="post">${fmt1(m.postMean)}</span>
              </span>
            </td>
            <td>
              <span class="gain-badge ${gainCls}">${fmtSigned1(m.gainAbs)} (${fmtSignedPct(m.gainPct)})</span>
            </td>
            <td class="mono-num">${m.cefrUpgradedPct}% <span class="unit-sub">(${m.cefrUpgradedCount})</span></td>
            <td class="mono-num">${Number.isFinite(m.avgScaffolds) ? m.avgScaffolds.toFixed(1) : '--'}</td>
            <td>
              <button type="button" class="btn-drill" data-drill-type="${item.type}" data-drill-id="${item.id}">進入 ›</button>
            </td>
          </tr>
        `;
      })
      .join('');

    bodyEl.innerHTML = `
      <div class="hud-table-wrap">
        <table class="hud-table">
          <thead>
            <tr>
              <th class="sortable" data-unit-sort="label">單位名稱${sortArrow('label')}</th>
              <th class="sortable" data-unit-sort="completionRate">完成率${sortArrow('completionRate')}</th>
              <th class="sortable" data-unit-sort="postMean">前測 → 後測${sortArrow('postMean')}</th>
              <th class="sortable" data-unit-sort="gainAbs">進步幅度${sortArrow('gainAbs')}</th>
              <th class="sortable" data-unit-sort="cefrUpgradedPct">CEFR 升一級${sortArrow('cefrUpgradedPct')}</th>
              <th>平均鷹架</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  // ---------- Render Class Student Roster (At Class Level) ----------
  function renderClassRoster(scope, tableOnly = false) {
    const section = document.getElementById('classRosterSection');
    if (scope.level !== 'class') {
      section.classList.add('hidden');
      return;
    }
    section.classList.remove('hidden');

    const cls = scope.cls;
    const practices = cls.practices.filter((p) => state.skillFilter === 'all' || p.skill === state.skillFilter);
    document.getElementById('classRosterTitle').textContent = `${cls.name} — 學生個人學習成效名單（共 ${cls.students.length} 人）`;

    if (!tableOnly) {
      const toolbar = document.getElementById('classRosterToolbar');
      toolbar.innerHTML = `
        <input type="text" class="hud-input" id="classRosterSearch" placeholder="搜尋學生姓名..." value="${esc(state.rosterSearch)}" />
        <select class="hud-select" id="classRosterStatus">
          <option value="all" ${state.rosterStatus === 'all' ? 'selected' : ''}>全部狀態</option>
          <option value="completed" ${state.rosterStatus === 'completed' ? 'selected' : ''}>全部完成</option>
          <option value="in_progress" ${state.rosterStatus === 'in_progress' ? 'selected' : ''}>尚有進行中／未開始</option>
        </select>
        <select class="hud-select" id="classRosterSort">
          <option value="gain_desc" ${state.rosterSort === 'gain_desc' ? 'selected' : ''}>進步幅度高→低</option>
          <option value="post_desc" ${state.rosterSort === 'post_desc' ? 'selected' : ''}>後測分數高→低</option>
          <option value="pre_desc" ${state.rosterSort === 'pre_desc' ? 'selected' : ''}>前測分數高→低</option>
          <option value="minutes_desc" ${state.rosterSort === 'minutes_desc' ? 'selected' : ''}>投入時間多→少</option>
          <option value="name_asc" ${state.rosterSort === 'name_asc' ? 'selected' : ''}>姓名排序</option>
        </select>
      `;
    }

    // Aggregate per student across class practices
    const orderedPractices = [...practices].sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
    const rows = cls.students.map((st) => {
      const items = orderedPractices
        .map((p) => ({ practice: p, result: p.results.find((r) => r.studentId === st.id) }))
        .filter((x) => x.result);

      const completedItems = items.filter((x) => x.result.status === 'completed' && x.result.pre && x.result.post);
      const inProg = items.filter((x) => x.result.status === 'in_progress').length;
      const notStart = items.filter((x) => x.result.status === 'not_started').length;

      let preMean = NaN;
      let postMean = NaN;
      let gain = NaN;
      let cefrStart = null;
      let cefrEnd = null;
      let upgradeCount = 0;

      if (completedItems.length > 0) {
        let preSum = 0;
        let postSum = 0;
        for (const it of completedItems) {
          preSum += mean4(it.result.pre);
          postSum += mean4(it.result.post);
          if (cefrIdx(it.result.post.cefr) > cefrIdx(it.result.pre.cefr)) {
            upgradeCount++;
          }
        }
        preMean = preSum / completedItems.length;
        postMean = postSum / completedItems.length;
        gain = postMean - preMean;
        cefrStart = completedItems[0].result.pre.cefr;
        cefrEnd = completedItems[completedItems.length - 1].result.post.cefr;
      }

      const totalMinutes = items.reduce((acc, x) => acc + (Number(x.result.minutesSpent) || 0), 0);
      const allCompleted = items.length > 0 && completedItems.length === items.length;

      return {
        id: st.id,
        name: st.name,
        assignedCount: items.length,
        completedCount: completedItems.length,
        inProg,
        notStart,
        allCompleted,
        preMean,
        postMean,
        gain,
        cefrStart,
        cefrEnd,
        upgradeCount,
        totalMinutes,
      };
    });

    // Filter & sort
    const kw = state.rosterSearch.trim();
    const filtered = rows.filter((r) => {
      if (kw && !r.name.includes(kw)) return false;
      if (state.rosterStatus === 'completed' && !r.allCompleted) return false;
      if (state.rosterStatus === 'in_progress' && r.allCompleted) return false;
      return true;
    });

    filtered.sort((a, b) => {
      if (state.rosterSort === 'name_asc') return a.name.localeCompare(b.name, 'zh-Hant');
      if (state.rosterSort === 'minutes_desc') return b.totalMinutes - a.totalMinutes;
      if (state.rosterSort === 'post_desc') return (Number.isFinite(b.postMean) ? b.postMean : -9) - (Number.isFinite(a.postMean) ? a.postMean : -9);
      if (state.rosterSort === 'pre_desc') return (Number.isFinite(b.preMean) ? b.preMean : -9) - (Number.isFinite(a.preMean) ? a.preMean : -9);
      return (Number.isFinite(b.gain) ? b.gain : -9) - (Number.isFinite(a.gain) ? a.gain : -9);
    });

    const bodyEl = document.getElementById('classRosterBody');
    if (filtered.length === 0) {
      bodyEl.innerHTML = '<div class="empty-state">找不到符合條件的學生資料。</div>';
      return;
    }

    const htmlRows = filtered
      .map((r) => {
        const statusBadge = r.allCompleted
          ? `<span class="status-pill status-completed">全數完成 (${r.completedCount}/${r.assignedCount})</span>`
          : r.completedCount > 0 || r.inProg > 0
            ? `<span class="status-pill status-in_progress">完成 ${r.completedCount}/${r.assignedCount}</span>`
            : `<span class="status-pill status-not_started">尚未開始</span>`;

        const gainCls = !Number.isFinite(r.gain)
          ? 'gain-flat'
          : r.gain > 0.05
            ? 'gain-pos'
            : r.gain >= 0
              ? 'gain-flat'
              : 'gain-neg';

        const cefrHtml =
          r.cefrStart && r.cefrEnd
            ? `<span class="cefr-shift">${r.cefrStart} → <strong>${r.cefrEnd}</strong>${
                r.upgradeCount > 0 ? `<span class="cefr-up-tag">升階×${r.upgradeCount}</span>` : ''
              }</span>`
            : '<span class="unit-sub">--</span>';

        return `
          <tr>
            <td><span class="unit-name">${esc(r.name)}</span></td>
            <td>${statusBadge}</td>
            <td>
              <span class="score-pair">
                <span>${fmt1(r.preMean)}</span>
                <span class="arrow">→</span>
                <span class="post">${fmt1(r.postMean)}</span>
              </span>
            </td>
            <td><span class="gain-badge ${gainCls}">${fmtSigned1(r.gain)} 分</span></td>
            <td>${cefrHtml}</td>
            <td class="mono-num">${r.totalMinutes} 分</td>
          </tr>
        `;
      })
      .join('');

    bodyEl.innerHTML = `
      <div class="hud-table-wrap">
        <table class="hud-table">
          <thead>
            <tr>
              <th>學生姓名</th>
              <th>完成狀態</th>
              <th>平均前測 → 後測</th>
              <th>平均進步</th>
              <th>CEFR 變化（首→末）</th>
              <th>累計投入時間</th>
            </tr>
          </thead>
          <tbody>${htmlRows}</tbody>
        </table>
      </div>
    `;
  }

  // ---------- Render Practice Student Detail Table (At Practice Level) ----------
  function renderPracticeDetail(scope, tableOnly = false) {
    const p = scope.practice;
    const cls = scope.cls;
    document.getElementById('classRosterSection').classList.add('hidden');

    const titleEl = document.getElementById('drilldownTitle');
    const controlsEl = document.getElementById('drilldownControls');
    const bodyEl = document.getElementById('drilldownBody');

    titleEl.textContent = `練習作答明細 — 學生名單（${cls.students.length} 位）`;
    if (!tableOnly) {
      controlsEl.innerHTML = `
        <input type="text" class="hud-input" id="practiceRosterSearch" placeholder="搜尋學生姓名..." value="${esc(state.rosterSearch)}" />
        <select class="hud-select" id="practiceRosterStatus">
          <option value="all" ${state.rosterStatus === 'all' ? 'selected' : ''}>全部狀態</option>
          <option value="completed" ${state.rosterStatus === 'completed' ? 'selected' : ''}>已完成</option>
          <option value="in_progress" ${state.rosterStatus === 'in_progress' ? 'selected' : ''}>進行中</option>
          <option value="not_started" ${state.rosterStatus === 'not_started' ? 'selected' : ''}>未開始</option>
        </select>
        <select class="hud-select" id="practiceRosterSort">
          <option value="gain_desc" ${state.rosterSort === 'gain_desc' ? 'selected' : ''}>進步幅度高→低</option>
          <option value="post_desc" ${state.rosterSort === 'post_desc' ? 'selected' : ''}>後測分數高→低</option>
          <option value="pre_desc" ${state.rosterSort === 'pre_desc' ? 'selected' : ''}>前測分數高→低</option>
          <option value="minutes_desc" ${state.rosterSort === 'minutes_desc' ? 'selected' : ''}>投入時間多→少</option>
          <option value="name_asc" ${state.rosterSort === 'name_asc' ? 'selected' : ''}>姓名排序</option>
        </select>
      `;
    }

    const studentMap = new Map(cls.students.map((s) => [s.id, s.name]));
    const rows = p.results.map((r) => {
      const name = studentMap.get(r.studentId) || `學生 #${r.studentId}`;
      const isComp = r.status === 'completed' && r.pre && r.post;
      const preScore = r.pre ? mean4(r.pre) : NaN;
      const postScore = isComp ? mean4(r.post) : NaN;
      const gain = isComp ? postScore - preScore : NaN;
      const upgraded = isComp && cefrIdx(r.post.cefr) > cefrIdx(r.pre.cefr);
      return {
        name,
        r,
        isComp,
        preScore,
        postScore,
        gain,
        upgraded,
        minutes: Number(r.minutesSpent) || 0,
      };
    });

    const kw = state.rosterSearch.trim();
    const filtered = rows.filter((x) => {
      if (kw && !x.name.includes(kw)) return false;
      if (state.rosterStatus !== 'all' && x.r.status !== state.rosterStatus) return false;
      return true;
    });

    filtered.sort((a, b) => {
      if (state.rosterSort === 'name_asc') return a.name.localeCompare(b.name, 'zh-Hant');
      if (state.rosterSort === 'minutes_desc') return b.minutes - a.minutes;
      if (state.rosterSort === 'post_desc') return (Number.isFinite(b.postScore) ? b.postScore : -9) - (Number.isFinite(a.postScore) ? a.postScore : -9);
      if (state.rosterSort === 'pre_desc') return (Number.isFinite(b.preScore) ? b.preScore : -9) - (Number.isFinite(a.preScore) ? a.preScore : -9);
      return (Number.isFinite(b.gain) ? b.gain : -9) - (Number.isFinite(a.gain) ? a.gain : -9);
    });

    const skillBadge =
      p.skill === 'writing'
        ? '<span class="skill-badge skill-writing">英文寫作</span>'
        : '<span class="skill-badge skill-speaking">英文口說</span>';

    const missionStrip = `
      <div class="practice-mission-strip">
        <div class="practice-meta-chips">
          ${skillBadge}
          <span class="meta-pill">題型文體：${esc(p.genre)}</span>
          <span class="meta-pill">期間：${esc(p.startDate)} ~ ${esc(p.endDate)}</span>
          <span class="meta-pill">活動數：${p.activityCount} 關</span>
        </div>
        <span class="mono-num" style="font-size:12px;color:#94A3B8">顯示 ${filtered.length} / ${rows.length} 位學生</span>
      </div>
    `;

    if (filtered.length === 0) {
      bodyEl.innerHTML = missionStrip + '<div class="empty-state">找不到符合條件的學生紀錄。</div>';
      return;
    }

    const htmlRows = filtered
      .map(({ name, r, isComp, preScore, postScore, gain, upgraded, minutes }) => {
        const statusHtml =
          r.status === 'completed'
            ? `<span class="status-pill status-completed">已完成 (${r.activitiesDone}/${r.activityCount})</span>`
            : r.status === 'in_progress'
              ? `<span class="status-pill status-in_progress">進行中 (${r.activitiesDone}/${r.activityCount})</span>`
              : `<span class="status-pill status-not_started">未開始 (0/${r.activityCount})</span>`;

        const gainCls = !Number.isFinite(gain)
          ? 'gain-flat'
          : gain > 0.05
            ? 'gain-pos'
            : gain >= 0
              ? 'gain-flat'
              : 'gain-neg';

        let cefrHtml = '<span class="unit-sub">--</span>';
        if (isComp) {
          const diffLevels = cefrIdx(r.post.cefr) - cefrIdx(r.pre.cefr);
          cefrHtml = `<span class="cefr-shift">${r.pre.cefr} → <strong>${r.post.cefr}</strong>${
            upgraded ? `<span class="cefr-up-tag">↑${diffLevels}級</span>` : ''
          }</span>`;
        } else if (r.pre?.cefr) {
          cefrHtml = `<span class="cefr-shift">${r.pre.cefr} → <span class="unit-sub">待後測</span></span>`;
        }

        const scaffoldsText =
          Array.isArray(r.scaffoldsPerActivity) && r.scaffoldsPerActivity.length > 0
            ? r.scaffoldsPerActivity.join('→')
            : '--';

        return `
          <tr>
            <td><span class="unit-name">${esc(name)}</span></td>
            <td>${statusHtml}</td>
            <td>
              <span class="score-pair">
                <span>${fmt1(preScore)}</span>
                <span class="arrow">→</span>
                <span class="post">${fmt1(postScore)}</span>
              </span>
            </td>
            <td><span class="gain-badge ${gainCls}">${isComp ? `${fmtSigned1(gain)} 分` : '待完課'}</span></td>
            <td>${cefrHtml}</td>
            <td><span class="scaffold-seq">${scaffoldsText}</span></td>
            <td class="mono-num">${minutes > 0 ? `${minutes} 分` : '--'}</td>
          </tr>
        `;
      })
      .join('');

    bodyEl.innerHTML = `
      ${missionStrip}
      <div class="hud-table-wrap">
        <table class="hud-table">
          <thead>
            <tr>
              <th>學生姓名</th>
              <th>完成狀態</th>
              <th>前測 → 後測</th>
              <th>進步幅度</th>
              <th>CEFR 變化</th>
              <th>各關鷹架數</th>
              <th>投入時間</th>
            </tr>
          </thead>
          <tbody>${htmlRows}</tbody>
        </table>
      </div>
    `;
  }

  // ---------- Main Render Orchestrator ----------
  function render() {
    const scope = getScope();
    const entries = collectEntries(scope, state.skillFilter);
    const metrics = computeMetrics(entries);
    const childSummaries = scope.level !== 'practice' ? getChildUnits(scope) : [];

    renderHeader(scope, metrics);
    renderHeroAndInsight(scope, metrics, childSummaries);
    renderCriteriaBreakdown(metrics);
    renderECharts(scope, metrics, entries);

    if (scope.level === 'practice') {
      renderPracticeDetail(scope);
    } else {
      renderDrilldownUnits(scope, childSummaries);
      renderClassRoster(scope);
    }
  }

  // ---------- Event Delegation ----------
  function bindEvents() {
    // Breadcrumb clicks
    document.getElementById('breadcrumbNav').addEventListener('click', (e) => {
      const btn = e.target.closest('.crumb-btn');
      if (!btn || btn.classList.contains('current')) return;
      navigateToLevel(btn.dataset.level);
    });

    // Back up button
    document.getElementById('btnBackUp').addEventListener('click', navigateUp);

    // Skill filter pills
    document.getElementById('skillFilterGroup').addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-pill');
      if (!btn || btn.disabled) return;
      state.skillFilter = btn.dataset.skill;
      render();
    });

    // Telemetry tabs
    document.getElementById('telemetryTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (!btn) return;
      state.telemetryTab = btn.dataset.tab;
      const scope = getScope();
      const entries = collectEntries(scope, state.skillFilter);
      const metrics = computeMetrics(entries);
      renderTelemetryChart(scope, metrics, entries);
    });

    // Drilldown panel clicks & sorting & practice roster controls
    const drilldownPanel = document.getElementById('drilldownPanel');
    drilldownPanel.addEventListener('click', (e) => {
      const sortTh = e.target.closest('th[data-unit-sort]');
      if (sortTh) {
        const key = sortTh.dataset.unitSort;
        if (state.unitSortKey === key) {
          state.unitSortDir = state.unitSortDir === 'desc' ? 'asc' : 'desc';
        } else {
          state.unitSortKey = key;
          state.unitSortDir = key === 'label' ? 'asc' : 'desc';
        }
        render();
        return;
      }

      const row = e.target.closest('[data-drill-type]');
      if (row) {
        const type = row.dataset.drillType;
        const id = Number(row.dataset.drillId);
        if (type && Number.isFinite(id)) {
          drillInto(type, id);
        }
      }
    });

    drilldownPanel.addEventListener('input', (e) => {
      if (e.target.id === 'practiceRosterSearch') {
        state.rosterSearch = e.target.value;
        renderPracticeDetail(getScope(), true);
      }
    });

    drilldownPanel.addEventListener('change', (e) => {
      if (e.target.id === 'practiceRosterStatus') {
        state.rosterStatus = e.target.value;
        renderPracticeDetail(getScope(), true);
      } else if (e.target.id === 'practiceRosterSort') {
        state.rosterSort = e.target.value;
        renderPracticeDetail(getScope(), true);
      }
    });

    // Class Roster controls
    const classRosterSection = document.getElementById('classRosterSection');
    classRosterSection.addEventListener('input', (e) => {
      if (e.target.id === 'classRosterSearch') {
        state.rosterSearch = e.target.value;
        renderClassRoster(getScope(), true);
      }
    });

    classRosterSection.addEventListener('change', (e) => {
      if (e.target.id === 'classRosterStatus') {
        state.rosterStatus = e.target.value;
        renderClassRoster(getScope(), true);
      } else if (e.target.id === 'classRosterSort') {
        state.rosterSort = e.target.value;
        renderClassRoster(getScope(), true);
      }
    });

    // Resize ECharts responsively
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        Object.values(charts).forEach((c) => {
          if (c && typeof c.resize === 'function') c.resize();
        });
      }, 120);
    });
  }

  // Boot
  bindEvents();
  render();
})();
