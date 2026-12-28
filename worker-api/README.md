# DotaScope API (Fase 2, Etapa 1)

Worker separado del de push. Sirve SOLO datos globales idénticos para todos
(constantes, heroStats, matchups e itemPopularity por héroe) con Workers Cache
delante: una llamada a OpenDota por TTL y clave, compartida entre usuarios.

- Sin secretos, sin KV/D1, sin cron. Allowlist estricta de rutas.
- TTL: constantes 24 h + SWR 7 d; meta 6 h + SWR 24 h; errores 30 s.
- Ante 429/5xx upstream devuelve el error y el frontend cae a OpenDota directo.

## Despliegue (requiere aprobación del usuario)

1. Cloudflare → Workers & Pages → Create → desde repo Git (GitHub ya conectado,
   Best-87): seleccionar `Best-87/dota-scope` con root directory `worker-api`,
   nombre `dotascope-api`. Etapa 0 verificada en la cuenta el 2026-12-28:
   plan Free, Workers Cache sin coste en workers.dev, HIT cuenta contra las
   100k requests/día pero no consume CPU. No tocar dotascope-push2 (su caché
   está desactivada y así debe quedar).
2. Verificar: `GET /health`, luego dos veces `GET /constants/heroes` y
   comprobar `Cf-Cache-Status: HIT` en la segunda.
3. Recién entonces activar el flag en el frontend poniendo la URL del Worker
   en `SHARED_GLOBAL_API_BASE` (`src/api/opendota.ts`) en un PR aparte, o
   probando antes con `localStorage.setItem('dotascope_shared_api_base', '<url>')`.

Rollback: vaciar `SHARED_GLOBAL_API_BASE` (o borrar la clave de localStorage);
la app vuelve a pedir todo directo a OpenDota, como en la Fase 1.
