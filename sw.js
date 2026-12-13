/* Service Worker for App Test — Network-First Live Updates, Offline Fallback & Push */
const CACHE_NAME = 'courier-pwa-v20261258';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './js/01-config.js',
  './js/02-utils.js',
  './js/03-toast.js',
  './js/04-supabase-service.js',
  './js/05-auth.js',
  './js/06-theme.js',
  './js/07-router.js',
  './js/08-icons.js',
  './js/09-page-login.js',
  './js/10a-dashboard-core.js',
  './js/10b-dashboard-admin.js',
  './js/10c-dashboard-rep.js',
  './js/11-page-dev-settings.js',
  './js/12-init.js',
  './js/13-pwa-gps-logs.js',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(
        APP_SHELL.map(function (url) {
          return fetch(url, { cache: 'no-store' }).then(function (res) {
            if (res && res.ok) return cache.put(url, res);
          }).catch(function () { return null; });
        })
      );
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k !== CACHE_NAME && k !== 'courier-notif-cfg'; })
          .map(function (k) { return caches.delete(k); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isDynamicCodeAsset(url) {
  var p = url.pathname;
  return p.endsWith('.html') || p.endsWith('/') || p.endsWith('.js') || p.endsWith('.css') || p.endsWith('manifest.json');
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') !== -1) return;

  /* Versioned JS/CSS (?v=...) change URL on every deploy, so Cache-First is safe and makes repeat opens fast.
     HTML and manifest stay Network-First so new versions still appear immediately. */
  if (url.searchParams.has('v') && (url.pathname.endsWith('.js') || url.pathname.endsWith('.css'))) {
    event.respondWith(
      caches.match(req).then(function (cached) {
        if (cached) return cached;
        return fetch(req).then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
          }
          return res;
        }).catch(function () {
          return caches.match(req, { ignoreSearch: true });
        });
      })
    );
    return;
  }

  /* Network-First for HTML, JS, CSS & manifest so GitHub/server updates appear immediately inside installed PWA/APK */
  if (req.mode === 'navigate' || isDynamicCodeAsset(url)) {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy);
          });
        }
        return res;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (cached) {
          return cached || caches.match('./index.html', { ignoreSearch: true }) || caches.match('./');
        });
      })
    );
    return;
  }

  /* Cache-First + background refresh for static icons/images */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (cached) {
      var fetchPromise = fetch(req).then(function (networkRes) {
        if (networkRes && networkRes.ok) {
          var copy = networkRes.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
        }
        return networkRes;
      }).catch(function () { return cached; });
      return cached || fetchPromise;
    })
  );
});

/* OS Push Notification Handler */
self.addEventListener('push', function (event) {
  var payload = { title: 'تحديث شحنات', body: 'يوجد تحديث جديد في النظام', url: './', tag: 'shipment-push' };
  if (event.data) {
    try {
      var parsed = event.data.json();
      payload.title = parsed.title || payload.title;
      payload.body = parsed.body || parsed.message || payload.body;
      payload.url = parsed.url || './';
      payload.tag = parsed.tag || payload.tag;
    } catch (e) {
      payload.body = event.data.text() || payload.body;
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: payload.tag,
      renotify: true,
      vibrate: [200, 100, 200],
      data: { url: payload.url }
    })
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var targetUrl = (event.notification && event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});

self.addEventListener('message', function (event) {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (event.data.type === 'SHOW_NOTIFICATION') {
    var d = event.data.payload || {};
    event.waitUntil(
      self.registration.showNotification(d.title || 'تحديث شحنة', {
        body: d.body || '',
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
        dir: 'rtl',
        lang: 'ar',
        tag: d.tag || ('notif-' + Date.now()),
        renotify: true,
        vibrate: [180, 80, 180],
        data: { url: d.url || './' }
      })
    );
  }
});

self.addEventListener('periodicsync', function (event) {
  if (event.tag === 'check-shipments') {
    event.waitUntil((async function () {
      try {
        var cfgCache = await caches.open('courier-notif-cfg');
        var cfgRes = await cfgCache.match('./__notif_cfg.json');
        if (!cfgRes) return;
        var cfg = await cfgRes.json();
        if (!cfg || !cfg.url || !cfg.key || !cfg.table) return;
        var baseUrl = cfg.url.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
        var endpoint = baseUrl + '/rest/v1/' + encodeURIComponent(cfg.table) + '?select=id,' + encodeURIComponent('الحالة') + ',' + encodeURIComponent('اسم العميل') + '&order=id.desc&limit=50';
        if (cfg.role === 'rep' && cfg.username) {
          endpoint += '&' + encodeURIComponent('المندوب') + '=eq.' + encodeURIComponent(cfg.username);
        } else if (cfg.role === 'sender' && cfg.username) {
          endpoint += '&' + encodeURIComponent('الراسل') + '=eq.' + encodeURIComponent(cfg.username);
        }
        var headers = { apikey: cfg.key };
        if (cfg.key && cfg.key.indexOf('eyJ') === 0) headers.Authorization = 'Bearer ' + cfg.key;
        var res = await fetch(endpoint, { headers: headers });
        if (!res.ok) return;
        var rows = await res.json();
        if (!Array.isArray(rows)) return;
        var prevRes = await cfgCache.match('./__notif_snap.json');
        var prev = prevRes ? await prevRes.json() : {};
        var changes = [];
        var nextSnap = {};
        rows.forEach(function (r) {
          var id = String(r.id);
          var st = r['الحالة'] || '';
          nextSnap[id] = st;
          if (prev[id] && prev[id] !== st) {
            changes.push((r['اسم العميل'] || id) + ': ' + st);
          } else if (Object.keys(prev).length > 0 && !prev[id] && st) {
            changes.push('شحنة جديدة: ' + (r['اسم العميل'] || id));
          }
        });
        await cfgCache.put('./__notif_snap.json', new Response(JSON.stringify(nextSnap)));
        if (changes.length > 0) {
          await self.registration.showNotification('تحديث الشحنات (' + changes.length + ')', {
            body: changes.slice(0, 3).join(' • '),
            icon: './icons/icon-192.png',
            badge: './icons/icon-192.png',
            dir: 'rtl',
            lang: 'ar',
            tag: 'periodic-shipments',
            renotify: true,
            data: { url: './' }
          });
        }
      } catch (e) {}
    })());
  }
});
