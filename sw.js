const CACHE_NAME = 'jami3ati-v118';
const RUNTIME_CACHE = 'jami3ati-runtime-v1';
const RUNTIME_HOSTS = new Set([
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdn.jsdelivr.net',
  'cdnjs.cloudflare.com'
]);
/* أصول محلية ثقيلة تُخزَّن وقت التشغيل فقط (Runtime Cache-First) ولا تُحمَّل في Precache الأولي */
const RUNTIME_LOCAL_PATHS = [
  '/assets/vendor/mermaid.min.js'
];
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './favicon.svg',
  './icon-192.png',
  './icon-512.png',
  './assets/art/hero-sanctuary.jpg',
  './assets/art/auth-library.jpg',
  './assets/art/tools-atelier.jpg',
  './assets/art/empty-desk.jpg',
  './assets/art/portal-subjects.jpg',
  './assets/art/portal-assistant.jpg',
  './assets/art/portal-profile.jpg',
  './assets/art/portal-podcast.jpg',
  './assets/art/cat-study.jpg',
  './assets/art/cat-plan.jpg',
  './assets/art/cat-studio.jpg',
  './assets/art/cat-focus.jpg',
  './assets/icons/3d/avatar-student.webp',
  './assets/icons/3d/brand-logo.webp',
  './assets/icons/3d/lec-camera.webp',
  './assets/icons/3d/lec-folder.webp',
  './assets/icons/3d/lec-note.webp',
  './assets/icons/3d/lib-audio.webp',
  './assets/icons/3d/lib-bookmark.webp',
  './assets/icons/3d/lib-pdf.webp',
  './assets/icons/3d/nav-assistant.webp',
  './assets/icons/3d/nav-library.webp',
  './assets/icons/3d/nav-profile.webp',
  './assets/icons/3d/nav-subjects.webp',
  './assets/icons/3d/nav-today.webp',
  './assets/icons/3d/nav-tools.webp',
  './assets/icons/3d/portal-cheatsheet.webp',
  './assets/icons/3d/portal-homework.webp',
  './assets/icons/3d/portal-past-exams.webp',
  './assets/icons/3d/portal-teachback.webp',
  './assets/icons/3d/portal-timed-exam.webp',
  './assets/icons/3d/set-api-key.webp',
  './assets/icons/3d/set-sync.webp',
  './assets/icons/3d/set-theme.webp',
  './assets/icons/3d/slot-deadline.webp',
  './assets/icons/3d/slot-flashcards.webp',
  './assets/icons/3d/slot-next-exam.webp',
  './assets/icons/3d/stat-rest.webp',
  './assets/icons/3d/stat-target.webp',
  './assets/icons/3d/stat-trophy.webp',
  './assets/icons/3d/streak-star.webp',
  './assets/icons/3d/subj-arabic.webp',
  './assets/icons/3d/subj-chemistry.webp',
  './assets/icons/3d/subj-cs.webp',
  './assets/icons/3d/subj-economy.webp',
  './assets/icons/3d/subj-general.webp',
  './assets/icons/3d/subj-language.webp',
  './assets/icons/3d/subj-math.webp',
  './assets/icons/3d/subj-physics.webp',
  './assets/icons/3d/subj-science.webp',
  './assets/icons/3d/tool-backup.webp',
  './assets/icons/3d/tool-errors.webp',
  './assets/icons/3d/tool-gpa.webp',
  './assets/icons/3d/tool-pomodoro.webp',
  './assets/icons/3d/tool-quiz.webp',
  './assets/icons/3d/tool-schedule.webp',
  './assets/vendor/katex/katex.min.css',
  './assets/vendor/katex/katex.min.js',
  './assets/vendor/katex/auto-render.min.js',
  './assets/vendor/katex/fonts/KaTeX_AMS-Regular.woff2',
  './assets/vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2',
  './assets/vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2',
  './assets/vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2',
  './assets/vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2',
  './assets/vendor/katex/fonts/KaTeX_Main-Bold.woff2',
  './assets/vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2',
  './assets/vendor/katex/fonts/KaTeX_Main-Italic.woff2',
  './assets/vendor/katex/fonts/KaTeX_Main-Regular.woff2',
  './assets/vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2',
  './assets/vendor/katex/fonts/KaTeX_Math-Italic.woff2',
  './assets/vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2',
  './assets/vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2',
  './assets/vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2',
  './assets/vendor/katex/fonts/KaTeX_Script-Regular.woff2',
  './assets/vendor/katex/fonts/KaTeX_Size1-Regular.woff2',
  './assets/vendor/katex/fonts/KaTeX_Size2-Regular.woff2',
  './assets/vendor/katex/fonts/KaTeX_Size3-Regular.woff2',
  './assets/vendor/katex/fonts/KaTeX_Size4-Regular.woff2',
  './assets/vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2',
  './css/tokens.css',
  './css/layout.css',
  './css/components.css',
  './css/views.css',
  './css/fx.css',
  './css/theme-royal.css',
  './js/core/config.js',
  './js/core/utils.js',
  './js/core/ui-icons.js',
  './js/core/ui-art.js',
  './js/core/os-kernel.js',
  './js/core/storage.js',
  './js/services/sync-engine.js',
  './js/core/router.js',
  './js/services/auth.js',
  './js/services/llm.js',
  './js/services/pdf-engine.js',
  './js/services/pdf-pro.js',
  './js/services/pdf-gestures.js',
  './js/services/vision-ocr.js',
  './js/services/gemini-tts.js',
  './js/services/voice.js',
  './js/services/fsrs.js',
  './js/services/cognitive-engine.js',
  './js/services/mastery-engine.js',
  './js/services/autopilot-os.js',
  './js/services/mentor-ai.js',
  './js/views/mastery-map.js',
  './js/services/study-pipeline.js',
  './js/services/katex-engine.js',
  './js/core/fsrs5.js',
  './js/services/teacher-brain.js',
  './js/services/teacher-clinic.js',
  './js/services/problem-solver.js',
  './js/services/book-ai.js',
  './js/services/book-store.js',
  './js/tools/study-runner.js',
  './js/views/teacher-stage.js',
  './js/views/home.js',
  './js/views/subjects.js',
  './js/views/lectures.js',
  './js/views/chats.js',
  './js/views/tools-hub.js',
  './js/views/settings.js',
  './js/tools/tests.js',
  './js/tools/stress-arena.js',
  './js/tools/oral-exam.js',
  './js/tools/feynman.js',
  './js/tools/academic-compass.js',
  './js/tools/campus-share.js',
  './js/tools/subject-podcast.js',
  './js/tools/life.js',
  './js/tools/cards.js',
  './js/tools/progress.js',
  './js/tools/homework.js',
  './js/tools/gpa.js',
  './js/tools/calculator.js',
  './js/tools/wikipedia.js',
  './js/tools/error-log.js',
  './js/tools/global-search.js',
  './js/tools/compare-table.js',
  './js/tools/backup.js',
  './js/tools/attendance.js',
  './js/tools/timer.js',
  './js/tools/alarm.js',
  './js/tools/refs.js',
  './js/tools/book-studio.js',
  './js/tools/book-reader.js',
  './js/tools/ai-providers.js',
  './js/workers/os-worker.js',
  './js/app.js'
];

