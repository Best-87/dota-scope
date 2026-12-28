# Fase 2 — Etapa 0 + 1: datos globales con caché compartida

Autorizado por el usuario el 2026-12-28. Puerta para la siguiente etapa:
demostrar reducción real de llamadas externas sin degradar la app.

## Qué cambia

- `worker-api/`: Worker nuevo y separado (`dotascope-api`), sin secretos,
  sin KV/D1/cron. Allowlist estricta: constantes (heroes, items, abilities,
  hero_abilities, item_ids, patch, hero_lore, ability_ids), `heroStats`,
  `heroes/{id}/matchups`, `heroes/{id}/itemPopularity`.
- Workers Cache delante (`[cache] enabled`): constantes 24 h + SWR 7 d;
  meta 6 h + SWR 24 h; errores 429/5xx con caché negativa de 30 s.
  Respuestas JSON de OpenDota sin transformar.
- Frontend (`src/api/opendota.ts`): las 11 funciones globales intentan
  primero la API compartida si el flag está activo; cualquier fallo cae a
  OpenDota directo (comportamiento Fase 1). Flag `SHARED_GLOBAL_API_BASE`
  vacío por defecto = desactivado. Contadores `sharedGlobalStats`
  (apiAttempts/apiSuccess/fallbacks) para medir.
- Push/notificaciones intactos: no se tocó `worker/` ni Firestore.

## Consumo antes/después (estimación desde código)

Antes: cada cliente pide los globales directo a OpenDota (constantes una vez
por sesión/caché local, heroStats cada 5 min de TTL local, matchups e
itemPopularity por héroe y sesión). Con N usuarios simultáneos mirando lo
mismo: ~N llamadas upstream por clave y ventana.

Después (flag activo): 1 llamada upstream por clave y TTL (24 h constantes,
6 h meta) para todos los usuarios; el resto son HIT de Workers Cache que ni
ejecutan el Worker. Ejemplo: 100 usuarios abriendo Meta en la misma hora
pasan de ~100 `heroStats` upstream a 1.

Medición real en producción (tras deploy aprobado): `Cf-Cache-Status`
HIT/MISS en respuestas, métricas del Worker en Cloudflare (invocaciones =
MISS) y contadores del cliente. Sin deploy no hay medición real: esto es
estimación, no medición.

## Etapa 0 verificada en la cuenta (2026-12-28, solo lectura)

Plan Free; Workers Cache disponible sin coste ni dominio propio, funciona en
workers.dev, se activa con `cache.enabled=true` en wrangler (ya puesto) o el
selector en Settings del Worker. Solo GET/HEAD se cachean. Los HIT cuentan
contra las 100k requests/día Free pero no consumen CPU. GitHub ya está
conectado en Cloudflare (Best-87, repo dota-scope visible). El Worker de push
tiene la caché desactivada y así debe quedar: no tocar dotascope-push2.

## Despliegue pendiente (requiere aprobación)

1. Cloudflare → Workers & Pages → Create → desde repo Git: seleccionar
   `Best-87/dota-scope` con root directory `worker-api`, nombre
   `dotascope-api`. Sin tocar dotascope-push2.
2. Verificar `/health` y `Cf-Cache-Status: HIT` en la segunda llamada a
   `/constants/heroes` (Etapa 0 en cuenta real).
3. PR aparte activando `SHARED_GLOBAL_API_BASE` con la URL del Worker.
4. Medir una ventana real y reportar antes de autorizar la Etapa 2.

Rollback: vaciar el flag; la app vuelve a directo sin tocar el push.
