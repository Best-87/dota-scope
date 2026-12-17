import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NOTIFICATION_PREFS,
  mergeNotificationWithDedup,
  resolveNotificationRoute,
  shouldSendNotificationByPrefs,
  type DotaNotification,
} from '../src/utils/notifications.ts';
import { resolveHeroPortraitUrl, resolveHeroFullBodyUrl } from '../src/utils/formatting.ts';

function makeNotif(overrides: Partial<DotaNotification> = {}): DotaNotification {
  return {
    id: 'n-1',
    accountId: 12345,
    title: 'Alerta',
    body: 'Detalle',
    timestamp: 1_750_000_000_000,
    read: false,
    ...overrides,
  };
}

test('mergeNotificationWithDedup deduplica tags semánticos pero conserva pruebas y partidas distintas', () => {
  const n1 = makeNotif({ id: 'a', tag: 'new_match_9001', body: 'Primera' });
  const n2 = makeNotif({ id: 'b', tag: 'new_match_9002' });
  const n1Dup = makeNotif({ id: 'c', tag: 'new_match_9001', body: 'Actualizada' });

  let list = mergeNotificationWithDedup([], n1);
  list = mergeNotificationWithDedup(list, n2);
  list = mergeNotificationWithDedup(list, n1Dup);

  assert.equal(list.length, 2);
  assert.equal(list[0].id, 'c');
  assert.equal(list[0].body, 'Actualizada');
  assert.equal(list[1].id, 'b');

  // Las notificaciones de prueba ('test') no se colapsan entre sí
  const t1 = makeNotif({ id: 't1', tag: 'test' });
  const t2 = makeNotif({ id: 't2', tag: 'test' });
  const withTests = mergeNotificationWithDedup([t1], t2);
  assert.equal(withTests.length, 2);
});

test('shouldSendNotificationByPrefs filtra categorías según preferencias y permite test', () => {
  assert.equal(shouldSendNotificationByPrefs('new_match_100', DEFAULT_NOTIFICATION_PREFS), true);
  assert.equal(shouldSendNotificationByPrefs('parsed_100', DEFAULT_NOTIFICATION_PREFS), true);

  assert.equal(
    shouldSendNotificationByPrefs('new_match_100', { ...DEFAULT_NOTIFICATION_PREFS, newMatches: false }),
    false
  );
  assert.equal(
    shouldSendNotificationByPrefs('parse_requested_100', { ...DEFAULT_NOTIFICATION_PREFS, parsedReplays: false }),
    false
  );
  assert.equal(
    shouldSendNotificationByPrefs('parsed_100', { ...DEFAULT_NOTIFICATION_PREFS, parsedReplays: false }),
    false
  );
  assert.equal(
    shouldSendNotificationByPrefs('goal_achieved', { ...DEFAULT_NOTIFICATION_PREFS, systemUpdates: false }),
    false
  );
  assert.equal(
    shouldSendNotificationByPrefs('test', {
      newMatches: false,
      parsedReplays: false,
      systemUpdates: false,
      vibration: false,
    }),
    true
  );
});

test('resolveNotificationRoute resuelve rutas de partida, perfil, dashboard y custom', () => {
  assert.equal(
    resolveNotificationRoute(makeNotif({ tag: 'parsed_777', data: { matchId: 777 } })),
    '/match/777'
  );
  assert.equal(
    resolveNotificationRoute(makeNotif({ tag: 'goal_1', accountId: 555 })),
    '/profile/555'
  );
  assert.equal(
    resolveNotificationRoute(makeNotif({ tag: 'test', accountId: 555 })),
    '/dashboard/555'
  );
  assert.equal(
    resolveNotificationRoute(makeNotif({ data: { route: '/draft' } })),
    '/draft'
  );
  assert.equal(
    resolveNotificationRoute(makeNotif({ accountId: null, tag: 'info' })),
    null
  );
});

test('resolveHeroPortraitUrl resuelve rutas relativas, absolutas y ausentes', () => {
  const heroes = {
    1: { img: '/apps/dota2/images/dota_react/heroes/antimage.png?' },
    2: { icon: 'https://cdn.example.com/axe.png' },
  };
  assert.equal(
    resolveHeroPortraitUrl(heroes, 1),
    'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/antimage.png?'
  );
  assert.equal(resolveHeroPortraitUrl(heroes, 2), 'https://cdn.example.com/axe.png');
  assert.equal(resolveHeroPortraitUrl(heroes, 999), '');
});

test('resolveHeroFullBodyUrl resuelve render 3D completo de Valve desde name o img', () => {
  const heroes = {
    1: { name: 'npc_dota_hero_antimage', img: '/apps/dota2/images/dota_react/heroes/antimage.png?' },
    42: { img: '/apps/dota2/images/dota_react/heroes/skeleton_king.png?' },
  };
  assert.equal(
    resolveHeroFullBodyUrl(heroes, 1),
    'https://cdn.cloudflare.steamstatic.com/apps/dota2/videos/dota_react/heroes/renders/antimage.png'
  );
  assert.equal(
    resolveHeroFullBodyUrl(heroes, 42),
    'https://cdn.cloudflare.steamstatic.com/apps/dota2/videos/dota_react/heroes/renders/skeleton_king.png'
  );
  assert.equal(resolveHeroFullBodyUrl(heroes, 999), '');
});
