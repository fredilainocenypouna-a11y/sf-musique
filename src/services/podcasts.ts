import { Track } from '../types';

export interface PodcastInfo {
  id: string; // pod_<hash du flux>
  title: string;
  author: string;
  image?: string;
  feedUrl: string;
  description?: string;
}

export interface Episode {
  id: string; // pep_<hash>
  title: string;
  url: string;
  date: number; // ms
  duration: number; // secondes (0 si inconnue)
  guid: string;
  image?: string;
  description?: string;
}

export interface Subscription extends PodcastInfo {
  addedAt: number;
  seen: string[]; // identifiants (guid) des épisodes déjà vus
}

export interface DownloadEntry {
  file: string;
  size: number;
  at: number;
  podcast: PodcastInfo;
  episode: Episode;
}

const SUBS_KEY = 'sf_pod_subs_v1';
const PROG_KEY = 'sf_pod_progress_v1';
const DL_KEY = 'sf_pod_dl_v1';
const RATE_KEY = 'sf_pod_rate_v1';
const FEED_PREFIX = 'sf_pod_feed_v1_';

export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];

const sf = (): any => (typeof window !== 'undefined' ? (window as any).sf : undefined);
export const canDownload = () => !!sf()?.pod;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // stockage plein : on continue
  }
}

export function hash(s: string): string {
  let h1 = 5381, h2 = 52711;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = (h1 * 33) ^ c;
    h2 = (h2 * 33) ^ c;
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}

/* ---------- Réseau ---------- */

async function getText(url: string): Promise<string> {
  const bridge = sf()?.pod;
  if (bridge) return bridge.fetch(url);
  const res = await fetch(url); // navigateur (développement) : fonctionne seulement si le serveur autorise le CORS
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export async function searchPodcasts(term: string): Promise<PodcastInfo[]> {
  const t = term.trim();
  if (!t) return [];
  if (/^https?:\/\//i.test(t)) {
    const { podcast } = await loadFeed({ id: 'pod_' + hash(t), title: t, author: '', feedUrl: t });
    return [podcast];
  }
  const url = `https://itunes.apple.com/search?media=podcast&entity=podcast&limit=30&term=${encodeURIComponent(t)}`;
  const data = JSON.parse(await getText(url));
  const out: PodcastInfo[] = [];
  const seen = new Set<string>();
  for (const r of data.results || []) {
    const feedUrl = String(r.feedUrl || '');
    if (!feedUrl || seen.has(feedUrl)) continue;
    seen.add(feedUrl);
    out.push({
      id: 'pod_' + hash(feedUrl),
      title: String(r.collectionName || r.trackName || 'Podcast'),
      author: String(r.artistName || ''),
      image: r.artworkUrl600 || r.artworkUrl100 || undefined,
      feedUrl,
    });
  }
  return out;
}

/* ---------- Lecture du flux RSS ---------- */

function parseDuration(v: string | null | undefined): number {
  if (!v) return 0;
  const s = v.trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s));
  const parts = s.split(':').map((x) => parseInt(x, 10));
  if (parts.some((n) => isNaN(n))) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function stripHtml(html: string): string {
  const d = new DOMParser().parseFromString(html || '', 'text/html');
  return (d.body.textContent || '').replace(/\s+/g, ' ').trim();
}

const first = (el: Element, tag: string): Element | null => {
  const list = el.getElementsByTagName(tag);
  return list.length ? list[0] : null;
};
const text = (el: Element, tag: string) => (first(el, tag)?.textContent || '').trim();

