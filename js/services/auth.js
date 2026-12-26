/* ============================================================================
   المصادقة السحابية (Supabase Auth) وإدارة الجلسة وتسجيل الخروج المؤكّد
============================================================================ */
var authMode = 'login';

function showAuth() {
  $('topbar').style.display = 'none';
  $('nav').style.display = 'none';
  $('ai-fab').style.display = 'none';
  var vw = $('view');
  if (vw) vw.classList.add('auth-mode');
  var isL = authMode === 'login';
  vw.innerHTML =
    '<div class="ui-auth-shell">' +
      '<div class="ui-auth-arch">' +
        '<img src="./assets/art/auth-library.jpg" alt="" decoding="async" onerror="this.style.display=\'none\'">' +
        '<div class="ui-auth-scrim">' +
          '<span class="ui-auth-eyebrow">جامعتك الافتراضية</span>' +
          '<h1>جامعتي OS</h1>' +
          '<p>مساحة دراسية هادئة تجمع محاضراتك، البودكاست الكامل، البطاقات الذكية، والمزامنة السحابية.</p>' +
        '</div>' +
      '</div>' +
      '<div class="ui-auth-sheet">' +
        '<div class="seg" style="margin-bottom:14px">' +
          '<button type="button" class="' + (isL ? 'on' : '') + '" onclick="authMode=\'login\';showAuth()">تسجيل الدخول</button>' +
          '<button type="button" class="' + (isL ? '' : 'on') + '" onclick="authMode=\'signup\';showAuth()">إنشاء حساب</button>' +
        '</div>' +
        '<div class="err" id="aerr"></div><div class="ok-msg" id="aok"></div>' +
        (isL ?
          fld('البريد الإلكتروني', '<input class="in" id="l-email" type="email" dir="ltr" placeholder="name@example.com">') +
          fld('كلمة المرور', '<input class="in" id="l-pass" type="password" dir="ltr" placeholder="••••••••" onkeydown="if(event.key===\'Enter\')doLogin()">')
        :
          fld('الاسم الكامل *', '<input class="in" id="s-name" placeholder="اسمك الكامل">') +
          fld('البريد الإلكتروني *', '<input class="in" id="s-email" type="email" dir="ltr" placeholder="name@example.com">') +
          '<div class="row">' +
            fld('السنة الدراسية *', '<select class="in" id="s-year"><option value="">اختر…</option><option>السنة الأولى</option><option>السنة الثانية</option><option>السنة الثالثة</option><option>السنة الرابعة</option><option>السنة الخامسة</option><option>دراسات عليا</option></select>') +
            fld('المعدل المستهدف %', '<input class="in" id="s-goal" type="number" min="50" max="100" value="85">') +
          '</div>' +
          '<div class="row">' +
            fld('الجامعة', '<input class="in" id="s-uni" placeholder="اسم الجامعة">') +
            fld('الكلية', '<input class="in" id="s-fac" placeholder="اسم الكلية">') +
          '</div>' +
          fld('التخصص', '<input class="in" id="s-maj" placeholder="تخصصك الجامعي">') +
          '<div class="row">' +
            fld('كلمة المرور * (6+)', '<input class="in" id="s-pass" type="password" dir="ltr">') +
            fld('تأكيد المرور *', '<input class="in" id="s-pass2" type="password" dir="ltr" onkeydown="if(event.key===\'Enter\')doSignup()">') +
          '</div>'
        ) +
        '<button class="btn" id="auth-btn" onclick="' + (isL ? 'doLogin()' : 'doSignup()') + '">' + (isL ? 'دخول إلى جامعتي' : 'إنشاء الحساب') + '</button>' +
        '<button class="btn g" style="margin-top:9px" onclick="enterGuestMode()">متابعة محلياً بدون إنترنت</button>' +
      '</div>' +
      '<div class="ui-auth-foot">بياناتك محفوظة محلياً وتعمل دون اتصال في أي وقت</div>' +
    '</div>';
}

function aErr(m) {
  var e = $('aerr');
  if (e) { e.textContent = m; e.style.display = 'block'; }
  if ($('aok')) $('aok').style.display = 'none';
}

function aOk(m) {
  var e = $('aok');
  if (e) { e.textContent = m; e.style.display = 'block'; }
  if ($('aerr')) $('aerr').style.display = 'none';
}

