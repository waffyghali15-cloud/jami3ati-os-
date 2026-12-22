const CACHE_NAME = 'jami3ati-v61';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './css/tokens.css',
  './css/layout.css',
  './css/components.css',
  './css/views.css',
  './js/core/config.js',
  './js/core/utils.js',
  './js/core/storage.js',
  './js/services/sync-engine.js',
  './js/core/router.js',
  './js/services/auth.js',
  './js/services/llm.js',
  './js/services/pdf-engine.js',
  './js/services/pdf-gestures.js',
  './js/services/vision-ocr.js',
  './js/services/gemini-tts.js',
  './js/services/voice.js',
  './js/services/fsrs.js',
  './js/services/mastery-engine.js',
  './js/views/mastery-map.js',
  './js/services/study-pipeline.js',
  './js/services/katex-engine.js',
  './js/views/home.js',
  './js/views/subjects.js',
  './js/views/lectures.js',
  './js/views/chats.js',
  './js/views/tools-hub.js',
  './js/views/settings.js',
  './js/tools/tests.js',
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
  './js/tools/timer.js',
  './js/tools/alarm.js',
  './js/tools/refs.js',
  './js/tools/ai-providers.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
