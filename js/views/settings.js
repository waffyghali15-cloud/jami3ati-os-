/* ============================================================================
   تبويب الإعدادات والحساب الموحّد (مفاتيح، صوت، ألوان، مزامنة، مسح شامل، خروج)
============================================================================ */
var JMT_BGS = [['', 'الافتراضية'], ['aurora', 'أورورا'], ['sunset', 'غروب'], ['forest', 'غابة'], ['mono', 'رمادي']];

function jmtGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
function jmtSet(k, v) {
  try {
    if (!v) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
    return true;
  } catch (e) { toast('تعذّر الحفظ في هذا المتصفح'); return false; }
}

var JMT_SET_TAB = 'general';

function vSettings() {
  setTopbar(
    'حسابي والإعدادات',
    (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml("go('home')", 'المعلّم') : '<button type="button" class="jmt-back-btn" onclick="go(\'home\')">المعلّم</button>'),
    ''
  );

  var u = STATE.user, d = getData();
  var theme = document.documentElement.getAttribute('data-theme');
  var key = jmtGet(JMT_KEYS.groqKey);
  var model = jmtGet(JMT_KEYS.groqModel) || APP_CONFIG.GROQ_MODEL;
  var bg = jmtGet(JMT_KEYS.bg);
  var voice = jmtGet(JMT_KEYS.voiceReply) === '1';
  var sbOn = !!(jmtGet(JMT_KEYS.sbUrl) && jmtGet(JMT_KEYS.sbKey));

  var seg =
    '<div class="seg">' +
      '<button type="button" class="' + (JMT_SET_TAB === 'general' ? 'on' : '') + '" onclick="JMT_SET_TAB=\'general\';vSettings()">عام والحساب</button>' +
      '<button type="button" class="' + (JMT_SET_TAB === 'ai' ? 'on' : '') + '" onclick="JMT_SET_TAB=\'ai\';vSettings()">الذكاء والصوت</button>' +
      '<button type="button" class="' + (JMT_SET_TAB === 'adv' ? 'on' : '') + '" onclick="JMT_SET_TAB=\'adv\';vSettings()">متقدّم</button>' +
    '</div>';

  var setIco = function (k, sz) { return typeof renderOsIcon === 'function' ? renderOsIcon(k, { size: sz || 24 }) : ''; };
  var body = '';
  if (JMT_SET_TAB === 'ai') {
    var gemKey = jmtGet('JMT_K_gemini');
    body =
      '<div class="card" id="jm-gem-card">' +
        '<div class="hd" style="margin-bottom:8px"><b style="display:flex;align-items:center;gap:8px">' + setIco('set-api-key', 26) + 'مفتاح Gemini (المحادثة والأصوات)</b>' +
          '<span class="chip ' + (gemKey ? 'ok' : 'warn') + '">' + (gemKey ? 'مفعّل' : 'بدون مفتاح') + '</span></div>' +
        '<small>' + (gemKey ? 'المفتاح محفوظ محلياً على جهازك — ينتهي بـ ••••' + esc(gemKey.slice(-4)) : 'الصق مفتاح Google AI Studio لتفعيل أصوات Gemini الحديثة والنموذج الذكي (يُحفظ محلياً فقط).') + '</small>' +
        '<div class="row" style="margin:9px 0 8px;gap:6px;align-items:center">' +
          '<input id="jm-gem-key" class="in" type="password" dir="ltr" autocomplete="off" spellcheck="false" placeholder="' + (gemKey ? 'الصق مفتاحاً جديداً للاستبدال' : 'AIza... أو مفتاح Gemini') + '" style="flex:1;min-width:0">' +
          '<button type="button" class="btn g sm" style="flex:none" onclick="jmtPasteToInput(\'jm-gem-key\')">' + uiIcon('copy', 14) + 'لصق</button>' +
          '<button type="button" class="btn g sm" style="flex:none" id="jm-gem-eye" onclick="jmtToggleReveal(\'jm-gem-key\',\'jm-gem-eye\')">إظهار</button>' +
        '</div>' +
        '<div id="jm-gem-st" style="font-size:12px;min-height:18px;margin-bottom:8px;color:var(--b)"></div>' +
        '<div class="row" style="margin-bottom:8px">' +
          '<button type="button" class="btn g" onclick="jmtTestGemini()">اختبار Gemini</button>' +
          '<button type="button" class="btn" onclick="jmtSaveGemini()">' + uiIcon('check', 15) + 'حفظ المفتاح</button>' +
        '</div>' +
        '<div class="hd" style="margin-bottom:0">' +
          '<small>المجاني من: aistudio.google.com/apikey</small>' +
          (gemKey ? '<button type="button" class="btn d sm" onclick="jmtClearGemini()">' + uiIcon('trash', 14) + 'حذف</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="hd" style="margin-bottom:8px"><b style="display:flex;align-items:center;gap:8px">' + setIco('nav-assistant', 24) + 'الذكاء الاصطناعي (Groq)</b>' +
          '<span class="chip ' + (key ? 'ok' : 'warn') + '">' + (key ? 'مفعّل' : 'بدون مفتاح') + '</span></div>' +
        '<small>' + (key ? 'المفتاح محفوظ محلياً — ينتهي بـ ••••' + esc(key.slice(-4)) : 'لم يُحفظ مفتاح بعد (يُحفظ محلياً فقط)') + '</small>' +
        '<div class="row" style="margin:8px 0;gap:6px;align-items:center">' +
          '<input id="jm-key" class="in" type="password" dir="ltr" autocomplete="off" spellcheck="false" placeholder="' + (key ? 'الصق مفتاحاً جديداً للاستبدال' : 'gsk_...') + '" style="flex:1;min-width:0">' +
          '<button type="button" class="btn g sm" style="flex:none" onclick="jmtPasteToInput(\'jm-key\')">' + uiIcon('copy', 14) + 'لصق</button>' +
          '<button type="button" class="btn g sm" style="flex:none" id="jm-groq-eye" onclick="jmtToggleReveal(\'jm-key\',\'jm-groq-eye\')">إظهار</button>' +
        '</div>' +
        '<input id="jm-model" class="in" type="text" dir="ltr" value="' + esc(model) + '" style="margin-bottom:8px">' +
        '<div id="jm-gst" style="font-size:12px;min-height:18px;margin-bottom:8px;color:var(--b)"></div>' +
        '<div class="row" style="margin-bottom:10px">' +
          '<button type="button" class="btn g" onclick="jmtTestGroq()">اختبار</button>' +
          '<button type="button" class="btn" onclick="jmtSaveGroq()">حفظ</button>' +
        '</div>' +
        '<div class="set" style="margin-bottom:10px"><span class="grow">بوابة السيرفر (ai-gateway)<small>تعمل بدون VPN عند نشر الدالة على Supabase</small></span>' +
          '<label class="switch"><input type="checkbox" ' + (jmtGet('JMT_USE_GATEWAY') === '1' ? 'checked' : '') + ' onchange="jmtSet(\'JMT_USE_GATEWAY\',this.checked?\'1\':\'\');toast(this.checked?\'تم تفعيل البوابة السحابية\':\'تم الإيقاف\')"><span class="sw"></span></label></div>' +
        '<div class="row">' +
          '<button type="button" class="btn g sm" onclick="openTool(\'ai\')">كل مزوّدي الذكاء</button>' +
          (key ? '<button type="button" class="btn d sm" onclick="jmtClearGroq()">حذف المفتاح</button>' : '') +
        '</div>' +
      '</div>' +
      renderVoiceSettingsCard(voice);
  } else if (JMT_SET_TAB === 'adv') {
    body =
      '<div class="card">' +
        '<div class="hd" style="margin-bottom:6px"><b style="display:flex;align-items:center;gap:8px">' + setIco('set-sync', 26) + 'Supabase</b><span class="chip ' + (sbOn ? 'info' : 'ok') + '">' + (sbOn ? 'مخصّص' : 'الافتراضي') + '</span></div>' +
        '<input id="jm-sbu" class="in" type="text" dir="ltr" placeholder="https://xxxx.supabase.co" value="' + esc(jmtGet(JMT_KEYS.sbUrl)) + '" style="margin:8px 0">' +
        '<input id="jm-sbk" class="in" type="password" dir="ltr" autocomplete="off" placeholder="' + (sbOn ? 'اتركه فارغاً للإبقاء على المفتاح' : 'anon / publishable key') + '" style="margin-bottom:10px">' +
        '<div class="row">' +
          '<button type="button" class="btn" onclick="jmtSaveSb()">حفظ وإعادة تحميل</button>' +
          (sbOn ? '<button type="button" class="btn d" onclick="jmtResetSb()">الافتراضي</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<b style="display:block;margin-bottom:10px">الصيانة وإعادة الضبط</b>' +
        '<button type="button" class="btn g" style="margin-bottom:8px" onclick="jmtRefreshApp()">تحديث التطبيق وتفريغ الكاش</button>' +
        '<button type="button" class="btn d" onclick="jmtReset()">مسح المفاتيح والإعدادات المحلية</button>' +
      '</div>';
  } else {
    body =
      '<div class="ui-portal-banner light profile-banner">' +
        '<img src="./assets/art/portal-profile.jpg" alt="" decoding="async" onerror="this.style.display=\'none\'">' +
        '<div class="ui-portal-scrim">' +
          '<div class="ui-profile-top">' +
            (typeof renderOsIcon === 'function' ? renderOsIcon('avatar-student', { size: 54, eager: true }) : uiAvatar(u.name, 54)) +
            '<div class="grow">' +
              '<span class="ui-portal-eyebrow">' + (u.localOnly ? 'حساب محلي' : 'حساب سحابي') + '</span>' +
              '<h1>' + esc(u.name) + '</h1>' +
              '<small style="display:block;color:var(--ink-2)">' + esc(u.email) + '</small>' +
            '</div>' +
          '</div>' +
          '<div class="ui-portal-acts">' +
            (!u.localOnly ? '<button type="button" class="btn sm" onclick="jmtManualSync()">' + uiIcon('cloud', 15) + 'مزامنة الآن</button>' : '<span class="chip warn"><i class="sdot"></i>محفوظ على الجهاز</span>') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="kpi-strip" style="margin-bottom:12px">' +
        '<div><b>' + d.lectures.length + '</b>محاضرة</div>' +
        '<div><b>' + d.chats.length + '</b>محادثة</div>' +
        '<div><b>' + d.myQuestions.length + '</b>سؤال</div>' +
      '</div>' +
      (function () {
        if (typeof TeacherBrain === 'undefined' || !TeacherBrain.getBriefing) return '';
        var allS = (typeof jmtAllSubjects === 'function') ? jmtAllSubjects() : [];
        var br = TeacherBrain.getBriefing(d, allS);
        var ovs = (br && br.overviews) || [];
        var totalUnits = 0, totalDone = 0, totalWeak = 0, rSum = 0, rCnt = 0;
        ovs.forEach(function (o) {
          totalUnits += o.totalUnits || 0;
          totalDone += o.completedCount || 0;
          totalWeak += o.pendingWeakCount || 0;
          if (o.avgRetentionPct != null) { rSum += o.avgRetentionPct; rCnt++; }
        });
        var avgR = rCnt ? Math.round(rSum / rCnt) : null;
        var rowsHtml = ovs.length ? ('<div class="ts-mc-rows">' + ovs.map(function (o) {
          var pct = o.totalUnits ? Math.round((o.completedCount / o.totalUnits) * 100) : 0;
          var enc = (typeof ea === 'function') ? ea(o.subject) : encodeURIComponent(o.subject);
          var rTag = o.avgRetentionPct != null ? (' · تذكّر ' + o.avgRetentionPct + '%') : '';
          return '<button type="button" class="ts-mc-row" onclick="go(\'home\');if(typeof tsEnterSubject===\'function\')tsEnterSubject(\'' + enc + '\')">' +
            '<div class="ts-mc-row-top"><b>' + esc(o.subject) + '</b><small>' + o.completedCount + '/' + o.totalUnits + esc(rTag) + '</small></div>' +
            '<div class="ts-mc-bar"><i style="width:' + pct + '%"></i></div>' +
          '</button>';
        }).join('') + '</div>') : '<small>أضف محاضرات من «موادي» لبدء قياس الإتقان الحقيقي.</small>';
        return '<div class="card ts-mastery-card">' +
          '<div class="ts-mc-head"><b style="display:flex;align-items:center;gap:8px">' + setIco('stat-target', 24) + 'خريطة الإتقان الحقيقية</b><span class="chip ok">FSRS-5</span></div>' +
          '<div class="ts-mc-kpis">' +
            '<div><b dir="ltr">' + totalDone + ' / ' + totalUnits + '</b><small>وحدة مُتقنة</small></div>' +
            '<div><b>' + totalWeak + '</b><small>نقاط مراجعة</small></div>' +
            '<div><b dir="ltr">' + (avgR != null ? (avgR + '%') : '—') + '</b><small>معدّل التذكّر</small></div>' +
          '</div>' +
          rowsHtml +
        '</div>';
      })() +
      '<div class="card">' +
        '<b style="display:flex;align-items:center;gap:8px;margin-bottom:10px">' + setIco('set-theme', 26) + 'المظهر والأجواء</b>' +
        '<div class="set" style="margin-bottom:12px"><span class="grow">الوضع الداكن<small>الزمرد الملكي والذهب الهادئ</small></span>' +
          '<label class="switch"><input type="checkbox" ' + (theme === 'dark' ? 'checked' : '') + ' onchange="toggleTheme()"><span class="sw"></span></label></div>' +
        '<small style="display:block;margin-bottom:8px">سمة الألوان والرصيف العائم</small>' +
        '<div class="row-wrap">' + JMT_BGS.map(function (b) {
          return '<button type="button" class="pill ' + (bg === b[0] ? 'on' : '') + '" onclick="jmtBg(\'' + b[0] + '\')">' + b[1] + '</button>';
        }).join('') + '</div>' +
      '</div>' +
      '<div class="card">' +
        '<b style="display:flex;align-items:center;gap:8px;margin-bottom:4px">' + setIco('tool-backup', 26) + 'النسخ الاحتياطي والاستعادة</b>' +
        '<small style="display:block;margin-bottom:10px">احفظ كل محاضراتك وبطاقاتك وأخطائك وملفات PDF في ملف واحد دون إنترنت.</small>' +
        '<button type="button" class="btn" style="margin-bottom:8px" onclick="exportFullBackupZip()">' + uiIcon('download', 16) + 'تصدير نسخة كاملة مع PDF (ZIP)</button>' +
        '<div class="row">' +
          '<button type="button" class="btn g sm" onclick="exportBackupJson()">بيانات فقط (JSON)</button>' +
          '<button type="button" class="btn g sm" onclick="openRestorePicker()">' + uiIcon('upload', 15) + 'استعادة نسخة</button>' +
        '</div>' +
      '</div>' +
      '<div class="ui-row-group">' +
        '<button type="button" class="ui-row" onclick="jmtRefreshApp()"><span class="tile-ic">' + setIco('set-sync', 24) + '</span><span class="grow"><b>تحديث التطبيق</b><small>تفريغ الكاش وجلب آخر نسخة</small></span>' + uiChevronSvg() + '</button>' +
        '<button type="button" class="ui-row" onclick="requestAppExit()"><span class="tile-ic bronze">' + uiIcon('power', 18) + '</span><span class="grow"><b>إغلاق التطبيق</b><small>الخروج الآمن من الجلسة الحالية</small></span>' + uiChevronSvg() + '</button>' +
        '<button type="button" class="ui-row" onclick="logout()"><span class="tile-ic" style="background:var(--bad-soft);color:var(--bad)">' + uiIcon('logout', 18) + '</span><span class="grow"><b style="color:var(--bad)">تسجيل الخروج</b><small>العودة إلى شاشة الدخول</small></span>' + uiChevronSvg() + '</button>' +
      '</div>';
  }

  $('view').innerHTML = seg + body;
}

function jmtPasteToInput(inputId) {
  var el = $(inputId);
  if (!el) return;
  if (navigator.clipboard && navigator.clipboard.readText) {
    navigator.clipboard.readText().then(function (txt) {
      var v = String(txt || '').trim();
      if (!v) { toast('الحافظة فارغة — انسخ المفتاح أولاً'); return; }
      el.value = v;
      el.focus();
      toast('تم اللصق ✓ — اضغط حفظ');
    }).catch(function () {
      el.focus();
      toast('اضغط مطوّلاً داخل الحقل واختر لصق');
    });
  } else {
    el.focus();
    toast('اضغط مطوّلاً داخل الحقل واختر لصق');
  }
}

function jmtToggleReveal(inputId, btnId) {
  var el = $(inputId), btn = $(btnId);
  if (!el) return;
  var show = el.type === 'password';
  el.type = show ? 'text' : 'password';
  if (btn) btn.textContent = show ? 'إخفاء' : 'إظهار';
}

function jmtFocusGeminiKey() {
  var card = $('jm-gem-card'), el = $('jm-gem-key');
  if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (el) setTimeout(function () { el.focus(); }, 250);
}

function jmtSaveGemini() {
  var k = ($('jm-gem-key') && $('jm-gem-key').value || '').trim();
  if (!k) { toast('الصق مفتاح Gemini الجديد أولاً'); return; }
  if (!jmtSet('JMT_K_gemini', k)) return;
  resetLlmCooldowns();
  toast('تم حفظ مفتاح Gemini محلياً ✓');
  vSettings();
}

function jmtClearGemini() {
  openConfirmModal({
    title: 'حذف مفتاح Gemini',
    message: 'هل تريد حذف مفتاح Gemini من هذا الجهاز؟',
    confirmText: 'حذف',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () { jmtSet('JMT_K_gemini', ''); resetLlmCooldowns(); toast('تم حذف مفتاح Gemini'); vSettings(); }
  });
}

function _verifyGeminiKey(key, stEl) {
  var st = stEl || $('jm-gem-st');
  if (!key) {
    if (st) st.textContent = 'الصق مفتاح Gemini أولاً';
    toast('الصق مفتاح Gemini أولاً');
    return;
  }
  if (st) st.textContent = 'جارٍ التحقق من مفتاح Gemini…';
  fetch('https://generativelanguage.googleapis.com/v1beta/models', {
    headers: { 'x-goog-api-key': key }
  }).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (j) {
      if (!r.ok) {
        var msg = (j.error && j.error.message) || '';
        var hint = /^AQ\./i.test(key)
          ? ' — المفتاح يبدأ بـ AQ. وقد يحتاج مفتاح Google AI Studio (AIza…)'
          : '';
        var out = 'فشل التحقق (' + r.status + ')' + (msg ? ': ' + msg.slice(0, 100) : '') + hint;
        if (st) st.textContent = out;
        return;
      }
      var count = Array.isArray(j.models) ? j.models.length : 0;
      if (st) st.textContent = 'الاتصال بـ Gemini ناجح ✓ (' + count + ' نموذج متاح)';
      toast('مفتاح Gemini يعمل بنجاح ✓');
    });
  }).catch(function () {
    if (st) st.textContent = 'تعذّر الوصول إلى Gemini — تحقق من الإنترنت أو VPN أو فعّل ai-gateway';
  });
}

