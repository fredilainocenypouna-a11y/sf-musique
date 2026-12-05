# Publier SF Musique sur le Microsoft Store (Partner Center)

Guide complet pour construire le paquet Windows et l'envoyer dans Partner Center.
Le paquet est produit par `electron-builder` au format **AppX/MSIX full-trust** — c'est le
seul format accepté pour une application de bureau sur le Store.

---

## 1. Ce qui est déjà prêt dans le projet

| Élément | Emplacement | Rôle |
| --- | --- | --- |
| Identité du paquet | `package.json` → `build.appx` | Nom réservé, éditeur, identifiant d'application |
| Tuiles et icônes MSIX | `build/appx/*.png`, `build/icon.ico` | Générées par `npm run build:icons` |
| Script de build Store | `npm run build:store` | Produit `dist-app/SF-Musique-<version>-x64.appx` |
| Script installeur classique | `npm run build:win` | `.exe` NSIS (téléchargement direct, hors Store) |
| Téléchargement YouTube | `youtube-download.cjs`, `src/components/YouTubeDownloadSection.tsx` | Vidéos conservées dans `<userData>/media/youtube` |
| Visuels de la fiche Store | `store-assets/` | Logo 300×300, 150×150, 71×71, affiches 720×1080 et 1440×2160 |

---

## 2. Réserver l'application dans Partner Center

1. Compte développeur Microsoft (19 $ une fois) : <https://developer.microsoft.com/store/register>.
2. Partner Center → **Applications et jeux** → **Nouveau produit** → **Application Windows**.
3. **Réserver un nom** (« SF Musique » ou une variante disponible).
4. Ouvrir **Gestion de l'application → Identité de l'application**. Recopier les trois valeurs
   dans `package.json` → `build.appx` :

| Partner Center | `package.json` → `build.appx` |
| --- | --- |
| Nom du package (`Package/Identity/Name`) | `identityName` |
| Éditeur (`Package/Identity/Publisher`, commence par `CN=`) | `publisher` |
| Nom complet de l'éditeur (`Package/Properties/PublisherDisplayName`) | `publisherDisplayName` |

Les valeurs présentes (`SFGroup.SFMusique`, `CN=75BD0E73-…`, `SF_Group`) proviennent d'une
réservation existante : **elles doivent correspondre exactement** à celles affichées dans
Partner Center, sinon l'envoi du paquet est refusé (`0x80073CFB` à l'installation, erreur
d'identité à la soumission).

`applicationId` (« SFMusique ») est libre : alphanumérique, sans espace.

---

## 3. Construire le paquet

Prérequis sur la machine de build : Windows 10/11 x64, Node.js 20 ou plus, ~2 Go libres.
`electron-builder` télécharge lui-même `makeappx.exe` : le SDK Windows n'est **pas** nécessaire.

```bash
npm install
npm run build:icons     # régénère build/icon.ico et build/appx/*.png
npm run build:store     # → dist-app/SF-Musique-3.2.1-x64.appx
```

`build:store` récupère aussi `yt-dlp` (`npm run prepare:ytdlp` → `resources/bin/yt-dlp.exe`,
non versionné) puis l'inclut dans le paquet via `build.win.extraResources` : c'est l'outil qui
télécharge les vidéos YouTube dans l'application. Le binaire est copié tel quel dans le MSIX
(`bin/yt-dlp.exe`) : pour le mettre à jour, relancer `npm run prepare:ytdlp -- --force` puis
refaire un envoi dans Partner Center.

Le fichier à envoyer dans Partner Center est **`dist-app/SF-Musique-<version>-x64.appx`**.

Aucune signature n'est nécessaire : le Store signe le paquet avec son propre certificat
pendant la certification (le build affiche `AppX is not signed … Windows Store only build`,
c'est normal). Une signature n'est utile que pour l'installation hors Store.

Si le build échoue sur `ERROR: Cannot create symbolic link` (fichiers macOS de l'archive
`winCodeSign`), Windows refuse la création de liens symboliques à une session non élevée :
lancer `scripts\build-windows-store.cmd` en administrateur, ou activer le mode développeur.

Configuration technique appliquée dans `package.json` :

- `runFullTrust` : capacité ajoutée automatiquement par `electron-builder` (obligatoire pour
  Electron). L'application démarre son serveur local `http://127.0.0.1:38417` (nécessaire aux
  lecteurs YouTube intégrés) — en full-trust, aucune capacité réseau supplémentaire n'est à
  déclarer pour cela.
- `minVersion` 10.0.17763.0 (Windows 10 1809), `maxVersionTested` 10.0.22621.0.
- Langues déclarées : `fr-FR` (principale), `en-US`.

---

## 4. Tester le paquet avant l'envoi

```powershell
# Paramètres → Système → Pour les développeurs → Mode développeur
Add-AppxPackage -Path ".\dist-app\SF-Musique-3.2.1-x64.appx"

# Désinstallation
Get-AppxPackage -Name SFGroup.SFMusique | Remove-AppxPackage
```

À vérifier : démarrage, lecture d'un fichier local, radio, podcast, TV, mini-lecteur,
touches multimédia, et absence de demande d'élévation administrateur.

---

## 5. Soumettre dans Partner Center