export function parseFeed(xml: string, base: PodcastInfo): { podcast: PodcastInfo; episodes: Episode[] } {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const channel = doc.getElementsByTagName('channel')[0];
  if (!channel || doc.getElementsByTagName('parsererror').length) throw new Error('Flux de podcast non valide');

  const chImg =
    (channel.getElementsByTagName('itunes:image')[0] as Element | undefined)?.getAttribute('href') ||
    first(first(channel, 'image') || channel, 'url')?.textContent?.trim() ||
    base.image;

  const podcast: PodcastInfo = {
    ...base,
    title: text(channel, 'title') || base.title,
    author: text(channel, 'itunes:author') || base.author,
    image: chImg || undefined,
    description: stripHtml(text(channel, 'description')).slice(0, 600) || base.description,
  };

  const episodes: Episode[] = [];
  const items = Array.from(channel.getElementsByTagName('item')).slice(0, 300);
  for (const it of items) {
    const enc = first(it, 'enclosure');
    const url = enc?.getAttribute('url')?.trim();
    if (!url || !/^https?:\/\//i.test(url)) continue;
    const type = (enc?.getAttribute('type') || '').toLowerCase();
    if (type && !type.startsWith('audio') && !/\.(mp3|m4a|aac|ogg|opus|wav)(\?|$)/i.test(url)) continue; // épisodes vidéo ignorés
    const guid = text(it, 'guid') || url;
    const d = Date.parse(text(it, 'pubDate'));
    episodes.push({
      id: 'pep_' + hash(podcast.id + '|' + guid),
      title: text(it, 'title') || 'Épisode',
      url,
      date: isNaN(d) ? 0 : d,
      duration: parseDuration(text(it, 'itunes:duration')),
      guid,
      image: (it.getElementsByTagName('itunes:image')[0] as Element | undefined)?.getAttribute('href') || undefined,
      description: stripHtml(text(it, 'description') || text(it, 'itunes:summary')).slice(0, 500) || undefined,
    });
  }
  episodes.sort((a, b) => b.date - a.date);
  return { podcast, episodes };
}

const memFeeds = new Map<string, { t: number; podcast: PodcastInfo; episodes: Episode[] }>();

export async function loadFeed(
  base: PodcastInfo,
  opts: { force?: boolean } = {}
): Promise<{ podcast: PodcastInfo; episodes: Episode[]; fromCache?: boolean }> {
  const mem = memFeeds.get(base.id);
  if (mem && !opts.force && Date.now() - mem.t < 30 * 60 * 1000) return mem;
  try {
    const xml = await getText(base.feedUrl);
    const r = parseFeed(xml, base);
    memFeeds.set(base.id, { t: Date.now(), ...r });
    // copie hors-ligne allégée (100 épisodes maximum, sans les descriptions)
    writeJson(FEED_PREFIX + base.id, {
      podcast: r.podcast,
      episodes: r.episodes.slice(0, 100).map((e) => ({ ...e, description: undefined })),
    });
    return r;
  } catch (e) {
    const cached = readJson<{ podcast: PodcastInfo; episodes: Episode[] } | null>(FEED_PREFIX + base.id, null);
    if (cached) return { ...cached, fromCache: true };
    throw e;
  }
}

/* ---------- Abonnements ---------- */

export const getSubscriptions = (): Subscription[] => readJson<Subscription[]>(SUBS_KEY, []);
const saveSubs = (s: Subscription[]) => writeJson(SUBS_KEY, s);

export const isSubscribed = (id: string) => getSubscriptions().some((s) => s.id === id);

export function subscribe(p: PodcastInfo, episodes: Episode[]): Subscription[] {
  const subs = getSubscriptions().filter((s) => s.id !== p.id);
  subs.unshift({ ...p, description: undefined, addedAt: Date.now(), seen: episodes.map((e) => e.guid) });
  saveSubs(subs);
  return subs;
}

export function unsubscribe(id: string): Subscription[] {
  const subs = getSubscriptions().filter((s) => s.id !== id);
  saveSubs(subs);
  try { localStorage.removeItem(FEED_PREFIX + id); } catch { /* ignore */ }
  return subs;
}

export function markSeen(id: string, episodes: Episode[]): Subscription[] {
  const subs = getSubscriptions().map((s) => (s.id === id ? { ...s, seen: episodes.map((e) => e.guid) } : s));
  saveSubs(subs);
  try {
    window.dispatchEvent(new CustomEvent('sf_podcast_seen'));
  } catch {
    // hors navigateur
  }
  return subs;
}

/** Nombre d'épisodes pas encore vus par podcast, d'après la dernière liste enregistrée (fonctionne hors-ligne). */
export function unseenCounts(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of getSubscriptions()) {
    const cached = readJson<{ episodes: Episode[] } | null>(FEED_PREFIX + s.id, null);
    if (!cached) continue;
    const seen = new Set(s.seen);
    const n = cached.episodes.filter((e) => !seen.has(e.guid)).length;
    if (n > 0) out[s.id] = n;
  }
  return out;
}