function jmtTestGemini() {
  var typed = ($('jm-gem-key') && $('jm-gem-key').value || '').trim();
  var key = typed || jmtGet('JMT_K_gemini');
  _verifyGeminiKey(key, $('jm-gem-st'));
}

function jmtSaveGroq() {
  var k = ($('jm-key').value || '').trim(), m = ($('jm-model').value || '').trim();
  if (k) {
    if (!/^gsk_[A-Za-z0-9_-]{20,}$/.test(k)) { toast('المفتاح غير صالح — يجب أن يبدأ بـ gsk_'); return; }
    if (!jmtSet(JMT_KEYS.groqKey, k)) return;
  }
  if (m && !/^[\w.\/:-]{3,80}$/.test(m)) { toast('اسم النموذج غير صالح'); return; }
  jmtSet(JMT_KEYS.groqModel, (m && m !== APP_CONFIG.GROQ_MODEL) ? m : '');
  resetLlmCooldowns();
  toast('تم حفظ إعدادات الذكاء الاصطناعي ✓');
  vSettings();
}

function jmtClearGroq() {
  openConfirmModal({
    title: 'حذف مفتاح Groq',
    message: 'هل تريد حذف مفتاح Groq من هذا الجهاز؟',
    confirmText: 'حذف',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () { jmtSet(JMT_KEYS.groqKey, ''); toast('تم حذف المفتاح'); vSettings(); }
  });
}

