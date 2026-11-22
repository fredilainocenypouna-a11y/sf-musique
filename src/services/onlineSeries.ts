/**
 * Séries en ligne : l'utilisateur ajoute lui-même ses playlists, chaînes ou vidéos YouTube.
 * L'application ne fournit AUCUN catalogue : elle ne peut pas vérifier les droits d'une chaîne, et ne prétend donc pas le faire.
 */
import type { VideoItem } from '../types';
import { extractPlaylistId, fetchPlaylistInfo, fetchPlaylistTracks, PlaylistImportError, youtubeCall } from './ytPlaylist';
import { hasYoutubeKey } from './youtubeKeys';
import { parseYoutubeInput, resolveHandle } from './ytLive';
import { t } from '../i18n';

export type SeriesKind = 'playlist' | 'video' | 'channel';

export interface OnlineSeries {
  id: string;
  title: string;
  kind: SeriesKind;
  ref: string; // identifiant de playlist ou de vidéo
  addedAt: number;
}

const KEY = 'sf_online_series_v1';
const OLD_KEY = 'sf_custom_dramas_v3'; // ancienne version : ses entrées sont reprises si leur lien est valide
const MAX = 100;

export type SeriesTarget = { kind: 'playlist'; ref: string } | { kind: 'video'; ref: string } | { kind: 'channel'; ref: string } | { kind: 'handle'; handle: string };

/** Reconnaît une playlist, une chaîne (/channel/UC…), un @nom ou une vidéo. */
export function parseSeriesLink(input: string): SeriesTarget | null {
  const text = (input || '').trim();
  if (!text) return null;
  const pl = extractPlaylistId(text); // peut refuser un Mix ou « à regarder plus tard » avec un message clair
  if (pl) return { kind: 'playlist', ref: pl };
  const y = parseYoutubeInput(text);
  if (!y) return null;
  if (y.kind === 'channel') return { kind: 'channel', ref: y.id };
  if (y.kind === 'handle') return { kind: 'handle', handle: y.handle };
  return { kind: 'video', ref: y.id };
}

const valid = (x: any): x is OnlineSeries =>
  x && typeof x.id === 'string' && typeof x.title === 'string' && (x.kind === 'playlist' || x.kind === 'video' || x.kind === 'channel') && typeof x.ref === 'string' && /^[\w-]{11,64}$/.test(x.ref);

export function getSeries(): OnlineSeries[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (Array.isArray(raw)) return raw.filter(valid).slice(0, MAX).map((x) => ({ ...x, title: x.title.slice(0, 80) }));
    // première ouverture : reprise des anciennes entrées
    const old = JSON.parse(localStorage.getItem(OLD_KEY) || '[]');
    const migrated: OnlineSeries[] = [];
    for (const o of Array.isArray(old) ? old : []) {
      let tg: SeriesTarget | null = null;
      try {
        tg = parseSeriesLink(String(o?.officialUrl || ''));
      } catch {
        tg = null;
      }
      if (tg && tg.kind !== 'handle' && typeof o?.name === 'string') {
        migrated.push({ id: `s_${tg.ref}`, title: o.name.slice(0, 80), kind: tg.kind, ref: tg.ref, addedAt: Date.now() });
      }
    }
    return migrated;
  } catch {
    return [];
  }
}

function save(list: OnlineSeries[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // stockage plein : sans importance
  }
}

export function addSeries(title: string, kind: SeriesKind, ref: string): OnlineSeries[] {
  const list = getSeries().filter((s) => s.ref !== ref);
  list.unshift({ id: `s_${ref}`, title: title.trim().slice(0, 80) || t('Ma série'), kind, ref, addedAt: Date.now() });
  save(list);
  return list;
}

export function removeSeries(id: string): OnlineSeries[] {
  const list = getSeries().filter((s) => s.id !== id);
  save(list);
  return list;
}

/** Transforme ce que l'utilisateur a collé en série prête à enregistrer (avec la clé YouTube si un @nom doit être résolu). */
export async function resolveSeries(input: string, key?: string): Promise<{ kind: SeriesKind; ref: string; suggestedTitle?: string }> {
  const tg = parseSeriesLink(input);
  if (!tg) throw new PlaylistImportError(t("Lien non reconnu. Colle l'adresse d'une playlist, d'une chaîne ou d'une vidéo YouTube."));
  if (tg.kind === 'handle') {
    if (!hasYoutubeKey(key)) throw new PlaylistImportError(t('Pour ajouter une chaîne par son @nom, ajoute ta clé YouTube dans les Paramètres.'));
    const r = await resolveHandle(tg.handle, key);
    return { kind: 'channel', ref: r.id, suggestedTitle: r.title };
  }
  return { kind: tg.kind, ref: tg.ref };
}

