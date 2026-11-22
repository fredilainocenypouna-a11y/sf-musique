/**
 * Appréciations, palmarès et applaudissements du karaoké.
 * La mesure de la voix et le calcul de la note sont dans karaokeEngine.ts (mesures réelles, rien d'inventé).
 */

export interface ContestScoreEntry {
  id: string;
  participantName: string;
  songTitle: string;
  score: number; // 0 - 100
  rating: string;
  badge: string;
  date: number;
  presence?: number; // 0 - 1 : voix présente pendant les paroles
  timing?: number | null; // 0 - 1 : départ des lignes
  stability?: number; // 0 - 1 : notes tenues
}

const LEADERBOARD_KEY = 'sf_karaoke_scores_v3';

/**
 * Calcule l'appréciation, badge et conseils selon le score obtenu (0-100).
 */
export function getKaraokeRating(score: number): {
  rating: string;
  badge: string;
  color: string;
  advice: string;
} {
  const rounded = Math.max(0, Math.min(100, Math.round(score)));

  if (rounded >= 92) {
    return {
      rating: 'Légende Vocale',
      badge: '👑 Star Absolue',
      color: 'text-amber-400',
      advice: 'Voix présente sur presque toutes les paroles, départs bien calés et notes bien tenues. Impressionnant !',
    };
  }
  if (rounded >= 80) {
    return {
      rating: 'Virtuose de la Scène',
      badge: '🌟 Grande Voix',
      color: 'text-cyan-400',
      advice: 'Très bonne présence et notes bien tenues. Une belle prestation !',
    };
  }
  if (rounded >= 65) {
    return {
      rating: 'Belle Performance',
      badge: '🎤 Chanteur Inspiré',
      color: 'text-emerald-400',
      advice: 'Voix bien présente. Travaille les départs de lignes et la tenue des notes pour monter encore.',
    };
  }
  if (rounded >= 45) {
    return {
      rating: 'En Bon Rythme',
      badge: '🎵 Bonne Énergie',
      color: 'text-indigo-400',
      advice: 'Belle tentative. Chante plus souvent pendant les paroles et tiens les notes un peu plus longtemps.',
    };
  }
  return {
    rating: 'Bel Échauffement',
    badge: '🌱 En Progression',
    color: 'text-slate-400',
    advice: 'Bravo pour le courage. Rapproche le micro, chante pendant les paroles et retente ta chance.',
  };
}

/**
 * Sauvegarde une entrée de score dans le palmarès local.
 */
export function saveContestScore(
  participantName: string,
  songTitle: string,
  score: number,
  parts?: { presence?: number; timing?: number | null; stability?: number }
): ContestScoreEntry[] {
  const ratingData = getKaraokeRating(score);
  const entry: ContestScoreEntry = {
    id: `ks_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    participantName: participantName.trim() || 'Chanteur Anonyme',
    songTitle: songTitle.trim() || 'Morceau',
    score: Math.round(score),
    rating: ratingData.rating,
    badge: ratingData.badge,
    date: Date.now(),
    ...(parts ? { presence: parts.presence, timing: parts.timing, stability: parts.stability } : {}),
  };

  const current = getContestLeaderboard();
  current.push(entry);
  // Trier par score décroissant
  current.sort((a, b) => b.score - a.score);

  // Conserver les 50 meilleurs scores
  const trimmed = current.slice(0, 50);

  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore
  }

  return trimmed;
}

/**
 * Récupère le palmarès complet.
 */
export function getContestLeaderboard(): ContestScoreEntry[] {
  try {
    const raw = localStorage.getItem(LEADERBOARD_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [];
}

/**
 * Réinitialise le palmarès.
 */
export function clearContestLeaderboard(): void {
  try {
    localStorage.removeItem(LEADERBOARD_KEY);
  } catch {
    // ignore
  }
}

/**
 * Synthétise un son d'applaudissements et vivats avec l'API Web Audio (aucun fichier externe requis).
 */
export function playApplauseSynthesis(audioCtx: AudioContext): void {
  try {
    const bufferSize = audioCtx.sampleRate * 2.5; // 2.5 secondes
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);

    // Bruit blanc filtré pour simuler les battements de mains
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.35;
    }

    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;

    // Filtre passe-bande typique du bruit d'applaudissements
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1200;
    filter.Q.value = 1.2;

    const gain = audioCtx.createGain();
    const now = audioCtx.currentTime;
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.exponentialRampToValueAtTime(0.4, now + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.3, now + 1.5);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.5);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);

    noise.start(now);
    noise.stop(now + 2.5);
  } catch (err) {
    console.warn('Applause synthesis failed:', err);
  }
}
