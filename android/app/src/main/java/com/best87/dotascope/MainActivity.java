package com.best87.dotascope;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SoundPickerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
