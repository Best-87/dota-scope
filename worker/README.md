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
5. Prueba: abre `https://dotascope-push.<tu-subdominio>.workers.dev/run`
   (debe responder `{"ok":true,...}`) y revisa los logs con
   `npx wrangler tail`.

## Alternativa sin PC (dashboard)

Workers & Pages → Create Worker → pega el contenido de `src/index.js` →
Settings → Triggers → Cron `*/1 * * * *` → Settings → Variables: secreto
`FIREBASE_SERVICE_ACCOUNT` → KV: crear namespace y bindearlo como `PUSH_STATE`.

## Notas

- La primera corrida por jugador crea línea base sin notificar.
- Tokens muertos se borran solos de Firestore.
- El cron de GitHub puede quedar como respaldo o desactivarse; el dedupe
  por tag en la app evita avisos duplicados si ambos corren.


## Clave de OpenDota (recomendado)

Sin clave, OpenDota limita por IP compartida de Cloudflare (429). Crea una clave gratis en https://www.opendota.com/api-keys y agrégala como secreto `OPENDOTA_API_KEY` en el Worker (Settings → Variables and Secrets de runtime). Con clave se revisan todas las cuentas cada minuto.