function enterGuestMode() {
  finishAuthSession({
    id: 'local_guest',
    email: 'محلي على هذا الجهاز',
    name: 'طالب جامعتي',
    year: '',
    uni: '',
    fac: '',
    maj: '',
    goal: 85,
    localOnly: true
  });
}

function _applyMergedAuthData(userObj, mergedData, cloudRow) {
  STATE.data = Object.assign(emptyUserData(), mergedData || {});
  if (typeof OSKernel !== 'undefined' && OSKernel.migrateDataSchema) OSKernel.migrateDataSchema(STATE.data);
  if (cloudRow && cloudRow.profile && cloudRow.profile.name) {
    STATE.user = Object.assign(STATE.user, cloudRow.profile);
    localStorage.setItem('jmt_user_cache', JSON.stringify(STATE.user));
  }
  IDB.set('jmt_data_' + userObj.id, STATE.data, 'kv');
  STATE.syncState = 'synced';
}

function finishAuthSession(userObj) {
  STATE.user = userObj;
  localStorage.setItem('jmt_user_cache', JSON.stringify(userObj));
  if (typeof OSKernel !== 'undefined') {
    OSKernel.setCurrentUser(userObj.id);
    if (OSKernel.SessionJournal) OSKernel.SessionJournal.start(userObj.id, { route: 'home' });
    if (OSKernel.safeStoragePersist) OSKernel.safeStoragePersist().catch(function () {});
  }
  return Promise.all([
    IDB.get('jmt_data_' + userObj.id, 'kv'),
    userObj.localOnly ? Promise.resolve(null) : pullFromCloud(userObj.id)
  ]).then(function (res) {
    var localData = res[0];
    var cloudRow = res[1];
    var pullFailed = !!(cloudRow && cloudRow.error);
    if (localData && typeof OSKernel !== 'undefined' && OSKernel.migrateDataSchema) OSKernel.migrateDataSchema(localData);
    if (cloudRow && cloudRow.payload && typeof OSKernel !== 'undefined' && OSKernel.migrateDataSchema) OSKernel.migrateDataSchema(cloudRow.payload);

    if (!pullFailed && cloudRow && cloudRow.payload) {
      if (typeof OSKernel !== 'undefined' && OSKernel.mergePayloads && localData) {
        var mr = OSKernel.mergePayloads(localData, cloudRow.payload);
        if (mr.status === 'RESTORE_CONFLICT') {
          STATE.data = Object.assign(emptyUserData(), localData);
          STATE.syncState = 'offline';
          enterApp();
          if (typeof openConfirmModal === 'function') {
            openConfirmModal({
              title: 'تعارض استعادة نسخة احتياطية',
              message: 'يختلف جيل الاستعادة بين هذا الجهاز (' + mr.localEpoch + ') والسحابة (' + mr.cloudEpoch + '). هل تريد استخدام النسخة السحابية أم الاحتفاظ بالتعديلات المحلية؟',
              confirmText: 'النسخة السحابية',
              cancelText: 'الاحتفاظ بالمحلية',
              danger: false,
              onConfirm: function () {
                _applyMergedAuthData(userObj, mr.cloud, cloudRow);
                if (typeof render === 'function') render();
              },
              onCancel: function () {
                STATE.data = Object.assign(emptyUserData(), mr.local);
                STATE.data.os.restoreEpoch = Math.max(mr.localEpoch, mr.cloudEpoch);
                persistData();
              }
            });
          }
          return;
        }
        var merged = mr.merged;
        if (Array.isArray(localData.lectures) && Array.isArray(merged.lectures)) {
          merged.lectures.forEach(function (cl) {
            var loc = localData.lectures.find(function (x) {
              return x.id === cl.id || (x.title === cl.title && (x.subject || '') === (cl.subject || ''));
            });
            if (loc) {
              cl.pdfId = cl.pdfId || loc.pdfId || null;
              cl.thumb = cl.thumb || loc.thumb || null;
              cl.img = cl.img || loc.img || null;
              cl.hl = Object.assign({}, loc.hl || {}, cl.hl || {});
              cl.chat = (cl.chat && cl.chat.length) ? cl.chat : (loc.chat || []);
            }
          });
        }
        _applyMergedAuthData(userObj, merged, cloudRow);
        enterApp();
        return;
      }
      if (!localData || (cloudRow.payload.updatedAt || 0) > (localData.updatedAt || 0)) {
        _applyMergedAuthData(userObj, cloudRow.payload, cloudRow);
        enterApp();
        return;
      }
    }
    STATE.data = Object.assign(emptyUserData(), localData || {});
    if (typeof OSKernel !== 'undefined' && OSKernel.migrateDataSchema) OSKernel.migrateDataSchema(STATE.data);
    if (pullFailed) {
      STATE.syncState = 'offline';
    } else if (!userObj.localOnly && (STATE.data.lectures.length || STATE.data.cards.length || STATE.data.exams.length || STATE.data.chats.length || STATE.data.myQuestions.length)) {
      scheduleCloudSync();
    }
    enterApp();
  });
}

