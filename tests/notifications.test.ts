import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NOTIFICATION_PREFS,
  mergeNotificationWithDedup,
  resolveNotificationRoute,
  shouldSendNotificationByPrefs,
  type DotaNotification,
} from '../src/utils/notifications.ts';
import {
  resolveHeroPortraitUrl,
  resolveHeroFullBodyUrl,
  getRankMedalIcons,
  countStandingTowers,
} from '../src/utils/formatting.ts';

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
  // La fila existente se actualiza pero conserva id/timestamp: no vuelve
  // a aparecer como nueva ("ahora") al re-notificarse la misma partida.
  const updated = list.find((n) => n.tag === 'new_match_9001');
  assert.equal(updated?.id, 'a');
  assert.equal(updated?.body, 'Actualizada');
  assert.equal(updated?.timestamp, n1.timestamp);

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
      rankChanges: false,
      vibration: false,
      sound: false,
      dailyRecommendation: false,
      dailyRecommendationTime: '18:00',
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
  assert.equal(
    resolveNotificationRoute(makeNotif({ tag: 'ota_update_1.8.30' })),
    '/hub?mas=cambios'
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

test('getRankMedalIcons resuelve medalla y estrellas oficiales sin errores', () => {
  assert.deepEqual(getRankMedalIcons(22), {
    iconUrl: 'https://www.opendota.com/assets/images/dota2/rank_icons/rank_icon_2.png',
    starUrl: 'https://www.opendota.com/assets/images/dota2/rank_icons/rank_star_2.png',
  });
  assert.deepEqual(getRankMedalIcons(80), {
    iconUrl: 'https://www.opendota.com/assets/images/dota2/rank_icons/rank_icon_8.png',
    starUrl: null,
  });
  assert.deepEqual(getRankMedalIcons(null), {
    iconUrl: 'https://www.opendota.com/assets/images/dota2/rank_icons/rank_icon_0.png',
    starUrl: null,
  });
});

test('countStandingTowers cuenta las torres en pie sobre 11 bits', () => {
  assert.equal(countStandingTowers(0x7ff), 11);
  assert.equal(countStandingTowers(0), 0);
  assert.equal(countStandingTowers(0b00000000111), 3);
  assert.equal(countStandingTowers(null), null);
});

test('shouldSendNotificationByPrefs respeta el interruptor de cambios de rango', () => {
  assert.equal(shouldSendNotificationByPrefs('rank_change_63', DEFAULT_NOTIFICATION_PREFS), true);
  assert.equal(
    shouldSendNotificationByPrefs('rank_change_63', { ...DEFAULT_NOTIFICATION_PREFS, rankChanges: false }),
    false
  );
  assert.equal(
    resolveNotificationRoute(makeNotif({ tag: 'rank_change_63', accountId: 555 })),
    '/profile/555'
  );
});

import { routeFromNotificationData, notificationIdForTag } from '../src/utils/notifications.ts';
test('routeFromNotificationData: tap FCM/local abre partida en frío y caliente', () => {
  assert.equal(routeFromNotificationData({ route: '/match/123', matchId: '123' }), '/match/123');
  assert.equal(routeFromNotificationData({ matchId: '456' }), '/match/456');
  assert.equal(routeFromNotificationData({ accountId: '789' }), '/dashboard/789');
  assert.equal(routeFromNotificationData({ tag: 'ota_update_1.8.30' }), '/hub?mas=cambios');
  assert.equal(routeFromNotificationData({ route: '/hub?mas=cambios' }), '/hub?mas=cambios');
  assert.equal(routeFromNotificationData({}), null);
  assert.equal(routeFromNotificationData(null), null);
});
test('notificationIdForTag: estable por tag, distinto entre avisos', () => {
  assert.equal(notificationIdForTag('parsed_1'), notificationIdForTag('parsed_1'));
  assert.notEqual(notificationIdForTag('parsed_1'), notificationIdForTag('parsed_2'));
  assert.ok(notificationIdForTag('new_match_9') > 0);
});

import { shouldPlayNotificationSound, NOTIFICATION_SOUND_NOTES } from '../src/utils/notificationSound.ts';
test('sonido PC: suena en web con preferencia activa, no en nativo ni silenciado', () => {
  assert.equal(DEFAULT_NOTIFICATION_PREFS.sound, true);
  assert.equal(shouldPlayNotificationSound({ native: false, soundEnabled: true }), true);
  assert.equal(shouldPlayNotificationSound({ native: true, soundEnabled: true }), false);
  assert.equal(shouldPlayNotificationSound({ native: false, soundEnabled: false }), false);
  assert.equal(shouldPlayNotificationSound({ native: false, soundEnabled: true, silent: true }), false);
  assert.deepEqual(NOTIFICATION_SOUND_NOTES.map((n) => n.frequency), [392, 523.25]);
});

import { playerInitials } from '../src/utils/playerInitials.ts';
test('playerInitials: respaldo cuando no hay foto pro', () => {
  assert.equal(playerInitials('Arteezy'), 'A');
  assert.equal(playerInitials('Miracle-'), 'M');
  assert.equal(playerInitials('Cr1t-'), 'C');
  assert.equal(playerInitials(''), '?');
});

import { canonicalNotificationTag, shouldEmitNotification, withProfileName } from '../src/utils/notifications.ts';
test('dedupe compartido: mismo parsed no se emite dos veces en 24h', () => {
  const tag = canonicalNotificationTag('parsed_123', { matchId: 123 });
  assert.equal(tag, 'parsed_123');
  assert.equal(shouldEmitNotification({}, tag, 1000), true);
  assert.equal(shouldEmitNotification({ parsed_123: 1000 }, tag, 2000), false);
  assert.equal(shouldEmitNotification({ parsed_123: 1000 }, 'parsed_124', 2000), true);
});
test('withProfileName garantiza nombre del perfil sin duplicar', () => {
  assert.equal(withProfileName('La partida ya fue parseada.', 'Visual'), 'Visual · La partida ya fue parseada.');
  assert.equal(withProfileName('Visual · La partida ya fue parseada.', 'Visual'), 'Visual · La partida ya fue parseada.');
});

import { formatMatchNotificationBody } from '../src/utils/notifications.ts';
test('cuerpo local de partida incluye perfil, héroe, KDA, resultado y horario SP', () => {
  const body = formatMatchNotificationBody({ profileName: 'XTM', heroName: 'Death Prophet', kills: 9, deaths: 3, assists: 12,
    player_slot: 128, radiant_win: false, start_time: 1798312736 });
  assert.match(body, /^XTM · Death Prophet · K\/D\/A 9\/3\/12 · Victoria · \d{2}\/\d{2},? \d{2}:\d{2} · Toca/);
  assert.doesNotMatch(body, /Match #/);
});

import { newMatchInboxOnly } from '../src/utils/notifications.ts';
test('APK con FCM: poller local no duplica el aviso de sistema del Worker', () => {
  assert.equal(newMatchInboxOnly(true, true), true);
  assert.equal(newMatchInboxOnly(true, false), false);
  assert.equal(newMatchInboxOnly(false, true), false);
});
test('cuerpo local sin KDA omite el campo, sin placeholders', () => {
  const body = formatMatchNotificationBody({ profileName: 'KUB4_BR', heroName: 'Ancient Apparition',
    player_slot: 128, start_time: 1798400000 });
  assert.doesNotMatch(body, /-\/-\/-/);
  assert.doesNotMatch(body, /Victoria|Derrota/);
});
