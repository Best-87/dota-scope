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
import com.getcapacitor.annotation.CapacitorPlugin;

/** Selector nativo de sonidos de notificación del teléfono + canales con URI. */
@CapacitorPlugin(name = "SoundPicker")
public class SoundPickerPlugin extends Plugin {
    private static final int REQUEST_PICK = 4711;
    private PluginCall pendingCall;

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
        pendingCall = call;
        startActivityForResult(call, intent, REQUEST_PICK);
    }

    @Override
    protected void handleOnActivityResult(int requestCode, int resultCode, Intent data) {
        super.handleOnActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_PICK || pendingCall == null) return;
        PluginCall call = pendingCall;
        pendingCall = null;
        if (resultCode != Activity.RESULT_OK || data == null) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }
        Uri uri = data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
        JSObject ret = new JSObject();
        ret.put("cancelled", false);
        if (uri == null) {
            ret.put("silent", true);
        } else {
            ret.put("uri", uri.toString());
            Ringtone ringtone = RingtoneManager.getRingtone(getContext(), uri);
            ret.put("title", ringtone != null ? ringtone.getTitle(getContext()) : "Sonido del teléfono");
            Uri defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            ret.put("isDefault", defaultUri != null && defaultUri.equals(uri));
        }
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
            manager.createNotificationChannel(channel);
        }
        call.resolve();
    }
}
