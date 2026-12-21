import { getSupabase } from './config/supabase.js';
import { IDB } from './core/idb.js';
import { registerSyncHook } from './core/store.js';
import { scheduleCloudSync } from './services/sync.service.js';
import { applyTheme, setOverlayCloseHandler } from './ui/components.js';
import { stopCamera } from './modules/lectures/lectures.view.js';
import { showAuth, finishAuthSession } from './modules/auth/auth.view.js';

applyTheme();
registerSyncHook(scheduleCloudSync);
setOverlayCloseHandler(stopCamera);

async function boot() {
  await IDB.init();
  const sb = getSupabase();
  if (sb) {
    const { data } = await sb.auth.getSession();
    const s = data && data.session;
    if (s && s.user) {
      const u = s.user;
      const m = u.user_metadata || {};
      await finishAuthSession({
        id: u.id, email: u.email, name: m.name || u.email.split('@')[0],
        year: m.year || '', uni: m.uni || '', fac: m.fac || '', maj: m.maj || '', goal: m.goal || 85,
      });
      return;
    }
  }
  showAuth();
}

boot();