function jmtTestGroq() {
  var typed = ($('jm-key').value || '').trim();
  var key = typed || jmtGet(JMT_KEYS.groqKey) || (APP_CONFIG.GROQ_API_KEY || '');
  var st = $('jm-gst');
  if (!key) { st.textContent = 'أدخل المفتاح أولاً'; return; }
  st.textContent = 'جارٍ الاختبار…';
  fetch('https://api.groq.com/openai/v1/models', { headers: { 'Authorization': 'Bearer ' + key } })
    .then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { st.textContent = 'فشل (' + r.status + '): ' + ((j.error && j.error.message) || ''); return; }
        var ids = (j.data || []).map(function (x) { return x.id; });
        var m = ($('jm-model').value || '').trim() || APP_CONFIG.GROQ_MODEL;
        st.textContent = 'الاتصال ناجح ✓' + (ids.indexOf(m) > -1 ? ' والنموذج متاح' : ' — النموذج «' + m + '» غير متوفر في حسابك');
      });
    })
    .catch(function () { st.textContent = 'تعذّر الوصول للشبكة'; });
}

function renderVoiceSettingsCard(voice) {
  var hasG = typeof GeminiTTS !== 'undefined';
  var cfg = hasG ? GeminiTTS.getConfig() : { engine: 'browser', model: 'gemini-3.8-flash-lite-tts', voice: 'Charon', voice2: 'Zephyr', styleKey: 'professor' };
  var st = hasG ? GeminiTTS.statusInfo() : { mode: 'browser', ready: true, label: 'صوت المتصفح' };
  var cacheN = hasG ? GeminiTTS.cacheCount() : 0;
  var voices = (hasG && typeof GEMINI_VOICES !== 'undefined') ? GEMINI_VOICES : [];
  var models = (hasG && typeof GEMINI_TTS_MODELS !== 'undefined') ? GEMINI_TTS_MODELS : [];
  var styles = (hasG && typeof GEMINI_TTS_STYLES !== 'undefined') ? GEMINI_TTS_STYLES : {};
  var isGemini = cfg.engine !== 'browser';

  return '<div class="card">' +
    '<div class="hd" style="margin-bottom:8px"><b style="display:flex;align-items:center;gap:6px">' + uiIcon('headphones', 18) + 'الصوت وأصوات Gemini الحديثة</b>' +
      '<span class="chip ' + (st.ready ? 'ok' : 'warn') + '">' +
      (st.mode === 'gateway' ? 'Gateway' : st.mode === 'direct' ? 'Gemini' : st.mode === 'browser' ? 'أوفلاين' : 'يحتاج مفتاح') +
      '</span></div>' +
    '<div class="set" style="margin-bottom:10px"><span class="grow">الرد الصوتي التلقائي<small>ينطق المساعد ردوده تلقائياً</small></span>' +
      '<label class="switch"><input type="checkbox" ' + (voice ? 'checked' : '') + ' onchange="jmtVoice(this.checked)"><span class="sw"></span></label></div>' +
    '<div class="row-wrap" style="margin-bottom:8px">' +
      '<button type="button" class="pill ' + (isGemini ? 'on' : '') + '" onclick="jmtTtsSet(JMT_KEYS.ttsEngine,\'gemini\')">أصوات Gemini الحديثة</button>' +
      '<button type="button" class="pill ' + (!isGemini ? 'on' : '') + '" onclick="jmtTtsSet(JMT_KEYS.ttsEngine,\'browser\')">صوت المتصفح (أوفلاين)</button>' +
    '</div>' +
    '<small style="display:block;margin-bottom:10px;color:var(--m)">' + esc(st.label) + '</small>' +
    (isGemini
      ? fld('نموذج الصوت', '<select class="in" id="jm-tts-model" onchange="jmtTtsSet(JMT_KEYS.ttsModel,this.value)">' +
          models.map(function (m) {
            return '<option value="' + esc(m.id) + '" ' + (cfg.model === m.id ? 'selected' : '') + '>' + esc(m.label) + '</option>';
          }).join('') +
        '</select>') +
        fld('الصوت الأساسي (للمحادثة والأستاذ الشفهي)', '<select class="in" id="jm-tts-voice" onchange="jmtTtsSet(JMT_KEYS.ttsVoice,this.value)">' +
          voices.map(function (v) {
            return '<option value="' + esc(v.id) + '" ' + (cfg.voice === v.id ? 'selected' : '') + '>' + esc(v.name) + ' · ' + esc(v.gender) + ' (' + esc(v.role) + ')</option>';
          }).join('') +
        '</select>') +
        fld('صوت المذيع الثاني (للبودكاست الثنائي)', '<select class="in" id="jm-tts-voice2" onchange="jmtTtsSet(JMT_KEYS.ttsVoice2,this.value)">' +
          voices.map(function (v) {
            return '<option value="' + esc(v.id) + '" ' + (cfg.voice2 === v.id ? 'selected' : '') + '>' + esc(v.name) + ' · ' + esc(v.gender) + '</option>';
          }).join('') +
        '</select>') +
        fld('نبرة وأسلوب الإلقاء', '<select class="in" id="jm-tts-style" onchange="jmtTtsSet(JMT_KEYS.ttsStyle,this.value)">' +
          Object.keys(styles).map(function (k) {
            return '<option value="' + esc(k) + '" ' + (cfg.styleKey === k ? 'selected' : '') + '>' + esc(styles[k].label) + '</option>';
          }).join('') +
        '</select>') +
        '<div id="jm-tts-st" style="font-size:12px;min-height:18px;margin-bottom:8px;color:var(--a)"></div>' +
        '<div class="row-wrap">' +
          '<button type="button" class="btn sm" onclick="jmtTtsPreview()">' + uiIcon('speaker', 15) + 'تجربة الصوت</button>' +
          '<button type="button" class="btn g sm" onclick="stopSpeaking()">' + uiIcon('stop', 14) + 'إيقاف</button>' +
          '<button type="button" class="btn g sm" onclick="jmtFocusGeminiKey()">' + uiIcon('key', 14) + (st.ready ? 'تغيير مفتاح Gemini' : 'إضافة مفتاح Gemini') + '</button>' +
          (cacheN ? '<button type="button" class="btn g sm" onclick="jmtClearTtsCache()">' + uiIcon('broom', 14) + 'مسح الكاش (' + cacheN + ')</button>' : '') +
        '</div>'
      : '<button type="button" class="btn g sm" onclick="speakText(\'مرحباً بك في جامعتي، أنا مساعدك الدراسي الذكي.\',null,{forceBrowser:true})">' + uiIcon('speaker', 15) + 'تجربة صوت المتصفح</button>') +
  '</div>';
}

