/* ============================================================================
   لوحة إدارة مزوّدي الذكاء الاصطناعي (Groq, Cerebras, Gemini, OpenRouter)
   مع زر لصق سريع، إظهار/إخفاء، واختبار مباشر لمفتاح Gemini
============================================================================ */
function cAi() {
  var box = $('jt-b') || $('view');
  var now = Date.now();
  if (LLM_US.d !== _llmDay()) LLM_US = { d: _llmDay(), n: {}, t: {} };

  box.innerHTML =
    Object.keys(LLM_PROVIDERS).map(function (p) {
      var k = LLM_PROVIDERS[p].key();
      var ico = typeof uiIcon === 'function' ? uiIcon(p === 'gemini' ? 'key' : 'ai', 16) : '';
      return '<div class="card">' +
        '<div class="hd" style="margin-bottom:6px"><b style="display:flex;align-items:center;gap:6px">' + ico + LLM_NAMES[p] + '</b>' +
          '<span class="chip ' + (k ? 'ok' : 'warn') + '">' + (k ? 'مفعّل' : 'بدون مفتاح') + '</span></div>' +
        (p === 'groq'
          ? '<small style="display:block;margin-bottom:8px">' + (k ? 'محفوظ — ينتهي بـ ••••' + esc(k.slice(-4)) : 'لم يُضف مفتاح Groq بعد') + '</small>' +
            '<button type="button" class="btn g sm" onclick="JMT_SET_TAB=\'ai\';go(\'set\')">إدارة مفتاح Groq من حسابي</button>'
          : '<small style="display:block">' + (k ? 'محفوظ محلياً — ينتهي بـ ••••' + esc(k.slice(-4)) : 'لم يُضف مفتاح بعد') + '</small>' +
            '<div class="row" style="margin:8px 0;gap:6px;align-items:center">' +
              '<input class="in" type="password" dir="ltr" autocomplete="off" spellcheck="false" id="ak-' + p + '" placeholder="' + (k ? 'الصق مفتاحاً جديداً للاستبدال' : (p === 'gemini' ? 'AIza... أو مفتاح Gemini' : 'الصق المفتاح هنا')) + '" style="flex:1;min-width:0">' +
              '<button type="button" class="btn g sm" style="flex:none" onclick="akPaste(\'' + p + '\')">لصق</button>' +
              '<button type="button" class="btn g sm" style="flex:none" id="ak-eye-' + p + '" onclick="akToggleReveal(\'' + p + '\')">إظهار</button>' +
            '</div>' +
            (p === 'gemini' ? '<div id="ak-st-gemini" style="font-size:12px;min-height:16px;margin-bottom:6px;color:var(--b)"></div>' : '') +
            '<div class="row-wrap" style="align-items:center;margin-bottom:4px">' +
              '<button type="button" class="btn sm" onclick="akSave(\'' + p + '\')">حفظ</button>' +
              (p === 'gemini' ? '<button type="button" class="btn g sm" onclick="akTestGemini()">اختبار Gemini</button>' : '') +
              (k ? '<button type="button" class="btn d sm" onclick="akClear(\'' + p + '\')">حذف</button>' : '') +
              '<small style="margin-inline-start:auto">' + LLM_HINTS[p] + '</small>' +
            '</div>') +
        (k ? LLM_PROVIDERS[p].models().map(function (m) {
          var id = p + '|' + m, c = (LLM_CD[id] || 0) > now;
          return '<div class="m" style="margin-top:5px;direction:ltr;text-align:left">' + esc(m) + ' · ' + (LLM_US.n[id] || 0) + ' req · ' + (LLM_US.t[id] || 0) + ' tok · ' + (c ? 'انتظار ' + Math.ceil((LLM_CD[id] - now) / 6e4) + 'm' : 'جاهز') + '</div>';
        }).join('') : '') + '</div>';
    }).join('') +
    '<div class="row" style="margin-bottom:8px">' +
      '<button type="button" class="btn" onclick="akTest()">اختبار الاتصال</button>' +
      '<button type="button" class="btn g" onclick="CD_reset()">إعادة تفعيل النماذج</button>' +
    '</div>' +
    '<small>عند نفاد حصة نموذج ينتقل التطبيق تلقائياً للمزوّد التالي. تُحفظ جميع المفاتيح محلياً على جهازك فقط.</small>';
}

function akPaste(p) {
  if (typeof jmtPasteToInput === 'function') return jmtPasteToInput('ak-' + p);
  var el = $('ak-' + p);
  if (!el) return;
  if (navigator.clipboard && navigator.clipboard.readText) {
    navigator.clipboard.readText().then(function (txt) {
      var v = String(txt || '').trim();
      if (!v) { toast('الحافظة فارغة'); return; }
      el.value = v;
      toast('تم اللصق — اضغط حفظ ✓');
    }).catch(function () {
      el.focus();
      toast('اضغط مطوّلاً داخل الحقل واختر لصق');
    });
  } else {
    el.focus();
    toast('اضغط مطوّلاً داخل الحقل واختر لصق');
  }
}

function akToggleReveal(p) {
  if (typeof jmtToggleReveal === 'function') return jmtToggleReveal('ak-' + p, 'ak-eye-' + p);
  var el = $('ak-' + p), btn = $('ak-eye-' + p);
  if (!el) return;
  var show = el.type === 'password';
  el.type = show ? 'text' : 'password';
  if (btn) btn.textContent = show ? 'إخفاء' : 'إظهار';
}

function akTestGemini() {
  var typed = ($('ak-gemini') && $('ak-gemini').value || '').trim();
  var key = typed || (localStorage.getItem('JMT_K_gemini') || '').trim();
  if (typeof _verifyGeminiKey === 'function') return _verifyGeminiKey(key, $('ak-st-gemini'));
  if (!key) { toast('الصق مفتاح Gemini أولاً'); return; }
  toast('جارٍ اختبار مفتاح Gemini…');
}

function akSave(p) {
  var v = ($('ak-' + p).value || '').trim();
  if (!v) { toast('أدخل مفتاحاً جديداً أو استخدم زر حذف'); return; }
  localStorage.setItem('JMT_K_' + p, v);
  resetLlmCooldowns();
  toast('تم الحفظ ✓');
  cAi();
}

function akClear(p) {
  localStorage.removeItem('JMT_K_' + p);
  resetLlmCooldowns();
  toast('تم حذف المفتاح');
  cAi();
}

function CD_reset() {
  resetLlmCooldowns();
  cAi();
  toast('أُعيد تفعيل النماذج');
}

function akTest() {
  toast('جارٍ الاختبار…');
  callGroqMessages([{ role: 'user', content: 'قل كلمة واحدة: جاهز' }], 0, 20).then(function () {
    var l = window.JMT_LAST || {};
    toast('متصل: ' + l.m + ' · ' + l.ms + 'ms');
    cAi();
  }).catch(function (e) { toast('تعذّر: ' + e.message, 5000); });
}
