/* ============================================================================
   تبويب المحادثات العامة (مع تصدير المحادثة كـ PDF + وضع الصوت الحي + زر خروج)
============================================================================ */
var CH = null, CQ = '';

function vChats() {
  setTopbar(
    'المساعد الذكي',
    (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml("go('home')", 'اليوم') : '<button type="button" class="jmt-back-btn" onclick="go(\'home\')">اليوم</button>'),
    '<button type="button" class="tb-btn" onclick="newChat()">' + uiIcon('plus', 15) + ' جديدة</button>'
  );
  var aiIco = (typeof renderOsIcon === 'function') ? renderOsIcon('nav-assistant', { size: 20, eager: true }) : uiIcon('assistant', 16);
  $('view').innerHTML =
    '<div class="ui-portal-banner night">' +
      '<img src="./assets/art/portal-assistant.jpg" alt="" decoding="async" onerror="this.style.display=\'none\'">' +
      '<div class="ui-portal-scrim">' +
        '<div>' +
          '<span class="ui-portal-eyebrow">' + aiIco + ' المرصد الذكي</span>' +
          '<h1>المساعد الذكي</h1>' +
          '<p class="ui-portal-sub">محادثة متصلة بمحاضراتك، خطط مذاكرة أسبوعية، وشرح عميق فوري.</p>' +
        '</div>' +
        '<div class="ui-portal-acts">' +
          '<button type="button" class="ui-hero-btn" onclick="newChat()">' + uiIcon('plus', 14) + 'محادثة جديدة</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<input class="in" style="margin-bottom:10px" placeholder="ابحث في المحادثات…" value="' + esc(CQ) + '" oninput="CQ=this.value;chatList()">' +
    '<div class="ui-quick-chips">' +
      '<button type="button" onclick="quickStartChat(\'ساعدني أضع خطة دراسة لهذا الأسبوع\')">خطة أسبوعية</button>' +
      '<button type="button" onclick="quickStartChat(\'اشرح لي مفهوماً معقداً بطريقة مبسطة\')">اشرح مفهوماً</button>' +
      '<button type="button" onclick="quickStartChat(\'اصنع لي أسئلة امتحانية تدريبية مع الحل\')">أسئلة امتحانية</button>' +
      '<button type="button" onclick="quickStartChat(\'كيف أتغلب على التشتت وأركّز أثناء المذاكرة؟\')">تقنيات تركيز</button>' +
    '</div>' +
    '<div id="cl"></div>';
  chatList();
}

function quickStartChat(prompt) {
  newChat();
  setTimeout(function () { chSend(prompt); }, 60);
}

function chatList() {
  var d = getData(), nq = norm(CQ), g = {};
  d.chats.filter(function (c) {
    return c.messages.length && (!nq || norm(c.title + ' ' + c.messages.map(function (m) { return m.content; }).join(' ')).indexOf(nq) > -1);
  }).sort(function (a, b) { return b.updated - a.updated; }).forEach(function (c) {
    var dd = Math.floor((Date.now() - c.updated) / 864e5);
    var k = dd < 1 ? 'اليوم' : dd < 2 ? 'أمس' : dd < 8 ? 'آخر 7 أيام' : 'أقدم';
    (g[k] = g[k] || []).push(c);
  });
  var ks = ['اليوم', 'أمس', 'آخر 7 أيام', 'أقدم'].filter(function (k) { return g[k]; });
  var rowIco = (typeof renderOsIcon === 'function') ? renderOsIcon('nav-assistant', { size: 28 }) : uiIcon('assistant', 22);
  $('cl').className = 'chat-list-safe';
  $('cl').innerHTML = ks.length ? ks.map(function (k) {
    return '<div class="sec-lbl"><span>' + k + '</span><span>' + g[k].length + '</span></div>' +
      '<div class="ui-row-group">' + g[k].map(function (c) {
        return '<div class="ui-row chat-row" onclick="openChat(\'' + c.id + '\')">' +
          '<span class="tile-ic chat-medallion" aria-hidden="true">' + rowIco + '</span>' +
          '<span class="grow"><b>' + esc(c.title) + '</b><small>' + esc((c.messages[c.messages.length - 1].content || '').replace(/\n/g, ' ').slice(0, 62)) + '</small></span>' +
          '<span class="chat-row-acts">' +
            '<button type="button" class="chat-del-btn" onclick="event.stopPropagation();delChat(\'' + c.id + '\')" aria-label="حذف">' + uiIcon('trash', 16) + '</button>' +
            uiChevronSvg() +
          '</span>' +
        '</div>';
      }).join('') + '</div>';
  }).join('') : uiEmptyArt(
    'ابدأ محادثتك الأولى',
    'اسأل المساعد عن أي محاضرة أو اطلب خطة مذاكرة مخصّصة لك.',
    '<button type="button" class="btn sm" onclick="newChat()">' + uiIcon('assistant', 15) + 'ابدأ محادثة</button>'
  );
}

