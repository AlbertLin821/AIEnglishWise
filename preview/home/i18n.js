/*
 * Homepage translation runtime.
 * The page is authored in Traditional Chinese. When English or Vietnamese is
 * selected, every Chinese text node and text attribute is looked up in the
 * HOME_I18N tables (exact text first, then patterns, then fragments) and the
 * original Chinese is kept so switching back restores it exactly. Content
 * rendered later by the page scripts is translated through a MutationObserver.
 */
(function () {
  'use strict';
  const CJK = /[㐀-鿿！-～]/;
  const HAS_HAN = /[㐀-鿿]/;
  const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
  const SKIP = 'script,style,noscript,[data-no-i18n]';
  const data = window.HOME_I18N || { exact: {}, patterns: [], fragments: [] };
  const exact = Object.create(null);
  const add = rows => rows.forEach(row => { exact[normalize(row[0])] = [row[1], row[2]]; });
  add(data.rows || []);

  const originalText = new WeakMap();
  const translatedText = new WeakMap();
  const originalAttrs = new WeakMap();
  let locale = 'zh';
  let observer = null;

  function normalize(value) { return String(value).replace(/\s+/g, ' ').trim(); }
  function pick(entry) { return locale === 'en' ? entry[0] : entry[1]; }

  function translateLine(line) {
    const key = normalize(line);
    if (!key || !HAS_HAN.test(key)) return null;
    if (exact[key]) return pick(exact[key]);
    for (const [pattern, build] of data.patterns || []) {
      const match = key.match(pattern);
      if (match) return build(match, locale, translateLine);
    }
    let out = key;
    let changed = false;
    for (const fragment of data.fragments || []) {
      if (out.includes(fragment[0])) {
        out = out.split(fragment[0]).join(locale === 'en' ? fragment[1] : fragment[2]);
        changed = true;
      }
    }
    return changed ? out : null;
  }

  function translate(value) {
    const multiline = value.trim().includes('\n');
    const whole = multiline ? (exact[normalize(value)] ? pick(exact[normalize(value)]) : null) : translateLine(value);
    if (whole !== null) {
      const lead = value.match(/^\s*/)[0];
      const tail = value.match(/\s*$/)[0];
      return lead + whole + tail;
    }
    if (!value.includes('\n')) return null;
    let changed = false;
    const lines = value.split('\n').map(line => {
      const next = translateLine(line);
      if (next === null) return line;
      changed = true;
      return line.match(/^\s*/)[0] + next;
    });
    return changed ? lines.join('\n') : null;
  }

  function skipped(element) { return !element || element.closest(SKIP); }

  function applyText(node) {
    const current = node.nodeValue;
    if (translatedText.get(node) !== current) originalText.set(node, current);
    const source = originalText.get(node);
    if (locale === 'zh') {
      if (translatedText.has(node) && translatedText.get(node) === current) node.nodeValue = source;
      translatedText.delete(node);
      return;
    }
    if (!CJK.test(source) || skipped(node.parentElement)) return;
    const next = translate(source);
    if (next !== null && next !== current) node.nodeValue = next;
    translatedText.set(node, node.nodeValue);
  }

  function applyAttrs(element) {
    if (skipped(element)) return;
    let saved = originalAttrs.get(element);
    for (const name of ATTRS) {
      const value = element.getAttribute(name);
      if (value === null) continue;
      if (!saved) { saved = {}; originalAttrs.set(element, saved); }
      if (!saved[name] || (saved[name].shown !== value)) saved[name] = { source: value, shown: value };
      const entry = saved[name];
      const next = locale === 'zh' ? entry.source : (HAS_HAN.test(entry.source) ? translate(entry.source) : null);
      const shown = next === null ? entry.source : next;
      if (shown !== value) element.setAttribute(name, shown);
      entry.shown = shown;
    }
  }

  function walk(root) {
    if (root.nodeType === Node.TEXT_NODE) { applyText(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    if (root.matches && root.matches(SKIP)) return;
    applyAttrs(root);
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (node.nodeType === Node.ELEMENT_NODE) return node.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let node;
    while ((node = texts.nextNode())) applyText(node);
    root.querySelectorAll(ATTRS.map(name => `[${name}]`).join(',')).forEach(applyAttrs);
  }

  const chartSource = new WeakMap();
  function translateCharts() {
    if (!window.Chart || !window.Chart.instances) return;
    Object.values(window.Chart.instances).forEach(chart => {
      const config = chart.config;
      if (!config || !config.data) return;
      let source = chartSource.get(chart);
      if (!source) {
        source = {
          labels: (config.data.labels || []).slice(),
          datasets: (config.data.datasets || []).map(set => set.label)
        };
        chartSource.set(chart, source);
      }
      const tr = value => (locale === 'zh' || typeof value !== 'string') ? value : (translateLine(value) ?? value);
      const labels = source.labels.map(tr);
      const sets = source.datasets.map(tr);
      const same = JSON.stringify(labels) === JSON.stringify(config.data.labels) &&
        sets.every((label, index) => config.data.datasets[index].label === label);
      if (same) return;
      config.data.labels = labels;
      config.data.datasets.forEach((set, index) => { set.label = sets[index]; });
      chart.update('none');
    });
  }

  function observe() {
    if (observer) return;
    observer = new MutationObserver(records => {
      observer.disconnect();
      try {
        for (const record of records) {
          if (record.type === 'characterData') applyText(record.target);
          else if (record.type === 'attributes') applyAttrs(record.target);
          else record.addedNodes.forEach(walk);
        }
        translateCharts();
      } finally {
        observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  function setLocale(next) {
    locale = next === 'en' || next === 'vi' ? next : 'zh';
    if (observer) observer.disconnect();
    walk(document.body);
    const title = document.querySelector('title');
    if (title) walk(title);
    translateCharts();
    observer = null;
    observe();
    document.dispatchEvent(new CustomEvent('home-locale-change', { detail: { locale } }));
  }

  function translateTo(value, lang) { const previous = locale; locale = lang; try { return translateLine(value); } finally { locale = previous; } }
  window.HomeI18n = { setLocale, translate: value => translateLine(value), translateTo, get locale() { return locale; } };
})();
