import { Track } from '../types';
import { CURATED_TRACKS } from './catalog';
import { parseLRC } from '../utils/lyrics';
import { YoutubeApiError, hasYoutubeKey, youtubeApi } from './youtubeKeys';

// Decode HTML entities often returned in YouTube snippet titles
export function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  const txt = document.createElement('textarea');
  txt.innerHTML = str;
  return txt.value;
}

// Convert ISO 8601 duration (e.g. PT4M13S) to seconds
export function parseISO8601Duration(duration: string): number {
  if (!duration) return 0;
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseInt(match[3] || '0', 10);
  return hours * 3600 + minutes * 60 + seconds;
}

export interface SearchOptions {
  query: string;
  source?: 'all' | 'youtube' | 'jamendo' | 'local';
  duration?: 'all' | 'short' | 'medium' | 'long'; // short <4m, medium 4-10m, long >10m
  youtubeKey?: string;
  jamendoKey?: string;
}

/**
 * Searches YouTube Data API v3 with videoEmbeddable=true to minimize blocking
 */
export const searchErrors: { youtube?: string } = {};

// ---------- Cache des recherches YouTube (24 h) : une même recherche ne coûte qu'une fois ----------
const YT_CACHE_KEY = 'sf_yt_search_cache_v1';
const YT_CACHE_TTL = 24 * 60 * 60 * 1000;
const YT_CACHE_MAX = 60;

function ytCacheRead(): Record<string, { t: number; items: Track[] }> {
  try {
    return JSON.parse(localStorage.getItem(YT_CACHE_KEY) || '{}');
  } catch {
    return {};
  }
}

function ytCacheGet(key: string): Track[] | null {
  const entry = ytCacheRead()[key];
  return entry && Date.now() - entry.t < YT_CACHE_TTL ? entry.items : null;
}