function newChat() {
  openChat({ id: uid(), title: 'محادثة جديدة', messages: [], updated: Date.now() });
}

function delChat(id) {
  openConfirmModal({
    title: 'حذف المحادثة',
    message: 'هل تريد حذف هذه المحادثة نهائياً؟',
    confirmText: 'حذف',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () {
      var d = getData();
      if (typeof SyncEngine !== 'undefined' && SyncEngine.trackDelete) SyncEngine.trackDelete('chat', id);
      d.chats = d.chats.filter(function (c) { return c.id !== id; });
      persistData();
      chatList();
    }
  });
}

function openChat(c) {
  CH = typeof c === 'string' ? getData().chats.find(function (x) { return x.id === c; }) : c;
  if (!CH) return;
  openOv(
    '<div class="ov-head">' +
      (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('closeChat()', 'رجوع') : '<button type="button" class="jmt-back-btn x-btn" onclick="closeChat()">رجوع</button>') +
      '<b id="ch-t">' + esc(CH.title) + '</b>' +
      '<button type="button" class="ui-icon-btn" onclick="exportCurrentChatPdf()" title="تصدير PDF" aria-label="تصدير PDF">' + uiIcon('download', 16) + '</button>' +
      '<button type="button" class="ui-icon-btn" onclick="toggleVLoop()" title="وضع الصوت الحي" aria-label="وضع الصوت الحي">' + uiIcon('headphones', 16) + '</button>' +
      '<button type="button" class="ui-icon-btn" onclick="renChat()" title="تعديل الاسم" aria-label="تعديل الاسم">' + uiIcon('pen', 15) + '</button>' +
    '</div>' +
    '<div class="ov-body" id="ch-box"></div>' +
    '<div class="cmp">' +
      '<button type="button" class="mic" onclick="toggleVoiceInput(\'ch-in\')" aria-label="إدخال صوتي">' + uiIcon('mic', 17) + '</button>' +
      '<textarea id="ch-in" rows="1" placeholder="اكتب رسالتك…" onkeydown="if(event.key===\'Enter\'&&!event.shiftKey){event.preventDefault();chSend()}"></textarea>' +
      '<button type="button" class="snd" onclick="chSend()" aria-label="إرسال">' + uiIcon('send', 17) + '</button>' +
    '</div>'
  );
  drawCh();
}

function closeChat() {
  forceCloseOv();
  CH = null;
  if (TAB === 'ai') vChats();
}

function renChat() {
  if (!CH) return;
  var root = $('modal-root');
  if (!root) return;
  root.innerHTML =
    '<div class="modal-backdrop" onclick="if(event.target===this)closeConfirmModal()">' +
      '<div class="modal-card" role="dialog" aria-modal="true">' +
        '<h3>تعديل اسم المحادثة</h3>' +
        '<input class="in" id="ren-ch-in" maxlength="60" value="' + esc(CH.title) + '" style="margin:10px 0 14px" onkeydown="if(event.key===\'Enter\')saveRenChat()">' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn g" onclick="closeConfirmModal()">إلغاء</button>' +
          '<button type="button" class="btn" onclick="saveRenChat()">حفظ</button>' +
        '</div>' +
      '</div>' +
    '</div>';
}

function saveRenChat() {
  var t = ($('ren-ch-in') && $('ren-ch-in').value || '').trim();
  closeConfirmModal();
  if (CH && t) {
    CH.title = t.slice(0, 60);
    if ($('ch-t')) $('ch-t').textContent = CH.title;
    if (getData().chats.indexOf(CH) > -1) persistData();
  }
}

function exportCurrentChatPdf() {
  if (!CH || !CH.messages.length) return toast('المحادثة فارغة');
  var sections = CH.messages.map(function (m) {
    return {
      heading: m.role === 'user' ? 'أنت' : 'جامعتي AI',
      paras: [{ text: m.content, hl: m.role === 'user' }]
    };
  });
  exportArabicDocumentToPdf({
    title: CH.title || 'محادثة جامعتي',
    subtitle: 'سجل المحادثة الأكاديمية',
    sections: sections,
    filename: CH.title || 'chat'
  });
}

