# 🎮 DotaScope — Analizador Táctico de Partidas de Dota 2

Plataforma interactiva de analítica y diagnóstico táctico de partidas de Dota 2 impulsada por la telemetría de OpenDota, arquitectura TypeScript estricta, PWA instalable y Coach Táctico con separación estricta entre hechos observados e hipótesis.

![DotaScope](https://img.shields.io/badge/Dota_2-Analytics-red?style=for-the-badge&logo=steam)
![React](https://img.shields.io/badge/React_19-Vite_6-blue?style=for-the-badge&logo=react)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css)

---

## 🚀 Arquitectura y Características Principales

- **Detección Unificada de Posiciones (`Pos 1–5`)** ([positionDetector.ts](src/utils/positionDetector.ts)):
  - Fuente única de verdad compartida entre `MatchDetail`, `MatchAutopsy`, `RoleAnalysis`, `ProfilePage` y `opendotaLaning`.
  - Diferencia carril físico (`lane`, `lane_role`, `is_roaming`) de prioridad económica (`net_worth`, `gold_per_min`, `lh_t@10`, `gold_t@10`), admite asignación manual y reporta confianza (`high`, `medium`, `low`, `unknown`) sin inventar clasificaciones cuando faltan datos.
- **Comparador Temporal de Builds** ([itemComparison.ts](src/utils/itemComparison.ts)):
  - Clasifica compras por etapa real mediante `purchase_log` (`Early <= 15m`, `Mid 15–32m`, `Late > 32m`).
  - Distingue objetos comprados en etapa, mejorados, consumidos, vendidos/ausentes, inventario final sin parsear y no adquiridos; aclara las limitaciones de `/itemPopularity` (frecuencia global histórica, sin filtro por rol, parche o winrate).
- **Autopsia Táctica Contextual** ([matchAutopsy.ts](src/utils/matchAutopsy.ts)):
  - Diagnósticos estructurados que separan **dato observado**, **regla aplicada**, **interpretación**, **contexto** y **nivel de confianza**.
  - Evaluaciones contextuales según composición enemiga, duración y recursos disponibles; diferencia valor `0` confirmado de dato ausente (`N/D` / `null`) e informa índices heurísticos con desglose de factores (`scoreFactors`).
- **Control Real de OpenDota API** ([opendota.ts](src/api/opendota.ts)):
  - Pool con ventana deslizante (`55 req / 60s`), concurrencia limitada, espaciado mínimo, manejo seguro de `HTTP 429` con `Retry-After` y backoff exponencial fuera de la cola, deduplicación GET en vuelo y cachés TTL cortas.
  - Proyección automática de métricas clave (`gold_per_min`, `xp_per_min`, `lane`, `lane_role`, daño) en `getMatches`.
- **Coach Táctico con IA Resiliente y BYOK Seguro** ([useGeminiAnalysis.ts](src/hooks/useGeminiAnalysis.ts), [ai.ts](src/config/ai.ts)):
  - Separación explícita de *hechos verificados*, *hipótesis* y *limitaciones de telemetría* (sin atribuir Roshan/peleas no registradas a caídas económicas).
  - Modo local determinístico siempre disponible; soporte opcional para **Pollinations AI** o **Google Gemini** mediante clave personal BYOK guardada únicamente en `localStorage` del navegador (sin claves incrustadas en variables `VITE_*` del bundle).
- **Objetivos Persistentes, Progreso Histórico y Matchups Personales** ([trainingProgress.ts](src/utils/trainingProgress.ts), [personalMatchups.ts](src/utils/personalMatchups.ts)):
  - Seguimiento persistente de metas por cuenta en `localStorage`, métricas por ventanas `7/14/30/60d` y evolución semanal (`GPM/XPM/WR%`).
  - Matchups personales por posición con muestra mínima (`>= 5` encuentros) sobre historial cacheado.
- **Caché Persistente en IndexedDB y Modo Offline** ([matchCacheDb.ts](src/utils/matchCacheDb.ts)):
  - Persistencia de partidas detalladas y listados recientes con TTL de 7 días, respaldo offline automático e indicadores explícitos de origen (`IndexedDB`, `local`, `offline`).
- **Herramientas Adicionales**:
  - Asistente de Draft, Estadísticas del Meta por bracket, Enciclopedia de Héroes, Base de Datos de Ítems, Mapas de Wards y Posición, Curvas de Oro/XP y Service Worker PWA (`public/sw.js`) compatible con GitHub Pages (`HashRouter`).

---

## 🛠️ Tecnologías

- **Frontend**: React 19 + TypeScript estricto + Vite 6
- **Estilos**: Tailwind CSS + Lucide Icons
- **Gráficas**: Recharts (`RadarChart`, `BarChart`, `AreaChart`, `LineChart`)
- **Datos**: OpenDota API
- **Pruebas**: `esbuild` + `node --test` (sin dependencias de runtime adicionales)

---

## 💻 Desarrollo y Verificación Local

```bash
# Instalar dependencias
npm install

# Iniciar servidor de desarrollo
npm run dev

# Verificar tipos TypeScript
npm run typecheck

# Ejecutar pruebas unitarias (posición, timings, autopsia, rate limiter, coach)
npm test

# Compilar para producción (dist/)
npm run build
```

## Notificaciones

- Campana 🔔 → **Activar Push** pide el permiso del sistema; **Probar Alerta** envía una notificación real con el icono oscuro/dorado y el badge monocromo de la barra de estado (Android).
- Avisos: nueva partida finalizada, análisis (parseo) listo y cambio de rango/medalla, con vibración y clic que abre la partida/perfil. Interruptores por categoría en ⚙️ del panel.
- Iconos: se regeneran en cada build con `npm run icons` (`scripts/generate-icons.mjs`), sin dependencias.
- Límites honestos: no hay servidor push. Con la app abierta se detecta cada ~45 s; con la app instalada, el service worker vigila en segundo plano y Periodic Background Sync (Chrome Android, si el navegador lo concede) revisa periódicamente. Si el sistema mata el proceso y no concede sync, el aviso llega al volver a abrir la app. En iOS hace falta instalar la PWA en pantalla de inicio (16.4+).

## APK Android (Capacitor) + push FCM

- App nativa con Capacitor: `appId com.best87.dotascope`, proyecto en `android/`.
- `android/app/google-services.json` incluido (proyecto Firebase `dotascope-56879`); en CI puede inyectarse desde el secreto `GOOGLE_SERVICES_JSON`.
- Push: plugin `@capacitor/push-notifications`. **Registro automático**: al
  aceptar notificaciones y entrar con tu Steam ID, la APK escribe su token en
  Firestore (`devices/{sha256(token)}`), así compartir la app no requiere tocar
  secretos: cada amigo se registra solo y recibe avisos de sus partidas.
- Servidor push: `scripts/push-check.mjs` en GitHub Actions cada 15 min
  (`.github/workflows/push-cron.yml`). Lee los dispositivos de Firestore,
  agrupa por Steam ID y revisa OpenDota por jugador. Secreto necesario:
  `FIREBASE_SERVICE_ACCOUNT`. `FCM_TOKENS` + `STEAM_ACCOUNT_ID` quedan solo
  como fallback si Firestore está vacío.

### Activar Firestore (una vez, dueño del proyecto Firebase)
1. Consola Firebase → **Firestore Database** → **Crear base de datos** →
   modo **producción** → ubicación `southamerica-east1` (São Paulo).
2. Pestaña **Reglas**: pega el contenido de `firestore.rules` y **Publicar**.
   Las reglas dejan que la APK cree/actualice su dispositivo con campos
   validados, pero nadie puede leer/listar/borrar desde el cliente.
- APK debug: workflow `.github/workflows/android.yml`, artefacto `dotascope-apk`.


## APK: firma estable (actualizar sin desinstalar)
Genera una vez tu keystore y guárdalo bien:
`keytool -genkeypair -v -keystore dotascope.keystore -alias dotascope -keyalg RSA -keysize 2048 -validity 10000`
Secretos en GitHub Actions: `ANDROID_KEYSTORE_BASE64` (base64 del archivo),
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (=dotascope), `ANDROID_KEY_PASSWORD`.
Pega el workflow `android.yml` actualizado. La primera APK firmada así exige
desinstalar la debug anterior una última vez; después actualiza encima.
Si reinstalas, el token FCM cambia pero la APK se re-registra sola en
Firestore al abrirla con tu Steam ID: no hay que tocar secretos.

## Actualizaciones OTA de la APK

La APK usa `@capgo/capacitor-updater` en modo manual auto-hospedado: al
abrir, chequea `https://best-87.github.io/dota-scope/ota/latest.json`,
descarga el bundle web nuevo (zip con checksum SHA-256) y lo aplica al
reiniciar/background. Si un bundle no confirma `notifyAppReady()`, Capgo
hace rollback al anterior. En la campana se ve la versión web y hay botón
**Buscar actualización** (aplica de inmediato).

- `npm run build` genera `dist/ota/bundle-<version>.zip` + `latest.json`
  (`scripts/make-ota.mjs`); el deploy de Pages los publica.
- **Cambios web** (pantallas, textos, lógica JS): llegan por OTA, sin
  reinstalar.
- **Cambios nativos** (icono, permisos, plugins, firma, versión Android):
  requieren APK nueva.

<!-- ota v1.5 redeploy -->

<!-- android signing build trigger -->
