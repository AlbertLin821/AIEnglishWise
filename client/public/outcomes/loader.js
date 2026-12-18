// The host page (writing or speaking teacher area) fetches the outcomes with the signed-in account
// and posts them here. The dashboard scripts run only after the data arrives.
(function () {
  function run(src) { return new Promise(function (ok, fail) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail; document.body.appendChild(s); }); }
  function empty(text) { var m = document.getElementById('app'); m.innerHTML = '<p class="empty-state"></p>'; m.firstChild.textContent = text; }
  window.addEventListener('message', function (event) {
    if (event.origin !== location.origin || !event.data || event.data.type !== 'aew-data' || window.AEW_DATA) return;
    var data = event.data.data;
    window.AEW_DATA = data;
    if (data.meta && data.meta.skill === 'speaking') document.getElementById('brandSub').textContent = '口說・CEFR 升級之旅・學習成果儀表板';
    var practices = 0;
    (data.schools || []).forEach(function (s) { s.teachers.forEach(function (t) { t.classes.forEach(function (c) { practices += c.practices.length; }); }); });
    if (!practices) { document.getElementById('demoPill').hidden = true; return empty('目前還沒有已發布的練習成果。學生完成練習卷後，這裡會顯示前後測進步、CEFR 分布與四項向度。'); }
    run('agg.js?v=1').then(function () { return run('app.js?v=1'); });
  });
  window.parent.postMessage({ type: 'aew-ready' }, location.origin);
})();
