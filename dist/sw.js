const CACHE = 'infinite-worlds-0.6.0';
const FILES = [
  '/', '/index.html', '/style.css', '/app.js', '/icons.js', '/views.js', '/manifest.webmanifest',
  '/assets/icon-192.png', '/assets/icon-512.png', '/assets/valley.webp',
  '/game/ai.js', '/game/archive.js', '/game/avatars.js', '/game/catalog.js', '/game/character.js', '/game/combat.js', '/game/estate.js',
  '/game/economy.js', '/game/events.js', '/game/family.js', '/game/family-context.js', '/game/health.js', '/game/households.js', '/game/kinship.js', '/game/lifecycle.js', '/game/memory.js', '/game/narrative.js',
  '/game/knowledge.js', '/game/lifespan.js', '/game/npc.js', '/game/quests.js', '/game/relationships.js', '/game/rules.js',
  '/game/save.js', '/game/session.js', '/game/succession.js', '/game/time.js', '/game/util.js',
  '/game/validation.js', '/game/world.js'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('infinite-worlds-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/')));
    return;
  }
  if (FILES.includes(new URL(request.url).pathname)) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
  }
});
