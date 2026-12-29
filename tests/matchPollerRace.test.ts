import test from 'node:test';
import assert from 'node:assert/strict';
import { MatchPollerEngine, type PollerState } from '../src/hooks/useMatchPoller.ts';
import type { RecentMatch } from '../src/api/types.ts';

// Carrera de cambio de cuenta en el poller: peticiones controladas con
// promesas diferidas, almacenamiento en memoria y reloj virtual. Cada
// escenario del encargo tiene su assert verificable.

const A = 111;
const B = 222;
let now = 1_700_000_000_000;

function match(id: number, version = 0): RecentMatch {
  return {
    match_id: id,
    player_slot: 0,
    radiant_win: true,
    duration: 1800,
    game_mode: 22,
    lobby_type: 7,
    hero_id: 1,
    start_time: Math.floor(now / 1000) - 3600,
    kills: 1, deaths: 1, assists: 1,
    xp_per_min: 0, gold_per_min: 0, hero_damage: 0, tower_damage: 0,
    hero_healing: 0, last_hits: 0,
    version,
  } as RecentMatch;
}

function seededState(lastMatchId: number): PollerState {
  return {
    lastMatchId,
    lastChecked: now - 200_000,
    knownParsed: [],
    baselineAt: now - 86_400_000,
    lastRankTier: 50,
    lastRankCheckAt: now, // rango no vence: sin llamada extra salvo partida nueva
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function setup() {
  now = 1_700_000_000_000;
  const storage = new Map<number, PollerState>();
  storage.set(A, seededState(1000));
  storage.set(B, seededState(2000));
  const saved: Array<{ accountId: number | null; state: PollerState }> = [];
  const synced: Array<number | null> = [];
  const pending = new Map<number, Array<Deferred<RecentMatch[]>>>();
  const fetchCalls: number[] = [];
  const intervals: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];
  const timeouts: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];

  const engine = new MatchPollerEngine({
    fetchRecent: (accountId) => {
      fetchCalls.push(accountId);
      const d = deferred<RecentMatch[]>();
      const list = pending.get(accountId) ?? [];
      list.push(d);
      pending.set(accountId, list);
      return d.promise;
    },
    fetchRankTier: async () => 50,
    loadState: (accountId) => {
      const s = accountId ? storage.get(accountId) : undefined;
      return s ? JSON.parse(JSON.stringify(s)) : { lastMatchId: null, lastChecked: 0, knownParsed: [] };
    },
    saveState: (accountId, s) => {
      saved.push({ accountId, state: JSON.parse(JSON.stringify(s)) });
      if (accountId) storage.set(accountId, JSON.parse(JSON.stringify(s)));
    },
    syncSw: (accountId) => { synced.push(accountId); },
    now: () => now,
    isVisible: () => true,
    isOnline: () => true,
    setIntervalFn: (fn, ms) => {
      const rec = { fn, ms, cleared: false };
      intervals.push(rec);
      return rec;
    },
    clearIntervalFn: (id) => { (id as { cleared: boolean }).cleared = true; },
    setTimeoutFn: (fn, ms) => {
      const rec = { fn, ms, cleared: false };
      timeouts.push(rec);
      return rec;
    },
    clearTimeoutFn: (id) => { (id as { cleared: boolean }).cleared = true; },
    random: () => 0,
  });

  const events: string[] = [];
  const callbacksFor = (label: string) => ({
    onNewMatch: (m: RecentMatch) => events.push(`${label}:new:${m.match_id}`),
    onMatchParsed: (m: RecentMatch) => events.push(`${label}:parsed:${m.match_id}`),
    onRankChange: (p: number, c: number) => events.push(`${label}:rank:${p}->${c}`),
  });

  const resolveNext = (accountId: number, matches: RecentMatch[]) => {
    const list = pending.get(accountId) ?? [];
    const d = list.shift();
    assert.ok(d, `sin petición pendiente para ${accountId}`);
    d.resolve(matches);
  };

  const rejectNext = (accountId: number, err: unknown) => {
    const list = pending.get(accountId) ?? [];
    const d = list.shift();
    assert.ok(d, `sin petición pendiente para ${accountId}`);
    d.reject(err);
  };

  return { engine, storage, saved, synced, fetchCalls, intervals, timeouts, events, callbacksFor, resolveNext, rejectNext };
}

test('1-4: A resuelve tras cambiar a B: no toca estado, guardado ni callbacks de B', async () => {
  const { engine, storage, saved, events, callbacksFor, resolveNext } = setup();
  engine.setAccount(A);
  engine.setCallbacks(callbacksFor('A'));
  const pollA = engine.poll(); // petición de A en vuelo

  engine.setAccount(B);
  engine.setCallbacks(callbacksFor('B'));
  const stateBBefore = JSON.stringify(engine.currentState);

  resolveNext(A, [match(1001, 1)]); // A resuelve primero, ya con B activa
  await pollA;

  assert.equal(JSON.stringify(engine.currentState), stateBBefore, 'A no modifica el estado de B');
  assert.equal(engine.currentState.lastMatchId, 2000);
  assert.equal(saved.length, 0, 'A no guarda nada tras el cambio');
  assert.equal(storage.get(A)?.lastMatchId, 1000, 'no se guarda estado de B bajo A ni se pisa A');
  assert.equal(storage.get(B)?.lastMatchId, 2000);
  assert.deepEqual(events, [], 'A no genera notificaciones vía callbacks de B');
});

