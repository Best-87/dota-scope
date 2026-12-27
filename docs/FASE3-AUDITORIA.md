# Fase 3 — Auditoría y rendimiento

## Problemas confirmados
- ProfilePage importaba AnalysisPage estáticamente: Análisis Pro y Recharts entraban al bundle inicial aunque la ruta ya era lazy.
- SearchPage pedía 6 avatares pro en cada montaje, incluso con caché local completa.
- Layout usaba pathname+search como key: cambiar solo query remontaba toda la pantalla y repetía animación.
- Google Fonts cargaba pesos no necesarios; faltaba preconnect a gstatic.
- Muchas imágenes lazy sin decoding async.
- index.css conserva duplicados históricos Dark Fantasy y overrides globales: no se borraron en masa por riesgo visual; queda pendiente consolidación con capturas.

## Mejoras
- AnalysisPage lazy también dentro de Perfil, con skeleton Dark Fantasy.
- Avatares pro: solo se piden los que faltan en caché.
- Key de ruta solo pathname: query no remonta.
- Fuentes: Cinzel 700/800, Inter 400-900 sin 300; preconnect gstatic.
- decoding=async en imágenes lazy.
- Skeleton shimmer y microinteracción de tarjetas con transform/borde, reduced-motion respetado.

## Medición real (build local)
- Antes: index JS 536 KB, gzip 159,516 B.
- Después: index JS 477.17 KB, gzip 144.26 KB (gzip medido 144,008 B).
- AnalysisPage: chunk separado 71.25 KB / gzip 16.90 KB.
- vendor-charts sigue 433.38 KB / gzip 115.02 KB y se carga cuando una vista con gráficos lo necesita; no se declara LCP/INP/CLS sin Lighthouse (no disponible en entorno).
- Tests: 89/89. Build y typecheck OK.

## Descartado / pendiente
- Reescribir CSS global o quitar Recharts: riesgo alto, sin medición de campo.
- Self-host fonts: binarios/licencias y OTA; evaluar aparte.
- Lighthouse, capturas antes/después y prueba en teléfono: pendientes de entorno/dispositivo.
- Polling notificaciones 45s + manual parse 30s + OTA 30min: funciones distintas, dedupe OpenDota existente; no se fusionaron para no romper avisos.
