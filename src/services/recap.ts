import { AudioSource } from '../types';
import { StatsData, dayKey, formatDuration } from './stats';

/** « Ton année en musique » : résumé d'une année civile calculé à partir des statistiques. */
export interface YearRecap {
  year: number;
  totalSecs: number;
  activeDays: number;
  longestStreak: number;
  busiestMonth: { month: number; secs: number } | null;
  topTracks: { id: string; title: string; artist: string; secs: number }[];
  topArtists: { name: string; secs: number }[];
  topSource: { source: AudioSource; secs: number } | null;
}

export function yearsWithData(d: StatsData): number[] {
  return Array.from(new Set(Object.keys(d.days).map((k) => Number(k.slice(0, 4))))).sort((a, b) => b - a);
}

export function yearRecap(d: StatsData, year: number): YearRecap {
  const prefix = `${year}-`;
  const keys = Object.keys(d.days).filter((k) => k.startsWith(prefix)).sort();
  const trackSecs: Record<string, number> = {};
  const artistSecs: Record<string, number> = {};
  const sourceSecs: Record<string, number> = {};
  const monthSecs: Record<number, number> = {};
  let total = 0;
  for (const k of keys) {
    const day = d.days[k];
    total += day.s;
    const m = Number(k.slice(5, 7));
    monthSecs[m] = (monthSecs[m] || 0) + day.s;
    for (const [id, s] of Object.entries(day.t)) {
      trackSecs[id] = (trackSecs[id] || 0) + s;
      const meta = d.tracks[id];
      if (!meta) continue;
      sourceSecs[meta.s] = (sourceSecs[meta.s] || 0) + s;
      if (meta.a.trim()) artistSecs[meta.a.trim()] = (artistSecs[meta.a.trim()] || 0) + s;
    }
  }

  // Plus longue série de jours consécutifs
  let longest = 0;
  let run = 0;
  let prev: number | null = null;
  for (const k of keys) {
    const [y, mo, da] = k.split('-').map(Number);
    const t = Date.UTC(y, mo - 1, da);
    run = prev !== null && Math.round((t - prev) / 86400000) === 1 ? run + 1 : 1;
    prev = t;
    longest = Math.max(longest, run);
  }

  const best = <T,>(rec: Record<string, number>, make: (k: string, v: number) => T, n: number) =>
    Object.entries(rec).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => make(k, v));
  const months = Object.entries(monthSecs).sort((a, b) => b[1] - a[1]);
  const src = best(sourceSecs, (k, v) => ({ source: k as AudioSource, secs: v }), 1)[0] || null;

  return {
    year,
    totalSecs: total,
    activeDays: keys.length,
    longestStreak: longest,
    busiestMonth: months[0] ? { month: Number(months[0][0]), secs: months[0][1] } : null,
    topTracks: best(trackSecs, (id, secs) => ({ id, title: d.tracks[id]?.t || '?', artist: d.tracks[id]?.a || '', secs }), 5).filter((t) => d.tracks[t.id]),
    topArtists: best(artistSecs, (name, secs) => ({ name, secs }), 5),
    topSource: src,
  };
}

/** Texte à copier / partager. `names` donne les libellés dans la langue de l'interface. */
export function recapText(r: YearRecap, names: { title: string; total: string; days: string; streak: string; tracks: string; artists: string; month: string; months: string[] }): string {
  const lines = [`${names.title} ${r.year}`, '', `${names.total} : ${formatDuration(r.totalSecs)}`, `${names.days} : ${r.activeDays}`, `${names.streak} : ${r.longestStreak}`];
  if (r.busiestMonth) lines.push(`${names.month} : ${names.months[r.busiestMonth.month - 1] || r.busiestMonth.month}`);
  if (r.topArtists.length) lines.push('', `${names.artists} :`, ...r.topArtists.map((a, i) => `${i + 1}. ${a.name}`));
  if (r.topTracks.length) lines.push('', `${names.tracks} :`, ...r.topTracks.map((t, i) => `${i + 1}. ${t.title}${t.artist ? ` — ${t.artist}` : ''}`));
  return lines.join('\n');
}

export const currentYear = (now = Date.now()) => Number(dayKey(now).slice(0, 4));
