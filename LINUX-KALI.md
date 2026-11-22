# SF Musique 3.0 — préparation Linux (Kali/Debian)

Cette déclinaison conserve le code applicatif V8 Seasonal Experience et ajoute les cibles de packaging Linux x86_64 : Debian `.deb` et AppImage. La configuration Windows AppX est conservée.

## Prérequis sur Kali Linux

Sur Kali Rolling (Debian testing), les paquets ont été renommés avec le suffixe `t64` :

```bash
sudo apt update
sudo apt install -y nodejs npm build-essential libgtk-3-0t64 libnss3 libasound2t64 \
  libxss1 libxtst6 libgbm1 libnotify4 libsecret-1-0 ffmpeg
```

Si ton miroir est plus ancien et que les noms `t64` n'existent pas, utilise les anciens noms :
`libgtk-3-0 libasound2`.

`ffmpeg` système est recommandé : il sert de secours pour la conversion vidéo et le diagnostic.

### AppImage : FUSE 2 n'existe plus sur Kali

Kali 2026.3 ne fournit plus `libfuse2` ni `libfuse2t64` (seulement FUSE 3) : le paquet est introuvable
et `apt` échoue si tu l'ajoutes à la ligne d'installation. Deux solutions :

- utiliser le `.deb` (recommandé) ;
- lancer l'AppImage sans FUSE, en la faisant extraire dans `/tmp` :

  ```bash
  APPIMAGE_EXTRACT_AND_RUN=1 ./dist-app/SF-Musique-3.0.0-x86_64.AppImage
  ```

  Le démarrage est plus lent (extraction à chaque lancement) mais aucune dépendance FUSE n'est requise.

Node.js 22 LTS ou une version LTS compatible est recommandée. Éviter Node 26 pour cette branche Electron 33.

### Lancer en root (fréquent sur Kali)

Electron refuse de démarrer en root avec son bac à sable :
`Running as root without --no-sandbox is not supported`. Dans ce cas seulement, lancer avec
`npm start -- --no-sandbox` (ou `./SF-Musique-3.0.0-x86_64.AppImage --no-sandbox`). En usage normal,
utiliser un compte non privilégié plutôt que de désactiver le bac à sable.

## Installation des dépendances

Depuis le dossier du projet :

```bash
npm ci
```

## Lancer depuis les sources

```bash
npm run build
npm start
```

## Construire les paquets Linux x86_64

```bash
npm run build:linux
```

Les artefacts seront créés dans `dist-app/` :
- `SF-Musique-3.0.0-x64.deb`
- `SF-Musique-3.0.0-x64.AppImage`

(Le nom exact suit `artifactName` : `SF-Musique-<version>-<arch>.<ext>`.)

Pour construire un seul format : `npm run build:linux:deb` ou `npm run build:linux:appimage`.

## Tests

```bash
npm test
```

(équivaut à `npx tsx --test "src/**/*.test.ts"` ; `tsx` est une dépendance de développement).

## Installation du paquet Debian

```bash
sudo apt install ./dist-app/SF-Musique-3.0.0-x64.deb
```

Le nom exact du fichier peut varier selon la version d'electron-builder.

## Notes de portage

- Les chemins de données utilisent `app.getPath('userData')`, donc les données utilisateur sont séparées de Windows et propres à Linux.
- Le scan de bibliothèque est déjà compatible avec les chemins POSIX.
- FFmpeg est recherché via le paquet embarqué puis via le `PATH`; installer `ffmpeg` sur Kali pour garantir les fonctions de conversion et de diagnostic : `sudo apt install ffmpeg`.
- La version Windows/AppX n'est pas remplacée par cette configuration Linux.
- Un build Linux doit être produit sur Linux (ou dans un environnement Linux compatible). L'archive source ne contient pas le binaire Electron Linux.

## État de validation

Le code source et la configuration de packaging sont préparés. Le paquet final doit encore être compilé et testé sur le Kali Linux cible, notamment les fonctions tray, raccourcis multimédias, sélection des dossiers et lecture vidéo/FFmpeg.
