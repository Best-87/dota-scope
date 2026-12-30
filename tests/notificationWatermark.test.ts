import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceWatermark,
  cleanupAllInboxes,
  collapseDuplicatesAcrossInboxes,
  isBelowWatermark,
  seedWatermarks,
  watermarkFor,
} from '../src/utils/notificationWatermark';
import type { DotaNotification } from '../src/utils/notifications';
import { MatchPollerEngine, type PollerState } from '../src/hooks/useMatchPoller';
import {
  consumePendingNotificationRoute,
  storePendingNotificationRoute,
} from '../src/utils/notificationTap';
import { planNewMatchAlert } from '../worker/src/index.js';

// Caso real 30/12: Silencer de XTM (29/12 17:53) reaparecía como "ahora"
// tras v1.8.61. El aviso original llegó por FCM con la app cerrada; al
// abrir el perfil de XTM el poller, con su estado por detrás, la proponía
// de nuevo junto a la de Chaos Knight del 30/12.
const XTM = 1697509855;
const SILENCER = 9179000000;
const CHAOS = 9180132184;
const NOW = Date.UTC(2026, 11, 30, 14, 16);

function memStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

const silencerRow: DotaNotification = {
  id: 'vieja-1',
  accountId: XTM,
  title: '⚔️ Nueva Partida: Silencer',
  body: 'XTM · Silencer · K/D/A 14/12/28 · Victoria · 29/12, 17:53 · Toca para ver el análisis.',
  tag: `new_match_${SILENCER}`,
  data: { matchId: SILENCER },
  timestamp: Date.UTC(2026, 11, 29, 20, 53),
  read: true,
};

function match(id: number, endedAgoMs: number): any {
  return {
    match_id: id,
    hero_id: 75,
    start_time: Math.floor((NOW - endedAgoMs) / 1000) - 1800,
    duration: 1800,
    player_slot: 0,
    radiant_win: true,
    version: 0,
  };
}

function engineWith(opts: {
  matches: any[];
  state: PollerState;
  watermark: number;
  emitted: number[];
  advanced: number[];
}) {
  const engine = new MatchPollerEngine({
    fetchRecent: async () => opts.matches,
    fetchRankTier: async () => null,
    loadState: () => opts.state,
    saveState: () => {},
    syncSw: () => {},
    getWatermark: () => opts.watermark,
    advanceWatermark: (_id, matchId) => opts.advanced.push(matchId),
    now: () => NOW,
    isVisible: () => true,
    isOnline: () => true,
    setIntervalFn: () => 0,
    clearIntervalFn: () => {},
    setTimeoutFn: () => 0,
    clearTimeoutFn: () => {},
    random: () => 0,
  });
  engine.setAccount(XTM);
  engine.setCallbacks({
    onNewMatch: (m) => opts.emitted.push(m.match_id),
    onMatchParsed: () => {},
  });
  return engine;
}

const behindState: PollerState = {
  lastMatchId: SILENCER - 1000,
  lastChecked: NOW - 200_000,
  knownParsed: [],
  notifiedMatchIds: [],
  baselineAt: NOW - 86_400_000,
  lastRankCheckAt: NOW,
};

test('Silencer legacy sin ledger + poller por detrás: cero emisiones, solo avisa Chaos', async () => {
  // Bandeja con la fila vieja, ledger vacío: la marca se siembra de la bandeja.
  const storage = memStorage({
    [`dotascope_notifications_u_${XTM}`]: JSON.stringify([silencerRow]),
  });
  const watermark = watermarkFor(XTM, storage);
  assert.equal(watermark, SILENCER);

  const emitted: number[] = [];
  const advanced: number[] = [];
  const engine = engineWith({
    matches: [match(CHAOS, 3600_000), match(SILENCER, 20 * 3600_000)],
    state: { ...behindState },
    watermark,
    emitted,
    advanced,
  });
  await engine.poll(true);
  assert.deepEqual(emitted, [CHAOS], 'Silencer nunca se re-emite');
  assert.ok(advanced.includes(CHAOS), 'la marca avanza hasta la más reciente');
});

test('sin fila local (FCM con app cerrada): varias de golpe, solo la última avisa', async () => {
  const emitted: number[] = [];
  const advanced: number[] = [];
  const engine = engineWith({
    matches: [match(CHAOS, 3600_000), match(SILENCER, 20 * 3600_000)],
    state: { ...behindState },
    watermark: SILENCER - 1000,
    emitted,
    advanced,
  });
  await engine.poll(true);
  assert.deepEqual(emitted, [CHAOS], 'la intermedia se absorbe en silencio');
});

test('la más reciente no es fresca: ninguna avisa y la marca absorbe', async () => {
  const emitted: number[] = [];
  const advanced: number[] = [];
  const engine = engineWith({
    matches: [match(CHAOS, 30 * 3600_000), match(SILENCER, 50 * 3600_000)],
    state: { ...behindState },
    watermark: SILENCER - 1000,
    emitted,
    advanced,
  });
  await engine.poll(true);
  assert.deepEqual(emitted, []);
  assert.ok(advanced.includes(CHAOS));
});

