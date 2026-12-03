// Type minimal local pour éviter la dépendance à @capacitor/cli tant qu'elle n'est pas installée.
type CapacitorConfig = Record<string, any>;

/**
 * Configuration Capacitor pour SF Musique 3.0 (iOS / Android).
 *
 * L'application est d'abord un projet Electron + React (Vite). Le build web
 * (`npm run build`) produit le dossier `dist/`, qui est la source servie par
 * Capacitor. Les fonctionnalités spécifiques à l'application de bureau
 * (téléchargements via `window.sf`, scan de bibliothèque, alarmes, etc.)
 * sont désactivées ou remplacées par des polyfills côté web sur mobile.
 *
 * Prérequis pour iOS (voir docs/IOS-BUILD.md) :
 *   - macOS + Xcode 15+
 *   - Compte Apple Developer (pour la signature et la distribution)
 *   - `npm install` puis `npx cap add ios`
 */
const config: CapacitorConfig = {
  appId: 'com.sfgroup.sfmusique',
  appName: 'SF Musique',
  webDir: 'dist',
  server: {
    // En développement, pointer vers le serveur Vite local :
    // url: 'http://localhost:3000',
    // cleartext: true,
  },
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
