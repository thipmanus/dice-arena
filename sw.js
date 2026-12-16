const VERSION = '20.0.13';
const PREFIX = `dice-arena-assets:${self.registration.scope}:`;
const CACHE = PREFIX + VERSION;
const url = path => new URL(path, self.registration.scope).href;
const ENTRY = url('./index.html');
const BALANCE = url('./data/dice_arena_v20_0_balance.json');
const SHELL = [
  './index.html', './styles.css', './manifest.webmanifest',
  './js/app.js', './js/auth.js', './js/battle.js', './js/battle-screen.js', './js/catalog.js', './js/presentation.js', './js/game.js', './js/history.js', './js/storage.js', './js/pwa.js',
  './assets/characters/placeholder.webp', './assets/icons/icon-192.png', './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png', './assets/icons/apple-touch-icon.png',
].map(url);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(BALANCE, { cache: 'reload' });
    if (!response.ok) throw new Error('Balance data unavailable');
    const { roles } = await response.clone().json();
    const portraits = roles.map(({ role }) => url(`./assets/characters/${role.toLowerCase().replaceAll(' ', '-')}.webp`));
    const cache = await caches.open(CACHE);
    await cache.addAll([...SHELL, ...portraits].map(asset => new Request(asset, { cache: 'reload' })));
    await cache.put(BALANCE, response);
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const parsed = new URL(request.url);
  const path = parsed.origin + parsed.pathname;
  const isEntry = request.mode === 'navigate' && (path === self.registration.scope || path === ENTRY);
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(isEntry ? ENTRY : request);
    return cached ?? fetch(request);
  })());
});
