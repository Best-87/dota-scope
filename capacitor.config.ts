import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.best87.dotascope',
  appName: 'DotaScope',
  webDir: 'dist',
  backgroundColor: '#0a0908',
  plugins: {
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
