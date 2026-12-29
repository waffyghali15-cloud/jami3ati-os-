/* ============================================================================
   محرك العرض العلمي الأوفلاين (KaTeX المحلي + Mermaid.js الكسول) — v92
   - يربط KaTeX محلياً عبر ./assets/vendor/katex/ بدون أي CDN خارجي
   - تحميل كسول لـ ./assets/vendor/mermaid.min.js عند أول كتلة مخطط فقط
   - يصدّر window.RichRender = { renderMath, renderMermaid, renderAll }
   - يحتفظ بـ window.MathRender للتوافق الكامل مع بقية وحدات التطبيق
   ============================================================================ */
var MathRender = (function () {
  var _loading = null;
  var _mermaidLoading = null;
  var MATH_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\\ce\{[^}]+\}|\$(?!\s)[^$\n]{1,420}(?<!\s)\$)/;
  var KATEX_CSS_PATH = './assets/vendor/katex/katex.min.css';
  var KATEX_JS_PATH = './assets/vendor/katex/katex.min.js';
  var KATEX_AUTO_PATH = './assets/vendor/katex/auto-render.min.js';
  var MERMAID_JS_PATH = './assets/vendor/mermaid.min.js';

  var LATEX_CMD_LIST = 'text|textbf|textit|textrm|mathrm|mathbf|mathit|mathcal|mathbb|ce|pu|frac|dfrac|tfrac|cfrac|sqrt|cbrt|left|right|rightarrow|leftarrow|leftrightarrow|longrightarrow|longleftarrow|rightleftharpoons|leftrightharpoons|Rightarrow|Leftarrow|Leftrightarrow|implies|iff|times|div|pm|mp|cdot|circ|deg|degree|leq|geq|le|ge|neq|ne|approx|equiv|sim|propto|infty|partial|nabla|sum|prod|int|iint|iiint|oint|lim|log|ln|exp|sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|varpi|rho|varrho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Alpha|Beta|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega|overline|underline|bar|hat|vec|tilde|dot|ddot|begin|end|quad|qquad|in|notin|subset|subseteq|supset|supseteq|cup|cap|setminus|emptyset|forall|exists|neg|land|lor|perp|parallel|angle|triangle|therefore|because|xrightarrow|xleftarrow';

  function hasMath(text) {
    return MATH_RE.test(String(text || ''));
  }

  /* تحميل سكربت محلي مرة واحدة بأمان */
  function _loadScriptLocal(src, readyFn) {
    if (readyFn && readyFn()) return Promise.resolve(true);
    if (typeof loadScriptOnce === 'function') return loadScriptOnce(src, readyFn);
    if (typeof document === 'undefined') return Promise.resolve(false);
    return new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[src="' + src + '"]');
      if (existing) {
        if (readyFn && readyFn()) { resolve(true); return; }
        existing.addEventListener('load', function () { resolve(true); });
        existing.addEventListener('error', reject);
        return;
      }
      var sc = document.createElement('script');
      sc.src = src;
      sc.async = true;
      sc.onload = function () { resolve(true); };
      sc.onerror = reject;
      document.head.appendChild(sc);
    });
  }

  /* إصلاح الشرطات المائلة غير المزدوجة لأوامر LaTeX داخل نص JSON خام قبل JSON.parse */
  function sanitizeLatexJsonText(raw) {
    var s = String(raw || '').trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .trim();
    if (!s) return s;

    var out = '';
    var inStr = false;
    var i = 0;
    while (i < s.length) {
      var ch = s[i];
      if (!inStr) {
        out += ch;
        if (ch === '"') inStr = true;
        i++;
        continue;
      }
      if (ch === '"') {
        out += ch;
        inStr = false;
        i++;
        continue;
      }
      if (ch === '\\' && i + 1 < s.length) {
        var nx = s[i + 1];
        if (nx === '\\') { out += '\\\\'; i += 2; continue; }
        if (nx === '"' || nx === '/') { out += ch + nx; i += 2; continue; }
        if (nx === 'u' && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) {
          out += s.slice(i, i + 6); i += 6; continue;
        }
        var rest = s.slice(i + 1, i + 26);
        if (new RegExp('^(?:' + LATEX_CMD_LIST + ')(?![A-Za-z])').test(rest)) {
          out += '\\\\' + nx; i += 2; continue;
        }
        if (nx === 'n' || nx === 'r' || nx === 't') { out += ch + nx; i += 2; continue; }
        if (nx === 'b' || nx === 'f') { out += '\\\\' + nx; i += 2; continue; }
        if (nx === '{' || nx === '}' || nx === '_' || nx === '%' || nx === ',' || nx === ';' || nx === '!' || nx === ' ' || nx === '(' || nx === ')' || nx === '[' || nx === ']') {
          out += '\\\\' + nx; i += 2; continue;
        }
        out += '\\\\' + nx; i += 2; continue;
      }
      if (ch === '\n') { out += '\\n'; i++; continue; }
      if (ch === '\r') { out += '\\r'; i++; continue; }
      if (ch === '\t') { out += '\\t'; i++; continue; }
      out += ch;
      i++;
    }
    return out;
  }

  /* إصلاح السلاسل المكسورة بعد JSON.parse */
  function repairLatexString(str) {
    var s = String(str == null ? '' : str);
    if (!s) return '';

    s = s
      .replace(/\t(?=(?:ext|extbf|extit|extrm|imes|heta|au|an|riangle|frac|herefore)(?![A-Za-z]))/g, '\\t')
      .replace(/\f(?=(?:rac|orall|lat)(?![A-Za-z]))/g, '\\f')
      .replace(/\x08(?=(?:eta|ar|egin|f|oldsymbol|inom|ullet|ackslash)(?![A-Za-z]))/g, '\\b')
      .replace(/\r(?=(?:ight|ho|angle|ceil|floor|m)(?![A-Za-z]))/g, '\\r')
      .replace(/\n(?=(?:eq|e(?![A-Za-z])|abla|ot|otin|u(?![A-Za-z])|eg)(?![A-Za-z]))/g, '\\n');

    s = s.replace(/\\\\(?=(?:text|ce|frac|dfrac|sqrt|left|right|rightarrow|leftrightarrow|rightleftharpoons|times|div|pm|leq|geq|neq|approx|Delta|alpha|beta|gamma|theta|pi|mu|lambda|mathrm|mathbf)\b)/g, '\\');

    s = s.replace(/(^|[\s($,;:[\]،؛=+\-×÷])((?:text|textbf|textit|textrm|mathrm|mathbf|ce|pu|frac|dfrac|sqrt)\{)/g, function (_, pre, cmd) {
      return pre + '\\' + cmd;
    });
    s = s.replace(/([(\[{^_])((?:text|mathrm|mathbf|ce|frac|sqrt)\{)/g, function (_, pre, cmd) {
      return pre + '\\' + cmd;
    });

    s = s.replace(/([}\])0-9A-Za-z])\\(?=\s|$|[.,،؛:؟!])/g, '$1');
    s = s.replace(/(^|\s)\\(?=\s|$)/g, '$1');

    var protectedSegs = [];
    var tmp = s.replace(/(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]{1,420}(?<!\s)\$)/g, function (m) {
      var id = protectedSegs.length;
      protectedSegs.push(m);
      return '\u0000KM' + id + '\u0000';
    });

    tmp = tmp.replace(/(\\(?:ce|pu|text|mathrm|mathbf|frac|sqrt)\{[^}\n]*\}(?:[_\^](?:\{[^}\n]*\}|[0-9A-Za-z+-]+)|\(\\(?:text|mathrm|ce)\{[^}\n]*\}(?:[_\^](?:\{[^}\n]*\}|[0-9A-Za-z+-]+))*\)|\([^()\n]{1,40}\)|[0-9A-Za-z+\-×÷=→⇌←\s\\{}^_])*(?=[\s.,،؛:؟!)\]]|$))/g, function (m) {
      var trimmed = m.trim();
      if (!trimmed || trimmed.indexOf('\u0000KM') > -1) return m;
      var arCut = /[\u0600-\u06FF]/.exec(trimmed);
      if (arCut && arCut.index > 0) {
        var f = trimmed.slice(0, arCut.index).trim();
        var tail = trimmed.slice(arCut.index);
        if (f && /\\(?:ce|pu|text|mathrm|mathbf|frac|sqrt)\{/.test(f)) {
          return (m.match(/^\s*/)[0]) + '$' + f + '$ ' + tail;
        }
        return m;
      }
      var lead = m.match(/^\s*/)[0];
      var tr = m.match(/\s*$/)[0];
      return lead + '$' + trimmed.replace(/\\+$/, '') + '$' + tr;
    });

    s = tmp.replace(/\u0000KM(\d+)\u0000/g, function (_, k) { return protectedSegs[parseInt(k, 10)] || ''; });
    /* إزالة أزواج $$ الفارغة المتجاورة ($$$$) أو ($ $) المعزولة فقط دون المساس بـ $$...$$ */
    s = s.replace(/\$\$\s*\$\$/g, '').replace(/(?<!\$)\$(?!\$)\s+(?!\$)\$(?!\$)/g, '');
    return s;
  }

  /* تغليف آمن للمعادلات داخل HTML بعزل اتجاه LTR */
  function wrapMathHtml(rawText, escFn, opts) {
    opts = opts || {};
    var escape = typeof escFn === 'function' ? escFn : function (x) {
      return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    };
    var fixed = repairLatexString(rawText);
    var blocks = [];
    var tmp = fixed.replace(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]/g, function (m) {
      var id = blocks.length;
      blocks.push({ display: true, raw: m });
      return '\u0000WM' + id + '\u0000';
    });
    tmp = tmp.replace(/\\\([\s\S]+?\\\)|\\ce\{[^}]+\}|\$(?!\s)[^$\n]{1,420}(?<!\s)\$/g, function (m) {
      var id = blocks.length;
      var raw = /^\\ce\{/.test(m) ? ('$' + m + '$') : m;
      blocks.push({ display: false, raw: raw });
      return '\u0000WM' + id + '\u0000';
    });
    var escaped = escape(tmp);
    if (typeof opts.formatText === 'function') escaped = opts.formatText(escaped);
    return escaped.replace(/\u0000WM(\d+)\u0000/g, function (_, k) {
      var b = blocks[parseInt(k, 10)];
      if (!b) return '';
      if (b.display) return '<div class="bp-math-box" dir="ltr">' + escape(b.raw) + '</div>';
      return '<span class="bp-inline-math" dir="ltr">' + escape(b.raw) + '</span>';
    });
  }

  function stripLatexForSpeech(text) {
    return repairLatexString(text)
      .replace(/\$\$[\s\S]+?\$\$/g, ' معادلة رياضية ')
      .replace(/\\\[[\s\S]+?\\\]/g, ' معادلة رياضية ')
      .replace(/\\ce\{([^}]+)\}/g, ' صيغة كيميائية $1 ')
      .replace(/\\text\{([^}]+)\}/g, '$1')
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1 على $2')
      .replace(/\\sqrt\{([^{}]+)\}/g, 'جذر $1')
      .replace(/\$([^$\n]+)\$/g, ' $1 ')
      .replace(/\\[a-zA-Z]+/g, ' ')
      .replace(/[{}^_\\]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  function ensureKatex() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(false);
    if (window.katex && window.renderMathInElement) return Promise.resolve(true);
    if (_loading) return _loading;
    _loading = new Promise(function (resolve) {
      if (!document.getElementById('jmt-katex-css')) {
        var lnk = document.createElement('link');
        lnk.id = 'jmt-katex-css';
        lnk.rel = 'stylesheet';
        lnk.href = KATEX_CSS_PATH;
        document.head.appendChild(lnk);
      }
      _loadScriptLocal(KATEX_JS_PATH, function () { return !!window.katex; })
        .then(function () {
          return _loadScriptLocal(KATEX_AUTO_PATH, function () { return !!window.renderMathInElement; });
        })
        .then(function () { resolve(!!(window.katex && window.renderMathInElement)); })
        .catch(function () { _loading = null; resolve(false); });
    });
    return _loading;
  }

  function ensureMermaid() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(false);
    if (window.mermaid) return Promise.resolve(true);
    if (_mermaidLoading) return _mermaidLoading;
    _mermaidLoading = _loadScriptLocal(MERMAID_JS_PATH, function () { return !!window.mermaid; })
      .then(function () {
        if (window.mermaid && window.mermaid.initialize) {
          window.mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'loose',
            theme: 'base',
            themeVariables: {
              darkMode: true,
              background: '#0C1F1A',
              primaryColor: '#0C1F1A',
              primaryTextColor: '#F4F7F5',
              primaryBorderColor: '#E5C168',
              lineColor: '#34D399',
              secondaryColor: '#091815',
              secondaryTextColor: '#F4F7F5',
              secondaryBorderColor: '#E5C168',
              tertiaryColor: '#122A23',
              tertiaryTextColor: '#F4F7F5',
              tertiaryBorderColor: '#E5C168',
              clusterBkg: '#071411',
              clusterBorder: '#E5C168',
              edgeLabelBackground: '#0C1F1A',
              nodeBorder: '#E5C168',
              mainBkg: '#0C1F1A',
              textColor: '#F4F7F5',
              fontFamily: "'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'DejaVu Sans', system-ui, sans-serif"
            },
            flowchart: { htmlLabels: true, nodeSpacing: 36, rankSpacing: 44, padding: 14, useMaxWidth: true }
          });
        }
        return !!window.mermaid;
      })
      .catch(function () { _mermaidLoading = null; return false; });
    return _mermaidLoading;
  }

  function _escapeFb(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function _renderMermaidFallback(node, code) {
    node.innerHTML = '<div class="jmt-mermaid-fb" dir="ltr"><small>مخطط مفاهيمي (عرض نصي بديل)</small><pre>' + _escapeFb(code) + '</pre></div>';
    node.dataset.rendered = 'fb';
  }

  function renderMermaid(el) {
    if (!el || typeof el.querySelectorAll !== 'function') return Promise.resolve(0);
    var nodes = el.querySelectorAll('.jmt-mermaid, pre.mermaid');
    if (!nodes || !nodes.length) return Promise.resolve(0);
    return ensureMermaid().then(function (ok) {
      var list = Array.prototype.slice.call(nodes);
      if (!ok || !window.mermaid) {
        list.forEach(function (node) {
          if (node.dataset.rendered) return;
          var raw = (node.dataset.mmdSrc || node.textContent || '').trim();
          if (raw) _renderMermaidFallback(node, raw);
        });
        return 0;
      }
      var jobs = list.map(function (node, idx) {
        if (node.dataset.rendered === '1') return Promise.resolve(false);
        var code = (node.dataset.mmdSrc || node.textContent || '').trim();
        if (!code) return Promise.resolve(false);
        node.dataset.mmdSrc = code;
        try {
          var id = 'jmt-mmd-' + Date.now() + '-' + idx + '-' + Math.floor(Math.random() * 1000);
          return Promise.resolve(window.mermaid.render(id, code)).then(function (res) {
            if (res && res.svg) {
              node.innerHTML = res.svg;
              node.dataset.rendered = '1';
              return true;
            }
            _renderMermaidFallback(node, code);
            return false;
          }).catch(function () {
            _renderMermaidFallback(node, code);
            return false;
          });
        } catch (e) {
          _renderMermaidFallback(node, code);
          return Promise.resolve(false);
        }
      });
      return Promise.all(jobs).then(function (arr) {
        return arr.filter(Boolean).length;
      });
    });
  }

  function renderMath(el) {
    if (!el) return Promise.resolve(false);
    if (!hasMath(el.textContent || '')) return Promise.resolve(false);
    return ensureKatex().then(function (ok) {
      if (!ok || !window.renderMathInElement) return false;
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
        return true;
      } catch (e) {
        return false;
      }
    });
  }

  function renderAll(el) {
    if (!el) return Promise.resolve({ math: false, mermaid: 0 });
    return Promise.all([renderMath(el), renderMermaid(el)]).then(function (res) {
      return { math: res[0], mermaid: res[1] };
    });
  }

  return {
    KATEX_CSS_PATH: KATEX_CSS_PATH,
    KATEX_JS_PATH: KATEX_JS_PATH,
    KATEX_AUTO_PATH: KATEX_AUTO_PATH,
    MERMAID_JS_PATH: MERMAID_JS_PATH,
    hasMath: hasMath,
    sanitizeLatexJsonText: sanitizeLatexJsonText,
    repairLatexString: repairLatexString,
    wrapMathHtml: wrapMathHtml,
    stripLatexForSpeech: stripLatexForSpeech,
    ensureKatex: ensureKatex,
    ensureMermaid: ensureMermaid,
    renderMermaidIn: renderMermaid,
    renderIn: renderAll,
    renderMath: renderMath,
    renderMermaid: renderMermaid,
    renderAll: renderAll
  };
})();

var RichRender = {
  renderMath: MathRender.renderMath,
  renderMermaid: MathRender.renderMermaid,
  renderAll: MathRender.renderAll
};

if (typeof window !== 'undefined') {
  window.MathRender = MathRender;
  window.RichRender = RichRender;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MathRender: MathRender, RichRender: RichRender };
}
