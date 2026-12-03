/** @type {import('@capacitor/cli').CapacitorConfig} */
const config = {
  appId: 'com.sfgroup.sfmusique',
  appName: 'SF Musique',
  webDir: 'dist',
  server: {},
  ios: {
    contentInset: 'automatic',
    preferredContentMode: 'mobile',
    scheme: 'sfmusique',
    backgroundColor: '#070a12',
  },
  android: {
    backgroundColor: '#070a12',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#070a12',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
  },
};

export default config;
