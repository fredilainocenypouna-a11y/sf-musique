import type { Track } from '../types';

/**
 * Logique de l'accueil « vivant » : tout ce qui change selon l'heure, le jour et l'écoute.
 * Fonctions pures (sans écran) pour pouvoir les tester.
 */

/** Nombre entier propre au jour local (le même toute la journée, différent demain). */
export function dailySeed(now = new Date()): number {
  return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
}

/** Petit générateur pseudo-aléatoire reproductible (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = items.slice();
  const rand = rng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function greetingFor(hour: number): string {
  if (hour < 5) return 'Bonne nuit';
  if (hour < 12) return 'Bonjour';
  if (hour < 18) return 'Bon après-midi';
  return 'Bonsoir';
}

const PHRASES = [
  'Qu\'est-ce qu\'on met aujourd\'hui ?',
  'Une envie particulière ?',
  'Ta musique t\'attend.',
  'Lance quelque chose, on s\'occupe du reste.',
  'Un titre pour bien commencer ?',
  'Prêt à découvrir du nouveau ?',
  'Le son du moment est là.',
];
export const pickPhrase = (seed: number) => PHRASES[Math.floor(rng(seed)() * PHRASES.length)];

export interface HeroSlide {
  label: string;
  track: Track;
}

const uniq = (list: Track[]) => {
  const seen = new Set<string>();
  return list.filter((t) => t && !seen.has(t.id) && !!seen.add(t.id));
};

/** Ce qui défile en haut de l'accueil : au plus 5 titres, de natures différentes. */
export function buildHeroSlides(
  src: { recents: Track[]; favorites: Track[]; curated: Track[]; trending: Track[] },
  seed: number,
  max = 5
): HeroSlide[] {
  const slides: HeroSlide[] = [];
  const used = new Set<string>();
  const add = (label: string, t?: Track) => {
    if (!t || used.has(t.id) || slides.length >= max) return;
    used.add(t.id);
    slides.push({ label, track: t });
  };
  const playable = (t: Track) => t.source !== 'local';
  const curated = seededShuffle(src.curated, seed);
  const favs = seededShuffle(src.favorites.filter(playable), seed + 1);
  const trending = seededShuffle(src.trending, seed + 2);

  add('Reprendre là où tu t\'es arrêté', src.recents.find(playable));
  add('Un de tes coups de cœur', favs[0]);
  add('Sélection du jour', curated[0]);
  add('Tendance en musique libre', trending[0]);
  add('À découvrir', curated[1]);
  add('Tendance en musique libre', trending[1]);
  add('À découvrir', curated[2]);
  return slides;
}

/** « Pour toi aujourd'hui » : mélange stable dans la journée de tes titres, de ton historique et de nouveautés. */
export function buildDailyMix(
  src: { recents: Track[]; favorites: Track[]; curated: Track[]; trending: Track[] },
  seed: number,
  size = 10
): Track[] {
  const lists = [
    seededShuffle(src.favorites.filter((t) => t.source !== 'local'), seed),
    seededShuffle(src.trending, seed + 1),
    seededShuffle(src.recents.filter((t) => t.source !== 'local'), seed + 2),
    seededShuffle(src.curated, seed + 3),
  ];
  // On pioche à tour de rôle dans chaque liste pour que le mélange soit varié
  const out: Track[] = [];
  const seen = new Set<string>();
  for (let round = 0; out.length < size; round++) {
    let progressed = false;
    for (const l of lists) {
      const t = l[round];
      if (t) progressed = true;
      if (t && !seen.has(t.id) && out.length < size) {
        seen.add(t.id);
        out.push(t);
      }
    }
    if (!progressed) break;
  }
  return seededShuffle(out, seed + 4);
}
