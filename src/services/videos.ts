/**
 * Module Vidéos et Séries (A & B) pour SF Musique 3.0
 * Gestion des vidéos locales, reconnaissance automatique des séries/saisons/épisodes,
 * catalogue vérifié de dramas légaux, progression de lecture et format check.
 */

import { VideoItem, SeriesGroup } from '../types';

export interface ParsedVideoName {
  title: string;
  type: 'movie' | 'episode' | 'video';
  seriesTitle?: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  year?: string;
}

/**
 * Analyse le nom d'un fichier vidéo pour détecter séries, saisons et épisodes.
 * Reconnaît S01E02, 1x02, Episode 3, Ep. 04, etc.
 */
export function parseVideoFilename(filename: string): ParsedVideoName {
  // Retirer l'extension
  const cleanName = filename.replace(/\.(mp4|mkv|webm|avi|wmv|flv|mov|m4v)$/i, '').trim();

  // Motif classique S01E02 ou S1E2 ou S01.E02 ou S01_E02
  const sPattern = /^(.*?)[._\-\s]+[sS](\d{1,2})[._\-\s]*[eE](\d{1,3})(?:[._\-\s]+(.*))?$/i;
  const sMatch = cleanName.match(sPattern);
  if (sMatch) {
    const rawSeries = sMatch[1].replace(/[._]/g, ' ').trim();
    const season = parseInt(sMatch[2], 10);
    const episode = parseInt(sMatch[3], 10);
    const epTitle = sMatch[4] ? cleanEpisodeTitle(sMatch[4]) : undefined;
    return {
      title: epTitle ? `${rawSeries} - S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')} - ${epTitle}` : `${rawSeries} - S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`,
      type: 'episode',
      seriesTitle: rawSeries,
      season,
      episode,
      episodeTitle: epTitle,
    };
  }

  // Motif 1x02
  const xPattern = /^(.*?)[._\-\s]+(\d{1,2})[xX](\d{1,3})(?:[._\-\s]+(.*))?$/i;
  const xMatch = cleanName.match(xPattern);
  if (xMatch) {
    const rawSeries = xMatch[1].replace(/[._]/g, ' ').trim();
    const season = parseInt(xMatch[2], 10);
    const episode = parseInt(xMatch[3], 10);
    const epTitle = xMatch[4] ? cleanEpisodeTitle(xMatch[4]) : undefined;
    return {
      title: `${rawSeries} - S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`,
      type: 'episode',
      seriesTitle: rawSeries,
      season,
      episode,
      episodeTitle: epTitle,
    };
  }

  // Motif "Episode 3" ou "Ep 04"
  const epPattern = /^(.*?)[._\-\s]+(?:épisode|episode|ep|ep\.)[._\-\s]*(\d{1,3})(?:[._\-\s]+(.*))?$/i;
  const epMatch = cleanName.match(epPattern);
  if (epMatch) {
    const rawSeries = epMatch[1].replace(/[._]/g, ' ').trim() || 'Série';
    const episode = parseInt(epMatch[2], 10);
    const epTitle = epMatch[3] ? cleanEpisodeTitle(epMatch[3]) : undefined;
    return {
      title: `${rawSeries} - Épisode ${episode}`,
      type: 'episode',
      seriesTitle: rawSeries,
      season: 1,
      episode,
      episodeTitle: epTitle,
    };
  }

  // Détection de l'année pour les films (ex: Inception.2010.1080p)
  const movieYearPattern = /^(.*?)[._\-\s]+(19\d\d|20\d\d)(?:[._\-\s]+.*)?$/;
  const movieMatch = cleanName.match(movieYearPattern);
  if (movieMatch) {
    const movieTitle = movieMatch[1].replace(/[._]/g, ' ').trim();
    const year = movieMatch[2];
    return {
      title: movieTitle,
      type: 'movie',
      year,
    };
  }

  // Fallback vidéo ordinaire
  const simpleTitle = cleanName.replace(/[._]/g, ' ').trim();
  return {
    title: simpleTitle,
    type: 'video',
  };
}

function cleanEpisodeTitle(raw: string): string {
  // Retirer les résolutions ou codecs usuels
  return raw
    .replace(/(720p|1080p|2160p|4k|x264|x265|hevc|web-dl|bluray|aac|ac3)/gi, '')
    .replace(/[._]/g, ' ')
    .trim();
}

/**
 * Regroupe une liste d'éléments vidéo en séries (Saisons > Épisodes) et films séparés.
 */
