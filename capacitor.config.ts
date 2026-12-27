import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.best87.dotascope',
  appName: 'DotaScope',
  webDir: 'dist',
  backgroundColor: '#0a0908',
  plugins: {
    SystemBars: {
      // Iconos claros sobre las barras oscuras siempre: sin esto Capacitor
      // usa el modo claro/oscuro del teléfono y pisa los iconos a oscuros.
      style: 'DARK',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    CapacitorUpdater: {
      // OTA manual auto-hospedado: la app chequea ota/latest.json en Pages.
      autoUpdate: 'off',
      statsUrl: '',
    },
  },
};

export default config;
