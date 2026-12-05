# Journal des modifications — SF Musique

## 3.2.1 — 5 décembre 2026

Téléchargement YouTube : retour clair quand la vidéo est déjà dans l'application.

- **Doublon signalé** : relancer le téléchargement d'une vidéo déjà présente n'affiche plus une action sans effet. L'application indique « Cette vidéo est déjà dans l'application : rien n'a été retéléchargé », rappelle le nom du fichier existant et propose **Lire la vidéo**, qui ouvre l'onglet Vidéos.
- **Ligne existante mise en évidence** dans la liste du Centre de téléchargement (bordure verte), pour la retrouver immédiatement.
- **Fichier disparu** : si l'entrée est marquée terminée mais que son fichier a été supprimé sur le disque, le téléchargement repart sur cette même entrée au lieu d'empiler une seconde ligne identique.
- Version du paquet Microsoft Store : `3.2.1.0`.

## 3.2.0 — 4 décembre 2026

Intégration au bureau Linux : icône système SF Musique, fichier `.desktop` complet et associations de fichiers.

### Icônes et fichier .desktop

- **Jeu d'icônes officiel** livré dans `build/icons/sfmusique/` (16, 32, 48, 64, 128, 256 et 512 px) et embarqué dans les paquets via `extraResources` (`resources/linux-icons`).
- **Installation automatique** au premier lancement de la version installée (`linux-integration.cjs`) : copie des icônes dans `~/.local/share/icons/hicolor/<taille>/apps/sfmusique.png`, sans privilèges et de façon idempotente (une empreinte de version évite de tout refaire à chaque démarrage).
- **Fichier `.desktop`** généré avec `Icon=sfmusique`, `MimeType=audio/mpeg;audio/mp4;audio/x-wav;audio/flac;audio/ogg;video/mp4` et `Categories=AudioVideo;Audio;Player`.
- **Associations par défaut** posées avec `xdg-mime default` pour les six types, puis `gtk-update-icon-cache` et `update-desktop-database`.
- **Paquet .deb** : `after-install` installe les icônes dans le thème hicolor du système, réécrit le `.desktop` avec la liste exacte des types et rafraîchit les caches ; `after-remove` retire ces icônes à la désinstallation. Les AppImages et les installations locales passent par l'intégration au premier démarrage.
- **Icônes de types MIME** (`audio-mpeg`, `audio-mp4`, `audio-x-flac`, `audio-flac`, `audio-x-wav`, `audio-ogg`, `audio-x-generic`, `video-mp4`, `video-x-generic`) installées dans `mimetypes/` de 16 à 512 px : c'est cette icône, et non celle de l'application, que l'explorateur affiche pour un fichier.

### Icônes de fichiers — remplacement global volontaire

- **Comportement assumé, identique à VLC : tous les fichiers de ces types affichent le logo SF Musique, pas seulement ceux ouverts par l'application.**
- Sous GNOME, GTK choisit toujours l'icône du type MIME fournie par le thème **actif**. Tant qu'Adwaita fournit `audio-x-generic`, les icônes déposées dans `hicolor` ne changent donc rien : l'application installe en plus un thème dérivé `sfmusique` qui hérite du thème courant, ne remplace que ces icônes de types MIME, puis l'active (`gsettings set org.gnome.desktop.interface icon-theme sfmusique`). Vérifié dans Nautilus 51 : un MP3 sans pochette affiche le logo.
- **Les pochettes intégrées restent prioritaires** : un fichier qui contient une jaquette affiche sa jaquette, la vignette l'emportant sur l'icône du type MIME.
- Retour en arrière en une commande : `gsettings set org.gnome.desktop.interface icon-theme '<thème précédent>'` (le thème précédent est enregistré dans `~/.config/sf-musique/desktop-integration.json`). Le thème dérivé est reconstruit à chaque changement de version pour suivre le thème choisi.
- Sur les bureaux sans schéma GNOME (`gsettings` absent), seules les icônes `hicolor` sont posées : rien n'est activé et rien ne casse.

### Garde-fous et icône d'application

- **Aucune base devinée** : si la base du thème dérivé n'est pas connue, le thème existant est laissé intact et rien n'est activé (plus de repli implicite sur Adwaita).
- **Aucun thème écrasé** : l'activation n'a lieu qu'au premier réglage — le thème de l'utilisateur est alors enregistré — ou pour suivre notre propre thème ; si l'utilisateur choisit un autre thème, il n'est jamais remplacé.
- **Retour arrière** : `sf-musique --restore-icon-theme` remet le thème précédent en place, supprime le thème dérivé et neutralise durablement l'activation (elle n'est pas rétablie au démarrage suivant). Pour la réactiver, supprimer `~/.config/sf-musique/desktop-integration.json` puis relancer l'application.
- **Icône d'application d'origine conservée** : le lanceur, la fenêtre et le menu gardent l'icône de marque de SF Musique ; seul le logo des fichiers (types MIME) est remplacé, et il est livré séparément (`resources/linux-icons` pour les fichiers, `resources/linux-app-icon` pour l'application).

