package com.best87.dotascope;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.content.Intent;
import android.os.Bundle;
import android.view.Window;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SoundPickerPlugin.class);
        registerPlugin(ShareCardPlugin.class);
        registerPlugin(NotificationTapPlugin.class);
        // Tap en frío: capturar los extras del intent antes de que el
        // puente JS exista; JS los consume al arrancar.
        NotificationTapPlugin.captureIntent(this, getIntent());
        super.onCreate(savedInstanceState);
        // Barras del sistema en el color de la app (negro cálido), iconos claros.
        int appColor = Color.parseColor("#0A0908");
        Window window = getWindow();
        window.setBackgroundDrawable(new ColorDrawable(appColor));
        window.setStatusBarColor(appColor);
        window.setNavigationBarColor(appColor);
        window.getDecorView().setBackgroundColor(appColor);
        WindowInsetsControllerCompat controller =
            new WindowInsetsControllerCompat(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        // Tap en caliente (singleTask): misma captura como red de seguridad
        // si el evento JS se pierde; JS deduplica la doble entrega.
        NotificationTapPlugin.captureIntent(this, intent);
    }
}
