package com.best87.dotascope;

import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Selector nativo de sonidos de notificación del teléfono + canales con URI. */
@CapacitorPlugin(name = "SoundPicker")
public class SoundPickerPlugin extends Plugin {

    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_NOTIFICATION);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, true);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "Sonido de DotaScope");
        String existing = call.getString("existingUri");
        if (existing != null && !existing.isEmpty()) {
            intent.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, Uri.parse(existing));
        }
        // Callback moderno de Capacitor: el método heredado
        // handleOnActivityResult solo se enruta si el requestCode está
        // declarado en @CapacitorPlugin(requestCodes=...); sin eso el
        // resultado del selector nunca llegaba y el sonido no se guardaba.
        startActivityForResult(call, intent, "pickResult");
    }

    @ActivityCallback
    private void pickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }
        Uri uri = Build.VERSION.SDK_INT >= 33
            ? data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI, Uri.class)
            : data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
        JSObject ret = new JSObject();
        ret.put("cancelled", false);
        boolean silent = uri == null;
        boolean isDefault = false;
        String title = null;
        if (silent) {
            ret.put("silent", true);
        } else {
            ret.put("uri", uri.toString());
            Ringtone ringtone = RingtoneManager.getRingtone(getContext(), uri);
            title = ringtone != null ? ringtone.getTitle(getContext()) : "Sonido del teléfono";
            ret.put("title", title);
            Uri defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            isDefault = defaultUri != null && defaultUri.equals(uri);
            ret.put("isDefault", isDefault);
        }
        // Respaldo nativo: si el WebView pierde localStorage (OTA/reinstalación
        // parcial), la preferencia se restaura desde SharedPreferences.
        // No leer de JSObject: getBoolean/getString lanzan JSONException.
        getContext().getSharedPreferences("dotascope", Context.MODE_PRIVATE).edit()
            .putString("sound_mode", silent ? "silent" : isDefault ? "system" : "custom")
            .putString("sound_uri", uri != null ? uri.toString() : null)
            .putString("sound_title", title)
            .apply();
        call.resolve(ret);
    }

    @PluginMethod
    public void savePreference(PluginCall call) {
        getContext().getSharedPreferences("dotascope", Context.MODE_PRIVATE).edit()
            .putString("sound_mode", call.getString("mode"))
            .putString("sound_uri", call.getString("uri"))
            .putString("sound_title", call.getString("title"))
            .apply();
        call.resolve();
    }

    @PluginMethod
    public void getPreference(PluginCall call) {
        android.content.SharedPreferences prefs =
            getContext().getSharedPreferences("dotascope", Context.MODE_PRIVATE);
        JSObject ret = new JSObject();
        ret.put("mode", prefs.getString("sound_mode", null));
        ret.put("uri", prefs.getString("sound_uri", null));
        ret.put("title", prefs.getString("sound_title", null));
        call.resolve(ret);
    }

    /** Crea (o recrea con otro id) un canal cuyo sonido es una URI del sistema.
     *  Android no deja cambiar el sonido de un canal ya creado: por eso el id
     *  lleva un hash de la URI y cada sonido elegido estrena canal. */
    @PluginMethod
    public void createChannel(PluginCall call) {
        String id = call.getString("id");
        String name = call.getString("name", "Alertas DotaScope");
        String uriString = call.getString("uri");
        boolean silent = Boolean.TRUE.equals(call.getBoolean("silent", false));
        if (id == null || id.isEmpty()) { call.reject("Falta id de canal"); return; }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager =
                (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
            NotificationChannel channel =
                new NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Nuevas partidas, análisis listos y cambios de rango");
            channel.enableVibration(true);
            channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            if (silent) {
                channel.setSound(null, null);
            } else if (uriString != null && !uriString.isEmpty()) {
                channel.setSound(Uri.parse(uriString), attrs);
            } else {
                channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), attrs);
            }
            NotificationChannel existing = manager.getNotificationChannel(id);
            Uri wanted = silent ? null
                : (uriString != null && !uriString.isEmpty() ? Uri.parse(uriString)
                    : RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION));
            if (existing != null && wanted != null && !wanted.equals(existing.getSound())) {
                // Android ignora el sonido nuevo en un canal existente: recrear.
                manager.deleteNotificationChannel(id);
            }
            manager.createNotificationChannel(channel);
        }
        call.resolve();
    }
}
