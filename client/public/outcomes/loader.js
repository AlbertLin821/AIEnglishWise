// The host page (writing or speaking teacher area) fetches the outcomes with the signed-in account
// and posts them here. The dashboard scripts run only after the data arrives.
(function () {
  var root = document.documentElement;
  var embedded = window.parent !== window;
  if (embedded) root.classList.add('is-embedded');

  // The frame is as wide as the content column, so a media query here cannot know the screen.
  // Read the width of the host window (same origin) and mark the two breakpoints the staff UI uses.
  function screenWidth() { try { return window.parent.innerWidth; } catch (e) { return window.innerWidth; } }
  function mark() { var w = screenWidth(); root.classList.toggle('lt768', w < 768); root.classList.toggle('lt720', w < 720); }
  window.addEventListener('resize', mark);
  mark();

  // The frame never scrolls: it tells the host how tall its content is and the host sizes it.
  function post(message) { if (embedded) window.parent.postMessage(message, location.origin); }
  var last = 0;
  function height() {
    var h = Math.ceil(document.body.getBoundingClientRect().height);
    if (h !== last) { last = h; post({ type: 'aew-height', height: h }); }
  }
  if (window.ResizeObserver) new ResizeObserver(height).observe(document.body);
  window.addEventListener('load', height);
  window.AEW_HOST = { post: post, height: height };

  function run(src) { return new Promise(function (ok, fail) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail; document.body.appendChild(s); }); }
  function empty(title, text) {
    var m = document.getElementById('app');
    m.innerHTML = '<div class="oc-empty"><h2 class="oc-empty__title"></h2><p class="oc-empty__text"></p></div>';
    m.querySelector('h2').textContent = title; m.querySelector('p').textContent = text;
    height();
  }
  window.addEventListener('message', function (event) {
    if (event.origin !== location.origin || !event.data || event.data.type !== 'aew-data' || window.AEW_DATA) return;
    var data = event.data.data;
    window.AEW_DATA = data;
    var practices = 0;
    (data.schools || []).forEach(function (s) { s.teachers.forEach(function (t) { t.classes.forEach(function (c) { practices += c.practices.length; }); }); });
    if (!practices) return empty('還沒有學習成果', '發布練習卷並有學生完成後，這裡會顯示前後測進步、CEFR 等級變化與各向度的表現。');
    run('agg.js?v=3').then(function () { return run('app.js?v=3'); }).then(height);
  });
  post({ type: 'aew-ready' });
})();