function jmtTtsSet(key, val) {
  jmtSet(key, val);
  vSettings();
}

function jmtTtsPreview() {
  var stEl = $('jm-tts-st');
  if (typeof GeminiTTS === 'undefined') return;
  if (!GeminiTTS.isActive()) {
    if (stEl) stEl.textContent = '⚠ أضف مفتاح Gemini (أو فعّل ai-gateway) لتجربة أصوات Gemini الحديثة';
    speakText('مرحباً بك في جامعتي، أعمل حالياً بصوت المتصفح.', null, { forceBrowser: true });
    return;
  }
  var cfg = GeminiTTS.getConfig();
  var sample = 'أهلاً بك في جامعتي. أنا صوت ' + cfg.voice + ' من جيمناي، جاهز لمساعدتك في المذاكرة وشرح المحاضرات بوضوح.';
  if (stEl) stEl.textContent = '⏳ جارٍ توليد عيّنة بصوت ' + cfg.voice + '…';
  if (typeof ldShow === 'function') ldShow('توليد عيّنة الصوت', 'جارٍ التوليد عبر Gemini بصوت ' + cfg.voice + '…');
  var _ttsLdTimer = setTimeout(function () { if (typeof ldHide === 'function') ldHide(); }, 12000);
  GeminiTTS.speak(
    sample,
    { model: cfg.model, voice: cfg.voice, styleKey: cfg.styleKey, noCache: true },
    function () {
      clearTimeout(_ttsLdTimer);
      if (typeof ldHide === 'function') ldHide();
      if (stEl) stEl.textContent = '✅ تم تشغيل صوت ' + cfg.voice + ' (' + cfg.model + ')';
    },
    function (reason) {
      clearTimeout(_ttsLdTimer);
      if (typeof ldHide === 'function') ldHide();
      if (stEl) stEl.textContent = '⚠ تعذّر الاتصال بـ Gemini (' + (reason || '') + ') — تحقق من المفتاح أو VPN أو البوابة';
    }
  );
}

