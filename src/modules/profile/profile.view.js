import { $, esc } from '../../core/utils.js';
import { STATE, getData } from '../../core/store.js';
import { pushAllToCloud } from '../../services/sync.service.js';
import { toggleTheme, toast } from '../../ui/components.js';
import { logout } from '../auth/auth.view.js';
import { render } from '../../core/router.js';

export function vProfile() {
  const u = STATE.user;
  const d = getData();
  const theme = document.documentElement.getAttribute('data-theme');
  $('view').innerHTML = `
    <div class="hd"><div><h2>${esc(u.name)}</h2><small>${esc(u.email)}</small></div><span class="tag g">سحابي</span></div>
    <div class="stat3">
      <div><b>${d.lectures.length}</b>محاضرة</div>
      <div><b>${d.chats.length}</b>محادثة</div>
      <div><b>${d.myQuestions.length}</b>سؤال</div>
    </div>
    <button class="set" id="p-sync"><span class="ic">☁️</span><span class="grow">مزامنة سحابية فورية<small>حفظ كامل البيانات على جداول Supabase</small></span></button>
    <div class="set"><span class="ic">${theme === 'dark' ? '🌙' : '☀️'}</span><span class="grow">الوضع الداكن</span><label class="switch"><input type="checkbox" id="p-th" ${theme === 'dark' ? 'checked' : ''}><span class="sw"></span></label></div>
    <button class="set" id="p-out"><span class="ic">🚪</span><span class="grow">تسجيل الخروج</span></button>`;

  $('p-sync').onclick = async () => { await pushAllToCloud(); toast('تمت المزامنة السحابية ✓'); };
  $('p-th').onchange = () => toggleTheme(render);
  $('p-out').onclick = () => logout();
}