const ASSET_PATH_SET = new Set(ASSETS.map((u) => new URL(u, self.location.href).pathname));

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== RUNTIME_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  /* كاش وقت التشغيل للخطوط وSupabase JS دون تعليق الإقلاع أوفلاين */
  if (url.origin !== self.location.origin) {
    if (!RUNTIME_HOSTS.has(url.hostname)) return;
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
            return res;
          }).catch(() => new Response('', { status: 504, statusText: 'Offline' }));
        })
      )
    );
    return;
  }

  /* Mermaid.js (3.2MB): Runtime Cache-First فقط حتى لا يُثقل Precache الأولي */
  if (RUNTIME_LOCAL_PATHS.some((suffix) => url.pathname.endsWith(suffix))) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(new Request(req.url, { method: 'GET', cache: 'no-cache', credentials: 'same-origin' }))
            .then((res) => {
              if (res && res.ok) cache.put(req, res.clone());
              return res;
            })
            .catch(() => new Response('', { status: 504, statusText: 'Offline' }));
        })
      )
    );
    return;
  }

  /* منع Split-Brain Cache: جميع طلبات التنقل والأصول المخزّنة مسبقاً تُقرأ حصراً من CACHE_NAME الذرّي لهذا الإصدار */
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match('./index.html').then((cachedHtml) => {
          if (cachedHtml) {
            if (self.registration && self.registration.update) {
              self.registration.update().catch(() => {});
            }
            return cachedHtml;
          }
          return fetch(new Request(req.url, { method: 'GET', cache: 'no-cache', credentials: 'same-origin' }))
            .then((res) => {
              if (res && res.ok) cache.put('./index.html', res.clone());
              return res;
            })
            .catch(() => cache.match('./') || new Response('', { status: 504, statusText: 'Offline' }));
        })
      )
    );
    return;
  }

  const isPrecached = ASSET_PATH_SET.has(url.pathname);
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(new Request(req.url, { method: 'GET', cache: 'no-cache', credentials: 'same-origin' }))
          .then((res) => {
            /* لا نكتب أصولاً من نسخة أحدث داخل كاش الإصدار الحالي حتى لا يختلط إصداران */
            if (res && res.ok && !isPrecached) {
              cache.put(req, res.clone());
            }
            return res;
          })
          .catch(() => new Response('', { status: 504, statusText: 'Offline' }));
      })
    )
  );
});

