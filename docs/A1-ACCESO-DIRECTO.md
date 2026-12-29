# A1 — Optimización del acceso directo a OpenDota

Dirección C con A base aprobada. Sin backend de datos personales, sin
activar `SHARED_GLOBAL_API_BASE`, sin tocar el worker de notificaciones,
Firebase/Firestore, reglas ni cron, sin KV/snapshots y sin cambio visual.

## Qué cambia

1. **Héroes sin duplicadas**: cada ventana (todo/30/15/7…) tiene una sola
   copia compartida por Perfil, Picks, Némesis, Héroes y Draft, persistida
   por cuenta. Cambiar de ventana y volver dentro de la vigencia = 0 red.
2. **Lista de partidas unificada**: una lista por cuenta (la mayor pedida,
   hasta 200) sirve a Perfil (200), Análisis (100/50/20), Historial
   (20 + loadMore por offset) y al poller (recientes) con parámetros
   compatibles; las respuestas parciales se fusionan por `match_id`.
3. **Constantes en una copia con un reloj**: `dotascope_constants_unified_v2`
   sustituye a las tres copias locales (`useConstants`, Enciclopedia,
   Ítems; Meta deja también su copia de heroStats). Las legadas se migran
   una vez conservando su timestamp real y se borran.
4. **Detalle sin re-solicitar**: parseado = vigencia 7 días (memoria +
   IndexedDB/localStorage); sin parsear = 15 s.
5. **Un solo coordinador de parseo** (`src/utils/parseCoordinator.ts`): un
   temporizador por partida compartido por detalle, lista y App, backoff
   6 s → 30 s, sin solapes y aviso una vez por suscriptor.
6. **Persistencia separada por accountId**: claves
   `dotascope_player_v2:{accountId}:{recurso}` y payload validado contra la
   cuenta de la clave; dos cuentas nunca comparten ni se leen entre sí.
7. **SWR seguro**: vencida la vigencia se sirve la copia marcada obsoleta
   con su `fetchedAt` real (`getServedMeta`) y se revalida una sola vez en
   segundo plano; un dato obsoleto nunca se presenta como recién
   actualizado. Sin cambio visual (solo la etiqueta de caché ya existente
   en Análisis puede aparecer con la fecha real).
8. **Poller 150 s** sin solapes, sin catch-up innecesario al abrir/volver
   a la pestaña, una instancia por cuenta, pausa offline y backoff.
9. **Dedupe + backoff con jitter** ante 429/5xx/red, cooldown global ante
   429, caché negativa corta tras agotar reintentos y respaldo offline.
10. **PWA/APK/offline**: el service worker sigue sin cachear datos de
    jugador (solo constantes/CDN); la persistencia local por cuenta da el
    respaldo offline en web y APK con la misma capa.

Contadores verificables en `directAccessStats` (global/jugador/partida/
poller/parseo, intentos reales) y `directCacheStats` (fresh/SWR/dedupe/
revalidaciones/respaldo offline/caché negativa).

## TTL (fresh / SWR)

| Recurso | Fresh | SWR |
|---|---|---|
| Perfil jugador | 15 min | 60 min |
| wl / héroes / totals / counts | 5 min | 60 min |
| Rankings | 30 min | 2 h |
| Ratings / wardmap | 15 min | 2 h |
| Lista de partidas | 60 s | 15 min |
| heroStats (global) | 30 min | 6 h |
| Matchups / itemPopularity | 6 h | 24 h |
| Constantes | 24 h | 7 días |
| Detalle parseado | 7 días | 7 días |
| Detalle sin parsear | 15 s | — |
| Estado job de parseo | 10 s | — |

El refresco manual siempre fuerza red. El poller pide recientes frescas
(`awaitFresh`) y el rango fresco tras partida nueva o cada 30 min.

## Medición antes/después

Método: `node scripts/measure-direct-access.mjs` importa el cliente real
con fetch/localStorage simulados y reloj virtual, reproduce las llamadas
de los consumidores reales por fase y cuenta las peticiones HTTP que
salen, por clase. La línea base se midió antes de implementar, sobre
`main` f3a425e (v1.8.53), con el mismo harness.