function drawCh() {
  var b = $('ch-box'); if (!b || !CH) return;
  var n = CH.messages.length;
  b.innerHTML = (n ? CH.messages.map(function (m, i) {
    return m.role === 'user'
      ? '<div class="msg me">' + esc(m.content) + '</div>'
      : '<div class="am"><span class="mk">' + uiIcon('assistant', 16) + '</span>' + md(m.content) +
        '<div class="acts">' +
          '<button type="button" onclick="copyMsg(' + i + ')">' + uiIcon('copy', 12) + ' نسخ</button>' +
          '<button type="button" onclick="speakText(CH.messages[' + i + '].content)">' + uiIcon('speaker', 12) + ' استماع</button>' +
          (i === n - 1 ? '<button type="button" onclick="chRegen()">' + uiIcon('refresh', 12) + ' إعادة</button>' : '') +
        '</div></div>';
  }).join('') :
    '<div class="empty" style="padding-top:36px;border-style:solid;background:var(--card)">' + uiIcon('assistant', 34) + '<h2 style="margin-top:10px">كيف أساعدك اليوم يا ' + esc(STATE.user.name.split(' ')[0]) + '؟</h2></div>' +
    '<div class="sug">' +
      '<button type="button" class="btn g" onclick="chSend(\'ساعدني أضع خطة دراسة لهذا الأسبوع\')">خطة دراسة للأسبوع</button>' +
      '<button type="button" class="btn g" onclick="chSend(\'كيف أتغلب على التشتت وأركّز أثناء المذاكرة؟\')">كيف أركّز أثناء المذاكرة؟</button>' +
      '<button type="button" class="btn g" onclick="chSend(\'اشرح لي طريقة فعالة لحفظ المواد الطويلة\')">طريقة فعالة للحفظ</button>' +
    '</div>') + (AI_BUSY ? '<div class="typing" style="display:inline-flex;align-items:center;gap:10px;padding:10px 14px"><svg viewBox="0 0 28 28" width="22" height="22" style="animation:fxSpin 1.1s linear infinite;flex:none"><circle cx="14" cy="14" r="10" stroke="var(--c3)" stroke-width="3" fill="none"/><circle cx="14" cy="14" r="10" stroke="var(--gold)" stroke-width="3" fill="none" stroke-linecap="round" stroke-dasharray="22 44"/></svg><small style="color:var(--ink-2);font-weight:600">جارٍ قراءة سياق محاضراتك وصياغة الإجابة…</small></div>' : '');
  b.scrollTop = b.scrollHeight;
  if (typeof MathRender !== 'undefined') MathRender.renderIn(b);
}

function copyMsg(i) {
  var t = CH && CH.messages && CH.messages[i] && CH.messages[i].content;
  if (!t) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(function () { toast('تم النسخ ✓'); }).catch(function () { if (typeof _fbCopy === 'function') _fbCopy(t); });
  } else if (typeof _fbCopy === 'function') { _fbCopy(t); }
}

function chRegen() {
  if (AI_BUSY || !CH) return;
  while (CH.messages.length && CH.messages[CH.messages.length - 1].role === 'assistant') CH.messages.pop();
  var q = CH.messages.pop();
  if (q) chSend(q.content);
}

async function chSend(txt) {
  var inp = $('ch-in'), q = txt || (inp ? inp.value.trim() : '');
  if (!q || AI_BUSY || !CH) return;
  if (inp) inp.value = '';
  var d = getData();
  if (d.chats.indexOf(CH) < 0) d.chats.unshift(CH);
  CH.messages.push({ role: 'user', content: q });
  CH.updated = Date.now();
  AI_BUSY = true;
  drawCh();
  var first = CH.messages.length === 1, cur = CH;

  try {
    var rag = buildRagContext(q);
    var sys = 'أنت «جامعتي»، مساعد أكاديمي ودود للطالب الجامعي، تتحدث بعربية واضحة ومنظمة وبلا حشو. أجب بعمق ودقة كأستاذ خبير.\n\nمعلومات عن الطالب:\n' +
      buildStudentMemoryPrompt() +
      (window.VM_ON ? '\n\nأنت الآن في محادثة صوتية: أجب بجملتين إلى أربع جمل منطوقة طبيعية بلا رموز ولا قوائم.' : '') +
      (rag.context ? '\n\nمقتطفات من محاضرات الطالب:\n' + rag.context.slice(0, 2200) : '');

    var cleanHist = cur.messages.filter(function (m) { return !(m.role === 'assistant' && String(m.content || '').indexOf('❌') === 0); }).slice(-8).map(function (m) {
      return { role: m.role, content: m.content };
    });
    var a = await callGroqMessages([{ role: 'system', content: sys }].concat(cleanHist), 0.5, 2048);

    cur.messages.push({ role: 'assistant', content: a });
    if (VOICE_AUTO_SPEAK && !window.VM_ON) speakText(a);

    if (first) {
      cur.title = q.slice(0, 40);
      callGroqMessages([
        { role: 'system', content: 'اكتب عنواناً من 2 إلى 5 كلمات فقط لهذه المحادثة بلا علامات ترقيم.' },
        { role: 'user', content: q + '\n' + a.slice(0, 300) }
      ], 0.3, 40, { background: true }).then(function (t) {
        cur.title = t.replace(/["«»\n]/g, '').trim().slice(0, 40) || cur.title;
        persistData();
        if ($('ch-t') && CH === cur) $('ch-t').textContent = cur.title;
      }).catch(function () {});
    }
  } catch (e) {
    cur.messages.push({ role: 'assistant', content: '❌ ' + e.message });
  }
  AI_BUSY = false;
  cur.updated = Date.now();
  persistData();
  if (CH === cur) drawCh();
}

function openAiBubble() { newChat(); }
