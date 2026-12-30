package com.best87.dotascope;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.view.Window;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SoundPickerPlugin.class);
        registerPlugin(ShareCardPlugin.class);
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
}
