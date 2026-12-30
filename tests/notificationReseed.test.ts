import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dedupeStoredNotifications,
  mergeNotificationWithDedup,
  notificationDedupeKey,
  seedLedgerFromNotifications,
  shouldEmitNotification,
  type DotaNotification,
} from '../src/utils/notifications';
import { MatchPollerEngine, type PollerState } from '../src/hooks/useMatchPoller';

// Caso real 30/12: fila vieja de Silencer (XTM, 29/12 17:53) ya en la
// bandeja, ledger vacío (nunca sembrado), y el poller la detecta de nuevo
// tras OTA/APK nuevo. Resultado exigido: cero emisiones nuevas.
const silencerRow: DotaNotification = {
  id: 'vieja-1',
  accountId: 1697509855,
  title: '⚔️ Nueva Partida: Silencer',
  body: 'XTM · Silencer · K/D/A 14/12/28 · Victoria · 29/12, 17:53 · Toca para ver el análisis.',
  tag: 'new_match_9179000000',
  data: { matchId: 9179000000 },
  timestamp: Date.UTC(2026, 11, 29, 20, 53),
  read: true,
};

test('inbox preexistente sin ledger: sembrar bloquea la re-emisión de Silencer', () => {
  const ledger = seedLedgerFromNotifications({}, [silencerRow]);
  const key = notificationDedupeKey('new_match_9179000000', 1697509855, { matchId: 9179000000 });
  assert.equal(shouldEmitNotification(ledger, key, Date.UTC(2026, 11, 30, 13, 31)), false);
});

test('fila legacy sin cuenta ni matchId en data: el tag siembra el comodín', () => {
  const legacy: DotaNotification = { ...silencerRow, accountId: null, data: undefined };
  const ledger = seedLedgerFromNotifications({}, [legacy]);
  const key = notificationDedupeKey('new_match_9179000000', 1697509855, { matchId: 9179000000 });
  assert.equal(shouldEmitNotification(ledger, key), false);
  // Otra partida distinta sí puede emitirse.
  const other = notificationDedupeKey('new_match_9180132184', 1697509855, { matchId: 9180132184 });
  assert.equal(shouldEmitNotification(ledger, other), true);
});

test('duplicados ya guardados se limpian y la fila conserva su fecha real', () => {
  const dup: DotaNotification = { ...silencerRow, id: 'dup-2', timestamp: Date.UTC(2026, 11, 30, 12, 40), read: false };
  const cleaned = dedupeStoredNotifications([dup, silencerRow]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].timestamp, silencerRow.timestamp);
  const merged = mergeNotificationWithDedup(cleaned, { ...dup, id: 'dup-3' });
  assert.equal(merged.length, 1);
  assert.equal(merged[0].timestamp, silencerRow.timestamp);
  assert.equal(merged[0].read, true);
});

test('poller persiste la marca ANTES del callback: cerrar en el hueco no revive', async () => {
  const order: string[] = [];
  let saved: PollerState | null = null;
  const now = Date.UTC(2026, 11, 30, 13, 31);
  const match: any = {
    match_id: 9179000000, hero_id: 75, start_time: Math.floor(now / 1000) - 3600,
    duration: 1800, player_slot: 0, radiant_win: true, version: 0,
  };
  const engine = new MatchPollerEngine({
    fetchRecent: async () => [match],
    fetchRankTier: async () => { order.push('rank'); return null; },
    loadState: () => ({
      lastMatchId: 9178000000, lastChecked: now - 200_000, knownParsed: [],
      notifiedMatchIds: [], baselineAt: now - 86_400_000, lastRankCheckAt: now,
    }),
    saveState: (_id, s) => { order.push('save'); saved = JSON.parse(JSON.stringify(s)); },
    syncSw: () => {},
    now: () => now,
    isVisible: () => true,
    isOnline: () => true,
    setIntervalFn: () => 0,
    clearIntervalFn: () => {},
    setTimeoutFn: () => 0,
    clearTimeoutFn: () => {},
    random: () => 0,
  });
  engine.setAccount(1697509855);
  let emitted = 0;
  engine.setCallbacks({
    onNewMatch: () => { order.push('emit'); emitted += 1; },
    onMatchParsed: () => {},
  });
  await engine.poll(true);
  assert.equal(emitted, 1);
  assert.ok(order.indexOf('save') < order.indexOf('emit'), `orden: ${order.join(',')}`);
  assert.deepEqual(saved!.notifiedMatchIds, [9179000000]);
  assert.equal(saved!.lastMatchId, 9179000000);
});
