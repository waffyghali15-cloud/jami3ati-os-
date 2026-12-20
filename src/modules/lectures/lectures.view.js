import { $, esc, norm, uid, iso, fld, md, shuffle, extractJsonArray } from '../../core/utils.js';
import { STATE, getData, persistData, bumpActivity, lecPages, lecText, splitPages, knownSubjects } from '../../core/store.js';
import { callAI } from '../../services/ai.service.js';
import { extractPdfPages, ocrImageSource, loadPdfJs, enhanceCanvasForOcr, loadTesseract } from '../../services/pdf.service.js';
import { openOv, closeOv, toast, ldShow, ldSet, ldHide } from '../../ui/components.js';
import { go, render } from '../../core/router.js';
import { launchQuiz } from '../tests/tests.view.js';

let lecState = {};
let lecDraftImg = null;
let camStream = null;
let CUR = { id: null, n: 1, raw: false };
let curSaveTimer = null;

export function stopCamera() {
  if (camStream) {
    camStream.getTracks().forEach((t) => t.stop());
    camStream = null;
  }
}

function subjectOptionsHtml() {
  return knownSubjects().map((s) => `<option value="${esc(s)}">`).join('');
}

export function vLectures() {
  const d = getData();
  $('view').innerHTML = `
    <div class="hd"><h2>المحاضرات</h2><span class="chip">${d.lectures.length}</span></div>
    <button class="btn" id="btn-add-lec">＋ إضافة محاضرة</button>
    <input class="in" id="lec-q" style="margin:10px 0" placeholder="🔍 بحث في المحاضرات…">
    <div id="lec-list"></div>`;
  $('btn-add-lec').onclick = () => lecForm(false);
  $('lec-q').oninput = (e) => lecSearch(e.target.value);
  lecSearch('');
}

function lecSearch(q) {
  const d = getData();
  const nq = norm(q);
  const groups = {};
  d.lectures
    .filter((l) => !nq || norm(`${l.title} ${l.subject} ${lecText(l)}`).includes(nq))
    .forEach((l) => { (groups[l.subject] = groups[l.subject] || []).push(l); });

  const html = Object.keys(groups).map((s) => `
    <h3>${esc(s)}</h3>
    ${groups[s].sort((a, b) => a.title.localeCompare(b.title, 'ar', { numeric: true })).map((l) => {
      const n = Math.max(1, lecPages(l).length);
      const m = l.maxPage || 0;
      return `
        <div class="it lec-open" data-id="${l.id}" style="cursor:pointer">
          <span class="ic">📄</span>
          <span class="grow">
            <b>${esc(l.title)}</b>
            <small>${n} صفحة${l.proof ? ' · منقّحة ✓' : ''}</small>
            <div class="bar"><i style="width:${Math.round((m / n) * 100)}%"></i></div>
          </span>
          <button class="del lec-del" data-id="${l.id}">🗑</button>
        </div>`;
    }).join('')}`).join('');

  $('lec-list').innerHTML = html || '<div class="empty"><span class="big">📂</span>لا توجد محاضرات بعد</div>';
  document.querySelectorAll('.lec-open').forEach((el) => { el.onclick = () => viewLecture(el.dataset.id); });
  document.querySelectorAll('.lec-del').forEach((el) => {
    el.onclick = (e) => { e.stopPropagation(); delLecture(el.dataset.id); };
  });
}

function readLecFields() {
  lecState.subject = $('lf-sub') ? $('lf-sub').value : (lecState.subject || '');
  lecState.title = $('lf-tit') ? $('lf-tit').value : (lecState.title || '');
  lecState.text = $('lf-ta') ? $('lf-ta').value : (lecState.text || '');
}

