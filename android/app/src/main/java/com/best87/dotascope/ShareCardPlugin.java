package com.best87.dotascope;

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;

/**
 * Compartir la tarjeta de Última Partida como foto (PNG) con el selector
 * nativo de Android. El WebView de Capacitor no expone navigator.share, así
 * que sin este plugin el APK solo podía copiar texto. Sin dependencias
 * nuevas: escribe el PNG en cache/shared/ y lo sirve con el FileProvider
 * ya declarado en el manifest (file_paths.xml incluye cache-path).
 */
@CapacitorPlugin(name = "ShareCard")
public class ShareCardPlugin extends Plugin {

    @PluginMethod
    public void shareImage(PluginCall call) {
        String base64 = call.getString("base64");
        String text = call.getString("text", "");
        String title = call.getString("title", "Compartir tarjeta");
        String fileName = sanitizeFileName(call.getString("fileName", "dotascope-tarjeta.png"));
        if (base64 == null || base64.isEmpty()) {
            call.reject("Falta la imagen de la tarjeta");
            return;
        }
        // Acepta data URL o base64 pelado.
        int comma = base64.indexOf(',');
        if (base64.startsWith("data:") && comma >= 0) {
            base64 = base64.substring(comma + 1);
        }
        try {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            File dir = new File(getContext().getCacheDir(), "shared");
            if (!dir.exists() && !dir.mkdirs()) {
                call.reject("No se pudo preparar la imagen para compartir");
                return;
            }
            File file = new File(dir, fileName);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(bytes);
            }
            Uri uri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                file
            );
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("image/png");
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            if (text != null && !text.isEmpty()) {
                intent.putExtra(Intent.EXTRA_TEXT, text);
            }
            if (title != null && !title.isEmpty()) {
                intent.putExtra(Intent.EXTRA_SUBJECT, title);
            }
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            // ClipData con la URI: el permiso de lectura llega también a la
            // app que el usuario elija en el selector, no solo al selector.
            intent.setClipData(ClipData.newUri(getContext().getContentResolver(), fileName, uri));
            Intent chooser = Intent.createChooser(intent, title);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            JSObject ret = new JSObject();
            ret.put("shared", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("No se pudo compartir la tarjeta: " + e.getMessage(), e);
        }
    }

    private String sanitizeFileName(String name) {
        String clean = name == null ? "" : name.replaceAll("[^A-Za-z0-9._-]", "_");
        if (clean.isEmpty() || clean.equals(".") || clean.equals("..")) {
            clean = "dotascope-tarjeta.png";
        }
        if (!clean.toLowerCase().endsWith(".png")) {
            clean = clean + ".png";
        }
        return clean;
    }
}
