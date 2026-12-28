# Fase 1 — Correcciones críticas y optimización del consumo

Sin D1, sin servicios nuevos, sin cambios visuales. Rama para revisión;
no desplegar sin aprobación. Antes de desplegar el Worker hay que crear
el secreto `ADMIN_TOKEN` en Cloudflare y quitar el `schedule` de
`.github/workflows/push-cron.yml` (pegado manual del usuario).

## Cambios
- `worker/src/index.js`: `POST /run` y `POST /test` exigen Bearer
  `ADMIN_TOKEN` (comparación en tiempo constante); respuestas sin IDs ni
  diagnósticos. Cron `scheduled` intacto. KV: `state` solo si cambió,
  `diag` muestreado 15 min o ante error/alerta. OAuth Google cacheado en
  el isolate. Steam: detalle solo si la última partida es nueva
  (1 llamada/cuenta/min en régimen estable, KDA conservado en el aviso).
- Cliente: poller 45s -> 150s, rango solo tras partida nueva o 30 min,
  SW 45s -> 150s. `usePlayer` selectivo por pantalla (Perfil 4,
  Mis Héroes 1, Análisis 1). TTL: player/wl/heroes/totals/counts 5 min,
  rankings/ratings/wardmap 15 min, matches/recent 60s,
  hero_lore/ability_ids 24h en memoria.

## Consumo antes -> después (estimación auditoría)
- KV escrituras: 2.880/día -> solo cambios + diag <=96/día.
- Steam: 5.760 -> 1.440 llamadas/día/cuenta (límite 100k: ~17 -> ~69 cuentas).
- OpenDota sesión 10 min: 35-55 -> ~15-22 llamadas.
- Cron duplicado GitHub: -96 corridas/día al quitar el schedule
  (Firestore -96R lecturas/día, OpenDota -192R/día).

## Riesgos
- Sin `ADMIN_TOKEN` creado, /run y /test responden 401 (el cron sigue).
- Datos de perfil hasta 5-15 min menos frescos entre pantallas.
- Aviso en app abierta puede tardar hasta 150s; push servidor cubre cerrada.
- Firestore sigue listando todo cada minuto (~33 documentos límite Free):
  siguiente fase, no esta.
