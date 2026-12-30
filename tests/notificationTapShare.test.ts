import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consumePendingNotificationRoute,
  pendingFromNotificationData,
  storePendingNotificationRoute,
} from '../src/utils/notificationTap';
import { detectMatchMvp } from '../src/utils/matchAnalytics';
import {
  chooseShareMode,
  drawMatchCard,
  matchCardLines,
  publicMatchUrl,
  shareMatchText,
  type MatchCardData,
} from '../src/utils/shareMatchCard';

function memStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

test('tap en frío de amigo: ruta + accountId se guardan y el router los consume una vez', () => {
  const storage = memStorage();
  const data = {
    tag: 'new_match_9180132184',
    matchId: '9180132184',
    accountId: '1697509855',
    route: '/match/9180132184',
    profileName: 'XTM',
  };
  assert.equal(storePendingNotificationRoute(data, 1_000, storage), true);
  // Entrega doble (listener temprano + NotificationContext): deduplicada.
  assert.equal(storePendingNotificationRoute(data, 2_000, storage), false);
  const pending = consumePendingNotificationRoute(3_000, storage, memStorage());
  assert.deepEqual(pending, {
    route: '/match/9180132184',
    accountId: 1697509855,
    tag: 'new_match_9180132184',
    at: 1_000,
  });
  // Consumida: no se reaplica en el siguiente montaje.
  assert.equal(consumePendingNotificationRoute(4_000, storage, memStorage()), null);
});

test('pendingFromNotificationData sin ruta no inventa destino; legacy se consume y limpia', () => {
  assert.equal(pendingFromNotificationData({}), null);
  assert.equal(pendingFromNotificationData(null), null);
  const legacy = memStorage();
  legacy.setItem('dotascope_pending_route', '/match/42');
  const pending = consumePendingNotificationRoute(5_000, memStorage(), legacy);
  assert.equal(pending?.route, '/match/42');
  assert.equal(legacy.getItem('dotascope_pending_route'), null);
});

const card: MatchCardData = {
  matchId: 9180132184,
  heroName: 'Chaos Knight',
  won: false,
  modeLabel: 'Ranked',
  headline: 'Superados',
  summary: '20–55 en bajas y 34.4k por debajo en valor neto al final.',
  kills: 8,
  deaths: 13,
  assists: 2,
  durationLabel: '35:22',
  gpm: 412,
  xpm: 538,
  dateLabel: 'Hoy 08:41',
  profileName: 'XTM',
};

test('compartir: enlace público real, nunca localhost', () => {
  assert.equal(publicMatchUrl(9180132184), 'https://best-87.github.io/dota-scope/#/match/9180132184');
  const text = shareMatchText(card);
  assert.match(text, /Chaos Knight \(Derrota 8\/13\/2 · GPM 412 · XPM 538\)/);
  assert.doesNotMatch(text, /localhost/);
  const lines = matchCardLines(card).join('\n');
  assert.match(lines, /DERROTA {2}Chaos Knight {2}Ranked/);
  assert.match(lines, /BAJAS 8 · MUERTES 13 · ASISTENCIAS 2 · GPM 412 · XPM 538 · DURACIÓN 35:22/);
  assert.match(text, /GPM 412 · XPM 538/);
  const sinFarm = matchCardLines({ ...card, gpm: null, xpm: 0 }).join('\n');
  assert.doesNotMatch(sinFarm, /GPM|XPM/);
  assert.doesNotMatch(lines, /localhost/);
});

function fakeCtx(texts: string[]): any {
  return {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textBaseline: '', globalAlpha: 1,
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {}, beginPath: () => {}, moveTo: () => {}, arcTo: () => {},
    lineTo: () => {}, closePath: () => {}, stroke: () => {}, fill: () => {},
    save: () => {}, restore: () => {},
    drawImage: () => { throw new Error('sin arte en este test'); },
    measureText: (t: string) => ({ width: t.length * 18 }),
    fillText: (t: string) => texts.push(t),
  };
}

test('MVP en la tarjeta compartida: presente si lo fue, omitido si no, GPM/XPM intactos', () => {
  const mvpCard: MatchCardData = {
    ...card, matchId: 9178890999, heroName: 'Death Prophet', won: true,
    kills: 18, deaths: 7, assists: 19, gpm: 554, xpm: 1083, isMvp: true,
  };
  assert.match(shareMatchText(mvpCard), /Death Prophet \(Victoria 18\/7\/19 · GPM 554 · XPM 1083 · MVP\)/);
  assert.match(matchCardLines(mvpCard).join('\n'), /VICTORIA {2}★ MVP {2}Death Prophet {2}Ranked/);
  const texts: string[] = [];
  drawMatchCard(fakeCtx(texts), mvpCard, null, 1080);
  assert.ok(texts.includes('★ MVP'), 'la foto debe dibujar el distintivo MVP');
  assert.ok(texts.includes('554') && texts.includes('1083'), 'GPM/XPM siguen en la foto');

  // Sin MVP (o sin dato): ni distintivo ni texto, nada inventado.
  assert.doesNotMatch(shareMatchText(card), /MVP/);
  assert.doesNotMatch(matchCardLines(card).join('\n'), /MVP/);
  const plain: string[] = [];
  drawMatchCard(fakeCtx(plain), { ...mvpCard, isMvp: false }, null, 1080);
  assert.ok(!plain.some((t) => t.includes('MVP')));
});

