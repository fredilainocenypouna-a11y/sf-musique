import type { AudioSource, Track } from '../types';

/**
 * Statistiques d'écoute, 100 % locales (rien n'est envoyé nulle part).
 * On compte le temps réellement écouté (la position de lecture doit avancer : pause, mise en mémoire
 * tampon et sauts dans le titre ne comptent pas), jour par jour et titre par titre.
 */
const KEY = 'sf_stats_v1';
const CATEGORY_KEY = 'sf_category_stats_v3';
const MAX_TRACKS = 300; // fiches de titres conservées (les moins écoutés partent en premier)
const MAX_DAYS = 400;
const PLAY_AFTER = 30; // une « écoute » compte à partir de 30 s sur un même titre
const SOURCES: AudioSource[] = ['youtube', 'jamendo', 'local', 'radio', 'podcast', 'archive', 'ccmixter', 'wikimedia'];

export type MediaCategory = 'music' | 'tv' | 'yt_live' | 'video';

export interface CategoryStats {
  music: number;
  tv: number;
  yt_live: number;
  video: number;
}


export interface StatTrackMeta {
  t: string; // titre
  a: string; // artiste
  s: AudioSource;
  i?: string; // pochette
  y?: string; // identifiant YouTube
  u?: string; // adresse du flux (http/https uniquement)
  d?: number; // durée
  secs: number; // temps total écouté
  plays: number; // nombre d'écoutes
  last: number; // dernière écoute (ms)
}

export interface StatDay {
  s: number; // secondes écoutées ce jour-là
  t: Record<string, number>; // secondes par titre
}

export interface StatsData {
  v: 1;
  since: number;
  days: Record<string, StatDay>;
  tracks: Record<string, StatTrackMeta>;
  bySource: Record<string, number>;
  byArtist: Record<string, number>;
}

const empty = (): StatsData => ({ v: 1, since: Date.now(), days: {}, tracks: {}, bySource: {}, byArtist: {} });

let data: StatsData | null = null;
let dirty = false;
const session = { id: '', secs: 0, counted: false };

const store = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