/* --- إشعارات الجوال التفاعلية للمنبّه (غفوة / إيقاف / فتح مباشر) --- */
self.addEventListener('notificationclick', (event) => {
  const notif = event.notification;
  const data = (notif && notif.data) || {};
  const action = event.action || 'open';
  notif.close();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      if (clients.length) {
        const target = clients[0];
        target.postMessage({
          type: 'JMT_ALARM_ACTION',
          action: action,
          id: data.id || '',
          snoozeMin: Number(data.snoozeMin) || 5,
          label: data.label || ''
        });
        if (action !== 'dismiss' && target.focus) return target.focus();
        return undefined;
      }
      if (action === 'dismiss') return undefined;
      if (action === 'snooze') {
        const min = Number(data.snoozeMin) || 5;
        const snoozeAt = Date.now() + min * 60000;
        const title = '💤 غفوة ' + min + ' دقائق: ' + (data.label || 'منبّه جامعتي');
        const opts = {
          body: 'تم تأجيل المنبّه — اضغط لفتح التطبيق',
          icon: './icon-192.png',
          badge: './icon-192.png',
          tag: 'jmt-alarm-' + (data.id || 'snooze'),
          renotify: true,
          data: Object.assign({}, data, { snoozeAt })
        };
        if (typeof TimestampTrigger !== 'undefined' && 'showTrigger' in Notification.prototype) {
          opts.showTrigger = new TimestampTrigger(snoozeAt);
        }
        return self.registration.showNotification(title, opts);
      }
      if (self.clients.openWindow) return self.clients.openWindow('./');
      return undefined;
    })
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (!msg || !self.registration || !self.registration.showNotification) return;

  if (msg.type === 'JMT_SHOW_NOTIFICATION' && msg.title) {
    event.waitUntil(
      self.registration.showNotification(msg.title, msg.options || {})
    );
  } else if (msg.type === 'JMT_SCHEDULE_NOTIFICATION' && msg.title && msg.at) {
    if (typeof TimestampTrigger !== 'undefined' && 'showTrigger' in Notification.prototype) {
      const opts = Object.assign({}, msg.options || {}, {
        showTrigger: new TimestampTrigger(Number(msg.at))
      });
      event.waitUntil(
        self.registration.showNotification(msg.title, opts).catch(() => {})
      );
    }
  } else if (msg.type === 'JMT_CANCEL_NOTIFICATION' && msg.tag && self.registration.getNotifications) {
    event.waitUntil(
      self.registration.getNotifications({ tag: msg.tag, includeTriggered: true }).then((list) => {
        list.forEach((n) => n.close());
      }).catch(() => {})
    );
  }
});