test('5: B inicia su sondeo aunque A siga pendiente; el finally de A no libera el candado de B', async () => {
  const { engine, fetchCalls, events, callbacksFor, resolveNext } = setup();
  engine.setAccount(A);
  engine.setCallbacks(callbacksFor('A'));
  const pollA = engine.poll();

  engine.setAccount(B);
  engine.setCallbacks(callbacksFor('B'));
  const pollB = engine.poll(); // no debe quedar bloqueado por A
  assert.deepEqual(fetchCalls, [A, B], 'B pide aunque A siga pendiente');

  // Anti-solape dentro de B: un segundo poll simultáneo no pide otra vez.
  const pollB2 = engine.poll();
  assert.deepEqual(fetchCalls, [A, B]);

  resolveNext(A, [match(1001, 1)]);
  await pollA;
  // A terminó: no debe liberar el candado de B (sigue en vuelo).
  const pollB3 = engine.poll();
  assert.deepEqual(fetchCalls, [A, B], 'el finally de A no desbloquea a B');

  resolveNext(B, [match(2001, 1)]);
  await Promise.all([pollB, pollB2, pollB3]);
  assert.deepEqual(events, ['B:new:2001', 'B:parsed:2001']);
  assert.equal(engine.currentState.lastMatchId, 2001);
});

test('6: A→B→A con peticiones pendientes: solo vale la última generación', async () => {
  const { engine, saved, events, callbacksFor, resolveNext, fetchCalls } = setup();
  engine.setAccount(A);
  engine.setCallbacks(callbacksFor('A1'));
  const pollA1 = engine.poll();

  engine.setAccount(B);
  engine.setCallbacks(callbacksFor('B'));
  const pollB = engine.poll();

  engine.setAccount(A); // vuelta a A: generación nueva, estado recargado
  engine.setCallbacks(callbacksFor('A2'));
  const pollA2 = engine.poll();
  assert.deepEqual(fetchCalls, [A, B, A]);

  resolveNext(A, [match(1001, 1)]); // la A antigua resuelve primero
  await pollA1;
  assert.deepEqual(events, [], 'la A antigua no notifica aunque A vuelva a ser la cuenta');
  assert.equal(engine.currentState.lastMatchId, 1000, 'la A antigua no toca el estado nuevo');

  resolveNext(B, [match(2001, 1)]);
  await pollB;
  assert.deepEqual(events, [], 'B tampoco notifica tras volver a A');

  resolveNext(A, [match(1002, 1)]); // la A vigente sí procesa
  await pollA2;
  assert.deepEqual(events, ['A2:new:1002', 'A2:parsed:1002']);
  assert.equal(engine.currentState.lastMatchId, 1002);
  assert.ok(saved.every((s) => s.accountId === A), 'solo se guarda bajo la cuenta vigente');
});

test('7: poller normal respeta 150 s y no adelanta el ciclo al volver a la pestaña', async () => {
  const { engine, intervals, timeouts, fetchCalls, callbacksFor, resolveNext } = setup();
  engine.setAccount(A);
  engine.setCallbacks(callbacksFor('A'));
  await engine.start(150_000);

  assert.equal(intervals.length, 1);
  assert.equal(intervals[0].ms, 150_000, 'intervalo de 150 segundos');
  // Catch-up: lastChecked venció hace 200 s, se programa a los 2 s.
  assert.equal(timeouts.length, 1);
  assert.equal(timeouts[0].ms, 2000);

  // Volver a la pestaña antes de vencer el intervalo no pide nada nuevo
  // tras un ciclo reciente.
  timeouts[0].fn();
  assert.deepEqual(fetchCalls, [A]);
  resolveNext(A, [match(1000)]);
  await Promise.resolve();
  await Promise.resolve();
  now += 60_000; // solo 60 s desde el ciclo
  engine.handleVisibility(150_000);
  assert.deepEqual(fetchCalls, [A], 'sin adelantar el ciclo a los 60 s');

  now += 100_000; // 160 s: ya venció
  engine.handleVisibility(150_000);
  assert.deepEqual(fetchCalls, [A, A]);
  resolveNext(A, [match(1000)]);
  engine.stop();
  assert.equal(intervals[0].cleared, true);
});

test('fallo de A tras cambiar a B no aplica backoff al poller de B', async () => {
  const { engine, fetchCalls, callbacksFor, resolveNext, rejectNext } = setup();
  engine.setAccount(A);
  engine.setCallbacks(callbacksFor('A'));
  const pollA = engine.poll();
  engine.setAccount(B);
  engine.setCallbacks(callbacksFor('B'));
  const pollB = engine.poll();
  assert.deepEqual(fetchCalls, [A, B]);
  resolveNext(B, [match(2000)]);
  await pollB;
  rejectNext(A, new Error('429'));
  await pollA;
  const pollB2 = engine.poll();
  assert.deepEqual(fetchCalls, [A, B, B], 'B no quedó frenado por la ejecución antigua');
  resolveNext(B, [match(2000)]);
  await pollB2;
});
