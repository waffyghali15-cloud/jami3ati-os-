/* ============================================================================
   محرك المعادلات الأكاديمي (KaTeX) — تحميل كسول عند وجود معادلات LaTeX فقط
   - يدعم $$...$$ و $...$ و \[...\] و \(...\)
   - بديل آمن عند انقطاع الإنترنت بدون أي أخطاء
============================================================================ */
var MathRender = (function () {
  var _loading = null;
  var MATH_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]{1,120}(?<!\s)\$)/;

  function hasMath(text) {
    return MATH_RE.test(String(text || ''));
  }

  function ensureKatex() {
    if (window.katex && window.renderMathInElement) return Promise.resolve(true);
    if (_loading) return _loading;
    _loading = new Promise(function (resolve) {
      if (!document.getElementById('jmt-katex-css')) {
        var lnk = document.createElement('link');
        lnk.id = 'jmt-katex-css';
        lnk.rel = 'stylesheet';
        lnk.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
        document.head.appendChild(lnk);
      }
      loadScriptOnce(
        'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js',
        function () { return !!window.katex; }
      ).then(function () {
        return loadScriptOnce(
          'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js',
          function () { return !!window.renderMathInElement; }
        );
      }).then(function () {
        resolve(true);
      }).catch(function () {
        _loading = null;
        resolve(false);
      });
    });
    return _loading;
  }

  function renderIn(el) {
    if (!el) return;
    if (!hasMath(el.textContent || '')) return;
    ensureKatex().then(function (ok) {
      if (!ok || !window.renderMathInElement || !el.isConnected) return;
      try {
        window.renderMathInElement(el, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '\\[', right: '\\]', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false }
          ],
          throwOnError: false,
          ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code']
        });
      } catch (e) {}
    });
  }

  return { hasMath: hasMath, ensureKatex: ensureKatex, renderIn: renderIn };
})();
