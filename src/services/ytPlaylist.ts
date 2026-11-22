import { t as tr } from '../i18n';
import type { Track } from '../types';
import { YoutubeApiError, youtubeApi } from './youtubeKeys';

/**
 * Import d'une playlist YouTube à partir de son lien.
 * Utilise l'API YouTube Data (la clé de l'utilisateur, déjà utilisée pour la recherche) :
 * lister une playlist coûte ~1 unité de quota par page de 50 titres (une recherche en coûte 100),
 * donc importer 200 titres revient à une dizaine d'unités seulement.
 */

export const MAX_IMPORT = 500; // même limite que le partage par code
const PAGE = 50;

export class PlaylistImportError extends Error {}

/**
 * Extrait l'identifiant d'une playlist depuis un lien (youtube.com, music.youtube.com, lien d'une vidéo
 * « &list=… ») ou depuis l'identifiant seul. Renvoie null si ce n'est pas une playlist.
 * Lance une erreur claire pour les listes que l'API ne peut pas lire (mix automatiques, « à regarder plus tard »).
 */
export function extractPlaylistId(input: string): string | null {
  if (typeof input !== 'string') return null;
  const text = input.trim();
  if (!text || text.length > 2000) return null;

  let id: string | null = null;
  if (/^[\w-]{12,64}$/.test(text) && /^(PL|UU|FL|OLAK5uy_|RD|LL|WL)/.test(text)) {
    id = text;
  } else {
    let url: URL | null = null;
    try {
      url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    } catch {
      url = null;
    }
    if (!url) return null;
    const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');
    if (host !== 'youtube.com' && host !== 'youtu.be' && host !== 'youtube-nocookie.com') return null;
    id = url.searchParams.get('list');
  }
  if (!id || !/^[\w-]{2,64}$/.test(id)) return null;

  if (id === 'WL' || id === 'LL') {
    throw new PlaylistImportError(
      tr("Cette liste (« À regarder plus tard » ou vidéos aimées) est privée : YouTube ne permet pas de la lire. Ajoute ses vidéos à une playlist publique ou non répertoriée, puis colle le lien de celle-ci.")
    );
  }
  if (id.startsWith('RD')) {
    throw new PlaylistImportError(
      tr("Ce lien est un « Mix » généré automatiquement par YouTube : il ne peut pas être importé. Utilise une vraie playlist (son adresse contient « list=PL… »).")
    );
  }
  return id;
}

const cleanArtist = (s: unknown) =>
  (typeof s === 'string' ? s : '')
    .replace(/\s+-\s+Topic$/i, '')
    .trim()
    .slice(0, 200);

const ytThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** Durée ISO 8601 (PT4M13S, P0D pour les directs) en secondes. */
function isoSeconds(d: unknown): number {
  if (typeof d !== 'string') return 0;
  const m = d.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  return Number(m[1] || 0) * 86400 + Number(m[2] || 0) * 3600 + Number(m[3] || 0) * 60 + Number(m[4] || 0);
}

export interface PlaylistItemRaw {
  videoId: string;
  title: string;
  artist: string;
  hidden: boolean; // vidéo privée ou supprimée
}

/** Transforme une page de l'API « playlistItems » en lignes exploitables (sans les vidéos privées/supprimées). */
export function parsePlaylistItems(items: any[]): PlaylistItemRaw[] {
  const out: PlaylistItemRaw[] = [];
  for (const it of Array.isArray(items) ? items : []) {
    const sn = it?.snippet;
    const videoId = it?.contentDetails?.videoId || sn?.resourceId?.videoId;
    if (typeof videoId !== 'string' || !/^[\w-]{11}$/.test(videoId)) continue;
    const title = typeof sn?.title === 'string' ? sn.title : '';
    const hidden =
      /^(private|deleted) video$/i.test(title.trim()) ||
      /^(vidéo (privée|supprimée))$/i.test(title.trim()) ||
      it?.status?.privacyStatus === 'private';
    out.push({
      videoId,
      title: title.trim().slice(0, 200),
      artist: cleanArtist(sn?.videoOwnerChannelTitle || sn?.channelTitle),
      hidden,
    });
  }
  return out;
}

export interface PlaylistInfo {
  id: string;
  title: string;
  description: string;
  channel: string;
  totalItems: number; // nombre de vidéos annoncé par YouTube
}

export interface ImportedPlaylist extends PlaylistInfo {
  tracks: Track[];
  unavailable: number; // privées, supprimées ou non lisibles dans une application
  truncated: boolean; // la playlist dépasse MAX_IMPORT titres
}