/** Liste les épisodes d'une série. Une vidéo seule donne un « film ». */
export async function loadEpisodes(series: OnlineSeries, key?: string): Promise<VideoItem[]> {
  if (series.kind === 'video') {
    return [
      { id: `yt_${series.ref}`, title: series.title, type: 'movie', source: 'youtube', youtubeId: series.ref, duration: 0, thumbnail: `https://i.ytimg.com/vi/${series.ref}/hqdefault.jpg`, addedAt: Date.now() },
    ];
  }
  if (!hasYoutubeKey(key)) throw new PlaylistImportError(t('Pour lister les épisodes, ajoute ta clé YouTube dans les Paramètres.'));
  const listId = series.kind === 'channel' ? uploadsPlaylistId(series.ref) : series.ref;
  const info = await fetchPlaylistInfo(listId, key);
  const res = await fetchPlaylistTracks(info, key);
  if (res.tracks.length === 0) throw new PlaylistImportError(t("Aucun épisode lisible dans cette liste (vidéos privées, supprimées ou non intégrables)."));
  // Une playlist de chaîne est classée de la plus récente à la plus ancienne : on garde l'ordre donné par YouTube
  return res.tracks.map((tr, i) => ({
    id: `yt_${tr.youtubeId}`,
    title: tr.title,
    type: 'episode' as const,
    source: 'youtube' as const,
    youtubeId: tr.youtubeId,
    duration: tr.duration || 0,
    thumbnail: tr.thumbnail,
    seriesTitle: series.title,
    season: 1,
    episode: i + 1,
    episodeTitle: tr.title,
    addedAt: Date.now(),
  }));
}

/** Identifiant de la playlist « mises en ligne » d'une chaîne (UC… devient UU…). */
export const uploadsPlaylistId = (channelId: string) => 'UU' + channelId.slice(2);

export interface ChannelPlaylist {
  id: string;
  title: string;
  thumbnail?: string;
  count: number;
}

/**
 * Les playlists publiques d'une chaîne (souvent une par série). Relues à chaque ouverture :
 * quand la chaîne en crée une nouvelle, elle apparaît toute seule. Coût : 1 unité de quota par page de 50.
 */
export async function loadChannelPlaylists(channelId: string, key = ''): Promise<ChannelPlaylist[]> {
  if (!/^UC[\w-]{22}$/.test(channelId)) throw new PlaylistImportError(t('Chaîne introuvable sur YouTube.'));
  const out: ChannelPlaylist[] = [];
  let pageToken = '';
  for (let page = 0; page < 3; page++) {
    const params: Record<string, string> = { part: 'snippet,contentDetails', channelId, maxResults: '50' };
    if (pageToken) params.pageToken = pageToken;
    const data = await youtubeCall('playlists', params, key);
    for (const it of Array.isArray(data?.items) ? data.items : []) {
      const count = Number(it?.contentDetails?.itemCount) || 0;
      if (typeof it?.id !== 'string' || !/^[\w-]{12,64}$/.test(it.id) || count === 0) continue;
      const th = it.snippet?.thumbnails;
      out.push({ id: it.id, title: String(it.snippet?.title || t('Playlist')).slice(0, 120), thumbnail: th?.medium?.url || th?.default?.url, count });
    }
    pageToken = typeof data?.nextPageToken === 'string' ? data.nextPageToken : '';
    if (!pageToken) break;
  }
  return out;
}

/**
 * Chaînes suggérées par l'éditeur. L'application ne vérifie ni les droits ni le contenu de ces chaînes :
 * elle les ouvre dans le lecteur officiel de YouTube, et l'utilisateur reste responsable de ce qu'il regarde.
 */
export interface SuggestedSource {
  id: string;
  name: string;
  handle: string;
  match: string[]; // le nom de la chaîne trouvée doit contenir l'un de ces mots
  note: string;
}
export const SUGGESTED_SOURCES: SuggestedSource[] = [
  { id: 'sbs-world', name: 'SBS World', handle: '@sbsworld', match: ['sbs'], note: 'Chaîne YouTube de SBS (Corée) : dramas, sous-titres selon les épisodes' },
  { id: 'drm-drama-fr', name: 'DRM DRAMA Français', handle: '@DRMDRAMAFrancais', match: ['drm'], note: 'Séries en français' },
];
