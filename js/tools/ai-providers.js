/* ============================================================================
   لوحة إدارة مزوّدي الذكاء الاصطناعي (Groq, Cerebras, Gemini, OpenRouter)
============================================================================ */
function cAi() {
  var box = $('jt-b') || $('view');
  var now = Date.now();
  if (LLM_US.d !== _llmDay()) LLM_US = { d: _llmDay(), n: {}, t: {} };

  box.innerHTML =
    Object.keys(LLM_PROVIDERS).map(function (p) {
      var k = LLM_PROVIDERS[p].key();
      return '<div class="card"><b>' + LLM_NAMES[p] + '</b> <span class="chip ' + (k ? 'ok' : '') + '">' + (k ? 'مفعّل' : 'بدون مفتاح') + '</span>' +
        (p === 'groq'
          ? '<small style="display:block;margin-top:4px">يُضبط المفتاح من تبويب الإعدادات</small>'
          : '<small style="display:block;margin-top:4px">' + (k ? 'محفوظ — ينتهي بـ ••••' + esc(k.slice(-4)) : 'لم يُضف مفتاح بعد') + '</small>' +
            '<input class="in" type="password" autocomplete="off" id="ak-' + p + '" placeholder="' + (k ? 'اتركه فارغاً للإبقاء على المفتاح الحالي' : 'الصق المفتاح هنا') + '" style="margin:8px 0">' +
            '<div class="hd" style="margin-bottom:4px"><button type="button" class="btn g sm" onclick="akSave(\'' + p + '\')">حفظ</button>' +
            (k ? '<button type="button" class="btn d sm" onclick="akClear(\'' + p + '\')">حذف</button>' : '') +
            '<small>' + LLM_HINTS[p] + '</small></div>') +
        (k ? LLM_PROVIDERS[p].models().map(function (m) {
          var id = p + '|' + m, c = (LLM_CD[id] || 0) > now;
          return '<div class="m" style="margin-top:5px;direction:ltr;text-align:left">' + esc(m) + ' · ' + (LLM_US.n[id] || 0) + ' req · ' + (LLM_US.t[id] || 0) + ' tok · ' + (c ? '⏳ ' + Math.ceil((LLM_CD[id] - now) / 6e4) + 'm' : '✓') + '</div>';
        }).join('') : '') + '</div>';
    }).join('') +
    '<div class="row" style="margin-bottom:8px">' +
      '<button type="button" class="btn" onclick="akTest()">اختبار الاتصال</button>' +
      '<button type="button" class="btn g" onclick="CD_reset()">إعادة تفعيل النماذج</button>' +
    '</div>' +
    '<small>عند نفاد حصة نموذج ينتقل التطبيق تلقائياً للمزوّد التالي.</small>';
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
  toast('⏳ جاري الاختبار…');
  callGroqMessages([{ role: 'user', content: 'قل كلمة واحدة: جاهز' }], 0, 20).then(function () {
    var l = window.JMT_LAST || {};
    toast('✅ ' + l.m + ' · ' + l.ms + 'ms');
    cAi();
  }).catch(function (e) { toast('❌ ' + e.message, 5000); });
}