export function groupVideos(items: VideoItem[]): {
  series: SeriesGroup[];
  movies: VideoItem[];
  other: VideoItem[];
} {
  const seriesMap = new Map<string, VideoItem[]>();
  const movies: VideoItem[] = [];
  const other: VideoItem[] = [];

  for (const item of items) {
    if (item.type === 'episode' && item.seriesTitle) {
      const list = seriesMap.get(item.seriesTitle) || [];
      list.push(item);
      seriesMap.set(item.seriesTitle, list);
    } else {
      // Film, ou simple fichier vidéo dont le nom ne donne aucune information : dans les deux cas il doit apparaître dans la vidéothèque
      movies.push(item);
    }
  }

  const series: SeriesGroup[] = [];
  for (const [seriesTitle, epList] of seriesMap.entries()) {
    // Trier les épisodes par saison puis par numéro d'épisode
    epList.sort((a, b) => {
      const sDiff = (a.season || 1) - (b.season || 1);
      if (sDiff !== 0) return sDiff;
      return (a.episode || 1) - (b.episode || 1);
    });

    const seasonsMap = new Map<number, VideoItem[]>();
    for (const ep of epList) {
      const sNum = ep.season || 1;
      const sEpisodes = seasonsMap.get(sNum) || [];
      sEpisodes.push(ep);
      seasonsMap.set(sNum, sEpisodes);
    }

    const seasons = Array.from(seasonsMap.entries())
      .sort(([a], [b]) => a - b)
      .map(([seasonNumber, episodes]) => ({
        seasonNumber,
        episodes,
      }));

    series.push({
      seriesTitle,
      thumbnail: epList.find((e) => e.thumbnail)?.thumbnail,
      seasons,
      totalEpisodes: epList.length,
    });
  }

  // Tri alphabétique des séries
  series.sort((a, b) => a.seriesTitle.localeCompare(b.seriesTitle));

  return { series, movies, other };
}

/**
 * Trouve l'épisode suivant d'une série après un épisode donné.
 */
export function findNextEpisode(current: VideoItem, allItems: VideoItem[]): VideoItem | null {
  if (current.type !== 'episode' || !current.seriesTitle) return null;
  const currentSeason = current.season || 1;
  const currentEp = current.episode || 1;

  // Filtrer les épisodes de la même série
  const sameSeries = allItems.filter(
    (item) => item.type === 'episode' && item.seriesTitle === current.seriesTitle
  );

  // 1. Chercher le prochain épisode de la même saison
  const nextInSeason = sameSeries.find(
    (item) => (item.season || 1) === currentSeason && (item.episode || 1) === currentEp + 1
  );
  if (nextInSeason) return nextInSeason;

  // 2. Sinon chercher le premier épisode de la saison suivante
  const nextSeason = sameSeries.filter((item) => (item.season || 1) > currentSeason);
  if (nextSeason.length > 0) {
    nextSeason.sort((a, b) => {
      const sDiff = (a.season || 1) - (b.season || 1);
      if (sDiff !== 0) return sDiff;
      return (a.episode || 1) - (b.episode || 1);
    });
    return nextSeason[0];
  }

  return null;
}

/**
 * Vérifie si un fichier ou format est pris en charge par le navigateur.
 */
export function checkVideoFormatSupport(filenameOrExt: string): {
  supported: boolean;
  message?: string;
  formatName: string;
} {
  const ext = filenameOrExt.split('.').pop()?.toLowerCase() || '';
  if (['mp4', 'webm', 'm4v'].includes(ext)) {
    return { supported: true, formatName: ext.toUpperCase() };
  }
  if (ext === 'mkv') {
    // La plupart des MKV H.264/AAC fonctionnent directement, d'autres ont besoin d'explication
    return {
      supported: true,
      formatName: 'MKV (H.264)',
      message: 'Format MKV : fonctionne si encodé en H.264 et audio AAC.',
    };
  }
  if (['avi', 'wmv', 'flv', 'rmvb'].includes(ext)) {
    return {
      supported: false,
      formatName: ext.toUpperCase(),
      message: `Ce fichier utilise le format ${ext.toUpperCase()}, qui n'est pas supporté par le lecteur intégré du navigateur. Veuillez le convertir en MP4 (H.264 + AAC) ou WebM.`,
    };
  }
  return {
    supported: true,
    formatName: ext.toUpperCase() || 'Vidéo',
  };
}

/**
 * Gestion de la progression de lecture (localStorage).
 * Critère d'acceptation du cahier des charges : reprise exacte à ± 2 secondes.
 */
const PROGRESS_KEY = 'sf_video_progress_v3';

export interface VideoProgress {
  position: number;
  duration: number;
  updatedAt: number;
  completed: boolean;
}

export function saveVideoProgress(videoId: string, position: number, duration: number): void {
  if (!videoId || position < 0) return;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PROGRESS_KEY) : null;
    const store: Record<string, VideoProgress> = raw ? JSON.parse(raw) : {};
    const completed = duration > 0 && position / duration >= 0.92;
    store[videoId] = {
      position: Math.round(position),
      duration: Math.round(duration),
      updatedAt: Date.now(),
      completed,
    };
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(store));
    }
  } catch {
    // ignore
  }
}

export function getVideoProgress(videoId: string): VideoProgress | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PROGRESS_KEY) : null;
    if (!raw) return null;
    const store: Record<string, VideoProgress> = JSON.parse(raw);
    return store[videoId] || null;
  } catch {
    return null;
  }
}

export function getContinueWatchingList(allVideos: VideoItem[]): VideoItem[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PROGRESS_KEY) : null;
    if (!raw) return [];
    const store: Record<string, VideoProgress> = JSON.parse(raw);
    const videoMap = new Map(allVideos.map((v) => [v.id, v]));

    return Object.entries(store)
      .filter(([, p]) => !p.completed && p.position > 5)
      .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
      .map(([id, p]): VideoItem | null => {
        const item = videoMap.get(id);
        if (!item) return null;
        return {
          ...item,
          lastPosition: p.position,
          duration: p.duration || item.duration,
        };
      })
      .filter((v): v is VideoItem => v !== null);
  } catch {
    return [];
  }
}
