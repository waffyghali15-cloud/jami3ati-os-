/* ============================================================================
   أداة بحث ويكيبيديا (مع الحفظ كمرجع والشرح بالذكاء)
============================================================================ */
var JW = { lang: 'ar', res: [], q: '' };

function cWiki() {
  var box = $('jt-b') || $('view');
  box.innerHTML =
    '<div class="row" style="margin-bottom:8px"><input class="in" id="jw-q" placeholder="قانون أوم، التنفس الخلوي، Entropy…" value="' + esc(JW.q) + '" onkeydown="if(event.key===\'Enter\')jwGo()"><button type="button" class="btn sm" style="flex:none" onclick="jwGo()">بحث</button></div>' +
    '<div class="row-wrap" style="margin-bottom:10px">' +
      '<button type="button" class="pill ' + (JW.lang === 'ar' ? 'on' : '') + '" onclick="jwLang(\'ar\')">العربية</button>' +
      '<button type="button" class="pill ' + (JW.lang === 'en' ? 'on' : '') + '" onclick="jwLang(\'en\')">English</button>' +
    '</div><div id="jw-r"></div>';
  JW.res.length ? jwDraw() : ($('jw-r').innerHTML = '<p class="m">يبحث في ويكيبيديا مباشرة ويعرض مقدّمة المقال.</p>');
}

function jwDraw() {
  $('jw-r').innerHTML = JW.res.map(function (p, i) {
    return '<div class="card">' + (p.thumbnail ? '<img class="jw-i" src="' + esc(p.thumbnail.source) + '">' : '') +
      '<b>' + esc(p.title) + '</b><p class="m" style="white-space:pre-line;margin:6px 0">' + esc(p.extract || '') + '</p>' +
      '<div class="row"><a class="btn g sm" target="_blank" rel="noopener" href="' + esc(p.fullurl) + '">فتح</a>' +
      '<button type="button" class="btn g sm" onclick="jwSave(' + i + ')">💾 مرجع</button>' +
      '<button type="button" class="btn sm" onclick="jwAsk(' + i + ')">✨ اشرح</button></div></div>';
  }).join('');
}

function jwLang(l) { JW.lang = l; cWiki(); }

function jwGo() {
  var q = $('jw-q').value.trim(); if (!q) return;
  JW.q = q;
  if (typeof isNetworkOnline === 'function' && !isNetworkOnline()) {
    var c0 = userLsGet('JMT_WIKI', null);
    if (c0) { JW.res = c0.res; JW.lang = c0.lang; cWiki(); toast('لا يوجد اتصال — عرض آخر بحث محفوظ'); }
    else $('jw-r').innerHTML = '<p class="m">' + esc(typeof OFFLINE_MESSAGE !== 'undefined' ? OFFLINE_MESSAGE : 'لا يوجد اتصال بالإنترنت — التطبيق يعمل حالياً في الوضع المحلي (أوفلاين). اتصل بالإنترنت لاستخدام الذكاء الاصطناعي أو المزامنة.') + '</p>';
    return;
  }
  if (/[a-z]{3,}/i.test(q) && JW.lang === 'ar') JW.lang = 'en';
  $('jw-r').innerHTML = '<p class="m">⏳ جاري البحث…</p>';
  function run(lang, again) {
    var u = 'https://' + lang + '.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=' + encodeURIComponent(q) + '&gsrlimit=6&prop=extracts|info|pageimages&exintro=1&explaintext=1&exchars=800&exlimit=max&inprop=url&piprop=thumbnail&pithumbsize=160&format=json&formatversion=2&origin=*';
    return fetch(u).then(function (r) { return r.json(); }).then(function (j) {
      var ps = (j.query && j.query.pages) || [];
      ps.sort(function (a, b) { return a.index - b.index; });
      if (!ps.length && again) { JW.lang = 'en'; return run('en', 0); }
      JW.lang = lang; JW.res = ps; userLsSet('JMT_WIKI', { q: q, lang: lang, res: ps });
      cWiki();
      if (!ps.length) $('jw-r').innerHTML = '<p class="m">لا نتائج. جرّب صياغة أخرى.</p>';
    });
  }
  run(JW.lang, JW.lang === 'ar').catch(function () {
    var c = userLsGet('JMT_WIKI', null);
    if (c) { JW.res = c.res; JW.lang = c.lang; cWiki(); toast('لا اتصال — عرض آخر بحث محفوظ'); }
    else $('jw-r').innerHTML = '<p class="m">❌ تحتاج إنترنت للبحث.</p>';
  });
}

function jwSave(i) {
  var p = JW.res[i], a = rfsList();
  a.unshift({ id: uid(), title: p.title, author: 'ويكيبيديا', subject: '', type: 'ويكيبيديا', url: p.fullurl, note: (p.extract || '').slice(0, 300), fav: 0, ts: Date.now() });
  rfsSaveList(a);
  toast('حُفظ في المراجع ✓');
}

function jwAsk(i) {
  var p = JW.res[i];
  newChat();
  chSend('اشرح لي بوضوح وتبسيط للطالب الجامعي اعتماداً على مقدّمة ويكيبيديا:\n«' + p.title + '»\n' + (p.extract || ''));
}
