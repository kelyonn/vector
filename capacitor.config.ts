import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.vector.app',
  appName: 'Vector',
  webDir: 'dist',
  backgroundColor: '#050607',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SystemBars: {
      style: 'DARK',
      insetsHandling: 'css',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_vector',
      iconColor: '#eef2f6',
    },
  },
};

export default config;
