# SF Musique 3.0 — Build iOS

Ce document décrit comment produire une version installable de SF Musique 3.0 pour iOS.

## Prérequis

- macOS (Mac physique ou machine virtuelle macOS) avec Xcode 15 ou plus récent.
- Compte Apple Developer (payant) pour la signature et la distribution (TestFlight / App Store).
- Node.js 20+ et npm.
- CocoaPods (`sudo gem install cocoapods`).

## Étapes

1. Installer les dépendances :

   ```bash
   npm install
   npm install --save-dev @capacitor/cli @capacitor/core @capacitor/ios
   ```

2. Construire le web :

   ```bash
   npm run build
   ```

3. Ajouter la plateforme iOS (une seule fois) :

   ```bash
   npx cap add ios
   ```

4. Synchroniser les assets web vers le projet iOS :

   ```bash
   npx cap sync ios
   ```

5. Ouvrir le projet dans Xcode :

   ```bash
   npx cap open ios
   ```

6. Dans Xcode :
   - Sélectionner l'équipe de signature (Signing & Capabilities).
   - Choisir un appareil ou un simulateur.
   - Lancer (⌘R) pour tester.
   - Pour distribuer : Product → Archive, puis uploader vers App Store Connect (TestFlight / App Store).

## Limitations connues sur iOS

- Les fonctionnalités spécifiques à l'application de bureau (téléchargements via `window.sf`, scan de bibliothèque locale, alarmes, mode mini-lecteur) sont désactivées sur mobile.
- La lecture YouTube utilise l'API IFrame, qui fonctionne dans WKWebView mais avec les restrictions habituelles (pas de lecture en arrière-plan sans configuration).
- Le stockage hors-ligne repose sur IndexedDB (capacité limitée par le navigateur). Pour une vraie gestion de fichiers, il faudrait utiliser `@capacitor/filesystem`.
- La synchronisation cloud des playlists n'est pas encore implémentée.

## Publication sur un dépôt GitHub public

Le code source est disponible publiquement sur :
https://github.com/fredilainocenypouna-a11y/sf-musique

Les utilisateurs peuvent cloner le dépôt et suivre ce guide pour compiler eux-mêmes la version iOS.
La distribution App Store nécessite un compte Apple Developer et ne peut pas être automatisée sans celui-ci.

## Build automatisé via GitHub Actions (sans Mac local)

Un workflow GitHub Actions (`.github/workflows/ios.yml`) compile et signe le `.ipa`
sur un runner macOS. Il se déclenche à la main (`workflow_dispatch`) ou sur un tag
de version (`v*`).

### Secrets GitHub à configurer (Settings > Secrets and variables > Actions)

| Secret | Description |
|---|---|
| `APPLE_CERTIFICATE` | Certificat de distribution (.p12) encodé en base64 |
| `APPLE_CERTIFICATE_PASSWORD` | Mot de passe du .p12 |
| `APPLE_PROVISIONING_PROFILE` | Profil de provisioning (.mobileprovision) encodé en base64 |
| `APPLE_TEAM_ID` | Identifiant de l équipe Apple (ex. ABCDE12345) |
| `KEYCHAIN_PASSWORD` | Mot de passe arbitraire pour le trousseau temporaire du runner |

### Encoder les fichiers en base64

```bash
base64 -i certificate.p12 | pbcopy        # macOS
base64 -w 0 certificate.p12             # Linux
```

Le `.ipa` est publié comme artefact du workflow (et attaché à la release GitHub si déclenché par un tag).