/** Jour local au format AAAA-MM-JJ */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const num = (v: unknown, max = 1e9) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, max) : 0);
const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const http = (v: unknown) => (typeof v === 'string' && /^https?:\/\//i.test(v) && v.length < 1500 ? v : undefined);
const isDay = (k: string) => /^\d{4}-\d{2}-\d{2}$/.test(k);

/** Remet n'importe quel contenu (stockage ou sauvegarde) dans un état sûr. */
export function sanitize(raw: any): StatsData {
  const out = empty();
  if (!raw || typeof raw !== 'object') return out;
  out.since = num(raw.since, 4e12) || out.since;
  if (raw.days && typeof raw.days === 'object') {
    for (const [k, v] of Object.entries<any>(raw.days)) {
      if (!isDay(k) || !v || typeof v !== 'object') continue;
      const t: Record<string, number> = {};
      if (v.t && typeof v.t === 'object') {
        for (const [id, s] of Object.entries(v.t)) {
          const n = num(s, 86400);
          if (n && id.length <= 120) t[id] = n;
        }
      }
      const s = num(v.s, 86400);
      if (s) out.days[k] = { s, t };
    }
  }
  if (raw.tracks && typeof raw.tracks === 'object') {
    for (const [id, m] of Object.entries<any>(raw.tracks)) {
      if (!m || typeof m !== 'object' || id.length > 120 || !txt(m.t, 1)) continue;
      const s = SOURCES.includes(m.s) ? (m.s as AudioSource) : null;
      if (!s) continue;
      out.tracks[id] = {
        t: txt(m.t, 200),
        a: txt(m.a, 200),
        s,
        i: http(m.i),
        y: typeof m.y === 'string' && /^[\w-]{11}$/.test(m.y) ? m.y : undefined,
        u: http(m.u),
        d: num(m.d, 86400 * 365) || undefined,
        secs: num(m.secs),
        plays: Math.floor(num(m.plays, 1e7)),
        last: num(m.last, 4e12),
      };
    }
  }
  for (const [name, field] of [['bySource', out.bySource], ['byArtist', out.byArtist]] as const) {
    const src = raw[name];
    if (!src || typeof src !== 'object') continue;
    for (const [k, v] of Object.entries(src)) {
      const n = num(v);
      if (n && k.length <= 200 && (name === 'byArtist' || SOURCES.includes(k as AudioSource))) field[k] = n;
    }
  }
  return out;
}

function load(): StatsData {
  if (data) return data;
  try {
    const raw = store()?.getItem(KEY);
    data = raw ? sanitize(JSON.parse(raw)) : empty();
  } catch {
    data = empty();
  }
  return data;
}

function prune(d: StatsData): void {
  const days = Object.keys(d.days).sort();
  for (const k of days.slice(0, Math.max(0, days.length - MAX_DAYS))) delete d.days[k];
  const ids = Object.keys(d.tracks);
  if (ids.length > MAX_TRACKS) {
    ids.sort((a, b) => d.tracks[b].secs - d.tracks[a].secs);
    for (const id of ids.slice(MAX_TRACKS)) delete d.tracks[id];
  }
  const artists = Object.keys(d.byArtist);
  if (artists.length > 500) {
    artists.sort((a, b) => d.byArtist[b] - d.byArtist[a]);
    for (const a of artists.slice(500)) delete d.byArtist[a];
  }
}

/** Écrit les statistiques sur le disque (appelé régulièrement et à la fermeture). */
export function flushStats(): void {
  if (!dirty || !data) return;
  try {
    prune(data);
    store()?.setItem(KEY, JSON.stringify(data));
    dirty = false;
  } catch {
    // stockage plein ou indisponible : on garde en mémoire et on réessaiera
  }
}

/** Ajoute du temps d'écoute (en secondes) pour un titre. */
export function recordListening(track: Pick<Track, 'id' | 'title' | 'artist' | 'source' | 'thumbnail' | 'youtubeId' | 'audioUrl' | 'duration'>, seconds: number, now = Date.now()): void {
  if (!track?.id || !Number.isFinite(seconds) || seconds <= 0 || seconds > 3600) return;
  const d = load();
  const day = (d.days[dayKey(now)] ||= { s: 0, t: {} });
  day.s += seconds;
  day.t[track.id] = (day.t[track.id] || 0) + seconds;

  let m = d.tracks[track.id];
  if (!m) {
    const remote = track.source === 'local' ? undefined : http(track.audioUrl);
    // Les épisodes téléchargés passent par une adresse locale : inutile de la garder
    m = d.tracks[track.id] = {
      t: txt(track.title, 200) || 'Sans titre',
      a: txt(track.artist, 200),
      s: SOURCES.includes(track.source) ? track.source : 'local',
      i: track.source === 'local' ? undefined : http(track.thumbnail),
      y: track.youtubeId && /^[\w-]{11}$/.test(track.youtubeId) ? track.youtubeId : undefined,
      u: remote && !/^https?:\/\/(127\.|localhost)/i.test(remote) ? remote : undefined,
      d: num(track.duration, 86400 * 365) || undefined,
      secs: 0,
      plays: 0,
      last: now,
    };
  }
  m.secs += seconds;
  m.last = now;

  if (session.id !== track.id) {
    session.id = track.id;
    session.secs = 0;
    session.counted = false;
  }
  session.secs += seconds;
  if (!session.counted && session.secs >= PLAY_AFTER) {
    session.counted = true;
    m.plays += 1;
  }

  d.bySource[m.s] = (d.bySource[m.s] || 0) + seconds;
  const artist = m.a.trim();
  if (artist) d.byArtist[artist] = (d.byArtist[artist] || 0) + seconds;
  dirty = true;
}

/** Une nouvelle lecture du même titre (changement de morceau, nouvelle écoute) repart de zéro. */
export function resetListeningSession(): void {
  session.id = '';
  session.secs = 0;
  session.counted = false;
}

export function getStats(): StatsData {
  return load();
}

export function clearStats(): void {
  data = empty();
  dirty = false;
  resetListeningSession();
  try {
    store()?.removeItem(KEY);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('sf_stats_changed'));
}

export function exportStats(): StatsData {
  flushStats();
  return JSON.parse(JSON.stringify(load()));
}

/**
 * Fusionne les statistiques d'une sauvegarde. Un jour déjà connu garde la valeur la plus grande :
 * restaurer deux fois le même fichier ne double donc rien.
 */
export function restoreStats(raw: unknown): void {
  const inc = sanitize(raw);
  const d = load();
  for (const [k, v] of Object.entries(inc.days)) {
    if (!d.days[k] || d.days[k].s < v.s) d.days[k] = v;
  }
  for (const [id, m] of Object.entries(inc.tracks)) {
    const cur = d.tracks[id];
    if (!cur || cur.secs < m.secs) d.tracks[id] = { ...m, plays: Math.max(m.plays, cur?.plays || 0) };
  }
  // Les totaux par source/artiste se recalculent depuis les fiches et les jours pour rester cohérents
  rebuildTotals(d);
  d.since = Math.min(d.since, inc.since);
  dirty = true;
  flushStats();
}

function rebuildTotals(d: StatsData): void {
  const bySource: Record<string, number> = {};
  const byArtist: Record<string, number> = {};
  for (const day of Object.values(d.days)) {
    for (const [id, secs] of Object.entries(day.t)) {
      const m = d.tracks[id];
      if (!m) continue;
      bySource[m.s] = (bySource[m.s] || 0) + secs;
      const a = m.a.trim();
      if (a) byArtist[a] = (byArtist[a] || 0) + secs;
    }
  }
  // On garde le plus grand des deux pour ne rien perdre sur les titres dont la fiche a été élaguée
  for (const [k, v] of Object.entries(bySource)) d.bySource[k] = Math.max(d.bySource[k] || 0, v);
  for (const [k, v] of Object.entries(byArtist)) d.byArtist[k] = Math.max(d.byArtist[k] || 0, v);
}

// ---------- Résumés pour l'écran ----------

export type StatsRange = 7 | 30 | 0; // 0 = depuis toujours

export interface StatsSummary {
  totalSecs: number;
  activeDays: number;
  avgPerActiveDay: number;
  streak: number; // jours consécutifs jusqu'à aujourd'hui (ou hier)
  chart: { day: string; secs: number }[];
  topTracks: { id: string; secs: number; meta: StatTrackMeta }[];
  topArtists: { name: string; secs: number }[];
  sources: { source: AudioSource; secs: number }[];
}

export function summarize(d: StatsData, range: StatsRange, now = Date.now()): StatsSummary {
  const DAY = 86400000;
  const keys = Object.keys(d.days).sort();
  const from = range === 0 ? '0000-00-00' : dayKey(now - (range - 1) * DAY);
  const inRange = keys.filter((k) => k >= from);

  const trackSecs: Record<string, number> = {};
  const sourceSecs: Record<string, number> = {};
  const artistSecs: Record<string, number> = {};
  let totalSecs = 0;
  for (const k of inRange) {
    totalSecs += d.days[k].s;
    for (const [id, secs] of Object.entries(d.days[k].t)) {
      trackSecs[id] = (trackSecs[id] || 0) + secs;
      const m = d.tracks[id];
      if (!m) continue;
      sourceSecs[m.s] = (sourceSecs[m.s] || 0) + secs;
      const a = m.a.trim();
      if (a) artistSecs[a] = (artistSecs[a] || 0) + secs;
    }
  }

  const n = range === 0 ? 30 : range;
  const chart: { day: string; secs: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const k = dayKey(now - i * DAY);
    chart.push({ day: k, secs: d.days[k]?.s || 0 });
  }

  // Série en cours : on part d'aujourd'hui, ou d'hier si on n'a pas encore écouté aujourd'hui
  let streak = 0;
  let i = d.days[dayKey(now)] ? 0 : 1;
  while (d.days[dayKey(now - i * DAY)]) {
    streak++;
    i++;
  }

  const topTracks = Object.entries(trackSecs)
    .filter(([id]) => d.tracks[id])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([id, secs]) => ({ id, secs, meta: d.tracks[id] }));
  const topArtists = Object.entries(artistSecs)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, secs]) => ({ name, secs }));
  const sources = Object.entries(sourceSecs)
    .sort((a, b) => b[1] - a[1])
    .map(([source, secs]) => ({ source: source as AudioSource, secs }));

  return {
    totalSecs,
    activeDays: inRange.length,
    avgPerActiveDay: inRange.length ? totalSecs / inRange.length : 0,
    streak,
    chart,
    topTracks,
    topArtists,
    sources,
  };
}

