/**
 * Vidéothèque locale de l'application Windows.
 * Les vidéos ne sont jamais copiées : on garde leur chemin sur le disque (c'est ce qui permet de les relire après avoir
 * fermé l'application). Le programme principal les analyse et les diffuse ; ce fichier les transforme en éléments de la vidéothèque.
 */
import type { VideoItem } from '../types';
import { parseVideoFilename } from './videos';

export interface NativeEntry {
  path: string;
  size: number;
  mtimeMs: number;
}
export interface VideoLibState {
  folders: string[];
  files: string[];
  excludedFiles?: string[];
}
export interface VideoLibBridge {
  state(): Promise<VideoLibState>;
  addFolders(): Promise<{ canceled: boolean; state: VideoLibState }>;
  addFiles(): Promise<{ canceled: boolean; added: number; state: VideoLibState }>;
  remove(path: string): Promise<VideoLibState>;
  excludeFile(path: string): Promise<VideoLibState>;
  scan(): Promise<{ entries: NativeEntry[]; missingFolders: string[] }>;
}

/** Le pont avec le programme principal, ou null (navigateur) : dans ce cas les fichiers ne peuvent pas être retenus d'une session à l'autre. */
export function nativeBridge(): VideoLibBridge | null {
  try {
    return (typeof window !== 'undefined' && (window as any).sf?.vlib) || null;
  } catch {
    return null;
  }
}
export const hasNativeVideoLib = () => !!nativeBridge();

export const baseName = (p: string) => p.split(/[\\/]/).pop() || p;
export const folderName = (p: string) => baseName(p.replace(/[\\/]+$/, '')) || p;

/** Court identifiant stable dérivé du chemin : la progression de lecture survit donc aux redémarrages. */
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
export const stableVideoId = (path: string) => `vid_${hash(path.toLowerCase())}`;

export const videoUrlForPath = (filePath: string, origin?: string) => {
  const base = origin ?? (typeof location !== 'undefined' ? location.origin : '');
  // URLSearchParams gère correctement les espaces, accents, #, %, + et antislashs
  // présents dans les chemins Windows.
  const params = new URLSearchParams({ p: filePath });
  // Hors navigateur (tests Node, import du module), il n'y a pas d'origine : on renvoie
  // une adresse relative, qui reste valable pour un <video src> dans l'application.
  return base ? new URL(`/__video?${params}`, base).toString() : `/__video?${params}`;
};

/** Adresse du flux converti à la volée (H.264/AAC) à partir de la seconde « ss » : secours quand Chromium refuse le codec. */
export type StreamKind = 'video' | 'frames' | 'audio' | 'pcm';
export const transcodeUrlForPath = (filePath: string, ss = 0, kind: StreamKind = 'video', origin?: string) => {
  const base = origin ?? (typeof location !== 'undefined' ? location.origin : '');
  if (!base) return '';
  const url = new URL(kind === 'frames' ? '/__frames' : kind === 'audio' ? '/__audio' : kind === 'pcm' ? '/__pcm' : '/__transcode', base);
  url.searchParams.set('p', filePath);
  if (ss > 0) url.searchParams.set('ss', String(Math.floor(ss * 10) / 10));
  return url.toString();
};

/** Durée et codecs lus par FFmpeg. */
export async function probeVideo(filePath: string): Promise<{ duration: number; video: string; audio: string; width: number; height: number; error?: string }> {
  const url = new URL('/__probe', location.origin);
  url.searchParams.set('p', filePath);
  const r = await fetch(url.toString(), { cache: 'no-store' });
  return r.json();
}

export function entryToVideo(e: NativeEntry, now: number): VideoItem {
  const name = baseName(e.path);
  const parsed: any = parseVideoFilename(name);
  return {
    id: stableVideoId(e.path),
    title: parsed.title || name.replace(/\.[^.]+$/, ''),
    type: parsed.type,
    source: 'local',
    duration: 0,
    thumbnail: '',
    videoUrl: videoUrlForPath(e.path),
    filePath: name,
    nativePath: e.path,
    size: e.size,
    seriesTitle: parsed.seriesTitle,
    season: parsed.season,
    episode: parsed.episode,
    year: parsed.year,
    addedAt: now,
  } as VideoItem;
}

export interface MergeResult {
  items: VideoItem[];
  added: number;
  missing: number;
}

/**
 * Fusionne le résultat de l'analyse avec la vidéothèque enregistrée :
 *  - les nouvelles vidéos s'ajoutent ;
 *  - celles déjà connues gardent leur historique (position, titre…) ;
 *  - celles qui ont disparu du disque sont signalées « introuvables », jamais supprimées en silence.
 */
export function mergeNative(existing: VideoItem[], entries: NativeEntry[], now: number): MergeResult {
  const byPath = new Map<string, NativeEntry>();
  for (const e of entries) byPath.set(e.path.toLowerCase(), e);
  const seen = new Set<string>();
  const items: VideoItem[] = [];
  let missing = 0;

  for (const v of existing) {
    const np = (v as any).nativePath as string | undefined;
    if (np) {
      const hit = byPath.get(np.toLowerCase());
      seen.add(np.toLowerCase());
      if (hit) items.push({ ...v, videoUrl: videoUrlForPath(np), size: hit.size, missing: false } as VideoItem);
      else {
        missing++;
        items.push({ ...v, missing: true } as VideoItem);
      }
    } else items.push(v); // autres sources (séries en ligne, anciens ajouts) : inchangées
  }
  let added = 0;
  for (const e of entries) {
    if (seen.has(e.path.toLowerCase())) continue;
    items.push(entryToVideo(e, now));
    added++;
  }
  return { items, added, missing };
}

/** Au chargement : reconstruit l'adresse des vidéos locales, et repère celles qui ne sont plus lisibles. */
export function restoreVideos(items: unknown): VideoItem[] {
  if (!Array.isArray(items)) return [];
  const native = hasNativeVideoLib();
  return items
    .filter((v: any) => v && typeof v.id === 'string' && typeof v.title === 'string')
    .map((v: any) => {
      if (v.nativePath && native) return { ...v, videoUrl: videoUrlForPath(v.nativePath) } as VideoItem;
      // Ancienne vidéo ajoutée sans chemin (ou navigateur) : son adresse temporaire est morte, on le dit plutôt que d'échouer
      if (v.source === 'local' && !v.nativePath) return { ...v, videoUrl: undefined, fileBlob: undefined, missing: true } as VideoItem;
      return v as VideoItem;
    });
}

/** Ce qui est enregistré : jamais de fichier ni d'adresse temporaire (« blob: »), qui ne survivent pas à la fermeture. */
export function serializableVideos(items: VideoItem[]): unknown[] {
  return items.map((v: any) => {
    const { fileBlob, ...rest } = v;
    if (typeof rest.videoUrl === 'string' && rest.videoUrl.startsWith('blob:')) delete rest.videoUrl;
    // l'adresse locale dépend du port : on la reconstruit au chargement à partir du chemin
    if (rest.nativePath) delete rest.videoUrl;
    return rest;
  });
}
