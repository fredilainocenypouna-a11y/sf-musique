import type { StoredLocalFile } from './db';
import type { Track } from '../types';
import { streamUrlFor } from './libraryScan';

export const AUDIO_RE = /\.(mp3|wav|flac|ogg|oga|opus|m4a|aac|wma|weba)$/i;
export const isAudioFile = (f: File) => f.type.startsWith('audio/') || AUDIO_RE.test(f.name);

export const UNKNOWN_ARTIST = 'Artiste inconnu';
export const UNKNOWN_ALBUM = 'Album inconnu';

export interface LocalTags {
  title?: string;
  artist?: string;
  album?: string;
  albumArtist?: string;
  trackNo?: number;
  discNo?: number;
  year?: string;
  genre?: string;
  duration?: number;
  cover?: Blob;
}

const cleanName = (name: string) => name.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();

/** Réduit la pochette intégrée (souvent plusieurs Mo) en petite image JPEG 256 px. */
async function makeCoverThumb(data: Uint8Array, mime: string): Promise<Blob | undefined> {
  try {
    const bmp = await createImageBitmap(new Blob([data as BlobPart], { type: mime || 'image/jpeg' }));
    const size = 256;
    const ratio = Math.min(1, size / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * ratio));
    const h = Math.max(1, Math.round(bmp.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')?.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    return await new Promise<Blob | undefined>((res) => canvas.toBlob((b) => res(b || undefined), 'image/jpeg', 0.82));
  } catch {
    return undefined;
  }
}

/** Mesure la durée avec le lecteur du navigateur quand le fichier n'en indique pas. */
function probeDuration(blob: Blob): Promise<number | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = (v?: number) => {
      URL.revokeObjectURL(url);
      audio.removeAttribute('src');
      resolve(v);
    };
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : undefined);
    audio.onerror = () => done(undefined);
    setTimeout(() => done(undefined), 5000);
    audio.src = url;
  });
}

/** Lit les informations d'un fichier audio (ID3, MP4, FLAC, OGG…). Ne plante jamais. */
export async function readTags(file: Blob, fileName: string): Promise<LocalTags> {
  const out: LocalTags = {};
  try {
    const mm = await import('music-metadata');
    const meta = await mm.parseBlob(file);
    const c = meta.common;
    out.title = c.title?.trim() || undefined;
    out.artist = c.artist?.trim() || undefined;
    out.albumArtist = c.albumartist?.trim() || undefined;
    out.album = c.album?.trim() || undefined;
    out.trackNo = c.track?.no || undefined;
    out.discNo = c.disk?.no || undefined;
    out.year = c.year ? String(c.year) : undefined;
    out.genre = c.genre?.[0] || undefined;
    out.duration = meta.format.duration || undefined;
    const pic = mm.selectCover(c.picture);
    if (pic) out.cover = await makeCoverThumb(pic.data, pic.format);
  } catch (e) {
    console.warn('Lecture des informations impossible pour', fileName, e);
  }

  // Fichiers sans étiquettes : « Artiste - Titre.mp3 »
  if (!out.title) {
    const base = cleanName(fileName);
    const m = base.match(/^(.{1,60}?)\s+-\s+(.+)$/);
    if (m && !out.artist) {
      out.artist = m[1].trim();
      out.title = m[2].trim();
    } else {
      out.title = base;
    }
  }
  if (!out.duration) out.duration = await probeDuration(file);
  return out;
}

// ---------- Pochettes : une URL par fichier, créée une seule fois ----------
const coverUrls = new Map<number, string>();
export function coverUrlFor(f: StoredLocalFile): string | undefined {
  if (!f.cover || f.id == null) return undefined;
  let url = coverUrls.get(f.id);
  if (!url) {
    url = URL.createObjectURL(f.cover);
    coverUrls.set(f.id, url);
  }
  return url;
}

export const displayArtist = (f: StoredLocalFile) =>
  !f.artist || f.artist === 'Fichier local' ? UNKNOWN_ARTIST : f.artist;

export function localFileToTrack(f: StoredLocalFile): Track {
  return {
    id: `local_${f.id}`,
    title: f.title,
    artist: displayArtist(f),
    album: f.album,
    duration: f.duration || 0,
    thumbnail: coverUrlFor(f),
    source: 'local',
    localId: f.id,
    // Fichier scanné : lu directement depuis le disque ; sinon copie stockée dans l'application
    ...(f.path ? { audioUrl: streamUrlFor(f.path) } : { localBlob: f.blob }),
    isOfflineAvailable: true,
    genre: f.genre || 'Fichier local',
    year: f.year,
  };
}

// ---------- Regroupements ----------
const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

export const sortByTrack = (a: StoredLocalFile, b: StoredLocalFile) =>
  (a.discNo || 1) - (b.discNo || 1) || (a.trackNo || 9999) - (b.trackNo || 9999) || collator.compare(a.title, b.title);

export interface AlbumGroup {
  key: string;
  album: string;
  artist: string;
  year?: string;
  files: StoredLocalFile[];
  cover?: string;
}

export interface ArtistGroup {
  name: string;
  files: StoredLocalFile[];
  albums: AlbumGroup[];
  cover?: string;
}

export function groupAlbums(files: StoredLocalFile[]): AlbumGroup[] {
  const map = new Map<string, AlbumGroup>();
  for (const f of files) {
    const artist = f.albumArtist || displayArtist(f);
    const album = f.album || UNKNOWN_ALBUM;
    const key = `${artist.toLowerCase()}::${album.toLowerCase()}`;
    let g = map.get(key);
    if (!g) {
      g = { key, album, artist, year: f.year, files: [] };
      map.set(key, g);
    }
    g.files.push(f);
    if (!g.year && f.year) g.year = f.year;
  }
  const groups = [...map.values()];
  for (const g of groups) {
    g.files.sort(sortByTrack);
    g.cover = g.files.map(coverUrlFor).find(Boolean);
  }
  return groups.sort((a, b) => collator.compare(a.artist, b.artist) || collator.compare(a.album, b.album));
}

export function groupArtists(files: StoredLocalFile[]): ArtistGroup[] {
  const albums = groupAlbums(files);
  const map = new Map<string, ArtistGroup>();
  for (const f of files) {
    const name = f.albumArtist || displayArtist(f);
    const key = name.toLowerCase();
    let g = map.get(key);
    if (!g) {
      g = { name, files: [], albums: [] };
      map.set(key, g);
    }
    g.files.push(f);
  }
  for (const a of albums) map.get(a.artist.toLowerCase())?.albums.push(a);
  const groups = [...map.values()];
  for (const g of groups) {
    g.files.sort((x, y) => collator.compare(x.album || '', y.album || '') || sortByTrack(x, y));
    g.cover = g.albums.map((a) => a.cover).find(Boolean);
  }
  return groups.sort((a, b) => collator.compare(a.name, b.name));
}