test('detectMatchMvp: KUB4_BR fue el JMV real de la 9178890999 (datos OpenDota)', () => {
  // Equipo ganador (Dire) de la partida real 9178890999, 29/12/2026.
  const match: any = {
    radiant_win: false,
    players: [
      { player_slot: 128, account_id: 1242630127, hero_id: 43, personaname: 'KUB4_BR', kills: 18, deaths: 7, assists: 19, gold_per_min: 554, xp_per_min: 1083, hero_damage: 40627, tower_damage: 8834, hero_healing: 0 },
      { player_slot: 129, account_id: 1697509855, hero_id: 75, personaname: 'XTM', kills: 14, deaths: 12, assists: 28, gold_per_min: 476, xp_per_min: 877, hero_damage: 28618, tower_damage: 5745, hero_healing: 0 },
      { player_slot: 130, hero_id: 16, personaname: 'Meli', kills: 10, deaths: 7, assists: 25, gold_per_min: 529, xp_per_min: 1064, hero_damage: 35609, tower_damage: 2178, hero_healing: 0 },
      { player_slot: 131, hero_id: 42, personaname: '*ElPatrón*', kills: 9, deaths: 13, assists: 25, gold_per_min: 541, xp_per_min: 986, hero_damage: 27153, tower_damage: 5902, hero_healing: 0 },
      { player_slot: 132, hero_id: 9, personaname: 'Valhier', kills: 3, deaths: 9, assists: 29, gold_per_min: 348, xp_per_min: 751, hero_damage: 15078, tower_damage: 923, hero_healing: 0 },
      { player_slot: 2, hero_id: 64, personaname: 'OTTAWAOSAKA', kills: 17, deaths: 6, assists: 14, gold_per_min: 654, xp_per_min: 1038, hero_damage: 0, tower_damage: 0, hero_healing: 0 },
    ],
  };
  const mvp = detectMatchMvp(match);
  assert.equal(mvp?.personaname, 'KUB4_BR');
  assert.equal(mvp?.player_slot, 128);
});

test('chooseShareMode: archivo si se puede, texto si no, descarga en último caso', () => {
  assert.equal(chooseShareMode({ canShareFiles: true, hasShare: true }), 'file');
  assert.equal(chooseShareMode({ canShareFiles: false, hasShare: true }), 'text');
  assert.equal(chooseShareMode({ canShareFiles: false, hasShare: false }), 'download');
});

test('drawMatchCard dibuja la tarjeta completa sin arte (degradación elegante)', () => {
  const texts: string[] = [];
  const ctx: any = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: '',
    globalAlpha: 1,
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
    beginPath: () => {},
    moveTo: () => {},
    arcTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    stroke: () => {},
    fill: () => {},
    save: () => {},
    restore: () => {},
    drawImage: () => { throw new Error('sin arte en este test'); },
    measureText: (t: string) => ({ width: t.length * 18 }),
    fillText: (t: string) => texts.push(t),
  };
  drawMatchCard(ctx, card, null, 1080);
  const all = texts.join(' | ');
  assert.match(all, /ÚLTIMA PARTIDA · HOY 08:41/);
  assert.match(all, /DERROTA/);
  assert.match(all, /Chaos Knight/);
  assert.match(all, /Superados/);
  assert.match(all, /DotaScope/);
  assert.match(all, /best-87\.github\.io/);
  assert.doesNotMatch(all, /localhost/);
});

import {
  dedupeStoredNotifications,
  mergeNotificationWithDedup,
  notificationDedupeKey,
  shouldEmitNotification,
  type DotaNotification,
} from '../src/utils/notifications';

test('30/12 Silencer de ayer: re-notificar no duplica ni re-marca "ahora"', () => {
  const yesterday = Date.parse('2026-12-29T20:53:00Z');
  const existing: DotaNotification[] = [{
    id: 'orig', accountId: 1697509855, title: 'Nueva Partida: Silencer',
    body: 'XTM · Silencer · K/D/A 14/12/28 · Victoria · 29/12, 17:53',
    tag: 'new_match_9179000000', data: { matchId: 9179000000, accountId: 1697509855 },
    timestamp: yesterday, read: true,
  }];
  const again: DotaNotification = {
    ...existing[0], id: 'nuevo', timestamp: Date.parse('2026-12-30T12:40:00Z'), read: false,
  };
  const merged = mergeNotificationWithDedup(existing, again);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'orig');
  assert.equal(merged[0].timestamp, yesterday);
  assert.equal(merged[0].read, true);
  // Ledger: misma partida+cuenta nunca se re-emite, ni días después.
  const key = notificationDedupeKey('new_match_9179000000', 1697509855, { matchId: 9179000000 });
  assert.equal(key, 'new_match_9179000000:1697509855');
  assert.equal(shouldEmitNotification({ [key!]: yesterday }, key, yesterday + 3 * 86400_000), false);
  // La misma partida en otra cuenta sí es un aviso distinto.
  const otherKey = notificationDedupeKey('new_match_9179000000', 123, { matchId: 9179000000 });
  assert.equal(shouldEmitNotification({ [key!]: yesterday }, otherKey, yesterday + 1000), true);
  // Duplicados ya guardados por el bug se limpian quedándose la fila antigua.
  const cleaned = dedupeStoredNotifications([again, existing[0]]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].timestamp, yesterday);
});
