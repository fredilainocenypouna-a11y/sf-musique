import type { ActiveView } from '../types';

/** Liste unique des raccourcis : sert à l'écran d'aide (touche ?) et aux tests. */
export interface ShortcutGroup {
  title: string;
  items: { keys: string[]; label: string }[];
}

export const SHORTCUTS: ShortcutGroup[] = [
  {
    title: 'Lecture',
    items: [
      { keys: ['Espace'], label: 'Lecture / pause' },
      { keys: ['N'], label: 'Titre suivant' },
      { keys: ['P'], label: 'Titre précédent' },
      { keys: ['J'], label: 'Reculer de 10 secondes' },
      { keys: ['L'], label: 'Avancer de 10 secondes' },
      { keys: ['Maj', '←'], label: 'Reculer de 5 secondes' },
      { keys: ['Maj', '→'], label: 'Avancer de 5 secondes' },
      { keys: ['Maj', '↑'], label: 'Monter le volume' },
      { keys: ['Maj', '↓'], label: 'Baisser le volume' },
      { keys: ['+'], label: 'Monter le volume' },
      { keys: ['-'], label: 'Baisser le volume' },
      { keys: ['M'], label: 'Couper / remettre le son' },
      { keys: ['S'], label: 'Lecture aléatoire' },
      { keys: ['R'], label: 'Répétition' },
      { keys: ['Ctrl', '←'], label: 'Titre précédent' },
      { keys: ['Ctrl', '→'], label: 'Titre suivant' },
    ],
  },
  {
    title: 'Écran « En lecture »',
    items: [
      { keys: ['←'], label: 'Reculer de 5 secondes' },
      { keys: ['→'], label: 'Avancer de 5 secondes' },
      { keys: ['↑'], label: 'Monter le volume' },
      { keys: ['↓'], label: 'Baisser le volume' },
    ],
  },
  {
    title: 'Navigation',
    items: [
      { keys: ['Ctrl', 'K'], label: 'Recherche rapide et commandes' },
      { keys: ['Ctrl', '1…9'], label: 'Aller à un onglet (Accueil, Recherche, Bibliothèque…)' },
      { keys: ['?'], label: 'Afficher cette aide' },
      { keys: ['Échap'], label: 'Fermer une fenêtre' },
    ],
  },
  {
    title: 'Télévision',
    items: [
      { keys: ['Espace'], label: 'Lecture / pause de la chaîne' },
      { keys: ['F'], label: 'Plein écran' },
      { keys: ['Page ↑'], label: 'Chaîne suivante' },
      { keys: ['Page ↓'], label: 'Chaîne précédente' },
      { keys: ['0…9'], label: 'Taper un numéro pour aller à une chaîne' },
      { keys: ['M'], label: 'Couper / remettre le son' },
      { keys: ['↑', '↓'], label: 'Volume' },
    ],
  },
];

/** Ordre des onglets pour Ctrl+1 … Ctrl+9. */
export const VIEW_ORDER: ActiveView[] = ['home', 'search', 'library', 'playlists', 'radio', 'tv', 'podcasts', 'stats', 'settings'];

export const viewForDigit = (digit: string): ActiveView | null => {
  const n = Number(digit);
  return Number.isInteger(n) && n >= 1 && n <= VIEW_ORDER.length ? VIEW_ORDER[n - 1] : null;
};

/** Gère la saisie d'un numéro de chaîne (« 1 », « 2 » → 12) : renvoie le nouveau tampon, vidé s'il est trop ancien. */
export function appendDigit(buffer: string, digit: string, lastAt: number, now: number, maxLen = 4): string {
  const base = now - lastAt > 1500 ? '' : buffer;
  return (base + digit).slice(-maxLen);
}