/** Un titre peut être relancé depuis les statistiques s'il vient d'Internet (pas d'un fichier ou d'un téléchargement local). */
export function metaToTrack(id: string, m: StatTrackMeta): Track | null {
  if (m.s === 'youtube' && m.y) {
    return { id, title: m.t, artist: m.a, duration: m.d || 210, thumbnail: m.i, source: 'youtube', youtubeId: m.y, embeddable: true };
  }
  if ((m.s === 'jamendo' || m.s === 'radio' || m.s === 'podcast') && m.u) {
    return { id, title: m.t, artist: m.a, duration: m.d || 0, thumbnail: m.i, source: m.s, audioUrl: m.u };
  }
  return null;
}

/** « 3 h 25 min », « 12 min », « 45 s » */
export function formatDuration(secs: number): string {
  const s = Math.round(secs);
  if (s < 60) return `${s} s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')} min`;
}

export function recordCategoryTime(category: MediaCategory, seconds: number): void {
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds)) return;
  try {
    const raw = store()?.getItem(CATEGORY_KEY);
    const current: CategoryStats = raw ? JSON.parse(raw) : { music: 0, tv: 0, yt_live: 0, video: 0 };
    current[category] = (current[category] || 0) + Math.round(seconds);
    store()?.setItem(CATEGORY_KEY, JSON.stringify(current));
  } catch {
    // ignore
  }
}

export function getCategoryStats(): CategoryStats {
  try {
    const raw = store()?.getItem(CATEGORY_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return { music: 0, tv: 0, yt_live: 0, video: 0 };
}


if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pagehide', flushStats);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushStats();
  });
}
