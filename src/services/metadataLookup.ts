import type { StoredLocalFile } from './db';
import { updateLocalAudioFile } from './db';

export interface MetadataResult {
  title: string;
  artist: string;
  album?: string;
  year?: string;
  genre?: string;
  coverUrl?: string;
  coverBlob?: Blob;
  score: number;
}

const ITUNES = 'https://itunes.apple.com/search';

function normalize(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Recherche sur iTunes des métadonnées (+ pochette) pour un titre/artiste. */
export async function lookupTrack(title: string, artist?: string): Promise<MetadataResult | null> {
  const q = [artist, title].filter(Boolean).join(' ').trim();
  if (!q) return null;
  try {
    const url = `${ITUNES}?term=${encodeURIComponent(q)}&media=music&entity=song&limit=8`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const results: any[] = data?.results || [];
    if (!results.length) return null;

    const nTitle = normalize(title);
    const nArtist = normalize(artist || '');

    let best: { r: any; score: number } | null = null;
    for (const r of results) {
      let score = 0;
      const rt = normalize(r.trackName || '');
      const ra = normalize(r.artistName || '');
      if (rt === nTitle) score += 5;
      else if (rt.includes(nTitle) || nTitle.includes(rt)) score += 2;
      if (nArtist && ra === nArtist) score += 5;
      else if (nArtist && (ra.includes(nArtist) || nArtist.includes(ra))) score += 2;
      if (r.artworkUrl100) score += 1;
      if (!best || score > best.score) best = { r, score };
    }
    if (!best) return null;

    const r = best.r;
    const artwork = r.artworkUrl100 ? r.artworkUrl100.replace(/100x100bb/, '600x600bb') : undefined;
    return {
      title: r.trackName || title,
      artist: r.artistName || artist || '',
      album: r.collectionName || undefined,
      year: r.releaseDate ? String(r.releaseDate).slice(0, 4) : undefined,
      genre: r.primaryGenreName || undefined,
      coverUrl: artwork,
      score: best.score,
    };
  } catch (e) {
    console.warn('lookupTrack failed', e);
    return null;
  }
}

/** Télécharge une pochette depuis une URL et la réduit en JPEG 256 px. */
export async function fetchCoverBlob(url: string): Promise<Blob | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const mime = res.headers.get('content-type') || 'image/jpeg';
    // réduction
    try {
      const bmp = await createImageBitmap(new Blob([buf], { type: mime }));
      const size = 256;
      const ratio = Math.min(1, size / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * ratio));
      const h = Math.max(1, Math.round(bmp.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d')?.drawImage(bmp, 0, 0, w, h);
      bmp.close?.();
      const blob = await new Promise<Blob | null>((res2) => canvas.toBlob((b) => res2(b), 'image/jpeg', 0.85));
      return blob || new Blob([buf], { type: mime });
    } catch {
      return new Blob([buf], { type: mime });
    }
  } catch (e) {
    console.warn('fetchCoverBlob failed', e);
    return null;
  }
}

export const isAutoMetadataEnabled = (): boolean => localStorage.getItem('sf_autometadata') !== 'off';
export const setAutoMetadataEnabled = (on: boolean): void => localStorage.setItem('sf_autometadata', on ? 'on' : 'off');

/** Applique un résultat de recherche à un fichier local (DB + retourne le fichier mis à jour). */
export async function applyMetadata(file: StoredLocalFile, result: MetadataResult): Promise<StoredLocalFile> {
  let cover = file.cover;
  if (result.coverUrl && !cover) {
    const blob = await fetchCoverBlob(result.coverUrl);
    if (blob) cover = blob;
  }
  const updated: StoredLocalFile = {
    ...file,
    title: result.title || file.title,
    artist: result.artist || file.artist,
    album: result.album || file.album,
    year: result.year || file.year,
    genre: result.genre || file.genre,
    cover: cover || file.cover,
    tagsRead: true,
  };
  if (file.id != null) await updateLocalAudioFile(updated);
  return updated;
}

/** Amélioration automatique : n'applique que si le score est suffisant et qu'il manque des infos. */
export async function autoImproveFile(file: StoredLocalFile): Promise<StoredLocalFile> {
  if (!isAutoMetadataEnabled()) return file;
  const missingCover = !file.cover;
  const genericTitle = !file.title || file.title === (file.fileName || '').replace(/\.[^/.]+$/, '');
  if (!missingCover && !genericTitle) return file;
  const res = await lookupTrack(file.title, file.artist && file.artist !== 'Fichier local' ? file.artist : undefined);
  if (!res || res.score < 4) return file;
  return applyMetadata(file, res);
}