export function lecForm(keep = false) {
  if (!keep) { lecDraftImg = null; lecState = {}; }
  const s = lecState;
  openOv(`
    <div class="ov-head"><button class="x-btn" id="lf-close">✕</button><b>إضافة محاضرة</b></div>
    <div class="ov-body">
      ${fld('المادة *', `<input class="in" id="lf-sub" list="s-dl" value="${esc(s.subject || '')}"><datalist id="s-dl">${subjectOptionsHtml()}</datalist>`)}
      ${fld('العنوان *', `<input class="in" id="lf-tit" value="${esc(s.title || '')}">`)}
      <div class="row">
        <button class="btn g sm" id="b-pdf">📕 PDF</button>
        <button class="btn g sm" id="b-txt">📄 TXT</button>
        <button class="btn g sm" id="b-cam">📷</button>
        <button class="btn g sm" id="b-img">🖼️</button>
      </div>
      <input type="file" id="lf-pdf" accept=".pdf,application/pdf" style="display:none">
      <input type="file" id="lf-txt" accept=".txt,.md,text/plain" style="display:none">
      <input type="file" id="lf-img" accept="image/*" style="display:none">
      <div class="box" style="margin-top:10px"><small>${s.pages ? `✅ جاهز: ${s.pages.length} صفحة من «${esc(s.fname || 'PDF')}»` : 'يُنقل كل نص الـ PDF صفحةً صفحة، وتُقرأ الصفحات الممسوحة بـ OCR عالي الدقة.'}</small></div>
      <div id="lf-prev"></div>
      ${fld('أو الصق / أضف نصاً', `<textarea class="in" id="lf-ta" style="min-height:100px">${esc(s.text || '')}</textarea>`)}
      <label class="chk"><input type="checkbox" id="lf-ai" checked> تنقيح بالذكاء الاصطناعي بعد الحفظ</label>
      <button class="btn" id="lf-save">💾 حفظ المحاضرة</button>
    </div>`);

  $('lf-close').onclick = closeOv;
  $('b-pdf').onclick = () => $('lf-pdf').click();
  $('b-txt').onclick = () => $('lf-txt').click();
  $('b-cam').onclick = openCamera;
  $('b-img').onclick = () => $('lf-img').click();
  $('lf-pdf').onchange = (e) => importPdfFile(e.target);
  $('lf-txt').onchange = (e) => importTxtFile(e.target);
  $('lf-img').onchange = (e) => handleImgFile(e.target);
  $('lf-save').onclick = saveLecture;
  if (lecDraftImg) showDraftImg();
}

function importTxtFile(inp) {
  const f = inp.files[0]; inp.value = '';
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    readLecFields();
    lecState.text = ((lecState.text ? `${lecState.text}\n\n` : '') + r.result).trim();
    if (!lecState.title) lecState.title = f.name.replace(/\.[^.]+$/, '');
    lecForm(true);
    toast('تم استيراد النص ✓');
  };
  r.readAsText(f, 'UTF-8');
}

async function importPdfFile(inp) {
  const f = inp.files[0]; inp.value = '';
  if (!f) return;
  readLecFields();
  ldShow('جارٍ تحميل المحاضرة');
  try {
    const pages = await extractPdfPages(f, (p, m) => ldSet(p, m));
    lecState.pages = pages;
    lecState.fname = f.name;
    if (!lecState.title) lecState.title = f.name.replace(/\.pdf$/i, '');
    ldSet(100, 'اكتمل');
    await new Promise((r) => setTimeout(r, 300));
    ldHide();
    lecForm(true);
    toast(`تم نقل ${pages.length} صفحة كاملة ✓`);
  } catch (e) {
    ldHide();
    toast(`خطأ في قراءة PDF: ${e.message}`);
  }
}

function openCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return toast('استخدم خيار المعرض');
  readLecFields();
  openOv(`
    <div class="ov-head"><button class="x-btn" id="cam-x">✕</button><b>تصوير</b></div>
    <div class="ov-body"><div class="cam-wrap"><video id="cam-v" class="cam-video" autoplay playsinline muted></video><button class="cam-btn" id="cam-cap">📸</button></div></div>`);
  $('cam-x').onclick = () => { stopCamera(); lecForm(true); };
  $('cam-cap').onclick = capturePhoto;
  navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    .then((st) => {
      if (!$('cam-v')) { st.getTracks().forEach((t) => t.stop()); return; }
      camStream = st;
      $('cam-v').srcObject = st;
    })
    .catch(() => { lecForm(true); toast('تعذّر فتح الكاميرا'); });
}

