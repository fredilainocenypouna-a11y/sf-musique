/**
 * Module Mixes personnalisés et Radio infinie (Module I) pour SF Musique 3.0
 * Calcul local des mixes du jour (1, 2, 3), enchaînement infini à partir d'un titre,
 * ajustement en direct "J'aime / Je passe" et explication claire du choix.
 */

import { Track } from '../types';

export interface DailyMix {
  id: string;
  number: 1 | 2 | 3;
  name: string;
  theme: string;
  description: string;
  tracks: Track[];
}

export interface RecommendationExplanation {
  track: Track;
  reason: string;
  confidence: number;
}

const PREFERENCES_KEY = 'sf_radio_preferences_v3';

export interface RadioUserPreferences {
  likedArtists: Record<string, number>;
  dislikedArtists: Record<string, number>;
  likedGenres: Record<string, number>;
  dislikedGenres: Record<string, number>;
  lastAdjustedAt: number;
}

export function getRadioPreferences(): RadioUserPreferences {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PREFERENCES_KEY) : null;
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    likedArtists: {},
    dislikedArtists: {},
    likedGenres: {},
    dislikedGenres: {},
    lastAdjustedAt: Date.now(),
  };
}

export function adjustPreferences(track: Track, feedback: 'like' | 'pass'): void {
  const prefs = getRadioPreferences();
  const artist = (track.artist || '').trim().toLowerCase();
  const genre = (track.genre || '').trim().toLowerCase();

  if (feedback === 'like') {
    if (artist) prefs.likedArtists[artist] = (prefs.likedArtists[artist] || 0) + 1;
    if (genre) prefs.likedGenres[genre] = (prefs.likedGenres[genre] || 0) + 1;
  } else {
    if (artist) prefs.dislikedArtists[artist] = (prefs.dislikedArtists[artist] || 0) + 1;
    if (genre) prefs.dislikedGenres[genre] = (prefs.dislikedGenres[genre] || 0) + 1;
  }
  prefs.lastAdjustedAt = Date.now();

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
    }
  } catch {
    // ignore
  }
}

/**
 * Génère les 3 Mixes personnalisés du jour (renouvelés selon la date).
 */
export function generateDailyMixes(availableTracks: Track[]): DailyMix[] {
  if (!availableTracks || availableTracks.length === 0) {
    return [
      {
        id: 'mix_1',
        number: 1,
        name: 'Mix du Jour 1',
        theme: 'Classiques & Découvertes',
        description: 'Sélection renouvelée chaque matin selon vos écoutes',
        tracks: [],
      },
      {
        id: 'mix_2',
        number: 2,
        name: 'Mix du Jour 2',
        theme: 'Rythme & Énergie',
        description: 'Morceaux dynamiques pour vous accompagner',
        tracks: [],
      },
      {
        id: 'mix_3',
        number: 3,
        name: 'Mix du Jour 3',
        theme: 'Détente & Sérénité',
        description: 'Ambiance feutrée et titres acoustiques',
        tracks: [],
      },
    ];
  }

  // Regrouper par genre ou artiste
  const tracksByGenre = new Map<string, Track[]>();
  for (const t of availableTracks) {
    const g = (t.genre || 'Variété').trim();
    const list = tracksByGenre.get(g) || [];
    list.push(t);
    tracksByGenre.set(g, list);
  }

  const dateSeed = new Date().toISOString().slice(0, 10);
  let hash = 0;
  for (let i = 0; i < dateSeed.length; i++) hash = (hash << 5) - hash + dateSeed.charCodeAt(i);

  // Découper la bibliothèque en 3 sous-ensembles harmonieux
  const shuffled = [...availableTracks].sort((a, b) => {
    return (a.title.charCodeAt(0) + hash) % 7 - ((b.title.charCodeAt(0) + hash) % 7);
  });

  const partSize = Math.max(1, Math.ceil(shuffled.length / 3));
  const slice1 = shuffled.slice(0, partSize);
  const slice2 = shuffled.slice(partSize, partSize * 2);
  const slice3 = shuffled.slice(partSize * 2);

  return [
    {
      id: `mix_1_${dateSeed}`,
      number: 1,
      name: 'Mix du Jour 1',
      theme: 'Favoris & Découvertes',
      description: 'Vos artistes préférés et titres complémentaires pour aujourd’hui',
      tracks: slice1.length ? slice1 : shuffled,
    },
    {
      id: `mix_2_${dateSeed}`,
      number: 2,
      name: 'Mix du Jour 2',
      theme: 'Rythme & Tempo',
      description: 'Titres entraînants et instrumentations vives',
      tracks: slice2.length ? slice2 : shuffled,
    },
    {
      id: `mix_3_${dateSeed}`,
      number: 3,
      name: 'Mix du Jour 3',
      theme: 'Douceur & Acoustique',
      description: 'Morceaux calmes et mélodies apaisantes',
      tracks: slice3.length ? slice3 : shuffled,
    },
  ];
}

/**
 * Radio d'un titre : calcule le morceau suivant et explique la suggestion.
 * Priorise Jamendo, Internet Archive et la bibliothèque locale pour préserver le quota YouTube.
 */
export function getNextRadioRecommendation(
  seedTrack: Track,
  candidateTracks: Track[],
  historyTrackIds: Set<string>
): RecommendationExplanation {
  const prefs = getRadioPreferences();
  const seedArtist = (seedTrack.artist || '').toLowerCase().trim();
  const seedGenre = (seedTrack.genre || '').toLowerCase().trim();

  // Écarter les titres déjà écoutés récemment si possible
  let pool = candidateTracks.filter((t) => t.id !== seedTrack.id && !historyTrackIds.has(t.id));
  if (pool.length === 0) {
    pool = candidateTracks.filter((t) => t.id !== seedTrack.id);
  }
  if (pool.length === 0) {
    return {
      track: seedTrack,
      reason: 'Seul morceau disponible dans la file actuelle',
      confidence: 1,
    };
  }

  // Calcul du score de proximité
  const scored = pool.map((t) => {
    let score = 0;
    let reason = 'Suggestion basée sur vos écoutes';
    const artist = (t.artist || '').toLowerCase().trim();
    const genre = (t.genre || '').toLowerCase().trim();

    // Même artiste
    if (artist && seedArtist && artist === seedArtist) {
      score += 40;
      reason = `Même artiste que « ${seedTrack.title} » (${seedTrack.artist})`;
    }
    // Même genre
    if (genre && seedGenre && genre === seedGenre) {
      score += 25;
      reason = `Même genre musical (${seedTrack.genre || 'similaire'})`;
    }
    // Préférences utilisateur ("J'aime")
    if (prefs.likedArtists[artist]) {
      score += prefs.likedArtists[artist] * 10;
      reason = `Proposé car vous avez aimé d’autres titres de ${t.artist}`;
    }
    if (prefs.likedGenres[genre]) {
      score += prefs.likedGenres[genre] * 5;
    }
    // Pénalité pour les "Je passe"
    if (prefs.dislikedArtists[artist]) {
      score -= prefs.dislikedArtists[artist] * 20;
    }
    // Bonus pour sources libres (Internet Archive et Jamendo préservent le quota YouTube)
    if (t.source === 'jamendo' || t.source === 'archive' || t.source === 'local') {
      score += 15;
    }

    return {
      track: t,
      score,
      reason,
      confidence: Math.min(100, Math.max(10, score + 30)),
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];

  return {
    track: best.track,
    reason: best.reason,
    confidence: best.confidence,
  };
}
