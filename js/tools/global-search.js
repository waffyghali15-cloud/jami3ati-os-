/* ============================================================================
   البحث الشامل الفوري (Global Search) — v64
   يبحث في المحاضرات، البطاقات، بنك الأسئلة، دفتر الأخطاء، المحادثات، الواجبات، المراجع، والمقارنات
============================================================================ */
var _gsLastQ = '';

function _gsTokens(nq) {
  return String(nq || '').split(/\s+/).filter(Boolean).map(function (t) {
    return (t.length >= 5 && t.indexOf('ال') === 0) ? t.slice(2) : t;
  });
}

function _gsMatches(hay, nq, tokens) {
  var nh = norm(hay);
  if (!nh) return false;
  if (nh.indexOf(nq) > -1) return true;
  if (!tokens.length) return false;
  for (var i = 0; i < tokens.length; i++) {
    if (nh.indexOf(tokens[i]) < 0) return false;
  }
  return true;
}

function _gsSnippet(text, nq, maxLen) {
  var raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  maxLen = maxLen || 110;
  var nRaw = norm(raw);
  var idx = nRaw.indexOf(nq);
  if (idx < 0) {
    var toks = _gsTokens(nq);
    for (var ti = 0; ti < toks.length; ti++) {
      var found = nRaw.indexOf(toks[ti]);
      if (found > -1) { idx = found; break; }
    }
  }
  if (idx < 0) return raw.slice(0, maxLen) + (raw.length > maxLen ? '…' : '');
  var start = Math.max(0, idx - 32);
  var end = Math.min(raw.length, idx + nq.length + (maxLen - 32));
  return (start > 0 ? '…' : '') + raw.slice(start, end) + (end < raw.length ? '…' : '');
}