function capturePhoto() {
  const v = $('cam-v');
  if (!v || !v.videoWidth) return;
  const c = document.createElement('canvas');
  c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  lecDraftImg = c.toDataURL('image/jpeg', 0.85);
  stopCamera();
  lecForm(true);
}

function handleImgFile(inp) {
  const f = inp.files[0]; inp.value = '';
  if (!f) return;
  const r = new FileReader();
  r.onload = () => { lecDraftImg = r.result; showDraftImg(); };
  r.readAsDataURL(f);
}

function showDraftImg() {
  const p = $('lf-prev');
  if (!p || !lecDraftImg) return;
  p.innerHTML = `<img class="lec-img" src="${lecDraftImg}"><button class="btn g sm" id="btn-ocr-img" style="margin:8px 0;width:100%">🔍 استخراج النص من الصورة (OCR)</button>`;
  $('btn-ocr-img').onclick = async () => {
    ldShow('قراءة النص من الصورة');
    try {
      const txt = await ocrImageSource(lecDraftImg, (pr, m) => ldSet(pr, m));
      readLecFields();
      lecState.text = ((lecState.text ? `${lecState.text}\n\n` : '') + txt).trim();
      ldHide();
      lecForm(true);
      toast('تم استخراج النص ✓');
    } catch (e) {
      ldHide();
      toast(`تعذّر OCR: ${e.message}`);
    }
  };
}

async function saveLecture() {
  readLecFields();
  const s = lecState;
  const ai = $('lf-ai') && $('lf-ai').checked;
  if (!(s.subject || '').trim() || !(s.title || '').trim()) return toast('أدخل المادة والعنوان');
  let pages = s.pages ? s.pages.slice() : [];
  if ((s.text || '').trim()) {
    if (pages.length) pages.push({ n: pages.length + 1, text: s.text.trim(), src: 'manual', ok: 0 });
    else pages = splitPages(s.text);
  }
  if (!pages.length && lecDraftImg) pages = [{ n: 1, text: '', src: 'manual', ok: 0 }];
  if (!pages.length) return toast('أضف نصاً أو ملفاً');

  const lec = {
    id: uid(), subject: s.subject.trim(), title: s.title.trim(), date: iso(),
    pages, img: lecDraftImg, hl: {}, chat: [], created: Date.now(), maxPage: 0, lastPage: 1, proof: false,
  };
  getData().lectures.push(lec);
  await persistData();
  closeOv();
  go('lec');
  toast('تم الحفظ والمزامنة ✓');
  if (ai) proofLecture(lec.id);
}

export async function proofText(t, isOcr) {
  const chunks = [];
  let cur = '';
  t.split('\n').forEach((x) => {
    if (cur.length + x.length > 1400 && cur) { chunks.push(cur); cur = ''; }
    cur += (cur ? '\n' : '') + x;
  });
  if (cur) chunks.push(cur);

  const sys = isOcr
    ? 'أنت مصحّح نصوص أكاديمي خبير في إعادة بناء نصوص OCR العربية والفيزيائية/العلمية المشوّهة. أعد بناء الجمل العربية والمعادلات بدقة علمية مما يمكن استنتاجه من النص، واحذف الرموز التالفة. أعد النص المصحّح فقط بلا مقدمة.'
    : 'أنت مدقق لغوي ومصحّح أخطاء استخراج PDF للمحاضرات الجامعية العربية. صحّح الحروف المشوّهة وعلامات الترقيم دون حذف أو اختصار أو إضافة. أعد النص المصحّح فقط.';

  const out = [];
  let okAll = true;
  for (const s of chunks) {
    try {
      const ans = await callAI({
        task: 'proofread',
        messages: [{ role: 'system', content: sys }, { role: 'user', content: s }],
        temperature: 0.15,
        max_tokens: 3000,
      });
      if (ans && ans.length >= 10) out.push(ans);
      else { out.push(s); okAll = false; }
    } catch {
      out.push(s);
      okAll = false;
    }
  }
  return { text: out.join('\n'), ok: okAll };
}

