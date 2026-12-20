import { getSupabase } from '../../config/supabase.js';
import { $, esc } from '../../core/utils.js';
import { STATE } from '../../core/store.js';
import { hydrateFromCloud } from '../../services/sync.service.js';
import { closeOv, toast } from '../../ui/components.js';
import { enterApp } from '../../core/router.js';

let authMode = 'login';

function aErr(m) {
  const e = $('aerr');
  e.textContent = m;
  e.style.display = 'block';
  $('aok').style.display = 'none';
}

function aOk(m) {
  const e = $('aok');
  e.textContent = m;
  e.style.display = 'block';
  $('aerr').style.display = 'none';
}

export function showAuth() {
  $('nav').style.display = 'none';
  $('ai-fab').style.display = 'none';
  const isL = authMode === 'login';
  $('view').innerHTML = `
    <div class="auth-wrap">
      <div class="logo">🎓</div>
      <h2 style="text-align:center">جامعتي OS</h2>
      <p class="m" style="text-align:center;margin-bottom:16px">رفيقك الأكاديمي الذكي مع مزامنة سحابية وبوابة آمنة</p>
      <div class="seg">
        <button class="${isL ? 'on' : ''}" id="tab-login">تسجيل الدخول</button>
        <button class="${isL ? '' : 'on'}" id="tab-signup">إنشاء حساب</button>
      </div>
      <div class="err" id="aerr"></div>
      <div class="ok-msg" id="aok"></div>
      ${isL ? `
        <div class="field"><label>البريد الإلكتروني</label><input class="in" id="l-email" type="email" placeholder="name@example.com"></div>
        <div class="field"><label>كلمة المرور</label><input class="in" id="l-pass" type="password" placeholder="••••••••"></div>
      ` : `
        <div class="field"><label>الاسم الكامل *</label><input class="in" id="s-name" placeholder="اسمك الكامل"></div>
        <div class="field"><label>البريد الإلكتروني *</label><input class="in" id="s-email" type="email" placeholder="name@example.com"></div>
        <div class="row">
          <div class="field"><label>السنة الدراسية *</label>
            <select class="in" id="s-year">
              <option value="">اختر…</option>
              <option>السنة الأولى</option><option>السنة الثانية</option><option>السنة الثالثة</option>
              <option>السنة الرابعة</option><option>السنة الخامسة</option><option>دراسات عليا</option>
            </select>
          </div>
          <div class="field"><label>المعدل المستهدف %</label><input class="in" id="s-goal" type="number" min="50" max="100" value="85"></div>
        </div>
        <div class="row">
          <div class="field"><label>الجامعة</label><input class="in" id="s-uni" placeholder="اسم الجامعة"></div>
          <div class="field"><label>الكلية</label><input class="in" id="s-fac" placeholder="اسم الكلية"></div>
        </div>
        <div class="field"><label>التخصص</label><input class="in" id="s-maj" placeholder="تخصصك الجامعي"></div>
        <div class="row">
          <div class="field"><label>كلمة المرور * (6+)</label><input class="in" id="s-pass" type="password"></div>
          <div class="field"><label>تأكيد المرور *</label><input class="in" id="s-pass2" type="password"></div>
        </div>
      `}
      <button class="btn" id="auth-btn">${isL ? 'تسجيل الدخول' : 'إنشاء الحساب'}</button>
    </div>`;

  $('tab-login').onclick = () => { authMode = 'login'; showAuth(); };
  $('tab-signup').onclick = () => { authMode = 'signup'; showAuth(); };
  $('auth-btn').onclick = isL ? doLogin : doSignup;
}

export async function finishAuthSession(userObj) {
  STATE.user = userObj;
  await hydrateFromCloud(userObj);
  enterApp();
}

async function doLogin() {
  const email = ($('l-email').value || '').trim().toLowerCase();
  const password = $('l-pass').value || '';
  if (!email || !password) return aErr('أدخل البريد الإلكتروني وكلمة المرور');
  const sb = getSupabase();
  if (!sb) return aErr('تعذّر تهيئة الاتصال السحابي');
  $('auth-btn').disabled = true;
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) { $('auth-btn').disabled = false; return aErr('بيانات الدخول غير صحيحة أو الحساب غير مؤكد'); }
  const u = data.user;
  const m = u.user_metadata || {};
  await finishAuthSession({
    id: u.id, email: u.email, name: m.name || email.split('@')[0],
    year: m.year || '', uni: m.uni || '', fac: m.fac || '', maj: m.maj || '', goal: m.goal || 85,
  });
}

async function doSignup() {
  const name = $('s-name').value.trim();
  const email = ($('s-email').value || '').trim().toLowerCase();
  const year = $('s-year').value;
  const uni = $('s-uni').value.trim();
  const fac = $('s-fac').value.trim();
  const maj = $('s-maj').value.trim();
  const goal = parseInt($('s-goal').value, 10) || 85;
  const pw = $('s-pass').value;
  const pw2 = $('s-pass2').value;

  if (!name) return aErr('أدخل الاسم الكامل');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return aErr('أدخل بريداً إلكترونياً صحيحاً');
  if (!year) return aErr('اختر السنة الدراسية');
  if (pw.length < 6) return aErr('كلمة المرور 6 أحرف على الأقل');
  if (pw !== pw2) return aErr('كلمتا المرور غير متطابقتين');

  const sb = getSupabase();
  if (!sb) return aErr('تعذّر تهيئة الاتصال السحابي');
  $('auth-btn').disabled = true;

  const { data, error } = await sb.auth.signUp({
    email, password: pw,
    options: { data: { name, year, uni, fac, maj, goal } },
  });
  if (error) { $('auth-btn').disabled = false; return aErr(error.message); }
  if (!data.session) {
    $('auth-btn').disabled = false;
    return aOk('تم إنشاء الحساب! تحقق من بريدك الإلكتروني لتأكيد الحساب ثم سجل الدخول.');
  }
  await finishAuthSession({ id: data.user.id, email: data.user.email, name, year, uni, fac, maj, goal });
}

export async function logout() {
  const sb = getSupabase();
  if (sb) await sb.auth.signOut();
  STATE.user = null;
  STATE.data = null;
  closeOv();
  toast('تم تسجيل الخروج');
  showAuth();
}
