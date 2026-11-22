/**
 * Internet Archive (archive.org) : recherche, lecture et téléchargement de contenus libres.
 *
 * Règles du service :
 *  - Les noms de fichiers ne sont JAMAIS devinés : on lit la liste réelle des fichiers de l'élément (API « metadata »).
 *  - Aucune donnée inventée : si archive.org ne répond pas, on le dit (pas de faux catalogue de secours).
 *  - Aucun contenu n'est proposé sans licence reconnue : domaine public, licence Creative Commons, ou
 *    collection reconnue comme libre (Prelinger, LibriVox). Les autres résultats sont écartés et comptés.
 */

import type { Track, VideoItem } from '../types';

export type ArchiveMedia = 'audio' | 'movies';

export type LicenseKind = 'public-domain' | 'open' | 'unknown';

export interface LicenseInfo {
  kind: LicenseKind;
  name: string; // texte lisible, toujours affiché
  url?: string;
  nonCommercial: boolean;
}

export interface ArchiveItem {
  identifier: string;
  title: string;
  creator?: string;
  description?: string;
  year?: string;
  mediatype: ArchiveMedia;
  license: LicenseInfo;
  sourceUrl: string;
  thumbnailUrl: string;
}

export interface ArchiveFile {
  name: string;
  format: string;
  size: number; // octets, 0 si inconnu
  duration: number; // secondes, 0 si inconnue
  title?: string;
  track?: number;
  url: string;
}

export interface ArchiveDetails {
  item: ArchiveItem;
  audio: ArchiveFile[]; // pistes lisibles, dans l'ordre
  video: ArchiveFile | null; // meilleur fichier vidéo
  restricted: boolean; // prêt contrôlé (non lisible librement)
}

export class ArchiveError extends Error {
  constructor(public kind: 'network' | 'http' | 'notfound' | 'restricted' | 'empty', message: string) {
    super(message);
  }
}

/** Collections d'archive.org dont le contenu est reconnu comme libre de droits. */
const FREE_COLLECTIONS: Record<string, string> = {
  prelinger: 'Archives Prelinger (aucun copyright connu)',
  librivoxaudio: 'LibriVox (livres audio du domaine public)',
};

/** Licence lisible à partir de l'adresse de licence et des collections de l'élément. */
export function classifyLicense(licenseUrl?: string, collections: string[] = []): LicenseInfo {
  const l = (licenseUrl || '').toLowerCase();
  if (l.includes('creativecommons.org/publicdomain') || l.includes('/zero/') || l.includes('cc0')) {
    return { kind: 'public-domain', name: 'Domaine public (CC0)', url: licenseUrl, nonCommercial: false };
  }
  const cc = l.match(/creativecommons\.org\/licenses\/([a-z-]+)\/?([\d.]*)/);
  if (cc) {
    const code = cc[1];
    const ver = cc[2] ? ` ${cc[2].replace(/\/$/, '')}` : '';
    return { kind: 'open', name: `Creative Commons ${code.toUpperCase()}${ver}`, url: licenseUrl, nonCommercial: code.includes('nc') };
  }
  const free = collections.find((c) => FREE_COLLECTIONS[c]);
  if (free) return { kind: 'public-domain', name: FREE_COLLECTIONS[free], nonCommercial: false };
  return { kind: 'unknown', name: 'Licence non précisée', url: licenseUrl || undefined, nonCommercial: false };
}

export const isFree = (l: LicenseInfo) => l.kind !== 'unknown';

// ---------- Recherche ----------