export async function proofLecture(id, only = null, force = false) {
  const l = getData().lectures.find((x) => x.id === id);
  if (!l) return;
  const ps = lecPages(l).filter((p) => (!only || p.n === only) && (force || !p.ok) && p.text.length > 8);
  if (!ps.length) return toast('كل الصفحات منقّحة');

  let skip = false;
  let failed = 0;
  ldShow('تنقيح المحاضرة بالذكاء الاصطناعي');
  $('ld-x').style.display = 'inline-flex';
  $('ld-x').onclick = () => { skip = true; };

  try {
    for (let i = 0; i < ps.length && !skip; i++) {
      const p = ps[i];
      ldSet((i / ps.length) * 100, `تنقيح الصفحة ${p.n} (${i + 1} من ${ps.length})`);
      const base = force && p.raw ? p.raw : p.text;
      const res = await proofText(base, p.src === 'ocr');
      if (res.ok) {
        if (res.text !== p.text) { p.raw = p.raw || base; p.text = res.text; }
        p.ok = 1;
      } else {
        p.ok = 0;
        failed++;
      }
      if (i % 3 === 2) await persistData();
    }
    l.proof = lecPages(l).every((p) => p.ok || p.text.length <= 8);
    await persistData();
    ldSet(100, failed ? `انتهى مع ${failed} صفحة لم تُنقّح` : 'اكتمل التنقيح');
    await new Promise((r) => setTimeout(r, 350));
    if (failed) toast(`⚠️ تعذّر تنقيح ${failed} صفحة`, 4000);
  } catch (e) {
    toast(`❌ ${e.message}`);
  }
  ldHide();
  if ($('pg-box')) lecPage(id, CUR.n);
  else if (STATE.tab === 'lec') vLectures();
}

export function viewLecture(id, n) {
  const l = getData().lectures.find((x) => x.id === id);
  if (!l) return;
  CUR = { id, n: n || l.lastPage || 1, raw: false };
  const N = Math.max(1, lecPages(l).length);
  openOv(`
    <div class="ov-head">
      <button class="x-btn" id="pg-close">✕</button>
      <b>${esc(l.title)}</b>
      <button class="x-btn" id="pg-del">🗑</button>
    </div>
    <div class="ov-body" id="pg-box"></div>
    <div class="pgbar">
      <button class="x-btn" id="pg-next">›</button>
      <input type="range" id="pg-r" min="1" max="${N}" value="${CUR.n}">
      <span class="tm" id="pg-n"></span>
      <button class="x-btn" id="pg-prev">‹</button>
    </div>`);
  $('pg-close').onclick = () => { closeOv(); render(); };
  $('pg-del').onclick = () => delLecture(id);
  $('pg-next').onclick = () => lecPage(id, CUR.n + 1);
  $('pg-prev').onclick = () => lecPage(id, CUR.n - 1);
  $('pg-r').oninput = (e) => lecPage(id, Number(e.target.value), true);
  lecPage(id, CUR.n);
}

