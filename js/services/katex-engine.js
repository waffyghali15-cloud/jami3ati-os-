/* ============================================================================
   محرك المعادلات والمخططات الأكاديمي (KaTeX + mhchem + Mermaid.js) — v79
============================================================================ */
var MathRender = (function () {
  var _loading = null;
  var _mermaidLoading = null;
  var MATH_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\\ce\{[^}]+\}|\$(?!\s)[^$\n]{1,420}(?<!\s)\$)/;

  var LATEX_CMD_LIST = 'text|textbf|textit|textrm|mathrm|mathbf|mathit|mathcal|mathbb|ce|pu|frac|dfrac|tfrac|cfrac|sqrt|cbrt|left|right|rightarrow|leftarrow|leftrightarrow|longrightarrow|longleftarrow|rightleftharpoons|leftrightharpoons|Rightarrow|Leftarrow|Leftrightarrow|implies|iff|times|div|pm|mp|cdot|circ|deg|degree|leq|geq|le|ge|neq|ne|approx|equiv|sim|propto|infty|partial|nabla|sum|prod|int|iint|iiint|oint|lim|log|ln|exp|sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|varpi|rho|varrho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Alpha|Beta|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega|overline|underline|bar|hat|vec|tilde|dot|ddot|begin|end|quad|qquad|in|notin|subset|subseteq|supset|supseteq|cup|cap|setminus|emptyset|forall|exists|neg|land|lor|perp|parallel|angle|triangle|therefore|because|xrightarrow|xleftarrow';
  var LATEX_CMD_RE = new RegExp('\\\\(?=' + LATEX_CMD_LIST + '(?![A-Za-z]))', 'g');

  function hasMath(text) {
    return MATH_RE.test(String(text || ''));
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
        /* إذا كان escape مزدوجاً أو علامة اقتباس أو unicode صحيح نُبقيه */
        if (nx === '\\') {
          out += '\\\\';
          i += 2;
          continue;
        }
        if (nx === '"' || nx === '/') {
          out += ch + nx;
          i += 2;
          continue;
        }
        if (nx === 'u' && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) {
          out += s.slice(i, i + 6);
          i += 6;
          continue;
        }
        var rest = s.slice(i + 1, i + 26);
        /* إذا كانت البداية أمر LaTeX معروفاً مثل \text أو \frac أو \rightarrow أو \beta نضاعف الشرطة */
        if (new RegExp('^(?:' + LATEX_CMD_LIST + ')(?![A-Za-z])').test(rest)) {
          out += '\\\\' + nx;
          i += 2;
          continue;
        }
        /* الحفاظ على أسطر JSON الحقيقية \n و \r و \t إن لم تتبعها أوامر LaTeX */
        if (nx === 'n' || nx === 'r' || nx === 't') {
          out += ch + nx;
          i += 2;
          continue;
        }
        if (nx === 'b' || nx === 'f') {
          /* في JSON لا نريد \b أو \f لتدمير أوامر LaTeX مثل \bar أو \frac */
          out += '\\\\' + nx;
          i += 2;
          continue;
        }
        /* شرطة مائلة يتيمة أو رمز LaTeX مثل \{ \} \_ \% \, \; \! */
        if (nx === '{' || nx === '}' || nx === '_' || nx === '%' || nx === ',' || nx === ';' || nx === '!' || nx === ' ' || nx === '(' || nx === ')' || nx === '[' || nx === ']') {
          out += '\\\\' + nx;
          i += 2;
          continue;
        }
        out += '\\\\' + nx;
        i += 2;
        continue;
      }
      if (ch === '\n') { out += '\\n'; i++; continue; }
      if (ch === '\r') { out += '\\r'; i++; continue; }
      if (ch === '\t') { out += '\\t'; i++; continue; }
      out += ch;
      i++;
    }
    return out;
  }

  /* إصلاح السلاسل المكسورة بعد JSON.parse (مثل \t + ext{ أو text{Cu}_3...\ أو \ce بدون $) */
  function repairLatexString(str) {
    var s = String(str == null ? '' : str);
    if (!s) return '';

    /* 1) استعادة محارف التحكم التالفة الناتجة عن JSON.parse */
    s = s
      .replace(/\t(?=(?:ext|extbf|extit|extrm|imes|heta|au|an|riangle|frac|herefore)(?![A-Za-z]))/g, '\\t')
      .replace(/\f(?=(?:rac|orall|lat)(?![A-Za-z]))/g, '\\f')
      .replace(/\x08(?=(?:eta|ar|egin|f|oldsymbol|inom|ullet|ackslash)(?![A-Za-z]))/g, '\\b')
      .replace(/\r(?=(?:ight|ho|angle|ceil|floor|m)(?![A-Za-z]))/g, '\\r')
      .replace(/\n(?=(?:eq|e(?![A-Za-z])|abla|ot|otin|u(?![A-Za-z])|eg)(?![A-Za-z]))/g, '\\n');

    /* 2) إزالة الشرطة المائلة المزدوجة الموروثة قبل أوامر LaTeX خارج بيئة مصفوفة */
    s = s.replace(/\\\\(?=(?:text|ce|frac|dfrac|sqrt|left|right|rightarrow|leftrightarrow|rightleftharpoons|times|div|pm|leq|geq|neq|approx|Delta|alpha|beta|gamma|theta|pi|mu|lambda|mathrm|mathbf)\b)/g, '\\');

    /* 3) إصلاح أوامر LaTeX التي سقطت منها الشرطة المائلة في البداية مثل text{Cu}_3 أو frac{a}{b} أو ce{H2O} */
    s = s.replace(/(^|[\s($,;:[\]،؛=+\-×÷])((?:text|textbf|textit|textrm|mathrm|mathbf|ce|pu|frac|dfrac|sqrt)\{)/g, function (_, pre, cmd) {
      return pre + '\\' + cmd;
    });
    /* معالجة حالات داخل الأقواس مثل (\text{CO}_3) التي قد تأتي (text{CO}_3) */
    s = s.replace(/([(\[{^_])((?:text|mathrm|mathbf|ce|frac|sqrt)\{)/g, function (_, pre, cmd) {
      return pre + '\\' + cmd;
    });

    /* 4) إزالة شرطة مائلة يتيمة في نهاية صيغة أو قبل مسافة/علامة ترقيم/نهاية سطر */
    s = s.replace(/([}\])0-9A-Za-z])\\(?=\s|$|[.,،؛:؟!])/g, '$1');
    s = s.replace(/(^|\s)\\(?=\s|$)/g, '$1');

    /* 5) تغليف الصيغ الكيميائية/الرياضية العارية بـ $...$ إن لم تكن داخل محددات بالفعل */
    var protectedSegs = [];
    var tmp = s.replace(/(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]{1,420}(?<!\s)\$)/g, function (m) {
      var id = protectedSegs.length;
      protectedSegs.push(m);
      return '\u0000KM' + id + '\u0000';
    });

    /* التقاط تعابير كيميائية/رياضية تحتوي \text{...} أو \ce{...} أو \frac{...}{...} أو \sqrt{...} متبوعة بمعاملات سفلية/أقواس */
    tmp = tmp.replace(/(\\(?:ce|pu|text|mathrm|mathbf|frac|sqrt)\{[^}\n]*\}(?:[_\^](?:\{[^}\n]*\}|[0-9A-Za-z+-]+)|\(\\(?:text|mathrm|ce)\{[^}\n]*\}(?:[_\^](?:\{[^}\n]*\}|[0-9A-Za-z+-]+))*\)|\([^()\n]{1,40}\)|[0-9A-Za-z+\-×÷=→⇌←\s\\{}^_])*(?=[\s.,،؛:؟!)\]]|$))/g, function (m) {
      var trimmed = m.trim();
      if (!trimmed || trimmed.indexOf('\u0000KM') > -1) return m;
      /* قص الكلمات العربية اللاحقة إن دخلت بالخطأ */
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
    /* إزالة تكرار محددات فارغة أو $$$ */
    s = s.replace(/\$\$\s*\$\$/g, '$$').replace(/(?<!\$)\$\s*\$(?!\$)/g, '');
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
    sanitizeLatexJsonText: sanitizeLatexJsonText,
    repairLatexString: repairLatexString,
    wrapMathHtml: wrapMathHtml,
    stripLatexForSpeech: stripLatexForSpeech,
    ensureKatex: ensureKatex,
    ensureMermaid: ensureMermaid,
    renderMermaidIn: renderMermaidIn,
    renderIn: renderIn
  };
})();
if (typeof window !== 'undefined') window.MathRender = MathRender;
