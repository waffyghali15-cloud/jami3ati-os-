/* ============================================================================
   محرك المعادلات والمخططات الأكاديمي (KaTeX + mhchem + Mermaid.js) — v71
============================================================================ */
var MathRender = (function () {
  var _loading = null;
  var _mermaidLoading = null;
  var MATH_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\\ce\{[^}]+\}|\$(?!\s)[^$\n]{1,120}(?<!\s)\$)/;

  function hasMath(text) {
    return MATH_RE.test(String(text || ''));
  }

  function stripLatexForSpeech(text) {
    return String(text || '')
      .replace(/\$\$[\s\S]+?\$\$/g, ' معادلة رياضية ')
      .replace(/\\\[[\s\S]+?\\\]/g, ' معادلة رياضية ')
      .replace(/\\ce\{([^}]+)\}/g, ' $1 ')
      .replace(/\$([^$\n]+)\$/g, ' $1 ')
      .replace(/\\[a-zA-Z]+/g, ' ')
      .replace(/[{}^_]/g, ' ')
      .replace(/\s+/g, ' ').trim();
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
      loadScriptOnce('https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js', function () { return !!window.katex; })
        .then(function () {
          return loadScriptOnce('https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/mhchem.min.js', function () { return true; }).catch(function () {});
        })
        .then(function () {
          return loadScriptOnce('https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js', function () { return !!window.renderMathInElement; });
        })
        .then(function () { resolve(true); })
        .catch(function () { _loading = null; resolve(false); });
    });
    return _loading;
  }

  function ensureMermaid() {
    if (window.mermaid) return Promise.resolve(true);
    if (_mermaidLoading) return _mermaidLoading;
    _mermaidLoading = loadScriptOnce('https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js', function () { return !!window.mermaid; })
      .then(function () {
        if (window.mermaid && window.mermaid.initialize) {
          window.mermaid.initialize({
            startOnLoad: false,
            theme: 'dark',
            themeVariables: {
              primaryColor: '#131C2E',
              primaryTextColor: '#F3F6FA',
              primaryBorderColor: '#E7BE6B',
              lineColor: '#E7BE6B',
              secondaryColor: '#0B111B',
              tertiaryColor: '#1A2438'
            }
          });
        }
        return true;
      })
      .catch(function () { _mermaidLoading = null; return false; });
    return _mermaidLoading;
  }

  function renderMermaidIn(el) {
    if (!el) return;
    var nodes = el.querySelectorAll('.jmt-mermaid, pre.mermaid');
    if (!nodes || !nodes.length) return;
    ensureMermaid().then(function (ok) {
      if (!ok || !window.mermaid) return;
      nodes.forEach(function (node, idx) {
        if (node.dataset.rendered === '1') return;
        var code = (node.textContent || '').trim();
        if (!code) return;
        try {
          var id = 'jmt-mmd-' + Date.now() + '-' + idx;
          window.mermaid.render(id, code).then(function (res) {
            if (res && res.svg) {
              node.innerHTML = res.svg;
              node.dataset.rendered = '1';
            }
          }).catch(function () {});
        } catch (e) {}
      });
    });
  }

  function renderIn(el) {
    if (!el) return;
    renderMermaidIn(el);
    if (!hasMath(el.textContent || '')) return;
    ensureKatex().then(function (ok) {
      if (!ok || !window.renderMathInElement) return;
      try {
        window.renderMathInElement(el, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '\\[', right: '\\]', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false }
          ],
          throwOnError: false,
          strict: false
        });
      } catch (e) {}
    });
  }

  return {
    hasMath: hasMath,
    stripLatexForSpeech: stripLatexForSpeech,
    ensureKatex: ensureKatex,
    ensureMermaid: ensureMermaid,
    renderMermaidIn: renderMermaidIn,
    renderIn: renderIn
  };
})();