## 3.1.0 — 4 décembre 2026

Refonte visuelle, thèmes personnalisables, karaoké mot par mot et chaînes de sport vérifiées.

### Interface et design

- **Système de design affiné** : fonds graphite plus profonds, panneaux avec dégradé interne et filet lumineux, verre dépoli plus net, halos d'accent discrets, pochettes avec reflet au survol.
- **Barre de lecture repensée** : pochette plus grande (56 px), anneau d'égaliseur animé pendant la lecture, petit spectre audio réel à droite du titre, halo de couleur d'accent, hauteur légèrement augmentée.
- **Barre latérale** : indicateur vertical sur l'entrée active, état actif toujours lisible, repli et tiroir mobile conservés.
- **Accueil « héros »** : le dégradé de fond est calculé à partir des **deux couleurs dominantes de la pochette** (canvas, avec repli déterministe si l'image distante refuse CORS). Les images et le voile sont rééquilibrés pour rester lisibles.
- **Transitions** : apparition de page, listes décalées, compteur de pochette, respect de « réduire les animations ».

### Thèmes et personnalisation

- **Sélecteur de palette d'accent** dans les paramètres : Azur, Violet, Émeraude, Coucher de soleil, Rose, Or, Graphite, plus une **couleur personnalisée** (sélecteur natif). Toute la palette (accent, accent clair, profond, violet, teinte douce) est dérivée automatiquement de la teinte choisie et appliquée immédiatement à toute l'interface.
- **Thèmes saisonniers refaits** : plus de repeinte intégrale ni d'emoji géant. L'habillage se limite à une ligne colorée de 2 px, un grain presque invisible, une petite vignette et une texture dessinée en CSS sur la bannière « À la une ». La couleur d'accent de l'utilisateur n'est jamais remplacée.
- **Choix manuel** : Standard, Automatique (calendrier et région), Noël, Nouvel An. L'écran de démarrage saisonnier est désormais désactivé par défaut et limité à 1,1 s lorsqu'il est activé.
- **Vraies photos libres de droits** pour Noël (sapin et guirlandes en bokeh, Nguyễn Tiến Thịnh) et le Nouvel An (feux d'artifice dorés, Robert So), sous licence Pexels. Redimensionnées à 1920 px et recompressées (334 Ko et 410 Ko), assombries et fondues dans le dégradé pour rester discrètes ; elles remplacent les textures CSS sur la bannière « À la une » et l'écran de démarrage. Crédits complets dans `docs/PHOTO-CREDITS.md`.

### Karaoké

- **Surlignage mot par mot** sur la ligne active : les mots déjà chantés s'éclairent, le mot en cours est agrandi et auréolé, les suivants restent en retrait. La durée de chaque mot est répartie proportionnellement à sa longueur jusqu'au début de la ligne suivante.
- **Fond illustré par la pochette** du morceau, très flouté, avec voile pour préserver la lisibilité.
- **Bouton plein écran** natif (et sortie du plein écran) dans l'en-tête du karaoké.
- Le réglage du décalage audio/paroles (± 0,1 s) et le recentrage fluide des lignes sont conservés.

### Télévision

- **Nouvelle source « Sport vérifié »** : huit flux FAST gratuits, édités par leurs ayants droit et référencés publiquement par iptv-org — FIFA+ (français et anglais), Red Bull TV, L'Équipe, beIN SPORTS XTRA, Tennis Channel, Africa 24 Sport, NHL Network.
- Chaque adresse a été **testée le 4 décembre 2026** (HTTP 200 + manifeste HLS `#EXTM3U` valide). Olympic Channel (403) et The Cycling Channel (aucune réponse) ont été écartés.
- Aucun flux de rediffusion pirate n'a été ajouté. Les chaînes restent classées par catégorie (Sport, Info, Musique, Généraliste…) et les chaînes qui échouent sont toujours masquées automatiquement, avec possibilité de les rétablir.

### Photos

- `public/assets/seasonal/christmas.jpg` — sapin et lumières chaudes, ambiance feutrée.
- `public/assets/seasonal/newyear.jpg` — gerbe dorée sur ciel bleu nuit.
- Les deux images sont embarquées dans le build (`dist/assets/seasonal/`), donc disponibles hors ligne.

### Qualité

- Version portée à **3.1.0** (`package.json`, `package-lock.json`).
- Traductions anglaises ajoutées pour tous les nouveaux libellés (le test i18n vérifie qu'aucune chaîne française ne reste sans traduction).
- Vérifications exécutées : `tsc --noEmit`, `npm test` (162 tests) et `npm run build`.

### À noter

- Les flux FAST peuvent changer d'adresse ou être géo-restreints selon les pays ; l'application les masque automatiquement en cas d'échec et propose « Ouvrir sur YouTube » lorsque c'est pertinent.
- Jamendo nécessite toujours un Client ID valide dans les paramètres ; son absence ne bloque pas les autres sources.