| Fase | Global | Jugador | Partida | Parseo | Total antes → después |
|---|---|---|---|---|---|
| A fría perfil cuenta A | 2 → 2 | 8 → 8 | 1 → 1 | 0 → 0 | 11 → 11 |
| B recurrente misma sesión +30 s | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| C reapertura +10 min (memoria limpia) | 0 → 0 | 8 → 6 | 0 → 0 | 0 → 0 | **8 → 6** |
| D navegación héroes/análisis/historial/detalle/meta | 2 → 2 | 3 → 0 | 0 → 0 | 0 → 0 | 5 → 2 |
| E ventanas héroes 7/15/30/todo/15/30/todo | 0 → 0 | 1 → 1 | 0 → 0 | 0 → 0 | 1 → 1 |
| F poller 10 min (4 ciclos 150 s + 2 catch-up) | 0 → 0 | 4 → 4 | 0 → 0 | 0 → 0 | 4 → 4 |
| G vigilante parseo 60 s (detalle+job cada 6 s) | 0 → 0 | 0 → 0 | 10 → 4 | 10 → 5 | 20 → 9 |
| H cambio a cuenta B y vuelta a A | 0 → 0 | 15 → 15 | 0 → 0 | 0 → 0 | 15 → 15 |
| **Total sesión** | 4 → 4 | 39 → 34 | 11 → 5 | 10 → 5 | **64 → 48 (−25 %)** |

Notas honestas:

- La sesión fría no baja: son datos distintos que hay que pedir una vez.
  La ganancia está en reapertura (objetivo ~6 recurrente: **6**),
  navegación y parseo.
- En G el harness modela el vigilante antiguo llamando a la API; el
  coordinador real además espacia los ticks con backoff (6/9/13,5/20/30 s),
  verificado en `tests/directAccessA1.test.ts`.
- En H la vuelta a A revalida porque pasaron >15 min entre fases; se
  sirve al instante desde su copia (SWR) sin mezclar cuentas.
- El poller sigue pidiendo 1 recientes por ciclo de 150 s: es el dato que
  detecta partidas nuevas con la app abierta; lo que desaparece son los
  ciclos innecesarios/solapados, no el ciclo útil.

## Riesgos

- localStorage puede llenarse (lista 200 + constantes): la escritura es
  best-effort y la memoria sigue funcionando si la cuota falla.
- SWR puede mostrar datos de hasta la ventana stale si la revalidación
  falla (offline/429/5xx); siempre marcados con su fecha real.
- La migración de constantes borra las copias legadas solo si la
  unificada quedó guardada.

## Invalidación y refresco (revisión PR #20)

- `invalidatePlayerCache(accountId)` es completa: perfil, héroes (todas las
  ventanas), wl, totals, counts, rankings, ratings, wardmap, lista
  unificada y listas filtradas, en memoria, caché negativa, metadatos y
  persistencia `dotascope_player_v2:{accountId}:…`. Las claves se comparan
  con el accountId como segmento exacto: invalidar 123 nunca toca a 1234.
  Una época por cuenta impide que una petición lanzada antes de invalidar
  repueble la caché al terminar.
- `refreshOpenDotaPlayer()`: primero el POST a OpenDota; solo si tuvo éxito
  se invalida completa la cuenta. Si el POST falla, la caché se conserva.
- Refresco manual de perfil (`getPlayer(id, true)`, también partida nueva
  vía poller): invalida los dependientes de partidas (wl, héroes, totals,
  counts, listas) sin pedir nada por adelantado; cada uno se re-pide una
  vez, deduplicado, en su próxima lectura. rankings/ratings/wardmap
  esperan a su TTL/SWR.
- `getMatch(id, {force:true})` con fallo de OpenDota (429/5xx/red):
  devuelve intencionalmente la copia guardada como respaldo, identificada
  como obsoleta en `getMatchMeta(id)` (`stale: true`,
  `source: 'offline-fallback'`, `fetchedAt` real). El fallback nunca se
  re-guarda con fecha nueva.
