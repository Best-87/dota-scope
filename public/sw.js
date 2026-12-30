// DotaScope Service Worker — Auto-Update & Realtime Sync Engine
// CACHE_VERSION updates automatically on build.
const CACHE_VERSION = '1795488886135';
const CACHE_NAME = 'dotascope-v' + CACHE_VERSION;

const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/badge-96.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './sounds/dotascope_marimba.wav'
];

// ─── Install ──────────────────────────────────────────────────
// Immediately skip waiting so newly deployed versions take over without delay
self.addEventListener('install', (event) => {
  // Sin skipWaiting: la nueva versión espera a que el usuario pulse
  // «Actualizar» (mensaje SKIP_WAITING). Nada se aplica solo.
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Could not pre-cache some assets:', err);
      });
    })
  );
});

// ─── Activate ─────────────────────────────────────────────────
// Delete ALL previous caches immediately, claim clients, and notify app of update
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME && key !== 'dotascope-sw-state') {
            console.log('[SW] Purging outdated cache:', key);
            return caches.delete(key);
          }
        })
      );
    }).then(() => {
      return self.clients.claim();
    }).then(() => {
      // Broadcast update event to all active open tabs
      return self.clients.matchAll({ type: 'window' }).then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'SW_ACTIVATED', version: CACHE_VERSION });
        });
      });
    })
  );
});

// ─── Active Account & Background Monitoring State ─────────────
let monitoredAccountId = null;
let lastKnownMatchId = null;
let knownParsedMatches = [];

// El SW puede reiniciarse: el estado de monitoreo se persiste en Cache Storage
// para que Periodic Background Sync sepa qué cuenta vigilar sin abrir la app.
const STATE_CACHE = 'dotascope-sw-state';
const STATE_URL = new URL('__sw_state__', self.registration.scope).href;
async function persistSwState() {
  try {
    const cache = await caches.open(STATE_CACHE);
    await cache.put(STATE_URL, new Response(JSON.stringify({
      monitoredAccountId, lastKnownMatchId, knownParsedMatches,
    }), { headers: { 'Content-Type': 'application/json' } }));
  } catch { /* ignore */ }
}
async function restoreSwState() {
  if (monitoredAccountId) return;
  try {
    const cache = await caches.open(STATE_CACHE);
    const res = await cache.match(STATE_URL);
    if (!res) return;
    const st = await res.json();
    monitoredAccountId = st.monitoredAccountId ?? null;
    lastKnownMatchId = st.lastKnownMatchId ?? null;
    knownParsedMatches = Array.isArray(st.knownParsedMatches) ? st.knownParsedMatches : [];
  } catch { /* ignore */ }
}

