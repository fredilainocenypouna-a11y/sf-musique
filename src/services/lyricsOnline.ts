import { Track } from '../types';

/**
 * Recherche de paroles synchronisées dans LRCLIB (base communautaire gratuite, sans clé) :
 * https://lrclib.net . Requête faite à la demande, uniquement quand l'utilisateur ouvre les paroles.
 */
const API = 'https://lrclib.net/api';

const NOISE =
  /\b(clip\s*officiel|official\s*(music\s*)?(video|audio|lyric\s*video|visuali[sz]er)?|lyrics?|paroles|audio|vid[ée]o|hd|4k|remaster(ed)?|visuali[sz]er)\b/gi;

function clean(s: string): string {
  return s
    .replace(/[\(\[][^\)\]]*[\)\]]/g, ' ') // (Clip Officiel), [Official Video]...
    .replace(NOISE, ' ')
    .replace(/\s+(ft\.?|feat\.?|featuring)\s+.*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—|:]+|[\s\-–—|:]+$/g, '')
    .trim();
}

/** Déduit « artiste / titre » propres à partir des infos du morceau (les titres YouTube sont souvent « Artiste - Titre »). */
export function lyricsQueryFor(track: Track): { artist: string; title: string } {
  let title = track.title || '';
  let artist = (track.artist || '').replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '').trim();
  const m = title.match(/^(.+?)\s[-–—]\s(.+)$/);
  if (m) {
    artist = m[1];
    title = m[2];
  }
  if (/^(artiste inconnu|ma musique|unknown artist)$/i.test(artist)) artist = '';
  return { artist: clean(artist), title: clean(title) };
}

interface LrclibItem {
  trackName?: string;
  artistName?: string;
  duration?: number;
  instrumental?: boolean;
  syncedLyrics?: string | null;
}

async function getJson(url: string): Promise<LrclibItem[] | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Renvoie les paroles synchronisées au format LRC, ou null si rien n'est trouvé. */
export async function fetchOnlineLyrics(track: Track): Promise<string | null> {
  const { artist, title } = lyricsQueryFor(track);
  if (!title) return null;

  const urls: string[] = [];
  if (artist) urls.push(`${API}/search?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`);
  urls.push(`${API}/search?q=${encodeURIComponent(`${artist} ${title}`.trim())}`);

  // La durée n'est fiable que pour les fichiers locaux (celle de YouTube est estimée)
  const knownDuration = track.source !== 'youtube' && track.duration > 0 && track.duration < 3600 ? track.duration : 0;

  for (const url of urls) {
    const items = await getJson(url);
    if (!items) continue;
    const withLrc = items.filter((i) => i.syncedLyrics && !i.instrumental);
    if (withLrc.length === 0) continue;
    let best = withLrc[0];
    if (knownDuration) {
      best = withLrc.reduce((a, b) =>
        Math.abs((b.duration || 0) - knownDuration) < Math.abs((a.duration || 0) - knownDuration) ? b : a
      );
      if (Math.abs((best.duration || 0) - knownDuration) > 15) continue; // trop différent : probablement une autre version
    }
    return best.syncedLyrics as string;
  }
  return null;
}
