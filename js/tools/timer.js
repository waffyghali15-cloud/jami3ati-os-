/* ============================================================================
   مؤقت التركيز (بومودورو، معزول لكل مستخدم)
============================================================================ */
var _TM_DEF = { f: 25, b: 5, mode: 'f', run: 0, end: 0, rem: 1500, ses: 0, min: 0, day: '', snd: 1, subj: '' };
var TM = null;

function tmLoad() {
  if (!TM) {
    TM = Object.assign({}, _TM_DEF, userLsGet('JMT_TM', {}));
    if (TM.day !== dayK()) { TM.day = dayK(); TM.ses = 0; TM.min = 0; }
  }
  return TM;
}
function tmSave() { userLsSet('JMT_TM', tmLoad()); }
function tmTot() { var t = tmLoad(); return (t.mode === 'f' ? t.f : t.b) * 60; }
function tmMmss(s) { s = Math.max(0, s); return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60); }
function tmUi() { if (TAB === 'tools' && ACTIVE_TOOL === 'timer' && $('jt-b')) cTimer(); }

function openSubjectTimer(subj) {
  var t = tmLoad();
  t.subj = String(subj || '').trim();
  tmSave();
  openTool('timer');
}

function tmSetSubj(val) {
  var t = tmLoad();
  t.subj = String(val || '').trim();
  tmSave();
  tmUi();
}

