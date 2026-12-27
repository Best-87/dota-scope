# Fase 4 — Optimización avanzada

## Auditoría Fase 3
- Correcto: AnalysisPage lazy, avatares pro cacheados, query sin remonte, fuentes recortadas.
- Restante: SearchPage, BattleReport, Historial y Némesis entraban al bundle inicial; sin prefetch predictivo ni restauración de scroll; caché corta OpenDota sin límite; foco visible inconsistente.

## Implementado
- Lazy SearchPage, BattleReportTab, ProfileHistoryTab y NemesisAndPrey con fallback.
- Prefetch selectivo al hover/touch de enlaces, respeta Save-Data y una vez por ruta.
- Restauración de scroll por ruta en sessionStorage.
- Caché corta OpenDota acotada a 200 entradas (memoria en sesiones largas); dedupe/TTL/429 existentes conservados.
- Tokens de movimiento 140/220ms, foco dorado visible, respuesta táctil, reduced-motion global.
- Sin cambios de datos, cálculos, API, Firebase, OTA, PWA ni identidad visual.

## Medición real
- Fase 3: index JS 477.75 KB, gzip 144.52 KB.
- Fase 4: index JS 407.36 KB, gzip 127.55 KB.
- Chunks nuevos: SearchPage 13.23, BattleReport 20.73, Historial 29.05, Némesis 7.70 KB.
- vendor-charts 433.38 KB sigue lazy en vistas con gráficos.
- Tests 89/89, build/typecheck OK. Lighthouse no disponible: no se declara LCP/INP/CLS.

## Descartado / pendiente
- Web Worker: cálculos actuales no medidos como bloqueo; complejidad sin evidencia.
- SWR agresivo: riesgo mostrar datos viejos como actuales.
- Reescribir CSS/Recharts: riesgo alto sin medición de campo.
- Pendiente: Lighthouse, capturas y prueba en teléfono.