test('siembra de marca: bandejas de todas las cuentas, poller y ledger', () => {
  const storage = memStorage({
    [`dotascope_notifications_u_${XTM}`]: JSON.stringify([silencerRow]),
    dotascope_notifications_u_guest: JSON.stringify([
      { ...silencerRow, id: 'g', accountId: null, tag: `new_match_${SILENCER + 5}`, data: undefined },
    ]),
    [`dotascope_poller_state_u_${XTM}`]: JSON.stringify({
      lastMatchId: CHAOS,
      notifiedMatchIds: [SILENCER],
    }),
    dotascope_notification_dedupe_v1: JSON.stringify({
      [`new_match_${SILENCER + 9}:${XTM}`]: NOW,
      [`parsed_${CHAOS + 100}:${XTM}`]: NOW,
    }),
  });
  const marks = seedWatermarks(storage);
  assert.equal(marks[XTM], CHAOS, 'gana el máximo entre bandeja, poller y ledger');
  assert.equal(marks[0], SILENCER + 5, 'legacy sin cuenta siembra el comodín');
  // Persistida y monótona: avanzar con un id menor no retrocede.
  assert.equal(advanceWatermark(XTM, SILENCER, storage), CHAOS);
  assert.equal(advanceWatermark(XTM, CHAOS + 50, storage), CHAOS + 50);
  assert.equal(watermarkFor(XTM, storage), CHAOS + 50);
  assert.equal(isBelowWatermark(CHAOS, SILENCER), true);
  assert.equal(isBelowWatermark(CHAOS, CHAOS), false, 'en la igualdad decide el ledger');
});

test('duplicados entre cuentas colapsan a la más antigua, leída si no es fresca', () => {
  const dupOtherAccount: DotaNotification = {
    ...silencerRow,
    id: 'dup-activa',
    accountId: 111,
    timestamp: NOW - 3600_000,
    read: false,
  };
  const { inboxes, changed } = collapseDuplicatesAcrossInboxes(
    [
      { accountId: 111, list: [dupOtherAccount] },
      { accountId: XTM, list: [silencerRow] },
    ],
    NOW,
  );
  assert.equal(changed, true);
  const all = inboxes.flatMap((b) => b.list);
  assert.equal(all.length, 1);
  assert.equal(all[0].id, 'vieja-1');
  assert.equal(all[0].timestamp, silencerRow.timestamp, 'fecha real, nunca "ahora"');

  // Fila única vieja sin leer: queda leída tras la ventana de frescura.
  const stale = collapseDuplicatesAcrossInboxes(
    [{ accountId: XTM, list: [{ ...silencerRow, read: false }] }],
    silencerRow.timestamp + 25 * 3600_000,
  );
  assert.equal(stale.inboxes[0].list[0].read, true);
});

test('cleanupAllInboxes persiste el colapso y siembra la marca', () => {
  const storage = memStorage({
    [`dotascope_notifications_u_${XTM}`]: JSON.stringify([silencerRow]),
    dotascope_notifications_u_111: JSON.stringify([
      { ...silencerRow, id: 'dup', accountId: 111, timestamp: NOW - 60_000, read: false },
    ]),
  });
  assert.equal(cleanupAllInboxes(storage, NOW), true);
  const kept = JSON.parse(storage.map.get(`dotascope_notifications_u_${XTM}`) || '[]');
  const other = JSON.parse(storage.map.get('dotascope_notifications_u_111') || '[]');
  assert.equal(kept.length, 1);
  assert.equal(other.length, 0);
  assert.equal(watermarkFor(XTM, storage), SILENCER);
});

test('Worker: latest menor o igual que lastMatchId nunca alerta', () => {
  const complete: any = {
    match_id: SILENCER,
    kills: 14,
    deaths: 12,
    assists: 28,
    radiant_win: true,
    player_slot: 0,
    hero_id: 75,
    start_time: Math.floor(NOW / 1000) - 7200,
    duration: 1800,
  };
  assert.equal(planNewMatchAlert({ lastMatchId: CHAOS }, complete, NOW).action, 'none');
  assert.equal(planNewMatchAlert({ lastMatchId: SILENCER }, complete, NOW).action, 'none');
  assert.equal(
    planNewMatchAlert({ lastMatchId: SILENCER - 1 }, complete, NOW).action,
    'alert',
    'una realmente nueva sí alerta',
  );
});

test('tap FCM frío/caliente: doble entrega (JS + captura nativa) navega una vez', () => {
  const storage = memStorage();
  const data = {
    tag: `new_match_${CHAOS}`,
    matchId: String(CHAOS),
    accountId: String(XTM),
    route: `/match/${CHAOS}`,
  };
  // Frío: la captura nativa guarda la ruta y el router la consume con cuenta.
  assert.equal(storePendingNotificationRoute(data, NOW, storage), true);
  const pending = consumePendingNotificationRoute(NOW + 1000, storage, memStorage());
  assert.equal(pending?.route, `/match/${CHAOS}`);
  assert.equal(pending?.accountId, XTM);
  // La entrega JS tardía del mismo tap no vuelve a guardar ni a navegar.
  assert.equal(storePendingNotificationRoute(data, NOW + 2000, storage), false);
  assert.equal(consumePendingNotificationRoute(NOW + 3000, storage, memStorage()), null);
  // Un tap distinto y posterior sí pasa.
  const other = { ...data, tag: `new_match_${CHAOS + 1}`, matchId: String(CHAOS + 1), route: `/match/${CHAOS + 1}` };
  assert.equal(storePendingNotificationRoute(other, NOW + 4000, storage), true);
});