function globalSearch(query, opts) {
  opts = opts || {};
  var limit = Math.max(1, +opts.perGroup || 6);
  var q = String(query || '').trim();
  var nq = norm(q);
  if (nq.length < 2) return { query: q, total: 0, groups: [] };
  var toks = _gsTokens(nq);

  var d = getData();
  var groups = [];
  function pushGroup(key, label, items) {
    if (!items.length) return;
    groups.push({ key: key, label: label, count: items.length, items: items.slice(0, limit) });
  }

  // 1. المحاضرات (عنوان + ملخص + صفحات)
  var lecHits = [];
  (d.lectures || []).forEach(function (l) {
    var titleHit = _gsMatches((l.title || '') + ' ' + (l.subject || ''), nq, toks);
    var sumHit = _gsMatches(l.summary || '', nq, toks);
    var pageHit = null;
    var pgs = Array.isArray(l.pages) ? l.pages : [];
    for (var i = 0; i < pgs.length; i++) {
      if (_gsMatches(pgs[i].text || '', nq, toks)) { pageHit = pgs[i]; break; }
    }
    if (titleHit || sumHit || pageHit) {
      lecHits.push({
        type: 'lec',
        id: l.id,
        page: pageHit ? (+pageHit.n || 1) : 1,
        title: l.title || 'محاضرة',
        meta: (l.subject || 'عام') + (pageHit ? ' · ص ' + pageHit.n : (sumHit ? ' · ملخص' : '')),
        snippet: pageHit ? _gsSnippet(pageHit.text, nq) : (sumHit ? _gsSnippet(l.summary, nq) : '')
      });
    }
  });
  pushGroup('lectures', 'المحاضرات', lecHits);

  // 2. بطاقات FSRS
  var cardHits = [];
  (d.cards || []).forEach(function (c) {
    if (_gsMatches((c.q || '') + ' ' + (c.a || '') + ' ' + (c.subject || ''), nq, toks)) {
      cardHits.push({
        type: 'card',
        id: c.id,
        title: _gsSnippet(c.q, nq, 80),
        meta: c.subject || 'بطاقات FSRS',
        snippet: _gsSnippet(c.a, nq, 90)
      });
    }
  });
  pushGroup('cards', 'البطاقات', cardHits);

  // 3. بنك الأسئلة
  var qHits = [];
  (d.myQuestions || []).forEach(function (x) {
    var hay = (x.q || '') + ' ' + (x.e || x.explanation || '') + ' ' + ((x.o || x.options || []).join(' ')) + ' ' + (x.subject || '');
    if (_gsMatches(hay, nq, toks)) {
      qHits.push({
        type: 'question',
        title: _gsSnippet(x.q, nq, 90),
        meta: x.subject || 'بنك الأسئلة',
        snippet: _gsSnippet(x.e || x.explanation || '', nq, 85)
      });
    }
  });
  pushGroup('questions', 'بنك الأسئلة', qHits);

  // 4. دفتر أخطائي
  var errHits = [];
  (d.errorLog || []).forEach(function (x) {
    if (_gsMatches((x.q || '') + ' ' + (x.e || '') + ' ' + (x.correctText || '') + ' ' + (x.subject || ''), nq, toks)) {
      errHits.push({
        type: 'error',
        subject: x.subject || '',
        title: _gsSnippet(x.q, nq, 85),
        meta: (x.subject || 'دفتر أخطائي') + (x.resolved ? ' · متقن' : (x.blindSpot ? ' · خطأ واثق' : ' · مفتوح')),
        snippet: x.correctText ? ('الصحيح: ' + x.correctText) : ''
      });
    }
  });
  pushGroup('errors', 'دفتر أخطائي', errHits);

  // 5. المحادثات
  var chatHits = [];
  (d.chats || []).forEach(function (ch) {
    var titleHit = _gsMatches((ch.title || '') + ' ' + (ch.subject || ''), nq, toks);
    var msgMatch = null;
    var msgs = Array.isArray(ch.messages) ? ch.messages : [];
    for (var i = 0; i < msgs.length; i++) {
      if (msgs[i] && _gsMatches(msgs[i].content || '', nq, toks)) { msgMatch = msgs[i].content; break; }
    }
    if (titleHit || msgMatch) {
      chatHits.push({
        type: 'chat',
        id: ch.id,
        title: ch.title || 'محادثة',
        meta: ch.subject || 'المحادثات',
        snippet: msgMatch ? _gsSnippet(msgMatch, nq, 95) : ''
      });
    }
  });
  pushGroup('chats', 'المحادثات', chatHits);

  // 6. جداول المقارنة المحفوظة
  var cmpHits = [];
  (d.comparisons || []).forEach(function (t) {
    var hay = (t.title || '') + ' ' + (t.subject || '') + ' ' + ((t.columns || []).join(' ')) + ' ' +
      ((t.rows || []).map(function (r) { return Array.isArray(r) ? r.join(' ') : ''; }).join(' '));
    if (_gsMatches(hay, nq, toks)) {
      cmpHits.push({
        type: 'compare',
        id: t.id,
        title: t.title || 'جدول مقارنة',
        meta: (t.subject || 'مقارنات') + ' · ' + ((t.rows || []).length) + ' صفوف',
        snippet: _gsSnippet(t.takeaway || '', nq, 90)
      });
    }
  });
  pushGroup('comparisons', 'جداول المقارنة', cmpHits);

  // 7. الواجبات والامتحانات
  var taskHits = [];
  (d.hw || []).forEach(function (h) {
    if (_gsMatches((h.title || '') + ' ' + (h.subject || '') + ' ' + (h.note || ''), nq, toks)) {
      taskHits.push({
        type: 'hw',
        title: h.title || 'واجب',
        meta: (h.subject || 'واجبات') + (h.done ? ' · منجز' : (h.due ? ' · ' + h.due : '')),
        snippet: h.note ? _gsSnippet(h.note, nq, 80) : ''
      });
    }
  });
  (d.exams || []).forEach(function (e) {
    if (_gsMatches((e.subject || '') + ' ' + (e.kind || '') + ' ' + (e.hall || ''), nq, toks)) {
      taskHits.push({
        type: 'exam',
        subject: e.subject || '',
        title: (e.kind || 'امتحان') + ' · ' + (e.subject || ''),
        meta: (e.date || '') + (e.hall ? ' · ' + e.hall : ''),
        snippet: ''
      });
    }
  });
  pushGroup('tasks', 'الواجبات والامتحانات', taskHits);

  // 8. المراجع والكتب
  var refs = (typeof userLsGet === 'function') ? (userLsGet('JMT_RF', []) || []) : [];
  var refHits = [];
  refs.forEach(function (r) {
    if (r && _gsMatches((r.title || '') + ' ' + (r.author || '') + ' ' + (r.subject || '') + ' ' + (r.note || ''), nq, toks)) {
      refHits.push({
        type: 'ref',
        title: r.title || 'مرجع',
        meta: [r.author, r.subject].filter(Boolean).join(' · ') || 'المراجع',
        snippet: r.note ? _gsSnippet(r.note, nq, 85) : ''
      });
    }
  });
  pushGroup('refs', 'المراجع والكتب', refHits);

  var total = groups.reduce(function (s, g) { return s + g.count; }, 0);
  return { query: q, total: total, groups: groups };
}

