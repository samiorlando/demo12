// 🔄 Service Worker para PWA - RADIO PERÚ
const CACHE_NAME = 'radio-peru-v1';
const STATIC_CACHE = 'static-v1';
const DYNAMIC_CACHE = 'dynamic-v1';

// Archivos estáticos para caché inicial
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/script.js',
  '/manifest.json',
  'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;600;700&family=Poppins:wght@300;500;700&family=Pacifico&display=swap',
  'https://i.ibb.co/LDM7gRFW/Captura.png',
  'https://i.imgur.com/8Km9tLL.png'
];

// URLs dinámicas a cachear (con límites)
const DYNAMIC_URLS = [
  'https://peru21.pe/feed/',
  'https://sonic.dattassd.com/cp/get_info.php?p=8132',
  'https://sonic.dattassd.com/8132/stream'
];

// 📦 Instalación: precargar assets estáticos
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => {
        console.log('[SW] Precargando assets estáticos');
        return cache.addAll(STATIC_ASSETS);
      })
      .then(() => self.skipWaiting())
  );
});

// 🗑️ Activación: limpiar cachés antiguas
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== STATIC_CACHE && key !== DYNAMIC_CACHE)
            .map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// 🌐 Fetch: estrategia Cache-First para estáticos, Network-First para dinámicos
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // 🔹 Streaming de audio: no cachear, dejar pasar directo
  if (url.pathname.includes('/stream') || request.destination === 'audio') {
    event.respondWith(fetch(request));
    return;
  }

  // 🔹 Assets estáticos: Cache-First
  if (STATIC_ASSETS.some(asset => request.url.includes(asset)) || 
      request.url.match(/\.(css|js|png|jpg|svg|woff2?)$/i)) {
    event.respondWith(
      caches.match(request)
        .then((cached) => cached || fetch(request).then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        }).catch(() => caches.match('/index.html')))
    );
    return;
  }

  // 🔹 APIs y feeds: Network-First con fallback a caché
  if (DYNAMIC_URLS.some(u => request.url.includes(u))) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(DYNAMIC_CACHE).then((cache) => {
              cache.put(request, clone);
            });
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => 
          cached || new Response(JSON.stringify({ error: 'offline' }), {
            headers: { 'Content-Type': 'application/json' }
          })
        ))
    );
    return;
  }

  // 🔹 Default: Stale-While-Revalidate
  event.respondWith(
    caches.match(request)
      .then((cached) => {
        const fetchPromise = fetch(request).then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(DYNAMIC_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        }).catch(() => null);
        
        return cached || fetchPromise;
      })
  );
});

// 📲 Mensajes desde la app (ej: forzar actualización)
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data?.type === 'CLEAR_CACHE') {
    caches.delete(event.data.cacheName).then(() => {
      event.ports[0].postMessage({ success: true });
    });
  }
});

// 🔔 Push Notifications (opcional)
self.addEventListener('push', (event) => {
  if (!event.data) return;
  const data = event.data.json();
  const options = {
    body: data.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    vibrate: [100, 50, 100],
    data: { url: data.url || '/' },
    actions: [
      { action: 'open', title: 'Abrir' },
      { action: 'close', title: 'Cerrar' }
    ]
  };
  event.waitUntil(
    self.registration.showNotification(data.title || 'RADIO PERÚ', options)
  );
});

// 👆 Click en notificación
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'open' || !event.action) {
    event.waitUntil(
      clients.openWindow(event.notification.data.url)
    );
  }
});