const HERO_NAMES = {
  1: "Anti-Mage", 2: "Axe", 3: "Bane", 4: "Bloodseeker", 5: "Crystal Maiden", 6: "Drow Ranger",
  7: "Earthshaker", 8: "Juggernaut", 9: "Mirana", 10: "Morphling", 11: "Shadow Fiend",
  12: "Phantom Lancer", 13: "Puck", 14: "Pudge", 15: "Razor", 16: "Sand King", 17: "Storm Spirit",
  18: "Sven", 19: "Tiny", 20: "Vengeful Spirit", 21: "Windranger", 22: "Zeus", 23: "Kunkka",
  25: "Lina", 26: "Lion", 27: "Shadow Shaman", 28: "Slardar", 29: "Tidehunter", 30: "Witch Doctor",
  31: "Lich", 32: "Riki", 33: "Enigma", 34: "Tinker", 35: "Sniper", 36: "Necrophos", 37: "Warlock",
  38: "Beastmaster", 39: "Queen of Pain", 40: "Venomancer", 41: "Faceless Void", 42: "Wraith King",
  43: "Death Prophet", 44: "Phantom Assassin", 45: "Pugna", 46: "Templar Assassin", 47: "Viper",
  48: "Luna", 49: "Dragon Knight", 50: "Dazzle", 51: "Clockwerk", 52: "Leshrac", 53: "Nature's Prophet",
  54: "Lifestealer", 55: "Dark Seer", 56: "Clinkz", 57: "Omniknight", 58: "Enchantress", 59: "Huskar",
  60: "Night Stalker", 61: "Broodmother", 62: "Bounty Hunter", 63: "Weaver", 64: "Jakiro", 65: "Batrider",
  66: "Chen", 67: "Spectre", 68: "Ancient Apparition", 69: "Doom", 70: "Ursa", 71: "Spirit Breaker",
  72: "Gyrocopter", 73: "Alchemist", 74: "Invoker", 75: "Silencer", 76: "Outworld Destroyer", 77: "Lycan",
  78: "Brewmaster", 79: "Shadow Demon", 80: "Lone Druid", 81: "Chaos Knight", 82: "Meepo", 83: "Treant Protector",
  84: "Ogre Magi", 85: "Undying", 86: "Rubick", 87: "Disruptor", 88: "Nyx Assassin", 89: "Naga Siren",
  90: "Keeper of the Light", 91: "Io", 92: "Visage", 93: "Slark", 94: "Medusa", 95: "Troll Warlord",
  96: "Centaur Warrunner", 97: "Magnus", 98: "Timbersaw", 99: "Bristleback", 100: "Tusk", 101: "Skywrath Mage",
  102: "Abaddon", 103: "Elder Titan", 104: "Legion Commander", 105: "Techies", 106: "Ember Spirit",
  107: "Earth Spirit", 108: "Underlord", 109: "Terrorblade", 110: "Phoenix", 111: "Oracle",
  112: "Winter Wyvern", 113: "Arc Warden", 114: "Monkey King", 119: "Dark Willow", 120: "Pangolier",
  121: "Grimstroke", 123: "Hoodwink", 126: "Void Spirit", 128: "Snapfire", 129: "Mars", 131: "Ringmaster",
  135: "Dawnbreaker", 136: "Marci", 137: "Primal Beast", 138: "Muerta", 145: "Kez"
};

function getHeroName(id) {
  return HERO_NAMES[id] || (id ? 'Héroe #' + id : 'Héroe');
}

let swNextAllowedCheckAt = 0;
let swBackoffMs = 60 * 1000;
let swInFlightCheck = null;

function parseSwRetryAfterMs(headerVal) {
  if (!headerVal) return null;
  const trimmed = String(headerVal).trim();
  if (/^\d+$/.test(trimmed)) {
    const secs = Number(trimmed);
    if (Number.isFinite(secs) && secs >= 0) {
      return Math.min(10 * 60 * 1000, Math.max(5000, secs * 1000));
    }
  }
  const ts = Date.parse(trimmed);
  if (!Number.isNaN(ts)) {
    return Math.min(10 * 60 * 1000, Math.max(5000, ts - Date.now()));
  }
  return null;
}



async function notifyClientsOfEmission(payload) {
  try {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    clients.forEach((client) => {
      client.postMessage({ type: 'SW_NOTIFICATION_EMITTED', payload });
    });
  } catch {
    // Ignore client messaging failures
  }
}