function cTimer() {
  var box = $('jt-b') || $('view');
  var t = tmLoad();
  var subjs = (typeof knownSubjects === 'function') ? knownSubjects() : [];
  if (t.subj && subjs.indexOf(t.subj) < 0) subjs = [t.subj].concat(subjs);
  var wkMin = (typeof subjectWeeklyMinutes === 'function') ? subjectWeeklyMinutes(t.subj || 'مذاكرة عامة', 7) : 0;
  var left = t.run ? Math.round((t.end - Date.now()) / 1000) : t.rem, C = 553, off = C * (1 - left / Math.max(1, tmTot()));
  box.innerHTML =
    '<div class="card" style="text-align:center"><span class="chip ' + (t.mode === 'f' ? 'ok' : 'warn') + '">' + (t.mode === 'f' ? 'تركيز' : 'استراحة') + '</span>' +
      '<div style="margin:10px 0 4px;text-align:right"><label class="m" for="jt-subj">مادة الجلسة</label>' +
        '<select class="in" id="jt-subj" onchange="tmSetSubj(this.value)">' +
          '<option value=""' + (!t.subj ? ' selected' : '') + '>مذاكرة عامة</option>' +
          subjs.map(function (s) { return '<option value="' + esc(s) + '"' + (t.subj === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') +
        '</select></div>' +
      '<div class="jt-ringw"><svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="88" class="jt-bg"/><circle id="jt-pg" cx="100" cy="100" r="88" class="jt-fg" stroke-dasharray="' + C + '" stroke-dashoffset="' + off + '"/></svg><div class="jt-tm" id="jt-tm">' + tmMmss(left) + '</div></div>' +
      '<div class="row">' + (t.run ? '<button type="button" class="btn" onclick="tmPause()">إيقاف مؤقت</button>' : '<button type="button" class="btn" onclick="tmStart()">ابدأ</button>') +
      '<button type="button" class="btn g" onclick="tmReset()">↺</button><button type="button" class="btn g" onclick="tmSkip()">⏭</button></div>' +
      '<div class="row" style="justify-content:space-between;align-items:center;flex-wrap:nowrap;gap:8px;margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">' +
        '<small style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">الأسبوع (' + esc(t.subj || 'عامة') + '): <b>' + wkMin + ' د</b></small>' +
        (typeof openStudyReport === 'function' ? '<button type="button" class="pill" style="flex:none;white-space:nowrap" onclick="openStudyReport()">تقرير الساعات</button>' : '') +
      '</div></div>' +
    '<div class="stat3"><div><b>' + t.ses + '</b>جلسات اليوم</div><div><b>' + t.min + '</b>دقيقة تركيز</div><div style="cursor:pointer" onclick="tmSnd()"><b>' + (t.snd ? 'مفعّل' : 'مكتوم') + '</b>الصوت</div></div>' +
    '<div class="row-wrap" style="margin-bottom:10px">' +
      '<button type="button" class="pill" onclick="tmPre(25,5)">25 / 5</button>' +
      '<button type="button" class="pill" onclick="tmPre(50,10)">50 / 10</button>' +
      '<button type="button" class="pill" onclick="tmPre(90,15)">90 / 15</button>' +
    '</div>' +
    '<div class="row"><div><label class="m">تركيز (د)</label><input class="in" type="number" min="1" max="180" id="jt-f" value="' + t.f + '" onchange="tmCust()"></div>' +
      '<div><label class="m">استراحة (د)</label><input class="in" type="number" min="1" max="60" id="jt-b2" value="' + t.b + '" onchange="tmCust()"></div></div>';
}

function tmDone(skip) {
  var t = tmLoad();
  if (!skip) {
    if (t.mode === 'f') {
      t.ses++;
      t.min += t.f;
      try { if (typeof recordStudySession === 'function') recordStudySession(t.subj || 'مذاكرة عامة', t.f); } catch (e) {}
      try { bump(Math.max(1, Math.round(t.f / 5))); persistData(); } catch (e) {}
    }
    if (t.snd) { playChime(); try { speakText(t.mode === 'f' ? 'انتهى وقت التركيز. خذ استراحة' : 'انتهت الاستراحة. لنكمل'); } catch (e) {} }
    notify(t.mode === 'f' ? 'انتهى وقت التركيز' : 'انتهت الاستراحة', t.mode === 'f' ? ('أحسنت! سُجّلت ' + t.f + ' د في ' + (t.subj || 'مذاكرة عامة')) : 'جاهز لجلسة جديدة؟');
  }
  t.mode = t.mode === 'f' ? 'b' : 'f';
  t.run = 0; t.rem = tmTot(); tmSave(); tmUi();
}

function tmStart() { getAudioCtx(); var t = tmLoad(); if (t.run) return; t.run = 1; t.end = Date.now() + t.rem * 1000; tmSave(); tmUi(); try { if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(function () {}); } catch (e) {} }
function tmPause() { var t = tmLoad(); if (!t.run) return; t.rem = Math.max(1, Math.round((t.end - Date.now()) / 1000)); t.run = 0; tmSave(); tmUi(); }
function tmReset() { var t = tmLoad(); t.run = 0; t.rem = tmTot(); tmSave(); tmUi(); }
function tmSkip() { tmDone(true); }
function tmSnd() { var t = tmLoad(); t.snd = t.snd ? 0 : 1; tmSave(); if (t.snd) playChime(); tmUi(); }
function tmPre(f, b) { var t = tmLoad(); t.f = f; t.b = b; t.run = 0; t.rem = tmTot(); tmSave(); tmUi(); }
function tmCust() { var t = tmLoad(); t.f = Math.min(180, Math.max(1, +$('jt-f').value || 25)); t.b = Math.min(60, Math.max(1, +$('jt-b2').value || 5)); t.run = 0; t.rem = tmTot(); tmSave(); tmUi(); }

function tmTick() {
  if (!STATE.user) return;
  var t = tmLoad();
  if (t.day !== dayK()) { t.day = dayK(); t.ses = 0; t.min = 0; tmSave(); }
  if (!t.run) return;
  var left = Math.round((t.end - Date.now()) / 1000);
  if (left <= 0) { tmDone(); return; }
  var e = $('jt-tm');
  if (e && TAB === 'tools' && ACTIVE_TOOL === 'timer') {
    e.textContent = tmMmss(left);
    var p = $('jt-pg');
    if (p) p.setAttribute('stroke-dashoffset', 553 * (1 - left / Math.max(1, tmTot())));
  }
}