function gsOpenItem(type, idOrSubj, page) {
  forceCloseOv();
  if (type === 'lec') viewLecture(idOrSubj, +page || 1);
  else if (type === 'chat') openChat(idOrSubj);
  else if (type === 'card') openTool('cards');
  else if (type === 'question') openTool('tests');
  else if (type === 'error') openErrorLog(idOrSubj || '');
  else if (type === 'compare') {
    if (typeof _cmpViewId !== 'undefined') _cmpViewId = idOrSubj;
    openTool('compare');
  } else if (type === 'hw') openTool('hw');
  else if (type === 'exam' && typeof openSubjectScheduleTab === 'function' && idOrSubj) openSubjectScheduleTab(idOrSubj);
  else if (type === 'ref') openTool('refs');
}

function gsRenderResults(q) {
  _gsLastQ = q;
  var box = $('gs-res');
  if (!box) return;
  if (norm(String(q || '').trim()).length < 2) {
    box.innerHTML = '<div class="empty" style="padding:26px 12px">اكتب حرفين على الأقل للبحث في كل محاضراتك وبطاقاتك وأخطائك ومحادثاتك ومراجعك.</div>';
    return;
  }
  var res = globalSearch(q, { perGroup: 8 });
  if (!res.total) {
    box.innerHTML = '<div class="empty" style="padding:26px 12px">لا توجد نتائج مطابقة لـ «' + esc(q) + '»</div>';
    return;
  }
  box.innerHTML =
    '<small class="m" style="display:block;margin-bottom:8px">' + res.total + ' نتيجة عبر ' + res.groups.length + ' أقسام</small>' +
    res.groups.map(function (g) {
      return '<div class="sec-lbl" style="margin-top:12px"><span>' + esc(g.label) + '</span><span>' + g.count + '</span></div>' +
        g.items.map(function (it) {
          var target = it.id || it.subject || '';
          return '<button type="button" class="gs-item" onclick="gsOpenItem(\'' + esc(it.type) + '\',decodeURIComponent(\'' + ea(target) + '\'),' + (+it.page || 1) + ')">' +
            '<b>' + esc(it.title) + '</b>' +
            '<small class="gs-meta">' + esc(it.meta) + '</small>' +
            (it.snippet ? '<small class="gs-snip">' + esc(it.snippet) + '</small>' : '') +
          '</button>';
        }).join('');
    }).join('');
}

function openGlobalSearch(preset) {
  var q = preset != null ? String(preset) : _gsLastQ;
  openOv(
    '<div class="ov-head"><button type="button" class="x-btn danger" onclick="forceCloseOv()">✕ خروج</button><b>البحث الشامل</b></div>' +
    '<div class="ov-body">' +
      '<input id="gs-in" class="in" type="search" placeholder="ابحث في المحاضرات، البطاقات، الأسئلة، الأخطاء…" value="' + esc(q) + '" oninput="gsRenderResults(this.value)" style="margin-bottom:10px">' +
      '<div id="gs-res"></div>' +
    '</div>'
  );
  gsRenderResults(q);
  setTimeout(function () { var el = $('gs-in'); if (el) el.focus(); }, 40);
}

if (typeof window !== 'undefined') {
  window.globalSearch = globalSearch;
  window.openGlobalSearch = openGlobalSearch;
  window.gsOpenItem = gsOpenItem;
}