/** Actualise les abonnements (3 à la fois) et renvoie le nombre de nouveaux épisodes par podcast. */
export async function refreshSubscriptions(opts: { force?: boolean } = {}): Promise<Record<string, number>> {
  const subs = getSubscriptions();
  const news: Record<string, number> = {};
  let i = 0;
  const worker = async () => {
    while (i < subs.length) {
      const s = subs[i++];
      try {
        const r = await loadFeed(s, { force: opts.force });
        const seen = new Set(s.seen);
        news[s.id] = r.episodes.filter((e) => !seen.has(e.guid)).length;
      } catch {
        news[s.id] = 0;
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return news;
}

/* ---------- Reprise de lecture ---------- */

type Progress = Record<string, { pos: number; dur: number; done?: boolean; t: number }>;

export function getProgress(id: string) {
  return readJson<Progress>(PROG_KEY, {})[id];
}
export function allProgress(): Progress {
  return readJson<Progress>(PROG_KEY, {});
}
export function saveProgress(id: string, pos: number, dur: number) {
  const all = readJson<Progress>(PROG_KEY, {});
  const done = dur > 0 && (dur - pos < 20 || pos / dur > 0.97);
  all[id] = { pos: done ? 0 : Math.floor(pos), dur: Math.floor(dur), done, t: Date.now() };
  // on ne garde que les 400 dernières écoutes
  const keys = Object.keys(all);
  if (keys.length > 400) {
    keys.sort((a, b) => all[b].t - all[a].t).slice(400).forEach((k) => delete all[k]);
  }
  writeJson(PROG_KEY, all);
}
export function markPlayed(id: string, played: boolean) {
  const all = readJson<Progress>(PROG_KEY, {});
  all[id] = { pos: 0, dur: all[id]?.dur || 0, done: played, t: Date.now() };
  writeJson(PROG_KEY, all);
}

/* ---------- Vitesse de lecture ---------- */

export const getRate = (): number => {
  const r = readJson<number>(RATE_KEY, 1);
  return RATES.includes(r) ? r : 1;
};
export function setRate(r: number) {
  writeJson(RATE_KEY, r);
  window.dispatchEvent(new CustomEvent('sf_podcast_rate', { detail: r }));
}

/* ---------- Téléchargements ---------- */

export const getDownloads = (): Record<string, DownloadEntry> => readJson<Record<string, DownloadEntry>>(DL_KEY, {});
const saveDownloads = (d: Record<string, DownloadEntry>) => {
  writeJson(DL_KEY, d);
  window.dispatchEvent(new CustomEvent('sf_podcast_downloads'));
};

export const localUrl = (file: string) => `${location.origin}/__pod?f=${encodeURIComponent(file)}`;
export const isLocalPodcastUrl = (url?: string) => !!url && url.startsWith(`${location.origin}/__pod?`);

/** Retire de l'index les fichiers qui n'existent plus sur le disque. */
export async function syncDownloads(): Promise<void> {
  const bridge = sf()?.pod;
  if (!bridge) return;
  try {
    const files: string[] = await bridge.files();
    const dl = getDownloads();
    let changed = false;
    for (const [id, d] of Object.entries(dl)) {
      if (!files.includes(d.file)) {
        delete dl[id];
        changed = true;
      }
    }
    if (changed) saveDownloads(dl);
  } catch {
    // ignore
  }
}

export async function downloadEpisode(p: PodcastInfo, e: Episode): Promise<void> {
  const bridge = sf()?.pod;
  if (!bridge) throw new Error("Le téléchargement n'est disponible que dans l'application Windows.");
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new Error('Pas de connexion Internet.');
  const r = await bridge.download(e.id, e.url);
  const dl = getDownloads();
  dl[e.id] = { file: r.file, size: r.size, at: Date.now(), podcast: { ...p, description: undefined }, episode: { ...e, description: undefined } };
  saveDownloads(dl);
}

export const cancelDownload = (id: string) => sf()?.pod?.cancel(id);

export async function deleteDownload(id: string): Promise<void> {
  const dl = getDownloads();
  const d = dl[id];
  if (!d) return;
  await sf()?.pod?.remove(d.file);
  delete dl[id];
  saveDownloads(dl);
}

/* ---------- Conversion en piste lisible ---------- */

export function episodeToTrack(p: PodcastInfo, e: Episode): Track {
  const dl = getDownloads()[e.id];
  return {
    id: e.id,
    title: e.title,
    artist: p.title,
    album: p.author || undefined,
    duration: e.duration || 0,
    thumbnail: e.image || p.image,
    source: 'podcast',
    audioUrl: dl ? localUrl(dl.file) : e.url,
    isOfflineAvailable: !!dl,
    description: e.description,
  };
}

export function formatSize(bytes: number): string {
  if (bytes >= 1e9) return (bytes / 1e9).toFixed(1) + ' Go';
  if (bytes >= 1e6) return Math.round(bytes / 1e6) + ' Mo';
  return Math.max(1, Math.round(bytes / 1e3)) + ' Ko';
}

/** Restaure les abonnements, la progression et la vitesse d'une sauvegarde (fusion avec l'existant). */
export function restorePodcasts(raw: any): void {
  if (!raw || typeof raw !== 'object') return;
  const url = (v: unknown) => typeof v === 'string' && /^https?:\/\//i.test(v);
  if (Array.isArray(raw.subs)) {
    const subs = getSubscriptions();
    const have = new Set(subs.map((x) => x.feedUrl));
    for (const x of raw.subs) {
      if (!x || !url(x.feedUrl) || typeof x.title !== 'string' || have.has(x.feedUrl)) continue;
      subs.push({
        id: 'pod_' + hash(x.feedUrl),
        title: x.title.slice(0, 200),
        author: typeof x.author === 'string' ? x.author.slice(0, 200) : '',
        image: url(x.image) ? x.image : undefined,
        feedUrl: x.feedUrl,
        addedAt: Date.now(),
        seen: [], // les épisodes seront signalés « nouveaux » à la prochaine ouverture
      });
    }
    saveSubs(subs);
  }
  if (raw.progress && typeof raw.progress === 'object') {
    const cur = readJson<Progress>(PROG_KEY, {});
    for (const [k, v] of Object.entries<any>(raw.progress)) {
      if (!/^pep_[a-z0-9]+$/.test(k) || !v || typeof v.pos !== 'number') continue;
      if (!cur[k] || (cur[k].t || 0) < (v.t || 0)) cur[k] = { pos: v.pos, dur: v.dur || 0, done: !!v.done, t: v.t || Date.now() };
    }
    writeJson(PROG_KEY, cur);
  }
  if (RATES.includes(raw.rate)) writeJson(RATE_KEY, raw.rate);
}
