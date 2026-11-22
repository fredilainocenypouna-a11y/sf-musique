# SF Seasonal Experience V8

## Intégration
- Moteur de détection des événements : `src/services/seasonal.ts`
- Couche visuelle et splash saisonnier : `src/components/SeasonalExperience.tsx`
- Réglages : Paramètres > SF Seasonal Experience
- Logo saisonnier : composant `SeasonalLogo` dans la barre latérale
- Styles : section SF Seasonal Experience dans `src/index.css`

## Préférences
Les préférences sont conservées localement dans `localStorage` sous `sf_seasonal_prefs_v1`. Le pays peut être détecté depuis la locale système ou choisi manuellement. La ville/région est enregistrée comme préférence descriptive ; aucune géolocalisation précise n'est effectuée.

## Calendrier et limites
Le calendrier comprend Noël, Nouvel An, Saint-Valentin, Halloween, Pâques, Pentecôte, Diwali, Holi, Nouvel An lunaire, Ramadan, Aïd el-Fitr et Tabaski. Les dates lunaires fournies sont indicatives et doivent être confirmées localement ; elles ne remplacent pas les annonces officielles. Les dates de fêtes indiennes et lunaires sont embarquées pour 2026–2030 et devront être enrichies pour les années suivantes.

## Préservation
Le moteur est isolé des services de lecture, recherche, bibliothèque et téléchargement. Les thèmes ne remplacent pas le thème clair/sombre de l'utilisateur. Les animations respectent `prefers-reduced-motion`.

## Vérification
L'archive source a été modifiée et les fichiers d'intégration ont été ajoutés. La compilation Vite n'a pas pu être exécutée dans cet environnement : `npm ci` n'a pas terminé dans le délai disponible. Tester sur Windows avec `npm install` puis `npm run build` avant de produire le package Microsoft Store.
