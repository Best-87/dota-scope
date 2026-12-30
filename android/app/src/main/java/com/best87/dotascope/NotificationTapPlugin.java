package com.best87.dotascope;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/**
 * Red de seguridad del tap de notificación: MainActivity captura los extras
 * del intent (FCM y notificación local, en frío y en caliente) y los guarda
 * en preferencias nativas; JS los consume al arrancar y al volver a primer
 * plano. El listener JS de Capacitor se registra de forma asíncrona y en
 * arranque en frío el evento puede perderse antes de que exista: el tap no
 * abría la partida. Sin dependencias nuevas.
 */
@CapacitorPlugin(name = "NotificationTap")
public class NotificationTapPlugin extends Plugin {

    static final String PREFS = "dotascope_notification_tap";
    static final String KEY_PENDING = "pending_tap_json";
    static final String KEY_AT = "pending_tap_at";

    /** Claves de datos que el Worker/cliente ponen en el aviso. */
    private static final String[] DATA_KEYS = {
        "tag", "matchId", "accountId", "route", "profileName"
    };

    /**
     * Extrae los datos del aviso del intent y los persiste. FCM entrega las
     * claves data como extras directos; la notificación local de Capacitor
     * mete el JSON completo en "LocalNotficationObject" (sic, nombre del
     * plugin) con el objeto extra dentro.
     */
    public static void captureIntent(Context context, Intent intent) {
        if (intent == null) return;
        try {
            JSONObject data = new JSONObject();
            Bundle extras = intent.getExtras();
            if (extras != null) {
                for (String key : DATA_KEYS) {
                    Object value = extras.get(key);
                    if (value != null) data.put(key, String.valueOf(value));
                }
                String localObject = extras.getString("LocalNotficationObject");
                if (localObject != null) {
                    JSONObject parsed = new JSONObject(localObject);
                    JSONObject extra = parsed.optJSONObject("extra");
                    if (extra != null) {
                        for (String key : DATA_KEYS) {
                            String value = extra.optString(key, "");
                            if (!value.isEmpty() && !data.has(key)) data.put(key, value);
                        }
                    }
                }
            }
            // Solo taps con destino real: partida o ruta interna.
            if (!data.has("matchId") && !data.has("route")) return;
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            prefs.edit()
                .putString(KEY_PENDING, data.toString())
                .putLong(KEY_AT, System.currentTimeMillis())
                .apply();
        } catch (Exception ignored) {
            // Un intent sin datos de aviso no debe romper el arranque.
        }
    }

    /** Entrega (y limpia) el tap capturado; vacío si no hay o ya es viejo. */
    @PluginMethod
    public void consumePendingTap(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String json = prefs.getString(KEY_PENDING, null);
            long at = prefs.getLong(KEY_AT, 0);
            prefs.edit().remove(KEY_PENDING).remove(KEY_AT).apply();
            // Tap de hace más de 10 minutos ya fue atendido o quedó obsoleto.
            if (json != null && System.currentTimeMillis() - at <= 10 * 60 * 1000) {
                JSONObject data = new JSONObject(json);
                JSObject dataObject = new JSObject();
                for (String key : DATA_KEYS) {
                    String value = data.optString(key, "");
                    if (!value.isEmpty()) dataObject.put(key, value);
                }
                ret.put("data", dataObject);
                ret.put("at", at);
            }
        } catch (Exception ignored) {
            // Sin tap pendiente: JS sigue con el listener habitual.
        }
        call.resolve(ret);
    }
}