function ytCacheSet(key: string, items: Track[]): void {
  try {
    const cache = ytCacheRead();
    cache[key] = { t: Date.now(), items };
    const keys = Object.keys(cache).sort((a, b) => cache[b].t - cache[a].t);
    for (const old of keys.slice(YT_CACHE_MAX)) delete cache[old];
    localStorage.setItem(YT_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // stockage plein ou indisponible : pas grave, on continue sans cache
  }
}

const YT_QUOTA_MESSAGE =
  "Quota YouTube du jour atteint sur toutes les clés disponibles (une clé gratuite permet environ 100 recherches par jour). Il se renouvelle chaque jour à minuit, heure du Pacifique (États-Unis). En attendant : colle un lien YouTube, ou utilise Musique libre, Radios ou ta bibliothèque. Les recherches déjà faites restent disponibles.";

export async function searchYouTube(
  query: string,
  apiKey?: string,
  durationFilter: 'all' | 'short' | 'medium' | 'long' = 'all'
): Promise<Track[]> {
  const key = apiKey?.trim();
  searchErrors.youtube = undefined;
  if (!hasYoutubeKey(key)) {
    searchErrors.youtube =
      "Aucune clé YouTube enregistrée : seuls quelques titres de l'accueil sont trouvés. Ajoute ta clé dans Paramètres.";
    // If no API key is provided, match against curated catalog or return fallback
    const qLower = query.toLowerCase().trim();
    return CURATED_TRACKS.filter(
      (t) =>
        t.title.toLowerCase().includes(qLower) ||
        t.artist.toLowerCase().includes(qLower) ||
        (t.genre && t.genre.toLowerCase().includes(qLower))
    );
  }

  const cacheKey = `${query.toLowerCase().trim()}|${durationFilter}`;
  const cached = ytCacheGet(cacheKey);
  if (cached) return cached;

  try {
    const params: Record<string, string> = {
      part: 'snippet',
      type: 'video',
      videoCategoryId: '10',
      videoEmbeddable: 'true',
      videoSyndicated: 'true',
      maxResults: '24',
      q: query,
    };
    if (durationFilter === 'short' || durationFilter === 'medium' || durationFilter === 'long') {
      params.videoDuration = durationFilter;
    }

    const data = await youtubeApi('search', params, key);
    if (!data.items) return [];

    const tracks: Track[] = data.items.map((item: any) => {
      const vid = item.id.videoId || item.id;
      const title = decodeHtmlEntities(item.snippet.title);
      const artist = decodeHtmlEntities(item.snippet.channelTitle);
      const thumbnail =
        item.snippet.thumbnails?.high?.url ||
        item.snippet.thumbnails?.medium?.url ||
        item.snippet.thumbnails?.default?.url ||
        `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`;

      return {
        id: `yt_${vid}`,
        title,
        artist,
        duration: 210, // estimated until video player metadata is ready
        thumbnail,
        source: 'youtube' as const,
        youtubeId: vid,
        embeddable: true,
        genre: 'Musique YouTube',
        description: item.snippet.description,
      };
    });
    if (tracks.length > 0) ytCacheSet(cacheKey, tracks);
    return tracks;
  } catch (err) {
    console.error('Error querying YouTube API:', err);
    if (err instanceof YoutubeApiError) {
      searchErrors.youtube =
        err.kind === 'quota'
          ? YT_QUOTA_MESSAGE
          : err.kind === 'noKey'
          ? "Aucune clé YouTube enregistrée : seuls quelques titres de l'accueil sont trouvés. Ajoute ta clé dans Paramètres."
          : err.kind === 'offline'
          ? 'Connexion impossible : vérifie ta connexion Internet.'
          : err.kind === 'invalid'
          ? 'Clé YouTube invalide : vérifie qu\'elle est bien copiée, sans espace.'
          : err.kind === 'forbidden'
          ? "YouTube a refusé la recherche (403) : l'API YouTube Data v3 n'est pas activée ou la clé est restreinte."
          : `YouTube a répondu avec une erreur (code ${err.status}).`;
    } else {
      searchErrors.youtube = 'Connexion impossible : vérifie ta connexion Internet.';
    }
    return [];
  }
}

/**
 * Fetch YouTube Video details (title, artist, high-res thumbnail) given a video ID
 */
export async function getYouTubeVideoDetails(videoId: string, apiKey?: string): Promise<Track | null> {
  const key = apiKey?.trim();
  if (!hasYoutubeKey(key)) {
    // Return standard fallback track
    return {
      id: `yt_${videoId}`,
      title: 'Vidéo YouTube',
      artist: 'Artiste YouTube',
      duration: 240,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      source: 'youtube',
      youtubeId: videoId,
      embeddable: true,
    };
  }

  try {
    const data = await youtubeApi(
      'videos',
      { part: 'snippet,contentDetails,status', id: videoId },
      key
    );

    if (!data.items || data.items.length === 0) return null;
    const item = data.items[0];

    const title = decodeHtmlEntities(item.snippet.title);
    const artist = decodeHtmlEntities(item.snippet.channelTitle);
    const thumbnail =
      item.snippet.thumbnails?.maxres?.url ||
      item.snippet.thumbnails?.high?.url ||
      item.snippet.thumbnails?.medium?.url ||
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const duration = parseISO8601Duration(item.contentDetails?.duration);
    const embeddable = item.status?.embeddable !== false;

    return {
      id: `yt_${videoId}`,
      title,
      artist,
      duration: duration || 210,
      thumbnail,
      source: 'youtube',
      youtubeId: videoId,
      embeddable,
      genre: 'YouTube',
      description: item.snippet.description,
    };
  } catch (err) {
    console.warn('Could not fetch YouTube video details, falling back:', err);
    return {
      id: `yt_${videoId}`,
      title: 'Vidéo YouTube',
      artist: 'YouTube',
      duration: 240,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      source: 'youtube',
      youtubeId: videoId,
      embeddable: true,
    };
  }
}

/**
 * Searches Jamendo for royalty-free Creative Commons tracks
 */
export async function searchJamendo(query: string, clientId?: string): Promise<Track[]> {
  const cid = clientId?.trim() || '56440c29'; // default Jamendo community client id
  try {
    const url = `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(
      cid
    )}&format=json&include=musicinfo&audiodlformat=mp32&limit=20&search=${encodeURIComponent(query)}`;

    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    if (!data.results) return [];

    return data.results.map((item: any) => ({
      id: `jam_${item.id}`,
      title: item.name,
      artist: item.artist_name,
      album: item.album_name,
      duration: item.duration || 180,
      thumbnail: item.image || item.album_image,
      source: 'jamendo' as const,
      audioUrl: item.audio,
      downloadUrl: item.audiodownload_allowed ? item.audiodownload : undefined,
      genre: item.musicinfo?.vocalinstrumental || 'Musique Libre',
      year: item.releasedate ? item.releasedate.split('-')[0] : '2025',
    }));
  } catch (err) {
    console.error('Error querying Jamendo:', err);
    return [];
  }
}

/**
 * Fetch Popular / Trending tracks on Jamendo
 */
export async function getTrendingJamendo(clientId?: string): Promise<Track[]> {
  const cid = clientId?.trim() || '56440c29';
  try {
    const url = `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(
      cid
    )}&format=json&include=musicinfo&order=popularity_week&limit=15&audiodlformat=mp32`;

    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    if (!data.results) return [];

    return data.results.map((item: any) => ({
      id: `jam_${item.id}`,
      title: item.name,
      artist: item.artist_name,
      album: item.album_name,
      duration: item.duration || 180,
      thumbnail: item.image || item.album_image,
      source: 'jamendo' as const,
      audioUrl: item.audio,
      downloadUrl: item.audiodownload_allowed ? item.audiodownload : undefined,
      genre: 'Tendance Libre',
    }));
  } catch {
    return [];
  }
}

/**
 * Smart Fallback: When a YouTube video is blocked by author (Error 150 / 101),
 * search for an alternative embeddable video or matched track.
 */
export async function findAlternativeTrack(
  failedTrack: Track,
  youtubeKey?: string,
  excludeIds: string[] = []
): Promise<Track | null> {
  const banned = new Set<string>([failedTrack.id, ...(failedTrack.youtubeId ? [failedTrack.youtubeId] : []), ...excludeIds]);
  const isNew = (t: Track) => !banned.has(t.id) && !(t.youtubeId && banned.has(t.youtubeId));

  const query = `${failedTrack.title} ${failedTrack.artist} audio lyrics`;
  const results = await searchYouTube(query, youtubeKey);

  // Première alternative jamais essayée
  const alt = results.find((t) => t.youtubeId && isNew(t));
  if (alt) return alt;

  // Repli : morceau du catalogue jamais essayé
  const curatedMatch = CURATED_TRACKS.find(
    (t) => isNew(t) && (t.genre === failedTrack.genre || t.source === 'youtube')
  );

  // Aucune alternative : on renvoie null (pas de boucle infinie)
  return curatedMatch || null;
}