function lecPage(id, n, fromSlider = false) {
  const l = getData().lectures.find((x) => x.id === id);
  if (!l || !$('pg-box')) return;
  const P = lecPages(l);
  const N = P.length;
  n = Math.max(1, Math.min(N, n));
  CUR.n = n;
  if (n > (l.maxPage || 0)) { bumpActivity(); l.maxPage = n; }
  l.lastPage = n;
  getData().lastLec = id;
  clearTimeout(curSaveTimer);
  curSaveTimer = setTimeout(() => persistData(), 700);

  const p = P[n - 1];
  const txt = CUR.raw && p.raw ? p.raw : p.text;
  const paras = txt.split('\n').filter((x) => x.trim());
  if ($('pg-r') && !fromSlider) $('pg-r').value = n;
  $('pg-n').textContent = `${n} / ${N}`;

  $('pg-box').innerHTML = `
    <div class="box">
      <b>${esc(l.subject)}</b> · <small>صفحة ${n} من ${N}${p.ok ? ' · منقّحة ✓' : ''}${p.src === 'ocr' ? ' · OCR' : ''}</small>
      <div class="row" style="margin-top:10px">
        <button class="btn sm" id="b-lchat">💬 اسأل عن المحاضرة</button>
        <button class="btn g sm" id="b-lexam">🎯 امتحان توقعي</button>
      </div>
      <div class="row" style="margin-top:8px">
        <button class="btn g sm" id="b-pall">✨ تنقيح الكل</button>
        <button class="btn g sm" id="b-pone">تنقيح الصفحة</button>
        ${p.raw ? `<button class="btn g sm" id="b-raw">${CUR.raw ? 'المنقّح' : 'الأصل'}</button>` : ''}
      </div>
      <div class="row" style="margin-top:8px">
        <button class="btn g sm" id="b-reset">🔄 تصفير التنقيح</button>
        <button class="btn g sm" id="b-reocr">🔍 إعادة OCR</button>
      </div>
    </div>
    ${l.img && n === 1 ? `<img class="lec-img" src="${esc(l.img)}">` : ''}
    ${paras.length ? paras.map((x, i) => `<div class="para ${l.hl && l.hl[`${n}:${i}`] ? 'hl' : ''}" data-idx="${i}">${esc(x)}</div>`).join('') : '<div class="empty">صفحة بلا نص</div>'}`;

  $('b-lchat').onclick = () => lecChat(id);
  $('b-lexam').onclick = () => lecExam(id);
  $('b-pall').onclick = () => proofLecture(id, null, false);
  $('b-pone').onclick = () => proofLecture(id, n, true);
  if ($('b-raw')) $('b-raw').onclick = () => { CUR.raw = !CUR.raw; lecPage(id, n); };
  $('b-reset').onclick = () => { if (p.raw) p.text = p.raw; p.ok = 0; l.proof = false; persistData().then(() => proofLecture(id, n, true)); };
  $('b-reocr').onclick = () => triggerReOcrPage(id, n);
  document.querySelectorAll('.para').forEach((el) => {
    el.onclick = () => {
      l.hl = l.hl || {};
      const k = `${n}:${el.dataset.idx}`;
      if (l.hl[k]) delete l.hl[k]; else l.hl[k] = 1;
      persistData();
      lecPage(id, n);
    };
  });
  $('pg-box').scrollTop = 0;
}

function triggerReOcrPage(id, n) {
  let inp = $('re-ocr-inp');
  if (!inp) {
    inp = document.createElement('input');
    inp.type = 'file'; inp.id = 're-ocr-inp'; inp.accept = 'image/*,.pdf,application/pdf'; inp.style.display = 'none';
    document.body.appendChild(inp);
  }
  inp.onchange = async () => {
    const f = inp.files[0]; inp.value = '';
    if (!f) return;
    const l = getData().lectures.find((x) => x.id === id);
    const p = l && lecPages(l)[n - 1];
    if (!p) return;
    ldShow(`إعادة قراءة الصفحة ${n} بالـ OCR`);
    try {
      let rawText = '';
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        ldSet(20, 'فتح ملف PDF…');
        const pdfjs = await loadPdfJs();
        const pdf = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
        if (n > pdf.numPages) throw new Error(`الملف يحتوي على ${pdf.numPages} صفحة فقط`);
        const pg = await pdf.getPage(n);
        const vp = pg.getViewport({ scale: 2.8 });
        const canvas = document.createElement('canvas');
        canvas.width = vp.width; canvas.height = vp.height;
        await pg.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        enhanceCanvasForOcr(canvas);
        ldSet(55, 'تشغيل OCR…');
        const T = await loadTesseract();
        rawText = ((await T.recognize(canvas, 'ara+eng')).data.text || '').trim();
      } else {
        const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
        rawText = await ocrImageSource(url, (pr, m) => ldSet(pr, m));
      }
      if (!rawText) throw new Error('لم يُعثر على نص واضح');
      p.raw = rawText; p.text = rawText; p.src = 'ocr'; p.ok = 0; l.proof = false;
      ldSet(80, 'تنقيح النص بالذكاء الاصطناعي…');
      const pr = await proofText(rawText, true);
      if (pr.ok) { p.text = pr.text; p.ok = 1; }
      await persistData();
      ldHide();
      lecPage(id, n);
      toast(pr.ok ? 'تمت إعادة القراءة والتنقيح ✓' : 'تمت القراءة بالـ OCR');
    } catch (e) {
      ldHide();
      toast(`❌ ${e.message}`);
    }
  };
  inp.click();
}

