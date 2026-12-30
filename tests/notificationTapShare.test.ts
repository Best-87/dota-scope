import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consumePendingNotificationRoute,
  pendingFromNotificationData,
  storePendingNotificationRoute,
} from '../src/utils/notificationTap';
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
  dateLabel: 'Hoy 08:41',
  profileName: 'XTM',
};

test('compartir: enlace público real, nunca localhost', () => {
  assert.equal(publicMatchUrl(9180132184), 'https://best-87.github.io/dota-scope/#/match/9180132184');
  const text = shareMatchText(card);
  assert.match(text, /Chaos Knight \(Derrota 8\/13\/2\)/);
  assert.doesNotMatch(text, /localhost/);
  const lines = matchCardLines(card).join('\n');
  assert.match(lines, /DERROTA {2}Chaos Knight {2}Ranked/);
  assert.match(lines, /BAJAS 8 · MUERTES 13 · ASISTENCIAS 2 · DURACIÓN 35:22/);
  assert.doesNotMatch(lines, /localhost/);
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