/** Retire les caractères spéciaux de la syntaxe de recherche (sinon une apostrophe ou un deux-points casse la requête). */
export function cleanQuery(q: string): string {
  return q
    .replace(/[+\-!(){}[\]^"~*?:\\/&|<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

export interface ArchiveCategory {
  id: string;
  label: string;
  media: ArchiveMedia;
  collection?: string;
}

export const ARCHIVE_CATEGORIES: ArchiveCategory[] = [
  { id: 'music', label: 'Musique libre', media: 'audio', collection: 'netlabels' },
  { id: 'books', label: 'Livres audio', media: 'audio', collection: 'librivoxaudio' },
  { id: 'audio-all', label: 'Tout l’audio', media: 'audio' },
  { id: 'films', label: 'Films et archives', media: 'movies', collection: 'prelinger' },
  { id: 'movies-all', label: 'Tous les films', media: 'movies' },
];

export function buildSearchQuery(text: string, media: ArchiveMedia, collection?: string): string {
  const parts: string[] = [];
  const clean = cleanQuery(text);
  if (clean) parts.push(`(${clean})`);
  parts.push(`mediatype:(${media})`);
  if (collection && /^[a-z0-9_-]+$/i.test(collection)) parts.push(`collection:(${collection})`);
  return parts.join(' AND ');
}

const FIELDS = ['identifier', 'title', 'creator', 'description', 'year', 'licenseurl', 'mediatype', 'collection'];
const PAGE_ROWS = 60;
const MAX_PAGES = 3;

const stripHtml = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
const first = (v: unknown): string | undefined => (Array.isArray(v) ? (v[0] != null ? String(v[0]) : undefined) : v != null ? String(v) : undefined);

export function docToItem(doc: any, media: ArchiveMedia): ArchiveItem | null {
  const id = first(doc?.identifier);
  if (!id || !/^[\w.\-]+$/.test(id)) return null;
  const collections: string[] = Array.isArray(doc.collection) ? doc.collection.map(String) : doc.collection ? [String(doc.collection)] : [];
  const description = first(doc.description);
  return {
    identifier: id,
    title: (first(doc.title) || id).slice(0, 200),
    creator: first(doc.creator)?.slice(0, 200),
    description: description ? stripHtml(description) : undefined,
    year: first(doc.year),
    mediatype: media,
    license: classifyLicense(first(doc.licenseurl), collections),
    sourceUrl: `https://archive.org/details/${encodeURIComponent(id)}`,
    thumbnailUrl: `https://archive.org/services/img/${encodeURIComponent(id)}`,
  };
}

export interface ArchiveSearchResult {
  items: ArchiveItem[]; // uniquement du contenu libre
  hidden: number; // résultats écartés faute de licence libre
  exhausted: boolean; // plus rien à charger
  nextPage: number; // page à demander pour « Charger plus »
}

async function getJson(url: string, signal?: AbortSignal): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new ArchiveError('network', "Impossible de joindre archive.org. Vérifie ta connexion Internet.");
  }
  if (res.status === 404) throw new ArchiveError('notfound', 'Élément introuvable sur archive.org.');
  if (!res.ok) throw new ArchiveError('http', `archive.org a répondu avec une erreur (code ${res.status}).`);
  try {
    return await res.json();
  } catch {
    throw new ArchiveError('http', "Réponse inattendue d'archive.org.");
  }
}

/** Cherche du contenu libre. Charge jusqu'à 3 pages pour en trouver assez, puis s'arrête. */
export async function searchArchive(opts: { query: string; media: ArchiveMedia; collection?: string; page?: number; want?: number; signal?: AbortSignal }): Promise<ArchiveSearchResult> {
  const want = opts.want ?? 20;
  const q = buildSearchQuery(opts.query, opts.media, opts.collection);
  const items: ArchiveItem[] = [];
  const seen = new Set<string>();
  let hidden = 0;
  let exhausted = false;
  let page = opts.page ?? 1;

  for (let n = 0; n < MAX_PAGES && items.length < want; n++, page++) {
    const params = new URLSearchParams();
    params.set('q', q);
    for (const f of FIELDS) params.append('fl[]', f);
    params.append('sort[]', 'downloads desc');
    params.set('rows', String(PAGE_ROWS));
    params.set('page', String(page));
    params.set('output', 'json');
    const data = await getJson(`https://archive.org/advancedsearch.php?${params.toString()}`, opts.signal);
    const docs: any[] = data?.response?.docs || [];
    const total = Number(data?.response?.numFound) || 0;
    for (const d of docs) {
      const it = docToItem(d, opts.media);
      if (!it || seen.has(it.identifier)) continue;
      seen.add(it.identifier);
      if (isFree(it.license)) items.push(it);
      else hidden++;
    }
    if (docs.length < PAGE_ROWS || page * PAGE_ROWS >= total) {
      exhausted = true;
      break;
    }
  }
  return { items, hidden, exhausted, nextPage: page };
}

// ---------- Détails et fichiers réels ----------

/** « 1:02:03 », « 3:21 » ou « 123.4 » → secondes. */
export function parseLength(v: unknown): number {
  if (v == null) return 0;
  const s = String(v).trim();
  if (!s) return 0;
  if (s.includes(':')) {
    const parts = s.split(':').map(Number);
    if (parts.some((p) => !Number.isFinite(p))) return 0;
    return parts.reduce((acc, p) => acc * 60 + p, 0);
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Adresse de téléchargement d'un fichier (chaque morceau du chemin est encodé). */
export function fileUrl(identifier: string, name: string): string {
  return `https://archive.org/download/${encodeURIComponent(identifier)}/${name.split('/').map(encodeURIComponent).join('/')}`;
}

const AUDIO_PRIORITY = ['vbr mp3', 'mp3', '128kbps mp3', '64kbps mp3', 'ogg vorbis', 'flac'];
const VIDEO_PRIORITY = ['h.264', 'h.264 ia', 'mpeg4', '512kb mpeg4', 'webm', 'ogg video'];

const baseName = (n: string) => n.replace(/\.[^./]+$/, '').replace(/_(64kb|128kb|vbr)$/i, '');

function toFile(identifier: string, f: any): ArchiveFile | null {
  const name = typeof f?.name === 'string' ? f.name : '';
  if (!name || name.startsWith('__') || /\.(xml|sqlite|torrent|gz|json|txt|jpg|png|gif)$/i.test(name)) return null;
  return {
    name,
    format: String(f.format || ''),
    size: Number(f.size) || 0,
    duration: parseLength(f.length),
    title: typeof f.title === 'string' && f.title.trim() ? f.title.trim().slice(0, 200) : undefined,
    track: Number.parseInt(String(f.track ?? ''), 10) || undefined,
    url: fileUrl(identifier, name),
  };
}

export function pickAudioTracks(identifier: string, rawFiles: any[]): ArchiveFile[] {
  const byBase = new Map<string, { f: ArchiveFile; rank: number }>();
  for (const raw of Array.isArray(rawFiles) ? rawFiles : []) {
    const f = toFile(identifier, raw);
    if (!f) continue;
    const rank = AUDIO_PRIORITY.indexOf(f.format.toLowerCase());
    if (rank === -1) continue;
    const key = baseName(f.name);
    const cur = byBase.get(key);
    if (!cur || rank < cur.rank) byBase.set(key, { f, rank });
  }
  return Array.from(byBase.values())
    .map((x) => x.f)
    .sort((a, b) => (a.track ?? 9999) - (b.track ?? 9999) || a.name.localeCompare(b.name, undefined, { numeric: true }))
    .slice(0, 200);
}

export function pickVideoFile(identifier: string, rawFiles: any[]): ArchiveFile | null {
  let best: { f: ArchiveFile; rank: number } | null = null;
  for (const raw of Array.isArray(rawFiles) ? rawFiles : []) {
    const f = toFile(identifier, raw);
    if (!f) continue;
    const rank = VIDEO_PRIORITY.indexOf(f.format.toLowerCase());
    if (rank === -1) continue;
    // À priorité égale, le plus gros fichier (meilleure qualité), sans dépasser 2 Go
    const ok = f.size === 0 || f.size <= 2 * 1024 ** 3;
    if (!ok) continue;
    if (!best || rank < best.rank || (rank === best.rank && f.size > best.f.size)) best = { f, rank };
  }
  return best?.f ?? null;
}

const STRING_OR_ARRAY = (v: unknown) => first(v);

/** Lit la fiche d'un élément et la liste réelle de ses fichiers. */
export async function fetchArchiveDetails(identifier: string, signal?: AbortSignal): Promise<ArchiveDetails> {
  if (!/^[\w.\-]+$/.test(identifier)) throw new ArchiveError('notfound', 'Identifiant non valide.');
  const data = await getJson(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, signal);
  const md = data?.metadata;
  if (!md || !data?.files) throw new ArchiveError('notfound', 'Élément introuvable sur archive.org.');
  const restricted = String(STRING_OR_ARRAY(md['access-restricted-item'])).toLowerCase() === 'true' || data.is_dark === true;
  const media: ArchiveMedia = STRING_OR_ARRAY(md.mediatype) === 'movies' ? 'movies' : 'audio';
  const collections: string[] = Array.isArray(md.collection) ? md.collection.map(String) : md.collection ? [String(md.collection)] : [];
  const item = docToItem({ ...md, identifier, collection: collections }, media);
  if (!item) throw new ArchiveError('notfound', 'Élément introuvable sur archive.org.');
  if (restricted) return { item, audio: [], video: null, restricted: true };
  return { item, audio: pickAudioTracks(identifier, data.files), video: pickVideoFile(identifier, data.files), restricted: false };
}

// ---------- Conversions vers l'application ----------

export function detailsToTracks(d: ArchiveDetails): Track[] {
  const { item } = d;
  const multi = d.audio.length > 1;
  return d.audio.map((f, i) => ({
    id: `ia_${item.identifier}_${i}`,
    title: f.title || (multi ? f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ') : item.title),
    artist: item.creator || 'Internet Archive',
    album: multi ? item.title : undefined,
    duration: f.duration || 0,
    thumbnail: item.thumbnailUrl,
    source: 'archive',
    audioUrl: f.url,
    downloadUrl: f.url,
    genre: 'Internet Archive',
    year: item.year,
    description: item.description,
    license: item.license.name,
    sourceUrl: item.sourceUrl,
  }));
}

export function detailsToVideo(d: ArchiveDetails): VideoItem | null {
  if (!d.video) return null;
  const { item } = d;
  return {
    id: `ia_vid_${item.identifier}`,
    title: item.title,
    type: 'movie',
    source: 'internet_archive',
    duration: d.video.duration || 0,
    thumbnail: item.thumbnailUrl,
    videoUrl: d.video.url,
    year: item.year,
    genre: 'Internet Archive',
    description: item.description,
    license: item.license.name,
    sourceUrl: item.sourceUrl,
    addedAt: Date.now(),
  };
}

/** Résultat de recherche → piste « à résoudre » (l'adresse du fichier est lue au moment de lire). */
export function itemToPendingTrack(item: ArchiveItem): Track {
  return {
    id: `ia_${item.identifier}`,
    title: item.title,
    artist: item.creator || 'Internet Archive',
    duration: 0,
    thumbnail: item.thumbnailUrl,
    source: 'archive',
    archiveId: item.identifier,
    year: item.year,
    description: item.description,
    license: item.license.name,
    sourceUrl: item.sourceUrl,
  };
}

// ---------- Téléchargement ----------

export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'fichier';
}

/**
 * Enregistre un fichier d'archive.org sur l'ordinateur, avec la progression.
 * Renvoie 'saved' si c'est fait, 'blocked' si archive.org refuse le téléchargement direct (alors on ouvre la page source).
 */
export async function downloadArchiveFile(url: string, filename: string, onProgress?: (done: number, total: number) => void, signal?: AbortSignal): Promise<'saved' | 'blocked'> {
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    return 'blocked';
  }
  if (!res.ok || !res.body) {
    if (res.status === 404) throw new ArchiveError('notfound', 'Ce fichier est introuvable sur archive.org.');
    return 'blocked';
  }
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let done = 0;
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    chunks.push(r.value);
    done += r.value.length;
    onProgress?.(done, total);
  }
  const blob = new Blob(chunks as BlobPart[], { type: res.headers.get('content-type') || 'application/octet-stream' });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = safeFileName(filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 10000);
  return 'saved';
}