function delLecture(id) {
  if (!confirm('حذف هذه المحاضرة؟')) return;
  const d = getData();
  d.lectures = d.lectures.filter((l) => l.id !== id);
  d.myQuestions = d.myQuestions.filter((q) => q.lecId !== id);
  persistData().then(() => { closeOv(); toast('تم الحذف'); render(); });
}

function lecCtx(l, q) {
  const words = norm(q).split(/\s+/).filter((x) => x.length > 2);
  return lecPages(l)
    .map((p) => {
      const h = norm(p.text);
      const s = words.reduce((a, x) => a + (h.includes(x) ? 1 : 0), 0) + (p.n === CUR.n ? 1.5 : 0);
      return { p, s };
    })
    .sort((a, b) => b.s - a.s)
    .slice(0, 4)
    .sort((a, b) => a.p.n - b.p.n)
    .map((x) => `[صفحة ${x.p.n}]\n${x.p.text.slice(0, 2600)}`)
    .join('\n\n');
}

function lecChat(id) {
  const l = getData().lectures.find((x) => x.id === id);
  if (!l) return;
  l.chat = l.chat || [];
  openOv(`
    <div class="ov-head"><button class="x-btn" id="lc-back">›</button><b>${esc(l.title)}</b></div>
    <div class="ov-body" id="lc-box"></div>
    <div class="cmp"><textarea id="lc-in" rows="1" placeholder="اسأل عن هذه المحاضرة…"></textarea><button class="snd" id="lc-send">↑</button></div>`);
  $('lc-back').onclick = () => viewLecture(id, CUR.n);
  $('lc-send').onclick = () => lecSend(id);
  $('lc-in').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); lecSend(id); } };
  drawLc(l);
}

function drawLc(l) {
  const b = $('lc-box');
  if (!b) return;
  b.innerHTML = (l.chat.length
    ? l.chat.map((m) => (m.role === 'user' ? `<div class="msg me">${esc(m.content)}</div>` : `<div class="am">${md(m.content)}</div>`)).join('')
    : `<div class="empty"><span class="mk" style="font-size:34px">✻</span><br>اسألني أي شيء عن «${esc(l.title)}» — أجيب من نصها فقط.</div>
       <div class="sug">
         <button class="btn g lc-sug" data-q="اشرح لي الصفحة ${CUR.n} بالتفصيل">اشرح الصفحة الحالية</button>
         <button class="btn g lc-sug" data-q="لخّص المحاضرة كاملة في نقاط مرتبة">لخّص المحاضرة</button>
         <button class="btn g lc-sug" data-q="ما أهم النقاط التي يُتوقع أن تأتي في الامتحان من هذه المحاضرة؟">أهم نقاط الامتحان</button>
       </div>`) + (STATE.aiBusy ? '<div class="typing"><i></i><i></i><i></i></div>' : '');
  b.scrollTop = b.scrollHeight;
  document.querySelectorAll('.lc-sug').forEach((btn) => { btn.onclick = () => lecSend(l.id, btn.dataset.q); });
}

async function lecSend(id, txt) {
  const l = getData().lectures.find((x) => x.id === id);
  const inp = $('lc-in');
  const q = txt || (inp ? inp.value.trim() : '');
  if (!l || !q || STATE.aiBusy) return;
  if (inp) inp.value = '';
  l.chat.push({ role: 'user', content: q });
  STATE.aiBusy = true;
  drawLc(l);
  try {
    const sys = `أنت مساعد خاص بمحاضرة جامعية واحدة: «${l.title}» (${l.subject}). أجب حصراً من نص المحاضرة المرفق أدناه. إن لم تجد الجواب فقل: «هذا غير موجود في نص المحاضرة». اذكر رقم الصفحة عند الاستشهاد.\n\nنص المحاضرة:\n${lecCtx(l, q)}`;
    const ans = await callAI({
      task: 'chat',
      messages: [{ role: 'system', content: sys }, ...l.chat.slice(-10).map((m) => ({ role: m.role, content: m.content }))],
      temperature: 0.2,
    });
    l.chat.push({ role: 'assistant', content: ans });
  } catch (e) {
    l.chat.push({ role: 'assistant', content: `❌ ${e.message}` });
  }
  STATE.aiBusy = false;
  await persistData();
  drawLc(l);
}

