# DotaScope Push — Cloudflare Worker (cada 1 minuto)

Reemplaza el cron de GitHub Actions (que se retrasa o no dispara): revisa
OpenDota **cada 1 minuto** y manda el push FCM en cuanto una partida aparece
nueva/parseada o cambia el rango. Gratis en el plan Workers Free
(100.000 peticiones/día; el cron usa ~1.440/día).

## Despliegue (una sola vez, ~10 min)

1. Cuenta gratis en https://dash.cloudflare.com (sin tarjeta).
2. En tu PC, con Node instalado:
   ```bash
   cd worker
   npx wrangler login
   npx wrangler kv namespace create PUSH_STATE
   ```
   Pega el `id` que devuelve en `wrangler.toml` (reemplaza `REEMPLAZAR_CON_ID_DE_KV`).
3. Secreto de Firebase (el mismo JSON de la cuenta de servicio que ya está
   en GitHub como `FIREBASE_SERVICE_ACCOUNT`; descárgalo de nuevo desde
   Firebase → Configuración → Cuentas de servicio si no lo guardaste):
   ```bash
   npx wrangler secret put FIREBASE_SERVICE_ACCOUNT
   ```
   Pega el JSON completo cuando lo pida. **Nunca** lo subas al repo.
4. Publica:
   ```bash
   npx wrangler deploy
   ```
5. Secreto admin (Fase 1): `npx wrangler secret put ADMIN_TOKEN` con un
   valor largo aleatorio guardado fuera del repo. `POST /run` y `POST /test`
   exigen `Authorization: Bearer <ADMIN_TOKEN>`; sin él responden 401.
   Prueba: `curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" https://dotascope-push.<tu-subdominio>.workers.dev/run`
   y revisa los logs con `npx wrangler tail`.

## Alternativa sin PC (dashboard)

Workers & Pages → Create Worker → pega el contenido de `src/index.js` →
Settings → Triggers → Cron `*/1 * * * *` → Settings → Variables: secreto
`FIREBASE_SERVICE_ACCOUNT` → KV: crear namespace y bindearlo como `PUSH_STATE`.

## Notas

- La primera corrida por jugador crea línea base sin notificar.
- Tokens muertos se borran solos de Firestore.
- El cron de GitHub (`push-cron.yml` cada 15 min) es redundante con el
  cron del Worker (cada 1 min): quitar su `schedule` y dejar solo
  `workflow_dispatch` manual de emergencia (pegar el workflow a mano,
  el conector no puede modificar workflows).


## Clave de Steam (recomendado, gratuita)

La clave de OpenDota es de pago; sin clave limita por IP compartida de
Cloudflare (429) y los avisos con la app cerrada se retrasan. La Steam Web
API es gratuita y pasa a ser la fuente principal de partidas nuevas:

1. Entra en https://steamcommunity.com/dev/apikey con tu cuenta Steam,
   dominio `best-87.github.io`, acepta y copia la clave. No la pegues en chats.
2. Cloudflare → Workers & Pages → `dotascope-push2` → Settings →
   Variables and Secrets (runtime) → Add → Secret, nombre exacto
   `STEAM_API_KEY`, valor la clave → Deploy/Guardar.
3. Verifica con `POST /run` + Bearer admin (arriba): responde
   `{"ok":true,"players":N,"devices":N}` sin diagnósticos por cuenta.

Con la clave se revisan todas las cuentas cada minuto, sin gate de OpenDota.
OpenDota queda de respaldo (análisis parseado y rango).
