import { t as tr } from '../i18n';
import { Playlist, Track, AudioSource } from '../types';
import { isLocalPodcastUrl } from './podcasts';

/**
 * Code de partage d'une playlist : un texte à copier-coller (WhatsApp, SMS, e-mail…).
 * Format : "SFM1." + JSON compressé (deflate) en base64 « sûr pour les adresses ».
 * Aucun serveur : tout est dans le code. Les fichiers locaux ne sont pas transportables.
 */
const PREFIX = 'SFM1.';
const MAX_TRACKS = 500;
const MAX_JSON = 3_000_000;
const SOURCES: AudioSource[] = ['youtube', 'jamendo', 'radio', 'podcast'];

export const canShareByCode = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const w = stream.writable.getWriter();
  void w.write(data as unknown as BufferSource).catch(() => {});
  void w.close().catch(() => {});
  const chunks: Uint8Array[] = [];
  const r = stream.readable.getReader();
  let total = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    total += value.length;
    if (total > MAX_JSON) throw new Error('trop volumineux');
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

function toB64Url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64Url(txt: string): Uint8Array {
  const b = atob(txt.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

const ytThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
const isShareable = (t: Track) => t.source !== 'local' && !t.localBlob && !(t.source === 'podcast' && isLocalPodcastUrl(t.audioUrl));

export interface EncodeResult {
  code: string;
  count: number;
  skipped: number;
}

export async function encodePlaylist(pl: Pick<Playlist, 'name' | 'description' | 'tracks'>): Promise<EncodeResult> {
  const keep = pl.tracks.filter(isShareable).slice(0, MAX_TRACKS);
  const rows = keep.map((t) => [
    t.id,
    t.title,
    t.artist,
    t.album || '',
    Math.round(t.duration || 0),
    t.source === 'youtube' ? '' : t.thumbnail || '',
    t.source,
    t.youtubeId || '',
    t.source === 'youtube' ? '' : t.audioUrl || '',
    t.genre || '',
  ]);
  const json = JSON.stringify({ v: 1, n: pl.name, d: pl.description || '', t: rows });
  const packed = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  return { code: PREFIX + toB64Url(packed), count: keep.length, skipped: pl.tracks.length - keep.length };
}

export interface DecodedPlaylist {
  name: string;
  description?: string;
  tracks: Track[];
  invalid: number;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const httpUrl = (v: unknown) => (typeof v === 'string' && /^https?:\/\//i.test(v) && v.length < 2000 ? v : undefined);

export async function decodePlaylist(input: string): Promise<DecodedPlaylist> {
  const at = input.indexOf(PREFIX);
  if (at < 0) throw new Error(tr("Ce texte n'est pas un code SF Musique."));
  // Le code peut être coupé sur plusieurs lignes et suivi d'un message (« merci ! ») : on retire les derniers mots tant que ça échoue
  const tokens = input.slice(at + PREFIX.length).split(/\s+/).filter(Boolean);
  let obj: any = null;
  for (let n = tokens.length; n >= 1 && n >= tokens.length - 12 && !obj; n--) {
    const body = tokens.slice(0, n).join('');
    if (!/^[A-Za-z0-9_-]+$/.test(body)) continue;
    try {
      const raw = await pipe(fromB64Url(body), new DecompressionStream('deflate-raw'));
      obj = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      obj = null;
    }
  }
  if (!obj) throw new Error(tr("Code incomplet ou abîmé : copie-le entièrement, du début à la fin."));
  if (!obj || obj.v !== 1 || !Array.isArray(obj.t)) throw new Error(tr("Ce code vient d'une version non prise en charge."));
  const tracks: Track[] = [];
  let invalid = 0;
  for (const r of obj.t.slice(0, MAX_TRACKS)) {
    if (!Array.isArray(r)) {
      invalid++;
      continue;
    }
    const [id, title, artist, album, duration, thumb, source, yt, url, genre] = r;
    const src = source as AudioSource;
    const ytId = typeof yt === 'string' && /^[\w-]{11}$/.test(yt) ? yt : '';
    const audioUrl = httpUrl(url);
    if (typeof id !== 'string' || !id || !str(title, 1) || !SOURCES.includes(src) || (src === 'youtube' && !ytId) || (src !== 'youtube' && !audioUrl)) {
      invalid++;
      continue;
    }
    tracks.push({
      id: id.slice(0, 120),
      title: str(title, 200),
      artist: str(artist, 200),
      album: str(album, 200) || undefined,
      duration: Number.isFinite(duration) && duration > 0 ? Math.min(duration, 86400 * 365) : 0,
      thumbnail: src === 'youtube' ? ytThumb(ytId) : httpUrl(thumb),
      source: src,
      youtubeId: ytId || undefined,
      audioUrl: src === 'youtube' ? undefined : audioUrl,
      genre: str(genre, 60) || undefined,
    });
  }
  const name = str(obj.n, 60).trim();
  if (!name || tracks.length === 0) throw new Error(tr("Ce code ne contient aucun titre lisible."));
  return { name, description: str(obj.d, 300) || undefined, tracks, invalid };
}