1. **Packages** → déposer le `.appx`. La version du paquet doit être **supérieure** à la
   précédente ; `electron-builder` la construit à partir de `version` dans `package.json`
   (`3.2.1` → `3.2.1.0`). Incrémenter `version` pour chaque nouvel envoi.
2. **Propriétés** : catégorie (Divertissement → Musique), déclaration de capacités
   (aucune question piège : le paquet n'utilise ni caméra ni micro au niveau système,
   la saisie du micro karaoké passe par l'API web du navigateur intégré).
3. **Description de la fiche (fr-FR)** : description courte et longue, au moins une
   **capture d'écran de bureau** (1366×768 minimum, PNG), logos depuis `store-assets/` :
   - `icone_300x300.png` → logo de l'application (1:1, 300×300)
   - `icone_150x150.png` → vignette
   - `icone_71x71.png` → petite vignette
   - `affiche_720x1080.png` et `affiche_1440x2160.png` → affiche (9:16)
4. **Classification d'âge** : questionnaire IARC (répondre « oui » à la présence de
   contenu audio/vidéo fourni par des tiers : YouTube, radios, podcasts).
5. **Politique de confidentialité** : URL obligatoire — reprendre celle de
   <https://sf-musique.app/>. Indiquer que les clés API YouTube/Jamendo sont saisies par
   l'utilisateur et stockées localement, et qu'aucune donnée n'est envoyée à l'éditeur.
6. **Support** : adresse e-mail de contact et site d'aide.
7. **Tarification et disponibilité** : gratuite, marchés francophones au minimum,
   Windows 10 build 17763 ou plus récent, x64.
8. **Notes pour la certification** (utile, cela accélère la validation) :

   > Application Electron hors ligne/hybride. Ouvre un serveur HTTP local sur
   > 127.0.0.1:38417 uniquement pour servir son interface (obligatoire pour les lecteurs
   > YouTube intégrés). Aucun compte n'est requis ; les clés API optionnelles se saisissent
   > dans l'écran de bienvenue. Les mises à jour sont gérées par le Store.

9. **Envoyer à la certification**. Délai habituel : de quelques heures à 3 jours ouvrés.

---

## 6. Points de vigilance pour la certification

- **Mises à jour** : dans un paquet MSIX, `electron-updater` ne fonctionne pas et
  l'application le détecte déjà (`updatesSupported()` renvoie `false` sur Windows) ; elle
  affiche simplement le lien vers les versions publiées. Les mises à jour passent par le
  Store.
- **Associations de fichiers** : le manifeste déclare bien les 10 extensions audio
  (`.mp3`, `.wav`, `.flac`, `.ogg`, `.oga`, `.opus`, `.m4a`, `.aac`, `.wma`, `.weba`) à partir
  de `build.fileAssociations`. Windows demande à l'utilisateur d'accepter SF Musique comme
  lecteur ; une application du Store ne peut pas s'imposer par défaut.
- **Contenu tiers** : le Store demande que l'application ne diffuse pas de contenu dont
  l'utilisateur ne détient pas les droits. Le module YouTube/ TV/ radio doit rester présenté
  comme un lecteur de flux légitimes ; ne pas livrer d'URL de flux non autorisées en dur.
- **Téléchargement YouTube** : les vidéos sont stockées uniquement dans les données privées
  de l'application (`<userData>/media/youtube`) et jamais dans le dossier Téléchargements ;
  le manifeste ne demande donc aucune capacité supplémentaire. L'extraction est faite par
  `yt-dlp.exe` (Unlicense), inclus dans le paquet et lancé en tant que processus fils avec le
  FFmpeg de l'application : aucune installation supplémentaire n'est demandée à l'utilisateur.
  En revanche, le téléchargement de vidéos YouTube n'est pas autorisé par les conditions
  d'utilisation de YouTube : mentionner dans la fiche Store et dans les notes de certification
  que la fonction est réservée aux contenus dont l'utilisateur détient les droits — c'est le
  point le plus susceptible d'être contesté pendant la certification.
- **Pas d'élévation** : ne pas ajouter `requireAdministrator` ; le paquet doit s'installer
  et tourner en utilisateur standard.
- **Version** : Partner Center refuse un paquet dont la version est inférieure ou égale à
  celle déjà publiée. `3.2.0` en premier envoi, puis `3.2.1`, `3.3.0`, etc.

---

## 7. Dépannage

| Symptôme | Cause probable |
| --- | --- |
| `makeappx.exe` introuvable | Téléchargement `winCodeSign` bloqué (proxy/antivirus) : relancer le build avec le réseau autorisé |
| `ERROR: Cannot create symbolic link` | Extraction de `winCodeSign` : lancer `scripts\build-windows-store.cmd` en administrateur (ou activer le mode développeur) |
| `error APPX0002: The 'Identity' attribute is invalid` | `identityName` ou `publisher` ne correspond pas à la réservation Partner Center |
| `0x80073CFB` à l'installation locale | Un paquet de même identité/version est déjà installé : désinstaller d'abord |
| Envoi refusé : « package family name mismatch » | Le nom réservé a changé : récupérer à nouveau les trois valeurs dans `Identité de l'application` |
| Icônes génériques sur la tuile | `npm run build:icons` n'a pas tourné avant `build:store` (le script est déjà enchaîné dans `build:store`) |