async function checkMatchesInBackground() {
  await restoreSwState();
  if (!monitoredAccountId) return;

  // Si hay una pestaña visible en primer plano, useMatchPoller ya consulta y notifica sin duplicar
  try {
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const hasVisibleClient = windowClients.some((c) => c.visibilityState === 'visible');
    if (hasVisibleClient) return;
  } catch {
    // Continue if clients check fails
  }

  const now = Date.now();
  if (now < swNextAllowedCheckAt) return;
  if (swInFlightCheck) return swInFlightCheck;

  swNextAllowedCheckAt = now + 150 * 1000;
  swInFlightCheck = (async () => {
    try {
      const res = await fetch(`https://api.opendota.com/api/players/${monitoredAccountId}/recentMatches`);
      if (res.status === 429) {
        const retryMs = parseSwRetryAfterMs(res.headers.get('Retry-After')) || swBackoffMs;
        swNextAllowedCheckAt = Date.now() + retryMs;
        swBackoffMs = Math.min(5 * 60 * 1000, swBackoffMs * 2);
        return;
      }
      if (!res.ok) return;
      swBackoffMs = 60 * 1000;

      const matches = await res.json();
      if (!Array.isArray(matches) || matches.length === 0) return;

      const newest = matches[0];

      if (!lastKnownMatchId) {
        lastKnownMatchId = newest.match_id;
        matches.slice(0, 10).forEach((m) => {
          if (m.version && m.version > 0 && !knownParsedMatches.includes(m.match_id)) {
            knownParsedMatches.push(m.match_id);
          }
        });
        knownParsedMatches = knownParsedMatches.slice(-50);
        return;
      }

      if (newest.match_id > lastKnownMatchId) {
        // Marca de agua: solo la más reciente alerta; las intermedias se
        // absorben en silencio al avanzar lastKnownMatchId.
        const newMatches = [newest];
        for (const m of newMatches) {
          const hero = getHeroName(m.hero_id);
          const won = (m.player_slot < 128) === Boolean(m.radiant_win);
          const resultText = won ? '✅ Victoria' : '❌ Derrota';
          const title = `⚔️ Nueva Partida: ${hero}`;
          const body = `Match #${m.match_id} con ${hero} finalizada — ${resultText}. Toca para ver la autopsia.`;
          const tag = `new_match_${m.match_id}`;

          const appUrl = new URL(`#/match/${m.match_id}`, self.registration.scope).href;
          await self.registration.showNotification(title, {
            body,
            icon: new URL('icons/icon-512.png', self.registration.scope).href,
            badge: new URL('icons/badge-96.png', self.registration.scope).href,
            tag,
            renotify: true,
            data: { url: appUrl, matchId: m.match_id, accountId: monitoredAccountId },
            vibrate: [200, 100, 200],
            sound: new URL('sounds/dotascope_marimba.wav', self.registration.scope).href,
            silent: false,
            actions: [{ action: 'open', title: 'Ver Análisis' }, { action: 'dismiss', title: 'Cerrar' }], lang: 'es', dir: 'auto', timestamp: Date.now(),
          });

          await notifyClientsOfEmission({
            accountId: monitoredAccountId,
            title,
            body,
            tag,
            data: { matchId: m.match_id },
            timestamp: Date.now(),
          });
        }
        lastKnownMatchId = newest.match_id;
        void persistSwState();
      }

      for (const m of matches.slice(0, 8)) {
        if (m.version && m.version > 0 && !knownParsedMatches.includes(m.match_id)) {
          knownParsedMatches.push(m.match_id);
          const hero = getHeroName(m.hero_id);
          const title = `🔬 Análisis Listo: ${hero}`;
          const body = `El análisis de wards, laning y economía de la partida #${m.match_id} ya está disponible.`;
          const tag = `parsed_${m.match_id}`;
          const appUrl = new URL(`#/match/${m.match_id}`, self.registration.scope).href;

          await self.registration.showNotification(title, {
            body,
            icon: new URL('icons/icon-512.png', self.registration.scope).href,
            badge: new URL('icons/badge-96.png', self.registration.scope).href,
            tag,
            renotify: true,
            data: { url: appUrl, matchId: m.match_id, accountId: monitoredAccountId },
            vibrate: [200, 100, 200],
            sound: new URL('sounds/dotascope_marimba.wav', self.registration.scope).href,
            silent: false,
            actions: [{ action: 'open', title: 'Abrir Partida' }, { action: 'dismiss', title: 'Cerrar' }], lang: 'es', dir: 'auto', timestamp: Date.now(),
          });

          await notifyClientsOfEmission({
            accountId: monitoredAccountId,
            title,
            body,
            tag,
            data: { matchId: m.match_id },
            timestamp: Date.now(),
          });
        }
      }
      knownParsedMatches = knownParsedMatches.slice(-50);
      void persistSwState();
    } catch (e) {
      // Silent fail in background network glitches
    } finally {
      swInFlightCheck = null;
    }
  })();

  return swInFlightCheck;
}

let backgroundTimer = null;
function startSwPolling() {
  if (backgroundTimer) clearInterval(backgroundTimer);
  backgroundTimer = setInterval(checkMatchesInBackground, 60 * 1000);
}

