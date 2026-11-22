# 3e passage : vidéos locales (analyse des dossiers et mémoire après fermeture)

**Les deux défauts avaient des causes précises :**
1. *Le dossier ne montrait rien* : l'analyse passait par une fonction du navigateur (`showDirectoryPicker`) qui ne marche pas de façon fiable dans Electron, et son échec était avalé en silence.
2. *La vidéo ne se relisait plus après redémarrage* : elle n'était gardée que sous forme d'adresse temporaire (`blob:`) et de fichier en mémoire, qui disparaissent à la fermeture. Seul le titre était enregistré.

**La correction (application Windows)** : même méthode que pour la musique. Le programme principal (qui voit ton disque) choisit et analyse les dossiers, **retient le chemin de chaque vidéo** (jamais de copie) et la diffuse à l'écran avec lecture par morceaux (pour pouvoir avancer dans la vidéo).
- Nouveaux fichiers : `videolib-core.cjs`, `videolib.cjs` (ajoutés à la liste du paquet Store dans `package.json`, sinon l'application construite aurait planté au démarrage), `src/services/videoLibrary.ts`.
- Identifiant stable par chemin : la reprise de lecture survit aux redémarrages.
- À chaque ouverture, les dossiers sont revérifiés : nouvelles vidéos ajoutées, fichiers déplacés signalés « introuvables » (jamais supprimés en silence), bouton « Retirer les fichiers introuvables ».
- Panneau des sources : dossiers surveillés (retirables), « Réanalyser », « Ajouter un dossier ».
- Les erreurs ne sont plus avalées : un message est affiché.

**Vérifié avec de vrais fichiers** (`src/tests/videolibCore.test.ts`, `videoPersistence.test.ts`) : analyse de sous-dossiers (accents, espaces, majuscules), fichiers choisis un par un, « fermeture / réouverture » puis lecture octet pour octet, avance dans la vidéo, fichier supprimé, accès refusé hors des dossiers choisis.

**À savoir**
- Les vidéos que tu as ajoutées **avant cette version** n'ont pas de chemin enregistré : elles apparaissent « Fichier introuvable ». Ajoute-les de nouveau (ou ajoute leur dossier), une seule fois.
- Formats : MP4 (H.264/AAC), WebM et la plupart des MKV en H.264 se lisent. AVI, WMV, FLV et les pistes audio AC3/DTS ne se lisent pas avec le lecteur intégré ; l'application le dit au lieu d'échouer.
- Pas testé dans Electron lui-même (impossible ici) : le cœur et la diffusion le sont avec de vrais fichiers, mais le sélecteur de fichiers Windows est à vérifier chez toi.

---

# Mise à jour du 2e passage (après ton premier test)

- **Karaoké, champ du nom** : le curseur sautait à chaque lettre. La fenêtre reprenait le focus à chaque affichage ; elle ne le prend plus qu'à l'ouverture.
- **Vidéothèque vide** : un fichier sans « S01E02 » ni année dans son nom était compté (« 2 ») mais jamais affiché. Tous les fichiers vidéo apparaissent maintenant dans « Films et vidéos » (test de non-régression ajouté).
- **Internet Archive retiré des Vidéos** (il reste dans Explorer, pour l'audio).
- **Séries en ligne** : deux chaînes suggérées (SBS World, DRM DRAMA Français). En ouvrant une chaîne, ses playlists sont **listées automatiquement** (toute nouvelle playlist de la chaîne apparaît toute seule) ; « Suivre cette chaîne » l'ajoute à tes séries. Aucune affirmation « officiel / certifié » : l'application ne vérifie pas les droits.
- Menu latéral plus compact (il tient sans défilement sur une fenêtre normale).
- Compilation vérifiée par ton `npm start` : les 1 898 modules passent. Tests : tous au vert.

---

# Corrections et refonte de SF Musique 3.0

## Ce qui a été corrigé

### 1. Internet Archive (écouter, télécharger, vidéos)
- **Cause des erreurs 404 / 504 / 507** : le code *devinait* le nom des fichiers (`…/download/<id>/<id>.mp3`) au lieu de le lire, et un faux catalogue de secours (identifiants et serveurs inventés) s'affichait dès que la recherche échouait.
- Maintenant : l'application lit la **liste réelle des fichiers** de chaque élément (API `metadata`), choisit la meilleure version (MP3 VBR, h.264…), et affiche l'erreur réelle si archive.org ne répond pas. Aucun faux résultat.
- **Licences** : un élément sans licence n'est plus présenté comme « domaine public » (c'était faux). Seuls le domaine public, les licences Creative Commons et les collections libres (Prelinger, LibriVox) sont proposés ; le nombre de résultats écartés est indiqué.
- Fiche d'élément : lecture de toutes les pistes, « garder hors-ligne », « enregistrer le fichier » avec progression, lien vers la page d'origine, mention de la licence.
- Fichiers : `services/internetArchive.ts`, `components/ArchiveBrowser.tsx`, `components/ArchiveDetailModal.tsx` (13 tests).

### 2. Dramas : faux catalogue supprimé
- Le catalogue contenait des **identifiants YouTube inventés** (d'où « vidéo non disponible »), des affiches au hasard (une porte « 404 »), et l'affirmation fausse « chaînes officielles certifiées, 100 % légal ». Tout a été retiré.
- Nouvel onglet **Séries en ligne** : l'utilisateur ajoute lui-même ses playlists, chaînes ou vidéos YouTube ; l'application ne prétend pas vérifier les droits.
- Quand YouTube refuse une vidéo, la fenêtre dit **pourquoi** (privée, supprimée, lecture hors YouTube interdite…) et propose « Ouvrir sur YouTube » ou « Épisode suivant ».

### 3. Karaoké : vraie mesure du micro
- **Causes du « 50 qui ne bouge pas »** : note de départ fixée à 50, valeurs codées en dur (`activeLyricsRatio: 0.9`), note minimale de 10, gain automatique du micro qui amplifie le silence, et un « Mode Rythme » qui **simulait** une voix avec une sinusoïde.
- Nouveau moteur (`services/karaokeEngine.ts`) : détection de la hauteur (YIN), étalonnage du bruit ambiant, porte vocale, et note = **Présence + Timing + Stabilité**. Sans voix : **0, jamais une note inventée**. Le score ne prétend pas mesurer la « justesse » (on n'a pas la mélodie).
- Test du micro avec jauge réelle avant le concours, choix du micro, messages d'erreur clairs.
- **Nouvelle mise en page** : barre du haut fine, les paroles occupent tout l'écran (défilé centré, taille réglable), réglages dans une fenêtre, note en petit badge.
- 17 tests avec des signaux fabriqués (voix avec vibrato et bruit, accords, silence, chant partiel, retard…).

### 4. Nouveaux épisodes de podcasts
- Avant : vérifiés **seulement à l'ouverture de l'onglet**. Maintenant : au démarrage, **toutes les 30 minutes** pendant que l'application est ouverte, et au retour d'Internet ; pastille rouge sur « Podcasts » ; notification Windows en option (une seule par nouveauté). Application fermée : pas de vérification possible.

### 5. Interface 3.0
- **Cause du « Sombre » inopérant** : Tailwind v4 exige `@custom-variant dark` ; le fichier de styles ne contenait que l'import. Corrigé.
- Nouveau cadre : **menu latéral repliable** (tiroir sur petit écran) + barre du haut avec recherche rapide, lecteur flottant.
- Nouveau système de design (`index.css`) : palette en variables (`sf-*`), animations, cartes, verre dépoli, accessibilité (animations réduites, contraste, focus). 1 106 couleurs en dur remplacées par des jetons de couleur.

### 6. Honnêteté et conformité
- **Paroles protégées retirées du catalogue** (« Believer », « Sugar », « Shape of You », « Bohemian Rhapsody ») ainsi que les paroles inventées de morceaux instrumentaux. Les paroles viennent de LRCLIB à la demande.
- **Politique de confidentialité réécrite** : l'ancienne affirmait que l'adresse IP n'était pas collectée et que la lecture se faisait « sans recouvrement ». Les services tiers (YouTube, Jamendo, archive.org…) voient forcément l'adresse IP.

## À savoir avant de publier

1. **Ce zip est la version web.** Il ne contient pas les fichiers de l'application Windows (`main.cjs`, `preload.cjs`, `library.cjs`, `podcasts.cjs`, dossier `build/`, configuration du paquet Store). Ne remplace pas ton projet 2.16 par ce zip : utilise `sf-musique-3-0-0-windows.zip`, qui contient la version 3.0 sur la base de l'application Windows.
2. **La télécommande téléphone ne fonctionne pas** : elle utilise `BroadcastChannel`, qui ne relie que des onglets du même navigateur sur le même ordinateur, jamais un téléphone. Dans le paquet Windows, son bouton est donc masqué. Pour qu'elle marche vraiment, il faut un petit serveur dans l'application Windows (réseau local, code d'appairage). C'est un chantier à part.
3. **Ne pas ajouter de filtre de permissions** dans `main.cjs` : par défaut, Electron laisse passer le micro, les notifications et le plein écran, dont les lecteurs YouTube ont besoin. Un filtre mal écrit les bloquerait.
4. `npm install` puis `npm run dev` : l'affichage réel n'a pas pu être contrôlé ici (écrans rendus côté serveur seulement).
5. Vérifie le **mode audio en arrière-plan** de YouTube avant l'audit (le lecteur ne doit pas être caché).
6. Dossiers `public/assets/aistudio` et `public/assets/store` : ils embarquent d'anciennes archives et des images du Store (≈ 8 Mo) qui n'ont pas à être livrées dans l'application.

## Tests
`tsx --test src/**/*.test.ts` : 26 fichiers, tous au vert.


## Correctifs V2 — lecteur vidéo et mini-lecteur

- Désactivation de l'accélération matérielle Electron pour contourner les écrans vidéo noirs liés à certains pilotes graphiques Windows/Intel.
- Lecteur vidéo rendu dans un portail au niveau du document : il recouvre toute l'application et masque la barre du lecteur musical pendant le visionnage.
- Ajout des commandes vidéo précédente/suivante et maintien de lecture/pause, avance/recul.
- Ajout d'un message diagnostique si le média démarre sans décoder d'image.
- Ajout de miniatures extraites localement depuis une image décodée, avec cache local léger.
- Ajout d'une action « Retirer de la vidéothèque » qui ne supprime jamais le fichier original. Les fichiers masqués dans un dossier surveillé ne reviennent pas au scan suivant ; réajouter le dossier réactive les éléments masqués.
- Mini-lecteur flottant : masquage du menu, de l'en-tête et de la page principale ; seule la barre de commandes reste visible dans la petite fenêtre.

### Vérifications V2

- 9 tests du cœur de la vidéothèque exécutés avec Node : 9 réussis.
- Vérification syntaxique TypeScript/TSX des fichiers modifiés : réussie.
- Vérification syntaxique Node des fichiers Electron : réussie.
- Build Vite complet non exécuté dans cet environnement : l'installation des dépendances a expiré. Le build final doit donc être confirmé sur le PC Windows avec `npm start`.

## V4 — lecture des vidéos refusées par Chromium (erreur 4)
- Cause : le fichier est bien servi (HTTP 200) mais Chromium/Electron refuse le codec (souvent H.265/HEVC, 10 bits, 4K).
- Solution : si le lecteur reçoit l'erreur 3 ou 4 (ou une image noire), SF Musique bascule automatiquement sur une conversion à la volée
  H.264/AAC (max 1080p) par FFmpeg, fourni via @ffmpeg-installer/ffmpeg. Pas de fichier créé sur le disque.
- Lecture, pause, avance/retour, précédent/suivant et reprise de position fonctionnent aussi en mode converti.
- Nouvelles routes locales : /__probe (durée, codecs) et /__transcode (flux converti).
- Installation : `npm install` (un nouveau paquet est ajouté), puis `npm start`.

## V5 — diagnostic de la conversion
- Le serveur n'annonce plus « 200 OK » avant que FFmpeg ait produit des données : une erreur de conversion renvoie maintenant le message réel de FFmpeg.
- En cas d'échec en mode converti, la fenêtre d'erreur affiche ce message (ou le nombre d'octets reçus).

## V6 — conversion en WebM (VP8 + Opus)
- Constat : Chromium d'Electron refusait même le MP4 H.264 converti (le décodeur H.264 semble absent de cette installation).
- La conversion produit désormais du WebM (VP8/Opus, 720p max), format toujours lisible par Chromium sans codec propriétaire.

## V7 — lecture en 3 niveaux (jamais d'écran noir)
1. Lecture directe par Chromium.
2. Si refusée : conversion WebM (VP8/Opus).
3. Si refusée aussi : mode images — FFmpeg décode la vidéo (JPEG 25 i/s, 720p) et le lecteur dessine les images sur un canvas, synchronisées sur l'audio.
Ce dernier niveau ne dépend d'aucun codec vidéo d'Electron.

## V8 — lecture sans le lecteur audio/vidéo d'Electron
- Image : JPEG décodés par FFmpeg, dessinés sur un canvas. Son : PCM brut décodé par FFmpeg, joué par Web Audio. Aucun codec de Chromium n'est utilisé.
- Les requêtes locales ne passent plus par le gestionnaire d'en-têtes CORS.
- Limites : vitesse de lecture 1× uniquement, pas d'image-dans-l'image, pas de sous-titres intégrés.
