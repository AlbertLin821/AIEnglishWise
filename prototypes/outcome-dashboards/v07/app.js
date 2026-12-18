(function () {
  'use strict';

  const DATA = window.AEW_DATA;
  const CEFR_BANDS = (DATA && DATA.meta && DATA.meta.cefrBands) || ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const CEFR_INDEX = Object.fromEntries(CEFR_BANDS.map((b, i) => [b, i]));
  const CRITERIA = (DATA && DATA.meta && DATA.meta.criteria) || [
    { key: 'task', zh: '內容發展', en: 'Task & Content' },
    { key: 'complexity', zh: '語言複雜度', en: 'Complexity' },
    { key: 'accuracy', zh: '語言準確度', en: 'Accuracy' },
    { key: 'pragmatics', zh: '語用適切性', en: 'Pragmatics' },
  ];

  const state = {
    level: 'all',
    schoolId: null,
    teacherId: null,
    classId: null,
    practiceId: null,
    critChartType: 'radar',
    drillSort: 'gain',
    rosterFilter: 'all',
    rosterSearch: '',
    rosterSort: 'gainDesc',
  };

  const charts = {
    cefr: null,
    criteria: null,
    scaffold: null,
  };

  // ---------- Utility & Formatting ----------
  const fmt1 = (val) => (typeof val === 'number' && Number.isFinite(val) ? val.toFixed(1) : '--');
  const fmtSigned1 = (val) => {
    if (typeof val !== 'number' || !Number.isFinite(val)) return '--';
    return (val >= 0 ? '+' : '') + val.toFixed(1);
  };
  const fmtPct = (val) => (typeof val === 'number' && Number.isFinite(val) ? `${Math.round(val)}%` : '--');
  const fmtSignedPct = (val) => {
    if (typeof val !== 'number' || !Number.isFinite(val)) return '--';
    const r = Math.round(val);
    return (r >= 0 ? '+' : '') + r + '%';
  };
  const escapeHtml = (str) =>
    String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  function recordMean(scoreObj) {
    if (!scoreObj) return null;
    let sum = 0;
    for (let i = 0; i < CRITERIA.length; i++) {
      sum += Number(scoreObj[CRITERIA[i].key]) || 0;
    }
    return sum / CRITERIA.length;
  }

  function findScopeEntities() {
    const school = state.schoolId != null ? DATA.schools.find((s) => s.id === state.schoolId) || null : null;
    const teacher = school && state.teacherId != null ? school.teachers.find((t) => t.id === state.teacherId) || null : null;
    const classObj = teacher && state.classId != null ? teacher.classes.find((c) => c.id === state.classId) || null : null;
    const practice = classObj && state.practiceId != null ? classObj.practices.find((p) => p.id === state.practiceId) || null : null;
    return { school, teacher, classObj, practice };
  }

  function collectEntriesForScope(level, ids) {
    const entries = [];
    const studentMapCache = new Map();

    const targetSchools = ids.schoolId != null ? DATA.schools.filter((s) => s.id === ids.schoolId) : DATA.schools;
    let teacherCount = 0;
    let classCount = 0;
    let practiceCount = 0;

    for (const s of targetSchools) {
      const targetTeachers = ids.teacherId != null ? s.teachers.filter((t) => t.id === ids.teacherId) : s.teachers;
      teacherCount += targetTeachers.length;
      for (const t of targetTeachers) {
        const targetClasses = ids.classId != null ? t.classes.filter((c) => c.id === ids.classId) : t.classes;
        classCount += targetClasses.length;
        for (const c of targetClasses) {
          const stMap = new Map(c.students.map((st) => [st.id, st.name]));
          studentMapCache.set(c.id, stMap);
          const targetPractices = ids.practiceId != null ? c.practices.filter((p) => p.id === ids.practiceId) : c.practices;
          practiceCount += targetPractices.length;
          for (const p of targetPractices) {
            for (const r of p.results) {
              entries.push({
                school: s,
                teacher: t,
                classObj: c,
                practice: p,
                studentName: stMap.get(r.studentId) || `學生 #${r.studentId}`,
                result: r,
              });
            }
          }
        }
      }
    }

    return {
      entries,
      counts: {
        schools: targetSchools.length,
        teachers: teacherCount,
        classes: classCount,
        practices: practiceCount,
      },
    };
  }

  // ---------- Core Metrics Engine (Strictly follows SPEC.md) ----------
  function computeMetrics(entries) {
    const totalRecords = entries.length;
    const uniqueStudentSet = new Set();
    const completed = [];
    let inProgressCount = 0;
    let notStartedCount = 0;

    let minutesSum = 0;
    let minutesCount = 0;

    // Scaffolding accumulation by step index
    const scaffoldSums = [];
    const scaffoldCounts = [];

    for (const item of entries) {
      const r = item.result;
      uniqueStudentSet.add(r.studentId);

      if (r.status === 'completed' && r.pre && r.post) {
        completed.push(item);
      } else if (r.status === 'in_progress') {
        inProgressCount++;
      } else {
        notStartedCount++;
      }

      if (r.status !== 'not_started' && typeof r.minutesSpent === 'number') {
        minutesSum += r.minutesSpent;
        minutesCount++;
      }

      if (Array.isArray(r.scaffoldsPerActivity)) {
        for (let i = 0; i < r.scaffoldsPerActivity.length; i++) {
          const val = r.scaffoldsPerActivity[i];
          if (typeof val === 'number') {
            scaffoldSums[i] = (scaffoldSums[i] || 0) + val;
            scaffoldCounts[i] = (scaffoldCounts[i] || 0) + 1;
          }
        }
      }
    }

    const completedCount = completed.length;
    const completionRate = totalRecords > 0 ? Math.round((completedCount / totalRecords) * 100) : 0;
    const inProgressRate = totalRecords > 0 ? Math.round((inProgressCount / totalRecords) * 100) : 0;

    // Pre / Post Mean & 4 Criteria (ONLY status === 'completed')
    let preSum = 0;
    let postSum = 0;
    const critPreSum = Object.fromEntries(CRITERIA.map((c) => [c.key, 0]));
    const critPostSum = Object.fromEntries(CRITERIA.map((c) => [c.key, 0]));

    const cefrPreCounts = Object.fromEntries(CEFR_BANDS.map((b) => [b, 0]));
    const cefrPostCounts = Object.fromEntries(CEFR_BANDS.map((b) => [b, 0]));
    let cefrUpgraded = 0;
    let cefrUpgraded2Plus = 0;
    let cefrStayed = 0;
    let cefrDropped = 0;

    const skillBuckets = {
      writing: { preSum: 0, postSum: 0, count: 0 },
      speaking: { preSum: 0, postSum: 0, count: 0 },
    };

    for (const item of completed) {
      const r = item.result;
      const preM = recordMean(r.pre);
      const postM = recordMean(r.post);
      preSum += preM;
      postSum += postM;

      for (const c of CRITERIA) {
        critPreSum[c.key] += r.pre[c.key];
        critPostSum[c.key] += r.post[c.key];
      }

      if (r.pre.cefr && cefrPreCounts[r.pre.cefr] !== undefined) {
        cefrPreCounts[r.pre.cefr]++;
      }
      if (r.post.cefr && cefrPostCounts[r.post.cefr] !== undefined) {
        cefrPostCounts[r.post.cefr]++;
      }

      const preIdx = CEFR_INDEX[r.pre.cefr];
      const postIdx = CEFR_INDEX[r.post.cefr];
      if (preIdx !== undefined && postIdx !== undefined) {
        const diff = postIdx - preIdx;
        if (diff >= 1) cefrUpgraded++;
        if (diff >= 2) cefrUpgraded2Plus++;
        if (diff === 0) cefrStayed++;
        if (diff < 0) cefrDropped++;
      }

      const skillKey = item.practice.skill === 'speaking' ? 'speaking' : 'writing';
      skillBuckets[skillKey].preSum += preM;
      skillBuckets[skillKey].postSum += postM;
      skillBuckets[skillKey].count++;
    }

    const preMean = completedCount > 0 ? preSum / completedCount : null;
    const postMean = completedCount > 0 ? postSum / completedCount : null;
    const gain = preMean !== null && postMean !== null ? postMean - preMean : null;
    const gainPct = preMean !== null && preMean > 0 && gain !== null ? Math.round((gain / preMean) * 100) : null;
    const cefrUpgradeRate = completedCount > 0 ? Math.round((cefrUpgraded / completedCount) * 100) : 0;

    const criteriaStats = CRITERIA.map((c) => {
      const preAvg = completedCount > 0 ? critPreSum[c.key] / completedCount : null;
      const postAvg = completedCount > 0 ? critPostSum[c.key] / completedCount : null;
      const delta = preAvg !== null && postAvg !== null ? postAvg - preAvg : null;
      return { key: c.key, zh: c.zh, en: c.en, preAvg, postAvg, delta };
    });

    let bestCriterion = null;
    let focusCriterion = null;
    if (completedCount > 0) {
      bestCriterion = [...criteriaStats].sort((a, b) => b.delta - a.delta)[0];
      const sortedByLowestPost = [...criteriaStats].sort((a, b) => a.postAvg - b.postAvg || a.delta - b.delta);
      focusCriterion =
        sortedByLowestPost[0].key === bestCriterion.key && sortedByLowestPost.length > 1
          ? [...criteriaStats].sort((a, b) => a.delta - b.delta)[0]
          : sortedByLowestPost[0];
    }

    const scaffoldSteps = [];
    for (let i = 0; i < scaffoldSums.length; i++) {
      if (scaffoldCounts[i] > 0) {
        scaffoldSteps.push({
          step: i + 1,
          avg: scaffoldSums[i] / scaffoldCounts[i],
          n: scaffoldCounts[i],
        });
      }
    }
    const firstScaffold = scaffoldSteps.length > 0 ? scaffoldSteps[0].avg : null;
    const lastScaffold = scaffoldSteps.length > 0 ? scaffoldSteps[scaffoldSteps.length - 1].avg : null;
    const scaffoldDrop = firstScaffold !== null && lastScaffold !== null ? firstScaffold - lastScaffold : null;
    const scaffoldDropPct =
      firstScaffold !== null && firstScaffold > 0 && scaffoldDrop !== null
        ? Math.round((scaffoldDrop / firstScaffold) * 100)
        : 0;

    const avgMinutes = minutesCount > 0 ? Math.round(minutesSum / minutesCount) : null;

    const skillComparison = {
      writing:
        skillBuckets.writing.count > 0
          ? {
              count: skillBuckets.writing.count,
              pre: skillBuckets.writing.preSum / skillBuckets.writing.count,
              post: skillBuckets.writing.postSum / skillBuckets.writing.count,
              gain: (skillBuckets.writing.postSum - skillBuckets.writing.preSum) / skillBuckets.writing.count,
            }
          : null,
      speaking:
        skillBuckets.speaking.count > 0
          ? {
              count: skillBuckets.speaking.count,
              pre: skillBuckets.speaking.preSum / skillBuckets.speaking.count,
              post: skillBuckets.speaking.postSum / skillBuckets.speaking.count,
              gain: (skillBuckets.speaking.postSum - skillBuckets.speaking.preSum) / skillBuckets.speaking.count,
            }
          : null,
    };

    return {
      totalRecords,
      uniqueStudents: uniqueStudentSet.size,
      completedCount,
      inProgressCount,
      notStartedCount,
      completionRate,
      inProgressRate,
      preMean,
      postMean,
      gain,
      gainPct,
      criteriaStats,
      bestCriterion,
      focusCriterion,
      cefrPreCounts,
      cefrPostCounts,
      cefrUpgraded,
      cefrUpgraded2Plus,
      cefrStayed,
      cefrDropped,
      cefrUpgradeRate,
      scaffoldSteps,
      firstScaffold,
      lastScaffold,
      scaffoldDrop,
      scaffoldDropPct,
      avgMinutes,
      skillComparison,
    };
  }

  // ---------- Dynamic Badges Engine ----------
  function computeBadges(m) {
    const badges = [
      {
        id: 'completion',
        title: m.completionRate === 100 ? '全員完賽' : '高完賽勁旅',
        unlocked: m.totalRecords > 0 && m.completionRate >= 85,
        metric: `${m.completionRate}%`,
        hint: `完成率達 85% 以上解鎖（目前 ${m.completionRate}%）`,
        icon: 'check',
      },
      {
        id: 'cefrUp',
        title: 'CEFR 飛躍勳章',
        unlocked: m.completedCount > 0 && m.cefrUpgradeRate > 50,
        metric: `${m.cefrUpgradeRate}% 升級`,
        hint: `CEFR 至少升一級比例 > 50% 解鎖（目前 ${m.cefrUpgradeRate}%）`,
        icon: 'rocket',
      },
      {
        id: 'bigGain',
        title: '成長爆發王',
        unlocked: m.gainPct !== null && m.gainPct >= 30,
        metric: m.gainPct !== null ? `${fmtSignedPct(m.gainPct)}` : '--',
        hint: `平均分數成長率達 +30% 以上解鎖（目前 ${fmtSignedPct(m.gainPct)}）`,
        icon: 'bolt',
      },
      {
        id: 'scaffoldFree',
        title: '自主減鷹架',
        unlocked: m.scaffoldDropPct >= 12 || (m.lastScaffold !== null && m.firstScaffold !== null && m.lastScaffold < m.firstScaffold && m.lastScaffold <= 2.6),
        metric: m.scaffoldDrop !== null ? (m.scaffoldDrop >= 0 ? `降 ${m.scaffoldDropPct}%` : `增 ${Math.abs(m.scaffoldDropPct)}%`) : '--',
        hint: `AI 鷹架需求隨活動下降 ≥ 12% 或末關低於 2.6 解鎖（目前${m.scaffoldDrop !== null && m.scaffoldDrop < 0 ? '增加 ' + Math.abs(m.scaffoldDropPct) : '下降 ' + m.scaffoldDropPct}%）`,
        icon: 'compass',
      },
      {
        id: 'eliteScore',
        title: '卓越達標榜',
        unlocked: m.postMean !== null && m.postMean >= 3.0,
        metric: m.postMean !== null ? `後測 ${fmt1(m.postMean)}` : '--',
        hint: `後測平均分達 3.0 以上解鎖（目前 ${fmt1(m.postMean)}）`,
        icon: 'crown',
      },
    ];
    return badges;
  }

  function badgeSvg(iconName) {
    switch (iconName) {
      case 'check':
        return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M5 13L9 17L19 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      case 'rocket':
        return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 3L17 9H14V17H10V9H7L12 3Z" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M7 20H17" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
      case 'bolt':
        return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M13 2L4 14H12L11 22L20 10H12L13 2Z" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/></svg>';
      case 'compass':
        return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.1"/><path d="M15.5 8.5L13.5 13.5L8.5 15.5L10.5 10.5L15.5 8.5Z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>';
      default:
        return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M4 17L6 8L12 13L18 8L20 17H4Z" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/></svg>';
    }
  }

  // ---------- AI Insight Generator (Level-aware, 100% real data) ----------
  function generateAiInsight(scopeLabel, m, contextInfo) {
    if (m.completedCount === 0) {
      return `${scopeLabel} 目前共有 ${m.totalRecords} 筆練習紀錄（${m.inProgressCount} 筆進行中、${m.notStartedCount} 筆未開始），尚無已完成前後測的樣本，待學生完成後測即可產生完整成效分析。`;
    }

    const parts = [];
    if (state.level === 'all') {
      parts.push(
        `全平台 ${contextInfo.counts.schools} 所學校共 ${m.uniqueStudents} 位學生參與（總練習 ${m.totalRecords} 筆），整體完成率達 ${m.completionRate}%。`
      );
    } else if (state.level === 'school') {
      parts.push(
        `${scopeLabel}共 ${contextInfo.counts.teachers} 位教師、${contextInfo.counts.classes} 個班級（${m.uniqueStudents} 位學生），練習完成率 ${m.completionRate}%。`
      );
    } else if (state.level === 'teacher') {
      parts.push(
        `${scopeLabel}指導 ${contextInfo.counts.classes} 個班級（${m.uniqueStudents} 位學生、${m.totalRecords} 筆任務），學生完成率達 ${m.completionRate}%。`
      );
    } else if (state.level === 'class') {
      parts.push(
        `${scopeLabel}全班 ${m.uniqueStudents} 位學生共完成 ${m.completedCount} / ${m.totalRecords} 筆練習（完成率 ${m.completionRate}%）。`
      );
    } else {
      parts.push(
        `本份練習共有 ${m.totalRecords} 位學生參與，已完成 ${m.completedCount} 人（完成率 ${m.completionRate}%），尚有 ${m.inProgressCount} 人進行中、${m.notStartedCount} 人未開始。`
      );
    }

    parts.push(
      `有效前後測樣本（n=${m.completedCount}）平均分從 ${fmt1(m.preMean)} 提升至 ${fmt1(m.postMean)}（${fmtSigned1(m.gain)} 分，成長 ${fmtSignedPct(m.gainPct)}），且有 ${m.cefrUpgradeRate}%（${m.cefrUpgraded} 人）達成 CEFR 至少升一級。`
    );

    if (m.bestCriterion && m.focusCriterion) {
      parts.push(
        `四項向度中以「${m.bestCriterion.zh}」進步最多（${fmtSigned1(m.bestCriterion.delta)} 分）；「${m.focusCriterion.zh}」後測平均 ${fmt1(m.focusCriterion.postAvg)} 分相對較低，建議教師後續優先強化此項練習。`
      );
    }

    if (m.firstScaffold !== null && m.lastScaffold !== null && m.scaffoldSteps.length >= 2) {
      const lastStepNo = m.scaffoldSteps[m.scaffoldSteps.length - 1].step;
      if (m.scaffoldDrop > 0.05) {
        parts.push(
          `AI 鷹架平均使用量從第 1 關 ${fmt1(m.firstScaffold)} 個降至第 ${lastStepNo} 關 ${fmt1(m.lastScaffold)} 個（減少 ${m.scaffoldDropPct}%），展現學生逐步邁向獨立作答。`
        );
      } else {
        parts.push(
          `各活動階段平均使用約 ${fmt1(m.firstScaffold)} 至 ${fmt1(m.lastScaffold)} 個 AI 鷹架，顯示學習者仍仰賴系統結構化提示輔助。`
        );
      }
    }

    if (contextInfo.topChildLabel) {
      parts.push(contextInfo.topChildLabel);
    }

    return parts.join('');
  }

  // ---------- Leaderboard & Student Aggregations ----------
  function aggregateByStudent(entries) {
    const map = new Map();
    for (const item of entries) {
      const r = item.result;
      const key = `${item.classObj.id}::${r.studentId}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          studentId: r.studentId,
          studentName: item.studentName,
          school: item.school,
          teacher: item.teacher,
          classObj: item.classObj,
          totalPractices: 0,
          completedCount: 0,
          inProgressCount: 0,
          notStartedCount: 0,
          preSum: 0,
          postSum: 0,
          cefrUpgrades: 0,
          minutesSum: 0,
          latestPostCefr: null,
          earliestPreCefr: null,
        });
      }
      const st = map.get(key);
      st.totalPractices++;
      if (typeof r.minutesSpent === 'number') st.minutesSum += r.minutesSpent;

      if (r.status === 'completed' && r.pre && r.post) {
        st.completedCount++;
        st.preSum += recordMean(r.pre);
        st.postSum += recordMean(r.post);
        if (!st.earliestPreCefr) st.earliestPreCefr = r.pre.cefr;
        st.latestPostCefr = r.post.cefr;
        if (CEFR_INDEX[r.post.cefr] > CEFR_INDEX[r.pre.cefr]) {
          st.cefrUpgrades++;
        }
      } else if (r.status === 'in_progress') {
        st.inProgressCount++;
      } else {
        st.notStartedCount++;
      }
    }

    return Array.from(map.values()).map((st) => {
      const preMean = st.completedCount > 0 ? st.preSum / st.completedCount : null;
      const postMean = st.completedCount > 0 ? st.postSum / st.completedCount : null;
      const gain = preMean !== null && postMean !== null ? postMean - preMean : null;
      return { ...st, preMean, postMean, gain };
    });
  }

  function sortEntities(items, sortKey) {
    return [...items].sort((a, b) => {
      const ma = a.metrics;
      const mb = b.metrics;
      if (sortKey === 'gainPct') return (mb.gainPct ?? -999) - (ma.gainPct ?? -999);
      if (sortKey === 'cefrUp') return mb.cefrUpgradeRate - ma.cefrUpgradeRate;
      if (sortKey === 'completion') return mb.completionRate - ma.completionRate;
      return (mb.gain ?? -999) - (ma.gain ?? -999);
    });
  }

  // ---------- Navigation Actions ----------
  function navigateTo(level, ids) {
    state.level = level;
    state.schoolId = ids.schoolId ?? null;
    state.teacherId = ids.teacherId ?? null;
    state.classId = ids.classId ?? null;
    state.practiceId = ids.practiceId ?? null;
    state.rosterFilter = 'all';
    state.rosterSearch = '';
    const searchInput = document.getElementById('rosterSearchInput');
    if (searchInput) searchInput.value = '';
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function stepBack() {
    if (state.level === 'practice') {
      navigateTo('class', { schoolId: state.schoolId, teacherId: state.teacherId, classId: state.classId });
    } else if (state.level === 'class') {
      navigateTo('teacher', { schoolId: state.schoolId, teacherId: state.teacherId });
    } else if (state.level === 'teacher') {
      navigateTo('school', { schoolId: state.schoolId });
    } else if (state.level === 'school') {
      navigateTo('all', {});
    }
  }

  // ---------- Render Quick Jump & Breadcrumb ----------
  function populateQuickJump() {
    const sel = document.getElementById('quickJumpSelect');
    sel.innerHTML = '';

    const optAll = document.createElement('option');
    optAll.value = 'all';
    optAll.textContent = '全部學校（平台總覽）';
    sel.appendChild(optAll);

    for (const s of DATA.schools) {
      const grp = document.createElement('optgroup');
      grp.label = `${s.name}`;

      const optSchool = document.createElement('option');
      optSchool.value = `school:${s.id}`;
      optSchool.textContent = `🏫 ${s.name}（全校）`;
      grp.appendChild(optSchool);

      for (const t of s.teachers) {
        const optTeacher = document.createElement('option');
        optTeacher.value = `teacher:${s.id}:${t.id}`;
        optTeacher.textContent = `👩‍🏫 ${t.name}`;
        grp.appendChild(optTeacher);

        for (const c of t.classes) {
          const optClass = document.createElement('option');
          optClass.value = `class:${s.id}:${t.id}:${c.id}`;
          optClass.textContent = `   └ ${c.name}（${t.name}）`;
          grp.appendChild(optClass);
        }
      }
      sel.appendChild(grp);
    }
  }

  function syncQuickJumpValue() {
    const sel = document.getElementById('quickJumpSelect');
    if (state.level === 'all') sel.value = 'all';
    else if (state.level === 'school') sel.value = `school:${state.schoolId}`;
    else if (state.level === 'teacher') sel.value = `teacher:${state.schoolId}:${state.teacherId}`;
    else if (state.level === 'class' || state.level === 'practice') {
      sel.value = `class:${state.schoolId}:${state.teacherId}:${state.classId}`;
    }
  }

  function renderBreadcrumb(entities) {
    const bar = document.getElementById('breadcrumbBar');
    const crumbs = [
      { label: '全部學校', type: '平台', active: state.level === 'all', action: () => navigateTo('all', {}) },
    ];

    if (entities.school) {
      crumbs.push({
        label: entities.school.name,
        type: '學校',
        active: state.level === 'school',
        action: () => navigateTo('school', { schoolId: entities.school.id }),
      });
    }
    if (entities.teacher) {
      crumbs.push({
        label: entities.teacher.name,
        type: '教師',
        active: state.level === 'teacher',
        action: () => navigateTo('teacher', { schoolId: entities.school.id, teacherId: entities.teacher.id }),
      });
    }
    if (entities.classObj) {
      crumbs.push({
        label: entities.classObj.name,
        type: '班級',
        active: state.level === 'class',
        action: () =>
          navigateTo('class', {
            schoolId: entities.school.id,
            teacherId: entities.teacher.id,
            classId: entities.classObj.id,
          }),
      });
    }
    if (entities.practice) {
      crumbs.push({
        label: entities.practice.title,
        type: '練習',
        active: state.level === 'practice',
        action: () => {},
      });
    }

    bar.innerHTML = '';
    crumbs.forEach((c, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'crumb-sep';
        sep.textContent = '›';
        sep.setAttribute('aria-hidden', 'true');
        bar.appendChild(sep);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'crumb-btn' + (c.active ? ' is-current' : '');
      btn.disabled = c.active;
      btn.innerHTML = `<span class="crumb-type">${escapeHtml(c.type)}</span><span>${escapeHtml(c.label)}</span>`;
      if (!c.active) btn.addEventListener('click', c.action);
      bar.appendChild(btn);
    });

    const btnBack = document.getElementById('btnBackLevel');
    const btnReset = document.getElementById('btnResetLevel');
    btnBack.hidden = state.level === 'all';
    btnReset.hidden = state.level === 'all';
  }

  // ---------- Render Hero & Right Status Panel ----------
  function renderHeroAndStatus(entities, scopeData, m, topChildLabel) {
    let levelPill = '全平台競技場';
    let scopeTitle = '全部學校總覽';
    let metaText = `${scopeData.counts.schools} 所學校 · ${scopeData.counts.teachers} 位教師 · ${scopeData.counts.classes} 個班級`;

    if (state.level === 'school' && entities.school) {
      levelPill = '學校競技場';
      scopeTitle = entities.school.name;
      metaText = `${entities.school.city} · ${entities.school.type} · ${scopeData.counts.teachers} 位教師 · ${scopeData.counts.classes} 班`;
    } else if (state.level === 'teacher' && entities.teacher) {
      levelPill = '教師戰隊';
      scopeTitle = `${entities.teacher.name}`;
      metaText = `${entities.school.name} · 指導 ${scopeData.counts.classes} 個班級 · ${scopeData.counts.practices} 份練習`;
    } else if (state.level === 'class' && entities.classObj) {
      levelPill = '班級戰隊';
      scopeTitle = `${entities.classObj.name}`;
      metaText = `${entities.school.name} · ${entities.teacher.name} · ${scopeData.counts.practices} 份練習任務`;
    } else if (state.level === 'practice' && entities.practice) {
      levelPill = entities.practice.skill === 'speaking' ? '口說練習關卡' : '寫作練習關卡';
      scopeTitle = entities.practice.title;
      metaText = `${entities.school.name} · ${entities.classObj.name} · ${entities.practice.genre} · ${entities.practice.startDate} ~ ${entities.practice.endDate}`;
    }

    document.getElementById('scopeLevelPill').textContent = levelPill;
    document.getElementById('scopeTitle').textContent = scopeTitle;
    document.getElementById('scopeMetaText').textContent = metaText;
    document.getElementById('sampleCountPill').textContent = `前後測樣本 n = ${m.completedCount.toLocaleString()}`;

    document.getElementById('heroPreScore').textContent = fmt1(m.preMean);
    document.getElementById('heroPostScore').textContent = fmt1(m.postMean);

    const gainPill = document.getElementById('heroGainPill');
    const gainDiffEl = document.getElementById('heroGainDiff');
    const gainPctEl = document.getElementById('heroGainPct');
    if (m.gain !== null) {
      gainPill.classList.toggle('is-flat', m.gain <= 0);
      gainDiffEl.textContent = `${fmtSigned1(m.gain)} 分`;
      gainPctEl.textContent = fmtSignedPct(m.gainPct);
    } else {
      gainPill.classList.add('is-flat');
      gainDiffEl.textContent = '-- 分';
      gainPctEl.textContent = '--';
    }

    // CEFR 0-5 Ruler
    const prePct = m.preMean !== null ? Math.min(100, Math.max(0, (m.preMean / 5) * 100)) : 0;
    const postPct = m.postMean !== null ? Math.min(100, Math.max(0, (m.postMean / 5) * 100)) : 0;
    document.getElementById('rulerFillPre').style.width = `${prePct}%`;
    document.getElementById('rulerFillGain').style.left = `${Math.min(prePct, postPct)}%`;
    document.getElementById('rulerFillGain').style.width = `${Math.max(0, postPct - prePct)}%`;
    document.getElementById('rulerMarkerPre').style.left = `${prePct}%`;
    document.getElementById('rulerMarkerPost').style.left = `${postPct}%`;

    document.getElementById('heroCefrShiftNote').textContent =
      m.completedCount > 0 ? `CEFR 至少升一級：${m.cefrUpgradeRate}%（${m.cefrUpgraded} 人）` : '尚無完成樣本';

    document.getElementById('aiInsightText').textContent = generateAiInsight(scopeTitle, m, {
      counts: scopeData.counts,
      topChildLabel,
    });

    // Right Status Card
    document.getElementById('uniqueStudentsNote').textContent = `不重複學生 ${m.uniqueStudents.toLocaleString()} 位`;
    document.getElementById('completionPctText').textContent = `${m.completionRate}%`;
    document.getElementById('completionFractionText').textContent = `已完成 ${m.completedCount.toLocaleString()} / 參與 ${m.totalRecords.toLocaleString()} 筆`;

    document.getElementById('milestoneDoneBar').style.width = `${m.completionRate}%`;
    document.getElementById('milestoneProgBar').style.width = `${Math.min(100 - m.completionRate, m.inProgressRate)}%`;

    document.querySelectorAll('#milestoneMarkers .milestone-node').forEach((node) => {
      const target = Number(node.getAttribute('data-target'));
      node.classList.toggle('is-reached', m.completionRate >= target);
    });

    document.getElementById('countCompleted').textContent = m.completedCount.toLocaleString();
    document.getElementById('countInProgress').textContent = m.inProgressCount.toLocaleString();
    document.getElementById('countNotStarted').textContent = m.notStartedCount.toLocaleString();

    const extraStrip = document.getElementById('extraStatsStrip');
    const skillTextParts = [];
    if (m.skillComparison.writing) {
      skillTextParts.push(`寫作 ${fmtSigned1(m.skillComparison.writing.gain)}`);
    }
    if (m.skillComparison.speaking) {
      skillTextParts.push(`口說 ${fmtSigned1(m.skillComparison.speaking.gain)}`);
    }
    extraStrip.innerHTML = `
      <span>平均投入時間：<strong>${m.avgMinutes !== null ? m.avgMinutes + ' 分鐘' : '--'}</strong></span>
      <span>題型進步：<strong>${skillTextParts.length > 0 ? skillTextParts.join(' · ') : '--'}</strong></span>
    `;

    // Badges
    const badges = computeBadges(m);
    const unlockedCount = badges.filter((b) => b.unlocked).length;
    document.getElementById('badgesUnlockedSummary').textContent = `已解鎖 ${unlockedCount} / ${badges.length}`;
    const badgesGrid = document.getElementById('badgesGrid');
    badgesGrid.innerHTML = badges
      .map(
        (b) => `
        <div class="badge-tile ${b.unlocked ? 'is-unlocked' : 'is-locked'}" title="${escapeHtml(b.hint)}">
          <div class="badge-icon-wrap" aria-hidden="true">${badgeSvg(b.icon)}</div>
          <div class="badge-name">${escapeHtml(b.title)}</div>
          <div class="badge-metric tabular-nums">${escapeHtml(b.metric)}</div>
        </div>
      `
      )
      .join('');
  }

  // ---------- Render Core 3 Charts ----------
  function renderCharts(m) {
    // 1. CEFR Chart
    document.getElementById('cefrSampleCaption').textContent = `依紀錄內前後測 CEFR 等級統計（n = ${m.completedCount.toLocaleString()}）`;
    document.getElementById('cefrUpgradeHero').textContent = `${m.cefrUpgraded.toLocaleString()} 人（${m.cefrUpgradeRate}%）`;
    document.getElementById('cefrBreakdownFoot').textContent =
      `升兩級以上 ${m.cefrUpgraded2Plus} 人 · 升一級 ${m.cefrUpgraded - m.cefrUpgraded2Plus} 人 · 維持原級 ${m.cefrStayed} 人` +
      (m.cefrDropped > 0 ? ` · 下降 ${m.cefrDropped} 人` : '');

    if (typeof window.Chart !== 'function') {
      return;
    }

    if (charts.cefr) charts.cefr.destroy();
    const cefrCtx = document.getElementById('cefrChart').getContext('2d');
    charts.cefr = new Chart(cefrCtx, {
      type: 'bar',
      data: {
        labels: CEFR_BANDS,
        datasets: [
          {
            label: '前測人數',
            data: CEFR_BANDS.map((b) => m.cefrPreCounts[b]),
            backgroundColor: 'rgba(148, 163, 184, 0.72)',
            borderColor: '#64748B',
            borderWidth: 1,
            borderRadius: 5,
          },
          {
            label: '後測人數',
            data: CEFR_BANDS.map((b) => m.cefrPostCounts[b]),
            backgroundColor: '#10B981',
            borderColor: '#059669',
            borderWidth: 1,
            borderRadius: 5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11, weight: '700' } } },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const count = ctx.parsed.y;
                const pct = m.completedCount > 0 ? Math.round((count / m.completedCount) * 100) : 0;
                return `${ctx.dataset.label}：${count} 人（${pct}%）`;
              },
            },
          },
        },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0, font: { size: 11 } }, grid: { color: '#F1F5F9' } },
          x: { grid: { display: false }, ticks: { font: { size: 12, weight: '700' } } },
        },
      },
    });

    // 2. 4 Criteria Chart + Diagnostic + Table
    if (m.bestCriterion && m.focusCriterion) {
      document.getElementById('bestCriterionText').textContent = `${m.bestCriterion.zh}（${fmtSigned1(m.bestCriterion.delta)}）`;
      document.getElementById('focusCriterionText').textContent = `${m.focusCriterion.zh}（後測 ${fmt1(m.focusCriterion.postAvg)}）`;
    } else {
      document.getElementById('bestCriterionText').textContent = '--';
      document.getElementById('focusCriterionText').textContent = '--';
    }

    const critBody = document.getElementById('criteriaTableBody');
    critBody.innerHTML = m.criteriaStats
      .map((c) => {
        const deltaClass = c.delta > 0.04 ? 'delta-pos' : c.delta < -0.04 ? 'delta-neg' : 'delta-zero';
        return `
          <tr>
            <td>${escapeHtml(c.zh)}</td>
            <td>${fmt1(c.preAvg)}</td>
            <td><strong>${fmt1(c.postAvg)}</strong></td>
            <td class="${deltaClass}">${fmtSigned1(c.delta)}</td>
          </tr>
        `;
      })
      .join('');

    if (charts.criteria) charts.criteria.destroy();
    const critCtx = document.getElementById('criteriaChart').getContext('2d');
    const preVals = m.criteriaStats.map((c) => (c.preAvg !== null ? Number(c.preAvg.toFixed(2)) : 0));
    const postVals = m.criteriaStats.map((c) => (c.postAvg !== null ? Number(c.postAvg.toFixed(2)) : 0));

    if (state.critChartType === 'radar') {
      charts.criteria = new Chart(critCtx, {
        type: 'radar',
        data: {
          labels: m.criteriaStats.map((c) => c.zh),
          datasets: [
            {
              label: '前測平均',
              data: preVals,
              backgroundColor: 'rgba(148, 163, 184, 0.2)',
              borderColor: '#64748B',
              pointBackgroundColor: '#64748B',
              borderWidth: 2,
            },
            {
              label: '後測平均',
              data: postVals,
              backgroundColor: 'rgba(30, 58, 138, 0.18)',
              borderColor: '#1E3A8A',
              pointBackgroundColor: '#10B981',
              borderWidth: 2.5,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11, weight: '700' } } },
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.dataset.label}：${Number(ctx.parsed.r).toFixed(1)} 分`,
              },
            },
          },
          scales: {
            r: {
              min: 0,
              max: 5,
              ticks: { stepSize: 1, font: { size: 10 }, backdropColor: 'transparent' },
              pointLabels: { font: { size: 11, weight: '700' }, color: '#0F172A' },
            },
          },
        },
      });
    } else {
      charts.criteria = new Chart(critCtx, {
        type: 'bar',
        data: {
          labels: m.criteriaStats.map((c) => c.zh),
          datasets: [
            { label: '前測', data: preVals, backgroundColor: 'rgba(148, 163, 184, 0.75)', borderRadius: 4 },
            { label: '後測', data: postVals, backgroundColor: '#1E3A8A', borderRadius: 4 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11, weight: '700' } } },
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.dataset.label}：${Number(ctx.parsed.y).toFixed(1)} 分`,
              },
            },
          },
          scales: {
            y: { min: 0, max: 5, ticks: { stepSize: 1, font: { size: 11 } }, grid: { color: '#F1F5F9' } },
            x: { grid: { display: false }, ticks: { font: { size: 11, weight: '700' } } },
          },
        },
      });
    }

    // 3. Scaffolding Decline Chart
    if (m.scaffoldSteps.length >= 2) {
      const lastStep = m.scaffoldSteps[m.scaffoldSteps.length - 1];
      document.getElementById('scaffoldSummaryLabel').textContent = `第 1 關（${fmt1(m.firstScaffold)}）→ 第 ${lastStep.step} 關（${fmt1(m.lastScaffold)}）`;
      document.getElementById('scaffoldDropHero').textContent =
        m.scaffoldDrop >= 0 ? `下降 ${m.scaffoldDropPct}%` : `增加 ${Math.abs(m.scaffoldDropPct)}%`;
      document.getElementById('scaffoldFootNote').textContent =
        m.scaffoldDrop > 0
          ? `隨練習推進，平均每次活動減少 ${fmt1(m.scaffoldDrop)} 個 AI 提示，學習自主性明確提升。`
          : `本範圍維持穩定鷹架輔助，可觀察個別學生獨立產出狀況。`;
    } else {
      document.getElementById('scaffoldSummaryLabel').textContent = '鷹架使用趨勢';
      document.getElementById('scaffoldDropHero').textContent = '--';
    }

    if (charts.scaffold) charts.scaffold.destroy();
    const scafCtx = document.getElementById('scaffoldChart').getContext('2d');
    charts.scaffold = new Chart(scafCtx, {
      type: 'line',
      data: {
        labels: m.scaffoldSteps.map((s) => `活動 ${s.step}`),
        datasets: [
          {
            label: '平均鷹架提示數（0–4）',
            data: m.scaffoldSteps.map((s) => Number(s.avg.toFixed(2))),
            borderColor: '#0284C7',
            backgroundColor: 'rgba(14, 165, 233, 0.14)',
            fill: true,
            tension: 0.28,
            pointRadius: 5,
            pointBackgroundColor: '#0F1E4A',
            pointBorderColor: '#FFFFFF',
            pointBorderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const stepData = m.scaffoldSteps[ctx.dataIndex];
                return `平均 ${Number(ctx.parsed.y).toFixed(1)} 個鷹架（n = ${stepData ? stepData.n : 0}）`;
              },
            },
          },
        },
        scales: {
          y: { min: 0, max: 4, ticks: { stepSize: 1, font: { size: 11 } }, grid: { color: '#F1F5F9' } },
          x: { grid: { display: false }, ticks: { font: { size: 11, weight: '700' } } },
        },
      },
    });
  }

  // ---------- Render Drill-Down Competitor Cards ----------
  function buildChildCompetitors(entities) {
    if (state.level === 'all') {
      return DATA.schools.map((s) => {
        const scope = collectEntriesForScope('school', { schoolId: s.id });
        const metrics = computeMetrics(scope.entries);
        return {
          id: s.id,
          title: s.name,
          sub: `${s.city} · ${s.type} · ${scope.counts.teachers} 師 ${scope.counts.classes} 班`,
          cta: '進入學校競技場 →',
          metrics,
          badges: computeBadges(metrics).filter((b) => b.unlocked),
          onClick: () => navigateTo('school', { schoolId: s.id }),
        };
      });
    }
    if (state.level === 'school' && entities.school) {
      return entities.school.teachers.map((t) => {
        const scope = collectEntriesForScope('teacher', { schoolId: entities.school.id, teacherId: t.id });
        const metrics = computeMetrics(scope.entries);
        return {
          id: t.id,
          title: t.name,
          sub: `指導 ${scope.counts.classes} 個班級 · ${metrics.uniqueStudents} 位學生`,
          cta: '查看教師戰隊 →',
          metrics,
          badges: computeBadges(metrics).filter((b) => b.unlocked),
          onClick: () => navigateTo('teacher', { schoolId: entities.school.id, teacherId: t.id }),
        };
      });
    }
    if (state.level === 'teacher' && entities.teacher) {
      return entities.teacher.classes.map((c) => {
        const scope = collectEntriesForScope('class', {
          schoolId: entities.school.id,
          teacherId: entities.teacher.id,
          classId: c.id,
        });
        const metrics = computeMetrics(scope.entries);
        return {
          id: c.id,
          title: c.name,
          sub: `${c.grade} · ${c.students.length} 位學生 · ${c.practices.length} 份練習`,
          cta: '進入班級名單 →',
          metrics,
          badges: computeBadges(metrics).filter((b) => b.unlocked),
          onClick: () =>
            navigateTo('class', {
              schoolId: entities.school.id,
              teacherId: entities.teacher.id,
              classId: c.id,
            }),
        };
      });
    }
    if (state.level === 'class' && entities.classObj) {
      return entities.classObj.practices.map((p) => {
        const scope = collectEntriesForScope('practice', {
          schoolId: entities.school.id,
          teacherId: entities.teacher.id,
          classId: entities.classObj.id,
          practiceId: p.id,
        });
        const metrics = computeMetrics(scope.entries);
        return {
          id: p.id,
          title: p.title,
          sub: `${p.skill === 'speaking' ? '口說' : '寫作'}｜${p.genre} · ${p.startDate} ~ ${p.endDate}`,
          cta: '檢視逐生戰績 →',
          metrics,
          badges: computeBadges(metrics).filter((b) => b.unlocked),
          skill: p.skill,
          onClick: () =>
            navigateTo('practice', {
              schoolId: entities.school.id,
              teacherId: entities.teacher.id,
              classId: entities.classObj.id,
              practiceId: p.id,
            }),
        };
      });
    }
    return [];
  }

  function renderDrillSection(children) {
    const section = document.getElementById('drillDownSection');
    if (state.level === 'practice') {
      section.hidden = true;
      return '';
    }
    section.hidden = false;

    const titleMap = {
      all: '校際友善競賽看板（點擊進入學校）',
      school: '校內教師戰隊排行（點擊進入教師）',
      teacher: '指導班級對戰看板（點擊進入班級）',
      class: '本班練習任務關卡（點擊進入練習名單）',
    };
    document.getElementById('drillSectionTitle').textContent = titleMap[state.level] || '下一階層比較';
    document.getElementById('drillCountPill').textContent = `${children.length} 項`;

    const sorted = sortEntities(children, state.drillSort);
    const grid = document.getElementById('drillCardsGrid');
    grid.className = 'competitor-grid' + (sorted.length === 2 || sorted.length === 4 ? ' cols-2' : '');
    grid.innerHTML = '';

    sorted.forEach((item, idx) => {
      const m = item.metrics;
      const rank = idx + 1;
      const rankClass = rank === 1 ? 'r1' : rank === 2 ? 'r2' : rank === 3 ? 'r3' : '';
      const rankText = rank === 1 ? '🥇 #1' : rank === 2 ? '🥈 #2' : rank === 3 ? '🥉 #3' : `#${rank}`;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'competitor-card' + (rank === 1 ? ' rank-1' : '');
      card.innerHTML = `
        <div class="comp-card-top">
          <div class="comp-title-wrap">
            <h3 class="comp-title">${escapeHtml(item.title)}</h3>
            <div class="comp-sub">${escapeHtml(item.sub)}</div>
          </div>
          <span class="rank-badge ${rankClass} tabular-nums">${rankText}</span>
        </div>

        <div class="comp-score-strip tabular-nums">
          <div class="comp-pre-post">
            ${fmt1(m.preMean)} → <span class="post-val">${fmt1(m.postMean)}</span>
          </div>
          <span class="comp-gain-pill">${fmtSigned1(m.gain)} 分（${fmtSignedPct(m.gainPct)}）</span>
        </div>

        <div class="comp-metrics-row tabular-nums">
          <div class="comp-mini-stat">
            <span class="comp-mini-k">CEFR 升級率</span>
            <span class="comp-mini-v">${m.cefrUpgradeRate}%（${m.cefrUpgraded}人）</span>
          </div>
          <div class="comp-mini-stat">
            <span class="comp-mini-k">鷹架變化</span>
            <span class="comp-mini-v">${m.scaffoldDrop !== null ? (m.scaffoldDrop >= 0 ? '降 ' + m.scaffoldDropPct + '%' : '增 ' + Math.abs(m.scaffoldDropPct) + '%') : '--'}</span>
          </div>
          <div class="comp-mini-stat">
            <span class="comp-mini-k">有效樣本 n</span>
            <span class="comp-mini-v">${m.completedCount} / ${m.totalRecords}</span>
          </div>
        </div>

        <div class="comp-progress-wrap tabular-nums">
          <div class="comp-progress-head">
            <span>任務完成率</span>
            <span>${m.completionRate}%</span>
          </div>
          <div class="comp-progress-bar">
            <div class="comp-progress-fill" style="width: ${m.completionRate}%"></div>
          </div>
        </div>

        <div class="comp-card-footer">
          <div class="mini-badges-list">
            ${
              item.badges.length > 0
                ? item.badges
                    .slice(0, 3)
                    .map((b) => `<span class="mini-badge-chip">${escapeHtml(b.title)}</span>`)
                    .join('')
                : '<span class="comp-sub">尚無解鎖徽章</span>'
            }
          </div>
          <span class="drill-cta">${escapeHtml(item.cta)}</span>
        </div>
      `;
      card.addEventListener('click', item.onClick);
      grid.appendChild(card);
    });

    if (sorted.length > 0) {
      const top = sorted[0];
      return `本層進步幅度領先者為「${top.title}」（${fmtSigned1(top.metrics.gain)} 分，成長 ${fmtSignedPct(top.metrics.gainPct)}）。`;
    }
    return '';
  }

  // ---------- Render Leaderboards (All / School / Teacher) ----------
  function renderLeaderboards(entries) {
    const lbSection = document.getElementById('leaderboardsSection');
    if (state.level === 'class' || state.level === 'practice') {
      lbSection.hidden = true;
      return;
    }
    lbSection.hidden = false;

    // Left board: Class Progression Kings (Top 10 in scope)
    const classMap = new Map();
    for (const item of entries) {
      const cid = item.classObj.id;
      if (!classMap.has(cid)) {
        classMap.set(cid, {
          school: item.school,
          teacher: item.teacher,
          classObj: item.classObj,
          entries: [],
        });
      }
      classMap.get(cid).entries.push(item);
    }

    const rankedClasses = Array.from(classMap.values())
      .map((c) => ({ ...c, metrics: computeMetrics(c.entries) }))
      .sort((a, b) => (b.metrics.gain ?? -999) - (a.metrics.gain ?? -999))
      .slice(0, 10);

    document.getElementById('leftBoardTitle').textContent =
      state.level === 'teacher' ? '指導班級進步比較榜' : '班級進步王 Top 10';
    document.getElementById('leftBoardHead').innerHTML = `
      <tr>
        <th>名次</th>
        <th>班級（學校 / 教師）</th>
        <th>前測 → 後測</th>
        <th>進步</th>
        <th>CEFR 升級</th>
        <th>完成率</th>
      </tr>
    `;
    const leftBody = document.getElementById('leftBoardBody');
    leftBody.innerHTML = '';
    rankedClasses.forEach((c, idx) => {
      const m = c.metrics;
      const tr = document.createElement('tr');
      tr.className = 'is-clickable';
      tr.innerHTML = `
        <td><strong>#${idx + 1}</strong></td>
        <td>
          <strong>${escapeHtml(c.classObj.name)}</strong>
          <div style="font-size: 0.72rem; color: #64748B;">${escapeHtml(c.school.name)} · ${escapeHtml(c.teacher.name)}</div>
        </td>
        <td>${fmt1(m.preMean)} → <strong style="color:#047857">${fmt1(m.postMean)}</strong></td>
        <td><span class="delta-pos">${fmtSigned1(m.gain)}</span></td>
        <td>${m.cefrUpgradeRate}%</td>
        <td>${m.completionRate}%</td>
      `;
      tr.addEventListener('click', () =>
        navigateTo('class', { schoolId: c.school.id, teacherId: c.teacher.id, classId: c.classObj.id })
      );
      leftBody.appendChild(tr);
    });

    // Right board: Student Progression Kings Top 10
    const rankedStudents = aggregateByStudent(entries)
      .filter((s) => s.completedCount > 0)
      .sort((a, b) => (b.gain ?? -999) - (a.gain ?? -999))
      .slice(0, 10);

    document.getElementById('rightBoardHead').innerHTML = `
      <tr>
        <th>名次</th>
        <th>學生（所屬班級）</th>
        <th>完成數</th>
        <th>前測 → 後測</th>
        <th>平均進步</th>
        <th>升階次數</th>
      </tr>
    `;
    const rightBody = document.getElementById('rightBoardBody');
    rightBody.innerHTML = '';
    rankedStudents.forEach((st, idx) => {
      const tr = document.createElement('tr');
      tr.className = 'is-clickable';
      tr.innerHTML = `
        <td><strong>${idx === 0 ? '👑 #1' : '#' + (idx + 1)}</strong></td>
        <td>
          <strong>${escapeHtml(st.studentName)}</strong>
          <div style="font-size: 0.72rem; color: #64748B;">${escapeHtml(st.classObj.name)} · ${escapeHtml(st.school.name)}</div>
        </td>
        <td>${st.completedCount} / ${st.totalPractices}</td>
        <td>${fmt1(st.preMean)} → <strong style="color:#047857">${fmt1(st.postMean)}</strong></td>
        <td><span class="delta-pos">${fmtSigned1(st.gain)}</span></td>
        <td>${st.cefrUpgrades > 0 ? `<span class="cefr-up-pill">+${st.cefrUpgrades} 次</span>` : '0 次'}</td>
      `;
      tr.addEventListener('click', () =>
        navigateTo('class', { schoolId: st.school.id, teacherId: st.teacher.id, classId: st.classObj.id })
      );
      rightBody.appendChild(tr);
    });
  }

  // ---------- Render Student Roster (Class & Practice Levels) ----------
  function renderRoster(entries) {
    const section = document.getElementById('rosterSection');
    if (state.level !== 'class' && state.level !== 'practice') {
      section.hidden = true;
      return;
    }
    section.hidden = false;

    const head = document.getElementById('rosterHead');
    const body = document.getElementById('rosterBody');
    const emptyBox = document.getElementById('rosterEmptyState');
    const query = state.rosterSearch.trim().toLowerCase();

    if (state.level === 'class') {
      document.getElementById('rosterTitle').textContent = '全班學生戰績總榜（跨份練習彙整）';
      document.getElementById('rosterCaption').textContent = '點選上方「練習任務關卡」可檢視單份練習的逐題鷹架與 CEFR 明細';

      // Show/hide status filters relevant to class vs practice
      document.querySelectorAll('#rosterStatusFilters .filter-chip').forEach((btn) => {
        const f = btn.getAttribute('data-status-filter');
        btn.hidden = f === 'in_progress' || f === 'not_started';
      });

      let students = aggregateByStudent(entries);
      // Determine top 3 gain ranks among completed students
      const topRanks = new Map();
      [...students]
        .filter((s) => s.gain !== null)
        .sort((a, b) => b.gain - a.gain)
        .slice(0, 3)
        .forEach((s, i) => topRanks.set(s.studentId, i + 1));

      if (state.rosterFilter === 'completed') {
        students = students.filter((s) => s.completedCount === s.totalPractices && s.totalPractices > 0);
      } else if (state.rosterFilter === 'upgraded') {
        students = students.filter((s) => s.cefrUpgrades > 0);
      }
      if (query) {
        students = students.filter((s) => s.studentName.toLowerCase().includes(query));
      }

      students.sort((a, b) => {
        if (state.rosterSort === 'postDesc') return (b.postMean ?? -1) - (a.postMean ?? -1);
        if (state.rosterSort === 'preDesc') return (b.preMean ?? -1) - (a.preMean ?? -1);
        if (state.rosterSort === 'nameAsc') return a.studentName.localeCompare(b.studentName, 'zh-Hant');
        return (b.gain ?? -999) - (a.gain ?? -999);
      });

      head.innerHTML = `
        <tr>
          <th>座號 / 稱號</th>
          <th>學生姓名</th>
          <th>完成練習數</th>
          <th>平均前測 → 平均後測</th>
          <th>平均進步</th>
          <th>CEFR 升階次數</th>
          <th>累計投入時間</th>
        </tr>
      `;
      body.innerHTML = '';
      emptyBox.hidden = students.length > 0;

      students.forEach((st) => {
        const rank = topRanks.get(st.studentId);
        const crown = rank === 1 ? '👑 班級進步王' : rank === 2 ? '🥈 進步第 2' : rank === 3 ? '🥉 進步第 3' : `#${st.studentId}`;
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${crown}</strong></td>
          <td><strong>${escapeHtml(st.studentName)}</strong></td>
          <td>${st.completedCount} / ${st.totalPractices} 份</td>
          <td>${fmt1(st.preMean)} → <strong style="color:#047857">${fmt1(st.postMean)}</strong></td>
          <td><span class="${st.gain !== null && st.gain >= 0 ? 'delta-pos' : 'delta-zero'}">${fmtSigned1(st.gain)}</span></td>
          <td>${st.cefrUpgrades > 0 ? `<span class="cefr-up-pill">升階 ${st.cefrUpgrades} 次</span>` : '0 次'}</td>
          <td>${st.minutesSum} 分鐘</td>
        `;
        body.appendChild(tr);
      });
      return;
    }

    // Practice level roster
    document.getElementById('rosterTitle').textContent = '本份練習學生完整成績與鷹架明細';
    document.getElementById('rosterCaption').textContent = '點擊已完成學生的任一列，可開啟個人四向度成長詳情卡';
    document.querySelectorAll('#rosterStatusFilters .filter-chip').forEach((btn) => {
      btn.hidden = false;
    });

    let rows = entries.map((item) => {
      const r = item.result;
      const preM = r.pre ? recordMean(r.pre) : null;
      const postM = r.post ? recordMean(r.post) : null;
      const gain = preM !== null && postM !== null ? postM - preM : null;
      const cefrDiff =
        r.pre && r.post && CEFR_INDEX[r.pre.cefr] !== undefined && CEFR_INDEX[r.post.cefr] !== undefined
          ? CEFR_INDEX[r.post.cefr] - CEFR_INDEX[r.pre.cefr]
          : 0;
      return { item, r, preM, postM, gain, cefrDiff };
    });

    const topRanks = new Map();
    [...rows]
      .filter((x) => x.gain !== null)
      .sort((a, b) => b.gain - a.gain)
      .slice(0, 3)
      .forEach((x, i) => topRanks.set(x.r.studentId, i + 1));

    if (state.rosterFilter === 'completed') rows = rows.filter((x) => x.r.status === 'completed');
    else if (state.rosterFilter === 'in_progress') rows = rows.filter((x) => x.r.status === 'in_progress');
    else if (state.rosterFilter === 'not_started') rows = rows.filter((x) => x.r.status === 'not_started');
    else if (state.rosterFilter === 'upgraded') rows = rows.filter((x) => x.cefrDiff >= 1);

    if (query) {
      rows = rows.filter((x) => x.item.studentName.toLowerCase().includes(query));
    }

    rows.sort((a, b) => {
      if (state.rosterSort === 'postDesc') return (b.postM ?? -1) - (a.postM ?? -1);
      if (state.rosterSort === 'preDesc') return (b.preM ?? -1) - (a.preM ?? -1);
      if (state.rosterSort === 'nameAsc') return a.item.studentName.localeCompare(b.item.studentName, 'zh-Hant');
      return (b.gain ?? -999) - (a.gain ?? -999);
    });

    head.innerHTML = `
      <tr>
        <th>學生姓名</th>
        <th>完成狀態</th>
        <th>活動進度</th>
        <th>前測 → 後測</th>
        <th>進步</th>
        <th>CEFR 變化</th>
        <th>鷹架軌跡（關卡 1→N）</th>
        <th>投入時間</th>
      </tr>
    `;
    body.innerHTML = '';
    emptyBox.hidden = rows.length > 0;

    const statusLabel = { completed: '已完成', in_progress: '進行中', not_started: '未開始' };

    rows.forEach((x) => {
      const { item, r, preM, postM, gain, cefrDiff } = x;
      const rank = topRanks.get(r.studentId);
      const rankTag = rank === 1 ? ' 👑' : rank === 2 ? ' 🥈' : rank === 3 ? ' 🥉' : '';

      const cefrHtml =
        r.pre && r.post
          ? `<span class="cefr-chip">${r.pre.cefr} → ${r.post.cefr}</span>${cefrDiff >= 1 ? `<span class="cefr-up-pill">+${cefrDiff} 級</span>` : ''}`
          : r.pre
          ? `<span class="cefr-chip">前測 ${r.pre.cefr}</span>`
          : '<span style="color:#94A3B8">--</span>';

      const scaffoldHtml =
        Array.isArray(r.scaffoldsPerActivity) && r.scaffoldsPerActivity.length > 0
          ? `<span class="scaffold-trail">${r.scaffoldsPerActivity.join('→')}</span>`
          : '<span style="color:#94A3B8">--</span>';

      const tr = document.createElement('tr');
      if (r.status === 'completed') tr.className = 'is-clickable';
      tr.innerHTML = `
        <td><strong>${escapeHtml(item.studentName)}${rankTag}</strong></td>
        <td><span class="status-badge status-${r.status}">${statusLabel[r.status] || r.status}</span></td>
        <td>${r.activitiesDone} / ${r.activityCount}</td>
        <td>${fmt1(preM)} → <strong style="color:#047857">${fmt1(postM)}</strong></td>
        <td><span class="${gain !== null && gain >= 0 ? 'delta-pos' : 'delta-zero'}">${fmtSigned1(gain)}</span></td>
        <td>${cefrHtml}</td>
        <td>${scaffoldHtml}</td>
        <td>${typeof r.minutesSpent === 'number' ? r.minutesSpent + ' 分' : '--'}</td>
      `;

      if (r.status === 'completed') {
        tr.addEventListener('click', () => openStudentModal(x));
      }
      body.appendChild(tr);
    });
  }

  // ---------- Student Detail Modal ----------
  function openStudentModal(rowData) {
    const { item, r, preM, postM, gain, cefrDiff } = rowData;
    if (!r || !r.pre || !r.post) return;
    document.getElementById('studentModalTitle').textContent = item.studentName;
    document.getElementById('studentModalSub').textContent = `${item.classObj.name} · ${item.practice.title}`;

    const critBars = CRITERIA.map((c) => {
      const preV = r.pre[c.key];
      const postV = r.post[c.key];
      const d = postV - preV;
      return `
        <div class="modal-crit-row">
          <div class="modal-crit-head">
            <span>${escapeHtml(c.zh)}</span>
            <span class="tabular-nums">${fmt1(preV)} → <strong style="color:#047857">${fmt1(postV)}</strong>（<span class="${d >= 0 ? 'delta-pos' : 'delta-neg'}">${fmtSigned1(d)}</span>）</span>
          </div>
          <div class="modal-bar-track">
            <div class="modal-bar-pre" style="width: ${(preV / 5) * 100}%"></div>
            <div class="modal-bar-post" style="width: ${(postV / 5) * 100}%"></div>
          </div>
        </div>
      `;
    }).join('');

    document.getElementById('studentModalBody').innerHTML = `
      <div class="comp-score-strip tabular-nums" style="margin-bottom: 14px;">
        <div>
          <div style="font-size:0.74rem; color:#64748B;">個人平均前測 → 後測</div>
          <div class="comp-pre-post">${fmt1(preM)} → <span class="post-val">${fmt1(postM)}</span></div>
        </div>
        <div style="text-align:right;">
          <span class="comp-gain-pill">${fmtSigned1(gain)} 分</span>
          <div style="font-size:0.75rem; color:#475569; margin-top:4px;">CEFR：${r.pre.cefr} → ${r.post.cefr}${cefrDiff >= 1 ? `（升 ${cefrDiff} 級）` : ''}</div>
        </div>
      </div>
      <div class="modal-criteria-list">${critBars}</div>
      <div class="extra-stats-strip tabular-nums" style="margin-top: 14px;">
        <span>鷹架軌跡：<strong>${Array.isArray(r.scaffoldsPerActivity) ? r.scaffoldsPerActivity.join(' → ') : '--'}</strong></span>
        <span>採納 AI 建議：<strong>${r.aiAdviceUsed ?? 0} 次</strong></span>
        <span>投入時間：<strong>${r.minutesSpent ?? 0} 分鐘</strong></span>
      </div>
    `;
    document.getElementById('studentModalBackdrop').classList.add('is-open');
  }

  function closeStudentModal() {
    document.getElementById('studentModalBackdrop').classList.remove('is-open');
  }

  // ---------- Master Render Cycle ----------
  function renderAll() {
    if (!DATA || !Array.isArray(DATA.schools)) {
      document.getElementById('dataErrorBanner').hidden = false;
      document.querySelectorAll('.hero-stage, .analytics-grid, #drillDownSection, #leaderboardsSection, #rosterSection').forEach((el) => {
        el.hidden = true;
      });
      return;
    }

    const entities = findScopeEntities();
    const scopeData = collectEntriesForScope(state.level, {
      schoolId: state.schoolId,
      teacherId: state.teacherId,
      classId: state.classId,
      practiceId: state.practiceId,
    });
    const metrics = computeMetrics(scopeData.entries);

    syncQuickJumpValue();
    renderBreadcrumb(entities);

    const children = buildChildCompetitors(entities);
    const topChildLabel = renderDrillSection(children);

    renderHeroAndStatus(entities, scopeData, metrics, topChildLabel);
    renderCharts(metrics);
    renderLeaderboards(scopeData.entries);
    renderRoster(scopeData.entries);
  }

  // ---------- Event Wiring ----------
  function bindEvents() {
    document.getElementById('btnBackLevel').addEventListener('click', stepBack);
    document.getElementById('btnResetLevel').addEventListener('click', () => navigateTo('all', {}));

    document.getElementById('quickJumpSelect').addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'all') {
        navigateTo('all', {});
        return;
      }
      const parts = val.split(':');
      if (parts[0] === 'school') navigateTo('school', { schoolId: Number(parts[1]) });
      else if (parts[0] === 'teacher') navigateTo('teacher', { schoolId: Number(parts[1]), teacherId: Number(parts[2]) });
      else if (parts[0] === 'class') {
        navigateTo('class', { schoolId: Number(parts[1]), teacherId: Number(parts[2]), classId: Number(parts[3]) });
      }
    });

    // Criteria chart toggle
    document.querySelectorAll('[data-crit-chart]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.critChartType = btn.getAttribute('data-crit-chart');
        document.querySelectorAll('[data-crit-chart]').forEach((b) => b.classList.toggle('is-active', b === btn));
        const scopeData = collectEntriesForScope(state.level, {
          schoolId: state.schoolId,
          teacherId: state.teacherId,
          classId: state.classId,
          practiceId: state.practiceId,
        });
        renderCharts(computeMetrics(scopeData.entries));
      });
    });

    // Drill-down sort buttons
    document.querySelectorAll('[data-drill-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.drillSort = btn.getAttribute('data-drill-sort');
        document.querySelectorAll('[data-drill-sort]').forEach((b) => b.classList.toggle('is-active', b === btn));
        const entities = findScopeEntities();
        renderDrillSection(buildChildCompetitors(entities));
      });
    });

    // Roster filter buttons
    document.querySelectorAll('[data-status-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.rosterFilter = btn.getAttribute('data-status-filter');
        document.querySelectorAll('[data-status-filter]').forEach((b) => b.classList.toggle('is-active', b === btn));
        const scopeData = collectEntriesForScope(state.level, {
          schoolId: state.schoolId,
          teacherId: state.teacherId,
          classId: state.classId,
          practiceId: state.practiceId,
        });
        renderRoster(scopeData.entries);
      });
    });

    document.getElementById('rosterSearchInput').addEventListener('input', (e) => {
      state.rosterSearch = e.target.value;
      const scopeData = collectEntriesForScope(state.level, {
        schoolId: state.schoolId,
        teacherId: state.teacherId,
        classId: state.classId,
        practiceId: state.practiceId,
      });
      renderRoster(scopeData.entries);
    });

    document.getElementById('rosterSortSelect').addEventListener('change', (e) => {
      state.rosterSort = e.target.value;
      const scopeData = collectEntriesForScope(state.level, {
        schoolId: state.schoolId,
        teacherId: state.teacherId,
        classId: state.classId,
        practiceId: state.practiceId,
      });
      renderRoster(scopeData.entries);
    });

    document.getElementById('studentModalClose').addEventListener('click', closeStudentModal);
    document.getElementById('studentModalBackdrop').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeStudentModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeStudentModal();
    });
  }

  // ---------- Init ----------
  if (DATA && DATA.meta) {
    document.getElementById('brandTermNote').textContent = `${DATA.meta.term} · 高中 AI 英寫／口說學習成果實證`;
    document.getElementById('footerDataNote').textContent = DATA.meta.note || '示範資料，非真實學生成績';
    populateQuickJump();
  }
  bindEvents();
  renderAll();
})();