export async function genQuestionsForLecture(l, n, onP) {
  const P = lecPages(l).filter((p) => p.text.length > 20);
  const segs = [];
  let c = [];
  let len = 0;
  P.forEach((p) => {
    if (len + p.text.length > 5500 && c.length) { segs.push(c); c = []; len = 0; }
    c.push(p); len += p.text.length;
  });
  if (c.length) segs.push(c);
  const picked = segs.length > n ? shuffle(segs).slice(0, n) : segs;
  const sl = picked.map((s) => s.reduce((b, p) => b + p.text.length, 0));
  const tot = sl.reduce((a, b) => a + b, 0) || 1;
  const all = [];

  for (let i = 0; i < picked.length; i++) {
    const k = Math.max(1, Math.round((n * sl[i]) / tot));
    if (onP) onP(i, picked.length);
    const txt = picked[i].map((p) => `[صفحة ${p.n}]\n${p.text}`).join('\n\n');
    const raw = await callAI({
      task: 'quiz',
      messages: [
        { role: 'system', content: `أنت أستاذ جامعي صارم. من نص «${l.title}» (${l.subject}) فقط، ولّد ${k} أسئلة اختيار من متعدد صعبة بمموّهات قوية. صنّف الأهمية: imp=3 الأهم، 2 مهم، 1 محتمل. أرجع JSON فقط: [{"q":"","o":["","","",""],"a":0,"e":"تعليل","imp":3,"pg":1,"t":"الموضوع"}]` },
        { role: 'user', content: txt },
      ],
      temperature: 0.35,
      max_tokens: 3000,
    });
    try {
      extractJsonArray(raw).forEach((x) => {
        if (!x || !x.q || !Array.isArray(x.o) || x.o.length < 3) return;
        const a = parseInt(x.a, 10);
        if (!(a >= 0 && a < x.o.length)) return;
        all.push({
          id: uid(), lecId: l.id, subject: l.subject, lec: l.title,
          q: String(x.q), o: x.o.map(String), a, e: String(x.e || ''),
          imp: Math.min(3, Math.max(1, parseInt(x.imp, 10) || 2)), pg: x.pg, t: String(x.t || ''),
        });
      });
    } catch { /* ignore malformed chunk */ }
  }
  if (!all.length) throw new Error('لم يتم توليد أسئلة');
  return all;
}

function lecExam(id) {
  openOv(`
    <div class="ov-head"><button class="x-btn" id="ex-back">›</button><b>امتحان توقعي</b></div>
    <div class="ov-body">
      <div class="box"><small>أسئلة صعبة تُولَّد من نص هذه المحاضرة وحدها، مصنّفة بحسب الأهمية.</small></div>
      ${fld('عدد الأسئلة', '<select class="in" id="ex-n"><option>5</option><option selected>10</option><option>15</option><option>20</option></select>')}
      <button class="btn" id="ex-run">⚡ ولّد الامتحان</button>
    </div>`);
  $('ex-back').onclick = () => viewLecture(id, CUR.n);
  $('ex-run').onclick = async () => {
    const l = getData().lectures.find((x) => x.id === id);
    const n = Number($('ex-n').value);
    closeOv();
    ldShow('توليد امتحان توقعي');
    try {
      const qs = await genQuestionsForLecture(l, n, (i, t) => ldSet((i / t) * 100, `تحليل الجزء ${i + 1} من ${t}`));
      getData().myQuestions.push(...qs);
      await persistData();
      ldHide();
      launchQuiz(l.title, qs, l.subject);
    } catch (e) {
      ldHide();
      toast(`❌ ${e.message}`);
      viewLecture(id, CUR.n);
    }
  };
}