function doLogin() {
  var email = ($('l-email').value || '').trim().toLowerCase();
  var pw = $('l-pass').value || '';
  if (!email || !pw) { aErr('أدخل البريد الإلكتروني وكلمة المرور'); return; }
  if (!sb) { aErr('الربط السحابي غير مهيأ — يمكنك الدخول محلياً'); return; }
  $('auth-btn').disabled = true;
  sb.auth.signInWithPassword({ email: email, password: pw }).then(function (res) {
    if (res.error) { aErr('بيانات الدخول غير صحيحة أو الحساب غير مؤكد'); $('auth-btn').disabled = false; return; }
    var u = res.data.user, meta = u.user_metadata || {};
    finishAuthSession({
      id: u.id, email: u.email,
      name: meta.name || email.split('@')[0],
      year: meta.year || '', uni: meta.uni || '', fac: meta.fac || '', maj: meta.maj || '', goal: meta.goal || 85
    });
  }).catch(function (e) { aErr(e.message); $('auth-btn').disabled = false; });
}

function doSignup() {
  var name = $('s-name').value.trim(), email = ($('s-email').value || '').trim().toLowerCase();
  var year = $('s-year').value, uni = $('s-uni').value.trim(), fac = $('s-fac').value.trim();
  var maj = $('s-maj').value.trim(), goal = parseInt($('s-goal').value, 10) || 85;
  var pw = $('s-pass').value, pw2 = $('s-pass2').value;
  if (!name) { aErr('أدخل الاسم الكامل'); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { aErr('أدخل بريداً إلكترونياً صحيحاً'); return; }
  if (!year) { aErr('اختر السنة الدراسية'); return; }
  if (pw.length < 6) { aErr('كلمة المرور 6 أحرف على الأقل'); return; }
  if (pw !== pw2) { aErr('كلمتا المرور غير متطابقتين'); return; }
  if (!sb) { aErr('الربط السحابي غير مهيأ'); return; }

  $('auth-btn').disabled = true;
  sb.auth.signUp({
    email: email, password: pw,
    options: { data: { name: name, year: year, uni: uni, fac: fac, maj: maj, goal: goal } }
  }).then(function (res) {
    if (res.error) { aErr(res.error.message); $('auth-btn').disabled = false; return; }
    if (!res.data.session) {
      aOk('تم إنشاء الحساب! تحقق من بريدك الإلكتروني لتأكيد الحساب ثم سجل الدخول.');
      $('auth-btn').disabled = false;
      return;
    }
    var u = res.data.user;
    finishAuthSession({ id: u.id, email: u.email, name: name, year: year, uni: uni, fac: fac, maj: maj, goal: goal });
  }).catch(function (e) { aErr(e.message); $('auth-btn').disabled = false; });
}

function logout() {
  openConfirmModal({
    title: 'تأكيد تسجيل الخروج',
    message: 'هل أنت متأكد من تسجيل الخروج من حسابك على هذا الجهاز؟',
    confirmText: 'تسجيل الخروج',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () {
      if (typeof killQuiz === 'function') killQuiz();
      if (typeof stopSpeaking === 'function') stopSpeaking();
      if (typeof OSKernel !== 'undefined' && OSKernel.onLogout) OSKernel.onLogout();
      if (sb) { try { sb.auth.signOut(); } catch (e) {} }
      STATE.user = null;
      STATE.data = null;
      localStorage.removeItem('jmt_user_cache');
      forceCloseOv();
      toast('تم تسجيل الخروج');
      showAuth();
    }
  });
}
