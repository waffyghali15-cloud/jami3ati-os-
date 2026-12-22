/* ============================================================================
   تبويب المحادثات العامة (مع تصدير المحادثة كـ PDF + وضع الصوت الحي + زر خروج)
============================================================================ */
var CH = null, CQ = '';

function vChats() {
  setTopbar(
    'المحادثات الذكية',
    '<button type="button" class="tb-btn" onclick="go(\'home\')">← الرئيسية</button>',
    '<button type="button" class="tb-btn" onclick="newChat()">＋ جديدة</button>'
  );
  $('view').innerHTML =
    '<input class="in" style="margin-bottom:10px" placeholder="ابحث في المحادثات…" value="' + esc(CQ) + '" oninput="CQ=this.value;chatList()">' +
    '<button type="button" class="btn" style="margin-bottom:6px" onclick="newChat()">محادثة ذكية جديدة</button>' +
    '<div id="cl"></div>';
  chatList();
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
  $('cl').innerHTML = ks.length ? ks.map(function (k) {
    return '<div class="sec-lbl"><span>' + k + '</span><span>' + g[k].length + '</span></div>' + g[k].map(function (c) {
      return '<div class="it" style="cursor:pointer" onclick="openChat(\'' + c.id + '\')">' +
        '<span class="chat-ic" aria-hidden="true">✻</span>' +
        '<span class="grow"><b>' + esc(c.title) + '</b><small>' + esc((c.messages[c.messages.length - 1].content || '').replace(/\n/g, ' ').slice(0, 62)) + '</small></span>' +
        '<button type="button" class="del" onclick="event.stopPropagation();delChat(\'' + c.id + '\')" aria-label="حذف">✕</button></div>';
    }).join('');
  }).join('') : '<div class="empty" style="margin-top:12px"><span class="mk" style="font-size:36px">✻</span><br>ابدأ محادثتك الأولى مع المساعد الدراسي</div>';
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
      '<button type="button" class="x-btn danger" onclick="closeChat()">✕ خروج</button>' +
      '<b id="ch-t">' + esc(CH.title) + '</b>' +
      '<button type="button" class="x-btn" onclick="exportCurrentChatPdf()" title="تصدير PDF">⬇️</button>' +
      '<button type="button" class="x-btn" onclick="toggleVLoop()" title="وضع الصوت الحي">🎙️</button>' +
      '<button type="button" class="x-btn" onclick="renChat()" title="تعديل الاسم">✎</button>' +
    '</div>' +
    '<div class="ov-body" id="ch-box"></div>' +
    '<div class="cmp">' +
      '<button type="button" class="mic" onclick="toggleVoiceInput(\'ch-in\')">🎤</button>' +
      '<textarea id="ch-in" rows="1" placeholder="اكتب رسالتك…" onkeydown="if(event.key===\'Enter\'&&!event.shiftKey){event.preventDefault();chSend()}"></textarea>' +
      '<button type="button" class="snd" onclick="chSend()">↑</button>' +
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
      : '<div class="am"><span class="mk">✻</span>' + md(m.content) +
        '<div class="acts">' +
          '<button type="button" onclick="copyMsg(' + i + ')">نسخ</button>' +
          '<button type="button" onclick="speakText(CH.messages[' + i + '].content)">🔊 استماع</button>' +
          (i === n - 1 ? '<button type="button" onclick="chRegen()">↻ إعادة</button>' : '') +
        '</div></div>';
  }).join('') :
    '<div class="empty" style="padding-top:44px"><span class="mk" style="font-size:40px">✻</span><h2 style="margin-top:8px">كيف أساعدك اليوم يا ' + esc(STATE.user.name.split(' ')[0]) + '؟</h2></div>' +
    '<div class="sug">' +
      '<button type="button" class="btn g" onclick="chSend(\'ساعدني أضع خطة دراسة لهذا الأسبوع\')">خطة دراسة للأسبوع</button>' +
      '<button type="button" class="btn g" onclick="chSend(\'كيف أتغلب على التشتت وأركّز أثناء المذاكرة؟\')">كيف أركّز أثناء المذاكرة؟</button>' +
      '<button type="button" class="btn g" onclick="chSend(\'اشرح لي طريقة فعالة لحفظ المواد الطويلة\')">طريقة فعالة للحفظ</button>' +
    '</div>') + (AI_BUSY ? '<div class="typing"><i></i><i></i><i></i></div>' : '');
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