async function call(path: string, params: Record<string, string>, key = ''): Promise<any> {
  try {
    // La réserve de clés bascule automatiquement si celle-ci a atteint son quota.
    return await youtubeApi(path, params, key);
  } catch (err) {
    if (!(err instanceof YoutubeApiError)) throw err;
    if (err.kind === 'quota') {
      throw new PlaylistImportError(
        tr("Quota YouTube du jour atteint sur toutes les clés. Il se renouvelle chaque jour à minuit, heure du Pacifique (États-Unis). Réessaie demain.")
      );
    }
    if (err.kind === 'notFound' || /playlistNotFound|notFound/i.test(err.reason)) {
      throw new PlaylistImportError(tr("Playlist introuvable. Elle est peut-être privée ou supprimée (les playlists « non répertoriées » et publiques fonctionnent)."));
    }
    if (err.kind === 'forbidden' && /playlistForbidden|forbidden/i.test(err.reason)) {
      throw new PlaylistImportError(tr("Cette playlist est privée : YouTube refuse de la lire. Passe-la en « non répertoriée » ou « publique » sur YouTube."));
    }
    if (err.kind === 'invalid') throw new PlaylistImportError(tr("Clé YouTube invalide : vérifie qu'elle est bien copiée, sans espace (Paramètres)."));
    if (err.kind === 'forbidden') throw new PlaylistImportError(tr("YouTube a refusé la demande (403) : l'API YouTube Data v3 n'est pas activée ou la clé est restreinte."));
    throw new PlaylistImportError(err.message);
  }
}

/** Titre et taille de la playlist (1 unité de quota). */
export async function fetchPlaylistInfo(id: string, key = ''): Promise<PlaylistInfo> {
  const data = await call('playlists', { part: 'snippet,contentDetails', id, maxResults: '1' }, key);
  const item = data?.items?.[0];
  if (!item) throw new PlaylistImportError(tr("Playlist introuvable. Elle est peut-être privée ou supprimée."));
  return {
    id,
    title: String(item.snippet?.title || 'Playlist YouTube').trim().slice(0, 60) || 'Playlist YouTube',
    description: String(item.snippet?.description || '').trim().slice(0, 300),
    channel: cleanArtist(item.snippet?.channelTitle),
    totalItems: Number(item.contentDetails?.itemCount) || 0,
  };
}

/**
 * Charge tous les titres d'une playlist (jusqu'à MAX_IMPORT). `onProgress` reçoit le nombre de titres lus.
 * Les vidéos privées, supprimées ou qui interdisent la lecture dans une application sont comptées dans `unavailable`.
 */
export async function fetchPlaylistTracks(
  info: PlaylistInfo,
  key = '',
  onProgress?: (n: number) => void
): Promise<ImportedPlaylist> {
  const rows: PlaylistItemRaw[] = [];
  const seen = new Set<string>();
  let hidden = 0;
  let truncated = false;
  let pageToken = '';

  for (let page = 0; page < Math.ceil(MAX_IMPORT / PAGE) + 2; page++) {
    const params: Record<string, string> = {
      part: 'snippet,contentDetails,status',
      playlistId: info.id,
      maxResults: String(PAGE),
    };
    if (pageToken) params.pageToken = pageToken;
    const data = await call('playlistItems', params, key);
    for (const r of parsePlaylistItems(data?.items)) {
      if (seen.has(r.videoId)) continue; // doublon dans la playlist
      seen.add(r.videoId);
      if (r.hidden) {
        hidden++;
        continue;
      }
      if (rows.length >= MAX_IMPORT) {
        truncated = true;
        continue;
      }
      rows.push(r);
    }
    onProgress?.(rows.length);
    pageToken = typeof data?.nextPageToken === 'string' ? data.nextPageToken : '';
    if (!pageToken || truncated) break;
  }

  // Durées et autorisation de lecture : 50 vidéos par appel (1 unité chacun)
  const details = new Map<string, { duration: number; embeddable: boolean; thumb?: string }>();
  for (let i = 0; i < rows.length; i += PAGE) {
    const ids = rows.slice(i, i + PAGE).map((r) => r.videoId);
    const data = await call('videos', { part: 'contentDetails,status', id: ids.join(','), maxResults: String(PAGE) }, key);
    for (const v of Array.isArray(data?.items) ? data.items : []) {
      if (typeof v?.id !== 'string') continue;
      details.set(v.id, {
        duration: isoSeconds(v.contentDetails?.duration),
        embeddable: v.status?.embeddable !== false && v.status?.privacyStatus !== 'private',
      });
    }
  }

  const tracks: Track[] = [];
  let unavailable = hidden;
  for (const r of rows) {
    const d = details.get(r.videoId);
    // Pas renvoyée par « videos » = supprimée ou privée ; non intégrable = ne se lirait pas dans l'application
    if (!d || !d.embeddable) {
      unavailable++;
      continue;
    }
    tracks.push({
      id: `yt_${r.videoId}`,
      title: r.title || 'Vidéo YouTube',
      artist: r.artist || info.channel || 'YouTube',
      duration: d.duration || 210,
      thumbnail: ytThumb(r.videoId),
      source: 'youtube',
      youtubeId: r.videoId,
      embeddable: true,
      genre: 'YouTube',
    });
  }
  return { ...info, tracks, unavailable, truncated };
}

/** Appel générique à l'API YouTube (clé de l'utilisateur), avec des messages d'erreur clairs. */
export { call as youtubeCall };