function jmtClearTtsCache() {
  if (typeof GeminiTTS === 'undefined') return;
  GeminiTTS.clearCache().then(function (n) {
    toast('تم مسح ' + n + ' مقطع صوتي من الذاكرة المحلية ✓');
    vSettings();
  });
}

function jmtVoice(on) {
  jmtSet(JMT_KEYS.voiceReply, on ? '1' : '');
  VOICE_AUTO_SPEAK = !!on;
  toast(on ? 'فُعّل الرد الصوتي' : 'أُوقف الرد الصوتي');
}

function jmtBg(v) {
  jmtSet(JMT_KEYS.bg, v);
  applyTheme();
  vSettings();
}

function jmtSaveSb() {
  var u = ($('jm-sbu').value || '').trim().replace(/\/$/, ''), k = ($('jm-sbk').value || '').trim();
  if (!k) k = jmtGet(JMT_KEYS.sbKey);
  if (u && !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(u)) { toast('رابط Supabase غير صالح'); return; }
  if (!!u !== !!k) { toast('أدخل الرابط والمفتاح معاً أو اتركهما فارغين'); return; }
  jmtSet(JMT_KEYS.sbUrl, u);
  jmtSet(JMT_KEYS.sbKey, u ? k : '');
  toast('سيُعاد تحميل التطبيق…');
  setTimeout(function () { location.reload(); }, 800);
}