// ─── Message listener ─────────────────────────────────────────
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }

  if (event.data.type === 'SET_ACTIVE_ACCOUNT') {
    const accountChanged = monitoredAccountId !== event.data.accountId;
    monitoredAccountId = event.data.accountId;
    if (accountChanged) {
      lastKnownMatchId = event.data.lastMatchId || null;
      knownParsedMatches = [];
      swNextAllowedCheckAt = 0;
    } else if (event.data.lastMatchId) {
      lastKnownMatchId = Math.max(lastKnownMatchId || 0, event.data.lastMatchId);
    }
    void persistSwState();
    if (monitoredAccountId) {
      startSwPolling();
      checkMatchesInBackground();
    } else if (backgroundTimer) {
      clearInterval(backgroundTimer);
      backgroundTimer = null;
    }
  }

  if (event.data.type === 'SYNC_POLLER_STATE') {
    const { accountId, lastMatchId, knownParsed } = event.data;
    if (accountId && (monitoredAccountId === null || monitoredAccountId === accountId)) {
      monitoredAccountId = accountId;
      if (typeof lastMatchId === 'number') {
        lastKnownMatchId = Math.max(lastKnownMatchId || 0, lastMatchId);
      }
      if (Array.isArray(knownParsed)) {
        const merged = new Set([...knownParsedMatches, ...knownParsed]);
        knownParsedMatches = Array.from(merged).slice(-50);
      }
      void persistSwState();
    }
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'check-dota-matches') {
    event.waitUntil(checkMatchesInBackground());
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-dota-matches') {
    event.waitUntil(checkMatchesInBackground());
  }
});

// ─── Push Notifications ───────────────────────────────────────
self.addEventListener('push', (event) => {
  let data = { title: 'DotaScope', body: 'Tienes una actualización táctica disponible.' };
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data.body = event.data.text() || data.body;
    }
  }

  const targetUrl = data.url || (data.matchId ? `#/match/${data.matchId}` : './');

  event.waitUntil(
    self.registration.showNotification(data.title || 'DotaScope', {
      body: data.body,
      icon: new URL('icons/icon-512.png', self.registration.scope).href,
      badge: new URL('icons/badge-96.png', self.registration.scope).href,
      tag: data.tag || `dotascope-${Date.now()}`,
      renotify: true,
      data: { url: targetUrl, matchId: data.matchId, accountId: data.accountId },
      vibrate: [200, 100, 200],
            sound: new URL('sounds/dotascope_marimba.wav', self.registration.scope).href,
            silent: Boolean(data.silent),
      actions: [{ action: 'open', title: 'Ver Partida' }, { action: 'dismiss', title: 'Cerrar' }], lang: 'es', dir: 'auto', timestamp: Date.now(), image: data.image || undefined
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;
  const rawPath = event.notification.data?.url || './';
  let targetUrl;
  try {
    targetUrl = new URL(rawPath, self.registration.scope).href;
  } catch {
    targetUrl = self.registration.scope;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          const nav = 'navigate' in client ? client.navigate(targetUrl).catch(() => client) : Promise.resolve(client);
          return nav.then((c) => (c || client).focus());
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

// ─── Fetch Strategy ───────────────────────────────────────────
// 1. Navigation (HTML): ALWAYS Network-first to guarantee latest app version
// 2. Bundled JS/CSS assets (hashed by Vite): Stale-while-revalidate / Cache-first
// 3. External APIs: Network-first with cache fallback
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method !== 'GET') return;

  // 1. HTML Navigation & index.html: Network-first
  // When an update is deployed, user receives the new index.html immediately!
  if (event.request.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname === '/') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match('./index.html') || caches.match('./');
        })
    );
    return;
  }

  // 2. External APIs & CDN
  if (url.origin.includes('opendota.com') || url.origin.includes('steamstatic.com')) {
    const isCacheableExternal =
      url.origin.includes('steamstatic.com') || url.pathname.includes('/constants/');
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (isCacheableExternal && response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => (isCacheableExternal ? caches.match(event.request) : Response.error()))
    );
    return;
  }

  // 3. Hashed assets (assets/*.js, assets/*.css): Cache-first with network fallback
  // Since Vite attaches unique hashes (e.g. index-Bw7RkDIv.css), these are immutable
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;
        return fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // 4. Default: Stale-while-revalidate
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});
