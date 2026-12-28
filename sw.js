/**
 * Service Worker：オフライン動作用．
 * ネットワーク優先で取得し，成功したらキャッシュを更新する．オフライン時のみキャッシュを返す．
 * （更新がすぐ反映されるよう，キャッシュ優先にはしない．）
 */
const CACHE = 'guitar-reps-v14';
const ASSETS = [
  './', './index.html', './css/style.css', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png',
  './js/main.js', './js/store.js', './js/music.js', './js/audio.js', './js/ui.js', './js/pick.js',
  './js/fretboard.js', './js/quiz.js', './js/rhythm.js', './js/rhythm_plan.js', './js/notation.js', './js/assist.js', './js/figures.js', './js/book.js', './js/positions.js', './js/books/common.js', './js/books/fret.js', './js/books/interval.js', './js/books/chord.js', './js/books/scale.js', './js/books/theory.js', './js/books/rhythm.js',
  './js/modes/index.js', './js/modes/fret.js', './js/modes/interval.js', './js/modes/chord.js', './js/modes/scale.js', './js/modes/diatonic.js', './js/modes/circle.js', './js/theory.js',
  './js/views/home.js', './js/views/progress.js', './js/views/settings.js'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