function jmtResetSb() {
  openConfirmModal({
    title: 'استعادة Supabase الافتراضي',
    message: 'العودة إلى مشروع Supabase الافتراضي وإعادة التحميل؟',
    confirmText: 'متابعة',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () { jmtSet(JMT_KEYS.sbUrl, ''); jmtSet(JMT_KEYS.sbKey, ''); location.reload(); }
  });
}

function jmtReset() {
  openConfirmModal({
    title: 'مسح الإعدادات المحلية',
    message: 'سيتم مسح جميع مفاتيح الذكاء (Groq, Gemini, Cerebras, OpenRouter) والصوت والخلفية وإعدادات Supabase من هذا الجهاز دون حذف محاضراتك.',
    confirmText: 'مسح الكل',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () {
      Object.keys(JMT_KEYS).forEach(function (n) { jmtSet(JMT_KEYS[n], ''); });
      clearAllAiLocalStorage();
      location.reload();
    }
  });
}

function jmtRefreshApp() {
  var p = [];
  if ('serviceWorker' in navigator) {
    p.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
      return Promise.all(rs.map(function (r) { return r.unregister(); }));
    }));
  }
  if (window.caches) {
    p.push(caches.keys().then(function (ks) {
      return Promise.all(ks.map(function (k) { return caches.delete(k); }));
    }));
  }
  Promise.all(p).catch(function () {}).then(function () { location.reload(); });
}

function jmtManualSync() {
  if (!sb || !STATE.user || STATE.user.localOnly || typeof SyncEngine === 'undefined') {
    toast('⚠ المزامنة السحابية غير متاحة حالياً');
    return;
  }
  if (typeof ldShow === 'function') ldShow('المزامنة السحابية', 'جارٍ رفع ومزامنة بياناتك مع السحابة…');
  STATE.syncState = 'syncing';
  SyncEngine.pushAll(STATE.user, buildCloudPayload(STATE.data), { force: true }).then(function (r) {
    if (typeof ldHide === 'function') ldHide();
    if (r && r.ok) {
      STATE.syncState = 'synced';
      toast('تمت المزامنة السحابية بنجاح ✓');
    } else {
      STATE.syncState = 'offline';
      toast('⚠ تعذّرت المزامنة — تحقق من الاتصال');
    }
  }).catch(function () {
    if (typeof ldHide === 'function') ldHide();
    STATE.syncState = 'offline';
    toast('⚠ تعذّرت المزامنة — تحقق من الاتصال');
  });
}
