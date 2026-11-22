/**
 * Module Détection des Doublons et Édition (Module K) pour SF Musique 3.0
 * Normalisation de titre, détection des doublons avec tolérance de durée,
 * écran de revue sans aucune suppression automatique.
 */

import { Track, DuplicateGroup } from '../types';

/**
 * Normalise un titre ou artiste pour comparaison robuste :
 * retire accents, ponctuation, mots parasites usuels (ft, feat, official, etc.)
 */
export function normalizeString(str: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // suppression des accents
    .replace(/\b(feat|ft|featuring|remastered|official|video|audio|clip|hq|hd)\b/gi, '')
    .replace(/[^a-z0-9]/g, '') // ne garder que lettres et chiffres
    .trim();
}

/**
 * Détecte les doublons potentiels dans une liste de pistes.
 * Deux morceaux sont considérés en doublon si :
 * - Titre normalisé identique ou quasi-identique ET
 * - Artiste normalisé identique ou vide sur l'un ET
 * - Durée très proche (différence <= 4 secondes).
 */
export function findDuplicates(tracks: Track[]): DuplicateGroup[] {
  const groupsMap = new Map<string, Track[]>();

  for (const t of tracks) {
    const normTitle = normalizeString(t.title);
    const normArtist = normalizeString(t.artist);
    if (!normTitle) continue;

    // Clé basée sur le titre normalisé et l'artiste
    const key = `${normArtist}_${normTitle}`;

    // Chercher s'il existe déjà un groupe compatible (avec durée similaire)
    let matchedKey: string | null = null;
    for (const [existingKey, list] of groupsMap.entries()) {
      const first = list[0];
      const titleMatch = normalizeString(first.title) === normTitle;
      const artistMatch = !normArtist || !normalizeString(first.artist) || normArtist === normalizeString(first.artist);
      const durationMatch = Math.abs((first.duration || 0) - (t.duration || 0)) <= 4;

      if (titleMatch && artistMatch && durationMatch) {
        matchedKey = existingKey;
        break;
      }
    }

    if (matchedKey) {
      groupsMap.get(matchedKey)!.push(t);
    } else {
      groupsMap.set(key, [t]);
    }
  }

  // Ne retenir que les groupes ayant au moins 2 morceaux
  const result: DuplicateGroup[] = [];
  for (const [key, groupTracks] of groupsMap.entries()) {
    if (groupTracks.length > 1) {
      result.push({
        normalizedKey: key,
        title: groupTracks[0].title,
        artist: groupTracks[0].artist,
        tracks: groupTracks,
      });
    }
  }

  return result;
}
