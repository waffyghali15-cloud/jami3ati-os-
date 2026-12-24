/* خط التفكيك الذري بضغطة واحدة (مفاهيم + ملخص + بطاقات + أسئلة بطلب واحد) */
var StudyPipeline = (function () {
  var _busy = {};
  function buildText(l) {
    var pgs = (typeof lecPages === 'function') ? lecPages(l) : (l.pages || []), out = [], tot = 0;
    for (var i = 0; i < pgs.length; i++) {
      var t = String(typeof pgs[i] === 'string' ? pgs[i] : (pgs[i] && pgs[i].text) || '').replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '').trim();
      if (!t) continue;
      var ch = '[ص ' + (i + 1) + ']\n' + t + '\n';
      if (tot + ch.length > 14000) { out.push(ch.slice(0, Math.max(200, 14000 - tot))); break; }
      out.push(ch); tot += ch.length;
    }
    return out.join('\n');
  }
  function parseJson(raw) {
    var s = String(raw || '').replace(/```json|```/gi, '').trim(), a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a > -1 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch (e) {} }
    return (typeof salvageJsonObjects === 'function' && salvageJsonObjects(s)[0]) || null;
  }
  async function analyzeLecture(id) {
    var d = getData(), l = (d.lectures || []).find(function (x) { return x.id === id; });
    if (!l) throw new Error('المحاضرة غير موجودة');
    if (_busy[id]) throw new Error('التلخيص قيد التنفيذ بالفعل');
    var body = buildText(l);
    if (body.length < 40 && l.pdfId && typeof VisionOcr !== 'undefined' && VisionOcr.ensureText) {
      await VisionOcr.ensureText(l, 'all', function (p, m) { toast(m, 1800); });
      body = buildText(l);
    }
    if (body.length < 40) throw new Error('النص قصير جداً — استخرج النص (OCR) أولاً');
    _busy[id] = true;
    try {
      var hlCtx = (typeof getLectureHighlightedContext === 'function') ? getLectureHighlightedContext(l, 2200) : { count: 0, text: '' };
      var hlRule = hlCtx.count ? ' أعطِ الأولوية القصوى للمقاطع والملاحظات التي علّمها الطالب بنفسه ضمن الملخص والبطاقات والأسئلة.' : '';
      var sys = 'أنت أستاذ جامعي مختص. أرجع JSON صالحاً فقط بلا أي نص خارجه:\n{"summary":"ملخص بـ 4 أسطر","concepts":[{"title":"المفهوم","explanation":"شرح موجز","pageRef":1,"importance":3}],"cards":[{"q":"سؤال","a":"جواب"}],"questions":[{"q":"سؤال امتحاني","options":["أ","ب","ج","د"],"answer":0,"explanation":"تعليل"}]}\nالشروط: 5-8 مواضيع رئيسية، 6 بطاقات، 5 أسئلة، وأرقام الصفحات مطابقة لـ [ص N].' + hlRule;
      var raw = await callGroqMessages([{ role: 'system', content: sys }, { role: 'user', content: 'العنوان: ' + l.title + '\n\n' + (hlCtx.text ? (hlCtx.text + '\n\n') : '') + body }], 0.2, 3800, {});
      var p = parseJson(raw);
      if (!p || !Array.isArray(p.concepts)) throw new Error('تعذّر قراءة JSON — أعد المحاولة');
      var subj = l.subject || l.subj || '', nowMs = Date.now();
      if (p.summary) l.summary = String(p.summary).trim();
      MasteryEngine.upsertConcepts(subj, l.id, p.concepts);
      d.cards = d.cards || [];
      (p.cards || []).forEach(function (c, i) {
        if (!c || !c.q || !c.a || d.cards.some(function (x) { return x.q === c.q && (x.subject || x.subj) === subj; })) return;
        d.cards.push({ id: 'fc_' + nowMs + '_' + i, subject: subj, lecId: l.id, q: String(c.q).trim(), a: String(c.a).trim(), s: 0.5, d: 5, stability: 0.5, difficulty: 5, reps: 0, lapses: 0, due: nowMs });
      });
      d.myQuestions = d.myQuestions || [];
      (p.questions || []).forEach(function (q, i) {
        if (!q || !q.q || !Array.isArray(q.options) || q.options.length < 2 || d.myQuestions.some(function (x) { return x.q === q.q && (x.subject || x.subj) === subj; })) return;
        var opts = q.options.slice(0, 4), rawAns = parseInt(q.answer, 10), ans = (rawAns >= 0 && rawAns < opts.length) ? rawAns : 0, exp = String(q.explanation || '').trim();
        d.myQuestions.push({ id: 'mq_' + nowMs + '_' + i, lecId: l.id, subject: subj, lec: l.title, q: String(q.q).trim(), o: opts, a: ans, e: exp, options: opts, answer: ans, explanation: exp, imp: 2 });
      });
      await persistData();
      return { concepts: p.concepts.length, cards: (p.cards || []).length, questions: (p.questions || []).length };
    } finally { delete _busy[id]; }
  }
  async function runUi(id, cb) {
    toast('جارٍ استخراج أهم مواضيع وأسئلة المحاضرة...', 3500);
    try {
      var r = await analyzeLecture(id);
      toast('تم: ' + r.concepts + ' مفاهيم · ' + r.cards + ' بطاقات · ' + r.questions + ' أسئلة', 4000);
      if (typeof cb === 'function') cb(r);
    } catch (e) { toast('❌ ' + ((e && e.message) ? e.message : 'تعذّر الاتصال بخدمة الذكاء'), 4500); }
  }
  return { analyzeLecture: analyzeLecture, runUi: runUi };
})();
